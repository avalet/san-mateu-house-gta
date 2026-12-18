import os
import bpy

out_dir = r"C:\Users\user\.gemini\antigravity\scratch\san_mateu_house\assets"
os.makedirs(out_dir, exist_ok=True)
out_path = os.path.join(out_dir, "19_carrer_st_francesc.glb")

c_pre = bpy.data.collections.get("06_Original_PreDemo_Optional")
prev_col_vp = c_pre.hide_viewport if c_pre else False
prev_col_rd = c_pre.hide_render if c_pre else False
prev_obj_states = {}

if c_pre:
    c_pre.hide_viewport = False
    c_pre.hide_render = False
    for obj in c_pre.objects:
        prev_obj_states[obj.name] = (obj.hide_viewport, obj.hide_get(), obj.hide_render)
        obj.hide_viewport = False
        obj.hide_set(False)
        obj.hide_render = False

try:
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
        export_cameras=False,
        export_lights=False,
    )
finally:
    if c_pre:
        for obj in c_pre.objects:
            if obj.name in prev_obj_states:
                hv, hg, hr = prev_obj_states[obj.name]
                obj.hide_viewport = hv
                obj.hide_set(hg)
                obj.hide_render = hr
        c_pre.hide_viewport = prev_col_vp
        c_pre.hide_render = prev_col_rd

print("GLB_EXPORTED:", out_path, "SIZE:", os.path.getsize(out_path))
