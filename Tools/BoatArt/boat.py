"""Builds the sampan of the web client and renders it from every side.

    Blender -b --python Tools/BoatArt/boat.py -- --out DIR [--only 0,4,8] [--samples 96]

One unit is one map cell and the camera is the trees' (Tools/TreeArt/grow.py). The origin is where
whoever is aboard stands. For each of 32 headings, clockwise from north, there are three pictures:
NN.png the boat above the water, NN-front.png white where it is nearer than whoever stands in it,
and NN-mirror.png the boat upside down, as the water shows it. pack.py makes sheets of them.
"""

import argparse
import math
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

HEADINGS = 32
PIXELS = 144
PITCH = math.asin(32 / 48)
SUN = (0.42, 0.20)
ABOVE, BELOW, SIDE = 5.75, 3.25, 2.75   # what the picture holds around the origin, in cells

STERN, BOW = -1.75, 2.15
dice = random.Random(7)


def curve(points, t):
    xs, ys = zip(*points)
    k = np.linspace(xs[0], xs[-1], 200)
    v = np.interp(k, xs, ys)
    for _ in range(3):                       # round the corners off
        v = np.convolve(np.pad(v, 9, mode="reflect", reflect_type="odd"), np.ones(19) / 19, "valid")
    return float(np.interp(t, k, v))


def half(t): return curve([(0, .44), (.2, .60), (.45, .67), (.7, .58), (.88, .38), (1, .20)], t)
def rail(t): return curve([(0, .72), (.2, .53), (.45, .44), (.7, .52), (.88, .72), (1, .92)], t)
def keel(t): return curve([(0, .10), (.2, -.12), (.5, -.2), (.75, -.08), (.9, .18), (1, .42)], t)


def side(t, v):
    """A spot on the starboard side: t from stern to bow, v from the bottom up to the rail."""
    bulge = 0.70 + 0.30 * math.sin(v * math.pi / 2)
    return Vector((STERN + (BOW - STERN) * t, half(t) * bulge, keel(t) + (rail(t) - keel(t)) * v))


def mesh(name, verts, faces, material, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(v) for v in verts], [], faces)
    data.update()
    thing = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(thing)
    thing.data.materials.append(material)
    thing.parent = ROOT
    if smooth:
        for face in data.polygons:
            face.use_smooth = True
    return thing


def bevel(thing, width=0.012):
    tool = thing.modifiers.new("bevel", "BEVEL")
    tool.width, tool.segments = width, 2
    return thing


def ribbon(name, ring, material, smooth=False):
    """Skin over a list of equal rings of points, with both ends closed."""
    n = len(ring[0])
    verts = [p for r in ring for p in r]
    faces = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j)
             for i in range(len(ring) - 1) for j in range(n)]
    faces += [tuple(range(n)), tuple(range((len(ring) - 1) * n, len(ring) * n))[::-1]]
    return mesh(name, verts, faces, material, smooth)


def pole(name, points, radii, material, sides=12):
    points = [Vector(p) for p in points]
    rings = []
    for i, p in enumerate(points):
        along = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        a = along.cross(Vector((0, 0, 1)) if abs(along.z) < 0.9 else Vector((1, 0, 0))).normalized()
        b = along.cross(a)
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        rings.append([p + (a * math.cos(k * math.tau / sides) + b * math.sin(k * math.tau / sides)) * r for k in range(sides)])
    return ribbon(name, rings, material, True)


def board(name, centre, size, material, turn=0.0):
    x, y, z = (s / 2 for s in size)
    c, s = math.cos(turn), math.sin(turn)
    verts = [Vector(centre) + Vector((a * x * c - b * y * s, a * x * s + b * y * c, d * z))
             for a in (-1, 1) for b in (-1, 1) for d in (-1, 1)]
    return bevel(mesh(name, verts, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], material))


def cut(tree, shader):
    """Lets only what is above the water be seen, or for the mirror only what is under it."""
    nodes, links = tree.nodes, tree.links
    place = nodes.new("ShaderNodeNewGeometry")
    split = nodes.new("ShaderNodeSeparateXYZ")
    links.new(place.outputs["Position"], split.inputs[0])
    side_ = nodes.new("ShaderNodeMath")
    side_.operation, side_.inputs[1].default_value, side_.label = "GREATER_THAN", 0.0, "cut"
    links.new(split.outputs["Z"], side_.inputs[0])
    clear, mix = nodes.new("ShaderNodeBsdfTransparent"), nodes.new("ShaderNodeMixShader")
    links.new(side_.outputs[0], mix.inputs[0])
    links.new(clear.outputs[0], mix.inputs[1])
    links.new(shader, mix.inputs[2])
    out = next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
    links.new(mix.outputs[0], out.inputs[0])


def wood(name, dark, light, stretch, rough=0.62, bump=0.35):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes["Principled BSDF"]
    coord, info = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeObjectInfo")
    shift = nodes.new("ShaderNodeVectorMath")
    shift.operation = "MULTIPLY_ADD"
    links.new(coord.outputs["Object"], shift.inputs[0])
    shift.inputs[1].default_value = stretch
    spread = nodes.new("ShaderNodeMath"); spread.operation = "MULTIPLY"; spread.inputs[1].default_value = 37.0
    links.new(info.outputs["Random"], spread.inputs[0])
    links.new(spread.outputs[0], shift.inputs[2])
    grain = nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value, grain.inputs["Detail"].default_value, grain.inputs["Distortion"].default_value = 1.0, 6.0, 0.6
    links.new(shift.outputs[0], grain.inputs["Vector"])
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.32, 0.68
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (*dark, 1), (*light, 1)
    links.new(grain.outputs["Fac"], ramp.inputs[0])
    # Each board its own shade, and weathered in patches.
    worn = nodes.new("ShaderNodeTexNoise"); worn.inputs["Scale"].default_value = 3.0
    links.new(coord.outputs["Object"], worn.inputs["Vector"])
    tone = nodes.new("ShaderNodeMath"); tone.operation = "MULTIPLY_ADD"
    tone.inputs[1].default_value, tone.inputs[2].default_value = 0.55, 0.55
    links.new(info.outputs["Random"], tone.inputs[0])
    both = nodes.new("ShaderNodeMath"); both.operation = "ADD"
    links.new(tone.outputs[0], both.inputs[0])
    links.new(worn.outputs["Fac"], both.inputs[1])
    less = nodes.new("ShaderNodeMath"); less.operation = "MULTIPLY"; less.inputs[1].default_value = 0.78
    links.new(both.outputs[0], less.inputs[0])
    # Wet and dark just above the water.
    place, split = nodes.new("ShaderNodeNewGeometry"), nodes.new("ShaderNodeSeparateXYZ")
    links.new(place.outputs["Position"], split.inputs[0])
    high = nodes.new("ShaderNodeMath"); high.operation = "ABSOLUTE"
    links.new(split.outputs["Z"], high.inputs[0])
    damp = nodes.new("ShaderNodeMapRange")
    damp.inputs["From Min"].default_value, damp.inputs["From Max"].default_value = 0.05, 0.22
    damp.inputs["To Min"].default_value = 0.42
    links.new(high.outputs[0], damp.inputs["Value"])
    shade = nodes.new("ShaderNodeMath"); shade.operation = "MULTIPLY"
    links.new(less.outputs[0], shade.inputs[0]); links.new(damp.outputs[0], shade.inputs[1])
    colour = nodes.new("ShaderNodeVectorMath"); colour.operation = "SCALE"
    links.new(ramp.outputs[0], colour.inputs[0]); links.new(shade.outputs[0], colour.inputs["Scale"])
    links.new(colour.outputs[0], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    rise = nodes.new("ShaderNodeBump"); rise.inputs["Strength"].default_value, rise.inputs["Distance"].default_value = bump, 0.02
    links.new(grain.outputs["Fac"], rise.inputs["Height"]); links.new(rise.outputs[0], bsdf.inputs["Normal"])
    cut(m.node_tree, bsdf.outputs[0])
    return m


def cloth():
    m = bpy.data.materials.new("sail")
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes["Principled BSDF"]
    coord = nodes.new("ShaderNodeTexCoord")
    stain = nodes.new("ShaderNodeTexNoise")
    stain.inputs["Scale"].default_value, stain.inputs["Detail"].default_value = 1.7, 8.0
    links.new(coord.outputs["Object"], stain.inputs["Vector"])
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.33, 0.66
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (0.33, 0.20, 0.105, 1), (0.60, 0.44, 0.27, 1)
    links.new(stain.outputs["Fac"], ramp.inputs[0])
    links.new(ramp.outputs[0], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.95
    weave = nodes.new("ShaderNodeTexNoise"); weave.inputs["Scale"].default_value = 60
    links.new(coord.outputs["Object"], weave.inputs["Vector"])
    rise = nodes.new("ShaderNodeBump"); rise.inputs["Strength"].default_value, rise.inputs["Distance"].default_value = 0.4, 0.01
    links.new(weave.outputs["Fac"], rise.inputs["Height"]); links.new(rise.outputs[0], bsdf.inputs["Normal"])
    through = nodes.new("ShaderNodeBsdfTranslucent")
    links.new(ramp.outputs[0], through.inputs[0])
    mix = nodes.new("ShaderNodeMixShader"); mix.inputs[0].default_value = 0.38
    links.new(bsdf.outputs[0], mix.inputs[1]); links.new(through.outputs[0], mix.inputs[2])
    cut(m.node_tree, mix.outputs[0])
    return m


def build():
    along, across, up = (3.2, 34, 34), (34, 3.2, 34), (34, 34, 3.0)
    hull = wood("hull", (0.050, 0.027, 0.015), (0.185, 0.108, 0.058), along)
    deck = wood("deck", (0.105, 0.072, 0.045), (0.31, 0.225, 0.145), across, 0.75)
    trim = wood("trim", (0.105, 0.060, 0.030), (0.31, 0.195, 0.108), along, 0.5)
    beam = wood("beam", (0.065, 0.038, 0.021), (0.22, 0.138, 0.078), across)
    spar = wood("spar", (0.13, 0.082, 0.042), (0.36, 0.25, 0.145), up, 0.5, 0.2)
    rope = wood("rope", (0.17, 0.13, 0.078), (0.42, 0.34, 0.22), (40, 40, 40), 0.95)
    iron = wood("iron", (0.03, 0.028, 0.026), (0.08, 0.075, 0.07), (20, 20, 20), 0.4)

    steps = [i / 40 for i in range(41)]
    strakes = 5
    for sign in (1, -1):
        for k in range(strakes):
            low, high = k / strakes, (k + 1) / strakes + 0.03
            ring = []
            for t in steps:
                a, b = side(t, low), side(t, min(high, 1))
                a.y += 0.028                 # each strake laps over the one below
                inside = Vector((0, -0.045, 0))
                ring.append([Vector((p.x, p.y * sign, p.z)) for p in (a, b, b + inside, a + inside)])
            bevel(ribbon(f"strake{k}", ring, hull), 0.006)
        # The rail on top, and a rubbing strake under it.
        for v, wide, tall, out, m in ((1.0, 0.10, 0.055, 0.0, trim), (0.80, 0.05, 0.06, 0.035, trim)):
            ring = []
            for t in steps:
                p = side(t, v) + Vector((0, out, 0))
                ring.append([Vector((p.x, (p.y + dy) * sign, p.z + dz)) for dy, dz in
                             ((-wide / 2, -tall / 2), (wide / 2, -tall / 2), (wide / 2, tall / 2), (-wide / 2, tall / 2))])
            bevel(ribbon("rail", ring, m), 0.012)
        for t in (0.10, 0.24, 0.38, 0.52, 0.66, 0.80):   # ribs
            ring = [[side(t, v) + Vector((dx, dy, 0)) for dx, dy in ((-.03, -.04), (.03, -.04), (.03, -.10), (-.03, -.10))] for v in (.25, .5, .75, .97)]
            ribbon("rib", [[Vector((p.x, p.y * sign, p.z)) for p in r] for r in ring], beam)
    # Blunt ends of upright planks.
    for t, lean in ((0.0, -1), (1.0, 1)):
        for i in range(5):
            a, b = -1 + i * 0.4, -1 + (i + 1) * 0.4 - 0.015
            p, q = side(t, 0), side(t, 1)
            verts = [Vector((c.x + dx * lean, y * c.y, c.z + dz)) for c, dz in ((p, 0), (q, 0.03)) for y in (a, b) for dx in (-0.02, 0.035)]
            bevel(mesh("end", verts, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], beam), 0.008)
        q = side(t, 1)
        board("cap", (q.x, 0, q.z + 0.03), (0.13, q.y * 2 + 0.12, 0.06), trim)
    # The floor, board by board.
    x = STERN + 0.12
    while x < BOW - 0.42:
        wide = dice.uniform(0.13, 0.19)
        t = (x + wide / 2 - STERN) / (BOW - STERN)
        z = max(0.10, keel(t) + 0.12)
        v = (z - keel(t)) / (rail(t) - keel(t))
        board("floor", (x + wide / 2, 0, z - 0.02), (wide - 0.014, (side(t, v).y - 0.05) * 2, 0.04), deck, dice.uniform(-.008, .008))
        x += wide
    ring = []                                # dark under the floor, or the water would show between its boards
    for t in steps[2:-3]:
        z = max(0.04, keel(t) + 0.05)
        y = side(t, (z - keel(t)) / (rail(t) - keel(t))).y - 0.02
        x = side(t, 0).x
        ring.append([Vector((x, -y, z)), Vector((x, y, z)), Vector((x, y, z + 0.01)), Vector((x, -y, z + 0.01))])
    ribbon("bilge", ring, iron)
    # Decked over at both ends, with a beam at the edge.
    for start, stop in ((STERN + 0.05, STERN + 0.55), (BOW - 0.78, BOW - 0.05)):
        x = start
        while x < stop - 0.04:
            wide = min(dice.uniform(0.11, 0.16), stop - x)
            t = (x + wide / 2 - STERN) / (BOW - STERN)
            board("deck", (x + wide / 2, 0, rail(t) - 0.09), (wide - 0.012, (half(t) - 0.03) * 2, 0.04), deck)
            x += wide
        x = stop if start < 0 else start
        t = (x - STERN) / (BOW - STERN)
        board("edge", (x, 0, rail(t) - 0.14), (0.05, (half(t) - 0.04) * 2, 0.14), beam)

    # The mast through its thwart, and a sail stiffened with battens.
    # It stands to port and the sail hangs outward, or it would hide whoever is aboard when the bow is south.
    mast, port, foot, top = 0.98, 0.36, 0.10, 4.05
    t = (mast - STERN) / (BOW - STERN)
    board("thwart", (mast, 0, rail(t) - 0.10), (0.24, (half(t) - 0.03) * 2, 0.06), trim)
    pole("mast", [(mast, port, foot), (mast, port, 2), (mast, port, top)], [0.055, 0.05, 0.032], spar)
    for z in (rail(t) - 0.04, 3.62):
        pole("binding", [(mast, port, z), (mast, port, z + 0.10)], 0.068, rope)
    swing = math.radians(-10)
    way, off = Vector((math.cos(swing), math.sin(swing), 0)), Vector((-math.sin(swing), math.cos(swing), 0))
    LUFF, LEECH, PANELS = 0.62, -0.72, 6    # ahead of the mast and behind it

    def on_sail(s, h):
        """s from the edge behind to the one ahead, h from the boom up to the yard."""
        reach = LEECH + (LUFF - LEECH) * s
        narrow = 1 - 0.16 * h * h
        low, high = 0.98 + 0.05 * s, 3.42 + 0.46 * (1 - s)
        belly = math.sin(math.pi * (0.12 + 0.80 * s)) * 0.17
        ripple = 0.030 * math.sin(math.pi * ((h * PANELS) % 1)) if 0 < h < 1 else 0
        return Vector((mast, port + 0.07, 0)) + way * reach * narrow + off * (belly + ripple) + Vector((0, 0, low + (high - low) * h))

    n, m = 24, PANELS * 8
    verts = [on_sail(i / n, j / m) for j in range(m + 1) for i in range(n + 1)]
    faces = [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(m) for i in range(n)]
    mesh("sail", verts, faces, cloth(), True)
    for k in range(PANELS + 1):
        h, thick = k / PANELS, 0.036 if k in (0, PANELS) else 0.02
        for side_ in ((-1,) if k in (0, PANELS) else (-1, 1)):
            pole("batten", [on_sail(-0.04 + 1.08 * i / 12, h) + off * 0.022 * side_ for i in range(13)], thick, spar, 8)
        pole("parrel", [on_sail(0.5, h) + off * 0.02, (mast, port - 0.06, on_sail(0.5, h).z)], 0.012, rope, 6)
    post = Vector((STERN + 0.12, 0.30, rail(0.03)))
    for k in (0, 1, 2):                        # the sheets that hold it
        tip = on_sail(-0.03, k / PANELS)
        pole("sheet", [tip, tip.lerp(post, 0.5) - Vector((0, 0, 0.10)), post], 0.009, rope, 6)
    pole("halyard", [(mast, port + 0.02, top - 0.1), on_sail(0.5, 1)], 0.012, rope, 6)
    for sign in (1, -1):
        pole("stay", [(mast, port, top - 0.12), (mast + 0.42, sign * half(t) * 0.92, rail(t))], 0.009, rope, 6)

    # The steering oar over the stern, a coil of rope, a basket and a jar.
    pole("cleat", [(STERN + 0.10, 0.14, rail(0) - 0.05), (STERN + 0.10, 0.14, rail(0) + 0.16)], 0.03, spar)
    a, b = Vector((STERN + 0.75, 0.20, rail(0) + 0.34)), Vector((STERN - 0.98, 0.09, -0.35))
    pole("oar", [a, a.lerp(b, 0.5), b], [0.024, 0.03, 0.03], spar)
    c, d = a.lerp(b, 0.62), b
    flat = [[p + Vector((0, y, 0)) + Vector((0, 0, z)) for y, z in ((-w, -.012), (w, -.012), (w, .012), (-w, .012))]
            for p, w in ((c, 0.03), (c.lerp(d, 0.3), 0.085), (d, 0.10))]
    ribbon("blade", flat, spar)
    for k in range(4):
        r, z = 0.15 - k * 0.012, rail(0.9) - 0.05 + k * 0.032
        pole("coil", [(BOW - 0.42 + r * math.cos(i * math.tau / 24), 0.02 + r * math.sin(i * math.tau / 24), z) for i in range(25)], 0.02, rope, 8)
    t = (0.45 - STERN) / (BOW - STERN)
    ring = [[Vector((0.52 + r * math.cos(k * math.tau / 20), -0.34 + r * math.sin(k * math.tau / 20), z)) for k in range(20)]
            for r, z in ((.12, .10), (.15, .2), (.16, .32), (.15, .38), (.12, .38), (.11, .30))]
    ribbon("basket", ring, rope, True)
    ring = [[Vector((-1.02 + r * math.cos(k * math.tau / 20), 0.36 + r * math.sin(k * math.tau / 20), z)) for k in range(20)]
            for r, z in ((.07, .10), (.12, .18), (.125, .27), (.07, .37), (.06, .40), (.075, .42))]
    ribbon("jar", ring, iron, True)


def flag():
    """White where the boat is nearer than whoever stands at the origin."""
    m = bpy.data.materials.new("nearer")
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    place, split, near, light = (nodes.new(f"ShaderNode{k}") for k in ("NewGeometry", "SeparateXYZ", "Math", "Emission"))
    near.operation, near.inputs[1].default_value = "LESS_THAN", 0.0
    links.new(place.outputs["Position"], split.inputs[0])
    links.new(split.outputs["Y"], near.inputs[0])
    links.new(near.outputs[0], light.inputs[0])
    cut(m.node_tree, light.outputs[0])
    return m


def stage(samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    try:
        settings = bpy.context.preferences.addons["cycles"].preferences
        settings.compute_device_type = "METAL"
        settings.get_devices()
        for device in settings.devices:
            device.use = True
        scene.cycles.device = "GPU"
    except (TypeError, KeyError):
        pass
    scene.cycles.samples, scene.cycles.use_denoising = samples, True
    scene.cycles.transparent_max_bounces = 24
    scene.render.use_persistent_data = True
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format, scene.render.image_settings.color_mode = "PNG", "RGBA"
    scene.render.resolution_x, scene.render.resolution_y = round(2 * SIDE * PIXELS), round((ABOVE + BELOW) * PIXELS * 32 / 48)
    scene.render.resolution_percentage = 100
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type, camera.data.sensor_fit = "ORTHO", "HORIZONTAL"
    camera.data.ortho_scale, camera.data.clip_end = 2 * SIDE, 200
    camera.rotation_euler = (math.pi / 2 - PITCH, 0, 0)
    up, view = Vector((0, math.sin(PITCH), math.cos(PITCH))), Vector((0, math.cos(PITCH), -math.sin(PITCH)))
    camera.location = up * (ABOVE - BELOW) / 2 * 32 / 48 - view * 60
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    bpy.context.collection.objects.link(sun)
    sun.data.energy, sun.data.angle, sun.data.color = 5.6, math.radians(3), (1, 0.93, 0.78)
    sun.rotation_euler = Vector((SUN[0], SUN[1], -1)).to_track_quat("-Z", "Y").to_euler()
    world = bpy.data.worlds.new("sky")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.72, 0.83, 1.0, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.6


def main():
    global ROOT
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--only", default="")
    parser.add_argument("--samples", type=int, default=96)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ROOT = bpy.data.objects.new("boat", None)
    bpy.context.collection.objects.link(ROOT)
    build()
    stage(args.samples)
    scene, layer, nearer = bpy.context.scene, bpy.context.view_layer, flag()

    def shoot(name, samples, only=None):
        layer.material_override = only
        scene.cycles.samples, scene.cycles.use_denoising = samples, only is None
        scene.render.filepath = str(out / name)
        bpy.ops.render.render(write_still=True)

    def flip(under):
        ROOT.scale.z = -1 if under else 1
        for m in bpy.data.materials:
            for node in m.node_tree.nodes if m.node_tree else ():
                if node.label == "cut":
                    node.operation = "LESS_THAN" if under else "GREATER_THAN"

    wanted = [int(n) for n in args.only.split(",")] if args.only else range(HEADINGS)
    for upside in (False, True):
        flip(upside)
        for n in wanted:
            ROOT.rotation_euler.z = math.pi / 2 - n * math.tau / HEADINGS   # the bow is along x
            if upside:
                shoot(f"{n:02}-mirror.png", max(16, args.samples // 3))
            else:
                shoot(f"{n:02}.png", args.samples)
                shoot(f"{n:02}-front.png", 24, nearer)


if __name__ == "__main__":
    main()
