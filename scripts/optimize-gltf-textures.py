#!/usr/bin/env python3
"""Downscale and WebP-encode embedded GLB textures without changing geometry."""
from __future__ import annotations

import io
import json
import struct
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
TARGETS = [
    (ROOT / "artifacts/3d-game/public/models/katzenelnbogen-v4-webp-512.glb", 256),
    (ROOT / "artifacts/3d-game/public/models/kiko-player.glb", 512),
]


def align4(value: int) -> int:
    return (value + 3) & ~3


def optimize_glb(path: Path, max_edge: int) -> tuple[int, int, int]:
    source = path.read_bytes()
    if len(source) < 20 or source[:4] != b"glTF":
        raise ValueError(f"Not a GLB file: {path}")
    version, total_length = struct.unpack_from("<II", source, 4)
    if version != 2 or total_length != len(source):
        raise ValueError(f"Invalid GLB header: {path}")

    cursor = 12
    json_bytes = None
    bin_bytes = None
    while cursor < len(source):
        chunk_len, chunk_type = struct.unpack_from("<I4s", source, cursor)
        cursor += 8
        chunk = source[cursor:cursor + chunk_len]
        if len(chunk) != chunk_len:
            raise ValueError(f"Truncated GLB chunk: {path}")
        cursor += chunk_len
        if chunk_type == b"JSON":
            json_bytes = chunk
        elif chunk_type == b"BIN\x00":
            bin_bytes = chunk
    if json_bytes is None or bin_bytes is None:
        raise ValueError(f"Missing JSON or BIN chunk: {path}")

    doc = json.loads(json_bytes.decode("utf-8"))
    views = doc.get("bufferViews", [])
    images = doc.get("images", [])
    replacements: dict[int, bytes] = {}
    changed = 0

    for image_index, image in enumerate(images):
        if "bufferView" not in image:
            continue
        view_index = image["bufferView"]
        view = views[view_index]
        offset = view.get("byteOffset", 0)
        length = view["byteLength"]
        raw = bin_bytes[offset:offset + length]
        if len(raw) != length:
            raise ValueError(f"Image bufferView {view_index} is out of range in {path}")

        # Keep already optimized images untouched so reruns are idempotent.
        try:
            with Image.open(io.BytesIO(raw)) as probe:
                if image.get("mimeType") == "image/webp" and max(probe.size) <= max_edge:
                    continue
        except Exception as exc:
            raise ValueError(f"Cannot decode texture {image_index} in {path}: {exc}") from exc

        with Image.open(io.BytesIO(raw)) as opened:
            opened.load()
            im = ImageOps.exif_transpose(opened)
            if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
                im = im.convert("RGBA")
            else:
                im = im.convert("RGB")
            if max(im.size) > max_edge:
                scale = max_edge / max(im.size)
                new_size = (max(1, round(im.width * scale)), max(1, round(im.height * scale)))
                im = im.resize(new_size, Image.Resampling.LANCZOS)
            out = io.BytesIO()
            im.save(out, format="WEBP", quality=78, method=6, exact=True)
            encoded = out.getvalue()

        replacements[view_index] = encoded
        image["mimeType"] = "image/webp"
        if encoded != raw:
            changed += 1

    # Repack every bufferView while preserving all non-image payload bytes exactly.
    ordered = sorted(enumerate(views), key=lambda item: item[1].get("byteOffset", 0))
    rebuilt = bytearray()
    previous_end = 0
    for view_index, view in ordered:
        old_offset = view.get("byteOffset", 0)
        old_length = view["byteLength"]
        if old_offset < previous_end:
            raise ValueError(f"Overlapping bufferViews in {path}")
        if old_offset > previous_end:
            rebuilt.extend(bin_bytes[previous_end:old_offset])
        while len(rebuilt) % 4:
            rebuilt.append(0)
        view["byteOffset"] = len(rebuilt)
        if view_index in replacements:
            payload = replacements[view_index]
            view["byteLength"] = len(payload)
        else:
            payload = bin_bytes[old_offset:old_offset + old_length]
        rebuilt.extend(payload)
        previous_end = old_offset + old_length

    if previous_end < len(bin_bytes):
        rebuilt.extend(bin_bytes[previous_end:])
    doc.setdefault("buffers", [{}])[0]["byteLength"] = len(rebuilt)

    encoded_json = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    encoded_json += b" " * (align4(len(encoded_json)) - len(encoded_json))
    bin_chunk = bytes(rebuilt)
    bin_chunk += b"\x00" * (align4(len(bin_chunk)) - len(bin_chunk))
    output = (
        b"glTF"
        + struct.pack("<II", 2, 12 + 8 + len(encoded_json) + 8 + len(bin_chunk))
        + struct.pack("<I4s", len(encoded_json), b"JSON")
        + encoded_json
        + struct.pack("<I4s", len(bin_chunk), b"BIN\x00")
        + bin_chunk
    )
    path.write_bytes(output)
    return len(source), len(output), changed


def main() -> None:
    for path, edge in TARGETS:
        if not path.is_file():
            raise FileNotFoundError(path)
        before, after, changed = optimize_glb(path, edge)
        print(f"{path.name}: {before:,} -> {after:,} bytes; {changed} textures changed, max {edge}px")


if __name__ == "__main__":
    main()
