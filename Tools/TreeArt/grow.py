"""Grows and renders the trees that replace the classic ones in the web client.

    Blender -b --python Tools/TreeArt/grow.py -- --out DIR [--only maple] [--seeds 1,2,3] [--samples 96]

Branches come from space colonization (Runions et al. 2007): points are scattered through the
crown, and the tree keeps growing towards those that are nearest until it has used them up.
Leaves are real geometry. One unit is one map cell, 48 pixels wide and 32 high, so the camera
looks down at asin(32/48). Every tree gives two images at twice the game's size, both with the
foot of the trunk at the same place: NAME-SEED.png and NAME-SEED-shadow.png.
"""

import argparse
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np

PIXELS = 96                      # per cell, twice the game's 48
PITCH = math.asin(32 / 48)
SUN = (0.42, 0.20)               # how far a shadow falls right and away, per unit of height

# height and spread in cells; `lobes` clumps of foliage; `low` is where the crown starts.
SPECIES = {
    "maple": dict(height=10.2, spread=4.5, low=0.29, lobes=27, lobe=1.2, trunk=0.25, leaf=0.135,
                  leaves=90000, top=0.75, colours=[(0.165, 0.265, 0.018), (0.33, 0.41, 0.028), (0.065, 0.150, 0.014)],
                  bark=(0.150, 0.088, 0.042)),
}


def crown(rng, spec):
    """Clump centres and radii: an egg-shaped crown made of overlapping bunches."""
    height, low = spec["height"], spec["low"]
    centres, radii = [], []
    tries = 0
    while len(centres) < spec["lobes"] and tries < 4000:
        tries += 1
        t = rng.random()                                   # 0 at the crown's foot, 1 at the top
        reach = spec["spread"] * (math.sin(math.pi * min(1, 0.18 + t * 0.82)) ** 0.7) * (1 - t * (1 - spec["top"]) * 0.9)
        angle, r = rng.uniform(0, 2 * math.pi), reach * math.sqrt(rng.uniform(0.15, 1)) - spec["lobe"] * 0.55
        size = spec["lobe"] * rng.uniform(0.7, 1.15) * (1 - 0.3 * t)
        z = height * (low + (0.93 - low) * t)
        c = np.array([math.cos(angle) * max(0, r), math.sin(angle) * max(0, r), z])
        if any(np.linalg.norm((c - o) * (1, 1, 1.15)) < 0.62 * (size + s) for o, s in zip(centres, radii)):
            continue
        centres.append(c)
        radii.append(size)
    return np.array(centres), np.array(radii)


def colonize(rng, spec, centres, radii):
    """Nodes and parents of the branches."""
    points = []
    for c, r in zip(centres, radii):
        n = int(150 * r ** 2)
        d = rng.normal(size=(n, 3))
        d /= np.linalg.norm(d, axis=1)[:, None]
        points.append(c + d * (r * rng.random(n) ** (1 / 2.4))[:, None] * (1, 1, 0.8))
    points = np.concatenate(points)
    step, kill, sight = 0.16, 0.34, 3.2
    nodes, parents = [np.zeros(3)], [-1]
    lean = rng.normal(0, 0.05, 2)
    while nodes[-1][2] < spec["height"] * spec["low"] * 0.75:       # a bare trunk first
        d = np.array([lean[0] + rng.normal(0, 0.07), lean[1] + rng.normal(0, 0.07), 1.0])
        nodes.append(nodes[-1] + d / np.linalg.norm(d) * step)
        parents.append(len(nodes) - 2)
    near = np.full(len(points), np.inf)
    owner = np.zeros(len(points), int)
    done = 0
    for _ in range(260):
        array = np.array(nodes)
        for i in range(done, len(array)):
            distance = np.linalg.norm(points - array[i], axis=1)
            closer = distance < near
            near[closer], owner[closer] = distance[closer], i
        done = len(array)
        alive = near > kill
        points, near, owner = points[alive], near[alive], owner[alive]
        if not len(points):
            break
        seen = near < max(sight, near.min() + 0.01)
        pull = {}
        for i, p in zip(owner[seen], points[seen]):
            d = p - array[i]
            pull.setdefault(i, []).append(d / np.linalg.norm(d))
        grown = 0
        for i, ds in pull.items():
            d = np.mean(ds, axis=0) + rng.normal(0, 0.10, 3)
            if parents[i] >= 0:                                      # wood does not turn sharply
                back = array[i] - array[parents[i]]
                d = d / (np.linalg.norm(d) + 1e-9) + 0.55 * back / np.linalg.norm(back)
            new = array[i] + d / (np.linalg.norm(d) + 1e-9) * step
            if np.linalg.norm(array - new, axis=1).min() < step * 0.4:
                continue
            nodes.append(new)
            parents.append(int(i))
            grown += 1
        if not grown:
            break
    return np.array(nodes), np.array(parents)


def thickness(spec, nodes, parents):
    """Each branch is as thick as all it carries (da Vinci's rule)."""
    area = np.zeros(len(nodes))
    children = np.zeros(len(nodes), int)
    for i in range(len(nodes) - 1, 0, -1):
        if children[i] == 0:
            area[i] = 1
        area[parents[i]] += area[i]
        children[parents[i]] += 1
    radius = area ** (1 / 2.3)
    radius *= spec["trunk"] / radius[0]
    flare = 1 + 0.75 * np.exp(-nodes[:, 2] / 0.28)
    return np.maximum(radius * flare, 0.007), children


def wood(nodes, parents, radius, children, material):
    curve = bpy.data.curves.new("wood", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = "3D", 1.0, 3
    heir = {}
    for i in range(1, len(nodes)):
        p = parents[i]
        if p not in heir or radius[i] > radius[heir[p]]:
            heir[p] = i
    for i in range(1, len(nodes)):
        if i != heir[parents[i]] or parents[i] == 0:
            chain = [parents[i], i]
            while chain[-1] in heir:
                chain.append(heir[chain[-1]])
            spline = curve.splines.new("POLY")
            spline.points.add(len(chain) - 1)
            width = radius[chain].copy()
            width[0] = min(width[0], width[1] * 1.15)
            spline.points.foreach_set("co", np.c_[nodes[chain], np.ones(len(chain))].ravel())
            spline.points.foreach_set("radius", width)
    curve.materials.append(material)
    thing = bpy.data.objects.new("wood", curve)
    bpy.context.collection.objects.link(thing)
    return thing


def leaves(rng, spec, nodes, radius, centres, radii, material):
    twigs = nodes[(radius < 0.022) & (nodes[:, 2] > spec["height"] * spec["low"] * 0.7)]
    n = spec["leaves"]
    at = twigs[rng.integers(0, len(twigs), n)] + rng.normal(0, 0.13, (n, 3))
    # Which clump each belongs to, for the way it faces and for its shade.
    nearest = np.argmin(np.stack([np.linalg.norm(at - c, axis=1) / r for c, r in zip(centres, radii)]), axis=0)
    out = at - centres[nearest]
    depth = np.linalg.norm(out, axis=1) / radii[nearest]
    out /= np.linalg.norm(out, axis=1)[:, None] + 1e-9
    normal = out * 0.75 + (0, 0, 0.75) + rng.normal(0, 0.42, (n, 3))
    normal /= np.linalg.norm(normal, axis=1)[:, None]
    along = np.cross(normal, rng.normal(size=(n, 3)))
    along += (0, 0, -0.35)                                            # tips hang
    along -= normal * (along * normal).sum(1)[:, None]
    along /= np.linalg.norm(along, axis=1)[:, None]
    side = np.cross(normal, along)
    size = spec["leaf"] * rng.uniform(0.65, 1.25, n)[:, None]
    # A pointed leaf folded along its rib: stem, two shoulders a side, tip.
    shape = [(0, 0, 0), (0.35, 0.36, 0.10), (0.68, 0.27, 0.07), (1, 0, -0.10), (0.68, -0.27, 0.07), (0.35, -0.36, 0.10)]
    verts = np.stack([at + (along * a + side * b + normal * c) * size for a, b, c in shape], 1).reshape(-1, 3)
    base = np.arange(n)[:, None] * 6
    faces = np.concatenate([base + (0, 1, 2, 3), base + (0, 3, 4, 5)], 1).reshape(-1)
    mesh = bpy.data.meshes.new("leaves")
    mesh.vertices.add(len(verts))
    mesh.vertices.foreach_set("co", verts.ravel())
    mesh.loops.add(len(faces))
    mesh.loops.foreach_set("vertex_index", faces.astype(np.int32))
    mesh.polygons.add(n * 2)
    mesh.polygons.foreach_set("loop_start", np.arange(n * 2) * 4)
    mesh.update(calc_edges=True)
    main, light, dark = (np.array(c) for c in spec["colours"])
    mix = np.clip(rng.normal(0.22, 0.28, n) + 0.25 * (depth - 0.7) + rng.normal(0, 0.13, len(centres))[nearest], 0, 1)[:, None]
    colour = np.where(mix > 0.5, main + (light - main) * (mix * 2 - 1), dark + (main - dark) * mix * 2)
    colour = colour * rng.uniform(0.8, 1.2, n)[:, None]
    attribute = mesh.color_attributes.new("tint", "FLOAT_COLOR", "POINT")
    attribute.data.foreach_set("color", np.repeat(np.c_[colour, np.ones(n)], 6, 0).ravel())
    mesh.materials.append(material)
    thing = bpy.data.objects.new("leaves", mesh)
    bpy.context.collection.objects.link(thing)
    return thing


def materials(spec):
    leaf = bpy.data.materials.new("leaf")
    leaf.use_nodes = True
    t = leaf.node_tree
    t.nodes.clear()
    out, mix, glossy = t.nodes.new("ShaderNodeOutputMaterial"), t.nodes.new("ShaderNodeMixShader"), t.nodes.new("ShaderNodeBsdfPrincipled")
    through, tint = t.nodes.new("ShaderNodeBsdfTranslucent"), t.nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "tint"
    mix.inputs[0].default_value = 0.32
    glossy.inputs["Roughness"].default_value = 0.5
    t.links.new(tint.outputs[0], glossy.inputs["Base Color"])
    t.links.new(tint.outputs[0], through.inputs[0])
    t.links.new(glossy.outputs[0], mix.inputs[1])
    t.links.new(through.outputs[0], mix.inputs[2])
    t.links.new(mix.outputs[0], out.inputs[0])

    bark = bpy.data.materials.new("bark")
    bark.use_nodes = True
    t = bark.node_tree
    shader = t.nodes["Principled BSDF"]
    where, scale = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeMapping")
    noise, ramp, bump = t.nodes.new("ShaderNodeTexNoise"), t.nodes.new("ShaderNodeValToRGB"), t.nodes.new("ShaderNodeBump")
    scale.inputs["Scale"].default_value = (16, 16, 3)
    noise.inputs["Detail"].default_value = 6
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.32, 0.7
    ramp.color_ramp.elements[0].color = (*(c * 0.4 for c in spec["bark"]), 1)
    ramp.color_ramp.elements[1].color = (*(c * 2.2 for c in spec["bark"]), 1)
    bump.inputs["Strength"].default_value = 0.8
    bump.inputs["Distance"].default_value = 0.05
    t.links.new(where.outputs["Object"], scale.inputs[0])
    t.links.new(scale.outputs[0], noise.inputs["Vector"])
    t.links.new(noise.outputs[0], ramp.inputs[0])
    t.links.new(ramp.outputs[0], shader.inputs["Base Color"])
    t.links.new(noise.outputs[0], bump.inputs["Height"])
    t.links.new(bump.outputs[0], shader.inputs["Normal"])
    shader.inputs["Roughness"].default_value = 0.95
    return leaf, bark


def stage(spec, samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == "METAL"
    scene.cycles.device = "GPU"
    scene.cycles.samples, scene.cycles.use_denoising = samples, True
    scene.cycles.max_bounces = 6
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format, scene.render.image_settings.color_mode = "PNG", "RGBA"

    # The foot of the trunk is at (left, up) in cells of screen from the bottom left corner.
    left, below = spec["spread"] + 1.6, spec["spread"] * 0.67 + 1.2
    right = spec["spread"] + 1.6 + spec["height"] * SUN[0]
    above = spec["height"] * math.cos(PITCH) + spec["spread"] * 0.67 + 0.5
    width, height = round((left + right) * PIXELS), round((below + above) * PIXELS)
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = width, height, 100
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type, camera.data.sensor_fit = "ORTHO", "HORIZONTAL"
    camera.data.ortho_scale = width / PIXELS
    camera.data.clip_end = 200
    camera.rotation_euler = (math.pi / 2 - PITCH, 0, 0)
    up = np.array([0, math.sin(PITCH), math.cos(PITCH)])
    view = np.array([0, math.cos(PITCH), -math.sin(PITCH)])
    camera.location = np.array([(right - left) / 2, 0, 0]) + up * (above - below) / 2 - view * 60

    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    bpy.context.collection.objects.link(sun)
    sun.data.energy, sun.data.angle, sun.data.color = 6.4, math.radians(3), (1, 0.93, 0.78)
    from mathutils import Vector
    sun.rotation_euler = Vector((SUN[0], SUN[1], -1)).to_track_quat("-Z", "Y").to_euler()
    world = bpy.data.worlds.new("sky")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.72, 0.83, 1.0, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.5
    return dict(width=width, height=height, footX=round(left * PIXELS), footY=height - round(below * PIXELS))


def build(name, seed, out, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module="cycles")
    spec, rng = SPECIES[name], np.random.default_rng(seed)
    centres, radii = crown(rng, spec)
    nodes, parents = colonize(rng, spec, centres, radii)
    radius, children = thickness(spec, nodes, parents)
    leaf, bark = materials(spec)
    things = [wood(nodes, parents, radius, children, bark), leaves(rng, spec, nodes, radius, centres, radii, leaf)]
    place = stage(spec, samples)
    scene = bpy.context.scene
    scene.render.filepath = str(out / f"{name}-{seed}.png")
    bpy.ops.render.render(write_still=True)

    bpy.ops.mesh.primitive_plane_add(size=80)
    bpy.context.object.is_shadow_catcher = True
    for thing in things:
        thing.visible_camera = False
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0  # the sun's shadow alone
    scene.render.filepath = str(out / f"{name}-{seed}-shadow.png")
    scene.cycles.samples = max(16, samples // 3)
    bpy.ops.render.render(write_still=True)
    print("TREE", name, seed, "lobes", len(centres), "nodes", len(nodes), json.dumps(place))
    return place


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--only")
    parser.add_argument("--seeds", default="1,2,3")
    parser.add_argument("--samples", type=int, default=96)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    places = {}
    for name in [args.only] if args.only else SPECIES:
        for seed in map(int, args.seeds.split(",")):
            places[f"{name}-{seed}"] = build(name, seed, out, args.samples)
    known = json.loads((out / "trees.json").read_text()) if (out / "trees.json").exists() else {}
    (out / "trees.json").write_text(json.dumps(known | places, indent=1))


main()
