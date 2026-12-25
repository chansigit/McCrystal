"""Builds the butchers' hearth of the web client and renders it.

    Blender -b --python Tools/FoodArt/hearth.py -- Client.Web/wwwroot/food/hearth.webp [--samples 96]

One unit is a map cell and the camera is the trees' and the boats'. The origin is the middle of the cell.
The picture is 2 cells wide and holds 1.75 rows above the middle and 0.75 below (HEARTH in campfire.js).
"""
import argparse
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector

PIXELS, PITCH = 192, math.asin(32 / 48)
ABOVE, BELOW, SIDE = 1.75, 0.75, 1.0
dice = random.Random(5)
HALF, DEEP, HIGH = 0.43, 0.34, 0.50        # the block of the hearth


def material(name, colour, rough=0.9, speckle=0.35, glow=0, scale=14, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value, bsdf.inputs["Metallic"].default_value = rough, metal
    coord, noise, ramp = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeValToRGB")
    noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = scale, 5
    links.new(coord.outputs["Object"], noise.inputs["Vector"])
    links.new(noise.outputs["Fac"], ramp.inputs[0])
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.3, 0.7
    ramp.color_ramp.elements[0].color = (*[c * (1 - speckle) for c in colour], 1)
    ramp.color_ramp.elements[1].color = (*[min(1, c * (1 + speckle)) for c in colour], 1)
    links.new(ramp.outputs[0], bsdf.inputs["Base Color"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.5, 0.01
    links.new(noise.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs[0], bsdf.inputs["Normal"])
    if glow:
        links.new(ramp.outputs[0], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = glow
    return m


def box(centre, size, mat, turn=0.0, round_=0.012):
    bpy.ops.mesh.primitive_cube_add(size=1, location=centre, rotation=(0, 0, turn))
    thing = bpy.context.object
    thing.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    tool = thing.modifiers.new("bevel", "BEVEL")
    tool.width, tool.segments = round_, 2
    thing.data.materials.append(mat)
    return thing


def rod(a, b, radius, mat):
    a, b = Vector(a), Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=(b - a).length, location=(a + b) / 2, vertices=12)
    thing = bpy.context.object
    thing.rotation_euler = (b - a).to_track_quat("Z", "Y").to_euler()
    thing.data.materials.append(mat)
    return thing


def build():
    bricks = [material(f"brick{i}", c) for i, c in enumerate(((.33, .12, .07), (.40, .16, .09), (.27, .10, .07), (.36, .19, .12)))]
    mortar, soot = material("mortar", (.30, .27, .23)), material("soot", (.03, .025, .022))
    iron = material("iron", (.09, .085, .08), 0.5, 0.3, metal=0.7)
    embers = material("embers", (1.0, .22, .03), glow=2.2, speckle=0.9, scale=22)
    wood = material("wood", (.20, .11, .05))
    mouth, crown = 0.19, 0.31               # half the width of the fire's mouth, and how high it is

    box((0, 0.05, HIGH / 2 - 0.02), (2 * HALF - 0.05, 2 * DEEP - 0.13, HIGH - 0.06), mortar)
    rows, tall = 6, HIGH / 6
    for row in range(rows):
        z, shift = (row + 0.5) * tall, (row % 2) * 0.5
        for face, across, length in (("front", 2 * HALF, 5), ("left", 2 * DEEP, 4), ("right", 2 * DEEP, 4)):
            wide = across / length
            for k in range(-1, length + 1):
                lo, hi = max(-across / 2, (k + shift) * wide - across / 2), min(across / 2, (k + 1 + shift) * wide - across / 2)
                if hi - lo < 0.03:
                    continue
                if face == "front":
                    # An opening in the front, arched at the top.
                    reach = mouth * math.sqrt(max(0, 1 - max(0, (z - 0.12) / (crown - 0.10)) ** 2)) if z < crown else 0
                    parts = [(lo, min(hi, -reach)), (max(lo, reach), hi)] if reach else [(lo, hi)]
                else:
                    parts = [(lo, hi)]
                for a, b in parts:
                    if b - a < 0.02:
                        continue
                    size, middle, out = b - a - 0.014, (a + b) / 2, dice.uniform(-0.006, 0.008)
                    if face == "front":
                        box((middle, -DEEP + 0.04 - out, z), (size, 0.09, tall - 0.014), dice.choice(bricks))
                    else:
                        side = -1 if face == "left" else 1
                        box((side * (HALF - 0.04 + out), middle, z), (0.09, size, tall - 0.014), dice.choice(bricks))
    # Inside the mouth: dark, with embers and two logs.
    box((0, -DEEP + 0.115, 0.16), (2 * mouth + 0.02, 0.02, 0.33), soot)
    for _ in range(26):
        x, y = dice.uniform(-mouth, mouth) * 0.9, dice.uniform(-DEEP - 0.04, -DEEP + 0.09)
        r = dice.uniform(0.022, 0.042)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r, location=(x, y, r * 0.8 + dice.uniform(0, 0.07)))
        bpy.context.object.data.materials.append(embers)
    rod((-0.15, -DEEP - 0.12, 0.05), (0.07, -DEEP + 0.08, 0.10), 0.032, wood)
    rod((0.17, -DEEP - 0.10, 0.045), (-0.03, -DEEP + 0.08, 0.11), 0.030, wood)
    # A slab round the pit on the top, the coals in it, and the grate over them.
    stone = material("stone", (.34, .32, .28), speckle=0.25)
    for at, size in (((0, -DEEP + 0.045, HIGH + 0.03), (2 * HALF + 0.08, 0.13, 0.065)), ((0, DEEP - 0.045, HIGH + 0.03), (2 * HALF + 0.08, 0.13, 0.065)),
                     ((-HALF + 0.045, 0, HIGH + 0.03), (0.15, 2 * DEEP - 0.13, 0.065)), ((HALF - 0.045, 0, HIGH + 0.03), (0.15, 2 * DEEP - 0.13, 0.065))):
        box(at, size, stone, round_=0.016)
    for _ in range(120):
        r = dice.uniform(0.02, 0.036)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r, location=(dice.uniform(-.31, .31), dice.uniform(-.22, .22), HIGH - 0.005 + dice.uniform(0, .02)))
        bpy.context.object.data.materials.append(embers if dice.random() < 0.7 else soot)
    for k in range(9):
        x = -0.32 + k * 0.08
        rod((x, -DEEP + 0.03, HIGH + 0.085), (x, DEEP - 0.03, HIGH + 0.085), 0.011, iron)
    for y in (-0.2, 0.2):
        rod((-0.37, y, HIGH + 0.075), (0.37, y, HIGH + 0.075), 0.013, iron)
    # A little stack of wood against the side, and the poker.
    for k, (x, z) in enumerate(((0.60, .045), (0.69, .045), (0.645, .12))):
        rod((x, -0.22 + k * 0.03, z), (x + 0.01, 0.20, z), 0.043, wood)
    rod((-0.52, -0.30, 0.02), (-0.46, -0.05, 0.62), 0.012, iron)


def main():
    args = argparse.ArgumentParser()
    args.add_argument("out", type=Path)
    args.add_argument("--samples", type=int, default=96)
    options = args.parse_args(sys.argv[sys.argv.index("--") + 1:])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build()
    scene = bpy.context.scene
    bpy.ops.mesh.primitive_plane_add(size=12)
    bpy.context.object.is_shadow_catcher = True
    scene.render.engine, scene.cycles.samples, scene.cycles.use_denoising = "CYCLES", options.samples, True
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format, scene.render.image_settings.color_mode = "WEBP", "RGBA"
    scene.render.image_settings.quality = 92
    scene.render.resolution_x, scene.render.resolution_y = round(2 * SIDE * PIXELS), round((ABOVE + BELOW) * PIXELS * 32 / 48)
    scene.render.resolution_percentage = 50
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type, camera.data.sensor_fit = "ORTHO", "HORIZONTAL"
    camera.data.ortho_scale, camera.data.clip_end = 2 * SIDE, 200
    camera.rotation_euler = (math.pi / 2 - PITCH, 0, 0)
    turn = camera.rotation_euler.to_matrix()
    up, view = turn @ Vector((0, 1, 0)), turn @ Vector((0, 0, -1))
    camera.location = up * (ABOVE - BELOW) / 2 * 32 / 48 - view * 60
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    bpy.context.collection.objects.link(sun)
    sun.data.energy, sun.data.angle, sun.data.color = 4.6, math.radians(4), (1, 0.93, 0.80)
    sun.rotation_euler = Vector((0.42, 0.20, -1)).to_track_quat("-Z", "Y").to_euler()
    world = bpy.data.worlds.new("sky")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.62, 0.70, 0.80, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    scene.render.filepath = str(options.out.resolve())
    bpy.ops.render.render(write_still=True)


main()
