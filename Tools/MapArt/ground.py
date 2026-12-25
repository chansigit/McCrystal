#!/usr/bin/env python3
"""Keeps the changes to the ground of a map apart from the map, which is not ours to give away.

    python3 Tools/MapArt/ground.py make ORIGINAL/2.map Packs/mir-176/Maps/2.map Packs/mir-176/MapArt/2.ground
    python3 Tools/MapArt/ground.py lay Packs/mir-176/Maps/2.map Packs/mir-176/MapArt/2.ground

install.sh lays it after the import; to lay it again changes nothing.
"""
import struct
import sys
import zlib

HEAD, CELL = 52, 12


def make(original, changed, out):
    a, b = open(original, "rb").read(), open(changed, "rb").read()
    assert len(a) == len(b) and a[:HEAD] == b[:HEAD]
    found = [(at, b[at:at + 2]) for at in range(HEAD, len(a), CELL) if a[at:at + CELL] != b[at:at + CELL]]
    assert all(a[at + 2:at + CELL] == b[at + 2:at + CELL] for at, _ in found), "more than the ground is changed"
    open(out, "wb").write(zlib.compress(struct.pack("<I", len(a)) + b"".join(struct.pack("<I", at) + v for at, v in found), 9))
    print(len(found), "cells")


def lay(path, patch):
    data, changes = bytearray(open(path, "rb").read()), zlib.decompress(open(patch, "rb").read())
    if struct.unpack_from("<I", changes)[0] != len(data):
        sys.exit(f"{path} is not the map that {patch} was made for")
    before = bytes(data)
    for i in range(4, len(changes), 6):
        at = struct.unpack_from("<I", changes, i)[0]
        data[at:at + 2] = changes[i + 4:i + 6]
    if data != before:
        open(path, "wb").write(data)


{"make": make, "lay": lay}[sys.argv[1]](*sys.argv[2:])
