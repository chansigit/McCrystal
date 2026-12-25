"""Grows and renders the trees that replace the classic ones in the web client.

    Blender -b --python Tools/TreeArt/grow.py -- --out DIR [--only maple] [--seeds 1,2,3] [--samples 96]

Branches come from space colonization (Runions et al. 2007): points are scattered through the
crown, and the tree keeps growing towards those that are nearest until it has used them up.
Leaves are real geometry. One unit is one map cell, 48 pixels wide and 32 high, so the camera
looks down at asin(32/48). Every tree gives two images at three times the game's size, both with the
foot of the trunk at the same place: NAME-SEED.png and NAME-SEED-shadow.png.
"""

import argparse
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np

PIXELS = 144  # a cell across: three to one of the game's, as a Retina screen shows up to 2.6 of them
PITCH = math.asin(32 / 48)
SUN = (0.42, 0.20)               # how far a shadow falls right and away, per unit of height

# height and spread in cells; `lobes` clumps of foliage; `low` is where the crown starts. Leaves grow
# one by one, or `sprig` of them fanned out from a point; `slim` is their width against the maple's.
# `apart` keeps the clumps from each other, and `loose` is how far leaves stray from their twigs: low
# and high make one ragged crown of them, the other way round they are separate balls.
SPECIES = {
    "maple": dict(height=10.2, spread=4.5, low=0.29, lobes=27, lobe=1.2, trunk=0.25, leaf=0.135,
                  leaves=90000, top=0.75, colours=[(0.165, 0.265, 0.018), (0.33, 0.41, 0.028), (0.065, 0.150, 0.014)],
                  bark=(0.158, 0.106, 0.050)),
    # Classic strips from 1360: a weeping tree, grey-green, its narrow leaves hanging in curtains.
    "ash": dict(height=6.6, spread=3.2, low=0.30, lobes=36, lobe=0.62, trunk=0.13, leaf=0.215, slim=0.30, shape="dome",
                apart=0.48, loose=0.12, droop=2.6, weep=1.1, leaves=38000, top=0.8, bark=(0.175, 0.140, 0.095),
                colours=[(0.190, 0.360, 0.040), (0.480, 0.700, 0.130), (0.050, 0.120, 0.014)]),
    # From 1368: an umbrella of small dark leaves over bare limbs.
    "elm": dict(height=6.5, spread=3.3, low=0.43, lobes=48, lobe=0.62, trunk=0.14, leaf=0.095, shape="umbrella",
                apart=0.42, loose=0.17, leaves=80000, top=1.0, bark=(0.120, 0.082, 0.048),
                colours=[(0.075, 0.250, 0.022), (0.230, 0.520, 0.050), (0.016, 0.075, 0.007)]),
    # From 1386: a cone of big yellow-green stars.
    "gum": dict(height=9.8, spread=3.7, low=0.22, lobes=46, lobe=0.74, trunk=0.18, leaf=0.235, sprig=5, slim=0.46, shape="cone",
                apart=0.53, loose=0.18, leaves=42000, top=0.3, bark=(0.130, 0.100, 0.065),
                colours=[(0.170, 0.345, 0.008), (0.620, 0.720, 0.018), (0.034, 0.105, 0.004)]),
    # From 1395: a young tree on a thin stem.
    "sapling": dict(height=4.7, spread=1.75, low=0.38, lobes=15, lobe=0.48, trunk=0.055, leaf=0.135, sprig=6, slim=0.50,
                    apart=0.52, loose=0.13, leaves=9000, top=0.8, bark=(0.135, 0.095, 0.050),
                    colours=[(0.070, 0.400, 0.014), (0.240, 0.800, 0.040), (0.012, 0.110, 0.004)]),
    # From 1401: a tall dense dome of fine whorls, every one pale at the tips.
    "chestnut": dict(height=10.7, spread=4.2, low=0.22, lobes=60, lobe=0.90, trunk=0.23, leaf=0.150, sprig=11, slim=0.27, shape="dome",
                     apart=0.46, loose=0.20, leaves=170000, top=0.85, bark=(0.150, 0.115, 0.065), tips=0.55,
                     colours=[(0.150, 0.330, 0.035), (0.560, 0.760, 0.200), (0.030, 0.090, 0.006)]),
    # From 1412: far wider than high, with its great limbs in sight and its leaves in flat layers.
    "oak": dict(height=9.4, spread=6.5, low=0.27, lobes=120, lobe=0.88, trunk=0.36, leaf=0.130, sprig=3, slim=0.80, shape="umbrella",
                apart=0.47, loose=0.2, flat=0.6, leaves=170000, top=0.85, bark=(0.235, 0.165, 0.092),
                colours=[(0.095, 0.270, 0.060), (0.250, 0.520, 0.150), (0.022, 0.085, 0.020)]),
}


def varied(rng, spec):
    """One tree of a kind: taller or broader, leaning, heavier on one side, thinner or fuller."""
    tall = rng.uniform(-1, 1)
    spec = dict(spec)
    spec["height"] *= 1 + 0.14 * tall
    spec["spread"] *= 1 - 0.16 * tall + rng.uniform(-0.05, 0.05)
    spec["low"] = min(0.6, spec["low"] * rng.uniform(0.8, 1.3))
    full = rng.uniform(0.80, 1.12)
    spec["lobes"], spec["leaves"] = round(spec["lobes"] * full), round(spec["leaves"] * full)
    spec["aside"] = rng.normal(0, 0.14, 2) * spec["spread"]
    # Greener or yellower, darker or paler.
    shift = np.array([1 + rng.uniform(-0.20, 0.28), 1.0, 1 + rng.uniform(-0.2, 0.3)]) * rng.uniform(0.86, 1.14)
    spec["colours"] = [tuple(np.array(c) * shift) for c in spec["colours"]]
    return spec


def crown(rng, spec):
    """Clump centres and radii: an egg-shaped crown made of overlapping bunches."""
    height, low = spec["height"], spec["low"]
    centres, radii = [], []
    tries = 0
    while len(centres) < spec["lobes"] and tries < 4000:
        tries += 1
        t = rng.random()                                   # 0 at the crown's foot, 1 at the top
        shape = {"cone": (1 - t) ** 0.8 * 0.96 + 0.07, "dome": math.sqrt(max(0, 1 - t ** 2.6)) * (0.80 + 0.20 * min(1, t * 4)),
                 "umbrella": 0.50 + 0.50 * math.sin(math.pi * min(1, 0.12 + t * 0.78))}.get(spec.get("shape"))
        reach = spec["spread"] * (shape or (math.sin(math.pi * min(1, 0.18 + t * 0.82)) ** 0.7) * (1 - t * (1 - spec["top"]) * 0.9))
        angle, r = rng.uniform(0, 2 * math.pi), reach * math.sqrt(rng.uniform(0.15, 1)) - spec["lobe"] * 0.55
        size = spec["lobe"] * rng.uniform(0.7, 1.15) * (1 - 0.3 * t)
        z = height * (low + (0.93 - low) * t)
        c = np.array([math.cos(angle) * max(0, r), math.sin(angle) * max(0, r), z])
        c[:2] += spec.get("aside", np.zeros(2)) * t
        if any(np.linalg.norm((c - o) * (1, 1, 1.15)) < spec.get("apart", 0.62) * (size + s) for o, s in zip(centres, radii)):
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
        points.append(c + d * (r * rng.random(n) ** (1 / 2.4))[:, None] * (1, 1, spec.get("flat", 0.8)))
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
    return np.maximum(radius, 0.007), children


def waves(rng, turns, climbs, count):
    """Smooth noise around and along a trunk that meets itself behind: a sum of random waves, about -1 to 1."""
    parts = [(rng.integers(-turns, turns + 1), rng.uniform(-climbs, climbs), rng.uniform(0, 2 * math.pi)) for _ in range(count)]
    return lambda a, z: sum(np.cos(m * a + f * z + p) for m, f, p in parts) / math.sqrt(count)


def trunk(rng, spec, nodes, parents, radius, material):
    """The bole as geometry of its own: furrowed bark, roots running into the ground, moss. Returns how
    high up the wood it goes, and where the roots reach the ground."""
    heir = {}
    for i in range(1, len(nodes)):
        if parents[i] not in heir or radius[i] > radius[heir[parents[i]]]:
            heir[parents[i]] = i
    chain = [0]
    while chain[-1] in heir and nodes[heir[chain[-1]]][2] < spec["height"] * 0.5:
        step = nodes[heir[chain[-1]]] - nodes[chain[-1]]
        if step[2] < 0.6 * np.linalg.norm(step) or radius[heir[chain[-1]]] < spec["trunk"] * 0.45:
            break
        chain.append(heir[chain[-1]])
    rings, around = 420, 360
    heights = nodes[chain][:, 2]
    # Closer together near the ground, where the roots bend.
    z = heights[-1] * np.linspace(0, 1, rings) ** 1.5
    kernel = np.ones(31) / 31
    smooth = lambda v: np.convolve(np.pad(v, 15, "edge"), kernel, "valid")
    middle = np.stack([smooth(np.interp(z, heights, nodes[chain][:, k])) for k in (0, 1)], 1)
    girth = smooth(np.interp(z, heights, radius[chain]))
    a = np.linspace(0, 2 * math.pi, around, endpoint=False)
    A, Z = np.meshgrid(a, z)
    R = np.repeat(girth[:, None], around, 1) * (1 + 0.05 * waves(rng, 3, 1.5, 6)(A, Z))
    # Roots: ridges that leave the bole at some height and run out along the ground.
    count = rng.integers(6, 9)
    at = np.arange(count) * 2 * math.pi / count + rng.normal(0, 0.22, count)
    for angle in at:
        long, wide = rng.uniform(0.7, 1.7) * spec["trunk"], rng.uniform(0.16, 0.27)
        off = (A - angle - 0.25 * waves(rng, 0, 3, 3)(A, Z) * np.exp(-Z / 0.4) + math.pi) % (2 * math.pi) - math.pi
        R += long * np.exp(-(off / wide) ** 2) * (0.72 * np.exp(-Z / 0.10) + 0.28 * np.exp(-Z / 0.42))
    R += spec["trunk"] * 0.22 * np.exp(-Z / 0.30)
    # Bark: long plates between furrows that wander, split and join, crossed by short cracks.
    furrow = np.abs(np.sin(8 * A + 1.5 * waves(rng, 4, 4.5, 10)(A, Z)))
    fine = np.abs(np.sin(19 * A + 2.0 * waves(rng, 7, 11, 12)(A, Z)))
    cross = np.clip(waves(rng, 14, 34, 24)(A, Z) - 0.55, 0, 1)
    plate = np.clip(furrow ** 0.55 * 0.72 + fine ** 0.6 * 0.28 - cross * 0.6 + 0.10 * waves(rng, 60, 60, 30)(A, Z), 0, 1)
    R += (plate - 0.75) * 0.17 * np.repeat(girth[:, None], around, 1)
    verts = np.stack([middle[:, :1] + R * np.cos(A), middle[:, 1:] + R * np.sin(A), Z], 2).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(rings - 1), np.arange(around), indexing="ij")
    k = (j + 1) % around
    faces = np.stack([i * around + j, i * around + k, (i + 1) * around + k, (i + 1) * around + j], 2).reshape(-1)
    grain = 1 + 0.30 * waves(rng, 50, 45, 30)(A, Z)
    dark, pale = np.array(spec["bark"]) * 0.20, np.array(spec["bark"]) * 2.3
    colour = dark + (pale - dark) * (np.clip((plate - 0.30) / 0.65, 0, 1) ** 1.4 * np.clip(grain, 0.5, 1.5))[..., None]
    moss = np.clip(0.9 * waves(rng, 3, 5, 8)(A, Z) + 1.3 * np.exp(-Z / 0.5) - 0.55 - 0.7 * np.cos(A - 0.4), 0, 1) * np.exp(-Z / 1.1)
    colour = colour * (1 - 0.75 * moss[..., None]) + np.array((0.085, 0.125, 0.018)) * (0.35 + 0.75 * plate[..., None]) * 0.75 * moss[..., None]
    colour *= (0.62 + 0.38 * np.clip(Z / 0.10, 0, 1))[..., None]        # earth on the lowest inch
    surface("trunk", verts, faces, 4, np.c_[colour.reshape(-1, 3), np.ones(len(verts))], material, True)
    foot = np.c_[middle[0, 0] + R[0] * np.cos(a), middle[0, 1] + R[0] * np.sin(a)]
    return set(chain), foot


def surface(name, verts, faces, corners, colour, material, smooth=False):
    """A mesh of polygons with the same number of corners, coloured by its vertices."""
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(verts))
    mesh.vertices.foreach_set("co", verts.ravel())
    mesh.loops.add(len(faces))
    mesh.loops.foreach_set("vertex_index", faces.astype(np.int32))
    mesh.polygons.add(len(faces) // corners)
    mesh.polygons.foreach_set("loop_start", np.arange(len(faces) // corners) * corners)
    mesh.update(calc_edges=True)
    if smooth:
        mesh.polygons.foreach_set("use_smooth", np.ones(len(faces) // corners, bool))
    mesh.color_attributes.new("tint", "FLOAT_COLOR", "POINT").data.foreach_set("color", colour.ravel())
    mesh.materials.append(material)
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(thing)
    return thing


def grass(rng, foot, material):
    """Tufts between the roots, so the trunk stands in the ground and not on it."""
    n = 420
    at = foot[rng.integers(0, len(foot), n)]
    centre = foot.mean(0)
    # In bunches, and a little outside the wood.
    bunch = at[rng.integers(0, 26, n)]
    at = centre + (bunch - centre) * rng.uniform(0.98, 1.16, n)[:, None] + rng.normal(0, 0.035, (n, 2))
    angle, tall = rng.uniform(0, 2 * math.pi, n), rng.uniform(0.07, 0.19, n)
    lean = np.c_[np.cos(angle), np.sin(angle)] * (tall * rng.uniform(0.2, 0.8, n))[:, None]
    side = np.c_[-np.sin(angle), np.cos(angle)] * 0.011
    flat = lambda xy, z: np.c_[xy, z]
    verts = np.stack([flat(at - side, np.zeros(n)), flat(at + side, np.zeros(n)), flat(at + lean * 0.4 + side * 0.7, tall * 0.6),
                      flat(at + lean, tall), flat(at + lean * 0.4 - side * 0.7, tall * 0.6)], 1).reshape(-1, 3)
    faces = (np.arange(n)[:, None] * 5 + np.arange(5)).reshape(-1)
    colour = np.array((0.105, 0.150, 0.016)) * rng.uniform(0.6, 1.5, n)[:, None]
    return surface("grass", verts, faces, 5, np.repeat(np.c_[colour, np.ones(n)], 5, 0), material)


def wood(nodes, parents, radius, bole, material):
    curve = bpy.data.curves.new("wood", "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = "3D", 1.0, 3
    heir = {}
    for i in range(1, len(nodes)):
        p = parents[i]
        if p not in heir or radius[i] > radius[heir[p]]:
            heir[p] = i
    radius = radius.copy()
    radius[list(bole)] *= 0.86                     # inside the trunk, which has its own surface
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
    twigs = nodes[(radius < max(0.022, radius.min() * 1.7)) & (nodes[:, 2] > spec["height"] * spec["low"] * 0.7)]
    n = spec["leaves"]
    sprig = spec.get("sprig", 1)
    n -= n % sprig
    fan = lambda a: np.repeat(a, sprig, 0)                            # one of something for each leaf of a sprig
    at = fan(twigs[rng.integers(0, len(twigs), n // sprig)] + rng.normal(0, spec.get("loose", 0.13), (n // sprig, 3)))
    if "weep" in spec:                                                # strings of leaves under the outer twigs
        far = np.linalg.norm(at[:, :2], axis=1) / spec["spread"]
        at[:, 2] = np.maximum(at[:, 2] - spec["weep"] * rng.random(n) ** 1.3 * np.clip(far * 1.5, 0.15, 1), 0.25)
        # Leaves of one string hang under each other.
        at[:, :2] = np.round(at[:, :2] / 0.16) * 0.16 + rng.normal(0, 0.028, (n, 2))
    # Which clump each belongs to, for the way it faces and for its shade.
    nearest = np.argmin(np.stack([np.linalg.norm(at - c, axis=1) / r for c, r in zip(centres, radii)]), axis=0)
    out = at - centres[nearest]
    depth = np.linalg.norm(out, axis=1) / radii[nearest]
    out /= np.linalg.norm(out, axis=1)[:, None] + 1e-9
    normal = out * 0.75 + (0, 0, 0.75) + fan(rng.normal(0, 0.42, (n // sprig, 3)))
    normal /= np.linalg.norm(normal, axis=1)[:, None]
    along = np.cross(normal, fan(rng.normal(size=(n // sprig, 3))))
    if sprig > 1:
        along /= np.linalg.norm(along, axis=1)[:, None]
        turn = (np.tile(np.arange(sprig), n // sprig) * 2 * math.pi / sprig + rng.normal(0, 0.22, n))[:, None]
        along = along * np.cos(turn) + np.cross(normal, along) * np.sin(turn) + normal * rng.uniform(0.1, 0.6, n)[:, None]
    along += (0, 0, -spec.get("droop", 0.35))                                            # tips hang
    along -= normal * (along * normal).sum(1)[:, None]
    along /= np.linalg.norm(along, axis=1)[:, None]
    side = np.cross(normal, along)
    if sprig > 1:
        normal = np.cross(along, side)
    side = side * spec.get("slim", 1)
    size = spec["leaf"] * rng.uniform(0.65, 1.25, n)[:, None]
    # A pointed leaf folded along its rib: stem, two shoulders a side, tip.
    shape = [(0, 0, 0), (0.35, 0.36, 0.10), (0.68, 0.27, 0.07), (1, 0, -0.10), (0.68, -0.27, 0.07), (0.35, -0.36, 0.10)]
    verts = np.stack([at + (along * a + side * b + normal * c) * size for a, b, c in shape], 1).reshape(-1, 3)
    base = np.arange(n)[:, None] * 6
    faces = np.concatenate([base + (0, 1, 2, 3), base + (0, 3, 4, 5)], 1).reshape(-1)
    main, light, dark = (np.array(c) for c in spec["colours"])
    mix = np.clip(rng.normal(0.22, 0.28, n) + 0.25 * (depth - 0.7) + rng.normal(0, 0.13, len(centres))[nearest], 0, 1)[:, None]
    colour = np.where(mix > 0.5, main + (light - main) * (mix * 2 - 1), dark + (main - dark) * mix * 2)
    colour = colour * rng.uniform(0.8, 1.2, n)[:, None]
    corners = np.repeat(np.c_[colour, np.ones(n)], 6, 0)
    if "tips" in spec:                                                # paler towards the point
        reach = np.tile([a for a, _, _ in shape], n)[:, None]
        corners[:, :3] += (np.repeat(light * 0.9 * (0.6 + mix), 6, 0) - corners[:, :3]) * reach ** 2 * spec["tips"]
    return surface("leaves", verts, faces, 4, corners, material)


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
    ramp.color_ramp.elements[0].color = (*(c * 0.25 for c in spec["bark"]), 1)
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

    bole = bpy.data.materials.new("bole")
    bole.use_nodes = True
    t = bole.node_tree
    tint = t.nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "tint"
    t.links.new(tint.outputs[0], t.nodes["Principled BSDF"].inputs["Base Color"])
    t.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.92
    return leaf, bark, bole


def stage(spec, samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == "METAL"
    scene.cycles.device = "GPU"
    # Denoising takes the edges off the leaves; enough samples do without it.
    scene.cycles.samples, scene.cycles.use_denoising = samples, False
    scene.cycles.filter_width = 1.1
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


def build(name, seed, out, samples, draft=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module="cycles")
    rng = np.random.default_rng(seed)
    spec = varied(np.random.default_rng(seed + 300), SPECIES[name])
    centres, radii = crown(rng, spec)
    nodes, parents = colonize(rng, spec, centres, radii)
    radius, children = thickness(spec, nodes, parents)
    leaf, bark, bole = materials(spec)
    inside, foot = trunk(np.random.default_rng(seed + 100), spec, nodes, parents, radius, bole)
    grass(np.random.default_rng(seed + 200), foot, leaf)
    wood(nodes, parents, radius, inside, bark)
    leaves(rng, spec, nodes, radius, centres, radii, leaf)
    place = stage(spec, samples)
    scene = bpy.context.scene
    scene.render.filepath = str(out / f"{name}-{seed}.png")
    if draft:
        scene.render.resolution_percentage, scene.cycles.samples, scene.cycles.use_denoising = 50, 24, True
    bpy.ops.render.render(write_still=True)
    if draft:
        return place

    bpy.ops.mesh.primitive_plane_add(size=80)
    bpy.context.object.is_shadow_catcher = True
    for thing in scene.objects:
        if thing != bpy.context.object:
            thing.visible_camera = False
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0  # the sun's shadow alone
    scene.render.filepath = str(out / f"{name}-{seed}-shadow.png")
    scene.cycles.samples, scene.cycles.use_denoising = max(16, samples // 3), True
    bpy.ops.render.render(write_still=True)
    print("TREE", name, seed, "lobes", len(centres), "nodes", len(nodes), json.dumps(place))
    return place


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--only")
    parser.add_argument("--seeds", default="1,2,3")
    parser.add_argument("--samples", type=int, default=160)
    parser.add_argument("--draft", action="store_true", help="half the size, a few samples, no shadow")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    places = {}
    for name in args.only.split(",") if args.only else SPECIES:
        for seed in map(int, args.seeds.split(",")):
            places[f"{name}-{seed}"] = build(name, seed, out, args.samples, args.draft)
    known = json.loads((out / "trees.json").read_text()) if (out / "trees.json").exists() else {}
    (out / "trees.json").write_text(json.dumps(known | places, indent=1))


main()
