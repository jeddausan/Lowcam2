"""Operator: one skinned mesh, 17 bones, all locomotion and death animations. Faces -Z."""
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
U, V, G, B, H = "cloth:5a6150:uniform", "cloth:3d4238", "cloth:2f322d", "rubber:55504a", "metal:474d40"


def body():
    m = Mesh(3)
    W = lambda **k: k
    m.loft([((0, 0.84, 0.0), 0.15, 0.115, W(hips=1)), ((0, 0.93, 0.0), 0.178, 0.13, W(hips=1)), ((0, 1.03, 0), 0.17, 0.118, W(hips=0.7, spine=0.3)), ((0, 1.14, 0), 0.165, 0.112, W(spine=0.8, hips=0.2)), ((0, 1.26, 0.0), 0.185, 0.122, W(chest=0.6, spine=0.4)),
            ((0, 1.38, 0.0), 0.2, 0.125, W(chest=1)), ((0, 1.46, 0.005), 0.165, 0.095, W(chest=1)), ((0, 1.51, 0.0), 0.075, 0.07, W(chest=0.6, neck=0.4))], U, 10)
    m.loft([((0, 1.48, 0.0), 0.066, 0.066, W(neck=1)), ((0, 1.58, -0.008), 0.06, 0.066, W(neck=0.5, head=0.5))], G, 8)
    # Head with balaclava, eye slot, goggles, helmet and headset
    m.loft([((0, 1.55, -0.015), 0.05, 0.062, W(head=1)), ((0, 1.585, -0.022), 0.07, 0.088, W(head=1)), ((0, 1.65, -0.015), 0.077, 0.1, W(head=1)), ((0, 1.71, -0.01), 0.078, 0.1, W(head=1)), ((0, 1.77, 0), 0.05, 0.065, W(head=1))], G, 10)
    m.box((0, 1.662, -0.103), (0.118, 0.034, 0.022), "cloth:b58d6e", bone="head", bevel=0.004)
    m.box((0, 1.668, -0.114), (0.13, 0.042, 0.024), "glass:1a2226:lens", bone="head", bevel=0.008)
    m.loft([((0, 1.685, 0.004), 0.108, 0.132, W(head=1)), ((0, 1.73, 0.004), 0.107, 0.13, W(head=1)), ((0, 1.785, 0.006), 0.085, 0.105, W(head=1)), ((0, 1.815, 0.01), 0.04, 0.052, W(head=1))], H, 10)
    m.box((0, 1.715, -0.128), (0.05, 0.036, 0.02), "metal:22262a:gun", bone="head").box((0, 1.7, 0.128), (0.07, 0.05, 0.028), V, bone="head")
    for s in (-1, 1):
        m.box((s * 0.092, 1.652, 0.008), (0.034, 0.075, 0.062), "rubber:7a7d78", bone="head", bevel=0.01).box((s * 0.108, 1.725, 0.0), (0.012, 0.022, 0.12), "metal:22262a:gun", bone="head")
    # Plate carrier, pouches, belt, radio, pack
    m.box((0, 1.3, -0.128), (0.29, 0.3, 0.06), V, bone="chest", bevel=0.014, top=(0.8, 0.9)).box((0, 1.3, 0.13), (0.3, 0.32, 0.055), V, bone="chest", bevel=0.014, top=(0.82, 0.9))
    for s in (-1, 1):
        m.box((s * 0.115, 1.465, 0.0), (0.06, 0.035, 0.25), V, bone="chest", bevel=0.008).box((s * 0.186, 1.24, 0), (0.035, 0.15, 0.2), V, bone="chest", bevel=0.008)
    for x in (-0.088, 0, 0.088):
        m.box((x, 1.215, -0.178), (0.074, 0.135, 0.044), V, bone="chest", bevel=0.007).box((x, 1.268, -0.182), (0.076, 0.03, 0.05), G, bone="chest")
    m.box((-0.12, 1.39, -0.165), (0.05, 0.11, 0.035), "rubber:55504a", bone="chest", bevel=0.005).cyl((-0.135, 1.44, -0.16), (-0.15, 1.6, -0.13), 0.004, "rubber:55504a", n=5, bone="chest")
    m.box((0.075, 1.385, -0.168), (0.055, 0.075, 0.024), "metal:22262a:gun", bone="chest", bevel=0.004).cyl((0.075, 1.4, -0.18), (0.075, 1.4, -0.188), 0.013, "glass:1a2226:lens", n=8, bone="chest")
    m.box((0, 1.3, 0.205), (0.26, 0.36, 0.12), "cloth:4c5344", bone="chest", bevel=0.03).box((0, 1.24, 0.275), (0.2, 0.18, 0.045), "cloth:4c5344", bone="chest", bevel=0.015)
    m.loft([((0, 0.965, 0), 0.186, 0.138, W(hips=1)), ((0, 1.015, 0), 0.184, 0.134, W(hips=1))], G, 10)
    m.box((-0.19, 0.96, 0.02), (0.05, 0.12, 0.11), V, bone="hips", bevel=0.01).box((0.08, 0.97, 0.145), (0.13, 0.11, 0.05), V, bone="hips", bevel=0.01).box((-0.08, 0.975, 0.14), (0.1, 0.09, 0.04), V, bone="hips", bevel=0.01)
    for s, x in (("l", -1), ("r", 1)):
        a, f, h, t, k, ft = f"arm_{s}", f"fore_{s}", f"hand_{s}", f"thigh_{s}", f"shin_{s}", f"foot_{s}"
        m.loft([((x * 0.15, 1.455, 0.005), 0.05, 0.07, {"chest": 0.7, a: 0.3}), ((x * 0.205, 1.42, 0.01), 0.062, 0.076, {a: 0.75, "chest": 0.25}), ((x * 0.215, 1.31, 0.014), 0.057, 0.064, {a: 1}), ((x * 0.23, 1.19, 0.018), 0.05, 0.056, {a: 0.9, f: 0.1}),
                ((x * 0.235, 1.14, 0.02), 0.048, 0.054, {a: 0.5, f: 0.5}), ((x * 0.238, 1.09, 0.012), 0.049, 0.054, {f: 0.9, a: 0.1}), ((x * 0.243, 0.92, -0.01), 0.036, 0.04, {f: 1})], U, 8)
        m.loft([((x * 0.243, 0.935, -0.008), 0.038, 0.041, {f: 1}), ((x * 0.245, 0.885, -0.015), 0.031, 0.036, {f: 0.4, h: 0.6})], G, 8)
        m.box((x * 0.245, 0.85, -0.022), (0.036, 0.085, 0.078), G, bone=h, bevel=0.01).box((x * 0.24, 0.79, -0.034), (0.032, 0.07, 0.07), G, bone=h, bevel=0.01, r=(14, 0, x * 8)).box((x * 0.225, 0.845, -0.07), (0.024, 0.06, 0.026), G, bone=h, bevel=0.005, r=(30, 0, 0))
        m.box((x * 0.262, 1.13, 0.045), (0.05, 0.1, 0.07), "rubber:7a7d78", bone=f, bevel=0.015).box((x * 0.265, 1.36, 0.01), (0.02, 0.07, 0.07), V, bone=a)
        m.loft([((x * 0.085, 0.93, 0.0), 0.088, 0.112, {"hips": 0.7, t: 0.3}), ((x * 0.105, 0.84, 0.002), 0.094, 0.108, {t: 0.85, "hips": 0.15}), ((x * 0.11, 0.7, 0), 0.084, 0.094, {t: 1}), ((x * 0.114, 0.56, -0.006), 0.068, 0.076, {t: 0.85, k: 0.15}), ((x * 0.115, 0.5, -0.01), 0.063, 0.07, {t: 0.5, k: 0.5}),
                ((x * 0.116, 0.44, 0.0), 0.064, 0.072, {k: 0.9, t: 0.1}), ((x * 0.118, 0.33, 0.016), 0.062, 0.071, {k: 1}), ((x * 0.12, 0.2, 0.018), 0.053, 0.06, {k: 1})], U, 9)
        m.box((x * 0.116, 0.495, -0.075), (0.096, 0.13, 0.036), "rubber:7a7d78", bone=k, bevel=0.014)
        m.loft([((x * 0.12, 0.26, 0.018), 0.057, 0.064, {k: 1}), ((x * 0.12, 0.13, 0.02), 0.05, 0.058, {k: 0.8, ft: 0.2}), ((x * 0.12, 0.06, 0.012), 0.048, 0.066, {ft: 1})], B, 8)
        m.box((x * 0.122, 0.055, -0.06), (0.094, 0.085, 0.19), B, bone=ft, bevel=0.018, top=(0.85, 0.75), shift=(0, 0.03)).box((x * 0.122, 0.012, -0.035), (0.1, 0.026, 0.272), "rubber:3a3a3a", bone=ft, bevel=0.005)
    m.box((0.19, 0.8, 0.0), (0.045, 0.2, 0.09), G, bone="thigh_r", bevel=0.01)
    return m.build("operator", smooth=42)


def rig(mesh):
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
            R = C @ rot(pose.get(pb.name, (0, 0, 0))) @ C.inverted()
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


def gait(p, *, thigh, off, knee, base, lean, bob=0.0, twist=6, foot=16, arms=0, hipz=0.0):
    pose = {"spine": (lean * 0.5, twist * math.sin(p) * 0.5, 0), "chest": (lean * 0.5, twist * math.sin(p) * 0.5, 0), "hips": (0, -twist * math.sin(p) * 0.6, 2 * math.sin(p)), "neck": (-lean * 0.8, 0, 0)}
    for s, q in (("l", p), ("r", p + math.pi)):
        sw = math.sin(q)
        lift = max(0.0, math.cos(q)) ** 1.3  # leg travels forward while cos > 0
        pose[f"thigh_{s}"] = (off + thigh * sw + knee * 0.32 * lift, 0, 0)
        pose[f"shin_{s}"] = (-(base + knee * lift), 0, 0)
        pose[f"foot_{s}"] = (base - off + foot * sw - 6 * lift, 0, 0)
        pose[f"arm_{s}"] = (30 - arms * sw, 0, 0)
        pose[f"fore_{s}"] = (60, 0, 0)
    return pose, (0, bob * abs(math.sin(p)), hipz)


def key(frames, t):
    """Smoothly interpolated pose list [(time, pose, hips)]."""
    for (t0, a, ha), (t1, b, hb) in zip(frames, frames[1:]):
        if t <= t1:
            k = (t - t0) / (t1 - t0)
            k = k * k * (3 - 2 * k)
            z = (0, 0, 0)
            return {n: tuple(u + (v - u) * k for u, v in zip(a.get(n, z), b.get(n, z))) for n in set(a) | set(b)}, tuple(u + (v - u) * k for u, v in zip(ha, hb))
    return frames[-1][1], frames[-1][2]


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
    A.action("idle", 90, breathe(stand), 6)
    A.action("walk", 32, lambda t: gait(t * tau, thigh=24, off=4, knee=38, base=9, lean=-6, twist=5))
    A.action("run", 24, lambda t: gait(t * tau, thigh=36, off=8, knee=66, base=16, lean=-12, bob=0.035, twist=8, arms=6))
    A.action("sprint", 20, lambda t: gait(t * tau, thigh=47, off=12, knee=92, base=18, lean=-20, bob=0.055, twist=12, arms=16, foot=24))
    crouch = {**stand, "thigh_l": (92, 0, -6), "shin_l": (-104, 0, 0), "foot_l": (12, 6, 0), "thigh_r": (18, 0, 10), "shin_r": (-112, 0, 0), "foot_r": (52, 0, 0), "spine": (-12, -6, 0), "chest": (-10, -8, 0), "neck": (18, 12, 0)}
    A.action("crouch_idle", 90, breathe(crouch, 0.8), 6)
    A.action("crouch_walk", 34, lambda t: gait(t * tau, thigh=24, off=56, knee=34, base=92, lean=-26, twist=6, foot=10, hipz=0.06))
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
    arm = rig(body())
    animate(arm)
    check(6500)
    export("operator", anim=True)


if __name__ == "__main__":
    build()
