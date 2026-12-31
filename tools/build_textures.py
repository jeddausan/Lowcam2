"""Generates every tileable PBR texture set of LOWCAM (albedo, normal, roughness). Needs numpy, pillow."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

N = 512
OUT = Path(__file__).resolve().parent.parent / "apps/web/public/assets/textures"
Y, X = np.mgrid[0:N, 0:N] / N


def noise(seed, beta=1.8, lo=1, hi=256, ax=1.0, ay=1.0):
    """Periodic noise with a 1/f^beta spectrum between two frequencies, normalised to 0..1."""
    r = np.random.default_rng(seed)
    f = np.fft.fft2(r.standard_normal((N, N)))
    k = np.fft.fftfreq(N) * N
    kx, ky = np.meshgrid(k * ax, k * ay)
    d = np.hypot(kx, ky)
    amp = np.where((d >= lo) & (d <= hi), np.maximum(d, 1) ** -beta, 0)
    v = np.fft.ifft2(f * amp).real
    a, b = np.percentile(v, [1, 99])
    return np.clip((v - a) / (b - a), 0, 1)


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    a, b = np.asarray(a, float), np.asarray(b, float)
    t = np.asarray(t)[..., None]
    return a * (1 - t) + b * t


def cracks(seed, width=0.02):
    n = np.abs(noise(seed, 1.7, 2, 90) - 0.5)
    return (1 - smooth(0, width, n)) * smooth(0.5, 0.75, noise(seed + 1, 2, 1, 5))


def speck(seed, amount, size=1.2):
    return smooth(1 - amount, 1 - amount * 0.5, noise(seed, 0, N / (size * 8), N / (size * 2)))


def cells(nx, ny, offset=0.0, seed=1):
    """Distance to the edge of a (running bond) grid, plus one random value per cell."""
    row = np.floor(Y * ny).astype(int)
    u = X * nx + (row % 2) * offset
    col = np.floor(u).astype(int) % nx
    fx, fy = u % 1, (Y * ny) % 1
    ex, ey = np.minimum(fx, 1 - fx) / nx, np.minimum(fy, 1 - fy) / ny
    return np.minimum(ex, ey), np.random.default_rng(seed).random((ny, nx))[row, col], fx, fy


def save(name, rgb, height, rough, strength=2.0):
    OUT.mkdir(parents=True, exist_ok=True)
    rgb = np.clip(rgb * (0.86 + 0.14 * smooth(0.0, 0.6, height))[..., None], 0, 1)
    Image.fromarray((rgb * 255).astype(np.uint8)).save(OUT / f"{name}_a.webp", quality=82)
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength * 4
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength * 4
    n = np.dstack([-dx, dy, np.ones_like(dx)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8)).save(OUT / f"{name}_n.webp", quality=88)
    r = (np.clip(rough, 0.03, 1) * 255).astype(np.uint8)
    Image.fromarray(np.dstack([r, r, np.zeros_like(r)])).resize((256, 256), Image.LANCZOS).save(OUT / f"{name}_r.webp", quality=80)
    print("texture", name)


def concrete(name, a, b, seed):
    big, fine = noise(seed, 1.9, 1, 60), noise(seed + 1, 0.6, 20, 256)
    cr, pit = cracks(seed + 2), speck(seed + 5, 0.06)
    stain = smooth(0.55, 0.9, noise(seed + 7, 2.2, 1, 12, 0.25, 1))
    c = mix(a, b, 0.7 * big + 0.3 * fine) * (1 - 0.35 * cr - 0.18 * pit - 0.2 * stain)[..., None]
    save(name, c, 0.5 + 0.12 * big + 0.1 * fine - 0.4 * cr - 0.25 * pit, 0.86 - 0.16 * stain + 0.08 * fine)


def brick():
    d, r, *_ = cells(6, 16, 0.5, 4)
    n, fine = noise(11, 1.4, 4, 200), noise(12, 0.3, 40, 256)
    face = smooth(0.004, 0.011, d + 0.004 * (n - 0.5))
    c = mix([0.36, 0.17, 0.12], [0.5, 0.27, 0.19], r) * (0.75 + 0.4 * n)[..., None]
    c = np.where((r > 0.88)[..., None], c * 0.6, c)
    soot = smooth(0.5, 0.95, noise(13, 2.2, 1, 8))
    c = mix([0.42, 0.4, 0.37], c, face) * (1 - 0.4 * soot)[..., None]
    save("brick", c, 0.2 + 0.55 * face + 0.15 * n + 0.08 * fine, 0.92 - 0.06 * face, 2.6)


def plaster():
    big, fine = noise(21, 2, 1, 40), noise(22, 0.5, 30, 256)
    peel = smooth(0.7, 0.74, noise(23, 1.7, 2, 80))
    c = mix([0.62, 0.6, 0.55], [0.72, 0.7, 0.65], big) * (0.94 + 0.08 * fine)[..., None]
    c = mix(c, [0.46, 0.43, 0.39], peel * 0.8) * (1 - 0.3 * cracks(24))[..., None]
    c = c * (1 - 0.2 * smooth(0.55, 1, noise(25, 2.2, 1, 14, 0.2, 1)))[..., None]
    save("plaster", c, 0.6 + 0.08 * big + 0.06 * fine - 0.25 * peel, 0.88 + 0.08 * peel, 1.8)


def tile():
    d, r, *_ = cells(4, 4, 0, 6)
    face, n = smooth(0.004, 0.008, d), noise(31, 1.5, 3, 200)
    dirt = smooth(0.4, 0.95, noise(32, 1.9, 1, 60))
    c = mix([0.2, 0.2, 0.19], mix([0.5, 0.52, 0.5], [0.58, 0.6, 0.57], r), face) * (0.95 - 0.35 * dirt + 0.08 * n)[..., None]
    save("tile", c, 0.3 + 0.5 * face + 0.04 * n, 0.42 + 0.4 * dirt + 0.3 * (1 - face), 1.6)


def ground(name, cols, seed, grain, rough, h=0.5):
    big, mid, fine = noise(seed, 2, 1, 30), noise(seed + 1, 1.2, 8, 120), noise(seed + 2, 0, grain, grain * 2.6)
    c = mix(mix(cols[0], cols[1], big), cols[2], smooth(0.55, 0.95, fine)) * (0.8 + 0.35 * mid)[..., None]
    save(name, c, 0.35 + 0.2 * mid + h * fine * 0.5, rough + 0.06 * fine, 2.4)


def asphalt():
    fine, big = noise(41, 0, 90, 230), noise(42, 2, 1, 20)
    cr = cracks(43, 0.014)
    wet = smooth(0.62, 0.8, noise(45, 2.2, 1, 10))
    c = mix([0.15, 0.155, 0.16], [0.23, 0.23, 0.225], big) * (0.8 + 0.4 * fine)[..., None] * (1 - 0.5 * cr - 0.22 * wet)[..., None]
    save("asphalt", c, 0.5 + 0.25 * fine * (1 - wet) - 0.4 * cr, 0.93 - 0.42 * wet, 1.8)


def metal():
    fine, big = noise(51, 0.4, 20, 256, 0.15, 1), noise(52, 2, 1, 30)
    scratch = speck(53, 0.05) * smooth(0.4, 0.7, noise(54, 1.5, 3, 60))
    c = mix([0.5, 0.51, 0.52], [0.6, 0.61, 0.62], big) * (0.93 + 0.1 * fine)[..., None]
    save("metal", mix(c, [0.8, 0.8, 0.8], scratch * 0.6), 0.5 + 0.05 * fine - 0.12 * scratch, 0.5 + 0.18 * big - 0.2 * scratch, 1.2)


def corrugated():
    wave = 0.5 + 0.5 * np.cos(X * 2 * np.pi * 12)
    prof = smooth(0.25, 0.75, wave)
    rust = 0.35 * smooth(0.66, 0.9, 0.6 * noise(61, 1.2, 4, 70, 0.35, 1) + 0.4 * noise(62, 1, 10, 200))
    c = mix([0.42, 0.46, 0.47], [0.52, 0.55, 0.55], noise(63, 2, 1, 20)) * (0.78 + 0.25 * prof)[..., None]
    c = mix(c, mix([0.32, 0.17, 0.1], [0.45, 0.26, 0.14], noise(64, 1, 5, 120)), rust)
    save("corrugated", c, 0.2 + 0.6 * prof + 0.05 * rust, 0.55 + 0.35 * rust, 5)


def rust():
    a, b = noise(71, 1.5, 2, 160), noise(72, 0.5, 20, 256)
    paint = smooth(0.52, 0.56, noise(73, 1.8, 1, 60))
    c = mix(mix([0.27, 0.14, 0.08], [0.46, 0.27, 0.15], a), [0.33, 0.36, 0.34], paint * 0.85) * (0.85 + 0.25 * b)[..., None]
    save("rust", c, 0.4 + 0.2 * paint + 0.2 * b * (1 - paint), 0.9 - 0.3 * paint, 2.2)


def grate():
    d, _, fx, fy = cells(16, 16)
    bar = np.maximum(smooth(0.3, 0.24, np.abs(fx - 0.5) * 2 - 0.55 + 0.3), 1 - smooth(0.12, 0.2, np.minimum(fy, 1 - fy)))
    plate = 1 - smooth(0.018, 0.024, np.hypot((fx - 0.5) / 16, (fy - 0.5) / 40))
    n = noise(81, 1.6, 2, 160)
    c = mix([0.2, 0.21, 0.21], [0.42, 0.43, 0.43], np.clip(plate + 0.35 * n, 0, 1))
    save("grate", c, 0.3 + 0.5 * plate + 0.0 * bar + 0.05 * n, 0.6 + 0.2 * n, 3)


def roof():
    seam = smooth(0.012, 0.004, np.minimum(X * 4 % 1, 1 - X * 4 % 1) / 4)
    n, fine = noise(91, 1.8, 1, 90), noise(92, 0.3, 40, 256)
    c = mix([0.2, 0.22, 0.23], [0.31, 0.33, 0.33], n) * (0.9 + 0.15 * fine)[..., None]
    save("roof", c, 0.4 + 0.45 * seam + 0.06 * n, 0.62 + 0.25 * n, 3)


def planks(name, n_boards, a, b, seed, gap=0.004):
    v = Y * n_boards
    row = np.floor(v).astype(int)
    e = np.minimum(v % 1, 1 - v % 1) / n_boards
    r = np.random.default_rng(seed).random(n_boards)[row]
    shift = (np.random.default_rng(seed + 1).integers(0, N, n_boards))[row]
    g = noise(seed + 2, 0.9, 3, 256, 6, 0.6)
    g = g[np.arange(N)[:, None], (np.arange(N)[None, :] + shift) % N]
    face = smooth(gap * 0.3, gap, e)
    dirt = noise(seed + 3, 2, 1, 20)
    c = mix(a, b, 0.55 * g + 0.45 * r) * (0.8 + 0.3 * dirt)[..., None] * (0.35 + 0.65 * face)[..., None]
    save(name, c, 0.3 + 0.45 * face + 0.15 * g, 0.78 + 0.12 * g, 2.2)


def cardboard():
    n, flute = noise(111, 1.6, 2, 120), 0.5 + 0.5 * np.sin(X * 2 * np.pi * 64)
    tape = smooth(0.06, 0.055, np.abs(Y - 0.5))
    c = mix([0.47, 0.35, 0.23], [0.56, 0.43, 0.29], n) * (0.97 + 0.04 * flute)[..., None]
    save("cardboard", mix(c, [0.55, 0.47, 0.34], tape * 0.7), 0.5 + 0.04 * flute + 0.08 * n, 0.9 - 0.4 * tape, 1.2)


def weave(name, a, b, count, seed, rough=0.95):
    w = 0.5 + 0.25 * np.sin(X * 2 * np.pi * count) * np.sign(np.sin(Y * np.pi * 2 * count / 2)) + 0.25 * np.sin(Y * 2 * np.pi * count)
    n = noise(seed, 1.8, 1, 60)
    save(name, mix(a, b, 0.6 * n + 0.4 * w) * (0.85 + 0.2 * w)[..., None], 0.3 + 0.4 * w + 0.2 * n, np.full((N, N), rough), 1.8)


def foliage():
    n, leaf = noise(131, 1.4, 4, 100), noise(132, 0, 18, 40)
    save("foliage", mix([0.13, 0.19, 0.09], [0.25, 0.32, 0.15], leaf) * (0.7 + 0.5 * n)[..., None], 0.3 + 0.5 * leaf, 0.85 + 0.1 * n, 2.6)


if __name__ == "__main__":
    concrete("concrete", [0.45, 0.45, 0.43], [0.6, 0.59, 0.56], 1)
    concrete("concrete_dark", [0.26, 0.27, 0.27], [0.38, 0.38, 0.37], 301)
    brick(); plaster(); tile(); asphalt(); metal(); corrugated(); rust(); grate(); roof(); cardboard(); foliage()
    ground("gravel", ([0.36, 0.34, 0.3], [0.46, 0.43, 0.38], [0.6, 0.58, 0.53]), 141, 34, 0.93, 1.0)
    ground("grass", ([0.17, 0.2, 0.09], [0.26, 0.27, 0.13], [0.35, 0.36, 0.18]), 151, 60, 0.95, 0.7)
    ground("dirt", ([0.28, 0.22, 0.16], [0.39, 0.32, 0.23], [0.48, 0.42, 0.33]), 161, 50, 0.95, 0.6)
    planks("wood", 4, [0.3, 0.21, 0.13], [0.5, 0.37, 0.24], 171, 0.003)
    planks("planks", 8, [0.33, 0.27, 0.2], [0.52, 0.44, 0.34], 181)
    weave("sandbag", [0.43, 0.38, 0.28], [0.56, 0.5, 0.38], 48, 191)
    weave("cloth", [0.52, 0.52, 0.5], [0.64, 0.64, 0.62], 64, 201)
    ground("rubber", ([0.07, 0.07, 0.07], [0.1, 0.1, 0.1], [0.13, 0.13, 0.13]), 211, 40, 0.85, 0.5)
    sys.exit(0)
