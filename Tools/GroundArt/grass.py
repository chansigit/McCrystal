"""Renders the grass the web client lays over the classic green tiles: a picture that repeats.

    Blender -b --python Tools/GroundArt/grass.py -- --out grass.png [--samples 96]

Every blade is geometry, seen and lit like the trees of Tools/TreeArt. The picture is 12 map cells
wide and 12 high (576 x 384 of the game's pixels) at three to one, and its edges meet: whatever
grows near one edge grows again beyond the other.
"""

import argparse
import math
import sys

import bpy
import numpy as np
from mathutils import Vector

SIDE, PIXELS = 12, 144
PITCH, SUN = math.asin(32 / 48), (0.42, 0.20)


def grow(rng):
    """Blades as (n, 7) points: two at the foot, two at each of two bends, and the tip."""
    tufts = rng.random((13000, 2)) * SIDE
    of = rng.integers(0, len(tufts), 270000)
    at = tufts[of] + rng.normal(0, 0.085, (len(of), 2))
    size = rng.uniform(0.75, 1.3, len(tufts))[of]
    n = len(at)
    away = rng.uniform(0, 2 * math.pi, n)
    lean = np.c_[np.cos(away), np.sin(away)] * rng.uniform(0.15, 1.0, n)[:, None]
    tall, wide = rng.uniform(0.07, 0.185, n) * size, rng.uniform(0.0065, 0.0125, n)
    face = away + math.pi / 2 + rng.normal(0, 0.5, n)
    side = np.c_[np.cos(face), np.sin(face), np.zeros(n)] * wide[:, None]
    foot = np.c_[at % SIDE, np.zeros(n)]
    points = []
    for up, out, broad in ((0, 0, 1), (0.5, 0.16, 0.95), (0.86, 0.5, 0.62)):
        middle = foot + np.c_[lean * (tall * out)[:, None], tall * up]
        points += [middle - side * broad, middle + side * broad]
    points.append(foot + np.c_[lean * (tall * 1.02)[:, None], tall * (1.05 - 0.35 * np.linalg.norm(lean, axis=1))])
    points = np.stack(points, 1)
    fresh = np.clip(rng.normal(0.5, 0.22, len(tufts))[of] + rng.normal(0, 0.16, n), 0, 1)[:, None]
    colour = np.array([0.055, 0.150, 0.016]) * (1 - fresh) + np.array([0.190, 0.330, 0.045]) * fresh
    dry = rng.random(n) < 0.035
    colour[dry] = np.array([0.36, 0.31, 0.13]) * rng.uniform(0.6, 1.1, dry.sum())[:, None]
    # The blades by an edge once more, past the other one.
    for axis in (0, 1):
        low, high = foot[:, axis] < 0.6, foot[:, axis] > SIDE - 0.6
        shift = np.zeros(3)
        shift[axis] = SIDE
        points = np.concatenate([points, points[low] + shift, points[high] - shift])
        colour = np.concatenate([colour, colour[low], colour[high]])
        foot = np.concatenate([foot, foot[low] + shift, foot[high] - shift])
    return points, colour


def leaf_material():
    material = bpy.data.materials.new("blade")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    tint = nodes.new("ShaderNodeAttribute")
    tint.attribute_name = "tint"
    front, through, both, end = (nodes.new(k) for k in ("ShaderNodeBsdfPrincipled", "ShaderNodeBsdfTranslucent",
                                                       "ShaderNodeMixShader", "ShaderNodeOutputMaterial"))
    front.inputs["Roughness"].default_value = 0.5
    both.inputs[0].default_value = 0.35
    links.new(tint.outputs["Color"], front.inputs["Base Color"])
    links.new(tint.outputs["Color"], through.inputs["Color"])
    links.new(front.outputs[0], both.inputs[1])
    links.new(through.outputs[0], both.inputs[2])
    links.new(both.outputs[0], end.inputs["Surface"])
    return material


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--samples", type=int, default=96)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    points, colour = grow(np.random.default_rng(7))
    n = len(points)
    faces = (np.array([[0, 1, 3], [0, 3, 2], [2, 3, 5], [2, 5, 4], [4, 5, 6]])[None] + np.arange(n)[:, None, None] * 7).reshape(-1, 3)
    mesh = bpy.data.meshes.new("grass")
    mesh.from_pydata(points.reshape(-1, 3).tolist(), [], faces.tolist())
    dark = np.array([0.42, 0.42, 0.75, 0.75, 1.0, 1.0, 1.15])       # little light gets down between them
    tint = (colour[:, None] * dark[None, :, None]).reshape(-1, 3)
    mesh.color_attributes.new("tint", "FLOAT_COLOR", "POINT").data.foreach_set("color", np.c_[tint, np.ones(len(tint))].ravel())
    mesh.materials.append(leaf_material())
    grass = bpy.data.objects.new("grass", mesh)
    bpy.context.collection.objects.link(grass)
    bpy.ops.mesh.primitive_plane_add(size=SIDE * 3, location=(SIDE / 2, SIDE / 2, 0))
    soil = bpy.data.materials.new("soil")
    soil.use_nodes = True
    soil.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.012, 0.018, 0.005, 1)
    soil.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
    bpy.context.object.data.materials.append(soil)

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == "METAL"
    scene.cycles.device = "GPU"
    scene.cycles.samples, scene.cycles.use_denoising, scene.cycles.filter_width = args.samples, False, 1.1
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x, scene.render.resolution_y = SIDE * PIXELS, round(SIDE * PIXELS * math.sin(PITCH))
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type, camera.data.sensor_fit, camera.data.ortho_scale = "ORTHO", "HORIZONTAL", SIDE
    camera.rotation_euler = (math.pi / 2 - PITCH, 0, 0)
    camera.location = np.array([SIDE / 2, SIDE / 2, 0]) - np.array([0, math.cos(PITCH), -math.sin(PITCH)]) * 40
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    bpy.context.collection.objects.link(sun)
    sun.data.energy, sun.data.angle, sun.data.color = 6.4, math.radians(3), (1, 0.93, 0.78)
    sun.rotation_euler = Vector((SUN[0], SUN[1], -1)).to_track_quat("-Z", "Y").to_euler()
    scene.world = world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.72, 0.83, 1.0, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.5
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = args.out
    bpy.ops.render.render(write_still=True)


main()
