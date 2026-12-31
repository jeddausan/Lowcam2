"""Environment props. Origin on the floor, front towards -Z. Collision boxes live in packages/shared/src/world/props.ts."""
import math
import random

from lib import Mesh, check, export, lod, reset

DEFS, LODS = {}, {}


def prop(f):
    DEFS[f.__name__] = f
    return f


def slats(m, w, h, d, mat, n=5):
    for s in (-1, 1):
        for i in range(n):
            y = (i + 0.5) * h / n
            m.box((0, y, s * (d / 2 - 0.012)), (w - 0.02, h / n - 0.014, 0.024), mat).box((s * (w / 2 - 0.012), y, 0), (0.024, h / n - 0.014, d - 0.05), mat)


def crate_of(m, s, tint, frame):
    slats(m, s, s, s, f"wood:{tint}")
    m.box((0, s - 0.02, 0), (s - 0.02, 0.03, s - 0.02), f"wood:{tint}").box((0, 0.02, 0), (s - 0.02, 0.03, s - 0.02), f"wood:{tint}")
    t = 0.09 * min(1, s)
    for x in (-1, 1):
        for z in (-1, 1):
            m.box((x * (s / 2 - t / 2 + 0.008), s / 2, z * (s / 2 - t / 2 + 0.008)), (t, s, t), frame)
            m.box((0, s / 2 + x * (s / 2 - t / 2), z * (s / 2 - 0.004)), (s, t, 0.03), frame).box((z * (s / 2 - 0.004), s / 2 + x * (s / 2 - t / 2), 0), (0.03, t, s), frame)
    for z in (-1, 1):
        m.box((0, s / 2, z * (s / 2 - 0.002)), (s * 1.2, t * 0.9, 0.022), frame, r=(0, 0, 45))


@prop
def crate(m): crate_of(m, 1.18, "d8c4a4", "wood:a98f6c")
@prop
def crate_small(m): crate_of(m, 0.69, "a9b08a", "wood:7f8767")


@prop
def pallet(m):
    for i in range(6): m.box((0, 0.148, -0.42 + i * 0.168), (1.2, 0.022, 0.11), "planks:e0d0b0")
    for x in (-0.54, 0, 0.54):
        m.box((x, 0.011, 0), (0.1, 0.022, 1), "planks:c8b89a")
        for z in (-0.44, 0, 0.44): m.box((x, 0.08, z), (0.1, 0.116, 0.1), "wood:c0aa88")


@prop
def boxes(m):
    for x, y, z, w, h, d, r in ((-0.27, 0.25, 0.05, 0.52, 0.5, 0.6, 4), (0.3, 0.2, -0.02, 0.48, 0.4, 0.55, -7), (-0.2, 0.68, 0.03, 0.46, 0.36, 0.5, 14), (0.28, 0.56, 0.02, 0.4, 0.32, 0.42, -3), (0.0, 0.95, 0.02, 0.36, 0.2, 0.4, 25)):
        m.box((x, y, z), (w, h, d), "cardboard:ffffff", r=(0, r, 0))


@prop
def barrel(m):
    c = "rust:9fb0b8"
    m.cyl((0, 0.01, 0), (0, 0.9, 0), 0.285, c, n=14).cyl((0, 0.9, 0), (0, 0.92, 0), 0.265, "metal:59646a", n=14)
    for y in (0.02, 0.31, 0.6, 0.89): m.cyl((0, y - 0.014, 0), (0, y + 0.014, 0), 0.3, c, n=14)
    m.cyl((0.14, 0.915, 0.05), (0.14, 0.94, 0.05), 0.035, "metal:33383a", n=8)


@prop
def container(m):
    L, H, W, c = 6.06, 2.59, 2.44, "corrugated:8fa7b0"
    m.box((0, H / 2, 0), (L - 0.12, H - 0.16, W - 0.1), c)
    f = "metal:5a6d74"
    for x in (-1, 1):
        for z in (-1, 1): m.box((x * (L / 2 - 0.07), H / 2, z * (W / 2 - 0.07)), (0.15, H, 0.15), f)
    for y in (0.08, H - 0.07):
        for z in (-1, 1): m.box((0, y, z * (W / 2 - 0.05)), (L - 0.2, 0.15, 0.1), f)
        for x in (-1, 1): m.box((x * (L / 2 - 0.05), y, 0), (0.1, 0.15, W - 0.2), f)
    for z in (-0.75, -0.35, 0.35, 0.75): m.cyl((L / 2 - 0.02, 0.15, z), (L / 2 - 0.02, H - 0.15, z), 0.022, "metal:9aa0a2", n=6)
    m.box((L / 2 - 0.045, H / 2, 0), (0.03, H - 0.3, 0.03), "metal:2c3033")


def wheel(m, x, z, r, w):
    m.cyl((x - w / 2, r, z), (x + w / 2, r, z), r, "rubber:ffffff", n=14)
    s = 1 if x > 0 else -1
    m.cyl((x + s * w / 2, r, z), (x + s * (w / 2 + 0.012), r, z), r * 0.56, "metal:7f8486", n=10).cyl((x + s * w / 2, r, z), (x + s * (w / 2 + 0.05), r, z), r * 0.2, "metal:4c5052", n=8)


@prop
def truck(m):
    c, k = "metal:5f6a52", "metal:2a2d2c"
    m.box((0, 0.66, 0.1), (0.9, 0.2, 7), k)
    m.profile([(-3.88, 0.55), (-3.88, 1.35), (-3.62, 1.5), (-3.2, 2.28), (-1.95, 2.28), (-1.95, 0.55)], 2.24, c, bevel=0.05)
    m.box((0, 1.86, -3.425), (1.95, 0.62, 0.03), "glass:1d272b:lens", r=(-28, 0, 0))
    for s in (-1, 1): m.box((s * 1.122, 1.8, -2.62), (0.012, 0.5, 0.95), "glass:1d272b:lens").box((s * 1.2, 1.8, -3.35), (0.12, 0.34, 0.06), k).box((s * 0.85, 0.92, -3.9), (0.3, 0.2, 0.04), "glass:d8d4c0:lens")
    m.box((0, 0.58, -3.92), (2.3, 0.26, 0.14), k, bevel=0.02).box((0, 1.05, -3.895), (1.2, 0.42, 0.04), k)
    m.box((0, 0.88, 0.95), (2.36, 0.16, 5.4), k)
    m.loft([((0, 0.96, 0.95), 1.18, 2.72, None), ((0, 2.55, 0.95), 1.18, 2.72, None), ((0, 3.0, 0.95), 0.86, 2.7, None), ((0, 3.1, 0.95), 0.4, 2.68, None)], "cloth:7d8462", 4)
    for f in m.bm.verts: pass
    for z in (-2.85, 1.9, 2.95):
        for s in (-1, 1): wheel(m, s * 0.98, z, 0.47, 0.32)


@prop
def car(m):
    c, g = "metal:7d8f94", "glass:182024:lens"
    m.profile([(-2.12, 0.32), (-2.14, 0.62), (-1.95, 0.76), (-1.0, 0.88), (1.25, 0.92), (2.05, 0.88), (2.12, 0.6), (2.08, 0.32)], 1.74, c, bevel=0.05)
    m.profile([(-0.98, 0.86), (-0.32, 1.38), (0.85, 1.42), (1.55, 0.92)], 1.5, g, bevel=0.03)
    m.profile([(-0.36, 1.37), (-0.28, 1.42), (0.86, 1.45), (0.98, 1.36)], 1.42, c, bevel=0.02)
    for s in (-1, 1):
        for z in (-0.02, 0.05): m.box((s * 0.752, 1.12, 0.3 + z), (0.02, 0.52, 0.05), c)
        m.box((s * 0.62, 0.66, -2.11), (0.36, 0.14, 0.06), "glass:c9ccc4:lens").box((s * 0.64, 0.7, 2.1), (0.32, 0.12, 0.05), "glass:7a1d18:lens")
        for z in (-1.32, 1.3): wheel(m, s * 0.78, z, 0.32, 0.2)
    m.box((0, 0.4, -2.12), (1.6, 0.18, 0.1), "rubber:ffffff").box((0, 0.42, 2.12), (1.6, 0.18, 0.1), "rubber:ffffff")


@prop
def forklift(m):
    y, k = "metal:c79a34", "metal:2c2e2e"
    m.box((0, 0.55, 0.3), (1.05, 0.55, 1.3), y, bevel=0.04).box((0, 0.7, 0.92), (1.1, 0.85, 0.35), k, bevel=0.05).box((0, 0.92, 0.25), (0.5, 0.2, 0.5), "rubber:ffffff", bevel=0.03).box((0, 1.2, 0.5), (0.48, 0.45, 0.1), "rubber:ffffff", r=(10, 0, 0))
    for s in (-1, 1):
        m.box((s * 0.46, 1.42, -0.25), (0.06, 1.3, 0.06), k, r=(-6, 0, 0)).box((s * 0.46, 1.5, 0.75), (0.06, 1.15, 0.06), k).box((s * 0.3, 1.1, -0.95), (0.09, 2.2, 0.14), k)
        m.box((s * 0.26, 0.09, -1.55), (0.12, 0.05, 1.1), k)
        wheel(m, s * 0.46, -0.4, 0.28, 0.2); wheel(m, s * 0.44, 0.75, 0.24, 0.18)
    m.box((0, 2.06, 0.25), (1.02, 0.05, 1.15), k).box((0, 0.45, -1.02), (0.95, 0.5, 0.05), k)


@prop
def shelf(m):
    for x in (-1.36, 1.36):
        for z in (-0.41, 0.41): m.box((x, 1.5, z), (0.07, 3, 0.07), "metal:b0622c")
        for y in (0.5, 1.5, 2.5): m.box((x, y, 0), (0.03, 0.05, 0.8), "metal:b0622c", r=(28, 0, 0))
    rnd = random.Random(5)
    for y in (0.35, 1.25, 2.15, 2.92):
        m.box((0, y, 0), (2.72, 0.05, 0.88), "metal:8d9294")
        for z in (-0.43, 0.43): m.box((0, y - 0.02, z), (2.7, 0.1, 0.04), "metal:b0622c")
        x = -1.2
        while x < 1.0 and y < 2.9:
            w, h = 0.3 + rnd.random() * 0.45, 0.25 + rnd.random() * 0.42
            if rnd.random() < 0.8: m.box((x + w / 2, y + 0.027 + h / 2, (rnd.random() - 0.5) * 0.12), (w, h, 0.55 + rnd.random() * 0.2), rnd.choice(["cardboard:ffffff", "cardboard:d8d2c4", "wood:b9a685", "metal:55625a"]), r=(0, (rnd.random() - 0.5) * 9, 0))
            x += w + 0.07


@prop
def desk(m):
    m.box((0, 0.745, 0), (1.6, 0.035, 0.78), "wood:d2bd9c")
    for x in (-0.76, 0.76): m.box((x, 0.365, 0), (0.035, 0.73, 0.72), "metal:878c8e")
    m.box((0.5, 0.43, 0.02), (0.44, 0.56, 0.66), "metal:878c8e").box((0, 0.45, -0.32), (1.5, 0.45, 0.02), "metal:878c8e")
    for y in (0.24, 0.42, 0.6): m.box((0.5, y, 0.36), (0.4, 0.15, 0.02), "metal:a0a4a5").box((0.5, y, 0.375), (0.14, 0.02, 0.02), "metal:3a3d3e")
    m.box((-0.25, 1.0, -0.12), (0.5, 0.31, 0.03), "rubber:ffffff", r=(-6, 0, 0)).box((-0.25, 1.0, -0.1), (0.46, 0.27, 0.012), "glass:10181c:lens", r=(-6, 0, 0)).box((-0.25, 0.8, -0.15), (0.2, 0.1, 0.14), "rubber:ffffff")
    m.box((-0.25, 0.775, 0.16), (0.42, 0.02, 0.14), "rubber:ffffff").box((0.45, 0.785, 0.05), (0.24, 0.045, 0.32), "cardboard:f4f0e6", r=(0, 12, 0))


@prop
def console(m):
    m.profile([(-0.4, 0), (0.36, 0), (0.36, 0.72), (0.12, 0.86), (-0.08, 1.2), (-0.4, 1.2)], 1.8, "metal:6b7478", bevel=0.02)
    for x in (-0.55, 0, 0.55): m.box((x, 1.035, 0.03), (0.46, 0.28, 0.015), "glass:3c6b5c:screen", r=(-30, 0, 0))
    rnd = random.Random(3)
    for i in range(16): m.box((-0.75 + (i % 8) * 0.21, 0.81 + (i // 8) * 0.045, 0.2 - (i // 8) * 0.09), (0.05, 0.02, 0.04), rnd.choice(["metal:b04a35", "metal:c9b14a", "metal:2f3436", "metal:d5d7d2"]), r=(30, 0, 0))
    m.box((0, 0.36, 0.365), (1.6, 0.6, 0.012), "metal:575f63")


@prop
def chair(m):
    m.box((0, 0.45, 0), (0.44, 0.06, 0.43), "cloth:4b5557", bevel=0.015).box((0, 0.77, 0.21), (0.42, 0.42, 0.045), "cloth:4b5557", r=(8, 0, 0), bevel=0.012)
    for x in (-0.19, 0.19):
        for z in (-0.18, 0.18): m.box((x, 0.21, z), (0.028, 0.42, 0.028), "metal:3c4042")
        m.box((x, 0.6, 0.2), (0.025, 0.35, 0.025), "metal:3c4042")


@prop
def locker(m):
    for x in (-0.4, 0, 0.4):
        m.box((x, 0.95, 0), (0.39, 1.88, 0.48), "metal:7f9088", bevel=0.008).box((x, 0.95, 0.245), (0.35, 1.8, 0.012), "metal:8b9d94")
        for y in (1.62, 1.67, 1.72): m.box((x, y, 0.253), (0.2, 0.014, 0.008), "metal:2e3331")
        m.box((x + 0.13, 0.98, 0.258), (0.025, 0.11, 0.02), "metal:c0c4c2")


@prop
def bunk(m):
    for x in (-0.47, 0.47):
        for z in (-0.97, 0.97): m.cyl((x, 0, z), (x, 1.85, z), 0.024, "metal:5f665c", n=6)
    for y in (0.42, 1.42):
        m.box((0, y, 0), (0.92, 0.06, 1.94), "metal:5f665c").box((0, y + 0.11, 0), (0.88, 0.15, 1.88), "cloth:9aa08a", bevel=0.03).box((0, y + 0.22, -0.74), (0.6, 0.1, 0.32), "cloth:d4d2c6", bevel=0.03).box((0, y + 0.2, 0.5), (0.9, 0.04, 0.8), "cloth:59634a", bevel=0.01)
    for y in (0.75, 1.05): m.cyl((-0.47, y, 0.97), (0.47, y, 0.97), 0.015, "metal:5f665c", n=6)


@prop
def sofa(m):
    c = "cloth:6d5644"
    m.box((0, 0.24, 0), (1.95, 0.32, 0.8), c, bevel=0.04).box((0, 0.6, -0.32), (1.95, 0.55, 0.2), c, r=(-8, 0, 0), bevel=0.05)
    for x in (-0.9, 0.9): m.box((x, 0.42, 0.02), (0.2, 0.5, 0.82), c, bevel=0.05)
    for x in (-0.4, 0.4): m.box((x, 0.45, 0.06), (0.76, 0.14, 0.62), "cloth:7d6450", bevel=0.04)


@prop
def sandbags(m):
    rnd = random.Random(8)
    for row in range(5):
        n = 5 if row % 2 == 0 else 4
        for i in range(n):
            for z in ((-0.16, 0.16) if row < 3 else (0.0,)):
                m.box(((i - (n - 1) / 2) * 0.4 + rnd.uniform(-0.02, 0.02), 0.105 + row * 0.2, z + rnd.uniform(-0.02, 0.02)), (0.42, 0.21, 0.29 if row < 3 else 0.36), "sandbag:ffffff", r=(rnd.uniform(-4, 4), rnd.uniform(-7, 7), rnd.uniform(-3, 3)), bevel=0.055)


@prop
def jersey(m):
    m.profile([(-0.25, 0), (0.25, 0), (0.25, 0.1), (0.13, 0.32), (0.085, 0.94), (-0.085, 0.94), (-0.13, 0.32), (-0.25, 0.1)], 2, "concrete:ffffff", bevel=0.015)
    for x in (-0.6, 0.6): m.box((x, 0.03, 0), (0.24, 0.07, 0.505), "concrete_dark:808080")
    m.box((0, 0.7, 0.1), (1.5, 0.12, 0.05), "metal:c8a23a", r=(-4, 0, 0)).box((0, 0.7, -0.1), (1.5, 0.12, 0.05), "metal:c8a23a", r=(4, 0, 0))


@prop
def dumpster(m):
    c = "rust:6f9a80"
    m.profile([(-0.42, 0.14), (0.45, 0.14), (0.55, 1.12), (-0.55, 1.12)], 1.9, c, bevel=0.015)
    for x in (-0.65, 0, 0.65): m.box((x, 0.62, 0), (0.07, 0.95, 1.08), c)
    m.box((0, 1.12, 0), (2, 0.08, 1.12), c)
    for x in (-0.49, 0.49): m.box((x, 1.24, 0), (0.95, 0.05, 1.08), "rubber:ffffff", r=(5, 0, 0))
    for x in (-0.8, 0.8):
        for z in (-0.35, 0.35): m.cyl((x - 0.03, 0.08, z), (x + 0.03, 0.08, z), 0.08, "rubber:ffffff", n=8)


@prop
def generator(m):
    c = "metal:a89a58"
    m.box((0, 0.09, 0), (2, 0.18, 0.95), "metal:33383a").box((0, 0.74, 0), (1.9, 1.12, 0.86), c, bevel=0.03)
    for s in (-1, 1):
        for i in range(7): m.box((-0.5, 0.45 + i * 0.09, s * 0.435), (0.7, 0.045, 0.02), "metal:3b3f3f", r=(s * 28, 0, 0))
    m.box((0.5, 0.86, 0.435), (0.46, 0.42, 0.02), "metal:565c5d").box((0.42, 0.96, 0.45), (0.16, 0.11, 0.01), "glass:3c6b5c:screen").box((0.62, 0.8, 0.45), (0.05, 0.05, 0.03), "metal:b04a35")
    m.cyl((-0.7, 1.3, 0.1), (-0.7, 1.48, 0.1), 0.05, "rust:ffffff", n=8).cyl((0.3, 1.32, -0.3), (0.3, 1.36, -0.3), 0.07, "metal:2f3435", n=8)


@prop
def tank(m):
    c = "rust:c9cfc9"
    m.cyl((0, 0.3, 0), (0, 2.35, 0), 0.76, c, n=16).cyl((0, 2.35, 0), (0, 2.6, 0), 0.76, c, 0.32, n=16).cyl((0, 2.58, 0), (0, 2.68, 0), 0.14, "metal:7a8082", n=8)
    for y in (0.5, 1.32, 2.2): m.cyl((0, y - 0.025, 0), (0, y + 0.025, 0), 0.785, "metal:7a8082", n=16)
    for a in range(4): m.box((math.cos(a * 1.571 + 0.78) * 0.62, 0.18, math.sin(a * 1.571 + 0.78) * 0.62), (0.1, 0.36, 0.1), "metal:5b6062")
    for s in (-0.16, 0.16): m.box((s, 1.3, 0.84), (0.03, 2.3, 0.03), "metal:8c9294")
    for i in range(8): m.box((0, 0.35 + i * 0.28, 0.84), (0.32, 0.025, 0.025), "metal:8c9294")


@prop
def pipes(m):
    for y, z, r, c in ((0, 0, 0.09, "metal:9aa4a4"), (0.21, 0.02, 0.055, "rust:ffffff"), (0.35, -0.02, 0.04, "metal:a34d38")):
        m.cyl((-2, y, z), (2, y, z), r, c, n=8)
        for x in (-1.3, 1.3): m.cyl((x - 0.03, y, z), (x + 0.03, y, z), r + 0.02, "metal:6a7071", n=8)
    for x in (-1.6, 0, 1.6): m.box((x, 0.16, 0.09), (0.05, 0.62, 0.04), "metal:4a4f50")


@prop
def duct(m):
    m.box((0, 0.2, 0), (4, 0.4, 0.5), "metal:aeb6b8")
    for x in (-1.98, -0.66, 0.66, 1.98): m.box((x, 0.2, 0), (0.05, 0.46, 0.56), "metal:8d9597")
    for x in (-1.3, 1.3): m.box((x, -0.02, 0), (0.6, 0.05, 0.34), "metal:3b4142")


@prop
def lamp(m):
    m.box((0, 0.1, 0), (1.2, 0.06, 0.24), "metal:6d7375", top=(0.94, 0.6)).cyl((-0.52, 0.045, 0), (0.52, 0.045, 0), 0.022, "glass:fff2d8:lamp", n=8)
    for x in (-0.4, 0.4): m.cyl((x, 0.12, 0), (x, 0.24, 0), 0.01, "metal:3a3f40", n=5)


@prop
def streetlamp(m):
    m.cyl((0, 0, 0), (0, 0.5, 0), 0.11, "metal:59605f", 0.09, n=8).cyl((0, 0.5, 0), (0, 4.9, 0), 0.075, "metal:59605f", 0.05, n=8)
    m.cyl((0, 4.85, 0), (0.9, 5.1, 0), 0.04, "metal:59605f", n=6).box((1.1, 5.08, 0), (0.6, 0.1, 0.24), "metal:6d7375", bevel=0.02).box((1.12, 5.02, 0), (0.42, 0.03, 0.17), "glass:ffd9a0:lamp")


def torus(m, c, r, t, mat, tilt=(0, 0, 0)):
    n = 12
    from lib import rot
    from mathutils import Vector
    p, R = [], rot(tilt)
    for i in range(n):
        a = i / n * math.tau
        for j in range(6):
            b = j / 6 * math.tau
            q = (r + t * math.cos(b)) if math.cos(b) > 0 else (r + t * 0.75 * math.cos(b))
            p.append(tuple(R @ Vector((math.cos(a) * q, math.sin(b) * t * 0.8, math.sin(a) * q)) + Vector(c)))
    m.faces(p, [(i * 6 + j, ((i + 1) % n) * 6 + j, ((i + 1) % n) * 6 + (j + 1) % 6, i * 6 + (j + 1) % 6) for i in range(n) for j in range(6)], mat)


@prop
def tires(m):
    for i, (x, z, t) in enumerate(((0, 0, 0), (0.03, -0.02, 0), (-0.03, 0.02, 0), (0.02, 0.03, 4))): torus(m, (x, 0.1 + i * 0.2, z), 0.33, 0.12, "rubber:ffffff", (t, 0, 0))
    torus(m, (0.52, 0.32, 0.25), 0.33, 0.12, "rubber:ffffff", (0, 30, 74))


def conifer(m, seed, h, tint, layers):
    rnd = random.Random(seed)
    m.cyl((0, 0, 0), (0, h * 0.55, 0), 0.19, "wood:8a7762", 0.11, n=7).cyl((0, h * 0.55, 0), (0, h * 0.95, 0), 0.11, "wood:8a7762", 0.02, n=6)
    for i in range(layers):
        t = i / (layers - 1)
        y, r = h * (0.26 + 0.68 * t), (1.75 - 1.45 * t) * (h / 9)
        n = 9
        # Drooping star-shaped skirt: tips below the base ring give a ragged silhouette
        top = (rnd.uniform(-0.05, 0.05), y + h * 0.15, rnd.uniform(-0.05, 0.05))
        pts = [top]
        ph = rnd.random() * 6
        for k in range(n * 2):
            a = k / (n * 2) * math.tau + ph
            q = r * (rnd.uniform(0.85, 1.12) if k % 2 == 0 else rnd.uniform(0.5, 0.62))
            pts.append((math.cos(a) * q, y - (0.3 * r if k % 2 == 0 else 0.02) * rnd.uniform(0.7, 1.2), math.sin(a) * q))
        pts.append((0, y + h * 0.045, 0))
        N = n * 2
        m.faces(pts, [(0, 1 + (k + 1) % N, 1 + k) for k in range(N)] + [(N + 1, 1 + k, 1 + (k + 1) % N) for k in range(N)], f"foliage:{tint}")


@prop
def tree(m): conifer(m, 1, 9.5, "8f9f86", 7)
@prop
def tree_b(m): conifer(m, 2, 7.6, "a1a884", 6)
LODS.update(tree=0.4, tree_b=0.4)


@prop
def stump(m):
    m.cyl((0, 0, 0), (0, 0.46, 0), 0.4, "wood:7d6a55", 0.31, n=10).cyl((0, 0.46, 0), (0, 0.48, 0), 0.29, "wood:e0c8a0", 0.28, n=10)
    for a in range(5): m.cyl((math.cos(a * 1.26) * 0.28, 0.16, math.sin(a * 1.26) * 0.28), (math.cos(a * 1.26) * 0.66, -0.04, math.sin(a * 1.26) * 0.66), 0.09, "wood:7d6a55", 0.03, n=5)


@prop
def bush(m):
    rnd = random.Random(4)
    for i in range(7):
        a, r = i * 0.9, 0.0 if i == 0 else 0.42
        s = rnd.uniform(0.55, 0.85)
        m.blob((math.cos(a) * r, 0.36 + (0.2 if i == 0 else rnd.uniform(-0.08, 0.1)), math.sin(a) * r), (s * 1.15, s, s * 1.15), "foliage:a8b088", 1, 0.55, i)


@prop
def grass_tuft(m):
    rnd = random.Random(6)
    for i in range(11):
        a, r = rnd.random() * math.tau, rnd.random() * 0.17
        x, z, h, b = math.cos(a) * r, math.sin(a) * r, rnd.uniform(0.16, 0.36), rnd.uniform(0.05, 0.16)
        dx, dz, s = math.cos(a) * b, math.sin(a) * b, a + 1.57
        w = 0.013
        p = [(x - math.cos(s) * w, 0, z - math.sin(s) * w), (x + math.cos(s) * w, 0, z + math.sin(s) * w), (x + dx, h, z + dz)]
        m.faces(p, [(0, 1, 2)], "foliage:c6bf84")
        m.faces(p, [(2, 1, 0)], "foliage:c6bf84")


@prop
def rock(m): m.blob((0, 0.55, 0), (1.9, 1.5, 1.6), "concrete_dark:c8c6ba", 2, 0.34, 3)
@prop
def rock_big(m): m.blob((0, 1.0, 0), (3.5, 2.9, 2.8), "concrete_dark:c4c3b8", 2, 0.34, 9).blob((1.3, 0.35, 0.9), (1.5, 1.2, 1.3), "concrete_dark:c4c3b8", 1, 0.3, 12)
LODS.update(rock=0.4, rock_big=0.4, bush=0.45)


@prop
def log(m):
    m.cyl((-1.7, 0.24, 0), (1.7, 0.26, 0), 0.26, "wood:7d6a55", 0.21, n=9).cyl((-1.71, 0.24, 0), (-1.72, 0.24, 0), 0.22, "wood:e0c8a0", n=9)
    m.cyl((0.4, 0.35, 0.1), (0.7, 0.85, 0.3), 0.06, "wood:7d6a55", 0.02, n=5).cyl((-0.6, 0.35, -0.1), (-0.8, 0.7, -0.35), 0.05, "wood:7d6a55", 0.02, n=5)


@prop
def debris(m):
    rnd = random.Random(10)
    for i in range(20):
        a, r, s = rnd.random() * math.tau, rnd.random() ** 0.6 * 0.95, rnd.uniform(0.05, 0.2)
        m.blob((math.cos(a) * r, s * 0.25, math.sin(a) * r), (s * 1.5, s, s * 1.2), rnd.choice(["concrete:d0d0c8", "brick:ffffff", "concrete_dark:ffffff"]), 1, 0.5, i)
    m.box((0.2, 0.05, 0.3), (1.1, 0.03, 0.12), "planks:ffffff", r=(0, 35, 4)).box((-0.4, 0.04, -0.2), (0.8, 0.03, 0.1), "planks:ffffff", r=(0, -60, 3))


@prop
def sign(m): m.box((0, 0, 0), (0.7, 0.5, 0.02), "metal:c8a23a").box((0, 0, 0.012), (0.6, 0.4, 0.004), "metal:26292a")


@prop
def fence(m):
    for x in (-1.97, 0, 1.97): m.cyl((x, 0, 0), (x, 2.35, 0), 0.035, "metal:7d8587", n=6)
    for y in (0.08, 1.2, 2.3): m.cyl((-2, y, 0), (2, y, 0), 0.018, "metal:7d8587", n=5)
    m.box((0, 1.2, 0), (3.95, 2.2, 0.004), "grate:ffffff:mesh")


def door_leaf():
    m = Mesh()
    m.box((0, 0.5, 0), (1, 1, 0.055), "metal:7c8b8a")
    for s in (-1, 1):
        m.box((0, 0.72, s * 0.03), (0.72, 0.3, 0.012), "metal:6a7877").box((0, 0.27, s * 0.03), (0.72, 0.36, 0.012), "metal:6a7877").box((0.4, 0.48, s * 0.045), (0.1, 0.012, 0.03), "metal:c8cccb").box((0.42, 0.48, s * 0.034), (0.06, 0.07, 0.01), "metal:9aa09f")
    m.build("door")
    m = Mesh()
    m.box((0, 0, 0), (0.1, 0.16, 0.03), "metal:d8dad4", bevel=0.005).box((0, 0.01, 0.022), (0.03, 0.05, 0.02), "metal:3a3e3f", r=(-20, 0, 0)).box((0, 0.06, 0.017), (0.012, 0.012, 0.006), "glass:78d08a:lamp")
    m.build("switch")
    m = Mesh()
    m.box((0, 0.13, 0), (0.46, 0.26, 0.26), "metal:5d6844", bevel=0.01).box((0, 0.265, 0), (0.48, 0.03, 0.28), "metal:6b774f").box((0, 0.15, 0.134), (0.26, 0.09, 0.006), "metal:d9c874").box((0, 0.3, 0), (0.16, 0.03, 0.03), "metal:2d302b")
    m.build("pickup_ammo")
    m = Mesh()
    m.box((0, 0.14, 0), (0.42, 0.28, 0.16), "cloth:d9d6cc", bevel=0.02).box((0, 0.14, 0.083), (0.15, 0.045, 0.006), "metal:b23b2e").box((0, 0.14, 0.084), (0.045, 0.15, 0.006), "metal:b23b2e").box((0, 0.3, 0), (0.14, 0.03, 0.03), "rubber:ffffff")
    m.build("pickup_med")
    m = Mesh()
    m.box((0, 0.09, 0), (0.36, 0.18, 0.24), "cloth:59634a", bevel=0.015).box((0, 0.19, -0.02), (0.2, 0.03, 0.13), "metal:2f3435").box((-0.03, 0.208, -0.02), (0.1, 0.008, 0.05), "glass:d0492f:lamp").box((0.06, 0.2, 0.0), (0.04, 0.03, 0.05), "metal:c9b14a")
    for x in (-0.11, 0, 0.11): m.cyl((x, 0.1, -0.13), (x, 0.1, 0.13), 0.045, "cardboard:c98a62", n=8)
    m.build("bomb")
    m = Mesh()  # steel silhouette target on a post; pivots at the floor
    c = "metal:d8d4c8"
    m.box((0, 0.35, 0.03), (0.06, 0.7, 0.04), "metal:4b5052").box((0, 1.0, 0), (0.46, 0.68, 0.025), c, top=(0.86, 1), bevel=0.004).box((0, 1.42, 0), (0.14, 0.18, 0.025), c).box((0, 1.63, 0), (0.24, 0.27, 0.025), c, bevel=0.01)
    m.cyl((0, 1.05, 0.0135), (0, 1.05, 0.0145), 0.15, "metal:a33c2e", n=16).cyl((0, 1.05, 0.0146), (0, 1.05, 0.0152), 0.09, c, n=16).cyl((0, 1.05, 0.0153), (0, 1.05, 0.0158), 0.04, "metal:a33c2e", n=12).box((0, 0.02, 0.05), (0.5, 0.04, 0.4), "metal:4b5052")
    m.build("target")


def build():
    reset()
    for name, f in DEFS.items():
        m = Mesh()
        f(m)
        ob = m.build(name, smooth=0)
        if name in LODS:
            lod(ob, LODS[name], name + "_lod1")
    door_leaf()
    check(3600)
    export("props")


if __name__ == "__main__":
    build()
