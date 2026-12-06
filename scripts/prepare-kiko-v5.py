#!/usr/bin/env python3
"""Build a single optimized GLB from the newly uploaded Mixamo Kiko files."""
from __future__ import annotations

import json
import math
import re
import struct
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "Kiko v.5 New"
MODEL_DIR = ROOT / "artifacts" / "3d-game" / "public" / "models"
OUTPUT = MODEL_DIR / "kiko-v5.glb"
OBJ_SOURCE_DIR = (
    SOURCE / "Meshy_AI_Cozy_Streetwear_Portrait_20261205_texture_remesh_quad_obj 2"
)
OBJ_SOURCE = OBJ_SOURCE_DIR / "Meshy_AI_Cozy_Streetwear_Portrait_20261205_texture_remesh_quad.obj"
TEXTURE_FALLBACK = OBJ_SOURCE_DIR / "Meshy_AI_Cozy_Streetwear_Portrait_20261205_texture_remesh_quad.png"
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


def action_motion_curve_count(action) -> int:
    dynamic = 0
    for curve in get_fcurves(action):
        values = [point.co.y for point in curve.keyframe_points]
        if len(values) > 1 and max(values) - min(values) > 1e-5:
            dynamic += 1
    return dynamic


def compatible_action_slot(action, armature):
    slots = list(getattr(action, "slots", []))
    if not slots:
        return None
    # Blender 4.4+ Actions are slotted. A copied FBX Action can retain a slot
    # linked to its temporary source armature; explicitly choose a compatible
    # Object slot for the final base armature.
    candidates = [
        slot for slot in slots
        if getattr(slot, "target_id_type", "OBJECT") in {"OBJECT", "UNSPECIFIED"}
    ]
    return candidates[0] if candidates else slots[0]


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
    """Retarget Mixamo clips using the matching local bone basis.

    All eight supplied FBX files use the exact same 33-bone rest pose as
    Idle.fbx (verified below). Preserve the source bone-local transforms
    directly; baking absolute armature-space matrices into each child caused
    spurious multi-metre translation channels on shoulders, head and fingers.
    """
    source_lookup = {
        normalized_bone_name(bone.name): bone
        for bone in source_armature.pose.bones
    }
    target_lookup = {
        normalized_bone_name(bone.name): bone
        for bone in target_armature.pose.bones
    }
    shared = set(source_lookup) & set(target_lookup)
    ratio = len(shared) / max(1, len(source_lookup))
    if ratio < 0.85:
        raise RuntimeError(
            f"Skeleton mismatch for {label}: only {len(shared)}/{len(source_lookup)} "
            "Mixamo bones match the base rig"
        )

    source_curves = get_fcurves(action)
    if not source_curves:
        raise RuntimeError(f"Animation {label} has no source F-curves")
    source_dynamic = action_motion_curve_count(action)
    if source_dynamic == 0:
        raise RuntimeError(f"Animation {label} contains no changing source F-curves")

    source_anim = source_armature.animation_data_create()
    source_anim.action = action
    source_slot = compatible_action_slot(action, source_armature)
    if source_slot is not None and hasattr(source_anim, "action_slot"):
        source_anim.action_slot = source_slot

    # Compare rest matrices in world space before copying local channels.
    max_rest_translation = 0.0
    max_rest_rotation = 0.0
    for normalized, source_bone in source_lookup.items():
        target_bone = target_lookup.get(normalized)
        if target_bone is None:
            continue
        source_rest = source_armature.matrix_world @ source_bone.bone.matrix_local
        target_rest = target_armature.matrix_world @ target_bone.bone.matrix_local
        rest_delta = source_rest.inverted_safe() @ target_rest
        max_rest_translation = max(
            max_rest_translation,
            rest_delta.to_translation().length,
        )
        max_rest_rotation = max(
            max_rest_rotation,
            rest_delta.to_quaternion().angle,
        )

    log(
        f"  local-basis retarget {label}: matched bones={len(shared)}, "
        f"max rest translation delta={max_rest_translation:.5f} m, "
        f"max rest rotation delta={math.degrees(max_rest_rotation):.2f} deg"
    )
    if max_rest_translation > 0.005 or max_rest_rotation > math.radians(2.0):
        raise RuntimeError(
            f"Animation {label} rest pose does not match the Kiko base rig; "
            "refusing unsafe local-basis retarget"
        )

    start = int(round(action.frame_range[0]))
    end = int(round(action.frame_range[1]))
    frames = list(range(start, end + 1))
    if len(frames) < 2:
        raise RuntimeError(f"Animation {label} has fewer than two sample frames")

    target_names = {
        normalized_bone_name(bone.name): bone.name
        for bone in target_armature.pose.bones
    }
    pose_samples = []
    source_pose_change = 0.0
    previous_signature = None
    scene = bpy.context.scene
    previous_frame = scene.frame_current

    for frame in frames:
        scene.frame_set(frame)
        bpy.context.view_layer.update()
        frame_pose = {}
        signature = []
        for normalized, source_bone in source_lookup.items():
            target_name = target_lookup[normalized].name if normalized in target_lookup else None
            if target_name is None or normalized not in target_names:
                continue
            rotation_mode = source_bone.rotation_mode
            rotation_value = (
                tuple(source_bone.rotation_quaternion)
                if rotation_mode == "QUATERNION"
                else tuple(source_bone.rotation_axis_angle)
                if rotation_mode == "AXIS_ANGLE"
                else tuple(source_bone.rotation_euler)
            )
            values = {
                "location": tuple(source_bone.location),
                "rotation_mode": rotation_mode,
                "rotation": rotation_value,
                "scale": tuple(source_bone.scale),
            }
            frame_pose[target_name] = values
            signature.extend(values["location"])
            signature.extend(values["rotation"])
            signature.extend(values["scale"])

        if previous_signature is not None:
            source_pose_change = max(
                source_pose_change,
                max(
                    (abs(a - b) for a, b in zip(signature, previous_signature)),
                    default=0.0,
                ),
            )
        previous_signature = signature
        pose_samples.append((frame, frame_pose))

    scene.frame_set(previous_frame)
    bpy.context.view_layer.update()
    if source_pose_change <= 1e-5:
        raise RuntimeError(
            f"Source FBX animation {label} does not change the evaluated pose on its rig"
        )

    target_anim = target_armature.animation_data_create()
    target_anim.action = None
    if hasattr(target_anim, "use_nla"):
        target_anim.use_nla = False

    copied = bpy.data.actions.new(name=label)
    target_anim.action = copied
    target_slot = copied.slots.new(id_type="OBJECT", name=target_armature.name)
    target_anim.action_slot = target_slot

    for frame, frame_pose in pose_samples:
        scene.frame_set(frame)
        for target_name, values in frame_pose.items():
            target_bone = target_armature.pose.bones.get(target_name)
            if target_bone is None:
                continue
            target_bone.rotation_mode = values["rotation_mode"]
            target_bone.location = values["location"]
            target_bone.scale = values["scale"]
            if values["rotation_mode"] == "QUATERNION":
                target_bone.rotation_quaternion = values["rotation"]
                rotation_path = "rotation_quaternion"
            elif values["rotation_mode"] == "AXIS_ANGLE":
                target_bone.rotation_axis_angle = values["rotation"]
                rotation_path = "rotation_axis_angle"
            else:
                target_bone.rotation_euler = values["rotation"]
                rotation_path = "rotation_euler"

            target_bone.keyframe_insert(data_path="location", frame=frame, group=target_name)
            target_bone.keyframe_insert(data_path=rotation_path, frame=frame, group=target_name)
            target_bone.keyframe_insert(data_path="scale", frame=frame, group=target_name)

    copied = target_anim.action
    if copied is None:
        raise RuntimeError(f"Blender failed to create a baked Action for {label}")
    copied.name = label
    target_slot = getattr(target_anim, "action_slot", None)
    if target_slot is None:
        raise RuntimeError(f"Baked Action {label} has no slot bound to the target armature")

    for curve in get_fcurves(copied):
        for point in curve.keyframe_points:
            point.interpolation = "LINEAR"
        curve.update()

    dynamic_curves = action_motion_curve_count(copied)
    if dynamic_curves == 0:
        raise RuntimeError(f"Baked Action {label} contains no changing F-curves")
    copied.use_fake_user = True
    log(
        f"  baked local-basis retarget {label}: skeleton overlap={ratio:.0%}, "
        f"source dynamic curves={source_dynamic}, target dynamic curves={dynamic_curves}, "
        f"frames={len(frames)}, target slot={target_slot.identifier}"
    )
    verify_action_evaluates_on_rig(copied, target_slot, target_armature, label)
    return copied

def evaluated_rig_signature(armature):
    bpy.context.view_layer.update()
    values = []
    for pose_bone in armature.pose.bones:
        matrix = pose_bone.matrix
        values.extend(component for row in matrix for component in row)
    return values


def verify_action_evaluates_on_rig(action, slot, armature, label):
    """Prove the slotted Action actually animates the final Idle.fbx armature."""
    animation_data = armature.animation_data_create()
    previous_action = animation_data.action
    previous_slot = getattr(animation_data, "action_slot", None)
    scene = bpy.context.scene
    previous_frame = scene.frame_current

    try:
        animation_data.action = action
        if slot is not None and hasattr(animation_data, "action_slot"):
            animation_data.action_slot = slot

        start = int(round(action.frame_range[0]))
        end = int(round(action.frame_range[1]))
        sample_frames = sorted({start, max(start, (start + end) // 2), end})
        signatures = []
        for frame in sample_frames:
            scene.frame_set(frame)
            signatures.append(evaluated_rig_signature(armature))

        maximum_delta = 0.0
        for first, second in zip(signatures, signatures[1:]):
            maximum_delta = max(
                maximum_delta,
                max((abs(a - b) for a, b in zip(first, second)), default=0.0),
            )

        if maximum_delta <= 1e-5:
            raise RuntimeError(
                f"Action {label!r} has moving F-curves but does not animate the "
                f"target rig through its Action Slot ({getattr(slot, 'identifier', None)}); "
                "refusing to export a static character"
            )

        log(
            f"  evaluated rig motion {label}: max pose delta={maximum_delta:.6f}, "
            f"frames={sample_frames}"
        )
    finally:
        animation_data.action = previous_action
        if previous_action is not None and previous_slot is not None and hasattr(animation_data, "action_slot"):
            animation_data.action_slot = previous_slot
        scene.frame_set(previous_frame)
        bpy.context.view_layer.update()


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
    previous_pose_position = armature.data.pose_position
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

    # Restore the imported armature's animation mode after measuring its
    # bind-pose dimensions. Leaving this at REST makes Blender ignore every
    # FBX/NLA action, which exports eight named but completely static clips.
    armature.data.pose_position = previous_pose_position or "POSE"
    if armature.data.pose_position != "POSE":
        armature.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    if corrected == 0:
        log("Kiko mesh dimensions already match the Mixamo rig; no correction applied")
    else:
        log(f"Kiko mesh normalization complete: {corrected} mesh object(s) corrected")
    log(f"Restored Mixamo armature pose mode: {armature.data.pose_position}")


def install_original_obj_mesh(skinned_mesh, armature) -> None:
    """Replace only the FBX surface with the original textured OBJ surface.

    Keep the Idle.fbx armature and its weights, transferring those weights to
    OBJ vertices by nearest rest-pose vertex. This preserves the source mesh's
    UVs/topology/material while keeping the Mixamo skin and all FBX clips.
    """
    if not OBJ_SOURCE.is_file():
        raise RuntimeError(f"Original Kiko OBJ not found: {OBJ_SOURCE}")
    if not TEXTURE_FALLBACK.is_file():
        raise RuntimeError(f"Original Kiko OBJ texture not found: {TEXTURE_FALLBACK}")
    if not hasattr(bpy.ops.wm, "obj_import"):
        raise RuntimeError("Blender OBJ importer is not available")

    before_objects = set(bpy.data.objects)
    before_images = set(bpy.data.images)
    bpy.ops.wm.obj_import(filepath=str(OBJ_SOURCE))
    imported_objects = set(bpy.data.objects) - before_objects
    imported_meshes = [obj for obj in imported_objects if obj.type == "MESH"]
    if not imported_meshes:
        raise RuntimeError("Original Kiko OBJ did not import a mesh")

    obj_mesh = max(imported_meshes, key=lambda obj: len(obj.data.vertices))
    source_mesh = skinned_mesh.data
    if not len(source_mesh.vertices) or not len(obj_mesh.data.vertices):
        raise RuntimeError("Kiko source or skinned mesh contains no vertices")
    if len(source_mesh.vertices) < 100:
        raise RuntimeError("Kiko FBX skin mesh unexpectedly contains fewer than 100 vertices")
    if len(skinned_mesh.vertex_groups) == 0:
        raise RuntimeError("Idle.fbx skinned mesh has no vertex groups to transfer")

    old_group_names = [group.name for group in skinned_mesh.vertex_groups]
    old_weights = []
    for vertex in source_mesh.vertices:
        old_weights.append([
            (skinned_mesh.vertex_groups[item.group].name, item.weight)
            for item in vertex.groups
            if item.group < len(skinned_mesh.vertex_groups) and item.weight > 0.00001
        ])

    new_data = obj_mesh.data.copy()
    new_data.name = "Kiko Original OBJ Geometry"

    # The OBJ and the FBX skin can have different object transforms and
    # coordinate bases even when their topology/index order is identical.
    # A bounding-box fit to bone endpoints is not a valid skin registration:
    # bone envelopes are smaller than the body surface and anisotropic fitting
    # distorts the body. Register OBJ vertices directly against the FBX skin
    # vertices in the exact mesh-local coordinate system used by its weights.
    topology_matches = (
        len(source_mesh.vertices) == len(new_data.vertices)
        and len(source_mesh.polygons) == len(new_data.polygons)
        and all(
            tuple(source_poly.vertices) == tuple(obj_poly.vertices)
            for source_poly, obj_poly in zip(source_mesh.polygons, new_data.polygons)
        )
    )
    if not topology_matches:
        raise RuntimeError(
            "Original OBJ and Idle.fbx skin topology differ; refusing unsafe weight transfer"
        )

    source_positions = np.asarray(
        [tuple(vertex.co) for vertex in source_mesh.vertices],
        dtype=np.float64,
    )
    obj_positions = np.asarray(
        [tuple(vertex.co) for vertex in new_data.vertices],
        dtype=np.float64,
    )
    design = np.column_stack((obj_positions, np.ones(len(obj_positions), dtype=np.float64)))

    try:
        coefficients, _residuals, rank, _singular = np.linalg.lstsq(
            design,
            source_positions,
            rcond=None,
        )
        affine_positions = design @ coefficients
        errors = np.linalg.norm(affine_positions - source_positions, axis=1)
        source_diagonal = float(np.linalg.norm(np.ptp(source_positions, axis=0)))
        rms_error = float(np.sqrt(np.mean(errors ** 2)))
        max_error = float(np.max(errors))
        linear = coefficients[:3, :]
        linear_scales = np.linalg.svd(linear, compute_uv=False)
        determinant = float(np.linalg.det(linear))
        rms_ratio = rms_error / max(source_diagonal, 1e-8)
        max_ratio = max_error / max(source_diagonal, 1e-8)

        affine_is_safe = (
            rank == 4
            and determinant > 1e-8
            and float(np.min(linear_scales)) >= 0.25
            and float(np.max(linear_scales)) <= 4.0
            and rms_ratio <= 0.035
            and max_ratio <= 0.12
        )
    except np.linalg.LinAlgError as exc:
        log(f"OBJ affine registration failed ({exc}); using the original FBX skin vertices")
        affine_is_safe = False
        rms_ratio = float("inf")
        max_ratio = float("inf")
        determinant = 0.0

    if affine_is_safe:
        for index, vertex in enumerate(new_data.vertices):
            vertex.co = Vector(tuple(float(value) for value in affine_positions[index]))
        registration_mode = "OBJ affine-registered to FBX skin coordinates"
    else:
        # Safe fallback: exact FBX skin positions keep the original Mixamo
        # weights and inverse-bind matrices coherent. We still preserve the
        # OBJ topology, UV layer and original Meshy texture/material below.
        for index, vertex in enumerate(new_data.vertices):
            vertex.co = source_mesh.vertices[index].co.copy()
        registration_mode = "FBX skin positions retained; original OBJ UVs/texture"

    log(
        f"OBJ-to-FBX skin registration: mode={registration_mode}, "
        f"vertices={len(new_data.vertices)}, "
        f"rms_error={rms_ratio:.5%}, max_error={max_ratio:.5%}, "
        f"affine_determinant={determinant:.6f}"
    )

    weight_sources = list(range(len(new_data.vertices)))
    distances = [0.0] * len(new_data.vertices)

    # Replace the FBX geometry, but keep the armature object, mesh object
    # transform, parent and existing Armature modifier.
    old_data = skinned_mesh.data
    skinned_mesh.data = new_data
    for group in list(skinned_mesh.vertex_groups):
        skinned_mesh.vertex_groups.remove(group)
    target_groups = {
        name: skinned_mesh.vertex_groups.new(name=name)
        for name in old_group_names
    }
    for target_index, source_index in enumerate(weight_sources):
        for group_name, weight in old_weights[source_index]:
            target_groups[group_name].add([target_index], weight, "REPLACE")

    # The OBJ's own UVs are essential: the original Meshy PNG is authored for
    # these coordinates, not necessarily for the FBX's embedded UV layer.
    if len(new_data.uv_layers) == 0:
        raise RuntimeError("Original Kiko OBJ has no UV map; cannot apply its Meshy texture")

    image = bpy.data.images.load(str(TEXTURE_FALLBACK), check_existing=True)
    image.colorspace_settings.name = "sRGB"
    image.pack()

    material = bpy.data.materials.new(name="Kiko Original OBJ Meshy Texture")
    material.use_nodes = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    shader = nodes.new("ShaderNodeBsdfPrincipled")
    shader.inputs["Roughness"].default_value = 1.0
    shader.inputs["Metallic"].default_value = 0.0
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    texture.interpolation = "Linear"
    links.new(texture.outputs["Color"], shader.inputs["Base Color"])
    links.new(shader.outputs["BSDF"], output.inputs["Surface"])
    new_data.materials.clear()
    new_data.materials.append(material)

    armature_modifiers = [modifier for modifier in skinned_mesh.modifiers if modifier.type == "ARMATURE"]
    if not armature_modifiers:
        modifier = skinned_mesh.modifiers.new(name="Kiko Mixamo Armature", type="ARMATURE")
        modifier.object = armature
        modifier.use_vertex_groups = True
    else:
        for modifier in armature_modifiers:
            modifier.object = armature
            modifier.use_vertex_groups = True

    new_data.update()
    skinned_mesh.update_tag()
    bpy.context.view_layer.update()

    max_distance = max(distances) if distances else 0.0
    mean_distance = sum(distances) / max(1, len(distances))
    log(
        "Original OBJ installed on Idle.fbx skin: "
        f"vertices={len(new_data.vertices)}, polygons={len(new_data.polygons)}, "
        f"uv_layers={len(new_data.uv_layers)}, topology_index_match={topology_matches}, "
        f"weight_transfer_mean={mean_distance:.6f}, weight_transfer_max={max_distance:.6f}, "
        f"texture={TEXTURE_FALLBACK.name}"
    )

    for obj in list(imported_objects):
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)
    for imported_image in set(bpy.data.images) - before_images:
        if imported_image.users == 0 and imported_image.name in bpy.data.images:
            bpy.data.images.remove(imported_image)
    if old_data.users == 0 and old_data.name in bpy.data.meshes:
        bpy.data.meshes.remove(old_data)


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
        # Also publish the albedo as a direct, non-hidden browser asset. The
        # game explicitly loads this file and assigns it to the Kiko material;
        # the GLB keeps its embedded copy as a safe fallback.
        if index == 1:
            browser_texture = MODEL_DIR / "kiko-v5-albedo.jpg"
            browser_texture.write_bytes(Path(image.filepath_raw).read_bytes())
            log(f"Published standalone Kiko albedo texture: {browser_texture}")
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


def read_glb_chunks(path: Path):
    data = path.read_bytes()
    if len(data) < 28:
        raise RuntimeError("Exported Kiko GLB is unexpectedly small")
    magic, version, total = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2 or total != len(data):
        raise RuntimeError("Exported Kiko GLB has an invalid header")

    json_length, json_type = struct.unpack_from("<II", data, 12)
    if json_type != 0x4E4F534A:
        raise RuntimeError("Exported Kiko GLB has no JSON metadata chunk")
    gltf = json.loads(data[20 : 20 + json_length].decode("utf-8").rstrip(" \t\r\n\0"))

    bin_header = 20 + json_length
    if bin_header + 8 > len(data):
        raise RuntimeError("Exported Kiko GLB has no binary chunk")
    bin_length, bin_type = struct.unpack_from("<II", data, bin_header)
    if bin_type != 0x004E4942:
        raise RuntimeError("Exported Kiko GLB has an invalid binary chunk")
    binary = data[bin_header + 8 : bin_header + 8 + bin_length]
    return gltf, binary


def rotate_gltf_vector(vector, rotation, inverse=False):
    """Rotate a vector by a glTF [x, y, z, w] quaternion."""
    x, y, z, w = (float(value) for value in rotation)
    length = math.sqrt(x * x + y * y + z * z + w * w)
    if length <= 1e-8:
        raise RuntimeError("Kiko Armature node has an invalid zero-length rotation")
    x, y, z, w = x / length, y / length, z / length, w / length
    if inverse:
        x, y, z = -x, -y, -z

    vx, vy, vz = vector
    tx = 2.0 * (y * vz - z * vy)
    ty = 2.0 * (z * vx - x * vz)
    tz = 2.0 * (x * vy - y * vx)
    return (
        vx + w * tx + y * tz - z * ty,
        vy + w * ty + z * tx - x * tz,
        vz + w * tz + x * ty - y * tx,
    )


def compensate_glb_armature_scale_on_positions(path: Path):
    """Put the FBX mesh into the Armature's local Y-up skin basis.

    The FBX Armature object is exported with a +90 degree X rotation and a
    0.01 scale, while the Hips rest basis is counter-rotated by -90 degrees.
    The skeleton is therefore Y-up in the game but the sibling mesh would be
    left Z-up. Rotate POSITION/NORMAL into the Armature's local basis, then
    undo the duplicated 0.01 POSITION scale. Inverse-bind matrices and all
    joint weights remain unchanged; this is a mesh-basis conversion, not a
    skeleton retarget.
    """
    data = path.read_bytes()
    if len(data) < 28:
        raise RuntimeError("Cannot compensate Kiko GLB: file is too small")
    magic, version, total = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or version != 2 or total != len(data):
        raise RuntimeError("Cannot compensate Kiko GLB: invalid header")

    json_length, json_type = struct.unpack_from("<II", data, 12)
    if json_type != 0x4E4F534A:
        raise RuntimeError("Cannot compensate Kiko GLB: missing JSON chunk")
    gltf = json.loads(data[20 : 20 + json_length].decode("utf-8").rstrip(" \t\r\n\0"))
    bin_header = 20 + json_length
    bin_length, bin_type = struct.unpack_from("<II", data, bin_header)
    if bin_type != 0x004E4942:
        raise RuntimeError("Cannot compensate Kiko GLB: missing binary chunk")
    binary_start = bin_header + 8
    binary = bytearray(data[binary_start : binary_start + bin_length])

    parents = {}
    for parent_index, node in enumerate(gltf.get("nodes", [])):
        for child_index in node.get("children", []):
            parents[child_index] = parent_index

    scaled_accessors = set()
    rotated_normal_accessors = set()
    reports = []
    for node_index, node in enumerate(gltf.get("nodes", [])):
        if "skin" not in node or "mesh" not in node:
            continue
        ancestor = parents.get(node_index)
        armature_scale = None
        armature_rotation = [0.0, 0.0, 0.0, 1.0]
        armature_name = "unknown"
        while ancestor is not None:
            parent_node = gltf["nodes"][ancestor]
            scale = parent_node.get("scale", [1.0, 1.0, 1.0])
            if (
                len(scale) == 3
                and 0.0001 < min(abs(value) for value in scale) < 0.1
                and max(abs(value) for value in scale) - min(abs(value) for value in scale) < 1e-5
            ):
                armature_scale = abs(scale[0])
                armature_rotation = parent_node.get("rotation", armature_rotation)
                armature_name = parent_node.get("name", str(ancestor))
                break
            ancestor = parents.get(ancestor)

        if armature_scale is None or abs(armature_scale - 1.0) < 1e-5:
            continue
        factor = 1.0 / armature_scale
        if not 10.0 <= factor <= 1000.0:
            raise RuntimeError(f"Unexpected Kiko armature scale compensation factor: {factor:.4f}")

        angle = 2.0 * math.acos(min(1.0, abs(float(armature_rotation[3]))))
        mesh = gltf["meshes"][node["mesh"]]
        for primitive in mesh.get("primitives", []):
            attributes = primitive.get("attributes", {})
            accessor_index = attributes.get("POSITION")
            if accessor_index is None:
                continue

            if accessor_index not in scaled_accessors:
                accessor = gltf["accessors"][accessor_index]
                if accessor.get("componentType") != 5126 or accessor.get("type") != "VEC3":
                    raise RuntimeError("Kiko POSITION accessor must be a FLOAT VEC3 for safe basis correction")
                view = gltf["bufferViews"][accessor["bufferView"]]
                stride = view.get("byteStride", 12)
                if stride < 12:
                    raise RuntimeError(f"Invalid Kiko POSITION byte stride: {stride}")
                start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
                minimum = [float("inf")] * 3
                maximum = [float("-inf")] * 3
                world_y_min = float("inf")
                world_y_max = float("-inf")
                for vertex_index in range(accessor["count"]):
                    offset = start + vertex_index * stride
                    x, y, z = struct.unpack_from("<3f", binary, offset)
                    transformed = rotate_gltf_vector(
                        (x * factor, y * factor, z * factor),
                        armature_rotation,
                        inverse=True,
                    )
                    struct.pack_into("<3f", binary, offset, *transformed)
                    for axis in range(3):
                        minimum[axis] = min(minimum[axis], transformed[axis])
                        maximum[axis] = max(maximum[axis], transformed[axis])
                    # The Armature node applies its own rotation to the newly
                    # converted vertices. Validate the final vertical span.
                    world_position = rotate_gltf_vector(transformed, armature_rotation)
                    world_y_min = min(world_y_min, world_position[1])
                    world_y_max = max(world_y_max, world_position[1])
                accessor["min"] = minimum
                accessor["max"] = maximum
                world_y_span = world_y_max - world_y_min
                if world_y_span < 1.0:
                    raise RuntimeError(
                        f"Kiko mesh basis conversion did not restore its Y-up height "
                        f"(world-Y span: {world_y_span:.3f} local units)"
                    )
                scaled_accessors.add(accessor_index)
            else:
                world_y_span = None

            normal_index = attributes.get("NORMAL")
            if normal_index is not None and normal_index not in rotated_normal_accessors:
                normal_accessor = gltf["accessors"][normal_index]
                if normal_accessor.get("componentType") != 5126 or normal_accessor.get("type") != "VEC3":
                    raise RuntimeError("Kiko NORMAL accessor must be a FLOAT VEC3 for axis correction")
                normal_view = gltf["bufferViews"][normal_accessor["bufferView"]]
                normal_stride = normal_view.get("byteStride", 12)
                if normal_stride < 12:
                    raise RuntimeError(f"Invalid Kiko NORMAL byte stride: {normal_stride}")
                normal_start = normal_view.get("byteOffset", 0) + normal_accessor.get("byteOffset", 0)
                for vertex_index in range(normal_accessor["count"]):
                    offset = normal_start + vertex_index * normal_stride
                    normal = struct.unpack_from("<3f", binary, offset)
                    transformed_normal = rotate_gltf_vector(normal, armature_rotation, inverse=True)
                    length = math.sqrt(sum(value * value for value in transformed_normal))
                    if length > 1e-8:
                        transformed_normal = tuple(value / length for value in transformed_normal)
                    struct.pack_into("<3f", binary, offset, *transformed_normal)
                rotated_normal_accessors.add(normal_index)

        reports.append((node.get("name", str(node_index)), armature_name, armature_scale, factor, math.degrees(angle), world_y_span))

    if not reports or not scaled_accessors:
        raise RuntimeError("Kiko GLB has no small scaled Armature parent to compensate")

    json_bytes = json.dumps(gltf, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    json_bytes += b" " * ((4 - len(json_bytes) % 4) % 4)
    bin_bytes = bytes(binary)
    new_total = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    output = (
        struct.pack("<4sII", b"glTF", 2, new_total)
        + struct.pack("<II", len(json_bytes), 0x4E4F534A)
        + json_bytes
        + struct.pack("<II", len(bin_bytes), 0x004E4942)
        + bin_bytes
    )
    path.write_bytes(output)
    for name, armature_name, scale, factor, angle, world_y_span in reports:
        log(
            f"GLB skin-space correction {name}: Armature={armature_name}, "
            f"scale={scale:.5f}, POSITION scale compensation={factor:.2f}x, "
            f"inverse Armature rotation={angle:.2f} deg, "
            f"validated world-Y mesh span={world_y_span:.3f}, "
            f"POSITION accessors={len(scaled_accessors)}, "
            f"NORMAL accessors={len(rotated_normal_accessors)}"
        )

def accessor_samples(gltf, binary, accessor_index):
    accessor = gltf["accessors"][accessor_index]
    view = gltf["bufferViews"][accessor["bufferView"]]
    formats = {
        5120: ("b", 1), 5121: ("B", 1),
        5122: ("h", 2), 5123: ("H", 2),
        5125: ("I", 4), 5126: ("f", 4),
    }
    components = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
    component_format, component_size = formats[accessor["componentType"]]
    component_count = components[accessor["type"]]
    item_size = component_size * component_count
    stride = view.get("byteStride", item_size)
    offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    values = []
    unpacker = "<" + component_format * component_count
    for sample_index in range(accessor["count"]):
        values.append(struct.unpack_from(unpacker, binary, offset + sample_index * stride))
    return values


def validate_glb_animations(path: Path, gltf):
    _gltf, binary = read_glb_chunks(path)
    animations = gltf.get("animations", [])
    if len(animations) != len(ANIMATIONS):
        raise RuntimeError(
            f"Expected {len(ANIMATIONS)} GLB animations, found {len(animations)}"
        )

    reports = []
    for animation in animations:
        dynamic_channels = 0
        animated_samples = 0
        max_samples = 0
        for channel in animation.get("channels", []):
            sampler = animation["samplers"][channel["sampler"]]
            input_samples = accessor_samples(gltf, binary, sampler["input"])
            output_samples = accessor_samples(gltf, binary, sampler["output"])
            max_samples = max(max_samples, len(input_samples))
            if len(input_samples) < 2 or len(output_samples) < 2:
                continue
            animated_samples += len(input_samples)
            target_node_index = channel["target"].get("node")
            target_node_name = (
                gltf.get("nodes", [])[target_node_index].get("name", "")
                if target_node_index is not None
                else ""
            )
            if channel["target"].get("path") == "translation" and normalized_bone_name(target_node_name) != "hips":
                translation_span = max(
                    max(sample[component] for sample in output_samples)
                    - min(sample[component] for sample in output_samples)
                    for component in range(len(output_samples[0]))
                )
                if translation_span > 0.25:
                    raise RuntimeError(
                        f"GLB animation {animation.get('name', '<unnamed>')} has an "
                        f"implausible {translation_span:.3f}m translation track on "
                        f"{target_node_name}; refusing a deformed skeleton"
                    )
            component_ranges = [
                max(sample[component] for sample in output_samples)
                - min(sample[component] for sample in output_samples)
                for component in range(len(output_samples[0]))
            ]
            if any(value > 1e-5 for value in component_ranges):
                dynamic_channels += 1

        name = animation.get("name", "<unnamed>")
        if dynamic_channels == 0:
            raise RuntimeError(
                f"GLB animation {name!r} is a static pose: all exported channels are constant"
            )
        reports.append((name, dynamic_channels, max_samples))
        log(
            f"GLB motion verified: {name}, dynamic channels={dynamic_channels}, "
            f"samples/channel={max_samples}"
        )

    return reports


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

    if len(base_meshes) != 1:
        raise RuntimeError(f"Expected one Idle.fbx skin mesh, found {len(base_meshes)}")
    install_original_obj_mesh(base_meshes[0], base_armature)
    normalize_meshes_to_armature(base_meshes, base_armature)
    prepare_textures(base_objects)
    log("Idle.fbx is the standing animation; remaining FBX files are exported as their named gameplay clips")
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
    if hasattr(animation_data, "use_nla"):
        animation_data.use_nla = True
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
        slot = compatible_action_slot(action, base_armature)
        if slot is None:
            raise RuntimeError(f"Animation {label} has no Action Slot compatible with the target armature")
        verify_action_evaluates_on_rig(action, slot, base_armature, label)
        if hasattr(strip, "action_slot"):
            strip.action_slot = slot
        strip.blend_type = "REPLACE"
        strip.extrapolation = "NOTHING"
        strip.blend_in = 0.0
        strip.blend_out = 0.0
        strip.repeat = 1.0
        strip.scale = 1.0
        strip.influence = 1.0
        strip.mute = False
        track.mute = False
        log(
            f"NLA clip ready: {label} ({action.frame_range[1] - action.frame_range[0]:.1f} frames), "
            f"slot={getattr(slot, 'identifier', None)}"
        )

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
        # Keep the 0.01 FBX armature transform on the Armature node.
        # Applying it to both the skinned vertices and the parent node makes
        # the visible OBJ skin 100x too small while the bones stay full-size.
        "export_apply": False,
    }
    export_options = {
        key: value for key, value in requested_export.items()
        if key in export_available
    }
    log(f"Blender glTF exporter options: {sorted(export_options)}")
    exporter(**export_options)

    compensate_glb_armature_scale_on_positions(OUTPUT)
    gltf, _binary = read_glb_chunks(OUTPUT)
    animation_names = [item.get("name", "") for item in gltf.get("animations", [])]
    log(f"GLB exported: {OUTPUT.stat().st_size:,} bytes")
    log(f"GLB bones/skins={len(gltf.get('skins', []))}, meshes={len(gltf.get('meshes', []))}")
    log(f"GLB animations ({len(animation_names)}): {animation_names}")
    validate_glb_animations(OUTPUT, gltf)

    # The character must ship with the original Meshy albedo embedded in this
    # GLB. A PNG/JPEG merely sitting next to the Blender sources is not enough.
    images = gltf.get("images", [])
    textures = gltf.get("textures", [])
    materials = gltf.get("materials", [])
    textured_materials = [
        material for material in materials
        if material.get("pbrMetallicRoughness", {}).get("baseColorTexture", {}).get("index") is not None
    ]
    if not images or not textures or not textured_materials:
        raise RuntimeError(
            "Kiko GLB has no embedded Meshy base-colour texture: "
            f"images={len(images)}, textures={len(textures)}, textured_materials={len(textured_materials)}"
        )
    for image in images:
        view_index = image.get("bufferView")
        if view_index is None:
            raise RuntimeError(f"Kiko texture {image.get('name', '<unnamed>')} is not embedded in the GLB")
        if gltf["bufferViews"][view_index].get("byteLength", 0) <= 1024:
            raise RuntimeError(f"Kiko texture {image.get('name', '<unnamed>')} is empty or truncated")
    for mesh in gltf.get("meshes", []):
        for primitive in mesh.get("primitives", []):
            if "TEXCOORD_0" not in primitive.get("attributes", {}):
                raise RuntimeError("Kiko skinned mesh has no TEXCOORD_0; the Meshy texture cannot map to the OBJ")

    position_spans = []
    for mesh in gltf.get("meshes", []):
        for primitive in mesh.get("primitives", []):
            position_accessor = gltf["accessors"][primitive["attributes"]["POSITION"]]
            minimum = position_accessor.get("min")
            maximum = position_accessor.get("max")
            if minimum and maximum:
                spans = [maximum[i] - minimum[i] for i in range(3)]
                position_spans.append(max(spans))
    largest_mesh_span = max(position_spans, default=0.0)
    if largest_mesh_span < 1.0:
        raise RuntimeError(
            f"Kiko visible OBJ geometry is too small in GLB ({largest_mesh_span:.5f} local units); "
            "refusing to publish an invisible character"
        )

    log(
        f"GLB texture verified: embedded images={len(images)}, "
        f"textures={len(textures)}, textured materials={len(textured_materials)}, "
        f"largest OBJ span={largest_mesh_span:.3f}"
    )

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
        # Blender background mode can report a Python traceback without
        # reliably propagating a failing process status in all runner builds.
        # Exit explicitly so GitHub Actions cannot publish a bad/static GLB.
        sys.exit(1)
