"""Operator: a body and one set of gear per costume on 17 bones, with all animations. Faces -Z."""
import math

import bpy
from mathutils import Matrix, Vector

from lib import Mesh, check, export, reset, rot, to_b

J = dict(
    hips=((0, 0.96, 0), (0, 1.08, 0), None), spine=((0, 1.08, 0), (0, 1.26, 0.005), "hips"), chest=((0, 1.26, 0.005), (0, 1.48, 0.0), "spine"),
    neck=((0, 1.48, 0.0), (0, 1.57, -0.01), "chest"), head=((0, 1.57, -0.01), (0, 1.78, -0.01), "neck"),
)
for s, x in (("l", -1), ("r", 1)):
    J.update({
        f"arm_{s}": ((x * 0.195, 1.42, 0.01), (x * 0.235, 1.14, 0.02), "chest"), f"fore_{s}": ((x * 0.235, 1.14, 0.02), (x * 0.245, 0.885, -0.015), f"arm_{s}"), f"hand_{s}": ((x * 0.245, 0.885, -0.015), (x * 0.245, 0.79, -0.03), f"fore_{s}"),
        f"thigh_{s}": ((x * 0.1, 0.93, 0), (x * 0.115, 0.5, -0.01), "hips"), f"shin_{s}": ((x * 0.115, 0.5, -0.01), (x * 0.12, 0.09, 0.02), f"thigh_{s}"), f"foot_{s}": ((x * 0.12, 0.09, 0.02), (x * 0.125, 0.02, -0.13), f"shin_{s}"),
    })
U, G = "cloth:5a6150:uniform", "cloth:2f322d"
V, V2, H, GUN, PAD, LENS, SKIN, HAIR = "cloth:3d4238", "cloth:4c5344", "metal:474d40", "metal:22262a:gun", "rubber:6a6d68", "glass:1a2226:lens", "cloth:a98a76", "cloth:2b211a"
BOOT, SOLE, BLACK = "rubber:55504a", "rubber:3a3a3a", "rubber:3a3a3a"
W = lambda **k: k


def body():
    """What every costume shares: clothes, gloves and boots."""
    m = Mesh(3)
    m.loft([((0, 0.83, 0.005), 0.15, 0.112, W(hips=1)), ((0, 0.89, 0.006), 0.174, 0.132, W(hips=1)), ((0, 0.96, 0.004), 0.172, 0.128, W(hips=1)), ((0, 1.03, 0), 0.158, 0.114, W(hips=0.7, spine=0.3)), ((0, 1.1, -0.002), 0.152, 0.108, W(spine=0.8, hips=0.2)),
            ((0, 1.18, -0.003), 0.163, 0.112, W(spine=1)), ((0, 1.27, -0.004), 0.183, 0.122, W(chest=0.6, spine=0.4)), ((0, 1.36, -0.002), 0.198, 0.126, W(chest=1)), ((0, 1.43, 0.004), 0.186, 0.108, W(chest=1)), ((0, 1.475, 0.008), 0.138, 0.085, W(chest=1)), ((0, 1.505, 0.006), 0.078, 0.07, W(chest=0.7, neck=0.3))], U, 14)
    m.loft([((0, 1.485, 0.004), 0.077, 0.074, W(chest=0.5, neck=0.5)), ((0, 1.525, 0.0), 0.07, 0.069, W(neck=1))], U, 12)  # collar
    for s, x in (("l", -1), ("r", 1)):
        a, f, h, t, k, ft = f"arm_{s}", f"fore_{s}", f"hand_{s}", f"thigh_{s}", f"shin_{s}", f"foot_{s}"
        m.loft([((x * 0.135, 1.455, 0.006), 0.05, 0.066, {"chest": 0.8, a: 0.2}), ((x * 0.175, 1.45, 0.008), 0.058, 0.074, {"chest": 0.5, a: 0.5}), ((x * 0.205, 1.415, 0.01), 0.06, 0.074, {a: 0.85, "chest": 0.15}), ((x * 0.214, 1.35, 0.012), 0.059, 0.068, {a: 1}), ((x * 0.22, 1.27, 0.015), 0.055, 0.061, {a: 1}),
                ((x * 0.228, 1.2, 0.018), 0.051, 0.057, {a: 0.95, f: 0.05}), ((x * 0.233, 1.165, 0.021), 0.053, 0.056, {a: 0.7, f: 0.3}), ((x * 0.235, 1.135, 0.022), 0.047, 0.051, {a: 0.5, f: 0.5}), ((x * 0.237, 1.105, 0.016), 0.053, 0.056, {f: 0.75, a: 0.25}), ((x * 0.239, 1.05, 0.006), 0.05, 0.054, {f: 1}),
                ((x * 0.242, 0.97, -0.003), 0.042, 0.046, {f: 1}), ((x * 0.243, 0.925, -0.009), 0.04, 0.043, {f: 1}), ((x * 0.243, 0.915, -0.01), 0.035, 0.038, {f: 1})], U, 10)
        # Glove: cuff, palm, four curled fingers, thumb
        m.loft([((x * 0.243, 0.93, -0.008), 0.036, 0.04, {f: 1}), ((x * 0.244, 0.895, -0.013), 0.03, 0.036, {f: 0.6, h: 0.4}), ((x * 0.245, 0.88, -0.016), 0.032, 0.039, {f: 0.3, h: 0.7})], G, 9)
        m.box((x * 0.245, 0.85, -0.022), (0.034, 0.078, 0.08), G, bone=h, bevel=0.011).box((x * 0.264, 0.832, -0.022), (0.012, 0.03, 0.074), BLACK, bone=h, bevel=0.004)
        for i in range(4):
            z = -0.053 + i * 0.0205
            m.box((x * 0.244, 0.797, z), (0.021, 0.042, 0.0185), G, bone=h, bevel=0.005, r=(0, 0, x * 10)).box((x * 0.23, 0.769, z), (0.019, 0.034, 0.0175), G, bone=h, bevel=0.005, r=(0, 0, x * 48))
        m.box((x * 0.228, 0.855, -0.068), (0.022, 0.05, 0.024), G, bone=h, bevel=0.006, r=(34, 0, 0)).box((x * 0.219, 0.822, -0.083), (0.019, 0.036, 0.021), G, bone=h, bevel=0.005, r=(12, 0, 0))
        # Trousers with folds at the knee, bloused over the boot
        m.loft([((x * 0.082, 0.935, 0.004), 0.086, 0.116, {"hips": 0.8, t: 0.2}), ((x * 0.096, 0.87, 0.008), 0.095, 0.117, {"hips": 0.35, t: 0.65}), ((x * 0.104, 0.8, 0.006), 0.093, 0.108, {t: 1}), ((x * 0.109, 0.7, 0.0), 0.084, 0.096, {t: 1}), ((x * 0.112, 0.61, -0.005), 0.075, 0.084, {t: 1}), ((x * 0.114, 0.555, -0.008), 0.071, 0.077, {t: 0.85, k: 0.15}),
                ((x * 0.115, 0.525, -0.011), 0.066, 0.073, {t: 0.65, k: 0.35}), ((x * 0.115, 0.495, -0.01), 0.069, 0.073, {t: 0.45, k: 0.55}), ((x * 0.116, 0.46, -0.004), 0.064, 0.07, {k: 0.85, t: 0.15}), ((x * 0.117, 0.39, 0.014), 0.066, 0.077, {k: 1}), ((x * 0.118, 0.32, 0.02), 0.064, 0.074, {k: 1}), ((x * 0.119, 0.265, 0.02), 0.066, 0.073, {k: 1}), ((x * 0.12, 0.235, 0.019), 0.056, 0.063, {k: 1})], U, 12)
        m.box((x * 0.192, 0.73, 0.004), (0.026, 0.16, 0.13), U, bone=t, bevel=0.009, top=(0.9, 0.95)).box((x * 0.2, 0.795, 0.004), (0.026, 0.045, 0.138), U, bone=t, bevel=0.007)  # cargo pocket
        # Boot: shaft, ankle, vamp, toe cap, heel, sole, laces
        m.loft([((x * 0.12, 0.262, 0.019), 0.054, 0.061, {k: 1}), ((x * 0.12, 0.2, 0.02), 0.051, 0.059, {k: 1}), ((x * 0.12, 0.135, 0.02), 0.047, 0.056, {k: 0.8, ft: 0.2}), ((x * 0.12, 0.09, 0.014), 0.048, 0.064, {ft: 0.8, k: 0.2}), ((x * 0.12, 0.04, 0.01), 0.048, 0.07, {ft: 1})], BOOT, 10)
        m.box((x * 0.121, 0.066, -0.055), (0.09, 0.08, 0.13), BOOT, bone=ft, bevel=0.016, top=(0.72, 0.62), shift=(0, 0.03)).box((x * 0.123, 0.046, -0.13), (0.094, 0.046, 0.09), BOOT, bone=ft, bevel=0.016, top=(0.82, 0.7), shift=(0, 0.01))
        m.box((x * 0.122, 0.014, -0.085), (0.102, 0.026, 0.185), SOLE, bone=ft, bevel=0.007).box((x * 0.12, 0.016, 0.045), (0.088, 0.032, 0.08), SOLE, bone=ft, bevel=0.006)
        for i in range(4):
            m.box((x * 0.12, 0.112 + i * 0.033, -0.043 + i * 0.002 - (0.014 if i == 0 else 0)), (0.05, 0.008, 0.012), G, bone=ft if i == 0 else k)
    return m.build("base", smooth=50)


# ---- Gear shared by several costumes ----

def face(m, beard=False, hair=True):
    m.loft([((0, 1.49, 0.0), 0.062, 0.064, W(neck=1)), ((0, 1.545, -0.004), 0.057, 0.061, W(neck=0.7, head=0.3)), ((0, 1.585, -0.008), 0.058, 0.066, W(head=1))], SKIN, 10)
    m.loft([((0, 1.562, -0.04), 0.03, 0.04, W(head=1)), ((0, 1.578, -0.032), 0.05, 0.066, W(head=1)), ((0, 1.61, -0.018), 0.064, 0.084, W(head=1)), ((0, 1.65, -0.01), 0.071, 0.093, W(head=1)), ((0, 1.69, -0.006), 0.075, 0.097, W(head=1)), ((0, 1.73, -0.002), 0.074, 0.095, W(head=1)), ((0, 1.768, 0.002), 0.058, 0.077, W(head=1)), ((0, 1.785, 0.004), 0.03, 0.04, W(head=1))], SKIN, 14)
    m.box((0, 1.645, -0.103), (0.03, 0.052, 0.036), SKIN, bone="head", bevel=0.009, top=(0.45, 0.25), shift=(0, 0.011)).box((0, 1.684, -0.097), (0.098, 0.016, 0.02), SKIN, bone="head", bevel=0.005)
    m.box((0, 1.604, -0.101), (0.044, 0.011, 0.012), "cloth:8a6456", bone="head", bevel=0.004)
    for s in (-1, 1):
        m.box((s * 0.03, 1.665, -0.094), (0.027, 0.011, 0.01), "cloth:b9b4ab", bone="head", bevel=0.003).box((s * 0.03, 1.665, -0.0975), (0.011, 0.0105, 0.006), "rubber:3a3a3a", bone="head").box((s * 0.03, 1.673, -0.096), (0.032, 0.007, 0.013), SKIN, bone="head", bevel=0.002).box((s * 0.031, 1.686, -0.1), (0.036, 0.009, 0.016), HAIR, bone="head", bevel=0.003, r=(0, s * -12, s * 4)).box((s * 0.074, 1.652, 0.008), (0.014, 0.05, 0.03), SKIN, bone="head", bevel=0.005)
    if hair:
        m.loft([((0, 1.665, 0.02), 0.077, 0.085, W(head=1)), ((0, 1.72, 0.012), 0.08, 0.09, W(head=1)), ((0, 1.77, 0.008), 0.066, 0.083, W(head=1)), ((0, 1.797, 0.008), 0.034, 0.045, W(head=1))], HAIR, 12)
    if beard:
        m.loft([((0, 1.552, -0.048), 0.026, 0.034, W(head=1)), ((0, 1.572, -0.04), 0.05, 0.066, W(head=1)), ((0, 1.6, -0.024), 0.064, 0.084, W(head=1)), ((0, 1.625, -0.012), 0.069, 0.082, W(head=1))], HAIR, 12)


def balaclava(m, col=G):
    m.loft([((0, 1.49, 0.002), 0.06, 0.06, W(neck=1)), ((0, 1.55, -0.006), 0.061, 0.066, W(neck=0.5, head=0.5)), ((0, 1.575, -0.02), 0.058, 0.074, W(head=1)), ((0, 1.61, -0.019), 0.069, 0.09, W(head=1)), ((0, 1.65, -0.012), 0.076, 0.099, W(head=1)), ((0, 1.7, -0.008), 0.079, 0.101, W(head=1)), ((0, 1.75, 0), 0.07, 0.088, W(head=1)), ((0, 1.785, 0.002), 0.03, 0.04, W(head=1))], col, 14)
    m.box((0, 1.668, -0.096), (0.104, 0.024, 0.02), SKIN, bone="head", bevel=0.006).box((0, 1.638, -0.104), (0.034, 0.05, 0.03), col, bone="head", bevel=0.01, top=(0.5, 0.3), shift=(0, 0.008))
    for s in (-1, 1):
        m.box((s * 0.029, 1.668, -0.1045), (0.02, 0.009, 0.006), "rubber:3a3a3a", bone="head")


def goggles(m, y=1.668, z=-0.113):
    m.box((0, y, z), (0.138, 0.054, 0.028), BLACK, bone="head", bevel=0.01).box((0, y + 0.001, z - 0.011), (0.12, 0.038, 0.016), LENS, bone="head", bevel=0.007)
    m.loft([((0, y - 0.011, 0.0), 0.083, 0.106, W(head=1)), ((0, y + 0.011, 0.0), 0.084, 0.107, W(head=1))], BLACK, 14, caps=(False, False))


def helmet(m, mat=H, cover=True):
    m.loft([((0, 1.672, 0.018), 0.103, 0.118, W(head=1)), ((0, 1.7, 0.008), 0.108, 0.13, W(head=1)), ((0, 1.735, 0.005), 0.108, 0.131, W(head=1)), ((0, 1.772, 0.006), 0.097, 0.119, W(head=1)), ((0, 1.803, 0.008), 0.074, 0.092, W(head=1)), ((0, 1.822, 0.01), 0.04, 0.052, W(head=1))], mat, 16)
    m.box((0, 1.712, -0.122), (0.16, 0.022, 0.034), mat, bone="head", bevel=0.007)
    m.box((0, 1.745, -0.126), (0.046, 0.042, 0.02), GUN, bone="head", bevel=0.004).box((0, 1.715, 0.139), (0.062, 0.05, 0.024), V, bone="head", bevel=0.006)
    for s in (-1, 1):
        m.box((s * 0.109, 1.727, 0.005), (0.012, 0.022, 0.125), GUN, bone="head", bevel=0.003)
        m.box((s * 0.082, 1.61, -0.018), (0.008, 0.1, 0.014), G, bone="head", r=(-14, 0, s * -12))
    m.box((0, 1.557, -0.058), (0.05, 0.016, 0.02), G, bone="head", bevel=0.004)


def headset(m, mic=True):
    for s in (-1, 1):
        m.box((s * 0.092, 1.652, 0.008), (0.032, 0.074, 0.06), PAD, bone="head", bevel=0.011).box((s * 0.109, 1.652, 0.008), (0.008, 0.05, 0.038), BLACK, bone="head", bevel=0.003)
    if mic:
        m.cyl((-0.096, 1.625, -0.02), (-0.05, 1.592, -0.108), 0.0035, BLACK, n=5, bone="head").box((-0.044, 1.591, -0.111), (0.022, 0.012, 0.012), BLACK, bone="head", bevel=0.003)


def belt(m, pouches=V, holster=True):
    m.loft([((0, 0.965, 0.003), 0.184, 0.138, W(hips=1)), ((0, 0.975, 0.003), 0.187, 0.141, W(hips=1)), ((0, 1.005, 0.002), 0.185, 0.139, W(hips=1)), ((0, 1.014, 0.002), 0.181, 0.135, W(hips=1))], G, 14)
    m.box((0, 0.99, -0.142), (0.05, 0.036, 0.014), GUN, bone="hips", bevel=0.004)
    m.box((-0.19, 0.95, 0.03), (0.046, 0.12, 0.1), pouches, bone="hips", bevel=0.01).box((-0.192, 0.995, 0.03), (0.052, 0.036, 0.106), pouches, bone="hips", bevel=0.006)
    m.box((0.085, 0.96, 0.143), (0.12, 0.11, 0.05), pouches, bone="hips", bevel=0.012).box((-0.075, 0.965, 0.14), (0.1, 0.095, 0.042), pouches, bone="hips", bevel=0.01)
    if holster:
        m.box((0.204, 0.8, -0.005), (0.036, 0.17, 0.08), BLACK, bone="thigh_r", bevel=0.01, top=(1, 1.15)).box((0.212, 0.9, 0.018), (0.026, 0.07, 0.036), GUN, bone="thigh_r", bevel=0.005, r=(-14, 0, 0))
        m.loft([((0.104, 0.772, 0.005), 0.096, 0.108, W(thigh_r=1)), ((0.103, 0.798, 0.006), 0.098, 0.111, W(thigh_r=1))], G, 12, caps=(False, False))


def knees(m, col=PAD):
    for s, x in (("l", -1), ("r", 1)):
        m.box((x * 0.116, 0.5, -0.078), (0.098, 0.13, 0.034), col, bone=f"shin_{s}", bevel=0.014, top=(0.86, 0.8)).box((x * 0.116, 0.508, -0.095), (0.064, 0.07, 0.016), BLACK, bone=f"shin_{s}", bevel=0.006)
        for y in (0.455, 0.54):
            m.loft([((x * 0.115, y, -0.006), 0.072, 0.077, {f"shin_{s}": 1}), ((x * 0.115, y + 0.014, -0.007), 0.072, 0.077, {f"shin_{s}": 1})], G, 12, caps=(False, False))


def elbows(m):
    for s, x in (("l", -1), ("r", 1)):
        m.box((x * 0.25, 1.13, 0.066), (0.07, 0.095, 0.03), PAD, bone=f"fore_{s}", bevel=0.012)


def carrier(m, col=V, mags=3, thick=1.0):
    """Plate carrier: plates, cummerbund, shoulder straps, magazines with flaps, webbing."""
    m.box((0, 1.3, -0.13), (0.285, 0.3, 0.05 * thick), col, bone="chest", bevel=0.013, top=(0.74, 0.9), shift=(0, 0.01)).box((0, 1.3, 0.128), (0.295, 0.32, 0.045 * thick), col, bone="chest", bevel=0.013, top=(0.78, 0.9), shift=(0, -0.008))
    for s in (-1, 1):
        m.box((s * 0.105, 1.462, 0.004), (0.056, 0.03, 0.2), col, bone="chest", bevel=0.009).box((s * 0.105, 1.44, -0.098), (0.05, 0.05, 0.036), col, bone="chest", bevel=0.008, r=(-28, 0, 0)).box((s * 0.105, 1.435, 0.1), (0.05, 0.06, 0.034), col, bone="chest", bevel=0.008, r=(24, 0, 0))
        m.box((s * 0.184, 1.225, 0), (0.026, 0.13, 0.19), col, bone="chest", bevel=0.01).box((s * 0.198, 1.225, 0), (0.008, 0.02, 0.17), G, bone="chest").box((s * 0.198, 1.265, 0), (0.008, 0.02, 0.17), G, bone="chest")
    for i in range(mags):
        x = (i - (mags - 1) / 2) * 0.084
        m.box((x, 1.2, -0.178), (0.074, 0.12, 0.042), col, bone="chest", bevel=0.008).box((x, 1.27, -0.175), (0.05, 0.04, 0.024), GUN, bone="chest", bevel=0.005).box((x, 1.245, -0.2), (0.022, 0.06, 0.008), G, bone="chest")
    for y in (1.335, 1.365):
        m.box((0, y, -0.158 - 0.01 * (thick - 1)), (0.225, 0.014, 0.008), G, bone="chest")


def radio(m, x=-0.118):
    m.box((x, 1.375, -0.168), (0.048, 0.1, 0.034), BLACK, bone="chest", bevel=0.006).cyl((x - 0.012, 1.42, -0.166), (x - 0.026, 1.575, -0.14), 0.004, BLACK, n=5, bone="chest").cyl((x + 0.02, 1.42, -0.165), (-0.06, 1.5, -0.085), 0.0035, BLACK, n=4, bone="chest")


def camera(m, x=0.07, y=1.395, z=-0.166):
    m.box((x, y, z), (0.052, 0.072, 0.024), GUN, bone="chest", bevel=0.005).cyl((x, y + 0.014, z - 0.01), (x, y + 0.014, z - 0.019), 0.013, LENS, n=10, bone="chest").box((x + 0.016, y - 0.02, z - 0.013), (0.008, 0.008, 0.004), "rubber:a03028", bone="chest")


def pack(m, col=V2, h=0.34):
    m.box((0, 1.3, 0.212), (0.255, h, 0.115), col, bone="chest", bevel=0.032, top=(0.85, 0.8), shift=(0, -0.006)).box((0, 1.24, 0.282), (0.19, 0.17, 0.045), col, bone="chest", bevel=0.016, top=(0.9, 0.8))
    for s in (-1, 1):
        m.box((s * 0.138, 1.24, 0.21), (0.035, 0.15, 0.08), col, bone="chest", bevel=0.012).box((s * 0.07, 1.33, 0.272), (0.016, 0.2, 0.01), G, bone="chest", r=(3, 0, 0))


def patches(m, col="cloth:8a8d86"):
    for x in (-1, 1):
        m.box((x * 0.272, 1.36, 0.012), (0.008, 0.055, 0.05), col, bone="arm_l" if x < 0 else "arm_r", r=(0, 0, x * 5))


# ---- Costumes. Same body and same hit shape for all of them ----

def rifleman(m):
    balaclava(m); goggles(m); helmet(m); headset(m); belt(m); knees(m); elbows(m); carrier(m); radio(m); camera(m); pack(m); patches(m)


def scout(m):
    """Bush hat, scarf, light chest rig, bed roll."""
    face(m)
    L, R = "cloth:6b6248", "cloth:857a5c"
    m.loft([((0, 1.705, 0.0), 0.15, 0.172, W(head=1)), ((0, 1.716, 0.0), 0.148, 0.17, W(head=1)), ((0, 1.726, 0.0), 0.09, 0.112, W(head=1))], U, 16)
    m.loft([((0, 1.715, 0.0), 0.086, 0.108, W(head=1)), ((0, 1.775, 0.002), 0.083, 0.103, W(head=1)), ((0, 1.805, 0.004), 0.072, 0.09, W(head=1)), ((0, 1.812, 0.004), 0.04, 0.05, W(head=1))], U, 14)
    m.loft([((0, 1.728, 0.0), 0.088, 0.11, W(head=1)), ((0, 1.744, 0.001), 0.087, 0.109, W(head=1))], L, 14, caps=(False, False))
    m.loft([((0, 1.475, 0.0), 0.115, 0.105, W(chest=1)), ((0, 1.505, -0.008), 0.108, 0.108, W(chest=0.6, neck=0.4)), ((0, 1.53, -0.01), 0.088, 0.094, W(neck=1)), ((0, 1.552, -0.012), 0.09, 0.096, W(neck=0.8, head=0.2)), ((0, 1.575, -0.01), 0.072, 0.082, W(neck=0.5, head=0.5))], R, 13)
    m.box((0.03, 1.42, -0.125), (0.1, 0.13, 0.022), R, bone="chest", bevel=0.008, r=(-6, 0, 8), top=(1.3, 1))
    belt(m, L)
    for s in (-1, 1):
        m.box((s * 0.1, 1.455, 0.004), (0.036, 0.022, 0.2), L, bone="chest", bevel=0.006).box((s * 0.1, 1.36, -0.124), (0.034, 0.17, 0.014), L, bone="chest", r=(-4, 0, 0)).box((s * 0.07, 1.34, 0.124), (0.034, 0.22, 0.014), L, bone="chest", r=(3, 0, s * 18))
    for i in range(4):
        x = (i - 1.5) * 0.074
        m.box((x, 1.215, -0.142 + abs(x) * 0.09), (0.066, 0.125, 0.044), L, bone="chest", bevel=0.009, r=(0, x * -90, 0)).box((x, 1.262, -0.15 + abs(x) * 0.09), (0.068, 0.04, 0.05), L, bone="chest", bevel=0.006, r=(0, x * -90, 0))
    m.box((0, 1.16, 0), (0.335, 0.03, 0.235), L, bone="spine", bevel=0.01)
    radio(m, 0.1)
    m.box((0, 1.28, 0.18), (0.21, 0.24, 0.085), L, bone="chest", bevel=0.026, top=(0.9, 0.85)).cyl((-0.16, 1.435, 0.185), (0.16, 1.435, 0.185), 0.052, R, n=10, bone="chest")
    for s in (-1, 1):
        m.cyl((s * 0.09, 1.435, 0.185), (s * 0.105, 1.435, 0.185), 0.055, G, n=10, bone="chest")
    camera(m, -0.07, 1.4, -0.142)
    for s, x in (("l", -1), ("r", 1)):
        m.loft([((x * 0.119, 0.225, 0.019), 0.06, 0.067, {f"shin_{s}": 1}), ((x * 0.119, 0.33, 0.02), 0.068, 0.078, {f"shin_{s}": 1})], R, 12, caps=(False, False))


def contractor(m):
    """Cap, sunglasses, beard, slim carrier over a shirt, sling bag."""
    T = "cloth:7c6c50"
    face(m, beard=True)
    m.loft([((0, 1.69, 0.004), 0.083, 0.103, W(head=1)), ((0, 1.735, 0.003), 0.084, 0.104, W(head=1)), ((0, 1.78, 0.005), 0.07, 0.088, W(head=1)), ((0, 1.804, 0.006), 0.035, 0.045, W(head=1))], T, 14)
    m.box((0, 1.7, -0.137), (0.136, 0.012, 0.09), T, bone="head", bevel=0.005, r=(-9, 0, 0)).box((0, 1.742, -0.101), (0.05, 0.03, 0.01), "cloth:8a8d86", bone="head", r=(8, 0, 0))
    for s in (-1, 1):
        m.box((s * 0.033, 1.666, -0.108), (0.052, 0.03, 0.012), LENS, bone="head", bevel=0.005, r=(0, s * -10, 0)).box((s * 0.072, 1.672, -0.05), (0.006, 0.008, 0.11), BLACK, bone="head", r=(0, s * 6, 0))
    headset(m)
    m.loft([((0, 1.652, 0.012), 0.098, 0.02, W(head=1), (0, 0, 0)), ((0, 1.66, 0.012), 0.098, 0.02, W(head=1))], BLACK, 8, caps=(False, False))
    belt(m, T)
    carrier(m, T, mags=3, thick=0.8)
    camera(m, 0.07, 1.4, -0.16)
    radio(m)
    # Strap across the chest, bag on the back
    m.box((0, 1.3, 0.175), (0.2, 0.24, 0.07), "cloth:33363a", bone="chest", bevel=0.024, r=(0, 0, 20)).box((0.02, 1.29, 0.212), (0.13, 0.12, 0.03), "cloth:33363a", bone="chest", bevel=0.01, r=(0, 0, 20))
    m.box((-0.24, 0.965, -0.02), (0.008, 0.02, 0.02), GUN, bone="hips")
    for y, x in ((1.0, -1), (1.0, 1)):
        m.box((x * 0.242, 0.955, -0.012), (0.05, 0.022, 0.056), BLACK if x < 0 else G, bone="fore_l" if x < 0 else "fore_r", bevel=0.006)


def breacher(m):
    """Heavy armour: full helmet with visor, collar, shoulder, arm and leg plates."""
    K, A = "cloth:33373a", "metal:3a3f42"
    balaclava(m, K); helmet(m, A)
    m.loft([((0, 1.7, 0.012), 0.113, 0.126, W(head=1)), ((0, 1.64, 0.03), 0.108, 0.108, W(head=1)), ((0, 1.6, 0.035), 0.098, 0.095, W(head=1))], A, 16, caps=(False, False))
    m.box((0, 1.652, -0.132), (0.16, 0.1, 0.014), LENS, bone="head", bevel=0.006, top=(1.1, 1), r=(-4, 0, 0)).box((0, 1.708, -0.134), (0.186, 0.022, 0.024), A, bone="head", bevel=0.006).box((0, 1.592, -0.126), (0.13, 0.03, 0.022), A, bone="head", bevel=0.007)
    for s in (-1, 1):
        m.box((s * 0.096, 1.65, -0.09), (0.014, 0.11, 0.085), A, bone="head", bevel=0.005, r=(0, s * -20, 0)).cyl((s * 0.106, 1.7, -0.03), (s * 0.122, 1.7, -0.03), 0.02, GUN, n=8, bone="head")
    m.loft([((0, 1.462, 0.004), 0.138, 0.122, W(chest=1)), ((0, 1.5, 0.002), 0.126, 0.118, W(chest=1)), ((0, 1.545, 0.0), 0.118, 0.113, W(chest=0.8, neck=0.2)), ((0, 1.548, 0.0), 0.1, 0.095, W(chest=0.8, neck=0.2))], K, 14, caps=(False, False))
    belt(m, K); carrier(m, K, mags=3, thick=1.5); elbows(m); radio(m, 0.112); camera(m, -0.07, 1.4, -0.172)
    m.box((0, 1.1, -0.128), (0.2, 0.13, 0.035), K, bone="spine", bevel=0.012).box((0, 0.895, -0.14), (0.16, 0.14, 0.028), K, bone="hips", bevel=0.012, top=(1.1, 1)).box((0, 1.34, -0.166), (0.2, 0.05, 0.01), "cloth:8a8d86", bone="chest")
    for s, x in (("l", -1), ("r", 1)):
        m.box((x * 0.236, 1.395, 0.01), (0.05, 0.14, 0.16), K, bone=f"arm_{s}", bevel=0.018, r=(0, 0, x * 12)).box((x * 0.264, 1.385, 0.01), (0.014, 0.1, 0.11), A, bone=f"arm_{s}", bevel=0.006, r=(0, 0, x * 12)).box((x * 0.268, 1.24, 0.016), (0.02, 0.1, 0.085), A, bone=f"arm_{s}", bevel=0.008)
        m.box((x * 0.278, 1.02, 0.006), (0.018, 0.13, 0.08), A, bone=f"fore_{s}", bevel=0.007)
        m.box((x * 0.118, 0.73, -0.092), (0.13, 0.2, 0.03), A, bone=f"thigh_{s}", bevel=0.012, top=(1.1, 1)).box((x * 0.118, 0.35, -0.066), (0.108, 0.22, 0.028), A, bone=f"shin_{s}", bevel=0.012, top=(1.08, 1.1), shift=(0, -0.01))
    knees(m, A)
    m.box((0, 1.29, 0.185), (0.2, 0.22, 0.07), K, bone="chest", bevel=0.02).cyl((-0.085, 1.16, 0.225), (-0.085, 1.43, 0.225), 0.03, "rubber:7a2f26", n=10, bone="chest")


def hazard(m):
    """Hooded suit with gas mask, filters, hoses and an air tank."""
    Y, K = "cloth:4a4f4d", "cloth:2b2e2f"
    m.loft([((0, 1.49, 0.0), 0.068, 0.068, W(neck=1)), ((0, 1.56, -0.006), 0.064, 0.07, W(neck=0.5, head=0.5)), ((0, 1.61, -0.019), 0.07, 0.092, W(head=1)), ((0, 1.66, -0.014), 0.074, 0.098, W(head=1)), ((0, 1.71, -0.01), 0.07, 0.092, W(head=1))], BLACK, 12)
    for s in (-1, 1):
        m.cyl((s * 0.036, 1.668, -0.098), (s * 0.04, 1.67, -0.124), 0.03, BLACK, n=12, bone="head").cyl((s * 0.04, 1.67, -0.12), (s * 0.0405, 1.67, -0.128), 0.0245, LENS, n=12, bone="head")
        m.cyl((s * 0.052, 1.6, -0.092), (s * 0.088, 1.585, -0.126), 0.027, "metal:5c6456", n=10, bone="head").cyl((s * 0.05, 1.6, -0.09), (s * 0.06, 1.597, -0.1), 0.031, GUN, n=10, bone="head")
    m.cyl((0, 1.602, -0.1), (0, 1.596, -0.134), 0.026, GUN, n=10, bone="head")
    # Hood, open at the front
    m.loft([((0, 1.47, 0.008), 0.15, 0.115, W(chest=1)), ((0, 1.51, 0.012), 0.118, 0.106, W(chest=0.6, neck=0.4)), ((0, 1.56, 0.022), 0.092, 0.092, W(neck=0.6, head=0.4)), ((0, 1.62, 0.024), 0.093, 0.1, W(head=1), (-8, 0, 0)), ((0, 1.69, 0.016), 0.097, 0.114, W(head=1), (-8, 0, 0)), ((0, 1.745, 0.006), 0.09, 0.114, W(head=1)), ((0, 1.79, 0.008), 0.068, 0.088, W(head=1)), ((0, 1.81, 0.01), 0.034, 0.044, W(head=1))], U, 14)
    m.box((0, 1.728, -0.108), (0.13, 0.03, 0.03), U, bone="head", bevel=0.01)
    for s in (-1, 1):
        m.box((s * 0.079, 1.66, -0.072), (0.022, 0.13, 0.05), U, bone="head", bevel=0.009, r=(0, s * 18, s * 3))
    belt(m, K); knees(m, BLACK); radio(m, 0.112)
    for s in (-1, 1):
        m.box((s * 0.095, 1.455, 0.004), (0.044, 0.026, 0.22), K, bone="chest", bevel=0.008).box((s * 0.095, 1.34, -0.126), (0.042, 0.22, 0.02), K, bone="chest", bevel=0.005, r=(-3, 0, 0))
    m.box((0, 1.24, -0.142), (0.25, 0.12, 0.05), K, bone="chest", bevel=0.014).box((-0.062, 1.24, -0.172), (0.085, 0.09, 0.026), Y, bone="chest", bevel=0.008).box((0.055, 1.24, -0.172), (0.095, 0.08, 0.024), GUN, bone="chest", bevel=0.005)
    m.cyl((0.032, 1.25, -0.184), (0.032, 1.25, -0.188), 0.016, "rubber:a8a69a", n=10, bone="chest").box((0.078, 1.255, -0.185), (0.02, 0.01, 0.005), "rubber:a03028", bone="chest")
    pts = [(-0.02, 1.58, -0.125), (-0.05, 1.5, -0.17), (-0.075, 1.4, -0.175), (-0.07, 1.29, -0.168)]
    for i, (p, q) in enumerate(zip(pts, pts[1:])):
        m.cyl(p, q, 0.0135, BLACK, n=8, bone="head" if i == 0 else "chest")
    for s in (-1, 1):
        m.cyl((s * 0.058, 1.14, 0.19), (s * 0.058, 1.41, 0.19), 0.054, "metal:7d7a4c" if s < 0 else "metal:5c6456", n=12, bone="chest").cyl((s * 0.058, 1.41, 0.19), (s * 0.058, 1.45, 0.19), 0.05, GUN, r1=0.018, n=12, bone="chest")
    m.box((0, 1.34, 0.195), (0.24, 0.03, 0.125), K, bone="chest", bevel=0.006).box((0, 1.2, 0.195), (0.24, 0.03, 0.125), K, bone="chest", bevel=0.006).box((0, 1.27, 0.135), (0.22, 0.28, 0.02), K, bone="chest", bevel=0.006)
    for s, x in (("l", -1), ("r", 1)):
        m.loft([((x * 0.243, 0.9, -0.012), 0.046, 0.05, {f"fore_{s}": 1}), ((x * 0.241, 1.0, 0.0), 0.05, 0.054, {f"fore_{s}": 1})], BLACK, 10, caps=(True, False)).loft([((x * 0.12, 0.17, 0.02), 0.058, 0.066, {f"shin_{s}": 1}), ((x * 0.118, 0.34, 0.019), 0.071, 0.081, {f"shin_{s}": 1})], BLACK, 12, caps=(True, False))


def marksman(m):
    """Hood and cape covered with strips of cloth and net."""
    import random
    rnd = random.Random(7)
    D, L = "cloth:4b4a33", "cloth:6a6544"
    balaclava(m, D)
    m.loft([((0, 1.46, 0.02), 0.2, 0.15, W(chest=1)), ((0, 1.51, 0.02), 0.135, 0.122, W(chest=0.7, neck=0.3)), ((0, 1.57, 0.028), 0.1, 0.1, W(neck=0.6, head=0.4)), ((0, 1.63, 0.03), 0.101, 0.108, W(head=1), (-8, 0, 0)), ((0, 1.7, 0.02), 0.103, 0.12, W(head=1), (-8, 0, 0)), ((0, 1.755, 0.008), 0.095, 0.12, W(head=1)), ((0, 1.8, 0.01), 0.07, 0.092, W(head=1)), ((0, 1.822, 0.012), 0.035, 0.046, W(head=1))], U, 14)
    m.box((0, 1.737, -0.118), (0.15, 0.03, 0.04), U, bone="head", bevel=0.01)
    # Cape over the back and the shoulders
    m.loft([((0, 1.05, 0.05), 0.205, 0.16, W(spine=0.7, hips=0.3)), ((0, 1.2, 0.05), 0.212, 0.155, W(spine=0.6, chest=0.4)), ((0, 1.34, 0.045), 0.218, 0.15, W(chest=1)), ((0, 1.44, 0.03), 0.2, 0.135, W(chest=1)), ((0, 1.485, 0.02), 0.15, 0.115, W(chest=1))], U, 14, caps=(False, True))
    for s, x in (("l", -1), ("r", 1)):
        m.loft([((x * 0.2, 1.45, 0.01), 0.07, 0.088, {f"arm_{s}": 0.6, "chest": 0.4}), ((x * 0.222, 1.38, 0.012), 0.07, 0.082, {f"arm_{s}": 1}), ((x * 0.228, 1.25, 0.016), 0.068, 0.074, {f"arm_{s}": 1})], U, 10, caps=(True, False))

    def strip(x, y, z, yaw, size, bone, tilt=14):
        m.box((x, y, z), (size * 0.34, size, 0.007), rnd.choice((D, L, U, U)), bone=bone, r=rot((0, yaw, 0)) @ rot((-tilt + rnd.uniform(-9, 9), 0, rnd.uniform(-22, 22))), top=(0.55, 1))
    for row, (y, rx, rz, cz, b) in enumerate(((1.06, 0.208, 0.163, 0.05, "spine"), (1.16, 0.216, 0.162, 0.05, "spine"), (1.27, 0.22, 0.158, 0.047, "chest"), (1.38, 0.216, 0.15, 0.04, "chest"))):
        for i in range(11):
            a = math.radians(-20 + i * 22 + 11 * (row % 2))
            strip(math.cos(a) * rx, y, cz + math.sin(a) * rz, 90 - math.degrees(a), rnd.uniform(0.09, 0.14), b)
    for row, (y, rx, rz) in enumerate(((1.62, 0.106, 0.115), (1.7, 0.109, 0.126), (1.77, 0.094, 0.115))):
        for i in range(8):
            a = math.radians(-12 + i * 29 + 12 * (row % 2))
            strip(math.cos(a) * rx, y, 0.022 + math.sin(a) * rz, 90 - math.degrees(a), rnd.uniform(0.06, 0.095), "head")
    for s, x in (("l", -1), ("r", 1)):
        for i in range(7):
            a = math.radians(-70 + i * 28 if x > 0 else 110 + i * 28)
            strip(x * 0.225 + math.cos(a) * 0.072, 1.36 - 0.05 * (i % 3), 0.014 + math.sin(a) * 0.082, 90 - math.degrees(a), rnd.uniform(0.07, 0.11), f"arm_{s}")
        for i in range(5):
            a = math.radians(-60 + i * 36 if x > 0 else 96 + i * 36)
            strip(x * 0.112 + math.cos(a) * 0.088, 0.72 - 0.07 * (i % 2), math.sin(a) * 0.1, 90 - math.degrees(a), rnd.uniform(0.08, 0.12), f"thigh_{s}")
    belt(m, D); knees(m, D)
    for i in range(3):
        m.box(((i - 1) * 0.082, 1.2, -0.142), (0.07, 0.12, 0.042), D, bone="chest", bevel=0.009)
    for s in (-1, 1):
        m.box((s * 0.09, 1.34, -0.126), (0.036, 0.2, 0.014), D, bone="chest", r=(-4, 0, 0))
    camera(m, 0.05, 1.4, -0.13)


COSTUMES = [rifleman, scout, contractor, breacher, hazard, marksman]


def shade(ob, others):
    """Soft contact shadow per vertex: pouches, collars and helmets darken what lies below them."""
    import random
    from mathutils.bvhtree import BVHTree
    rnd = random.Random(3)
    dirs = []
    while len(dirs) < 48:
        v = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))
        if 0.1 < v.length < 1:
            dirs.append(v.normalized())
    vs, fs = [], []
    for o in {ob, *others}:
        n = len(vs)
        vs += [v.co.copy() for v in o.data.vertices]
        fs += [[n + i for i in p.vertices] for p in o.data.polygons]
    tree = BVHTree.FromPolygons(vs, fs)
    attr = ob.data.color_attributes.new("ao", "FLOAT_COLOR", "POINT")
    for v in ob.data.vertices:
        hit = tot = 0.0
        for d in dirs:
            k = d.dot(v.normal)
            if k < 0.08:
                continue
            tot += k
            h = tree.ray_cast(v.co + v.normal * 0.004 + d * 0.002, d, 0.22)
            if h[0]:
                hit += k * (1 - h[3] / 0.22) ** 0.5
        a = 1 - 0.8 * (hit / tot if tot else 0)
        attr.data[v.index].color = (a, a, a, 1)
    ob.data.color_attributes.active_color = attr


def rig(meshes):
    ad = bpy.data.armatures.new("rig")
    ob = bpy.data.objects.new("rig", ad)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    for n, (h, t, p) in J.items():
        b = ad.edit_bones.new(n)
        b.head, b.tail = to_b(h), to_b(t)
        if p:
            b.parent = ad.edit_bones[p]
    bpy.ops.object.mode_set(mode="OBJECT")
    for mesh in meshes:
        mesh.parent = ob
        mesh.modifiers.new("rig", "ARMATURE").object = ob
    return ob


# Game space -> Blender space as a matrix, to turn game-axis rotations into bone rotations
C = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))


class Animator:
    """Poses are {bone: (rx, ry, rz)} in degrees around the game axes, relative to the parent. +rx swings a hanging limb forward."""

    def __init__(self, arm):
        self.arm = arm
        self.actions = []
        for pb in arm.pose.bones:
            pb.rotation_mode = "QUATERNION"

    def apply(self, pose, hips=(0, 0, 0), ground=True):
        for pb in self.arm.pose.bones:
            M = pb.bone.matrix_local.to_3x3()
            q = pose.get(pb.name, (0, 0, 0))
            R = C @ (q if isinstance(q, Matrix) else rot(q)) @ C.inverted()
            pb.rotation_quaternion = (M.inverted() @ R @ M).to_quaternion()
            pb.location = (0, 0, 0)
        hb = self.arm.pose.bones["hips"]
        off = Vector(hips)
        if ground:
            # Plant the lower foot on the floor whatever the leg angles are
            bpy.context.view_layer.update()
            low = 9
            for s in "lr":
                f = self.arm.pose.bones[f"foot_{s}"]
                low = min(low, f.head.z - 0.09, f.tail.z - 0.02)
            off.y += -low
        hb.location = hb.bone.matrix_local.to_3x3().inverted() @ to_b(off)

    def action(self, name, frames, fn, step=2, ground=True):
        a = bpy.data.actions.new(name)
        self.arm.animation_data_create()
        self.arm.animation_data.action = a
        for f in range(0, frames + 1, step):
            r = fn(f / frames)
            pose, hips = r if isinstance(r, tuple) else (r, (0, 0, 0))
            self.apply(pose, hips, ground)
            for pb in self.arm.pose.bones:
                pb.keyframe_insert("rotation_quaternion", frame=f)
            self.arm.pose.bones["hips"].keyframe_insert("location", frame=f)
        a.use_fake_user = True
        self.actions.append(a)


def basis(d, f):
    """Right-handed frame with y against `d` and z away from `f`."""
    y = -d.normalized()
    z = -(f - y * f.dot(y)).normalized()
    x = y.cross(z)
    return Matrix((x, y, z)).transposed()


def legs(pose, hips, feet):
    """Inverse kinematics: puts each ankle where it has to be. feet = {side: (ankle, pitch, yaw)}, ankles in the space of the body."""
    Rh, hh = rot(pose.get("hips", (0, 0, 0))), Vector(J["hips"][0])
    for s, (ankle, pitch, yaw) in feet.items():
        j0, j1, j2 = (Vector(J[n][0]) for n in (f"thigh_{s}", f"shin_{s}", f"foot_{s}"))
        o, l1, l2 = hh + Vector(hips) + Rh @ (j0 - hh), (j1 - j0).length, (j2 - j1).length
        to = Vector(ankle) - o
        d = min(to.length, (l1 + l2) * 0.998)
        legs.stretch = max(legs.stretch, to.length / (l1 + l2))
        to.normalize()
        F = rot((0, yaw * 0.6, 0)) @ Vector((0, 0, -1))
        pole = (F - to * F.dot(to)).normalized()
        c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)
        knee = o + to * l1 * c + pole * l1 * math.sqrt(max(0, 1 - c * c))
        end = o + to * d
        rest = Vector((0, 0, -1))
        Rt = basis(knee - o, F) @ basis(j1 - j0, rest).inverted()
        Rs = basis(end - knee, F if (end - knee).normalized().z < 0.95 else Vector((0, -1, 0))) @ basis(j2 - j1, rest).inverted()
        # A shin that points straight back would flip its frame: turn it from the thigh instead
        Rs = (Rt @ (j2 - j1)).rotation_difference(end - knee).to_matrix() @ Rt
        pose[f"thigh_{s}"], pose[f"shin_{s}"], pose[f"foot_{s}"] = Rh.inverted() @ Rt, Rt.inverted() @ Rs, Rs.inverted() @ rot((pitch, yaw, 0))
    return pose, hips


legs.stretch = 0.0
ANKLE = 0.09


def gait(u, *, stride, stance, drop, bob, lift, strike, push, lean, twist, roll, sway, width, toes=6, ahead=0.0, run=False, hipz=0.0, curl=0.0, late=0.75):
    """One cycle of walking or running. The foot on the ground moves back exactly as fast as the body moves forward."""
    tau, D = math.tau, stride * stance
    mid = math.cos(tau * (u - stance / 2))  # 1 = middle of the left step, -1 = of the right one
    bounce = math.cos(2 * tau * (u - stance / 2)) * bob
    pelvis = (lean * 0.25, -twist * math.cos(tau * u), -roll * mid)
    hips = (-sway * mid, -drop + (-bounce if run else bounce), hipz)
    pose = {"hips": pelvis, "spine": (lean * 0.35, twist * 0.9 * math.cos(tau * u), roll * 0.9 * mid), "chest": (lean * 0.4 + 1.2 * math.cos(2 * tau * u), twist * 0.9 * math.cos(tau * u), roll * 0.5 * mid), "neck": (-lean * 0.75, -twist * 0.7 * math.cos(tau * u), -roll * 0.5 * mid), "arm_l": (30, 0, 0), "arm_r": (30, 0, 0), "fore_l": (60, 0, 0), "fore_r": (60, 0, 0)}

    def ground(k):
        """Ankle and pitch while the foot carries weight, k from touch-down to lift-off."""
        z = -D / 2 - ahead + D * k
        if k < 0.18:
            a = strike * (1 - k / 0.18)
            piv = Vector((0, -ANKLE, 0.07))  # rolls over the heel, or lands on the ball with a negative strike
            if strike < 0:
                piv = Vector((0, -ANKLE, -0.12))
        else:
            q = max(0.0, (k - 0.5) / 0.5)
            a, piv = -push * q * q * (3 - 2 * q), Vector((0, -ANKLE, -0.12))
        v = piv - rot((a, 0, 0)) @ piv
        return Vector((0, ANKLE + v.y, z + v.z)), a
    feet = {}
    for s, x, p in (("l", -1, u), ("r", 1, u + 0.5)):
        p %= 1
        if p < stance:
            at, a = ground(p / stance)
        else:
            w = (p - stance) / (1 - stance)
            (p0, a0), (p1, a1) = ground(1), ground(0)
            g = D / stance * (1 - stance)  # leaves and meets the ground at ground speed
            h00, h10, h01, h11 = 2 * w ** 3 - 3 * w * w + 1, w ** 3 - 2 * w * w + w, -2 * w ** 3 + 3 * w * w, w ** 3 - w * w
            z = h00 * p0.z + h10 * g + h01 * p1.z + h11 * g
            at = Vector((0, p0.y + (p1.y - p0.y) * w + lift * math.sin(math.pi * w ** late) ** 1.2, z))
            e = w * w * (3 - 2 * w)
            a = a0 + (a1 - a0) * e - curl * math.sin(math.pi * w) * (1 - w)
        at.x = x * width
        feet[s] = (at, a, -x * toes)
    return legs(pose, hips, feet)


def key(frames, t):
    """Smoothly interpolated pose list [(time, pose, hips)]."""
    for (t0, a, ha), (t1, b, hb) in zip(frames, frames[1:]):
        if t <= t1:
            k = (t - t0) / (t1 - t0)
            k = k * k * (3 - 2 * k)
            z = (0, 0, 0)
            return {n: tuple(u + (v - u) * k for u, v in zip(a.get(n, z), b.get(n, z))) for n in set(a) | set(b)}, tuple(u + (v - u) * k for u, v in zip(ha, hb))
    return frames[-1][1], frames[-1][2]


# Frames at 24 per second, then the shape. Names, strides and order match apps/web/src/animation/Operator.ts
GAITS = dict(
    walk=(22, dict(stride=1.5, stance=0.61, drop=0.062, bob=0.018, lift=0.07, strike=17, push=42, lean=-5, twist=5, roll=3, sway=0.022, width=0.095, ahead=0.02, curl=14)),
    jog=(17, dict(stride=2.15, stance=0.4, drop=0.1, bob=0.03, lift=0.2, strike=8, push=46, lean=-10, twist=7, roll=3.5, sway=0.014, width=0.075, run=True, ahead=-0.02, curl=34)),
    run=(15, dict(stride=2.68, stance=0.34, drop=0.115, bob=0.038, lift=0.32, strike=4, push=50, lean=-14, twist=9, roll=4, sway=0.01, width=0.065, run=True, ahead=-0.03, curl=46, late=0.7)),
    sprint=(13, dict(stride=3.14, stance=0.28, drop=0.115, bob=0.042, lift=0.44, strike=-10, push=54, lean=-22, twist=12, roll=4, sway=0.008, width=0.055, run=True, ahead=-0.05, curl=58, late=0.66)),
    crouch_walk=(19, dict(stride=1.3, stance=0.62, drop=0.34, bob=0.012, lift=0.09, strike=10, push=34, lean=-30, twist=5, roll=2.5, sway=0.02, width=0.12, hipz=0.05, ahead=0.03, curl=10)),
)


def animate(arm):
    A, tau = Animator(arm), math.tau
    stand = {"thigh_l": (12, 0, -4), "shin_l": (-16, 0, 0), "foot_l": (4, 8, 4), "thigh_r": (-10, 0, 5), "shin_r": (-10, 0, 0), "foot_r": (20, -14, -4), "spine": (-4, -8, 0), "chest": (-4, -8, 0), "neck": (6, 12, 0), "arm_l": (40, 0, 0), "arm_r": (30, 0, 0), "fore_l": (60, 0, 0), "fore_r": (70, 0, 0)}

    def breathe(base, amp=1.2):
        def f(t):
            p = dict(base)
            for n, k in (("chest", 1), ("spine", 0.5)):
                x = p.get(n, (0, 0, 0))
                p[n] = (x[0] + amp * k * math.sin(t * tau), x[1], x[2])
            return p
        return f

    def idle(t):
        # Weight moves slowly from one leg to the other, the feet stay where they are
        a, c = math.sin(t * tau), math.sin(2 * t * tau)
        p = {**stand, "hips": (0, -8 + 0.8 * a, 1.0 * a), "spine": (-4 + 0.5 * c, -5, -0.7 * a), "chest": (-4 + 1.2 * c, -5, -0.3 * a), "neck": (6 - 0.9 * c, 14 - 0.8 * a, 0)}
        return legs(p, (0.012 * a, -0.035 + 0.003 * c, 0), {"l": (Vector((-0.135, ANKLE, -0.14)), 0, 8), "r": (Vector((0.15, ANKLE, 0.15)), 0, -22)})
    A.action("idle", 96, idle, 6, False)
    for n, (frames, k) in GAITS.items():
        A.action(n, frames, lambda t, k=k: gait(t, **k), 1, False)
        print(f"gait {n}: {k['stride'] / (frames / 24):.2f} m/s, longest leg {legs.stretch:.3f}")
        legs.stretch = 0
    crouch = {**stand, "thigh_l": (92, 0, -6), "shin_l": (-104, 0, 0), "foot_l": (12, 6, 0), "thigh_r": (18, 0, 10), "shin_r": (-112, 0, 0), "foot_r": (52, 0, 0), "spine": (-12, -6, 0), "chest": (-10, -8, 0), "neck": (18, 12, 0)}
    A.action("crouch_idle", 90, breathe(crouch, 0.8), 6)
    prone = {"hips": (-86, 0, 0), "spine": (6, 0, 0), "chest": (12, 0, 0), "neck": (34, 0, 0), "head": (26, 0, 0), "thigh_l": (-4, 0, -14), "thigh_r": (-4, 0, 14), "shin_l": (-6, 0, 0), "shin_r": (-6, 0, 0), "foot_l": (-55, 0, 0), "foot_r": (-55, 0, 0), "arm_l": (110, 0, -20), "arm_r": (100, 0, 24), "fore_l": (70, 0, 0), "fore_r": (80, 0, 0)}
    PH = (0, -0.83, 0.12)
    A.action("prone_idle", 90, lambda t: (breathe(prone, 0.6)(t), PH), 6, False)

    def crawl(t):
        s = math.sin(t * tau)
        p = dict(prone)
        p["hips"] = (-86, 0, 7 * s)
        for n, k in (("l", max(0, s)), ("r", max(0, -s))):
            x = -1 if n == "l" else 1
            p[f"thigh_{n}"] = (-4 + 26 * k, 0, x * (14 + 44 * k))
            p[f"shin_{n}"] = (-6 - 62 * k, 0, 0)
        return p, PH
    A.action("prone_crawl", 40, crawl, 4, False)
    air = {**stand, "thigh_l": (48, 0, -4), "shin_l": (-72, 0, 0), "foot_l": (-20, 0, 0), "thigh_r": (4, 0, 5), "shin_r": (-48, 0, 0), "foot_r": (-28, 0, 0), "spine": (-8, 0, 0)}
    A.action("jump", 20, lambda t: (key([(0, {**stand, "thigh_l": (40, 0, 0), "shin_l": (-70, 0, 0), "thigh_r": (30, 0, 0), "shin_r": (-70, 0, 0)}, (0, 0, 0)), (0.4, air, (0, 0.05, 0)), (1, air, (0, 0.05, 0))], t)), 2, False)
    A.action("land", 14, lambda t: key([(0, {**stand, "thigh_l": (62, 0, -5), "shin_l": (-88, 0, 0), "foot_l": (26, 0, 0), "thigh_r": (44, 0, 6), "shin_r": (-86, 0, 0), "foot_r": (40, 0, 0), "spine": (-16, 0, 0)}, (0, 0, 0)), (1, stand, (0, 0, 0))], t)[0])

    # Falling: legs search for the ground
    def fall(t):
        s = math.sin(t * tau)
        return {**air, "thigh_l": (36 + 9 * s, 0, -6), "shin_l": (-52 - 8 * s, 0, 0), "thigh_r": (12 - 9 * s, 0, 8), "shin_r": (-44 + 8 * s, 0, 0), "spine": (-5, 0, 2 * s)}, (0, 0.05, 0)
    A.action("fall", 24, fall, 2, False)
    low = {**stand, "thigh_l": (96, 0, -8), "shin_l": (-118, 0, 0), "foot_l": (24, 0, 0), "thigh_r": (62, 0, 12), "shin_r": (-124, 0, 0), "foot_r": (60, 0, 0), "spine": (-24, 0, 0), "chest": (-16, -6, 0), "neck": (26, 6, 0)}
    A.action("land_hard", 22, lambda t: key([(0, {**stand, "thigh_l": (50, 0, -5), "shin_l": (-70, 0, 0), "foot_l": (20, 0, 0), "thigh_r": (36, 0, 6), "shin_r": (-70, 0, 0), "foot_r": (34, 0, 0)}, (0, 0, 0)), (0.28, low, (0, 0, 0)), (0.45, low, (0, 0, 0)), (1, stand, (0, 0, 0))], t)[0])

    # Turning on the spot: short steps
    def step(t):
        p = dict(stand)
        for s, q in (("l", t * tau), ("r", t * tau + math.pi)):
            up, (a, b, c), (k, _, _), f = max(0.0, math.sin(q)), stand[f"thigh_{s}"], stand[f"shin_{s}"], stand[f"foot_{s}"]
            p[f"thigh_{s}"] = (a + 20 * up, b, c)
            p[f"shin_{s}"] = (k - 38 * up, 0, 0)
            p[f"foot_{s}"] = (f[0] + 12 * up, f[1], f[2])
        return p
    A.action("step", 18, step)

    # Sliding on the right hip: left leg ahead, right leg folded below
    def slide(t):
        s, c = math.sin(t * tau), math.cos(t * tau * 2)
        return {"hips": (20 + s, 10, 5), "spine": (-7, -5, -3 + s), "chest": (-9 + 0.8 * c, -6, -2), "neck": (2, 6, 0), "thigh_l": (65 + 1.5 * s, 0, -5), "shin_l": (-12 - 2 * c, 0, 0), "foot_l": (4, 0, 0), "thigh_r": (71, 0, 26), "shin_r": (-128, 0, 0), "foot_r": (-14, 0, 0), "arm_l": (40, 0, 0), "arm_r": (30, 0, 0), "fore_l": (60, 0, 0), "fore_r": (70, 0, 0)}, (0.02, -0.66 + 0.006 * c, 0.1)
    A.action("slide", 24, slide, 2, False)

    limp = {"arm_l": (20, 0, -58), "arm_r": (-10, 0, 74), "fore_l": (34, 0, 0), "fore_r": (22, 0, 0)}
    buckle = {**stand, "thigh_l": (50, 0, -8), "shin_l": (-84, 0, 0), "thigh_r": (28, 0, 12), "shin_r": (-92, 0, 0), "spine": (8, 0, 6), "chest": (6, 0, 8), "neck": (-14, 0, 10), "arm_l": (20, 0, -30), "arm_r": (10, 0, 34), "fore_l": (40, 0, 0), "fore_r": (30, 0, 0)}
    back = {"hips": (88, 0, 0), "spine": (-6, 4, 0), "chest": (4, 6, 0), "neck": (-6, 30, 0), "thigh_l": (22, 0, -16), "shin_l": (-40, 0, 0), "thigh_r": (2, 0, 14), "shin_r": (-6, 0, 0), "foot_l": (-20, 0, 0), "foot_r": (-24, 0, 0), **limp}
    A.action("death_back", 40, lambda t: key([(0, stand, (0, 0, 0)), (0.28, buckle, (0, -0.26, 0.1)), (0.62, {**back, "hips": (70, 0, 6)}, (0, -0.72, 0.42)), (0.78, back, (0, -0.81, 0.5)), (0.87, {**back, "chest": (-2, 6, 0)}, (0, -0.79, 0.51)), (1, back, (0, -0.815, 0.51))], t), 2, False)
    front = {"hips": (-88, 0, 10), "spine": (4, 0, 0), "chest": (4, 0, -6), "neck": (10, 44, 0), "thigh_l": (2, 0, -10), "shin_l": (-14, 0, 0), "thigh_r": (24, 0, 22), "shin_r": (-52, 0, 0), "foot_l": (-55, 0, 0), "foot_r": (-40, 0, 0), "arm_l": (120, 0, -40), "arm_r": (30, 0, 50), "fore_l": (40, 0, 0), "fore_r": (60, 0, 0)}
    A.action("death_front", 40, lambda t: key([(0, stand, (0, 0, 0)), (0.32, {**buckle, "spine": (-14, 0, -6), "chest": (-14, 0, -6)}, (0, -0.4, -0.05)), (0.66, {**front, "hips": (-74, 0, 6)}, (0, -0.74, -0.34)), (0.8, front, (0, -0.83, -0.4)), (1, front, (0, -0.84, -0.4))], t), 2, False)
    A.apply({}, ground=False)
    arm.animation_data.action = None


def build():
    reset()
    base = body()
    sets = []
    for i, fn in enumerate(COSTUMES):
        m = Mesh(3)
        fn(m)
        sets.append(m.build(f"c{i}", smooth=50))
    for o in sets:
        shade(o, [base, o])
    shade(base, [base])
    for o in [base, *sets]:
        o.data.calc_loop_triangles()
        print(o.name, len(o.data.loop_triangles), "triangles", len(o.data.materials), "materials")
    arm = rig([base, *sets])
    animate(arm)
    check(4600)
    export("operator", anim=True, export_vertex_color="ACTIVE")


if __name__ == "__main__":
    build()
