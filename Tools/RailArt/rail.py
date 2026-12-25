"""Builds the railway of the web client: an old wooden car, a length of track, and a bay of its trestle bridge.

    Blender -b --python Tools/RailArt/rail.py -- --out DIR [--only cart,wheels,track,bridge] [--headings 0,4] [--samples 96]

One unit is one map cell, as in Tools/BoatArt/boat.py, whose tools and light this uses. The car is the same
from both ends, so its 16 pictures go half way round, from north to south; NN-front.png is white where it is
nearer than whoever stands in it. The wheels are left out of those: NN-wK.png has what is to be seen of
them alone, turned by K of 6 parts of the way from one spoke to the next. The track is seen from straight above, two cells of it, and is bent along
the line by the client. The bridge runs east and west, a bay of two cells, seen as the game sees things.
"""

import argparse
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parents[1] / "BoatArt"))
import boat
from boat import board, pole, ribbon, wood

HEADINGS = 16
SAMPLE = {"side": 1.75, "above": 3.7, "below": 1.6}      # what a picture of the car holds around the origin, in cells
BAY = 2.0
RAIL = 0.36                                              # from the middle of the track to a rail
dice = random.Random(3)
PHASES, SPOKES = 6, 8
turned = 0.0                                             # how far the wheels have rolled towards +x
WHEEL = ("tyre", "flange", "spoke", "hub")


def plain(name, colour, rough=0.5, metal=0.0, glow=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*colour, 1)
    b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value = rough, metal
    if glow:
        b.inputs["Emission Color"].default_value, b.inputs["Emission Strength"].default_value = (*colour, 1), glow
    return m


def timbers():
    along, across, up = (3.2, 34, 34), (34, 3.2, 34), (34, 34, 3.0)
    return dict(
        plank=wood("plank", (0.085, 0.045, 0.022), (0.27, 0.155, 0.078), along),
        frame=wood("frame", (0.045, 0.024, 0.013), (0.16, 0.09, 0.047), along),
        cross=wood("cross", (0.05, 0.028, 0.015), (0.18, 0.105, 0.057), across),
        post=wood("post", (0.06, 0.034, 0.018), (0.21, 0.12, 0.064), up),
        floor=wood("floor", (0.12, 0.078, 0.045), (0.33, 0.23, 0.14), across, 0.75),
        red=wood("red", (0.13, 0.016, 0.010), (0.30, 0.050, 0.028), along, 0.45),
        iron=plain("iron", (0.055, 0.05, 0.047), 0.42, 0.7),
        brass=plain("brass", (0.42, 0.27, 0.09), 0.35, 0.8),
        paper=plain("paper", (1.0, 0.42, 0.13), 0.8, 0, 0.75))


def hoop(name, rings, material):
    """Rings joined to one another, the last to the first, and nothing across."""
    n, k = len(rings), len(rings[0])
    faces = [(i * k + j, i * k + (j + 1) % k, (i + 1) % n * k + (j + 1) % k, (i + 1) % n * k + j) for i in range(n) for j in range(k)]
    return boat.mesh(name, [p for r in rings for p in r], faces, material)


def wheel(x, y, m):
    r, z = 0.25, 0.31
    ring = lambda radius, dy: [Vector((x + radius * math.cos(k * math.tau / 28), y + dy, z + radius * math.sin(k * math.tau / 28))) for k in range(28)]
    out = 1 if y > 0 else -1
    hoop("tyre", [ring(r, -0.03), ring(r, 0.03), ring(r - 0.045, 0.03), ring(r - 0.045, -0.03)], m["iron"])
    hoop("flange", [ring(r + 0.03, -0.045 * out), ring(r + 0.03, -0.03 * out), ring(r - 0.045, -0.03 * out), ring(r - 0.045, -0.045 * out)], m["iron"])
    for k in range(SPOKES):
        a = k * math.tau / SPOKES - turned
        pole("spoke", [(x, y, z), (x + (r - 0.03) * math.cos(a), y, z + (r - 0.03) * math.sin(a))], 0.021, m["floor"], 6)
    pole("hub", [(x, y - 0.05, z), (x, y + 0.07 * out, z)], 0.05, m["brass"], 12)


def cart(m):
    long, wide = 1.24, 0.50                              # half of the body
    for x in (-0.74, 0.74):
        pole("axle", [(x, -0.46, 0.31), (x, 0.46, 0.31)], 0.03, m["iron"], 10)
        for y in (-RAIL, RAIL):
            wheel(x, y, m)
    for y in (-0.24, 0.24):
        board("sill", (0, y, 0.46), (long * 2 + 0.18, 0.09, 0.11), m["frame"])
    for x in (-1.12, -0.74, 0, 0.74, 1.12):
        board("bearer", (x, 0, 0.52), (0.09, wide * 2, 0.07), m["cross"])
    x = -long
    while x < long - 0.02:
        w = min(dice.uniform(0.12, 0.18), long - x)
        board("floor", (x + w / 2, 0, 0.575), (w - 0.012, wide * 2, 0.04), m["floor"])
        x += w
    # Low sides of planks between posts, a red rail on top; higher at the ends, and curved.
    for y in (-wide, wide):
        for k in range(3):
            board("side", (0, y, 0.66 + k * 0.105), (long * 2, 0.035, 0.098), m["plank"])
        for x in (-long, -long / 3, long / 3, long):
            board("stud", (x, y * 1.05, 0.75), (0.07, 0.05, 0.42), m["frame"])
            for z in (0.64, 0.86):
                pole("rivet", [(x, y * 1.05, z), (x, y * 1.05 + math.copysign(0.035, y), z)], 0.014, m["brass"], 8)
        rail = [(x, y, 0.97 + 0.13 * abs(x / long) ** 5) for x in [long * (i / 14 - 1) for i in range(29)]]
        ring = [[Vector((px, py + dy, pz + dz)) for dy, dz in ((-.045, -.025), (.045, -.025), (.045, .03), (-.045, .03))] for px, py, pz in rail]
        ribbon("rail", ring, m["red"])
    for sign in (-1, 1):
        x = sign * long
        for k in range(4):
            board("end", (x, 0, 0.66 + k * 0.105), (0.035, wide * 2, 0.098), m["cross"])
        board("endrail", (x, 0, 1.10), (0.08, wide * 2 + 0.10, 0.055), m["red"])
        for y in (-0.30, 0.30):
            board("endstud", (x + sign * 0.03, y, 0.84), (0.04, 0.06, 0.44), m["frame"])
        pole("buffer", [(x, 0, 0.47), (x + sign * 0.20, 0, 0.47)], 0.04, m["iron"], 12)
        # A bench, and a lamp of paper on a bent post at one corner of each end.
        board("bench", (x - sign * 0.20, 0, 0.79), (0.24, wide * 1.8, 0.04), m["plank"])
        for y in (-0.36, 0.36):
            board("leg", (x - sign * 0.20, y, 0.68), (0.18, 0.05, 0.18), m["cross"])
        y = sign * (wide - 0.03)
        hang = Vector((x + sign * 0.10, y, 1.62))
        pole("lamp post", [(x - sign * 0.03, y, 0.6), (x - sign * 0.03, y, 1.55), (x, y, 1.74), hang + Vector((0, 0, 0.14))], [0.035, 0.03, 0.024, 0.018], m["post"], 10)
        lamp = [(0.03, 0.10), (0.075, 0.07), (0.10, 0.0), (0.10, -0.07), (0.075, -0.13), (0.03, -0.155)]
        ribbon("lamp", [[hang + Vector((r * math.cos(k * math.tau / 16), r * math.sin(k * math.tau / 16), z)) for k in range(16)] for r, z in lamp], m["paper"], True)
        for z in (0.11, -0.165):
            pole("cap", [hang + Vector((0, 0, z - 0.012)), hang + Vector((0, 0, z + 0.012))], 0.05, m["frame"], 12)
        pole("tassel", [hang + Vector((0, 0, -0.17)), hang + Vector((0, 0, -0.27))], [0.014, 0.022], m["red"], 8)


def rails(m, x0, x1, z):
    for y in (-RAIL, RAIL):
        board("foot", ((x0 + x1) / 2, y, z + 0.012), (x1 - x0, 0.095, 0.024), m["iron"])
        board("head", ((x0 + x1) / 2, y, z + 0.055), (x1 - x0, 0.05, 0.07), m["steel"])


def track(m):
    """Sleepers and rails; the bed is the client's, since it has to melt into any ground."""
    m["steel"] = plain("steel", (0.30, 0.27, 0.25), 0.34, 0.8)
    for k in range(-1, 5):
        x = (k + 0.5) * BAY / 4
        turn, w, l = [(0.02, .20, 1.24), (-0.03, .18, 1.32), (0.012, .21, 1.20), (-0.01, .19, 1.28)][k % 4]
        board("sleeper", (x, [0.02, -0.03, 0.0, 0.025][k % 4], 0.03), (w, l, 0.10), m["cross"], turn)
        for y in (-RAIL, RAIL):
            for d in (-0.065, 0.065):
                pole("spike", [(x, y + d, 0.08), (x, y + d, 0.105)], 0.018, m["iron"], 8)
    rails(m, -1, BAY + 1, 0.08)


def bridge(m):
    m["steel"] = plain("steel", (0.30, 0.27, 0.25), 0.34, 0.8)
    top = 0.0
    for k in range(-8, 24):                              # the deck, plank by plank
        w = BAY / 8
        board("deck", ((k + 0.5) * w, [0.02, -0.03, 0.01, -0.01, 0.03, 0, -0.02, 0.015][k % 8], top - 0.03), (w - 0.022, 1.95, 0.06), m["floor"])
    rails(m, -2, BAY + 2, top)
    for y in (-0.86, 0.86):
        board("girder", (BAY / 2, y, top - 0.17), (BAY * 3, 0.13, 0.24), m["frame"])
        for x in (-1, 1, 3):                             # the railing
            board("baluster", (x, y * 1.08, top + 0.20), (0.075, 0.075, 0.52), m["post"])
        for z, t in ((0.44, 0.06), (0.22, 0.04)):
            board("handrail", (BAY / 2, y * 1.08, top + z), (BAY * 3, 0.06, t), m["red" if z > 0.3 else "plank"])
    for x in (-1, 1, 3):                                 # a bent of the trestle to each bay
        board("cap", (x, 0, top - 0.36), (0.17, 2.1, 0.16), m["cross"])
        for y, out in ((-0.80, -0.22), (0, 0), (0.80, 0.22)):
            pole("leg", [(x, y, top - 0.4), (x, y + out, top - 2.6)], 0.085, m["post"], 12)
        for a, b in ((-1, 1), (1, -1)):
            pole("brace", [(x + 0.08, a * 0.80, top - 0.5), (x + 0.08, b * 0.96, top - 1.7)], 0.04, m["post"], 8)
    for x in (-1, 1, 3):                                 # and braces between them, on the near side
        pole("tie", [(x - 2, -0.90, top - 0.35), (x, -0.99, top - 1.5)], 0.04, m["post"], 8)
        pole("tie", [(x, -0.90, top - 0.35), (x - 2, -0.99, top - 1.5)], 0.04, m["post"], 8)


def fresh(make, samples, side, above, below):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    boat.ROOT = bpy.data.objects.new("root", None)
    bpy.context.collection.objects.link(boat.ROOT)
    make(timbers())
    boat.SIDE, boat.ABOVE, boat.BELOW = side, above, below
    boat.stage(samples)


def whole():
    """Shows what is under the ground too: the bridge has none."""
    for m in bpy.data.materials:
        for node in m.node_tree.nodes if m.node_tree else ():
            if node.label == "cut":
                node.inputs[1].default_value = -100
            if node.type == "MAP_RANGE":
                node.inputs["To Min"].default_value = 1


def facing(n):
    boat.ROOT.rotation_euler.z = math.pi / 2 - n * math.pi / HEADINGS


def shoot(path, samples, only=None):
    scene = bpy.context.scene
    bpy.context.view_layer.material_override = only
    scene.cycles.samples, scene.cycles.use_denoising = samples, only is None
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def main():
    global turned
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--only", default="cart,wheels,track,bridge")
    parser.add_argument("--headings", default="")
    parser.add_argument("--samples", type=int, default=96)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    headings = [int(n) for n in args.headings.split(",")] if args.headings else range(HEADINGS)
    if "cart" in args.only:
        fresh(cart, args.samples, *SAMPLE.values())
        nearer = boat.flag()
        for o in bpy.data.objects:
            o.hide_render = o.name.startswith(WHEEL)
        for n in headings:
            facing(n)
            shoot(out / f"{n:02}.png", args.samples)
            shoot(out / f"{n:02}-front.png", 24, nearer)
    if "wheels" in args.only:
        for k in range(PHASES):
            turned = k * math.tau / SPOKES / PHASES
            dice.seed(3)
            fresh(cart, args.samples, *SAMPLE.values())
            for o in bpy.data.objects:                   # the body still hides them and shades them
                o.is_holdout = o.type == "MESH" and not o.name.startswith(WHEEL)
            for n in headings:
                facing(n)
                shoot(out / f"{n:02}-w{k}.png", args.samples // 2)
    if "track" in args.only:
        fresh(track, args.samples, BAY / 2, 1, 1)
        whole()
        scene = bpy.context.scene
        scene.render.resolution_x, scene.render.resolution_y = int(BAY * boat.PIXELS), int(BAY * boat.PIXELS)
        scene.camera.rotation_euler, scene.camera.location = (0, 0, 0), (BAY / 2, 0, 60)
        shoot(out / "track.png", args.samples)
    if "bridge" in args.only:
        fresh(bridge, args.samples, BAY / 2, 2.0, 4.0)
        whole()
        bpy.context.scene.camera.location.x = BAY / 2
        shoot(out / "bridge.png", args.samples)


main()
