"""Small modelling kit on top of bmesh.

Everything is authored in game space (metres, Y up, -Z forward) and converted to Blender's Z-up space here, so
numbers in the model scripts match numbers in the game code. Material names are `<texture>:<hex tint>[:flags]`
and are resolved to shared PBR materials by the client (apps/web/src/rendering/materials.ts).
"""
import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

OUT = Path(__file__).resolve().parent.parent / "apps/web/public/assets/models"


def to_b(v):
    return Vector((v[0], -v[2], v[1]))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name):
    m = bpy.data.materials.get(name)
    if not m:
        m = bpy.data.materials.new(name)
        parts = name.split(":")
        c = parts[1] if len(parts) > 1 and parts[1] else "ffffff"
        m.diffuse_color = [int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)] + [1]
    return m


def rot(deg):
    if isinstance(deg, Matrix):
        return deg
    return Euler([math.radians(a) for a in deg], "XYZ").to_matrix()


class Mesh:
    def __init__(self, uv=1.0):
        self.bm = bmesh.new()
        self.mats = []
        self.uv = uv
        self.groups = {}
        self.layer = self.bm.verts.layers.deform.verify()

    def mat(self, name):
        if name not in self.mats:
            self.mats.append(name)
        return self.mats.index(name)

    def bone(self, name):
        return self.groups.setdefault(name, len(self.groups))

    def faces(self, pts, faces, mat, at=(0, 0, 0), r=(0, 0, 0), bone=None):
        R, o, mi = rot(r), Vector(at), self.mat(mat)
        vs = [self.bm.verts.new(R @ Vector(p) + o) for p in pts]
        if bone:
            for v in vs:
                v[self.layer][self.bone(bone)] = 1.0
        out = []
        for f in faces:
            try:
                q = self.bm.faces.new([vs[i] for i in f])
            except ValueError:
                continue
            q.material_index = mi
            out.append(q)
        return vs, out

    def box(self, at, size, mat, r=(0, 0, 0), top=(1, 1), bevel=0.0, bone=None, shift=(0, 0)):
        """Box around `at`; `top` scales the upper face in x/z, `shift` moves it."""
        w, h, d = (s / 2 for s in size)
        tx, tz = top
        sx, sz = shift
        p = [(-w, -h, -d), (w, -h, -d), (w, -h, d), (-w, -h, d), (-w * tx + sx, h, -d * tz + sz), (w * tx + sx, h, -d * tz + sz), (w * tx + sx, h, d * tz + sz), (-w * tx + sx, h, d * tz + sz)]
        vs, fs = self.faces(p, [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (2, 6, 7, 3), (1, 5, 6, 2), (0, 3, 7, 4)], mat, at, r, bone)
        if bevel:
            es = {e for f in fs for e in f.edges}
            bmesh.ops.bevel(self.bm, geom=list(es), offset=bevel, segments=1, affect="EDGES", material=-1)
        return self

    def cyl(self, a, b, r0, mat, r1=None, n=8, caps=True, bone=None):
        """Cylinder or cone from point a to point b."""
        a, b = Vector(a), Vector(b)
        r1 = r0 if r1 is None else r1
        ax = (b - a).normalized()
        u = ax.cross(Vector((0, 1, 0)) if abs(ax.y) < 0.9 else Vector((1, 0, 0))).normalized()
        v = ax.cross(u)
        ring = lambda c, r: [tuple(c + (u * math.cos(t) + v * math.sin(t)) * r) for t in ((i + 0.5) / n * math.tau for i in range(n))]
        p = ring(a, r0) + ring(b, r1)
        f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        if caps:
            f += [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
        self.faces(p, f, mat, bone=bone)
        return self

    def profile(self, pts, w, mat, x=0.0, bevel=0.0, at=(0, 0, 0), r=(0, 0, 0)):
        """Side silhouette [(z, y), ...] extruded to width w around x."""
        n = len(pts)
        p = [(x - w / 2, y, z) for z, y in pts] + [(x + w / 2, y, z) for z, y in pts]
        f = [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
        _, fs = self.faces(p, f, mat, at, r)
        if bevel:
            rim = {e for g in fs[:2] for e in g.edges}
            bmesh.ops.bevel(self.bm, geom=list(rim), offset=bevel, segments=1, affect="EDGES", material=-1)
        return self

    def loft(self, rings, mat, n=8, caps=(True, True), phase=0.5):
        """Tube through rings (centre, rx, rz, {bone: weight}). Rings lie in the XZ plane unless a 5th item gives a tilt."""
        mi, rows = self.mat(mat), []
        for q in rings:
            c, rx, rz, w = q[:4]
            R = rot(q[4]) if len(q) > 4 else Matrix.Identity(3)
            row = []
            for i in range(n):
                t = (i + phase) / n * math.tau
                v = self.bm.verts.new(R @ Vector((math.cos(t) * rx, 0, math.sin(t) * rz)) + Vector(c))
                for b, k in (w or {}).items():
                    v[self.layer][self.bone(b)] = k
                row.append(v)
            rows.append(row)
        fs = [self.bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n])) for a, b in zip(rows, rows[1:]) for i in range(n)]
        if caps[0]:
            fs.append(self.bm.faces.new(rows[0]))
        if caps[1]:
            fs.append(self.bm.faces.new(rows[-1][::-1]))
        for f in fs:
            f.material_index = mi
        return self

    def blob(self, at, size, mat, sub=1, jitter=0.0, seed=0, r=(0, 0, 0)):
        import random
        rnd, tmp = random.Random(seed), bmesh.new()
        bmesh.ops.create_icosphere(tmp, subdivisions=sub, radius=1)
        tmp.verts.ensure_lookup_table()
        pts = [tuple(c * s / 2 * (1 + (rnd.random() - 0.5) * jitter) for c, s in zip(v.co, size)) for v in tmp.verts]
        fs = [tuple(v.index for v in f.verts) for f in tmp.faces]
        tmp.free()
        self.faces(pts, fs, mat, at, r)
        return self

    def build(self, name, parent=None, at=(0, 0, 0), smooth=0, flat_uv=False):
        bm = self.bm
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        uv = bm.loops.layers.uv.new("UVMap")
        for f in bm.faces:
            n = f.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            for lp in f.loops:
                c = lp.vert.co
                u, v = ((c.z, c.y) if ax == 0 else (c.x, c.z) if ax == 1 else (c.x, c.y))
                lp[uv].uv = (u * self.uv, v * self.uv)
            f.smooth = bool(smooth)
        for v in bm.verts:
            v.co = to_b(v.co)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        for m in self.mats:
            me.materials.append(material(m))
        if smooth:
            me.set_sharp_from_angle(angle=math.radians(smooth))
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.location = to_b(at)
        if parent:
            ob.parent = parent
        for b in sorted(self.groups, key=self.groups.get):
            ob.vertex_groups.new(name=b)
        # Only now: validating without the groups would discard all bone weights
        me.validate()
        return ob


def empty(name, parent=None, at=(0, 0, 0)):
    o = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(o)
    o.location = to_b(at)
    if parent:
        o.parent = parent
    return o


def check(max_tris):
    """Quality gate: scale, stray geometry, material assignment, UVs and polygon budget."""
    bad = []
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        me = o.data
        me.calc_loop_triangles()
        if len(me.loop_triangles) > max_tris:
            bad.append(f"{o.name}: {len(me.loop_triangles)} triangles > {max_tris}")
        if any(p.area < 1e-9 for p in me.polygons):
            bad.append(f"{o.name}: degenerate face")
        if not me.uv_layers or not me.materials or None in list(me.materials):
            bad.append(f"{o.name}: missing UVs or material")
        if tuple(round(s, 5) for s in o.scale) != (1, 1, 1):
            bad.append(f"{o.name}: unapplied scale")
        if max(o.dimensions) > 14:
            bad.append(f"{o.name}: implausible size {tuple(o.dimensions)}")
        if o.vertex_groups and not all(v.groups for v in me.vertices):
            bad.append(f"{o.name}: vertices without bone weights")
    if bad:
        raise SystemExit("Asset check failed:\n  " + "\n  ".join(bad))


def export(name, anim=False, **more):
    OUT.mkdir(parents=True, exist_ok=True)
    kw = dict(export_animations=anim, export_yup=True, export_apply=not anim, export_materials="EXPORT", export_normals=True, export_tangents=False, **more)
    if anim:
        kw.update(export_animation_mode="ACTIONS", export_force_sampling=True, export_optimize_animation_size=True, export_def_bones=False)
    bpy.ops.export_scene.gltf(filepath=str(OUT / f"{name}.glb"), export_format="GLB", **kw)
    tris = sum(len(o.data.loop_triangles) for o in bpy.data.objects if o.type == "MESH")
    print(f"model {name}: {tris} triangles, {(OUT / f'{name}.glb').stat().st_size // 1024} kB")


def lod(ob, ratio, name):
    c = ob.copy()
    c.data = ob.data.copy()
    c.name = name
    bpy.context.scene.collection.objects.link(c)
    m = c.modifiers.new("d", "DECIMATE")
    m.ratio = ratio
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(c.evaluated_get(dg))
    c.modifiers.clear()
    me.validate()
    c.data = me
    return c
