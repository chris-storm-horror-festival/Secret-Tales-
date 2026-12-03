#!/usr/bin/env python3
"""Import the uploaded SH-Sound.zip archive into the game's public audio assets.

Only known audio formats are copied. The archive's directory structure is kept,
paths are checked against traversal, and a JSON inventory is generated for
review and runtime surface mapping.
"""
from __future__ import annotations

import json
import zipfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "SH-Sound.zip"
DEST = ROOT / "artifacts" / "3d-game" / "public" / "audio" / "soundpack"
MANIFEST = DEST / "manifest.json"
AUDIO_EXTENSIONS = {".wav", ".mp3", ".ogg", ".oga", ".m4a", ".aac", ".flac", ".aiff", ".aif"}
MAX_TOTAL_BYTES = 400 * 1024 * 1024
MAX_FILE_BYTES = 100 * 1024 * 1024


def audio_metadata(path: Path) -> dict:
    try:
        from mutagen import File as MutagenFile
        media = MutagenFile(str(path))
        info = getattr(media, "info", None) if media else None
        return {
            "duration_seconds": round(float(info.length), 3) if info and getattr(info, "length", None) else None,
            "sample_rate": getattr(info, "sample_rate", None) if info else None,
            "channels": getattr(info, "channels", None) if info else None,
            "bitrate": getattr(info, "bitrate", None) if info else None,
        }
    except Exception:
        return {"duration_seconds": None, "sample_rate": None, "channels": None, "bitrate": None}


def main() -> None:
    if not ARCHIVE.is_file():
        raise SystemExit(f"Sound pack not found: {ARCHIVE}")

    DEST.mkdir(parents=True, exist_ok=True)
    for old in DEST.rglob("*"):
        if old.is_file():
            old.unlink()
    for old in sorted(DEST.rglob("*"), reverse=True):
        if old.is_dir():
            old.rmdir()

    entries: list[dict] = []
    total = 0
    with zipfile.ZipFile(ARCHIVE) as archive:
        for info in archive.infolist():
            if info.is_dir():
                continue
            relative = PurePosixPath(info.filename)
            if relative.is_absolute() or any(part in {"", ".", ".."} for part in relative.parts):
                print(f"SKIP unsafe path: {info.filename}")
                continue
            # Ignore macOS resource-fork entries; they are not playable MP3 files.
            if any(part.lower() == "__macosx" for part in relative.parts) or relative.name.startswith("._"):
                continue
            if Path(relative.name).suffix.lower() not in AUDIO_EXTENSIONS:
                continue
            if info.file_size < 1 or info.file_size > MAX_FILE_BYTES:
                print(f"SKIP unusual file size: {info.filename} ({info.file_size})")
                continue
            total += info.file_size
            if total > MAX_TOTAL_BYTES:
                raise SystemExit("Sound pack exceeds the 400 MiB import limit.")

            destination = DEST.joinpath(*relative.parts)
            destination.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(info) as source, destination.open("wb") as target:
                while True:
                    chunk = source.read(1024 * 1024)
                    if not chunk:
                        break
                    target.write(chunk)

            metadata = audio_metadata(destination)
            entries.append({
                "path": destination.relative_to(DEST).as_posix(),
                "extension": destination.suffix.lower(),
                "bytes": destination.stat().st_size,
                **metadata,
            })

    entries.sort(key=lambda item: item["path"].lower())
    manifest = {
        "source_archive": "SH-Sound.zip",
        "audio_file_count": len(entries),
        "total_audio_bytes": sum(item["bytes"] for item in entries),
        "files": entries,
    }
    MANIFEST.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Imported {len(entries)} audio files ({manifest['total_audio_bytes']:,} bytes) to {DEST}")
    print("AUDIO INVENTORY:")
    for item in entries:
        duration = item["duration_seconds"]
        duration_text = f"{duration:.2f}s" if duration is not None else "duration n/a"
        print(f"{item['path']} | {item['bytes']:,} bytes | {duration_text}")
    if not entries:
        raise SystemExit("No supported audio files were found in SH-Sound.zip.")


if __name__ == "__main__":
    main()
