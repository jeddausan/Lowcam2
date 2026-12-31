"""First- and third-person weapons with separate magazine, action and stock, plus attachments and hands.

Origin: on the bore line above the trigger. Empties named <weapon>_<socket> tell the client where things go.
"""
from lib import Mesh, check, empty, export, reset

BLK, POLY, STEEL, DARK, LENS, SKIN = "metal:33363a:gun", "rubber:5a5f5a:poly", "metal:8b8f93:gun", "metal:1b1d1f:gun", "glass:27404a:lens", "metal:4a4d50:skin"


def rail(m, z0, z1, y, w=0.021):
    m.box((0, y, (z0 + z1) / 2), (w * 0.8, 0.005, z1 - z0), BLK)
    n = int((z1 - z0) / 0.02)
    for i in range(n):
        m.box((0, y + 0.0045, z0 + (i + 0.5) * (z1 - z0) / n), (w, 0.005, 0.0105), BLK)


def irons(m, z_f, z_r, y0, y):
    """Front post between ears, rear notch. The sight line runs at height y."""
    m.box((0, (y0 + y) / 2, z_f), (0.0035, y - y0, 0.004), DARK)
    for s in (-1, 1):
        m.box((s * 0.011, (y0 + y) / 2 + 0.002, z_f), (0.003, y - y0 + 0.004, 0.012), BLK)
        m.box((s * 0.0085, (y0 + y) / 2, z_r), (0.009, y - y0, 0.008), BLK)
    m.box((0, y0 + (y - y0) * 0.3, z_r), (0.02, (y - y0) * 0.6, 0.008), BLK)


def grip(m, z, y, mat=POLY, w=0.03, h=0.105, back=0.035):
    m.profile([(z - 0.018, y), (z + 0.03, y), (z + 0.03 + back, y - h), (z - 0.012 + back, y - h - 0.004), (z + 0.004, y - h * 0.45)], w, mat, bevel=0.005)


def guard(m, z, y):
    m.profile([(z - 0.055, y), (z - 0.055, y - 0.03), (z - 0.045, y - 0.036), (z + 0.005, y - 0.036), (z + 0.012, y), (z + 0.006, y), (z + 0.001, y - 0.031), (z - 0.043, y - 0.031), (z - 0.049, y - 0.026), (z - 0.049, y)], 0.012, BLK)
    m.profile([(z - 0.024, y), (z - 0.016, y), (z - 0.02, y - 0.014), (z - 0.026, y - 0.022), (z - 0.03, y - 0.021), (z - 0.025, y - 0.012)], 0.007, STEEL)


def weapon(name, sockets, parts):
    root = empty(name)
    for part, (mesh, at) in parts.items():
        mesh.build(f"{name}_{part}", root, at)
    for s, p in sockets.items():
        empty(f"{name}_{s}", root, p)


def rifle(name, *, body=POLY, guard_len=0.25, barrel=0.14, thick=1.0, hand_r=0.027, curve=0.02, mag_h=0.17, mag_w=0.024, mag_d=0.062, stock="tube", tall=0.0, bipod=False):
    m = Mesh(4)
    w = 0.042 * thick
    m.box((0, 0.012, -0.03), (w, 0.05, 0.27), SKIN, bevel=0.005)
    m.box((0, 0.012, -0.03), (w + 0.004, 0.012, 0.2), SKIN)
    m.box((0, -0.036, -0.002), (w * 0.88, 0.05, 0.19), SKIN, bevel=0.004)
    m.profile([(-0.118, -0.015), (-0.118, -0.082), (-0.036, -0.078), (-0.03, -0.015)], w * 0.86, SKIN, bevel=0.003)
    m.box((w / 2 + 0.0005, 0.013, -0.045), (0.002, 0.019, 0.066), DARK)
    m.box((w / 2 + 0.004, -0.012, -0.055), (0.006, 0.009, 0.012), STEEL).box((-w / 2 - 0.003, -0.03, 0.028), (0.005, 0.007, 0.022), STEEL)
    m.box((0, 0.028, 0.093), (0.03, 0.01, 0.018), BLK)
    z0 = -0.165 - guard_len
    m.cyl((0, 0.008, -0.163), (0, 0.008, z0), hand_r * thick, body, hand_r * 0.93 * thick, n=8)
    for i in range(int(guard_len / 0.045)):
        z = -0.185 - i * 0.045
        for s in (-1, 1):
            m.box((s * hand_r * 0.93 * thick, 0.008, z), (0.005, 0.011, 0.028), DARK)
    rail(m, z0 + 0.004, 0.085, 0.039)
    m.cyl((0, 0.008, z0), (0, 0.008, z0 - barrel), 0.0085 * thick, BLK, n=8)
    m.cyl((0, 0.008, z0 - barrel + 0.012), (0, 0.008, z0 - barrel - 0.05), 0.0125 * thick, DARK, 0.0115 * thick, n=6)
    m.box((0, 0.008, z0 - barrel - 0.03), (0.03 * thick, 0.006, 0.014), DARK)
    m.box((0, 0.014, z0 - 0.02), (0.02, 0.028, 0.024), BLK)
    irons(m, z0 + 0.03, 0.062, 0.044, 0.07)
    grip(m, 0.045, -0.055, body)
    guard(m, 0.035, -0.058)
    if bipod:
        for s in (-1, 1):
            m.cyl((s * 0.014, -0.018, z0 + 0.05), (s * 0.02, -0.024, z0 + 0.23), 0.006, BLK, n=6)
    mag = Mesh(4)
    seg = 4 if curve > 0.01 else 1
    pts_f, pts_b = [], []
    for i in range(seg + 1):
        t = i / seg
        dz = -curve * t * t * 2
        pts_f.append((-mag_d / 2 + dz, -mag_h * t))
        pts_b.append((mag_d / 2 + dz * 0.8, -mag_h * t + 0.004 * t))
    mag.profile(pts_f + pts_b[::-1], mag_w, BLK if body == POLY else body, bevel=0.003)
    mag.box((0, -mag_h, -curve * 1.8), (mag_w + 0.006, 0.01, mag_d + 0.006), DARK)
    mag.box((0, 0.006, -0.002), (0.011, 0.01, 0.04), "metal:b08a45:gun")
    bolt = Mesh(4)
    bolt.box((0, 0, 0), (0.003, 0.015, 0.058), STEEL).box((0.014, 0.008, 0.012), (0.026, 0.008, 0.01), STEEL, bevel=0.002)
    st = Mesh(4)
    if stock == "tube":
        st.cyl((0, 0.004, 0.0), (0, 0.004, 0.12), 0.015, BLK, n=8)
        st.profile([(0.05, 0.026), (0.2, 0.026), (0.21, 0.018), (0.21, -0.105), (0.195, -0.112), (0.16, -0.06), (0.06, -0.022)], 0.032, body, bevel=0.005)
        st.box((0, -0.04, 0.213), (0.034, 0.13, 0.012), DARK, bevel=0.003)
    else:
        st.profile([(0.0, 0.03), (0.09, 0.03), (0.1, 0.045), (0.22, 0.045), (0.24, 0.03), (0.25, -0.1), (0.22, -0.112), (0.1, -0.05), (0.0, -0.04)], 0.036, body, bevel=0.006)
        st.box((0, -0.03, 0.255), (0.038, 0.145, 0.016), DARK, bevel=0.003).box((0, 0.052, 0.16), (0.03, 0.014, 0.1), DARK, bevel=0.003)
    weapon(name, dict(muzzle=(0, 0.008, z0 - barrel - 0.05), eject=(0.026, 0.014, -0.045), sight=(0, 0.07, 0.062), optic=(0, 0.044, -0.03), gripr=(0, -0.1, 0.066), gripl=(0, -0.012, -0.165 - guard_len * 0.55),
                      under=(0, -0.018, -0.165 - guard_len * 0.55), light=(-0.03, 0.008, z0 + 0.05), stockat=(0, 0, 0.105), bolttravel=(0, 0, 0.06)),
           dict(body=(m, (0, 0, 0)), mag=(mag, (0, -0.05, -0.077)), bolt=(bolt, (w / 2 + 0.002, 0.013, -0.045)), stock=(st, (0, 0, 0.105))))


def wasp():
    m = Mesh(4)
    m.cyl((0, 0.012, 0.115), (0, 0.012, -0.16), 0.023, SKIN, n=8)
    m.profile([(-0.13, 0.0), (0.105, 0.0), (0.105, -0.036), (0.02, -0.05), (-0.06, -0.05), (-0.068, -0.075), (-0.115, -0.075), (-0.125, -0.03)], 0.036, SKIN, bevel=0.004)
    m.cyl((0, 0.006, -0.155), (0, 0.006, -0.275), 0.026, POLY, 0.022, n=6)
    m.cyl((0, 0.012, -0.27), (0, 0.012, -0.315), 0.0085, BLK, n=8).cyl((0, 0.012, -0.3), (0, 0.012, -0.325), 0.011, DARK, n=6)
    rail(m, -0.15, 0.1, 0.036)
    irons(m, -0.255, 0.075, 0.03, 0.066)
    m.box((0.0235, 0.014, -0.035), (0.002, 0.017, 0.05), DARK)
    grip(m, 0.05, -0.045, POLY, 0.028, 0.095, 0.022)
    guard(m, 0.04, -0.048)
    mag = Mesh(4)
    mag.profile([(-0.017, 0), (0.017, 0), (0.012, -0.2), (-0.026, -0.2)], 0.021, BLK, bevel=0.002).box((0, -0.202, -0.006), (0.026, 0.009, 0.045), DARK)
    bolt = Mesh(4)
    bolt.box((0, 0, 0), (0.003, 0.013, 0.045), STEEL).cyl((0, 0.004, 0.01), (0.026, 0.006, 0.01), 0.005, STEEL, n=6)
    st = Mesh(4)
    for y in (0.016, -0.026):
        st.cyl((0.012, y, 0), (0.012, y - 0.004, 0.17), 0.0045, BLK, n=6)
    st.box((0.006, -0.012, 0.175), (0.026, 0.1, 0.012), DARK, bevel=0.003)
    weapon("wasp", dict(muzzle=(0, 0.012, -0.325), eject=(0.026, 0.016, -0.035), sight=(0, 0.066, 0.075), optic=(0, 0.041, -0.01), gripr=(0, -0.088, 0.064), gripl=(0, -0.014, -0.215), under=(0, -0.018, -0.21), light=(-0.028, 0.006, -0.23), stockat=(0, 0, 0.115), bolttravel=(0, 0, 0.045)),
           dict(body=(m, (0, 0, 0)), mag=(mag, (0, -0.05, -0.09)), bolt=(bolt, (0.0235, 0.014, -0.035)), stock=(st, (0, 0, 0.115))))


def mauler():
    m = Mesh(4)
    m.profile([(-0.12, 0.03), (0.09, 0.03), (0.105, 0.01), (0.1, -0.048), (-0.12, -0.048)], 0.042, SKIN, bevel=0.006)
    m.cyl((0, 0.012, -0.115), (0, 0.012, -0.56), 0.0125, BLK, n=8)
    m.cyl((0, -0.022, -0.115), (0, -0.022, -0.5), 0.0135, BLK, n=8).cyl((0, -0.022, -0.495), (0, -0.022, -0.52), 0.0155, DARK, n=8)
    m.box((0, -0.004, -0.48), (0.022, 0.05, 0.016), BLK)
    for z in (-0.2, -0.24, -0.28, -0.32, -0.36, -0.4):
        m.box((0, 0.029, z), (0.018, 0.004, 0.026), DARK)
    rail(m, -0.08, 0.06, 0.034)
    irons(m, -0.54, 0.045, 0.024, 0.052)
    m.box((0.0215, 0.006, -0.03), (0.002, 0.022, 0.07), DARK)
    grip(m, 0.045, -0.045)
    guard(m, 0.035, -0.046)
    for i in range(4):
        m.cyl((-0.028, -0.034, -0.02 + i * 0.026), (-0.028, 0.022, -0.02 + i * 0.026), 0.0095, "rubber:8a2f22", n=6)
    mag = Mesh(4)  # single shell, shown while loading
    mag.cyl((0, 0, 0.02), (0, 0, -0.032), 0.0095, "rubber:8a2f22", n=6).cyl((0, 0, 0.032), (0, 0, 0.018), 0.0105, "metal:b08a45:gun", n=6)
    pump = Mesh(4)
    pump.cyl((0, 0, 0.075), (0, 0, -0.075), 0.026, POLY, n=6)
    for i in range(6):
        pump.cyl((0, 0, 0.055 - i * 0.022), (0, 0, 0.047 - i * 0.022), 0.0285, POLY, n=6)
    st = Mesh(4)
    st.profile([(0.0, 0.02), (0.06, 0.012), (0.23, 0.016), (0.235, -0.105), (0.215, -0.112), (0.05, -0.035), (0.0, -0.04)], 0.036, POLY, bevel=0.007)
    st.box((0, -0.045, 0.24), (0.038, 0.13, 0.016), DARK, bevel=0.003)
    weapon("mauler", dict(muzzle=(0, 0.012, -0.56), eject=(0.026, 0.01, -0.03), sight=(0, 0.052, 0.045), optic=(0, 0.039, -0.01), gripr=(0, -0.09, 0.066), gripl=(0, -0.03, -0.3), under=(0, -0.045, -0.3), light=(-0.026, -0.005, -0.46), stockat=(0, 0, 0.1), bolttravel=(0, 0, 0.1)),
           dict(body=(m, (0, 0, 0)), mag=(mag, (0, -0.058, -0.06)), bolt=(pump, (0, -0.022, -0.3)), stock=(st, (0, 0, 0.1))))


def longbow():
    m = Mesh(4)
    m.cyl((0, 0.012, 0.1), (0, 0.012, -0.2), 0.02, SKIN, n=8)
    m.profile([(-0.46, -0.004), (0.12, -0.004), (0.12, -0.052), (-0.03, -0.06), (-0.12, -0.06), (-0.2, -0.04), (-0.44, -0.034), (-0.46, -0.02)], 0.046, POLY, bevel=0.006)
    m.cyl((0, 0.012, -0.2), (0, 0.012, -0.72), 0.0135, BLK, 0.0105, n=8)
    m.box((0, 0.012, -0.745), (0.034, 0.026, 0.06), DARK, bevel=0.004)
    for z in (-0.732, -0.752):
        m.box((0, 0.012, z), (0.036, 0.013, 0.007), BLK)
    rail(m, -0.16, 0.085, 0.034)
    irons(m, -0.155, 0.075, 0.038, 0.062)
    grip(m, 0.06, -0.048, POLY, 0.032)
    guard(m, 0.05, -0.052)
    for s in (-1, 1):
        m.cyl((s * 0.018, -0.03, -0.42), (s * 0.026, -0.036, -0.22), 0.0065, BLK, n=6)
    mag = Mesh(4)
    mag.box((0, -0.03, 0), (0.028, 0.07, 0.085), BLK, bevel=0.003).box((0, -0.066, 0), (0.032, 0.008, 0.09), DARK)
    bolt = Mesh(4)
    bolt.cyl((0, 0, -0.03), (0, 0, 0.055), 0.0115, STEEL, n=8).cyl((0, 0, 0.03), (0.042, -0.024, 0.034), 0.005, STEEL, n=6).blob((0.046, -0.027, 0.034), (0.02, 0.02, 0.02), DARK)
    st = Mesh(4)
    st.profile([(0, 0.004), (0.04, 0.004), (0.075, 0.034), (0.24, 0.034), (0.25, -0.1), (0.21, -0.095), (0.18, -0.045), (0.06, -0.05), (0, -0.05)], 0.034, POLY, bevel=0.005)
    st.box((0, -0.035, 0.252), (0.038, 0.14, 0.018), DARK, bevel=0.003)
    weapon("longbow", dict(muzzle=(0, 0.012, -0.78), eject=(0.026, 0.02, -0.04), sight=(0, 0.062, 0.075), optic=(0, 0.039, -0.03), gripr=(0, -0.095, 0.08), gripl=(0, -0.034, -0.27), under=(0, -0.04, -0.27), light=(-0.03, 0.0, -0.4), stockat=(0, 0, 0.115), bolttravel=(0, 0, 0.085)),
           dict(body=(m, (0, 0, 0)), mag=(mag, (0, -0.06, -0.075)), bolt=(bolt, (0, 0.018, 0.062)), stock=(st, (0, 0, 0.115))))


def c17():
    m = Mesh(4)
    m.profile([(-0.13, 0.0), (0.045, 0.0), (0.056, -0.014), (0.04, -0.024), (-0.02, -0.024), (-0.06, -0.018), (-0.13, -0.016)], 0.025, POLY, bevel=0.003)
    m.profile([(-0.008, -0.02), (0.042, -0.02), (0.066, -0.118), (0.02, -0.122), (0.008, -0.06)], 0.028, POLY, bevel=0.005)
    guard(m, 0.008, -0.02)
    m.cyl((0, 0.012, -0.12), (0, 0.012, -0.152), 0.0068, STEEL, n=8)
    sl = Mesh(4)
    sl.box((0, 0.015, -0.047), (0.026, 0.03, 0.2), SKIN, bevel=0.004)
    for i in range(6):
        sl.box((0, 0.013, 0.012 + i * 0.006), (0.0275, 0.022, 0.0025), DARK)
    sl.box((0.0132, 0.021, -0.032), (0.001, 0.014, 0.036), STEEL)
    irons(sl, -0.138, 0.044, 0.029, 0.04)
    mag = Mesh(4)
    mag.profile([(-0.004, 0), (0.026, 0), (0.049, -0.1), (0.015, -0.1)], 0.02, BLK).box((0, -0.104, 0.032), (0.027, 0.01, 0.046), DARK, r=(0, 0, 0))
    weapon("c17", dict(muzzle=(0, 0.012, -0.152), eject=(0.016, 0.024, -0.032), sight=(0, 0.04, 0.044), optic=(0, 0.034, 0.01), gripr=(0, -0.066, 0.034), gripl=(-0.012, -0.075, 0.018), under=(0, -0.02, -0.09), light=(0, -0.028, -0.105), stockat=(0, 0, 0.05), bolttravel=(0, 0, 0.038)),
           dict(body=(m, (0, 0, 0)), mag=(mag, (0, -0.022, 0.006)), bolt=(sl, (0, 0, 0))))


def attachments():
    m = Mesh(4)  # reflex sight: open window, optical axis 28 mm above the rail
    m.box((0, 0.006, 0), (0.028, 0.012, 0.062), BLK, bevel=0.002)
    for s in (-1, 1):
        m.box((s * 0.0165, 0.028, -0.008), (0.004, 0.036, 0.034), BLK, bevel=0.001)
    m.box((0, 0.047, -0.008), (0.037, 0.004, 0.034), BLK, bevel=0.001)
    m.box((0, 0.028, -0.018), (0.029, 0.034, 0.0012), LENS)
    m.box((0.018, 0.012, 0.018), (0.008, 0.012, 0.014), DARK)
    o = m.build("att_reddot"); empty("att_reddot_axis", o, (0, 0.028, 0.03))
    m = Mesh(4)
    m.cyl((0, 0.034, 0.07), (0, 0.034, -0.07), 0.0145, BLK, n=10).cyl((0, 0.034, -0.065), (0, 0.034, -0.13), 0.0165, BLK, 0.0245, n=10).cyl((0, 0.034, 0.06), (0, 0.034, 0.11), 0.017, BLK, 0.021, n=10)
    m.cyl((0, 0.034, -0.1305), (0, 0.034, -0.1315), 0.021, LENS, n=10).cyl((0, 0.034, 0.1105), (0, 0.034, 0.1115), 0.018, LENS, n=10)
    for z in (-0.035, 0.035):
        m.box((0, 0.014, z), (0.026, 0.03, 0.014), DARK)
    m.cyl((0, 0.045, 0), (0, 0.06, 0), 0.0105, DARK, n=8).cyl((0.012, 0.034, 0), (0.027, 0.034, 0), 0.0105, DARK, n=8)
    o = m.build("att_scope4"); empty("att_scope4_axis", o, (0, 0.034, 0.11))
    m = Mesh(4)
    m.cyl((0, 0, 0.012), (0, 0, -0.165), 0.0175, DARK, n=10)
    for i in range(5):
        m.cyl((0, 0, -0.02 - i * 0.03), (0, 0, -0.026 - i * 0.03), 0.0185, BLK, n=10)
    m.build("att_suppressor")
    m = Mesh(4)
    m.box((0, -0.007, 0), (0.026, 0.014, 0.05), BLK).cyl((0, -0.01, 0), (0, -0.095, 0.004), 0.0145, POLY, 0.0165, n=8)
    m.build("att_vgrip")
    m = Mesh(4)
    m.box((0, 0, 0), (0.014, 0.018, 0.03), BLK).cyl((0, 0, 0.035), (0, 0, -0.045), 0.0115, DARK, n=8).cyl((0, 0, -0.04), (0, 0, -0.058), 0.0145, BLK, n=8).cyl((0, 0, -0.0582), (0, 0, -0.0588), 0.012, "glass:ffffff:lamp", n=8)
    m.build("att_flashlight")
    m = Mesh(4)
    m.cyl((0, 0.004, 0.0), (0, 0.004, 0.08), 0.016, BLK, n=8)
    m.profile([(0.03, 0.03), (0.08, 0.044), (0.21, 0.044), (0.225, 0.03), (0.23, -0.115), (0.2, -0.12), (0.1, -0.055), (0.03, -0.026)], 0.042, POLY, bevel=0.007).box((0, -0.036, 0.234), (0.044, 0.15, 0.018), DARK, bevel=0.003)
    m.build("att_heavystock")
    m = Mesh(4)
    m.cyl((0, 0.004, 0), (0, 0.004, 0.18), 0.012, BLK, n=8)
    m.cyl((0, -0.006, 0.05), (0, -0.092, 0.18), 0.006, BLK, n=6).box((0, -0.04, 0.186), (0.026, 0.12, 0.012), DARK, bevel=0.003)
    m.build("att_lightstock")


def hands():
    """Gloved right hand closed around the local Y axis (palm towards +X side, wrist behind at +Z); the client mirrors it for the left."""
    G, S = "cloth:3a3d38", "cloth:4d5346"
    m = Mesh(3)
    m.box((0.024, -0.004, 0.026), (0.03, 0.082, 0.062), G, bevel=0.008, r=(0, -16, 0))
    for i in range(4):
        y = 0.027 - i * 0.0205
        m.box((0.022, y, -0.02), (0.018, 0.018, 0.034), G, bevel=0.004, r=(0, 14, 0))
        m.box((0.002, y, -0.034), (0.034, 0.0175, 0.016), G, bevel=0.004, r=(0, -8, 0))
        m.box((-0.02, y, -0.018), (0.014, 0.017, 0.03), G, bevel=0.004, r=(0, -12, 0))
    m.box((0.004, 0.036, 0.034), (0.022, 0.02, 0.046), G, bevel=0.005, r=(0, 34, 0)).box((-0.017, 0.037, 0.004), (0.017, 0.017, 0.044), G, bevel=0.004, r=(0, -4, 0))
    m.box((0.036, -0.002, 0.016), (0.009, 0.066, 0.04), "rubber:4a4d4a", bevel=0.003, r=(0, -8, 0))
    m.build("fp_hand", smooth=35)
    m = Mesh(3)  # forearm along +Z from the wrist
    R = (90, 0, 0)
    m.loft([((0, 0, -0.02), 0.024, 0.032, None, R), ((0, 0, 0.03), 0.027, 0.033, None, R)], G, 8)
    m.loft([((0, 0, 0.024), 0.036, 0.04, None, R), ((0, 0, 0.05), 0.037, 0.042, None, R), ((0, 0, 0.16), 0.047, 0.05, None, R), ((0, 0, 0.3), 0.056, 0.06, None, R), ((0, 0, 0.42), 0.058, 0.064, None, R)], S, 9)
    m.loft([((0, 0, 0.05), 0.039, 0.044, None, R), ((0, 0, 0.075), 0.041, 0.046, None, R)], "rubber:3a3b3a", 9)
    m.build("fp_forearm", smooth=40)
    m = Mesh(4)
    m.blob((0, 0, 0), (0.062, 0.078, 0.062), "metal:4d5638", 1).cyl((0, 0.034, 0), (0, 0.056, 0), 0.014, STEEL, n=6).box((0.017, 0.024, 0), (0.005, 0.07, 0.013), STEEL, r=(0, 0, 12))
    m.build("grenade")
    m = Mesh(4)
    m.cyl((0, 0, -0.012), (0, 0, 0.012), 0.0045, "metal:c09a4e:gun", n=6)
    m.build("casing")


def build():
    reset()
    rifle("mr7")
    rifle("kd12", body="rubber:857657:poly", guard_len=0.28, barrel=0.1, thick=1.12, curve=0.004, mag_h=0.15, mag_w=0.028, mag_d=0.074, stock="solid")
    rifle("warden", body="rubber:6a6f5c:poly", guard_len=0.34, barrel=0.17, thick=1.06, curve=0.002, mag_h=0.12, mag_w=0.028, mag_d=0.074, stock="solid", bipod=True)
    wasp(); mauler(); longbow(); c17(); attachments(); hands()
    check(2600)
    export("weapons")


if __name__ == "__main__":
    build()
