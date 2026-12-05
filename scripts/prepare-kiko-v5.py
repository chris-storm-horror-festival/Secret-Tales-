#!/usr/bin/env python3
"""Build a single optimized GLB from the newly uploaded Mixamo Kiko files."""
from __future__ import annotations

import json
import re
import struct
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "Kiko v.5 New"
MODEL_DIR = ROOT / "artifacts" / "3d-game" / "public" / "models"
OUTPUT = MODEL_DIR / "kiko-v5.glb"
TEXTURE_FALLBACK = (
    SOURCE
    / "Meshy_AI_Cozy_Streetwear_Portrait_20261205_texture_remesh_quad_obj 2"
    / "Meshy_AI_Cozy_Streetwear_Portrait_20261205_texture_remesh_quad.png"
)
MAX_TEXTURE_SIZE = 2048

ANIMATIONS = [
    ("Idle.fbx", "Idle"),
    ("Walking.fbx", "Walking"),
    ("Running.fbx", "Running"),
    ("Walking Backwards.fbx", "Walking Backwards"),
    ("Crouched Walking.fbx", "Crouched Walking"),
    ("Injured Hurting Idle.fbx", "Injured Hurting Idle"),
    ("Dying.fbx", "Dying"),
    ("Standard Walk.fbx", "Standard Walk"),
]


def log(message: str) -> None:
    print(f"[KIKO-V5] {message}", flush=True)


def normalized_bone_name(name: str) -> str:
    name = name.split(":")[-1]
    name = re.sub(r"\.\d+$", "", name)
    name = re.sub(r"^mixamorig", "", name, flags=re.IGNORECASE)
    return re.sub(r"[^a-z0-9]", "", name.lower())


def get_fcurves(action):
    try:
        return list(action.fcurves)
    except Exception:
        return []


def import_fbx(path: Path):
    if not path.is_file():
        raise RuntimeError(f"FBX file missing: {path}")
    before_objects = set(bpy.data.objects)
    before_actions = set(bpy.data.actions)
    before_images = set(bpy.data.images)

    importer = bpy.ops.import_scene.fbx
    available = {prop.identifier for prop in importer.get_rna_type().properties}
    requested = {
        "filepath": str(path),
        "directory": str(path.parent),
        "files": [{"name": path.name}],
        "use_anim": True,
        "use_custom_normals": True,
        "automatic_bone_orientation": False,
        "use_image_search": True,
    }
    options = {key: value for key, value in requested.items() if key in available}
    missing_file_properties = {"filepath", "files"} - set(options)
    if missing_file_properties:
        raise RuntimeError(
            f"Blender FBX importer is missing required file properties: {sorted(missing_file_properties)}"
        )
    log(f"{path.name}: using FBX import options {sorted(options)}")
    importer(**options)

    objects = set(bpy.data.objects) - before_objects
    actions = set(bpy.data.actions) - before_actions
    images = set(bpy.data.images) - before_images
    armatures = [obj for obj in objects if obj.type == "ARMATURE"]
    if not armatures:
        raise RuntimeError(f"No armature found in {path.name}")
    armature = max(armatures, key=lambda obj: len(obj.data.bones))

    candidates = []
    if armature.animation_data and armature.animation_data.action:
        candidates.append(armature.animation_data.action)
    candidates.extend(action for action in actions if action not in candidates)
    candidates = [action for action in candidates if get_fcurves(action)]
    action = max(candidates, key=lambda item: len(get_fcurves(item))) if candidates else None

    meshes = [obj for obj in objects if obj.type == "MESH"]
    log(
        f"{path.name}: objects={len(objects)}, meshes={len(meshes)}, "
        f"bones={len(armature.data.bones)}, actions={len(candidates)}, "
        f"images={len(images)}"
    )
    if action:
        log(
            f"  action={action.name!r}, curves={len(get_fcurves(action))}, "
            f"frames={tuple(round(v, 2) for v in action.frame_range)}"
        )
    return objects, actions, images, armature, action


def copy_and_retarget_action(action, label: str, source_armature, target_armature):
    copied = action.copy()
    copied.name = label
    source_names = {normalized_bone_name(bone.name) for bone in source_armature.data.bones}
    target_lookup = {
        normalized_bone_name(bone.name): bone.name
        for bone in target_armature.data.bones
    }
    shared = source_names & set(target_lookup)
    ratio = len(shared) / max(1, len(source_names))
    if ratio < 0.85:
        raise RuntimeError(
            f"Skeleton mismatch for {label}: only {len(shared)}/{len(source_names)} "
            "Mixamo bones match the base rig"
        )

    curves = get_fcurves(copied)
    bone_curves = 0
    matched_curves = 0
    missing_names = set()
    for curve in curves:
        match = re.search(r'pose\.bones\["([^"]+)"\]', curve.data_path)
        if not match:
            continue
        bone_curves += 1
        source_name = match.group(1)
        target_name = target_lookup.get(normalized_bone_name(source_name))
        if target_name is None:
            missing_names.add(source_name)
            continue
        matched_curves += 1
        if target_name != source_name:
            curve.data_path = curve.data_path.replace(
                f'pose.bones["{source_name}"]',
                f'pose.bones["{target_name}"]',
            )

    if bone_curves and matched_curves / bone_curves < 0.85:
        raise RuntimeError(
            f"Animation {label} has unmatched bone tracks: "
            f"{matched_curves}/{bone_curves}; missing={sorted(missing_names)[:12]}"
        )
    log(
        f"  retarget {label}: skeleton overlap={ratio:.0%}, "
        f"bone tracks={matched_curves}/{bone_curves}"
    )
    copied.use_fake_user = True
    return copied


def connect_texture(material, image):
    material.use_nodes = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    shader = next((node for node in nodes if node.type == "BSDF_PRINCIPLED"), None)
    if shader is None:
        shader = nodes.new("ShaderNodeBsdfPrincipled")
        output = next((node for node in nodes if node.type == "OUTPUT_MATERIAL"), None)
        if output is None:
            output = nodes.new("ShaderNodeOutputMaterial")
        links.new(shader.outputs["BSDF"], output.inputs["Surface"])
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    links.new(texture.outputs["Color"], shader.inputs["Base Color"])



def normalize_meshes_to_armature(meshes, armature) -> None:
    """Resize FBX mesh vertices to the actual Mixamo rest-pose bone envelope.

    The FBX import can contain a full-size armature and a mesh whose local
    coordinates are much smaller than the rig. Correct mesh data before the
    glTF exporter creates skin and inverse-bind matrices.
    """
    armature.data.pose_position = "REST"
    bpy.context.view_layer.update()

    rig_points = []
    for bone in armature.data.bones:
        rig_points.append(armature.matrix_world @ bone.head_local)
        rig_points.append(armature.matrix_world @ bone.tail_local)
    if len(rig_points) < 4:
        raise RuntimeError("Cannot calculate Kiko Mixamo rig bounds")

    rig_min = Vector((
        min(point.x for point in rig_points),
        min(point.y for point in rig_points),
        min(point.z for point in rig_points),
    ))
    rig_max = Vector((
        max(point.x for point in rig_points),
        max(point.y for point in rig_points),
        max(point.z for point in rig_points),
    ))
    rig_size = rig_max - rig_min
    rig_max_dimension = max(rig_size.x, rig_size.y, rig_size.z)
    rig_center = (rig_min + rig_max) * 0.5
    if rig_max_dimension <= 1e-6:
        raise RuntimeError("Kiko Mixamo rig has zero-sized rest bounds")

    corrected = 0
    for obj in meshes:
        corners = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
        mesh_min = Vector((
            min(point.x for point in corners),
            min(point.y for point in corners),
            min(point.z for point in corners),
        ))
        mesh_max = Vector((
            max(point.x for point in corners),
            max(point.y for point in corners),
            max(point.z for point in corners),
        ))
        mesh_size = mesh_max - mesh_min
        mesh_max_dimension = max(mesh_size.x, mesh_size.y, mesh_size.z)
        if mesh_max_dimension <= 1e-8:
            raise RuntimeError(f"Kiko mesh {obj.name!r} has zero-sized bounds")

        ratio = rig_max_dimension / mesh_max_dimension
        log(
            f"mesh/rig bounds before correction: mesh={obj.name!r}, "
            f"mesh_size={[round(v, 6) for v in mesh_size]}, "
            f"rig_size={[round(v, 6) for v in rig_size]}, ratio={ratio:.3f}"
        )
        if 5.0 <= ratio <= 500.0:
            world_to_local = obj.matrix_world.inverted_safe()
            mesh_center_local = world_to_local @ ((mesh_min + mesh_max) * 0.5)
            rig_center_local = world_to_local @ rig_center
            for vertex in obj.data.vertices:
                vertex.co = rig_center_local + (vertex.co - mesh_center_local) * ratio
            obj.data.update()
            obj.update_tag()
            corrected += 1
            log(
                f"corrected Kiko mesh {obj.name!r} by {ratio:.3f}x "
                "around its bind-pose centre to match the Mixamo rig"
            )

    bpy.context.view_layer.update()
    if corrected == 0:
        log("Kiko mesh dimensions already match the Mixamo rig; no correction applied")
    else:
        log(f"Kiko mesh normalization complete: {corrected} mesh object(s) corrected")


def prepare_textures(base_objects) -> None:
    used_images = []
    for obj in base_objects:
        if obj.type != "MESH":
            continue
        for material in obj.data.materials:
            if not material or not material.use_nodes or not material.node_tree:
                continue
            for node in material.node_tree.nodes:
                if node.type == "TEX_IMAGE" and node.image and node.image not in used_images:
                    used_images.append(node.image)

    if not used_images and TEXTURE_FALLBACK.is_file():
        image = bpy.data.images.load(str(TEXTURE_FALLBACK), check_existing=True)
        for obj in base_objects:
            if obj.type != "MESH":
                continue
            if len(obj.data.materials) == 0:
                obj.data.materials.append(bpy.data.materials.new(name="Kiko v5 Albedo"))
            for material in obj.data.materials:
                if material:
                    connect_texture(material, image)
        used_images.append(image)
        log("Using the new Meshy OBJ texture as the FBX material fallback")

    if not used_images:
        raise RuntimeError("The new Kiko FBX has no usable texture and no fallback PNG exists")

    temp_dir = MODEL_DIR / ".kiko-textures"
    temp_dir.mkdir(parents=True, exist_ok=True)
    for index, image in enumerate(used_images, start=1):
        width, height = image.size
        if width <= 0 or height <= 0:
            raise RuntimeError(f"Texture {image.name} has no decoded pixel data")
        scale = min(1.0, MAX_TEXTURE_SIZE / max(width, height))
        if scale < 1:
            image.scale(max(1, round(width * scale)), max(1, round(height * scale)))
        image.filepath_raw = str(temp_dir / f"kiko-v5-albedo-{index:02d}.jpg")
        image.file_format = "JPEG"
        image.save(quality=88)
        image.pack()
        log(
            f"texture {image.name}: {width}x{height} -> "
            f"{image.size[0]}x{image.size[1]} JPEG quality=88"
        )


def remove_import(objects, actions, images, keep_actions=None):
    keep_actions = keep_actions or set()
    for obj in list(objects):
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)
    for action in list(actions):
        if action not in keep_actions and action.name in bpy.data.actions:
            bpy.data.actions.remove(action)
    for image in list(images):
        if image.users == 0 and image.name in bpy.data.images:
            bpy.data.images.remove(image)


def read_glb_json(path: Path):
    data = path.read_bytes()
    if len(data) < 20:
        raise RuntimeError("Exported Kiko GLB is unexpectedly small")
    magic, version, total = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2 or total != len(data):
        raise RuntimeError("Exported Kiko GLB has an invalid header")
    chunk_length, chunk_type = struct.unpack_from("<II", data, 12)
    if chunk_type != 0x4E4F534A:
        raise RuntimeError("Exported Kiko GLB has no JSON metadata chunk")
    return json.loads(data[20 : 20 + chunk_length].decode("utf-8").rstrip(" \t\r\n\0"))


def main():
    if not SOURCE.is_dir():
        raise SystemExit(f"New Kiko source folder not found: {SOURCE}")
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    base_objects, base_actions, base_images, base_armature, base_action = import_fbx(SOURCE / "Idle.fbx")
    if not base_action:
        raise RuntimeError("Idle.fbx does not contain a usable Idle animation")
    base_meshes = [obj for obj in base_objects if obj.type == "MESH"]
    if not base_meshes:
        raise RuntimeError("Idle.fbx contains no character mesh")
    base_bone_count = len(base_armature.data.bones)
    if base_bone_count < 20:
        raise RuntimeError(f"Base Kiko rig appears incomplete: only {base_bone_count} bones")
    log(
        f"base rig={base_armature.name!r}, bones={base_bone_count}, "
        f"mesh vertices={sum(len(obj.data.vertices) for obj in base_meshes):,}"
    )

    normalize_meshes_to_armature(base_meshes, base_armature)
    prepare_textures(base_objects)
    copied_actions = [("Idle", copy_and_retarget_action(base_action, "Idle", base_armature, base_armature))]

    for filename, label in ANIMATIONS[1:]:
        objects, actions, images, armature, action = import_fbx(SOURCE / filename)
        try:
            if not action:
                raise RuntimeError(f"{filename} contains no usable Mixamo animation action")
            if len(armature.data.bones) < 20:
                raise RuntimeError(f"{filename} has an incomplete skeleton")
            copied = copy_and_retarget_action(action, label, armature, base_armature)
            copied_actions.append((label, copied))
        finally:
            remove_import(objects, actions, images, keep_actions={a for _, a in copied_actions})

    if len(copied_actions) < 7:
        raise RuntimeError(f"Only {len(copied_actions)} Kiko actions imported; expected at least 7")

    animation_data = base_armature.animation_data_create()
    animation_data.action = None
    for track in list(animation_data.nla_tracks):
        animation_data.nla_tracks.remove(track)

    # Export only the explicitly named clips; the original imported base take
    # is already copied as "Idle" and would otherwise create a duplicate take.
    if base_action and base_action.name in bpy.data.actions:
        bpy.data.actions.remove(base_action)

    for label, action in copied_actions:
        action.name = label
        start = int(round(action.frame_range[0]))
        track = animation_data.nla_tracks.new()
        track.name = label
        strip = track.strips.new(label, start, action)
        strip.action = action
        strip.blend_type = "REPLACE"
        strip.extrapolation = "NOTHING"
        log(f"NLA clip ready: {label} ({action.frame_range[1] - action.frame_range[0]:.1f} frames)")

    bpy.ops.object.select_all(action="DESELECT")
    for obj in base_objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = base_armature
    bpy.context.scene.frame_start = 1
    bpy.context.scene.frame_end = max(int(round(action.frame_range[1])) for _, action in copied_actions)

    if not hasattr(bpy.ops.export_scene, "gltf"):
        try:
            bpy.ops.preferences.addon_enable(module="io_scene_gltf2")
        except Exception as exc:
            raise RuntimeError(f"Blender glTF exporter is unavailable: {exc}") from exc
    if not hasattr(bpy.ops.export_scene, "gltf"):
        raise RuntimeError("Blender glTF export operator is not installed")

    exporter = bpy.ops.export_scene.gltf
    export_available = {prop.identifier for prop in exporter.get_rna_type().properties}
    requested_export = {
        "filepath": str(OUTPUT),
        "export_format": "GLB",
        "use_selection": True,
        "export_animations": True,
        "export_animation_mode": "ACTIONS",
        "export_force_sampling": True,
        "export_skins": True,
        "export_materials": "EXPORT",
        "export_image_format": "JPEG",
        "export_jpeg_quality": 88,
        "export_cameras": False,
        "export_lights": False,
        "export_apply": True,
    }
    export_options = {
        key: value for key, value in requested_export.items()
        if key in export_available
    }
    log(f"Blender glTF exporter options: {sorted(export_options)}")
    exporter(**export_options)

    gltf = read_glb_json(OUTPUT)
    animation_names = [item.get("name", "") for item in gltf.get("animations", [])]
    log(f"GLB exported: {OUTPUT.stat().st_size:,} bytes")
    log(f"GLB bones/skins={len(gltf.get('skins', []))}, meshes={len(gltf.get('meshes', []))}")
    log(f"GLB animations ({len(animation_names)}): {animation_names}")

    normalized = [name.lower() for name in animation_names]
    required = [
        "idle",
        "walking",
        "running",
        "walking backwards",
        "crouched walking",
        "injured hurting idle",
        "dying",
    ]
    missing = [label for label in required if not any(label in name for name in normalized)]
    if missing:
        raise RuntimeError(
            f"GLB is missing required Mixamo animations: {missing}; exported={animation_names}"
        )
    if not gltf.get("skins") or not gltf.get("meshes"):
        raise RuntimeError("Kiko GLB is missing its skinned mesh or skeleton")

    log("KIKO V5 READY: rig, texture and all required Mixamo animations validated")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        log(f"FATAL: {exc}")
        raise
