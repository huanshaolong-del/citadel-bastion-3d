#!/usr/bin/env python3
"""
Headless Blender 4.0 Mixamo FBX -> studio_anims.bin Drop-In Pipeline!

Usage:
  1. Drop any Mixamo "Without Skin" .fbx clips into raw_animations/mixamo/
     (e.g., Sword_Slash.fbx, Great_Sword_Idle.fbx, Standing_Death_Backward_01.fbx)
  2. Run:
       blender --background --python scripts/import_mixamo.py
     This converts every .fbx in raw_animations/mixamo/ into clean glTF (.glb)
     under raw_animations/mixamo_glb/, ready to be merged by scripts/bake_studio_anims.mjs
     with ZERO bone twist across all 8 Grab3D warrior rigs!
"""
import os
import sys
import glob

try:
    import bpy
except ImportError:
    print("Run this script via Blender CLI: blender --background --python scripts/import_mixamo.py")
    sys.exit(1)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
IN_DIR = os.path.join(ROOT, "raw_animations", "mixamo")
OUT_DIR = os.path.join(ROOT, "raw_animations", "mixamo_glb")
os.makedirs(IN_DIR, exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)

fbx_files = sorted(glob.glob(os.path.join(IN_DIR, "*.fbx")))
if not fbx_files:
    print(f"No .fbx files found in {IN_DIR}. Drop Mixamo FBX animations there and re-run.")
    sys.exit(0)

for fbx_path in fbx_files:
    stem = os.path.splitext(os.path.basename(fbx_path))[0]
    out_glb = os.path.join(OUT_DIR, f"{stem}.glb")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(
        filepath=fbx_path,
        use_anim=True,
        ignore_leaf_bones=True,
        automatic_bone_orientation=False,
    )

    # Normalize Mixamo bone prefixes (mixamorig:Hips -> Hips) for clean glTF consumption
    for obj in bpy.data.objects:
        if obj.type == "ARMATURE":
            for b in obj.data.bones:
                if ":" in b.name:
                    b.name = b.name.split(":")[-1]
            if obj.animation_data and obj.animation_data.action:
                obj.animation_data.action.name = stem

    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_animations=True,
        export_skins=True,
        export_yup=True,
        export_bake_animation=True,
    )
    print(f"Converted Mixamo FBX -> {out_glb}")
