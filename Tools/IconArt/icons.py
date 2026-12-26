"""Draws the pictures of our own items as they lie in the bag: herbs, teas, medicines, spices, wood, roasts and tools.

    Blender -b -P Tools/IconArt/icons.py -- OUT [name ...]
    python3 Tools/IconArt/pack.py OUT Client.Web/wwwroot/icons

The plants are those of Tools/HerbArt/herbs.py; whatever is drawn, the camera is set to fill the picture with it.
"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "HerbArt"))
import herbs as h  # noqa: E402

TAU, rng, SIZE, PITCH = math.tau, h.rng, 288, math.radians(36)
mats, boulder = {}, h.rock


def pebble(at, r, colour="77736a"):
    """In a picture this small a rock would be all there is to see; its top stays where it was."""
    boulder((at[0], at[1], at[2] + 0.28 * r), r * 0.55, colour)


h.rock = pebble


def mat(colour, rough=0.5, coat=0.0, metal=0.0, vary=0.12, grain=6, stretch=None, dark=None):
    """A colour with a little life in it; dark is what it goes to in the spots, stretch draws them out along an axis."""
    key = (colour, rough, coat, metal, vary, grain, stretch, dark)
    if key not in mats:
        m = bpy.data.materials.new(colour)
        m.use_nodes = True
        n, l = m.node_tree.nodes, m.node_tree.links
        b, noise, ramp, at, scale = n["Principled BSDF"], n.new("ShaderNodeTexNoise"), n.new("ShaderNodeValToRGB"), n.new("ShaderNodeTexCoord"), n.new("ShaderNodeMapping")
        c = [(int(colour[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)]
        low = [(int(dark[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)] if dark else [v * (1 - vary * 2) for v in c]
        scale.inputs["Scale"].default_value = stretch or (1, 1, 1)
        noise.inputs["Scale"].default_value = grain
        noise.inputs["Detail"].default_value = 4
        l.new(at.outputs["Object"], scale.inputs["Vector"])
        l.new(scale.outputs["Vector"], noise.inputs["Vector"])
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.36, 0.62
        ramp.color_ramp.elements[0].color = (*low, 1)
        ramp.color_ramp.elements[1].color = (*[min(1, v * (1 + vary)) for v in c], 1)
        l.new(noise.outputs["Fac"], ramp.inputs[0])
        l.new(ramp.outputs[0], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value, b.inputs["Metallic"].default_value = rough, coat, metal
        mats[key] = m
    return mats[key]


def dress(thing, m, smooth=True):
    thing.data.materials.clear()
    thing.data.materials.append(m)
    if smooth and hasattr(thing.data, "polygons"):
        for f in thing.data.polygons: f.use_smooth = True
    return thing


def solid(verts, faces, m, smooth=True):
    data = bpy.data.meshes.new("m")
    data.from_pydata([tuple(v) for v in verts], [], faces)
    thing = bpy.data.objects.new("m", data)
    bpy.context.collection.objects.link(thing)
    return dress(thing, m, smooth)


def lathe(rows, m, at=(0, 0, 0), sides=64, folds=0.0, count=9):
    """What a potter's wheel makes of a profile; folds crumple it like cloth."""
    at = Vector(at)
    ring = lambda r, z, i: [at + Vector((math.cos(k * TAU / sides), math.sin(k * TAU / sides), 0)) * r * (1 + folds * math.sin(k * TAU / sides * count + i * 0.35)) + Vector((0, 0, z)) for k in range(sides)]  # noqa: E731
    verts = [v for i, (r, z) in enumerate(rows) for v in ring(r, z, i)]
    return solid(verts, [(i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k) for i in range(len(rows) - 1) for k in range(sides)], m)


def disc(r, z, m, at=(0, 0)):
    return solid([(at[0] + math.cos(k * TAU / 48) * r, at[1] + math.sin(k * TAU / 48) * r, z) for k in range(48)], [tuple(range(48))], m)


def orb(at, r, m, scale=(1, 1, 1), turn=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=18, radius=r, location=at, rotation=turn)
    bpy.context.object.scale = scale
    return dress(bpy.context.object, m)


def rod(points, r, m, ends=None):
    """A round bar along points; r is one width, or one for each point."""
    curve = bpy.data.curves.new("rod", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution, curve.use_fill_caps, curve.resolution_u = "3D", 1, 5, True, 10
    line = curve.splines.new("BEZIER")
    line.bezier_points.add(len(points) - 1)
    for i, p in enumerate(points):
        b = line.bezier_points[i]
        b.co, b.handle_left_type, b.handle_right_type, b.radius = p, "AUTO", "AUTO", r[i] if isinstance(r, (list, tuple)) else r
    thing = bpy.data.objects.new("rod", curve)
    bpy.context.collection.objects.link(thing)
    curve.materials.append(m)
    return thing


def flesh(blobs, m):
    """Balls that flow into one body: x, y, z, r."""
    data = bpy.data.metaballs.new("flesh")
    data.resolution = data.render_resolution = 0.025
    data.threshold = 0.25
    thing = bpy.data.objects.new("flesh", data)
    bpy.context.collection.objects.link(thing)
    for x, y, z, r in blobs:
        e = data.elements.new()
        e.co, e.radius = (x, y, z), r * 1.45
    data.materials.append(m)
    return thing


# Things to eat, burn and work with.
WOOD = ("8a5a30", 0.7, 0.0, 0.0, 0.2, 5, (1, 1, 8))


def bone(a, b, r=0.05):
    ivory = mat("f0e2c0", 0.45, 0.2)
    rod([a, b], r, ivory)
    d = (Vector(b) - Vector(a)).normalized()
    side = d.cross(Vector((0, 1, 0.3))).normalized()
    for s in (-1, 1): orb(Vector(b) + side * r * 0.75 * s + d * r * 0.3, r * 1.15, ivory)


def chicken():
    skin = mat("d8791c", 0.32, 0.7, vary=0.25, grain=4, dark="7a2c08")
    rod([(-0.72, 0.05, -0.3), (0.74, 0.05, 0.86)], 0.032, mat(*WOOD))
    flesh([(-0.06, 0, 0.24, 0.3), (0.1, 0, 0.34, 0.31), (0.24, 0, 0.45, 0.25), (-0.2, -0.05, 0.14, 0.2), (0.12, -0.27, 0.42, 0.13), (0.0, -0.32, 0.32, 0.1),
           (-0.2, -0.24, 0.2, 0.19), (-0.3, -0.3, 0.06, 0.12), (-0.3, 0.12, 0.2, 0.17), (-0.42, 0.12, 0.08, 0.1)], skin)
    bone((-0.32, -0.32, 0.04), (-0.44, -0.4, -0.13), 0.036)
    bone((-0.45, 0.1, 0.06), (-0.6, 0.08, -0.05), 0.034)


def haunch():
    flesh([(0.12, 0, 0.3, 0.33), (0.28, 0, 0.4, 0.28), (-0.06, 0, 0.18, 0.25), (-0.2, 0, 0.07, 0.17)], mat("a8501c", 0.34, 0.65, vary=0.22, grain=4, dark="4a1806"))
    char = mat("2e1006", 0.6)
    for k in range(4):
        x = -0.02 + k * 0.13
        rod([(x - 0.1, -0.24, 0.40 + k * 0.045), (x, -0.335, 0.29 + k * 0.065), (x + 0.09, -0.31, 0.15 + k * 0.08)], 0.013, char)
    bone((-0.22, 0, 0.05), (-0.52, 0, -0.18), 0.058)


def steak():
    """A thick raw cut, its rim of fat, and the bone in the middle."""
    def slab(r, z0, z1, m, dx=0.0):
        edge = [(1 + 0.13 * math.cos(2 * a + 0.6) + 0.07 * math.cos(3 * a)) * r for a in (k * TAU / 72 for k in range(72))]
        ring = lambda z, s: [(math.cos(k * TAU / 72) * e * s + dx, math.sin(k * TAU / 72) * e * 0.8 * s, z) for k, e in enumerate(edge)]  # noqa: E731
        rows = [ring(z0, 0.94), ring(z0 + 0.03, 1), ring(z1 - 0.03, 1), ring(z1, 0.95)]
        return solid([v for r_ in rows for v in r_], [(i * 72 + k, i * 72 + (k + 1) % 72, (i + 1) * 72 + (k + 1) % 72, (i + 1) * 72 + k) for i in range(3) for k in range(72)] + [tuple(range(216, 288))], m)
    slab(0.5, 0, 0.17, mat("f3e6dc", 0.35, 0.5, vary=0.06))
    slab(0.468, 0.02, 0.215, mat("c22630", 0.25, 0.8, vary=0.2, grain=7, dark="e88f86", stretch=(1, 4, 1)))
    orb((0.12, 0.05, 0.215), 0.1, mat("f6eedd", 0.4, 0.3), (1, 0.85, 0.3))
    orb((0.12, 0.05, 0.235), 0.05, mat("a8483c", 0.4, 0.3), (1, 0.85, 0.3))
    for a in (0.7, 2.4, 3.9): h.leaf((math.cos(a) * 0.05 + 0.4, math.sin(a) * 0.05 - 0.32, 0.03), a, 0.5, 0.22, 0.09, "4f9a48", 0.7)


def ribs():
    skin = mat("c4651a", 0.3, 0.8, vary=0.25, grain=5, dark="5e1e06")
    flesh([(x * 0.135 - 0.4, -0.02 * math.cos(x), z, r) for x in range(7) for z, r in ((0.1, 0.15), (0.24, 0.16), (0.36, 0.13))], skin)
    for k in range(5): bone((k * 0.185 - 0.37, 0, 0.36), (k * 0.2 - 0.4, 0.03, 0.72 - abs(k - 2) * 0.025), 0.034)
    for k in range(4): rod([(k * 0.2 - 0.36, -0.15, 0.42), (k * 0.2 - 0.3, -0.19, 0.25), (k * 0.2 - 0.33, -0.15, 0.06)], 0.012, mat("3a1206", 0.6))


def logs(bark, heart, fruit=False):
    """Three split logs lying aslant, tied with a rope."""
    skin, wood, ring = mat(bark, 0.85, vary=0.3, grain=7, stretch=(3, 3, 0.7)), mat(heart, 0.6, vary=0.08), mat(bark, 0.8, vary=0.05)
    along = Vector((0.86, 0.5, 0)).normalized()
    across, half = Vector((-along.y, along.x, 0)), 0.62
    turn = (-along).to_track_quat("Z", "Y").to_euler()
    for side, z, r in ((-0.21, 0.2, 0.2), (0.21, 0.2, 0.2), (0.0, 0.54, 0.2)):
        c = across * side + Vector((0, 0, z))
        bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=r, depth=half * 2, location=c, rotation=turn)
        dress(bpy.context.object, skin)
        for k, (size, m) in enumerate(((0.88, wood), (0.62, ring), (0.55, wood), (0.32, ring), (0.25, wood))):
            bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=r * size, depth=0.01, location=c - along * (half + 0.003 + k * 0.004), rotation=turn)
            dress(bpy.context.object, m, False)
    for s in (-0.03, 0.05, 0.13):
        loop = [across * (math.cos(a) * (0.47 - 0.12 * max(0, math.sin(a)))) + Vector((0, 0, 0.36 + 0.41 * math.sin(a))) + along * s for a in (k * TAU / 12 for k in range(13))]
        rod(loop, 0.03, mat("d8b878", 0.9, vary=0.2, grain=30))
    if fruit:
        for x, y, r in ((0.42, -0.36, 0.19), (0.12, -0.5, 0.15)):
            orb((x, y, r * 0.9), r, mat("c8201a", 0.2, 0.9, vary=0.1, grain=3), (1, 1, 0.92))
            rod([(x, y, r * 1.7), (x + 0.02, y, r * 2.3)], 0.014, mat("5a3a1c"))
            h.leaf((x, y, r * 1.8), 0.4, 0.5, 0.2, 0.1, "5a9a3a", 0.7)


def sack(cloth, heap, grains):
    linen = mat(cloth, 0.85, vary=0.1, grain=12)
    lathe([(0.0, 0.0), (0.32, 0.0), (0.43, 0.08), (0.46, 0.22), (0.42, 0.38), (0.35, 0.47)], linen, folds=0.025)
    lathe([(0.35, 0.47), (0.42, 0.53), (0.45, 0.6), (0.41, 0.6), (0.35, 0.53)], linen, folds=0.06, count=11)
    lathe([(0.365, 0.44), (0.385, 0.465), (0.365, 0.49)], mat("e0b04a", 0.4, 0.4), folds=0.02)
    top = lambda x, y: 0.55 + 0.2 * (1 - (x * x + y * y) / 0.15)  # noqa: E731
    lathe([(0.39, 0.55)] + [(r, 0.55 + 0.2 * (1 - r * r / 0.15)) for r in (0.32, 0.24, 0.16, 0.08, 0.001)], mat(heap, 0.8, vary=0.25, grain=22))
    dots = [(math.cos(i * 2.4) * 0.36 * (i / 90) ** 0.5, math.sin(i * 2.4) * 0.36 * (i / 90) ** 0.5) for i in range(90)]
    if grains == "chili":
        for i in range(13):
            x, y = dots[i * 5 + 3]
            a, z = i * 2.1, top(x, y) + 0.04
            d = Vector((math.cos(a), math.sin(a), 0.1))
            p = Vector((x, y, z)) * 1.0
            rod([p - d * 0.17, p + Vector((0, 0, 0.03)), p + d * 0.15 + Vector((0, 0, -0.01))], [0.045, 0.05, 0.008], mat("d81f14", 0.18, 1.0, vary=0.1))
            rod([p - d * 0.17, p - d * 0.24 + Vector((0, 0, 0.04))], [0.03, 0.011], mat("5a9a34"))
    elif grains == "leaf":
        for i in range(34):
            x, y = dots[i * 2]
            h.leaf((x * 0.8, y * 0.8, top(x * 0.8, y * 0.8) - 0.02), i * 2.4, 0.75, 0.24, 0.14, ("4fa84a", "6cc05a", "3f9048")[i % 3], 0.9)
    elif grains == "thread":
        for i in range(80):
            x, y = dots[i]
            a, z = i * 1.7, top(x, y)
            rod([(x, y, z), (x + math.cos(a) * 0.07, y + math.sin(a) * 0.07, z + 0.07), (x + math.cos(a) * 0.16, y + math.sin(a) * 0.16, z + 0.05)], [0.007, 0.01, 0.014], mat(("d8300c", "f0641a", "b81c08")[i % 3], 0.5))
    else:
        long = grains == "seed"
        for i, (x, y) in enumerate(dots):
            tint = mat(heap if i % 3 else {"salt": "ffffff", "seed": "8a6a34", "dot": "4a2016", "musk": "1f1410"}[grains], 0.25 if grains == "salt" else 0.6, 0.4)
            if grains == "salt":
                bpy.ops.mesh.primitive_cube_add(size=rng.uniform(0.045, 0.085), location=(x, y, top(x, y)), rotation=(i, i * 2, i * 3))
                dress(bpy.context.object, tint, False)
            else: orb((x, y, top(x, y)), 0.032 if long else 0.036, tint, (2.3, 0.75, 0.75) if long else (1, 1, 1), (0, 0.3, i * 1.9))


def reishi():
    """灵芝粉 keeps a cap of what it was ground from."""
    sack("a02a30", "8a4a34", "dot")
    lacquer = mat("b02c18", 0.18, 1.0, vary=0.2, grain=3, dark="6a120a")
    rod([(0.34, -0.42, 0.0), (0.36, -0.42, 0.14), (0.3, -0.42, 0.26)], 0.04, mat("5a1c12", 0.3, 0.8))
    orb((0.28, -0.42, 0.27), 0.23, mat("f2cf86", 0.4), (1, 0.8, 0.2))
    orb((0.28, -0.42, 0.285), 0.21, lacquer, (1, 0.8, 0.25))


def tool(rake):
    iron, wood = mat("9aa0aa", 0.3, 0.2, 0.85, vary=0.2, grain=9), mat("8a5428", 0.55, 0.2, vary=0.25, grain=6, stretch=(1, 1, 0.3))
    at = lambda x, z: (x, 0, z)  # noqa: E731
    rod([at(-0.62, -0.62), at(0.0, 0.0), at(0.34, 0.34)], 0.052, wood)
    rod([at(0.24, 0.24), at(0.42, 0.42)], 0.075, iron)
    for t in (-0.42, -0.34): rod([at(t - 0.02, t - 0.02), at(t + 0.02, t + 0.02)], 0.062, mat("b8893a", 0.5))
    if rake:
        rod([at(0.05, 0.73), at(0.4, 0.4), at(0.75, 0.05)], 0.06, iron)
        for k in range(5):
            x, z = 0.07 + k * 0.165, 0.71 - k * 0.165
            rod([(x, 0, z), (x - 0.02, -0.12, z - 0.03), (x - 0.2, -0.2, z - 0.21), (x - 0.26, -0.18, z - 0.27)], [0.042, 0.04, 0.026, 0.006], iron)
    else:
        for bend in ([at(0.4, 0.4), at(0.55, 0.72), at(0.3, 0.92), at(0.04, 0.78), at(0.03, 0.6)], [at(0.4, 0.4), at(0.74, 0.55), at(0.92, 0.3), at(0.78, 0.04), at(0.6, 0.03)],
                     [at(0.4, 0.4), (0.62, -0.1, 0.64), (0.68, -0.35, 0.56), (0.55, -0.45, 0.4), (0.44, -0.4, 0.34)]):
            rod(bend, [0.06, 0.055, 0.048, 0.035, 0.004], iron)


# Medicines and teas.
def vessel(glaze, band, liquid, r=1.0):
    clay = mat(glaze, 0.12, 1.0, vary=0.04, grain=3)
    lathe([(0.0, 0.02), (0.17, 0.0), (0.19, 0.06), (0.32, 0.15), (0.42, 0.3), (0.46, 0.45), (0.45, 0.465), (0.43, 0.45), (0.4, 0.34)], clay)
    if band:
        blue = mat(band, 0.12, 1.0, vary=0.1)
        lathe([(0.446, 0.37), (0.4655, 0.44)], blue)
        lathe([(0.3, 0.128), (0.336, 0.162)], blue)
        for k in range(12):
            a = k * TAU / 12
            orb((math.cos(a) * 0.408, math.sin(a) * 0.408, 0.272), 0.042, blue, (0.35, 1, 1), (0, 0.5, a))
    disc(0.42, 0.4, mat(liquid, 0.04, 1.0, vary=0.12, grain=2))


def by(x, y, z, *flowers):
    """Puts what a drawing makes at a place, by moving all that it adds."""
    for draw in flowers:
        before = set(bpy.data.objects)
        draw()
        for thing in set(bpy.data.objects) - before: thing.location += Vector((x, y, z))


def soup(liquid, band, *garnish):
    vessel("f4f3ec", band, liquid)
    by(0.33, -0.44, 0.06, *garnish)


def jar(powder, band, *garnish):
    """A small jar with its stopper, and a heap of the powder on paper before it."""
    clay, blue = mat("f4f3ec", 0.12, 1.0, vary=0.04), mat(band, 0.12, 1.0, vary=0.1)
    x = (-0.18, 0.2, 0)
    lathe([(0.0, 0.0), (0.2, 0.0), (0.29, 0.1), (0.31, 0.3), (0.27, 0.46), (0.15, 0.58), (0.13, 0.66), (0.17, 0.7)], clay, x)
    lathe([(0.3, 0.13), (0.319, 0.3), (0.292, 0.41)], blue, x)
    rod([(x[0], x[1], 0.66), (x[0], x[1], 0.78)], [0.12, 0.13], mat("c02a28", 0.8, vary=0.15, grain=8))
    solid([(-0.5, -0.6, 0.06), (0.36, -0.68, 0.06), (0.5, 0.02, 0.05), (-0.36, 0.06, 0.05), (0.0, -0.28, 0.0)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], mat("eadcb4", 0.8), False)
    lathe([(0.34, 0.02), (0.24, 0.12), (0.12, 0.23), (0.001, 0.27)], mat(powder, 0.95, vary=0.15, grain=20), (0.02, -0.3, 0), folds=0.04)
    by(0.42, -0.42, 0.1, *garnish)


def head(petals, long, wide, colour, heart, layers=1, lift=0.55, droop=0.6, shape=1.3, middle=0.25):
    return lambda: (h.bloom((0, 0, 0.05), petals, long, wide, colour, heart, lift, droop, layers, shape, middle),
                    [h.leaf((0, 0, 0.0), a, 0.05, long * 1.25, long * 0.5, "4c8a3c", 0.4) for a in (0.7, 2.6, 5.4)])


def sprig(green, tip, k=1.0):
    """A bud and two leaves, as tea is picked."""
    def draw():
        rod([(-0.18 * k, 0, -0.22 * k), (-0.05 * k, 0, 0), (0, 0, 0.12 * k)], 0.017 * k, mat("8ab04a"))
        for yaw, long, z in ((0.25, 0.46, -0.02), (2.7, 0.42, 0.03)): h.leaf((-0.04 * k, 0, z * k), yaw, 0.75, long * k, 0.2 * k, green, 0.9, 1.0, 0.3)
        for turn in (1.2, 1.9): h.leaf((0, 0, 0.1 * k), turn, 1.35, 0.32 * k, 0.085 * k, tip, 0.25, 0.9, 0.5)
    return draw


def picked(green, tip):
    for i in range(12): h.leaf((math.cos(i * 2.4) * 0.1, math.sin(i * 2.4) * 0.08, -0.12), i * 2.4, 0.25, 0.5, 0.2, green, 0.7, 1.0, 0.3)
    for x, y, z, k in ((-0.24, 0.12, 0.12, 1.0), (0.24, 0.1, 0.12, 1.0), (0.0, -0.12, 0.2, 1.3)): by(x, y, z, sprig(green, tip, k))


def tea(glaze, liquid, green, tip):
    """A cup on its saucer, with a shoot of the tea beside it."""
    clay = mat(glaze, 0.1, 1.0, vary=0.08, grain=3)
    lathe([(0.0, 0.0), (0.3, 0.0), (0.58, 0.07), (0.6, 0.09), (0.57, 0.1), (0.3, 0.04), (0.0, 0.04)], clay)
    lathe([(0.15, 0.04), (0.17, 0.09), (0.31, 0.17), (0.39, 0.33), (0.41, 0.5), (0.395, 0.51), (0.38, 0.49), (0.35, 0.4)], clay)
    lathe([(0.408, 0.485), (0.402, 0.518), (0.385, 0.5)], mat("e2bc5e", 0.25, 0.6, 0.6))
    disc(0.375, 0.45, mat(liquid, 0.03, 1.0, vary=0.08, grain=2))
    for x, y, a in ((-0.12, 0.05, 0.9), (-0.06, 0.1, 2.6), (0.13, -0.08, 0.2)): h.leaf((x, y, 0.46), a, 0.08, 0.17, 0.07, green, 0.15)
    by(0.4, -0.42, 0.12, sprig(green, tip, 0.85))


def dish(colour, rind, r):
    """What was cut and treated, on a lacquered dish."""
    lathe([(0.0, 0.0), (0.4, 0.0), (0.56, 0.08), (0.58, 0.1), (0.55, 0.11), (0.38, 0.05), (0.0, 0.05)], mat("8a1f18", 0.15, 1.0, vary=0.1))
    lathe([(0.575, 0.09), (0.58, 0.105), (0.56, 0.112)], mat("e2bc5e", 0.25, 0.6, 0.6))
    outer, inner = mat(rind, 0.7, vary=0.2, grain=10), mat(colour, 0.65, 0.15, vary=0.12, grain=12)
    for i in range(24):
        a, d = i * 2.4, 0.082 * i ** 0.5
        tilt = (0.3 * math.sin(a) + rng.uniform(-0.2, 0.2), -0.3 * math.cos(a) + rng.uniform(-0.2, 0.2), 0)
        for size, m, z, deep in ((r, outer, 0, 0.04), (r * 0.86, inner, 0.006, 0.042)):
            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=size, depth=deep, location=(math.cos(a) * d, math.sin(a) * d, 0.3 - 0.0085 * i + z), rotation=tilt)
            bpy.context.object.scale.x = 1.15
            dress(bpy.context.object, m, False)


def root():
    """A ginseng root with its arms and legs."""
    skin = mat("e2bd78", 0.6, 0.1, vary=0.15, grain=9, dark="a87838")
    flesh([(0, 0, 0.0, 0.11), (0.03, 0, -0.09, 0.1), (0.0, 0, 0.09, 0.075)], skin)
    for line in ([(0.03, 0, -0.12), (0.12, -0.05, -0.22), (0.2, -0.08, -0.24)], [(0, 0, -0.12), (-0.08, -0.06, -0.24), (-0.17, -0.1, -0.24)], [(0.05, 0, 0.0), (0.17, -0.02, 0.0), (0.24, -0.04, -0.07)], [(-0.05, 0, 0.0), (-0.16, -0.02, 0.03), (-0.22, -0.03, -0.03)]):
        rod(line, [0.055, 0.03, 0.008], skin)
    rod([(0, 0, 0.12), (0.01, 0, 0.24)], 0.02, mat("8a9a4a"))
    h.berries("d8261c", 9, 0.035, 0.07)(Vector((0.01, 0, 0.23)), 0)


def rhizome():
    skin = mat("c89a2c", 0.7, vary=0.3, grain=10, dark="7a5a1c")
    for y, z in ((-0.04, 0.0), (0.08, 0.07)):
        rod([(-0.22, y, z), (-0.05, y, z + 0.05), (0.18, y - 0.04, z + 0.02)], [0.05, 0.065, 0.045], skin)
        for k in range(4): orb((-0.16 + k * 0.1, y - 0.03, z + 0.05), 0.045, skin)
    orb((0.19, -0.05, 0.02), 0.04, mat("f2c42a", 0.6), (0.4, 1, 1))


def twigs():
    for i in range(9):
        a = -0.5 + i * 0.13
        rod([(-0.1, 0, -0.1), (-0.1 + math.sin(a) * 0.35, -0.02 * i, -0.1 + math.cos(a) * 0.4)], 0.014, mat("86a84a"))
    for k in range(5): orb((-0.1 + 0.07 * k, -0.17, -0.02 + 0.05 * (k % 2)), 0.042, mat("d8301c", 0.2, 0.9))


def honeysuckle():
    for k in range(9): h.leaf((0, 0, 0), k * 0.72, 0.95 - 0.3 * (k % 2), 0.3, 0.075, "fffaf0" if k % 2 else "f4c22c", 1.3)
    for a in (0.4, 2.7, 5.2): h.leaf((0, 0, -0.02), a, 0.0, 0.3, 0.14, "4c8a3c", 0.4)


def spike(colour, green):
    def draw():
        for a in (0.3, 2.8, 5.0): h.leaf((0, 0, -0.05), a, 0.3, 0.32, 0.19, green, 0.7)
        for k in range(22): h.ball((math.cos(k * 2.4) * 0.05 * (1 - k / 30), math.sin(k * 2.4) * 0.05 * (1 - k / 30), k * 0.017), 0.034 - 0.0007 * k, colour)
    return draw


ICONS = {
    "chicken": chicken, "meat": haunch, "white-deer-raw": steak, "white-deer": ribs,
    "hardwood": lambda: logs("5e3322", "b8764a"), "fruitwood": lambda: logs("8a4a2c", "eab27a", True), "hook": lambda: tool(False), "rake": lambda: tool(True),
    # Common spices are in linen, the rare ones in silk.
    "salt": lambda: sack("b8996a", "e8e8ee", "salt"), "chili": lambda: sack("b8996a", "a01c10", "chili"), "mint": lambda: sack("b8996a", "3a8440", "leaf"), "pepper": lambda: sack("b8996a", "8a3a24", "dot"),
    "cumin": lambda: sack("a02a30", "b08a48", "seed"), "saffron": lambda: sack("a02a30", "c83c10", "thread"), "lingzhi": reishi, "musk": lambda: sack("4a2f6a", "3e2a22", "musk"),
    "m-1": lambda: soup("8a6a9a", "3f55c0", head(5, 0.27, 0.21, "5a6ae0", "e8ecff", middle=0.14)),
    "m-2": lambda: soup("d0a038", "2f7a4a", honeysuckle),
    "m-3": lambda: soup("b8705a", "b03a5a", head(9, 0.27, 0.2, "f6a9c4", "f2c531", 3, 0.45, 0.0, 1.5, 0.16)),
    "m-4": lambda: jar("c09a5c", "8a5a2c", head(9, 0.17, 0.12, "fdfcf4", "d8c048", 2)),
    "m-5": lambda: soup("9a5414", "a87a1c", rhizome), "m-6": lambda: soup("8a9444", "6a4aa8", spike("a274d4", "5e9a46")),
    "m-7": lambda: jar("7a568c", "3a48b0", head(6, 0.25, 0.26, "4a5ce4", "fdfbff", 1, 0.7, 0.6, 1.7, 0.2)),
    "m-8": lambda: soup("a08a34", "5a7a2a", twigs), "m-9": lambda: soup("9a2c14", "b02a20", root), "m-10": lambda: soup("5a3a5a", "2f6a9a", spike("5a48cc", "4a8a4c")),
    "m-11": lambda: soup("c8942c", "a03a80", head(6, 0.28, 0.14, "eea6d4", "8c2d6d", 1, 0.45, 0.3, 1.0, 0.24)),
    "m-12": lambda: soup("3a7a44", "2a7a5a", head(18, 0.24, 0.075, "f8c828", "c98a12", 3, 0.4, 0.3, 1.2, 0.2)),
    "m-13": lambda: jar("f2f0f6", "5a4a7a", head(5, 0.29, 0.27, "fbf8ff", "d8cfa0", 1, 0.7, 0.6, 1.7, 0.16)),
    "p-附子": lambda: dish("7a4e30", "2e1c12", 0.13), "p-半夏": lambda: dish("f2e8cc", "c4a468", 0.115), "p-曼陀罗花": lambda: dish("ece0b0", "8f9a5a", 0.12),
    "p-牵牛子": lambda: dish("5e4c4c", "1f1818", 0.09), "p-钩吻": lambda: dish("d0a448", "5a4420", 0.125),
    **{f"t-{name}": (lambda green, tip: lambda: picked(green, tip))(green, tip) for name, green, tip in h.TEAS},
    **{f"c-{name}": (lambda *k: lambda: tea(*k))(glaze, liquid, green, tip) for (name, green, tip), glaze, liquid in
       zip(h.TEAS, ("a8c8b0", "f4f2ea", "7fb4c4", "2a1c18"), ("d8b43c", "a8bc3a", "e0cc62", "c8742c"))},
}
ICONS |= {name: draw for name, draw in h.HERBS.items() if name not in ICONS and name[1:2] != "-" and name not in dict((t[0], 1) for t in h.TEAS)}


def fit(camera):
    """Turns the picture to all there is, and no more."""
    bpy.context.view_layer.update()
    graph, back = bpy.context.evaluated_depsgraph_get(), camera.rotation_euler.to_matrix().transposed()
    seen = []
    for thing in bpy.context.scene.objects:
        if thing.type not in ("MESH", "CURVE", "META"): continue
        alive = thing.evaluated_get(graph)
        shape = alive.to_mesh()
        if shape: seen += [back @ (alive.matrix_world @ v.co) for v in shape.vertices]
        alive.to_mesh_clear()
    low, high = [min(v[i] for v in seen) for i in (0, 1)], [max(v[i] for v in seen) for i in (0, 1)]
    camera.data.ortho_scale = max(high[0] - low[0], high[1] - low[1]) * 1.07
    camera.location = camera.rotation_euler.to_matrix() @ Vector(((low[0] + high[0]) / 2, (low[1] + high[1]) / 2, max(v.z for v in seen) + 5))


def main():
    out, *names = sys.argv[sys.argv.index("--") + 1:]
    for name in names or ICONS:
        for thing in list(bpy.data.objects): bpy.data.objects.remove(thing, do_unlink=True)
        camera, sun = h.stage()
        scene = bpy.context.scene
        for thing in (camera, sun): bpy.context.collection.objects.link(thing)
        scene.render.resolution_x = scene.render.resolution_y = SIZE
        camera.rotation_euler = (math.pi / 2 - PITCH, 0, 0)
        sun.data.energy, sun.data.angle = 3.6, math.radians(14)
        rim = bpy.data.objects.new("rim", bpy.data.lights.new("rim", "SUN"))
        rim.data.energy, rim.data.color, rim.rotation_euler = 2.6, (0.75, 0.88, 1), Vector((-0.7, -0.75, -0.55)).to_track_quat("-Z", "Y").to_euler()
        bpy.context.collection.objects.link(rim)
        rng.seed(name)
        ICONS[name]()
        fit(camera)
        scene.render.filepath = str(Path(out).resolve() / f"{name}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__": main()
