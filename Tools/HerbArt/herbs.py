"""Draws the herbs of Packs/mir-176/Envir/Herbs.txt, and a snake's gall, one picture each.

    Blender -b -P Tools/HerbArt/herbs.py -- OUT [name ...]
    python3 Tools/HerbArt/pack.py OUT Client.Web/wwwroot/herbs

A unit is the width of a cell, 48 pixels, and the camera looks down as the game does. The foot of a plant is at FOOT.
"""
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

SCALE, WIDE, HIGH, FOOT = 144, 1.5, 1.5, 0.24      # pixels to a unit; the size of a picture; how far up the foot is
PITCH = math.asin(32 / 48)
TAU = math.tau
rng = random.Random()
skins = {}


def skin(colour, rough=0.55, shine=0.0):
    key = (colour, rough, shine)
    if key not in skins:
        m = bpy.data.materials.new(colour)
        m.use_nodes = True
        n, l = m.node_tree.nodes, m.node_tree.links
        b = n["Principled BSDF"]
        c = [(int(colour[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)]
        noise, ramp, at = n.new("ShaderNodeTexNoise"), n.new("ShaderNodeValToRGB"), n.new("ShaderNodeNewGeometry")
        noise.inputs["Scale"].default_value = 9
        l.new(at.outputs["Position"], noise.inputs["Vector"])
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.3, 0.7
        ramp.color_ramp.elements[0].color = (*[v * 0.62 for v in c], 1)
        ramp.color_ramp.elements[1].color = (*[min(1, v * 1.3) for v in c], 1)
        l.new(noise.outputs["Fac"], ramp.inputs[0])
        l.new(ramp.outputs[0], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = rough
        b.inputs["Coat Weight"].default_value = shine
        skins[key] = m
    return skins[key]


def mesh(verts, faces, colour, smooth=True, **k):
    data = bpy.data.meshes.new("m")
    data.from_pydata([tuple(v) for v in verts], [], faces)
    for f in data.polygons: f.use_smooth = smooth
    data.materials.append(skin(colour, **k))
    thing = bpy.data.objects.new("m", data)
    bpy.context.collection.objects.link(thing)
    return thing


def leaf(at, yaw, lift, long, wide, colour, droop=0.8, shape=1.0, fold=0.25):
    """A blade from a point, going out at an angle and bending down. shape < 1 is widest near the foot, > 1 near the tip."""
    at, n, rows = Vector(at), 8, []
    pitch, p = lift, Vector((0, 0, 0))
    for i in range(n + 1):
        t = i / n
        w = wide / 2 * max(0.03, math.sin(math.pi * min(1, max(0, t ** shape))) ** 0.8)
        rows += [p + Vector((0, -w, w * fold)), p.copy(), p + Vector((0, w, w * fold))]
        p = p + Vector((math.cos(pitch), 0, math.sin(pitch))) * long / n
        pitch -= droop / n
    turn = Matrix.Rotation(yaw, 3, "Z")
    faces = [f for i in range(n) for f in ((i * 3, i * 3 + 1, i * 3 + 4, i * 3 + 3), (i * 3 + 1, i * 3 + 2, i * 3 + 5, i * 3 + 4))]
    mesh([at + turn @ v for v in rows], faces, colour)
    return at + turn @ p


def stem(points, r, colour):
    points, sides, verts = [Vector(p) for p in points], 6, []
    for i, p in enumerate(points):
        d = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        a = d.cross(Vector((0.3, 1, 0.1))).normalized()
        b = d.cross(a)
        k = r * (1 - 0.45 * i / max(1, len(points) - 1))
        verts += [p + (a * math.cos(j * TAU / sides) + b * math.sin(j * TAU / sides)) * k for j in range(sides)]
    faces = [(i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j)
             for i in range(len(points) - 1) for j in range(sides)]
    mesh(verts, faces, colour)


def arc(at, yaw, out, up, n=7, sag=0.0):
    """Points of a stalk that goes up and leans out."""
    at = Vector(at)
    return [at + Vector((math.cos(yaw) * out * t ** 1.6, math.sin(yaw) * out * t ** 1.6, up * t - sag * t ** 3)) for t in (i / (n - 1) for i in range(n))]


def ball(at, r, colour, squash=1.0, **k):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=r, location=at)
    thing = bpy.context.object
    thing.scale.z = squash
    thing.data.materials.append(skin(colour, **k))
    for f in thing.data.polygons: f.use_smooth = True


def bloom(at, petals, long, wide, colour, heart="e8b52c", lift=0.5, droop=0.6, layers=1, shape=1.3, middle=0.3):
    for k in range(layers):
        s = 1 - 0.24 * k
        for i in range(petals):
            leaf(at, (i + k * 0.5) * TAU / petals + 0.2, lift + 0.35 * k, long * s, wide * s, colour, droop, shape, 0.15)
    if middle: ball(Vector(at) + Vector((0, 0, long * 0.12)), long * middle, heart, 0.7)


def rock(at, r, colour="77736a"):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=r, location=at)
    thing = bpy.context.object
    for v in thing.data.vertices:
        v.co *= 1 + rng.uniform(-0.05, 0.05) + 0.16 * math.sin(v.co.x * 9 / r * 0.3 + 1) * math.cos(v.co.y * 8 / r * 0.3)
    thing.scale = (1.25, 0.9, 0.62)
    thing.data.materials.append(skin(colour, 0.95))


# The habits of growth.
def bush(stems, high, lean, leaves, long, wide, green, top=None, stalk="5d7a34", pairs=True, shape=0.9, lift=0.5, droop=0.9, thick=0.014, bare=0.15):
    for s in range(stems):
        yaw = s * TAU / stems + rng.uniform(-0.4, 0.4)
        k = rng.uniform(0.8, 1.08) if stems > 1 else 1
        line = arc((0, 0, 0), yaw, lean * k if stems > 1 else lean * 0.3, high * k)
        stem(line, thick, stalk)
        for i in range(leaves):
            t = bare + (1 - bare) * i / max(1, leaves - 1)
            at = line[0].lerp(line[-1], 0) if t <= 0 else line[min(5, int(t * 6))].lerp(line[min(6, int(t * 6) + 1)], t * 6 % 1)
            size = 1.05 - 0.5 * t
            for side in ((0, math.pi) if pairs else (0,)):
                leaf(at, i * 1.57 + side + yaw + rng.uniform(-0.25, 0.25), lift, long * size, wide * size, green, droop, shape)
        if top: top(line[-1], yaw)


def rosette(n, long, wide, green, lift=0.9, droop=1.2, shape=1.3, rows=2):
    for r in range(rows):
        for i in range(n):
            leaf((0, 0, 0.01), (i + r * 0.5) * TAU / n + rng.uniform(-0.15, 0.15), lift + r * 0.35, long * (1 - r * 0.2) * rng.uniform(0.88, 1.08), wide, green, droop, shape)


def spikes(n, high, colour, lean=0.18, r=0.03, part=0.35, stalk="6f8a3c"):
    for i in range(n):
        line = arc((0, 0, 0), i * TAU / n + 0.4, lean, high * rng.uniform(0.85, 1.05))
        stem(line, 0.011, stalk)
        for k in range(16):
            t = 1 - part * k / 15
            p = line[0].lerp(line[-1], t) if t < 0 else line[min(5, int(t * 6))].lerp(line[min(6, int(t * 6) + 1)], t * 6 % 1) if t < 1 else line[-1]
            a = k * 2.4
            ball(p + Vector((math.cos(a), math.sin(a), 0)) * r * 0.6, r * (0.55 + 0.45 * k / 15), colour)


def umbel(colour, rays=9, wide=0.17, dots=6):
    def top(at, yaw):
        for i in range(rays):
            a, r = i * TAU / rays, wide * (0.55 if i % 3 == 0 else 1)
            end = at + Vector((math.cos(a) * r, math.sin(a) * r, 0.1))
            stem([at, end], 0.005, "7c9447")
            for k in range(dots): ball(end + Vector((math.cos(k) * 0.03, math.sin(k * 1.7) * 0.03, rng.uniform(0, 0.015))), 0.017, colour)
    return top


def vine(leaf_colour, long, wide, shape=0.7, flower=None, count=16, high=0.85):
    """A climber on three sticks."""
    head = Vector((0, 0, high))
    for i in range(3):
        a = i * TAU / 3 + 0.5
        stem([(math.cos(a) * 0.24, math.sin(a) * 0.24, 0), head * 0.55 + Vector((math.cos(a) * 0.1, math.sin(a) * 0.1, 0)), head + Vector((-math.cos(a) * 0.05, -math.sin(a) * 0.05, 0.05))], 0.016, "7a5a38")
    line = [Vector((math.cos(t * 13) * (0.27 - 0.2 * t), math.sin(t * 13) * (0.27 - 0.2 * t), t * high)) for t in (i / 40 for i in range(41))]
    stem(line, 0.014, "6d7d35")
    for i in range(count):
        p = line[2 + i * 38 // count]
        a = math.atan2(p.y, p.x) + rng.uniform(-0.5, 0.5)
        leaf(p, a, 0.35, long * rng.uniform(0.8, 1.1), wide, leaf_colour, 1.2, shape)
        if flower and i % 2: flower(p + Vector((math.cos(a + 0.7), math.sin(a + 0.7), 0.25)) * 0.12, a)


def grass(n, long, wide, green, lift=1.35, droop=0.7):
    for i in range(n):
        a = i * 2.4
        leaf((math.cos(a) * 0.05, math.sin(a) * 0.05, 0), a, lift + rng.uniform(-0.18, 0.1), long * rng.uniform(0.7, 1.05), wide, green, droop, 0.8, 0.35)


def fern(n, long, green, pinnae=11, wide=0.05, size=0.2, droop=0.5, base=(0, 0, 0)):
    for i in range(n):
        yaw = i * TAU / n + rng.uniform(-0.2, 0.2)
        line = arc(base, yaw, long * 0.72, long * 0.7, 9, long * droop)
        stem(line, 0.009, "6b5a2c")
        for k in range(1, pinnae):
            t = k / pinnae
            p = line[int(t * 8)].lerp(line[min(8, int(t * 8) + 1)], t * 8 % 1)
            for side in (-1.25, 1.25): leaf(p, yaw + side, 0.1, size * math.sin(math.pi * (0.15 + 0.8 * t)), wide, green, 0.5, 0.7)


def palm(at, yaw, long, wide, green, fingers=5):
    for f in range(fingers): leaf(at, yaw + (f - (fingers - 1) / 2) * 0.55, 0.3, long * (1 - 0.13 * abs(f - (fingers - 1) / 2)), wide, green, 0.9, 1.15)


def water(r=0.5):
    bpy.ops.mesh.primitive_circle_add(vertices=40, radius=r, fill_type="NGON", location=(0, 0, -0.01))
    bpy.context.object.scale.y = 0.8
    bpy.context.object.data.materials.append(skin("2f5a66", 0.08))


def berries(colour, n=14, r=0.024, spread=0.055):
    def top(at, yaw):
        for i in range(n):
            a = i * 2.4
            ball(at + Vector((math.cos(a) * spread * (i / n) ** 0.5, math.sin(a) * spread * (i / n) ** 0.5, 0.05 + 0.05 * (1 - i / n))), r, colour, shine=0.8)
    return top


def daisy(colour, petals=14, long=0.09, heart="e0a020", **k):
    return lambda at, yaw: bloom(at, petals, long, long * 0.33, colour, heart, **{"lift": 0.25, "droop": 0.5, **k})


def bells(colour, n=3, long=0.1):
    def top(at, yaw):
        for i in range(n):
            p = at + Vector((math.cos(yaw + i * 2.1) * 0.07, math.sin(yaw + i * 2.1) * 0.07, -0.07 * i))
            stem([at - Vector((0, 0, 0.07 * i + 0.03)), p], 0.006, "6f8a3c")
            bloom(p, 5, long, long * 0.7, colour, "f4e7c0", 0.55, 0.1, middle=0.16)
    return top


def tuft(colour, r=0.055, spines=16, heart=None):
    def top(at, yaw):
        ball(at, r * 0.8, heart or "56752e")
        for i in range(spines): leaf(at + Vector((0, 0, r * 0.4)), i * 2.4, 0.5 + 0.9 * (i % 4) / 4, r * 2, r * 0.35, colour, 0.4)
    return top


def ginseng(red="d8261c", tiers=4, long=0.27):
    line = arc((0, 0, 0), 0.3, 0.03, 0.5)
    stem(line, 0.016, "7c8a3e")
    for i in range(tiers):
        a = i * TAU / tiers + 0.4
        end = line[4] + Vector((math.cos(a) * 0.15, math.sin(a) * 0.15, 0.07))
        stem([line[4], end], 0.009, "7c8a3e")
        palm(end, a, long, 0.1, "3f7d33")
    stem([line[4], line[4] + Vector((0, 0, 0.32))], 0.009, "7c8a3e")
    berries(red, 20, 0.03, 0.08)(line[4] + Vector((0, 0, 0.3)), 0)


def peony():
    bush(6, 0.42, 0.3, 3, 0.3, 0.13, "39703a")
    for a, r, z in ((0.4, 0.2, 0.52), (2.6, 0.22, 0.48), (4.6, 0.12, 0.6)):
        bloom((math.cos(a) * r, math.sin(a) * r, z), 9, 0.2, 0.17, "c9337a", "f0c238", 0.35, 0.1, 3, 1.5, 0.16)


def cattail():
    grass(14, 0.95, 0.045, "5b8a3a", 1.42, 0.35)
    for i, (x, y) in enumerate(((0.05, 0), (-0.1, 0.05), (0.13, -0.05))):
        h = 0.95 - 0.1 * i
        stem([(x * 0.5, y, 0), (x, y, h)], 0.011, "7c9447")
        for k in range(9): ball((x * 0.97, y, h - 0.28 + k * 0.021), 0.036, "6e3f1c", rough=0.95)
        stem([(x, y, h - 0.1), (x, y, h + 0.06)], 0.012, "c9a94e")


def duckweed():
    water(0.56)
    for i in range(30):
        a, r = i * 2.4, 0.5 * (i / 30) ** 0.5
        for k in range(3): leaf((math.cos(a) * r, math.sin(a) * r * 0.78, 0.012), a + k * 2.1, 0.12, 0.1, 0.09, rng.choice(("6fa83a", "5c9a3a", "86b548")), 0.1, 1)
    bloom((0.1, -0.1, 0.05), 5, 0.07, 0.05, "fbfbf2")


def scatter(colour, heart):
    for i in range(9):
        a, r = i * 2.4, 0.1 + 0.032 * i
        p = Vector((math.cos(a) * r, math.sin(a) * r * 0.8, rng.uniform(0.1, 0.22)))
        stem([(p.x * 0.8, p.y * 0.8, 0), p], 0.006, "6f8a3c")
        bloom(p, 7, 0.055, 0.03, colour, heart, 0.2, 0.3)


def pad(x, y, r):
    turn = rng.uniform(0, TAU)
    ring = [(x + math.cos(turn + 0.2 + k * (TAU - 0.4) / 24) * r, y + math.sin(turn + 0.2 + k * (TAU - 0.4) / 24) * r * 0.95, 0.02) for k in range(25)]
    mesh([(x, y, 0.005), *ring], [(0, k + 1, k + 2) for k in range(24)], "4a8a48", rough=0.3)


def orchid():
    rock((0, 0.05, 0.03), 0.3)
    for i in range(7):
        a = i * TAU / 7
        line = arc((0, 0, 0.14), a, 0.22, 0.42, 7, 0.06)
        stem(line, 0.022, "a8a044")
        for k in range(2, 6): leaf(line[k], a + (k % 2) * 2.6 - 1.3, 0.5, 0.15, 0.045, "4f8a3c", 0.5)
        if i % 2 == 0: bloom(line[-1], 5, 0.11, 0.055, "e9a7cf", "8c2d6d", 0.35, 0.3, middle=0.22)


def rockfern(green, long, wide=0.06, plain=False):
    rock((0, 0.05, 0.03), 0.32)
    if plain:
        for i in range(12): leaf((rng.uniform(-0.15, 0.15), rng.uniform(-0.06, 0.06), 0.17), i * TAU / 12, 1.0, long, wide, green, 0.9, 0.9)
    else: fern(8, long, green, base=(0, 0, 0.15), wide=wide, size=0.19)


def trumpet(colour, inner, long=0.12):
    def flower(at, yaw):
        bloom(at, 6, long, long * 1.05, colour, inner, 0.6, 0.5, shape=1.7, middle=0.18)
    return flower


TEAS = (("蒙顶", "3f7a38", "9cc65a"), ("阳羡", "4c8a3a", "b4d465"), ("仙茗", "357044", "8ecb84"), ("紫笋", "3f6e3c", "9a5a8a"))


def tea_bush(green, tip):
    """A low, round, close bush with the new shoots standing up out of it."""
    ball((0, 0, 0.24), 0.35, "24451f", 0.75)
    for k in range(330):
        up, yaw = math.acos(1 - rng.random()), rng.uniform(0, TAU)
        at = Vector((math.cos(yaw) * math.sin(up) * 0.4, math.sin(yaw) * math.sin(up) * 0.32, 0.1 + math.cos(up) * 0.4))
        leaf(at, yaw + rng.uniform(-0.4, 0.4), 0.9 - up * 0.5, 0.15, 0.065, green, 0.7, 1.0)
    for k in range(34):
        up, yaw = math.acos(1 - 0.75 * rng.random()), rng.uniform(0, TAU)
        at = Vector((math.cos(yaw) * math.sin(up) * 0.41, math.sin(yaw) * math.sin(up) * 0.33, 0.13 + math.cos(up) * 0.41))
        for turn in (0, 2.4): leaf(at, yaw + turn, 1.25, 0.11, 0.035, tip, 0.3, 1.0)
    for k in range(6): stem([(0, 0, 0), (math.cos(k) * 0.2, math.sin(k) * 0.15, 0.25)], 0.02, "5a4630")


def tea_leaves(green, tip):
    """A handful as picked: a bud and two leaves each."""
    for k in range(16):
        yaw, out = k * 2.4, 0.055 * k ** 0.5
        at = (math.cos(yaw) * out, math.sin(yaw) * out, 0.17 - 0.03 * k ** 0.5)
        if k < 6: leaf((-math.cos(yaw) * 0.1, -math.sin(yaw) * 0.1, 0.13), yaw, 0.3, 0.2, 0.09, green, 0.5, 1.0)
        for turn, colour, long in ((0, tip, 0.17), (0.7, green, 0.23), (-0.7, green, 0.23)): leaf(at, yaw + turn, 0.55, long, 0.085, colour, 0.8, 1.0)


def caterpillar(x, y, yaw):
    """The dead grub, and the stalk that came out of its head."""
    ahead = Vector((math.cos(yaw), math.sin(yaw), 0))
    for k in range(8): ball(Vector((x, y, 0.045)) + ahead * (k - 7) * 0.032, 0.036 + 0.006 * math.sin(k * 0.45), "d9a03a")
    line = arc((x, y, 0.05), yaw, 0.07, 0.46)
    stem(line, 0.018, "5a3a22")
    for k in range(6): ball(line[-1] + Vector((0, 0, k * 0.02 - 0.05)), 0.024 - 0.002 * k, "3f2616")


def polypore(x, y, high, r):
    """A lacquered cap on its stalk, with a pale rim."""
    stem([(x + 0.05, y, 0), (x + 0.07, y, high * 0.6), (x, y, high)], 0.035, "5a1c12")
    ball((x, y, high), r, "f0c878", 0.2)
    ball((x, y, high + r * 0.05), r * 0.92, "a8281a", 0.24, rough=0.25, shine=0.9)
    ball((x, y, high + r * 0.13), r * 0.55, "d8542a", 0.22, rough=0.25, shine=0.9)


def bowl(liquid, *floating):
    """A bowl of medicine, and what floats on it."""
    ring = lambda r, z: [(math.cos(k * TAU / 32) * r, math.sin(k * TAU / 32) * r, z) for k in range(32)]
    rows = [(0.16, 0.0), (0.18, 0.05), (0.3, 0.14), (0.4, 0.28), (0.43, 0.4), (0.4, 0.4), (0.37, 0.3)]
    mesh([v for r, z in rows for v in ring(r, z)], [(i * 32 + k, i * 32 + (k + 1) % 32, (i + 1) * 32 + (k + 1) % 32, (i + 1) * 32 + k) for i in range(len(rows) - 1) for k in range(32)], "c9d6d4", rough=0.2, shine=0.8)
    mesh(ring(0.385, 0.345), [tuple(range(32))], liquid, rough=0.05, shine=1.0)
    for i, colour in enumerate(floating):
        for k in range(3): leaf((math.cos(k * 2.1 + i) * 0.17, math.sin(k * 2.1 + i) * 0.17, 0.36), k * 2 + i, 0.1, 0.15, 0.06, colour, 0.2)


def packet(powder):
    """A powder on its paper."""
    mesh([(-0.42, -0.36, 0.05), (0.42, -0.36, 0.05), (0.42, 0.36, 0.05), (-0.42, 0.36, 0.05), (0, 0, 0)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], "e6d9b4", False)
    bpy.ops.mesh.primitive_cone_add(vertices=28, radius1=0.27, radius2=0.03, depth=0.22, location=(0, 0, 0.12))
    bpy.context.object.data.materials.append(skin(powder, 0.95))
    for i in range(26): ball((math.cos(i * 2.4) * (0.16 + 0.006 * i), math.sin(i * 2.4) * (0.13 + 0.005 * i), 0.05), 0.017, powder)


def slices(colour, rind, r=0.12):
    """What was cut up and roasted, on a dish."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=36, radius=0.46, depth=0.05, location=(0, 0, 0.02))
    bpy.context.object.data.materials.append(skin("8d6a42", 0.6))
    for i in range(17):
        a, d = i * 2.4, 0.075 * i ** 0.55
        for size, tint, z in ((r, rind, 0), (r * 0.82, colour, 0.012)):
            bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=size, depth=0.03, location=(math.cos(a) * d, math.sin(a) * d, 0.24 - 0.011 * i + z), rotation=(0.35 * math.sin(a), 0.35 * math.cos(a), 0))
            bpy.context.object.data.materials.append(skin(tint, 0.8))


BREWS = {
    "m-1": lambda: bowl("7a5a9a", "4c5fd0"), "m-2": lambda: bowl("b98a2c", "f0c23a", "fbf6e2"), "m-3": lambda: bowl("a8604a", "f3b9cb"),
    "m-4": lambda: packet("b08a52"), "m-5": lambda: bowl("8a4a10"), "m-6": lambda: bowl("6a7a34", "5e9446"), "m-7": lambda: packet("6a4a7a"),
    "m-8": lambda: bowl("8a7a2a", "7f9a4a"), "m-9": lambda: bowl("7a1c10", "d8261c"), "m-10": lambda: bowl("2a5a8a", "4f9a48"),
    "m-11": lambda: bowl("a87a1a", "e9a7cf"), "m-12": lambda: bowl("1f5a3a", "f3c22b"), "m-13": lambda: packet("e8e6ee"),
    "p-附子": lambda: slices("5a3a22", "2e1c12"), "p-半夏": lambda: slices("eadfc0", "b99c68", 0.1), "p-曼陀罗花": lambda: slices("d9cda0", "8a7a5a", 0.09),
    "p-牵牛子": lambda: slices("4a3a3a", "1f1818", 0.075), "p-钩吻": lambda: slices("b08a3a", "5a4420", 0.11),
}
HERBS = {
    **{name: (lambda green, tip: lambda: tea_bush(green, tip))(green, tip) for name, green, tip in TEAS},
    **{f"t-{name}": (lambda green, tip: lambda: tea_leaves(green, tip))(green, tip) for name, green, tip in TEAS},
    **{f"c-{name}": (lambda k: lambda: bowl(k))(brew) for name, brew in zip([t[0] for t in TEAS], ("b8a04a", "9aa83e", "c4b86a", "a8743a"))},
    "雪莲": lambda: (rock((0.05, 0.12, 0.0), 0.2, "dfe8ee"), rosette(8, 0.36, 0.1, "6f9a62", 0.6, 0.6, 1.1), stem([(0, 0, 0), (0, 0, 0.3)], 0.035, "8aa86a"),
                    bloom((0, 0, 0.28), 9, 0.34, 0.2, "f7f8ea", "7a4a8a", 0.55, -0.5, 3, 1.1, 0.0), [ball((math.cos(i * 2.4) * 0.03 * i ** 0.5, math.sin(i * 2.4) * 0.03 * i ** 0.5, 0.4), 0.03, "7a3f8a") for i in range(12)]),
    "冬虫夏草": lambda: (rock((0, 0.12, -0.02), 0.2, "dfe8ee"), grass(14, 0.24, 0.026, "7a8f4a", 0.9), [caterpillar(x, y, yaw) for x, y, yaw in ((-0.2, 0.0, 0.3), (0.06, -0.1, -0.2), (0.22, 0.05, 0.5))]),
    "灵芝": lambda: (rock((0, 0.1, -0.02), 0.24), [polypore(x, y, high, r) for x, y, high, r in ((0.0, 0.0, 0.46, 0.27), (-0.27, -0.03, 0.26, 0.17), (0.26, -0.06, 0.2, 0.15))]),
    "人参": ginseng,
    "三七": lambda: ginseng("e4551f", 3, 0.32),
    "天麻": lambda: spikes(4, 0.85, "c98a4b", 0.12, 0.034, 0.45, "b5603a"),
    "黄连": lambda: (rosette(8, 0.36, 0.16, "4c8a36", 0.8, 1.1, 1.2), bush(4, 0.42, 0.1, 1, 0.05, 0.03, "4c8a36", umbel("d9d66a", 5, 0.07, 3))),
    "黄精": lambda: bush(4, 0.72, 0.42, 9, 0.24, 0.055, "5b9440", None, lift=0.5) or [ball((math.cos(a) * r, math.sin(a) * r, z), 0.024, "eef3d8", 1.5) for a in (0.2, 1.8, 3.3, 4.9) for r, z in ((0.1, 0.3), (0.17, 0.42), (0.26, 0.54))],
    "丹参": lambda: (bush(5, 0.45, 0.22, 4, 0.2, 0.12, "4b7f3c"), spikes(4, 0.82, "6a4bc4", 0.18, 0.036, 0.45)),
    "甘草": lambda: bush(6, 0.62, 0.32, 9, 0.16, 0.06, "6d9a45", lambda at, yaw: [ball(at + Vector((0, 0, k * 0.022)), 0.03 - k * 0.002, "a987d6") for k in range(8)]),
    "桔梗": lambda: bush(4, 0.66, 0.22, 6, 0.17, 0.07, "4f8646", lambda at, yaw: bloom(at, 5, 0.16, 0.12, "4c5fd0", "dfe6ff", 0.45, 0.2, middle=0.15)),
    "当归": lambda: (rosette(6, 0.36, 0.15, "427d3a", 0.7), bush(4, 0.74, 0.24, 3, 0.2, 0.1, "427d3a", umbel("f5f5ea"), "7d4a6a")),
    "川芎": lambda: (fern(7, 0.42, "56923d", 9, 0.07, 0.2), bush(4, 0.62, 0.2, 1, 0.1, 0.05, "56923d", umbel("fbf9f0", 7, 0.13))),
    "芍药": lambda: bush(5, 0.52, 0.24, 4, 0.26, 0.1, "3f7a3a", lambda at, yaw: bloom(at, 9, 0.17, 0.14, "f3b9cb", "f2c531", 0.3, 0.05, 2, 1.5, 0.24), "8a4a3a"),
    "牡丹": peony,
    "紫苏": lambda: bush(5, 0.56, 0.24, 5, 0.24, 0.17, "6a2f5e", lambda at, yaw: [ball(at + Vector((0, 0, k * 0.025)), 0.02, "b684c0") for k in range(6)], "5a2a4a"),
    "藿香": lambda: (bush(5, 0.52, 0.22, 5, 0.2, 0.14, "5e9446"), spikes(5, 0.74, "9a6cc9", 0.24, 0.04, 0.25)),
    "菊": lambda: bush(7, 0.5, 0.3, 4, 0.17, 0.09, "4d7f3c", daisy("f3c22b", 16, 0.12, "c98a12", layers=2)),
    "艾": lambda: bush(7, 0.7, 0.26, 7, 0.2, 0.075, "8ba486", lambda at, yaw: [ball(at + Vector((rng.uniform(-0.02, 0.02), 0, k * 0.02 - 0.04)), 0.016, "c9c79a") for k in range(8)], "8a9470"),
    "益母草": lambda: bush(4, 0.82, 0.16, 8, 0.19, 0.06, "4f8a45", None) or [ball((math.cos(s * TAU / 4) * 0.13 * z + math.cos(k) * 0.04, math.sin(s * TAU / 4) * 0.13 * z + math.sin(k) * 0.04, z), 0.021, "d98abf") for s in range(4) for z in (0.4, 0.52, 0.64) for k in range(6)],
    "夏枯草": lambda: (rosette(8, 0.26, 0.1, "4d8a40", 0.6), spikes(6, 0.44, "7a4fa8", 0.22, 0.055, 0.32)),
    "红花": lambda: bush(5, 0.62, 0.26, 6, 0.17, 0.07, "4f8a42", tuft("ef5a1a", 0.065, 22)),
    "车前": lambda: (rosette(8, 0.36, 0.17, "5a9a3e", 0.55, 0.9, 1.1), spikes(6, 0.52, "a3a55c", 0.14, 0.02, 0.6)),
    "麻黄": lambda: [stem(arc((rng.uniform(-0.1, 0.1), rng.uniform(-0.06, 0.06), 0), i * 2.4, 0.26 * rng.uniform(0.3, 1), 0.6 * rng.uniform(0.7, 1.1)), 0.013, "7f9a4a") for i in range(34)] and [ball((math.cos(i * 2.4) * 0.16, math.sin(i * 2.4) * 0.14, rng.uniform(0.25, 0.5)), 0.026, "d23a24") for i in range(11)],
    "附子": lambda: bush(4, 0.78, 0.2, 6, 0.2, 0.12, "3f7440", lambda at, yaw: [(ball(at + Vector((math.cos(k * 2.2) * 0.06, math.sin(k * 2.2) * 0.06, 0.04 - k * 0.05)), 0.05, "3b3fae", 1.35), leaf(at + Vector((math.cos(k * 2.2) * 0.07, math.sin(k * 2.2) * 0.07, 0.02 - k * 0.05)), k * 2.2, 0.1, 0.08, 0.07, "5a5fd0")) for k in range(5)]),
    "大黄": lambda: ([palm((math.cos(a) * 0.1, math.sin(a) * 0.1, 0.1), a, 0.4, 0.2, "4a8238", 3) for a in (0.2, 1.4, 2.7, 3.9, 5.2)], spikes(2, 0.95, "c96a5a", 0.06, 0.05, 0.45, "a34a3a")),
    "半夏": lambda: [(stem(arc((0, 0, 0), a, 0.16, 0.36), 0.01, "7c9a4a"), palm(arc((0, 0, 0), a, 0.16, 0.36)[-1], a, 0.22, 0.08, "4f9040", 3)) for a in (0.3, 1.6, 2.8, 4.1, 5.3)] and (stem([(0, 0, 0), (0, 0, 0.44)], 0.014, "8aa85a"), leaf((0, 0, 0.42), 1.2, 1.5, 0.26, 0.13, "7fae58", 1.8, 0.8, 0.9), stem([(0, 0, 0.44), (0.02, 0, 0.6), (0.08, 0, 0.72)], 0.008, "8a5a7a")),
    "曼陀罗花": lambda: bush(4, 0.5, 0.28, 4, 0.28, 0.17, "3f6f3c", lambda at, yaw: (stem([at, at + Vector((math.cos(yaw) * 0.05, math.sin(yaw) * 0.05, 0.12))], 0.026, "dfe6c4"), bloom(at + Vector((math.cos(yaw) * 0.05, math.sin(yaw) * 0.05, 0.12)), 5, 0.18, 0.16, "f7f4ff", "d8cfa0", 0.7, 0.55, shape=1.6, middle=0.12)), "5a4a5a"),
    "凤仙": lambda: bush(5, 0.52, 0.2, 7, 0.22, 0.06, "5a9a44", None, "a3604a", pairs=False) or [bloom((math.cos(i * 2.4) * 0.17, math.sin(i * 2.4) * 0.15, 0.22 + i * 0.035), 5, 0.1, 0.1, rng.choice(("e8366f", "f0608a", "d42a5a")), "fff0d0", 0.3, 0.3, middle=0.14) for i in range(10)],
    "钩吻": lambda: vine("2f6b38", 0.18, 0.085, 0.8, trumpet("f2c012", "c9820a", 0.09), 18),
    "何首乌": lambda: vine("4a8a3c", 0.2, 0.17, 0.55, lambda at, yaw: [ball(at + Vector((rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), rng.uniform(0, 0.07))), 0.015, "f6f3e4") for _ in range(9)], 18),
    "忍冬": lambda: vine("4f8c42", 0.14, 0.085, 0.9, lambda at, yaw: [leaf(at, yaw + k * 1.1, 0.8, 0.13, 0.032, "fbf6e2" if k % 2 else "f0c23a", 1.2) for k in range(6)], 20),
    "葛": lambda: vine("5a9a3e", 0.24, 0.2, 0.8, lambda at, yaw: [ball(at + Vector((0, 0, k * 0.026)), 0.03 - 0.002 * k, "9a3fa8") for k in range(7)], 15, 0.75),
    "牵牛子": lambda: vine("4e8f42", 0.18, 0.16, 0.55, trumpet("4557d8", "fdfbff", 0.13), 16),
    "五味子": lambda: vine("4a8840", 0.19, 0.12, 1.1, lambda at, yaw: [ball(at + Vector((rng.uniform(-0.02, 0.02), rng.uniform(-0.02, 0.02), -k * 0.022)), 0.025, "d11f28", shine=0.8) for k in range(8)], 16),
    "菖蒲": lambda: (grass(20, 0.8, 0.055, "4f9a48", 1.4, 0.45), stem([(0.05, -0.02, 0), (0.12, -0.05, 0.4)], 0.012, "7c9a4a"), [ball((0.12 + k * 0.006, -0.05, 0.4 + k * 0.02), 0.027, "c4b04a") for k in range(8)]),
    "泽泻": lambda: (rosette(7, 0.5, 0.18, "55a04a", 1.1, 1.0, 1.8), bush(3, 0.72, 0.16, 1, 0.02, 0.01, "55a04a", umbel("fdf7f8", 8, 0.12, 2))),
    "香蒲": cattail,
    "水萍": duckweed,
    "石斛": orchid,
    "石韦": lambda: rockfern("5f7f3f", 0.36, 0.075, True),
    "骨碎补": lambda: rockfern("5c9440", 0.5, 0.055),
    "卷柏": lambda: (rock((0, 0.05, 0.0), 0.28), [leaf((0, 0, 0.13), i * 2.4, 0.5 + 0.9 * (i % 5) / 5, 0.27, 0.085, rng.choice(("4f8a3a", "6a9a3e", "3f7434")), -1.4, 1.4, 0.6) for i in range(30)]),
    # What only dresses the ground, with a name of its own instead of a number.
    "d-grass": lambda: grass(26, 0.42, 0.03, "5f8a34", 1.1, 0.9),
    "d-tall": lambda: grass(22, 0.7, 0.028, "7a9440", 1.35, 0.8),
    "d-white": lambda: (grass(12, 0.26, 0.03, "5f8a34", 0.9), scatter("f6f4ea", "e8bc30")),
    "d-yellow": lambda: (grass(12, 0.26, 0.03, "648c36", 0.9), scatter("f0c52a", "c98a12")),
    "d-violet": lambda: (grass(12, 0.26, 0.03, "5a8636", 0.9), scatter("9a78d8", "f0dc80")),
    "d-fern": lambda: fern(8, 0.5, "4c8236"),
    "d-stone": lambda: (rock((-0.1, 0, 0), 0.17, "7d786c"), rock((0.17, -0.08, 0), 0.1, "86806f"), grass(9, 0.24, 0.03, "5f8a34", 0.9)),
    "d-reed": lambda: (grass(16, 0.95, 0.036, "789048", 1.45, 0.45), [stem(arc((0, 0, 0), a, 0.13, 1.0), 0.01, "a39a58") or ball(arc((0, 0, 0), a, 0.13, 1.0)[-1], 0.034, "c9b48a", 2.2) for a in (0.3, 2.2, 4.4)]),
    "d-lotus": lambda: ([pad(x, y, r) for x, y, r in ((0, 0, 0.2), (0.36, 0.1, 0.15), (-0.33, 0.13, 0.16), (0.12, 0.33, 0.13), (-0.12, -0.2, 0.12))], stem([(0.1, 0.05, 0), (0.1, 0.05, 0.2)], 0.012, "5a8a44"), bloom((0.1, 0.05, 0.18), 8, 0.17, 0.1, "f4b0c8", "f0c840", 0.8, 0.1, 2, middle=0.16)),
    "蛇胆": lambda: (ball((0, 0, 0.3), 0.24, "1f4a2a", 1.25, rough=0.15, shine=1.0), stem([(0, 0, 0.55), (0.04, 0, 0.68), (0.14, 0, 0.8), (0.2, 0, 0.78)], 0.05, "3a6a3a")),
}


def stage():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    try:
        p = bpy.context.preferences.addons["cycles"].preferences
        p.compute_device_type = "METAL"
        p.get_devices()
        for d in p.devices: d.use = True
        scene.cycles.device = "GPU"
    except (TypeError, KeyError): pass
    scene.cycles.samples, scene.cycles.use_denoising = 40, True
    scene.render.film_transparent, scene.view_settings.view_transform = True, "Standard"
    scene.render.resolution_x, scene.render.resolution_y = round(WIDE * SCALE), round(HIGH * SCALE)
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.type, camera.data.ortho_scale = "ORTHO", max(WIDE, HIGH)
    camera.rotation_euler = (math.pi / 2 - PITCH, 0, 0)
    up, view = Vector((0, math.sin(PITCH), math.cos(PITCH))), Vector((0, math.cos(PITCH), -math.sin(PITCH)))
    camera.location = up * (HIGH / 2 - FOOT) - view * 20
    scene.camera = camera
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle, sun.data.color = 4.6, math.radians(6), (1, 0.94, 0.82)
    sun.rotation_euler = Vector((0.6, 0.5, -1)).to_track_quat("-Z", "Y").to_euler()
    world = bpy.data.worlds.new("sky")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.85, 1.0, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.75
    return camera, sun


HERBS |= BREWS


def main():
    out, *names = sys.argv[sys.argv.index("--") + 1:]
    camera, sun = stage()
    for name in names or HERBS:
        for thing in list(bpy.data.objects): bpy.data.objects.remove(thing, do_unlink=True)
        camera, sun = stage()
        for thing in (camera, sun): bpy.context.collection.objects.link(thing)
        rng.seed(name)
        HERBS[name]()
        bpy.context.scene.render.filepath = str(Path(out).resolve() / f"{name}.png")
        bpy.ops.render.render(write_still=True)


main()
