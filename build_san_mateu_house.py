"""
Parametric 3D recreation of 19 Carrer St Francesc, San Mateu, Spain.
Option A: Current Reality (July 2026 clean architectural shell) + hidden
toggleable 06_Original_PreDemo_Optional collection.

Coordinate System (meters):
  Y = 0.0   : North street exterior facade face (Carrer St Francesc)
  +Y        : South (into house), interior Y in [0.35, 8.12] (7.77 m)
  -X        : East (LEFT when facing facade from street), x_east_int = -1.22
  +X        : West (RIGHT when facing facade from street), tapering
              x_west_int(y) = 1.22 -> 1.00 (2.44 m front -> 2.22 m rear)
  Z = 0.0   : RDC floor top
"""

import os
import math
import bpy
import bmesh
from mathutils import Vector, Euler

# ==============================================================================
# 1. PARAMETRIC DIMENSIONS
# ==============================================================================
WALL_T = 0.25
Y_FAC_IN = 0.35
Y_REAR_IN = 8.12      # 8.12 - 0.35 = 7.77 m interior depth
Y_REAR_EXT = Y_REAR_IN + WALL_T

X_EAST_INT = -1.22
X_EAST_EXT = X_EAST_INT - WALL_T  # -1.47

def x_west_int(y):
    t = max(0.0, min(1.0, (y - Y_FAC_IN) / (Y_REAR_IN - Y_FAC_IN)))
    return 1.22 - 0.22 * t

def x_west_ext(y):
    return x_west_int(y) + WALL_T

# Floor elevations
Z_RDC = 0.00
Z_1F_BOT, Z_1F = 2.65, 2.85
Z_2F_BOT, Z_2F = 5.45, 5.65
Z_3F_BOT, Z_3F = 8.25, 8.45

# Stepped facade heights
X_STEP = 0.55         # Left ~2/3 (-1.47..+0.55) tall bulkhead; Right ~1/3 (+0.55..+1.47) low
Z_PARAPET_R = 9.25
Z_TOWER_FRONT = 10.85
Z_TOWER_BACK = 10.35
Y_BULKHEAD_BACK = 4.35

# ==============================================================================
# 2. SCENE RESET & COLLECTIONS (fast direct data API)
# ==============================================================================
for obj in list(bpy.data.objects):
    bpy.data.objects.remove(obj, do_unlink=True)
for col in list(bpy.data.collections):
    bpy.data.collections.remove(col)
for mesh in list(bpy.data.meshes):
    bpy.data.meshes.remove(mesh)
for mat in list(bpy.data.materials):
    bpy.data.materials.remove(mat)
for cam_d in list(bpy.data.cameras):
    bpy.data.cameras.remove(cam_d)
for light_d in list(bpy.data.lights):
    bpy.data.lights.remove(light_d)
for curve_d in list(bpy.data.curves):
    bpy.data.curves.remove(curve_d)

def make_col(name):
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c

c_ext   = make_col("01_Exterior_Shell_Facade")
c_struc = make_col("02_Structure_Ceilings_Stairs")
c_int   = make_col("03_Interior_Current_July2026")
c_roof  = make_col("04_Rooftop_Terrace")
c_neigh = make_col("05_Neighbors_Street")
c_pre   = make_col("06_Original_PreDemo_Optional")
c_cam   = make_col("07_Cameras_Lighting")

def link_only(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)

# ==============================================================================
# 3. PROCEDURAL PBR MATERIALS (Blender 5.3 compatible)
# ==============================================================================
def set_input(node, names, value):
    for n in names:
        if n in node.inputs:
            node.inputs[n].default_value = value
            return

def new_pbr(name, color, roughness=0.75, metallic=0.0, transmission=0.0,
            emission=None, emission_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    set_input(bsdf, ["Base Color"], (*color, 1.0))
    set_input(bsdf, ["Roughness"], roughness)
    set_input(bsdf, ["Metallic"], metallic)
    if transmission > 0.0:
        set_input(bsdf, ["Transmission Weight", "Transmission"], transmission)
    if emission is not None and emission_strength > 0.0:
        set_input(bsdf, ["Emission Color", "Emission"], (*emission, 1.0))
        set_input(bsdf, ["Emission Strength"], emission_strength)
    return m

def add_noise_bump(mat, scale=12.0, detail=6.0, strength=0.15, color2=None, streak_z=1.0):
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1.0, 1.0, streak_z)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = detail
    noise.inputs["Roughness"].default_value = 0.65
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = 0.02

    nt.links.new(tex_coord.outputs["Object"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    if color2 is not None:
        base_col = tuple(bsdf.inputs["Base Color"].default_value)
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = 'RGBA'
        mix.inputs["A"].default_value = base_col
        mix.inputs["B"].default_value = (*color2, 1.0)
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.35
        ramp.color_ramp.elements[1].position = 0.72
        nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], mix.inputs["Factor"])
        nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    return mat

def add_brick_grid(mat, col_a, col_b, mortar_col, scale=3.2, brick_w=0.33,
                   row_h=0.33, offset=0.0, mortar_sz=0.02, bump_strength=0.12, wall_mode=False):
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.offset = offset
    brick.inputs["Color1"].default_value = (*col_a, 1.0)
    brick.inputs["Color2"].default_value = (*col_b, 1.0)
    brick.inputs["Mortar"].default_value = (*mortar_col, 1.0)
    brick.inputs["Scale"].default_value = scale
    brick.inputs["Mortar Size"].default_value = mortar_sz
    brick.inputs["Mortar Smooth"].default_value = 0.1
    brick.inputs["Brick Width"].default_value = brick_w
    brick.inputs["Row Height"].default_value = row_h
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.015

    if wall_mode:
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        add_xy = nt.nodes.new("ShaderNodeMath")
        add_xy.operation = 'ADD'
        comb = nt.nodes.new("ShaderNodeCombineXYZ")
        nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
        nt.links.new(sep.outputs["X"], add_xy.inputs[0])
        nt.links.new(sep.outputs["Y"], add_xy.inputs[1])
        nt.links.new(add_xy.outputs["Value"], comb.inputs["X"])
        nt.links.new(sep.outputs["Z"], comb.inputs["Y"])
        nt.links.new(comb.outputs["Vector"], brick.inputs["Vector"])
    else:
        nt.links.new(tc.outputs["Object"], brick.inputs["Vector"])

    nt.links.new(brick.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(brick.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat

# Materials library
m_stucco       = add_noise_bump(new_pbr("Stucco_Beige_Weathered", (0.68, 0.58, 0.45), 0.90),
                                scale=4.2, detail=8.0, strength=0.22, color2=(0.44, 0.39, 0.31), streak_z=0.22)
m_stone        = add_noise_bump(new_pbr("Limestone_Ashlar", (0.76, 0.66, 0.48), 0.88),
                                scale=8.0, detail=9.0, strength=0.35, color2=(0.58, 0.49, 0.35))
m_door_green   = new_pbr("Door_Kelly_Green", (0.05, 0.36, 0.08), 0.40, metallic=0.15)
m_amber_glass  = add_noise_bump(new_pbr("Amber_Frosted_Glass", (0.85, 0.74, 0.46), 0.35, transmission=0.65),
                                scale=35.0, detail=3.0, strength=0.08)
m_balc_green   = new_pbr("Balcony_Green", (0.06, 0.45, 0.14), 0.42, metallic=0.25)
m_balc_blue    = new_pbr("Balcony_Blue",  (0.14, 0.44, 0.75), 0.38, metallic=0.65)
m_balc_red     = new_pbr("Balcony_Red",   (0.76, 0.24, 0.26), 0.38, metallic=0.65)
m_french_wood  = add_noise_bump(new_pbr("Wood_French_Door", (0.45, 0.24, 0.10), 0.48),
                                scale=14.0, detail=5.0, strength=0.10, color2=(0.32, 0.16, 0.06), streak_z=0.2)
m_dark_log     = add_noise_bump(new_pbr("Dark_Timber_Log", (0.11, 0.06, 0.03), 0.78),
                                scale=10.0, detail=8.0, strength=0.35, color2=(0.06, 0.03, 0.015), streak_z=0.15)
m_plaster      = add_noise_bump(new_pbr("Lime_Plaster_White", (0.91, 0.89, 0.85), 0.86),
                                scale=6.0, detail=5.0, strength=0.10, color2=(0.82, 0.79, 0.74))
m_tile_rdc     = add_brick_grid(new_pbr("Terracotta_RDC_Tile", (0.44, 0.18, 0.07), 0.26),
                                (0.46, 0.19, 0.08), (0.38, 0.15, 0.06), (0.30, 0.25, 0.20),
                                scale=3.3, brick_w=1.0, row_h=1.0, offset=0.0, mortar_sz=0.02, bump_strength=0.08)
m_tile_2f      = add_brick_grid(new_pbr("Clay_Tile_2F", (0.50, 0.19, 0.11), 0.62),
                                (0.52, 0.20, 0.12), (0.42, 0.16, 0.10), (0.36, 0.32, 0.28),
                                scale=3.5, brick_w=1.0, row_h=1.0, offset=0.0, mortar_sz=0.025, bump_strength=0.12)
m_screed       = add_noise_bump(new_pbr("Concrete_Screed", (0.58, 0.56, 0.52), 0.90),
                                scale=16.0, detail=7.0, strength=0.25, color2=(0.48, 0.46, 0.43))
m_terrace_br   = add_brick_grid(new_pbr("Terrace_Brick_Mossy", (0.58, 0.24, 0.13), 0.78),
                                (0.58, 0.24, 0.13), (0.34, 0.27, 0.14), (0.26, 0.24, 0.18),
                                scale=4.2, brick_w=0.65, row_h=0.32, offset=0.5, mortar_sz=0.025, bump_strength=0.18)
m_parapet_red  = add_noise_bump(new_pbr("Parapet_BrickRed", (0.60, 0.22, 0.12), 0.66),
                                scale=5.0, detail=5.0, strength=0.18, color2=(0.46, 0.16, 0.10))
m_rubble       = add_brick_grid(new_pbr("Rubble_Stone_Wall", (0.54, 0.49, 0.41), 0.92),
                                (0.58, 0.52, 0.44), (0.38, 0.35, 0.29), (0.26, 0.24, 0.20),
                                scale=4.5, brick_w=0.55, row_h=0.28, offset=0.45, mortar_sz=0.04, bump_strength=0.35, wall_mode=True)
m_red_brick    = add_brick_grid(new_pbr("Hollow_Red_Brick", (0.66, 0.26, 0.15), 0.85),
                                (0.68, 0.27, 0.16), (0.58, 0.22, 0.13), (0.44, 0.40, 0.36),
                                scale=4.5, brick_w=0.65, row_h=0.32, offset=0.5, mortar_sz=0.025, bump_strength=0.20, wall_mode=True)
m_skylight     = new_pbr("Fiberglass_Skylight", (0.94, 0.90, 0.78), 0.30, transmission=0.70,
                         emission=(0.95, 0.92, 0.82), emission_strength=0.25)
m_soot         = add_noise_bump(new_pbr("Soot_Flue", (0.07, 0.07, 0.07), 0.95),
                                scale=9.0, detail=6.0, strength=0.30, color2=(0.18, 0.17, 0.16))
m_clear_glass  = new_pbr("Window_Clear_Glass", (0.76, 0.84, 0.88), 0.08, transmission=0.85)
m_window_frame = new_pbr("Window_Frame_Grey", (0.62, 0.62, 0.60), 0.50)
m_cupboard     = new_pbr("Cupboard_Wood", (0.28, 0.16, 0.09), 0.65)
m_flush_door   = new_pbr("Flush_Door_Brown", (0.48, 0.29, 0.16), 0.58)
m_pvc_grey     = new_pbr("PVC_Grey", (0.68, 0.69, 0.68), 0.45)
m_iron_black   = new_pbr("Wrought_Iron_Black", (0.06, 0.06, 0.07), 0.40, metallic=0.85)
m_metal_galv   = new_pbr("Metal_Galvanized", (0.65, 0.67, 0.69), 0.32, metallic=0.90)
m_water_tank   = new_pbr("WaterTank_Beige", (0.58, 0.52, 0.42), 0.55)
m_barrel_tile  = add_noise_bump(new_pbr("Barrel_Tile_Dark", (0.34, 0.24, 0.19), 0.82),
                                scale=10.0, detail=6.0, strength=0.20, color2=(0.24, 0.17, 0.14))
m_ceramic      = new_pbr("Ceramic_White", (0.94, 0.94, 0.92), 0.18)
m_plaque_bg    = new_pbr("Plaque_BlueGreen", (0.12, 0.26, 0.22), 0.30)
m_brass        = new_pbr("Brass_Tap", (0.72, 0.56, 0.22), 0.30, metallic=0.90)
m_bulb_glow    = new_pbr("Lamp_WarmGlow", (1.0, 0.86, 0.55), 0.15,
                         emission=(1.0, 0.84, 0.48), emission_strength=8.0)

# Context materials
m_nb_grey      = add_noise_bump(new_pbr("Neighbor_Grey", (0.50, 0.50, 0.49), 0.88), scale=5.0, strength=0.18, color2=(0.38, 0.38, 0.37))
m_nb_yellow    = add_noise_bump(new_pbr("Neighbor_Yellow", (0.82, 0.67, 0.32), 0.84), scale=5.0, strength=0.15, color2=(0.72, 0.58, 0.26))
m_nb_plinth    = new_pbr("Neighbor_RedPlinth", (0.45, 0.13, 0.13), 0.78)
m_nb_pink      = new_pbr("Neighbor_PinkTrim", (0.68, 0.24, 0.28), 0.72)
m_garage_red   = new_pbr("Garage_Red", (0.52, 0.14, 0.12), 0.48, metallic=0.35)
m_street       = add_noise_bump(new_pbr("Street_Asphalt", (0.34, 0.33, 0.32), 0.92), scale=18.0, strength=0.25, color2=(0.26, 0.25, 0.24))
m_curb         = add_brick_grid(new_pbr("Sidewalk_Ribbed", (0.56, 0.54, 0.50), 0.88),
                                (0.58, 0.55, 0.51), (0.50, 0.48, 0.44), (0.35, 0.33, 0.30),
                                scale=12.0, brick_w=0.18, row_h=0.5, offset=0.0, mortar_sz=0.03, bump_strength=0.20)
m_bedding      = new_pbr("PreDemo_Bedding", (0.82, 0.79, 0.73), 0.88)
m_stainless    = new_pbr("PreDemo_Stainless", (0.72, 0.74, 0.76), 0.28, metallic=0.92)

# ==============================================================================
# 4. GEOMETRY HELPERS (BMESH)
# ==============================================================================
def make_mesh_obj(name, verts, faces, mat, col):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bm_verts = [bm.verts.new(v) for v in verts]
    for f in faces:
        bm.faces.new([bm_verts[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    if mat:
        obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj

def make_quad_prism(name, p0, p1, p2, p3, z0, z1, mat, col):
    """Extrude a 4-point XY footprint (p0..p3) from z0 to z1."""
    verts = [
        (p0[0], p0[1], z0), (p1[0], p1[1], z0), (p2[0], p2[1], z0), (p3[0], p3[1], z0),
        (p0[0], p0[1], z1), (p1[0], p1[1], z1), (p2[0], p2[1], z1), (p3[0], p3[1], z1),
    ]
    faces = [
        (0, 3, 2, 1), (4, 5, 6, 7),
        (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7),
    ]
    return make_mesh_obj(name, verts, faces, mat, col)

def make_box(name, x0, x1, y0, y1, z0, z1, mat, col, bevel=0.0):
    verts = [
        (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
        (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1),
    ]
    faces = [
        (0, 3, 2, 1), (4, 5, 6, 7),
        (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7),
    ]
    obj = make_mesh_obj(name, verts, faces, mat, col)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", 'BEVEL')
        mod.width = bevel
        mod.segments = 2
    return obj

def make_cyl_between(name, p1, p2, radius, mat, col, verts=10):
    v1, v2 = Vector(p1), Vector(p2)
    diff = v2 - v1
    length = diff.length
    if length < 1e-5:
        return None
    mid = (v1 + v2) * 0.5
    rot_mat = diff.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts,
                          radius1=radius, radius2=radius, depth=length)
    bmesh.ops.transform(bm, matrix=rot_mat, verts=bm.verts)
    for v in bm.verts:
        v.co += mid
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    if mat:
        obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj

def make_trap_slab(name, y0, y1, z0, z1, mat, col, hole=None):
    """Create a trapezoidal floor/ceiling slab following x_west_int(y), optionally with a rectangular stairwell hole (hx0, hx1, hy0, hy1)."""
    if hole is None:
        return make_quad_prism(
            name,
            (X_EAST_INT, y0), (x_west_int(y0), y0),
            (x_west_int(y1), y1), (X_EAST_INT, y1),
            z0, z1, mat, col
        )
    hx0, hx1, hy0, hy1 = hole
    # Split around the rectangular hole into 4 clean non-overlapping pieces
    objs = []
    if hy0 > y0 + 0.01:
        objs.append(make_quad_prism(f"{name}_N", (X_EAST_INT, y0), (x_west_int(y0), y0), (x_west_int(hy0), hy0), (X_EAST_INT, hy0), z0, z1, mat, col))
    if y1 > hy1 + 0.01:
        objs.append(make_quad_prism(f"{name}_S", (X_EAST_INT, hy1), (x_west_int(hy1), hy1), (x_west_int(y1), y1), (X_EAST_INT, y1), z0, z1, mat, col))
    if hx0 > X_EAST_INT + 0.01:
        objs.append(make_quad_prism(f"{name}_E", (X_EAST_INT, hy0), (hx0, hy0), (hx0, hy1), (X_EAST_INT, hy1), z0, z1, mat, col))
    if x_west_int(hy0) > hx1 + 0.01:
        objs.append(make_quad_prism(f"{name}_W", (hx1, hy0), (x_west_int(hy0), hy0), (x_west_int(hy1), hy1), (hx1, hy1), z0, z1, mat, col))
    return objs

# ==============================================================================
# 5. BUILD 01_Exterior_Shell_Facade
# ==============================================================================
# 5.1 Trapezoidal Side Walls & Rear Wall
# East wall: straight X in [X_EAST_EXT, X_EAST_INT], Y in [Y_FAC_IN, Y_REAR_EXT]
# Left side rises to Z_TOWER_FRONT up to Y_BULKHEAD_BACK, then steps down for rear sloped roof (Z 8.45 -> 7.45)
make_box("East_Wall_Front", X_EAST_EXT, X_EAST_INT, Y_FAC_IN, Y_BULKHEAD_BACK, 0.0, Z_TOWER_FRONT, m_stucco, c_ext)
make_mesh_obj(
    "East_Wall_Rear",
    [
        (X_EAST_EXT, Y_BULKHEAD_BACK, 0.0), (X_EAST_INT, Y_BULKHEAD_BACK, 0.0),
        (X_EAST_INT, Y_REAR_EXT, 0.0),      (X_EAST_EXT, Y_REAR_EXT, 0.0),
        (X_EAST_EXT, Y_BULKHEAD_BACK, 8.45), (X_EAST_INT, Y_BULKHEAD_BACK, 8.45),
        (X_EAST_INT, Y_REAR_EXT, 7.45),      (X_EAST_EXT, Y_REAR_EXT, 7.45),
    ],
    [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],
    m_stucco, c_ext
)

# West wall: tapered X following x_west_int(y)..x_west_ext(y), stops at Z_3F_BOT (8.25) so rooftop terrace is open across X!
make_quad_prism(
    "West_Wall_Front",
    (x_west_int(Y_FAC_IN), Y_FAC_IN), (x_west_ext(Y_FAC_IN), Y_FAC_IN),
    (x_west_ext(Y_BULKHEAD_BACK), Y_BULKHEAD_BACK), (x_west_int(Y_BULKHEAD_BACK), Y_BULKHEAD_BACK),
    0.0, Z_3F_BOT, m_stucco, c_ext
)
make_mesh_obj(
    "West_Wall_Rear",
    [
        (x_west_int(Y_BULKHEAD_BACK), Y_BULKHEAD_BACK, 0.0), (x_west_ext(Y_BULKHEAD_BACK), Y_BULKHEAD_BACK, 0.0),
        (x_west_ext(Y_REAR_EXT), Y_REAR_EXT, 0.0),           (x_west_int(Y_REAR_EXT), Y_REAR_EXT, 0.0),
        (x_west_int(Y_BULKHEAD_BACK), Y_BULKHEAD_BACK, 8.45),(x_west_ext(Y_BULKHEAD_BACK), Y_BULKHEAD_BACK, 8.45),
        (x_west_ext(Y_REAR_EXT), Y_REAR_EXT, 7.45),          (x_west_int(Y_REAR_EXT), Y_REAR_EXT, 7.45),
    ],
    [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],
    m_stucco, c_ext
)

# Rear South wall
make_quad_prism(
    "Rear_Wall_South",
    (X_EAST_EXT, Y_REAR_IN), (x_west_ext(Y_REAR_IN), Y_REAR_IN),
    (x_west_ext(Y_REAR_EXT), Y_REAR_EXT), (X_EAST_EXT, Y_REAR_EXT),
    0.0, 7.45, m_stucco, c_ext
)

# 5.2 Ground Floor Street Facade: Limestone Ashlar Surround + Kelly-Green Double Door
# Door opening X: -0.92..+0.92 (1.84m wide), Z: 0.0..2.30
# Limestone ashlar piers: 5 courses on left and right, plus heavy lintel courses
stone_courses = [(0.00, 0.46), (0.46, 0.92), (0.92, 1.38), (1.38, 1.84), (1.84, 2.30)]
for i, (zs, ze) in enumerate(stone_courses):
    make_box(f"Ashlar_Pier_L_{i}", X_EAST_EXT, -0.92, -0.02, Y_FAC_IN, zs, ze, m_stone, c_ext, bevel=0.012)
    make_box(f"Ashlar_Pier_R_{i}", 0.92, x_west_ext(0.0), -0.02, Y_FAC_IN, zs, ze, m_stone, c_ext, bevel=0.012)

# Heavy stone lintel across entire width (Z: 2.30..2.65)
make_box("Ashlar_Lintel_Main", X_EAST_EXT, x_west_ext(0.0), -0.02, Y_FAC_IN, 2.30, 2.65, m_stone, c_ext, bevel=0.012)

# House number plaque "19" centered above door on lintel
make_box("Plaque_19_Base", -0.10, 0.10, -0.04, -0.015, 2.40, 2.58, m_plaque_bg, c_ext, bevel=0.004)
bpy.ops.object.text_add(location=(0.0, -0.042, 2.445), rotation=(math.pi / 2, 0.0, 0.0))
t19 = bpy.context.active_object
t19.name = "Plaque_19_Text"
t19.data.body = "19"
t19.data.align_x = 'CENTER'
t19.data.size = 0.12
t19.data.extrude = 0.004
t19.data.materials.append(m_ceramic)
link_only(t19, c_ext)

# Vibrant kelly-green double door recessed at Y = 0.14
DOOR_Y0, DOOR_Y1 = 0.12, 0.18
# Outer frame
make_box("Door_Frame_Top", -0.92, 0.92, DOOR_Y0, DOOR_Y1, 2.24, 2.30, m_door_green, c_ext)
make_box("Door_Frame_L",   -0.92, -0.86, DOOR_Y0, DOOR_Y1, 0.00, 2.24, m_door_green, c_ext)
make_box("Door_Frame_R",    0.86,  0.92, DOOR_Y0, DOOR_Y1, 0.00, 2.24, m_door_green, c_ext)

# Build left & right door leaves (each 0.86m wide)
for side, lx0, lx1 in [("L", -0.86, 0.0), ("R", 0.0, 0.86)]:
    # Lower solid panel (Z: 0.02..0.74)
    make_box(f"Door_{side}_SolidPanel", lx0 + 0.01, lx1 - 0.01, DOOR_Y0 + 0.01, DOOR_Y1 - 0.01, 0.02, 0.74, m_door_green, c_ext)
    # Upper frame stiles & rails
    make_box(f"Door_{side}_Stile_Out", lx0 + 0.005, lx0 + 0.055, DOOR_Y0, DOOR_Y1, 0.74, 2.24, m_door_green, c_ext)
    make_box(f"Door_{side}_Stile_In",  lx1 - 0.055, lx1 - 0.005, DOOR_Y0, DOOR_Y1, 0.74, 2.24, m_door_green, c_ext)
    make_box(f"Door_{side}_MidRail",   lx0 + 0.01,  lx1 - 0.01,  DOOR_Y0, DOOR_Y1, 0.72, 0.78, m_door_green, c_ext)
    make_box(f"Door_{side}_TopRail",   lx0 + 0.01,  lx1 - 0.01,  DOOR_Y0, DOOR_Y1, 2.19, 2.24, m_door_green, c_ext)
    # Amber frosted glass behind grille
    make_box(f"Door_{side}_Glass", lx0 + 0.05, lx1 - 0.05, DOOR_Y0 + 0.025, DOOR_Y1 - 0.01, 0.78, 2.19, m_amber_glass, c_ext)
    # Signature diamond/V crisscross green security bars (3 diamond bays per leaf!)
    gx0, gx1 = lx0 + 0.07, lx1 - 0.07
    bw = (gx1 - gx0) / 3.0
    ymid = (DOOR_Y0 + DOOR_Y1) * 0.5 - 0.012
    zbot, zmid, ztop = 0.78, 1.48, 2.19
    for b in range(3):
        bx_l = gx0 + b * bw
        bx_r = bx_l + bw
        bx_c = (bx_l + bx_r) * 0.5
        # Vertical bar
        make_cyl_between(f"Grille_{side}_{b}_V", (bx_c, ymid, zbot), (bx_c, ymid, ztop), 0.008, m_door_green, c_ext, verts=6)
        # Diamond / X diagonals converging at mid-height collar
        make_cyl_between(f"Grille_{side}_{b}_D1", (bx_l + 0.02, ymid, zbot), (bx_c - 0.01, ymid, zmid), 0.008, m_door_green, c_ext, verts=6)
        make_cyl_between(f"Grille_{side}_{b}_D2", (bx_r - 0.02, ymid, zbot), (bx_c + 0.01, ymid, zmid), 0.008, m_door_green, c_ext, verts=6)
        make_cyl_between(f"Grille_{side}_{b}_U1", (bx_c - 0.01, ymid, zmid), (bx_l + 0.02, ymid, ztop), 0.008, m_door_green, c_ext, verts=6)
        make_cyl_between(f"Grille_{side}_{b}_U2", (bx_c + 0.01, ymid, zmid), (bx_r - 0.02, ymid, ztop), 0.008, m_door_green, c_ext, verts=6)
        # Center collar
        make_box(f"Grille_{side}_{b}_Collar", bx_c - 0.02, bx_c + 0.02, ymid - 0.012, ymid + 0.012, zmid - 0.025, zmid + 0.025, m_door_green, c_ext)

# Door handle (brass) on left leaf
make_box("Door_Handle_Plate", -0.09, -0.05, DOOR_Y0 - 0.01, DOOR_Y0, 0.94, 1.08, m_brass, c_ext)
make_cyl_between("Door_Handle_Lever", (-0.07, DOOR_Y0 - 0.03, 1.01), (-0.15, DOOR_Y0 - 0.03, 1.01), 0.009, m_brass, c_ext, verts=8)

# 5.3 1st Floor Facade (Z: 2.65..5.65) — French door + Juliette balcony shifted RIGHT (+X: 0.12..0.98)
FX0, FX1 = 0.12, 0.98
FZ0, FZ1 = 2.88, 5.05
make_box("Front_1F_Left",   X_EAST_EXT, FX0, 0.0, Y_FAC_IN, 2.65, 5.65, m_stucco, c_ext)
make_box("Front_1F_Right",  FX1, x_west_ext(0.0), 0.0, Y_FAC_IN, 2.65, 5.65, m_stucco, c_ext)
make_box("Front_1F_Sill",   FX0, FX1, 0.0, Y_FAC_IN, 2.65, FZ0, m_stucco, c_ext)
make_box("Front_1F_Header", FX0, FX1, 0.0, Y_FAC_IN, FZ1, 5.65, m_stucco, c_ext)

# Recessed wooden French door (Y = 0.22..0.28)
make_box("Balc_WoodDoor_L", FX0 + 0.02, (FX0 + FX1)/2 - 0.005, 0.22, 0.27, FZ0, FZ1 - 0.02, m_french_wood, c_ext)
make_box("Balc_WoodDoor_R", (FX0 + FX1)/2 + 0.005, FX1 - 0.02, 0.22, 0.27, FZ0, FZ1 - 0.02, m_french_wood, c_ext)
# Upper glazed panes on French door
make_box("Balc_Door_Glass_L", FX0 + 0.09, (FX0 + FX1)/2 - 0.06, 0.215, 0.275, 4.10, 4.92, m_clear_glass, c_ext)
make_box("Balc_Door_Glass_R", (FX0 + FX1)/2 + 0.06, FX1 - 0.09, 0.215, 0.275, 4.10, 4.92, m_clear_glass, c_ext)
# Small white vent louver in bottom-right panel (visible in 04_8548.jpg!)
make_box("Balc_Door_Vent", 0.65, 0.80, 0.21, 0.23, 3.00, 3.16, m_ceramic, c_ext)

# Shallow Juliette balcony (green concrete slab + green top rail + alternating blue & red/pink vertical bars)
make_box("Balcony_Slab_Green", -0.04, 1.12, -0.28, 0.02, 2.78, 2.90, m_balc_green, c_ext, bevel=0.015)
# Top green rail (front + sides)
make_cyl_between("Balc_TopRail_F", (-0.01, -0.25, 3.88), (1.09, -0.25, 3.88), 0.016, m_balc_green, c_ext, verts=10)
make_cyl_between("Balc_TopRail_L", (-0.01, 0.00, 3.88),  (-0.01, -0.25, 3.88), 0.016, m_balc_green, c_ext, verts=10)
make_cyl_between("Balc_TopRail_R", (1.09, 0.00, 3.88),   (1.09, -0.25, 3.88), 0.016, m_balc_green, c_ext, verts=10)
# Alternating light-blue & pink-red vertical bars (9 front bars)
for i in range(9):
    bx = -0.01 + i * (1.10 / 8.0)
    bar_mat = m_balc_blue if i % 2 == 0 else m_balc_red
    make_cyl_between(f"Balc_Bar_{i}", (bx, -0.25, 2.88), (bx, -0.25, 3.88), 0.012, bar_mat, c_ext, verts=8)

# Small red-and-blue striped awning ledge directly above 1F opening (04_8548.jpg / 09_c048.jpg)
for s in range(7):
    sx0 = 0.04 + s * (1.02 / 7.0)
    sx1 = sx0 + (1.02 / 7.0)
    smat = m_balc_red if s % 2 == 0 else m_balc_blue
    make_box(f"Awning_Ledge_{s}", sx0, sx1, -0.20, 0.0, 5.18, 5.25, smat, c_ext)

# 5.4 2nd Floor Facade (Z: 5.65..8.45) — Square casement window aligned above balcony (X: 0.12..0.96, Z: 6.55..7.55)
WX0, WX1 = 0.12, 0.96
WZ0, WZ1 = 6.55, 7.55
make_box("Front_2F_Left",   X_EAST_EXT, WX0, 0.0, Y_FAC_IN, 5.65, 8.45, m_stucco, c_ext)
make_box("Front_2F_Right",  WX1, x_west_ext(0.0), 0.0, Y_FAC_IN, 5.65, 8.45, m_stucco, c_ext)
make_box("Front_2F_Sill",   WX0, WX1, 0.0, Y_FAC_IN, 5.65, WZ0, m_stucco, c_ext)
make_box("Front_2F_Header", WX0, WX1, 0.0, Y_FAC_IN, WZ1, 8.45, m_stucco, c_ext)
# Recessed 2-leaf casement window
make_box("Win_2F_Frame_Outer_B", WX0, WX1, 0.22, 0.29, WZ0, WZ0 + 0.04, m_window_frame, c_ext)
make_box("Win_2F_Frame_Outer_T", WX0, WX1, 0.22, 0.29, WZ1 - 0.04, WZ1, m_window_frame, c_ext)
make_box("Win_2F_Frame_Outer_L", WX0, WX0 + 0.04, 0.22, 0.29, WZ0, WZ1, m_window_frame, c_ext)
make_box("Win_2F_Frame_Outer_R", WX1 - 0.04, WX1, 0.22, 0.29, WZ0, WZ1, m_window_frame, c_ext)
make_box("Win_2F_Mullion", (WX0 + WX1)/2 - 0.025, (WX0 + WX1)/2 + 0.025, 0.22, 0.29, WZ0, WZ1, m_window_frame, c_ext)
make_box("Win_2F_Glass", WX0 + 0.04, WX1 - 0.04, 0.25, 0.27, WZ0 + 0.04, WZ1 - 0.04, m_clear_glass, c_ext)

# 5.5 Stepped Upper Street Facade (3F Bulkhead on Left 2/3; Low Parapet on Right 1/3)
make_box("Front_3F_Bulkhead_Wall", X_EAST_EXT, X_STEP, 0.0, Y_FAC_IN, 8.45, Z_TOWER_FRONT, m_stucco, c_ext)
# Row of weathered dark clay barrel tiles along top of bulkhead facade
for i in range(11):
    tx = X_EAST_EXT + 0.09 + i * 0.185
    make_cyl_between(f"Front_BarrelTile_{i}", (tx, -0.06, Z_TOWER_FRONT + 0.03), (tx, Y_FAC_IN + 0.02, Z_TOWER_FRONT + 0.03),
                     0.075, m_barrel_tile, c_ext, verts=10)
# Right 1/3 step-down parapet: thin exterior stucco face on street (Y: 0..0.06); brick-red parapet sits behind at Y: 0.06..0.24
make_box("Front_3F_Parapet_Right", X_STEP, x_west_ext(0.0), 0.0, 0.06, 8.45, Z_PARAPET_R, m_stucco, c_ext)
make_box("Front_3F_Parapet_Right_Cap", X_STEP, x_west_ext(0.0), -0.02, 0.24, Z_PARAPET_R, Z_PARAPET_R + 0.06, m_barrel_tile, c_ext)

# 5.6 Facade Downspout (Left / East edge with Y-branch hopper) & Utility Cables
make_cyl_between("Downspout_Main", (-1.40, -0.06, 0.0), (-1.40, -0.06, Z_TOWER_FRONT - 0.05), 0.048, m_pvc_grey, c_ext, verts=12)
make_cyl_between("Downspout_Branch", (-1.40, -0.06, 5.15), (-0.98, -0.07, 5.72), 0.042, m_pvc_grey, c_ext, verts=10)
make_cyl_between("Downspout_Hopper", (-0.98, -0.07, 5.72), (-0.98, -0.07, 5.95), 0.085, m_metal_galv, c_ext, verts=12)

# Horizontal black utility cables across stone lintel + right electrical box
for kz in (2.68, 2.71, 2.74):
    make_cyl_between(f"Facade_Cable_{kz:.2f}", (X_EAST_EXT, -0.04, kz), (x_west_ext(0.0), -0.04, kz), 0.008, m_iron_black, c_ext, verts=6)
make_box("Facade_Elec_Box", 1.24, 1.48, -0.14, 0.0, 2.55, 2.90, m_pvc_grey, c_ext)

# ==============================================================================
# 6. BUILD 02_Structure_Ceilings_Stairs
# ==============================================================================
# 6.1 Slabs with stairwell cutouts (stairwell zone X: -1.22..+1.15, Y: 3.55..4.95)
STAIR_Y0, STAIR_Y1 = 3.55, 4.95
STAIR_X_EAST = -0.35   # Leave East passage X in [-1.22..-0.35] solid for walking around/under stairs on 1F/2F?
# Actually on 1F & 2F, stair rises West->East from X=+0.30 to X=-1.22, so stairwell opening is X in [-1.22..+1.10], Y in [3.55..4.95]
# On 1F (Z=2.65..2.85): solid bridge on East (-1.22..-0.40) only if needed, wait: 1F landing connects front & rear via East passage!
# Let's check plan_1/plan_4: on 1F, front room connects to rear room along East side (X < -0.35) where stair has already climbed above!
# Specifically, the lower flight is on West (+X) going South, upper flight climbs toward East (-X), arriving at East landing at Z=2.85 at Y=4.3..4.95.
# Wait: for stairwell holes: opening is X in [-0.45..+1.12] for Y in [3.55..4.35] and X in [-1.22..+1.12] for Y in [4.35..4.95] — simplified clean cutout:
make_trap_slab("Slab_RDC", Y_FAC_IN, Y_REAR_IN, -0.12, 0.00, m_screed, c_struc)
make_trap_slab("Slab_1F",  Y_FAC_IN, Y_REAR_IN, Z_1F_BOT, Z_1F, m_plaster, c_struc, hole=(-0.55, 1.12, 3.55, 4.95))
make_trap_slab("Slab_2F",  Y_FAC_IN, Y_REAR_IN, Z_2F_BOT, Z_2F, m_plaster, c_struc, hole=(-0.55, 1.08, 3.55, 4.95))
# 3F Roof slab covers front bulkhead + L-shaped terrace (rear Y > 4.35 is sloped attic roof!)
make_trap_slab("Slab_3F_Roof", Y_FAC_IN, Y_BULKHEAD_BACK, Z_3F_BOT, Z_3F, m_plaster, c_struc, hole=(-0.55, 0.45, 3.55, 4.30))

# 6.2 Exposed Dark Timber Log Beams + Curved Revoltons Ceilings (Verified Orientations!)
def add_beamed_ceiling(prefix, x0, x1, y0, y1, z_ceil, count, axis, mat_beam, mat_vault, col):
    """axis='EW' means beams span X (arranged along Y); axis='NS' means beams span Y (arranged along X)."""
    if axis == 'EW':
        step = (y1 - y0) / (count + 0.5)
        for i in range(count):
            by = y0 + (i + 0.75) * step
            xw = x_west_int(by) if x1 is None else x1
            make_cyl_between(f"{prefix}_Beam_{i}", (x0, by, z_ceil - 0.09), (xw, by, z_ceil - 0.09), 0.085, mat_beam, col, verts=8)
            # Curved plaster revolto between beams
            if i < count - 1:
                ny = by + step
                mid_y = (by + ny) * 0.5
                make_box(f"{prefix}_Vault_{i}", x0, xw, by + 0.05, ny - 0.05, z_ceil - 0.03, z_ceil + 0.02, mat_vault, col)
    else:
        step = (x1 - x0) / (count + 0.5)
        for i in range(count):
            bx = x0 + (i + 0.75) * step
            make_cyl_between(f"{prefix}_Beam_{i}", (bx, y0, z_ceil - 0.09), (bx, y1, z_ceil - 0.09), 0.08, mat_beam, col, verts=8)
            if i < count - 1:
                nx = bx + step
                make_box(f"{prefix}_Vault_{i}", bx + 0.05, nx - 0.05, y0, y1, z_ceil - 0.03, z_ceil + 0.02, mat_vault, col)

# RDC Front (Y: 0.35..3.50): 6 dark E-W log beams
add_beamed_ceiling("RDC_Front", X_EAST_INT, None, 0.45, 3.45, Z_1F_BOT, 6, 'EW', m_dark_log, m_plaster, c_struc)
# RDC Rear (Y: 5.05..8.12): 4 dark N-S beams
add_beamed_ceiling("RDC_Rear",  X_EAST_INT, 0.98, 5.05, 8.05, Z_1F_BOT, 4, 'NS', m_dark_log, m_plaster, c_struc)
# 1F Front: SMOOTH FLAT WHITE CEILING (per real photo 200007.jpg — no beams!)
# 1F Rear (Y: 5.05..8.12): 5 dark N-S beams
add_beamed_ceiling("1F_Rear",   X_EAST_INT, 0.98, 5.05, 8.05, Z_2F_BOT, 5, 'NS', m_dark_log, m_plaster, c_struc)
# 2F Front (Y: 0.35..3.50): 6 dark N-S beams (per 200123.jpg!)
add_beamed_ceiling("2F_Front",  X_EAST_INT, 1.05, 0.45, 3.45, Z_3F_BOT, 6, 'NS', m_dark_log, m_plaster, c_struc)

# 6.3 Three Stacked L-Shaped Catalan-Vault Masonry Staircases (volta catalana)
def build_catalan_stair(prefix, z_base, z_top, col):
    dz = z_top - z_base
    # 1) Lower flight: 4 masonry steps along West wall (+X: 0.32..1.05), climbing South (Y: 3.35..4.25)
    n_low = 4
    low_h = dz * 0.30
    rise_l = low_h / n_low
    run_l = (4.25 - 3.35) / n_low
    for i in range(n_low):
        sy0 = 3.35 + i * run_l
        sy1 = sy0 + run_l
        sz1 = z_base + (i + 1) * rise_l
        make_box(f"{prefix}_LowStep_{i}", 0.32, x_west_int(sy1), sy0, sy1, z_base, sz1, m_plaster, col)
        make_box(f"{prefix}_LowTread_{i}", 0.32, x_west_int(sy1), sy0, sy1, sz1 - 0.03, sz1 + 0.005, m_tile_rdc, col)

    # Metal tubular wall handrail on West wall (lower flight)
    make_cyl_between(f"{prefix}_Handrail_Low", (x_west_int(3.4) - 0.05, 3.40, z_base + 0.90),
                     (x_west_int(4.3) - 0.05, 4.30, z_base + low_h + 0.90), 0.018, m_metal_galv, col, verts=8)

    # 2) Corner L-landing / winder (X: 0.32..1.05, Y: 4.25..4.95) + dark vertical corner timber post
    z_land = z_base + low_h
    make_box(f"{prefix}_Landing", 0.32, x_west_int(4.95), 4.25, 4.95, z_land - 0.25, z_land, m_plaster, col)
    make_box(f"{prefix}_LandTread", 0.32, x_west_int(4.95), 4.25, 4.95, z_land - 0.02, z_land + 0.005, m_tile_rdc, col)
    # Dark vertical structural corner post at (0.32, 4.25)
    make_box(f"{prefix}_CornerPost", 0.27, 0.36, 4.20, 4.29, z_base, z_top - 0.20, m_dark_log, col)

    # 3) Upper flight: 8 steps climbing East (-X) from X=0.32 to X=-0.65 (Y: 4.25..4.95), with curved Catalan vault soffit!
    n_up = 8
    up_h = dz - low_h
    rise_u = up_h / n_up
    x_start, x_end = 0.32, -0.68
    run_u = (x_start - x_end) / n_up
    for j in range(n_up):
        ux1 = x_start - j * run_u
        ux0 = ux1 - run_u
        uz1 = z_land + (j + 1) * rise_u
        uz0 = max(z_base, uz1 - rise_u - 0.22)
        make_box(f"{prefix}_UpStep_{j}", ux0, ux1, 4.25, 4.95, uz0, uz1, m_plaster, col)
        make_box(f"{prefix}_UpTread_{j}", ux0, ux1, 4.25, 4.95, uz1 - 0.025, uz1 + 0.005, m_tile_rdc, col)

    # Smooth curved Catalan vault soffit under upper flight (arches gracefully over East passage!)
    n_seg = 10
    arch_verts = []
    arch_faces = []
    for k in range(n_seg + 1):
        t = k / n_seg
        ax = x_start - t * (x_start - x_end)
        # Concave Catalan arch curve from z_land-0.25 up to z_top-0.25
        az = (z_land - 0.25) + (up_h) * (t ** 0.72)
        arch_verts.append((ax, 4.24, az))
        arch_verts.append((ax, 4.96, az))
        arch_verts.append((ax, 4.24, az + 0.14))
        arch_verts.append((ax, 4.96, az + 0.14))
    for k in range(n_seg):
        b = k * 4
        nb = (k + 1) * 4
        arch_faces.append((b, b + 1, nb + 1, nb))         # soffit underside
        arch_faces.append((b + 2, nb + 2, nb + 3, b + 3)) # top
        arch_faces.append((b, nb, nb + 2, b + 2))         # North side face
        arch_faces.append((b + 1, b + 3, nb + 3, nb + 1)) # South side face
    make_mesh_obj(f"{prefix}_CatalanSoffit", arch_verts, arch_faces, m_plaster, col)

build_catalan_stair("Stair_RDC", Z_RDC, Z_1F, c_struc)
build_catalan_stair("Stair_1F",  Z_1F,  Z_2F, c_struc)
build_catalan_stair("Stair_2F",  Z_2F,  Z_3F, c_struc)

# 6.4 1F Rear Low Curved Arched Passage (Y = 4.95..5.25, X = -1.22..-0.35)
make_box("1F_Rear_Divider_Wall", -0.35, 1.08, 4.95, 5.15, Z_1F, Z_2F_BOT, m_plaster, c_struc)
make_box("1F_Rear_Arch_Header", -1.22, -0.35, 4.95, 5.15, Z_1F + 1.95, Z_2F_BOT, m_plaster, c_struc)

# 6.5 2F Rear Attic (Y = 5.0..8.12) & Sloped Corrugated Roof with Skylight
# Partition separating 2F Front Bedroom from Rear Attic at Y = 3.55 (and stairwell)
make_box("2F_Rear_Div_Wall", -1.22, -0.55, 4.95, 5.12, Z_2F, Z_3F_BOT, m_plaster, c_struc)
# Brick attic floor
make_trap_slab("2F_Rear_Attic_Floor", 5.05, Y_REAR_IN, Z_2F + 0.00, Z_2F + 0.03, m_red_brick, c_struc)
# Sloped rear roof descending from Z=8.45 at Y=4.35 down to Z=7.45 at Y=8.12, with skylight cutout in center
def make_sloped_roof_panel(name, x0, x1, y0, y1, mat, col):
    def rz(y):
        return 8.45 - (y - Y_BULKHEAD_BACK) / (Y_REAR_EXT - Y_BULKHEAD_BACK) * 1.00
    return make_mesh_obj(
        name,
        [
            (x0, y0, rz(y0)), (x1, y0, rz(y0)), (x1, y1, rz(y1)), (x0, y1, rz(y1)),
            (x0, y0, rz(y0) + 0.06), (x1, y0, rz(y0) + 0.06), (x1, y1, rz(y1) + 0.06), (x0, y1, rz(y1) + 0.06),
        ],
        [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],
        mat, col
    )

make_sloped_roof_panel("Rear_Roof_North", X_EAST_EXT, 1.35, Y_BULKHEAD_BACK, 5.75, m_barrel_tile, c_struc)
make_sloped_roof_panel("Rear_Roof_South", X_EAST_EXT, 1.25, 7.05, Y_REAR_EXT, m_barrel_tile, c_struc)
make_sloped_roof_panel("Rear_Roof_East",  X_EAST_EXT, -0.55, 5.75, 7.05, m_barrel_tile, c_struc)
make_sloped_roof_panel("Rear_Roof_West",  0.45, 1.32, 5.75, 7.05, m_barrel_tile, c_struc)
# Translucent corrugated fiberglass skylight panel (06_b24b.jpg)
make_sloped_roof_panel("Rear_Attic_Skylight", -0.55, 0.45, 5.75, 7.05, m_skylight, c_struc)

# ==============================================================================
# 7. BUILD 03_Interior_Current_July2026 (Clean Architectural Reality)
# ==============================================================================
# 7.1 RDC: Exposed rubble-stone meter niche on West front wall, terracotta tiles + concrete screed strip
make_box("RDC_Floor_Tiles", X_EAST_INT, 0.45, Y_FAC_IN, Y_REAR_IN, 0.00, 0.012, m_tile_rdc, c_int)
make_quad_prism("RDC_Screed_Strip", (0.45, Y_FAC_IN), (x_west_int(Y_FAC_IN), Y_FAC_IN),
                (x_west_int(Y_REAR_IN), Y_REAR_IN), (0.45, Y_REAR_IN), 0.00, 0.010, m_screed, c_int)
# Exposed stone meter niche on West wall just inside front door (195850.jpg)
make_box("RDC_Stone_Niche_Backing", 1.12, 1.22, 0.38, 1.40, 0.00, 2.35, m_rubble, c_int)
make_box("RDC_Elec_Meter_Box", 1.08, 1.18, 0.65, 0.92, 1.42, 1.82, m_cupboard, c_int)
make_cyl_between("RDC_Water_Tap", (1.18, 1.10, 0.92), (1.02, 1.10, 0.92), 0.015, m_brass, c_int, verts=8)
# Whitewashed interior wall linings
make_box("RDC_Wall_Liner_E", X_EAST_INT, X_EAST_INT + 0.015, Y_FAC_IN, Y_REAR_IN, 0.0, Z_1F_BOT, m_plaster, c_int)

# 7.2 1F: Soot fireplace flue scar on East wall + dark wood built-in wall cupboard on West wall
make_box("1F_Floor_Tiles", X_EAST_INT, 1.05, Y_FAC_IN, 3.55, Z_1F, Z_1F + 0.015, m_screed, c_int)
make_box("1F_Rear_Tiles",  X_EAST_INT, 1.02, 5.15, Y_REAR_IN, Z_1F, Z_1F + 0.015, m_tile_rdc, c_int)
# Soot-blackened chimney flue scar (East wall, 200007.jpg)
make_box("1F_Soot_Flue_Scar", X_EAST_INT, X_EAST_INT + 0.04, 1.55, 2.25, Z_1F, Z_2F_BOT, m_soot, c_int)
make_box("1F_Flue_Ledge_Stub", X_EAST_INT, X_EAST_INT + 0.24, 1.65, 2.15, Z_1F + 1.25, Z_1F + 1.32, m_soot, c_int)
# Dark wood wall cupboard & masonry sink stub (West wall, 200007.jpg / 200036.jpg)
make_box("1F_West_Cupboard", 1.02, 1.16, 2.65, 3.30, Z_1F + 1.15, Z_1F + 2.30, m_cupboard, c_int)
make_box("1F_Sink_Masonry_Stub", 0.78, 1.16, 2.55, 3.25, Z_1F, Z_1F + 0.42, m_plaster, c_int)

# 7.3 2F: Front bedroom red clay tiles, East masonry ledge, brown flush door, vintage enamel pendant lamp
make_box("2F_Floor_Tiles", X_EAST_INT, 1.08, Y_FAC_IN, 3.55, Z_2F, Z_2F + 0.015, m_tile_2f, c_int)
make_box("2F_East_Masonry_Bench", X_EAST_INT, X_EAST_INT + 0.28, 0.35, 3.45, Z_2F, Z_2F + 0.38, m_plaster, c_int)
make_box("2F_Chimney_Chase", X_EAST_INT, X_EAST_INT + 0.26, 1.60, 2.20, Z_2F, Z_3F_BOT, m_plaster, c_int)
# Partition between 2F Front Bedroom & 2F stairwell landing (at Y=3.55, doorway on West side)
make_box("2F_Front_Wall_E", X_EAST_INT, 0.25, 3.45, 3.58, Z_2F, Z_3F_BOT, m_plaster, c_int)
make_box("2F_Front_Wall_Header", 0.25, 1.10, 3.45, 3.58, Z_2F + 2.02, Z_3F_BOT, m_plaster, c_int)
# Plain brown flush wooden door swung open into bedroom
make_box("2F_Bedroom_Door", 0.25, 0.30, 2.65, 3.45, Z_2F + 0.02, Z_2F + 2.00, m_flush_door, c_int)
# Vintage enamel pendant lamp
make_cyl_between("2F_Lamp_Cord", (0.0, 1.85, Z_3F_BOT), (0.0, 1.85, Z_3F_BOT - 0.55), 0.005, m_iron_black, c_int, verts=6)
bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=0.14, radius2=0.03, depth=0.07, location=(0.0, 1.85, Z_3F_BOT - 0.57))
shade = bpy.context.active_object
shade.name = "2F_Lamp_Shade"
shade.data.materials.append(m_balc_green)
link_only(shade, c_int)
bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.035, location=(0.0, 1.85, Z_3F_BOT - 0.61))
bulb = bpy.context.active_object
bulb.name = "2F_Lamp_Bulb"
bulb.data.materials.append(m_bulb_glow)
link_only(bulb, c_int)

# 7.4 3F Rooftop Bulkhead Interior: White sloped timber ceiling, water tank on shelf, barred window
# Bulkhead walls: X in [X_EAST_EXT, X_STEP=0.55], Y in [Y_FAC_IN, Y_BULKHEAD_BACK=4.35]
# West wall of bulkhead (X = 0.35..0.55) has barred window (Y=1.2..2.2, Z=9.25..10.10) and glazed door (Y=2.75..3.60, Z=8.45..10.35)
make_box("Bulkhead_West_Front", 0.35, X_STEP, Y_FAC_IN, 1.20, Z_3F, 10.65, m_plaster, c_int)
make_box("Bulkhead_West_Mid",   0.35, X_STEP, 2.20, 2.75, Z_3F, 10.50, m_plaster, c_int)
make_box("Bulkhead_West_Back",  0.35, X_STEP, 3.60, Y_BULKHEAD_BACK, Z_3F, 10.40, m_plaster, c_int)
make_box("Bulkhead_Win_Sill",   0.35, X_STEP, 1.20, 2.20, Z_3F, 9.25, m_plaster, c_int)
make_box("Bulkhead_Win_Head",   0.35, X_STEP, 1.20, 2.20, 10.10, 10.58, m_plaster, c_int)
make_box("Bulkhead_Door_Head",  0.35, X_STEP, 2.75, 3.60, 10.32, 10.45, m_plaster, c_int)
# Window security bars
for b in range(7):
    wy = 1.30 + b * (0.82 / 6.0)
    make_cyl_between(f"Bulkhead_WinBar_{b}", (0.45, wy, 9.25), (0.45, wy, 10.10), 0.008, m_iron_black, c_int, verts=6)
# South rear wall of bulkhead
make_box("Bulkhead_South_Wall", X_EAST_EXT, X_STEP, Y_BULKHEAD_BACK - 0.22, Y_BULKHEAD_BACK, Z_3F, Z_TOWER_BACK, m_plaster, c_int)
# Sloped white-painted timber roof of bulkhead + 3 white rafters (200152.jpg)
make_mesh_obj(
    "Bulkhead_Roof_Sloped",
    [
        (X_EAST_EXT, 0.0, Z_TOWER_FRONT - 0.12), (X_STEP, 0.0, Z_TOWER_FRONT - 0.12),
        (X_STEP, Y_BULKHEAD_BACK, Z_TOWER_BACK - 0.12), (X_EAST_EXT, Y_BULKHEAD_BACK, Z_TOWER_BACK - 0.12),
        (X_EAST_EXT, 0.0, Z_TOWER_FRONT), (X_STEP, 0.0, Z_TOWER_FRONT),
        (X_STEP, Y_BULKHEAD_BACK, Z_TOWER_BACK), (X_EAST_EXT, Y_BULKHEAD_BACK, Z_TOWER_BACK),
    ],
    [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],
    m_plaster, c_int
)
for rx in (-0.95, -0.45, 0.05):
    make_cyl_between(f"Bulkhead_Rafter_{rx:.2f}", (rx, Y_FAC_IN, Z_TOWER_FRONT - 0.18), (rx, Y_BULKHEAD_BACK, Z_TOWER_BACK - 0.18),
                     0.055, m_plaster, c_int, verts=6)
# Whitewashed masonry shelf + beige fiberglass water tank (depósito) + black pipes (200152.jpg / avril_15.jpg)
make_box("Bulkhead_Tank_Shelf", X_EAST_INT, 0.35, 3.65, Y_BULKHEAD_BACK - 0.22, 9.48, 9.60, m_plaster, c_int)
make_box("Bulkhead_Water_Tank", -1.15, -0.40, 3.72, 4.10, 9.60, 10.12, m_water_tank, c_int, bevel=0.03)
make_cyl_between("Tank_Pipe_1", (-1.15, 3.85, 9.68), (-1.20, 3.55, 8.48), 0.015, m_iron_black, c_int, verts=6)
make_cyl_between("Tank_Pipe_2", (-1.15, 3.92, 10.05), (-1.20, 3.65, 8.48), 0.015, m_iron_black, c_int, verts=6)

# ==============================================================================
# 8. BUILD 04_Rooftop_Terrace (L-Shaped Extending West)
# ==============================================================================
# West-extending terrace floor: X in [0.55..4.15], Y in [0.0..4.06], Z = 8.25..8.456 (0.006m proud of Slab_3F_Roof to avoid z-fighting)
make_box("Terrace_Slab", X_STEP, 4.15, 0.0, 4.06, Z_3F_BOT, Z_3F + 0.006, m_terrace_br, c_roof)
# Brick-red waterproof skirting along bulkhead West wall
make_box("Terrace_Skirting", X_STEP, X_STEP + 0.03, 0.22, 4.06, Z_3F, Z_3F + 0.16, m_parapet_red, c_roof)
# Low brick-red front parapet (Z: 8.45..9.25) with square rainwater scupper cutout (avril_13.jpg)
make_box("Terrace_Front_Parapet_L", X_STEP, 1.35, 0.06, 0.24, Z_3F, Z_PARAPET_R, m_parapet_red, c_roof)
make_box("Terrace_Front_Parapet_R", 1.55,   4.15, 0.06, 0.24, Z_3F, Z_PARAPET_R, m_parapet_red, c_roof)
make_box("Terrace_Scupper_Top",     1.35,   1.55, 0.06, 0.24, Z_3F + 0.20, Z_PARAPET_R, m_parapet_red, c_roof)

# Outward-swinging 3-pane glazed terrace door (avril_12.jpg) at X=0.55, Y=2.75..3.60
make_box("Terrace_Door_Frame", X_STEP - 0.05, X_STEP + 0.02, 2.75, 3.60, Z_3F, Z_3F + 1.88, m_flush_door, c_roof)
# Door leaf swung outward onto terrace ~70 degrees around hinge at (X_STEP+0.02, 3.58)
hinge_x, hinge_y = X_STEP + 0.02, 3.56
ang = math.radians(-110)
dx, dy = 0.80 * math.cos(ang), 0.80 * math.sin(ang)
# Frame stiles of open glazed door
make_box("Terrace_Door_Leaf", hinge_x - 0.02, hinge_x + 0.80, hinge_y - 0.02, hinge_y + 0.02, Z_3F + 0.02, Z_3F + 1.84, m_flush_door, c_roof)
bpy.data.objects["Terrace_Door_Leaf"].rotation_euler = (0, 0, math.radians(-105))
# Note: adjust origin to hinge via parent or simple angled mesh:
bpy.data.objects.remove(bpy.data.objects["Terrace_Door_Leaf"], do_unlink=True)
dl_p0 = (hinge_x, hinge_y)
dl_p1 = (hinge_x + 0.80 * math.cos(math.radians(-65)), hinge_y + 0.80 * math.sin(math.radians(-65)))
make_mesh_obj(
    "Terrace_Door_Leaf_Open",
    [
        (dl_p0[0], dl_p0[1], Z_3F + 0.02), (dl_p1[0], dl_p1[1], Z_3F + 0.02),
        (dl_p1[0], dl_p1[1] + 0.03, Z_3F + 0.02), (dl_p0[0], dl_p0[1] + 0.03, Z_3F + 0.02),
        (dl_p0[0], dl_p0[1], Z_3F + 1.84), (dl_p1[0], dl_p1[1], Z_3F + 1.84),
        (dl_p1[0], dl_p1[1] + 0.03, Z_3F + 1.84), (dl_p0[0], dl_p0[1] + 0.03, Z_3F + 1.84),
    ],
    [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],
    m_clear_glass, c_roof
)
make_cyl_between("Terrace_Door_Edge", (dl_p1[0], dl_p1[1], Z_3F + 0.02), (dl_p1[0], dl_p1[1], Z_3F + 1.84), 0.022, m_flush_door, c_roof, verts=6)

# Exposed raw rubble-stone + hollow red brick party wall on South & West terrace edges (avril_12.jpg)
make_box("Terrace_PartyWall_South_Stone", X_STEP, 4.15, 3.92, 4.18, Z_3F, Z_3F + 1.35, m_rubble, c_roof)
make_box("Terrace_PartyWall_South_Brick", 1.85,   4.15, 3.92, 4.18, Z_3F + 1.35, Z_3F + 2.15, m_red_brick, c_roof)
make_box("Terrace_PartyWall_West_Stone",  3.95,   4.18, 0.22, 4.18, Z_3F, Z_3F + 1.15, m_rubble, c_roof)
make_cyl_between("Terrace_PVC_Vent", (3.95, 3.85, Z_3F + 0.95), (3.80, 3.85, Z_3F + 0.95), 0.045, m_pvc_grey, c_roof, verts=10)
# Clotheslines
make_cyl_between("Clothesline_1", (X_STEP + 0.02, 2.50, Z_3F + 1.55), (3.95, 2.50, Z_3F + 1.45), 0.004, m_pvc_grey, c_roof, verts=5)
make_cyl_between("Clothesline_2", (X_STEP + 0.02, 3.80, Z_3F + 1.60), (3.95, 3.80, Z_3F + 1.50), 0.004, m_pvc_grey, c_roof, verts=5)

# Silver TV antenna mast clamped to front corner of bulkhead (avril_13.jpg)
make_cyl_between("TV_Antenna_Mast", (X_STEP + 0.04, 0.14, Z_3F), (X_STEP + 0.04, 0.14, 12.10), 0.022, m_metal_galv, c_roof, verts=8)
make_cyl_between("TV_Antenna_Boom", (X_STEP + 0.04, -0.25, 11.95), (X_STEP + 0.04, 0.65, 11.95), 0.014, m_metal_galv, c_roof, verts=6)
for a in range(5):
    ay = -0.20 + a * 0.18
    make_cyl_between(f"TV_Antenna_El_{a}", (-0.15 + X_STEP, ay, 11.95), (0.25 + X_STEP, ay, 11.95), 0.008, m_metal_galv, c_roof, verts=6)

# ==============================================================================
# 9. BUILD 05_Neighbors_Street
# ==============================================================================
# Street & ribbed concrete sidewalk curb
make_box("Carrer_St_Francesc_Street", -7.5, 7.5, -6.6, -0.65, -0.18, -0.08, m_street, c_neigh)
make_box("Sidewalk_Ribbed_Curb", -7.5, 7.5, -0.65, 0.00, -0.18, -0.02, m_curb, c_neigh)

# Opposite building with red rolling garage shutter (195850.jpg)
make_box("Opposite_Building", -6.5, 6.5, -6.8, -6.2, -0.10, 9.0, m_nb_grey, c_neigh)
make_box("Opposite_Garage_Red", -1.6, 1.6, -6.25, -6.18, -0.08, 2.55, m_garage_red, c_neigh)

# East (left) neighbor: weathered grey plaster + twin PVC downspouts
make_box("Neighbor_East_Grey", -6.5, X_EAST_EXT, 0.0, 7.5, -0.08, Z_PARAPET_R, m_nb_grey, c_neigh)
make_cyl_between("Neighbor_East_Pipe1", (-1.85, -0.06, 0.0), (-1.85, -0.06, 8.6), 0.045, m_pvc_grey, c_neigh, verts=10)
make_cyl_between("Neighbor_East_Pipe2", (-2.35, -0.06, 0.0), (-2.35, -0.06, 7.8), 0.042, m_pvc_grey, c_neigh, verts=10)

# West (right) neighbor: warm yellow stucco, dark red plinth, pink window trim, yellow downspout, wrought-iron street lantern
# Keep yellow volume at Z <= 8.24 behind street parapet (Y > 0.22, X < 4.18) so #19's L-shaped rooftop terrace sits cleanly on top!
make_box("Neighbor_West_Yellow_FrontParapet", x_west_ext(0.0), 6.5, 0.0, 0.22, -0.08, Z_PARAPET_R, m_nb_yellow, c_neigh)
make_box("Neighbor_West_Yellow_UnderTerrace", x_west_ext(0.0), 4.18, 0.22, 4.20, -0.08, Z_3F_BOT - 0.01, m_nb_yellow, c_neigh)
make_box("Neighbor_West_Yellow_SideRear",     4.18, 6.5, 0.22, 7.5, -0.08, Z_PARAPET_R, m_nb_yellow, c_neigh)
make_box("Neighbor_West_Yellow_RearBody",     x_west_ext(0.0), 4.18, 4.20, 7.5, -0.08, Z_PARAPET_R, m_nb_yellow, c_neigh)
make_box("Neighbor_West_RedPlinth", x_west_ext(0.0), 6.5, -0.03, 0.01, -0.08, 1.15, m_nb_plinth, c_neigh)
make_box("Neighbor_West_PinkTrim", 2.45, 3.65, -0.03, 0.01, 5.45, 7.25, m_nb_pink, c_neigh)
make_box("Neighbor_West_WinDark",  2.58, 3.52, -0.01, 0.03, 5.58, 7.12, m_iron_black, c_neigh)
make_cyl_between("Neighbor_West_Downspout", (1.62, -0.05, 0.0), (1.62, -0.05, 9.0), 0.042, m_nb_yellow, c_neigh, verts=10)

# Black wrought-iron wall-mounted street lantern on West neighbor boundary (09_c048.jpg / 20260720_222706.jpg)
make_cyl_between("StreetLamp_Bracket_V", (1.68, -0.03, 4.10), (1.68, -0.03, 4.55), 0.022, m_iron_black, c_neigh, verts=8)
make_cyl_between("StreetLamp_Arm",       (1.68, -0.03, 4.45), (1.68, -0.52, 4.65), 0.018, m_iron_black, c_neigh, verts=8)
bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.14, radius2=0.20, depth=0.28, location=(1.68, -0.52, 4.58), rotation=(0, 0, math.pi/4))
lantern = bpy.context.active_object
lantern.name = "StreetLamp_Lantern"
lantern.data.materials.append(m_iron_black)
link_only(lantern, c_neigh)

# ==============================================================================
# 10. BUILD 06_Original_PreDemo_Optional (Hidden by default)
# ==============================================================================
# Original RDC mid-plan white-tiled bathroom enclosure + rear single bed
make_box("PreDemo_RDC_Bath_Wall_N", -0.35, 1.02, 4.95, 5.05, Z_RDC, Z_1F_BOT, m_ceramic, c_pre)
make_box("PreDemo_RDC_Bath_Wall_E", -0.35, -0.25, 4.95, 6.55, Z_RDC, Z_1F_BOT, m_ceramic, c_pre)
make_box("PreDemo_RDC_Bath_Toilet", 0.55, 0.95, 5.80, 6.45, Z_RDC, 0.45, m_ceramic, c_pre)
make_box("PreDemo_RDC_Rear_Bed",    -1.15, -0.20, 6.10, 8.05, Z_RDC, 0.48, m_bedding, c_pre)

# Original 1F tapered plastered fireplace hood + built-in 3-shelf pantry + stainless sink + rear twin beds
bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.52, radius2=0.20, depth=1.65,
                                location=(X_EAST_INT + 0.36, 1.90, Z_1F + 1.45), rotation=(0, 0, math.pi/4))
hood = bpy.context.active_object
hood.name = "PreDemo_1F_Fireplace_Hood"
hood.data.materials.append(m_plaster)
link_only(hood, c_pre)
make_box("PreDemo_1F_Sink_Counter", 0.45, 1.12, 2.55, 3.45, Z_1F, Z_1F + 0.85, m_stainless, c_pre)
make_box("PreDemo_1F_Rear_Bed_E",   -1.15, -0.25, 6.00, 7.95, Z_1F, Z_1F + 0.48, m_bedding, c_pre)
make_box("PreDemo_1F_Rear_Bed_W",   0.10,  0.98,  6.00, 7.95, Z_1F, Z_1F + 0.48, m_bedding, c_pre)

# Hide pre-demo collection in viewport & render (Option A)
c_pre.hide_viewport = True
c_pre.hide_render = True
for obj in c_pre.objects:
    obj.hide_set(True)
    obj.hide_render = True

# ==============================================================================
# 11. BUILD 07_Cameras_Lighting
# ==============================================================================
# World Sky (Nishita physical sky with safe fallback)
world = bpy.context.scene.world
if world is None:
    world = bpy.data.worlds.new("World")
    bpy.context.scene.world = world
world.use_nodes = True
w_nt = world.node_tree
w_nt.nodes.clear()
w_out = w_nt.nodes.new("ShaderNodeOutputWorld")
w_bg = w_nt.nodes.new("ShaderNodeBackground")
w_bg.inputs["Strength"].default_value = 0.85
try:
    sky = w_nt.nodes.new("ShaderNodeTexSky")
    sky.sky_type = 'NISHITA'
    sky.sun_elevation = math.radians(42)
    sky.sun_rotation = math.radians(32)
    w_nt.links.new(sky.outputs["Color"], w_bg.inputs["Color"])
except Exception:
    w_bg.inputs["Color"].default_value = (0.48, 0.72, 0.96, 1.0)
w_nt.links.new(w_bg.outputs["Background"], w_out.inputs["Surface"])

# Mediterranean afternoon Sun angled to cast crisp diagonal balcony bar shadows onto facade
bpy.ops.object.light_add(type='SUN', location=(6.0, -8.0, 14.0))
sun = bpy.context.active_object
sun.name = "Mediterranean_Sun"
sun.data.energy = 4.5
sun.data.angle = math.radians(1.2)
sun.rotation_euler = (math.radians(48), math.radians(10), math.radians(-38))
link_only(sun, c_cam)

# Warm interior fill lights so cutaway & interior cameras are clearly readable
for lname, loc, energy in [
    ("Fill_RDC_Front", (0.0, 1.8, 2.2), 45.0),
    ("Fill_RDC_Rear",  (0.0, 6.4, 2.2), 35.0),
    ("Fill_1F_Front",  (0.0, 1.8, 5.0), 45.0),
    ("Fill_1F_Rear",   (0.0, 6.4, 5.0), 35.0),
    ("Fill_2F_Front",  (0.0, 1.8, 7.8), 45.0),
    ("Fill_Bulkhead",  (-0.4, 2.2, 10.1), 40.0),
]:
    bpy.ops.object.light_add(type='POINT', location=loc)
    pt = bpy.context.active_object
    pt.name = lname
    pt.data.energy = energy
    pt.data.color = (1.0, 0.93, 0.82)
    pt.data.shadow_soft_size = 0.35
    link_only(pt, c_cam)

def add_aimed_camera(name, loc, target, lens=28.0):
    bpy.ops.object.camera_add(location=loc)
    cam = bpy.context.active_object
    cam.name = name
    cam.data.lens = lens
    cam.data.clip_start = 0.05
    direction = Vector(target) - Vector(loc)
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    link_only(cam, c_cam)
    return cam

cam_facade  = add_aimed_camera("Cam_01_Street_Facade",    ( 0.55, -5.95,  1.65), (-0.05,  0.00,  4.45), lens=19.5)
cam_rdc     = add_aimed_camera("Cam_02_RDC_Entry",        ( 0.05,  0.35,  1.42), ( 0.05,  5.50,  1.32), lens=19.0)
cam_1f      = add_aimed_camera("Cam_03_1F_Living",        (-0.30,  3.15,  4.25), ( 0.25,  0.30,  4.00), lens=21.0)
cam_2f      = add_aimed_camera("Cam_04_2F_Bedroom",       (-0.40,  3.10,  7.00), ( 0.35,  0.30,  6.95), lens=21.0)
cam_rooftop = add_aimed_camera("Cam_05_Rooftop_Terrace",  ( 3.55,  3.45,  9.75), ( 0.85,  0.85,  8.85), lens=21.0)
cam_iso     = add_aimed_camera("Cam_06_Isometric_Cutaway",( 9.80, -7.20,  9.50), ( 0.15,  3.80,  4.80), lens=32.0)

bpy.context.scene.camera = cam_facade

# Set viewport shading to MATERIAL in any open 3D View
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        for space in area.spaces:
            if space.type == 'VIEW_3D':
                space.shading.type = 'MATERIAL'

# Save .blend file
blend_path = r"C:\Users\user\.gemini\antigravity\scratch\san_mateu_house\19_carrer_st_francesc.blend"
os.makedirs(os.path.dirname(blend_path), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=blend_path)
print("SAVED_OK:", blend_path, "OBJECTS:", len(bpy.data.objects))
