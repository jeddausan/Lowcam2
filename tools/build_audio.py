"""Synthesises sounds of LOWCAM. Needs numpy, scipy, soundfile. Uses no samples.

Writes only what build_recorded.py does not cover. With --all it also writes the synthetic version of those.
"""
import sys
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt
from build_recorded import NAMES

SR = 32000
OUT = Path(__file__).resolve().parent.parent / "apps/web/public/assets/audio"
R = np.random.default_rng(7)


def T(d): return np.arange(int(d * SR)) / SR
def white(d): return R.standard_normal(int(d * SR))
def filt(x, kind, f, order=2): return sosfilt(butter(order, np.clip(np.atleast_1d(f) / (SR / 2), 1e-4, 0.99) if kind == "band" else min(f / (SR / 2), 0.99), kind, output="sos"), x)
def lp(x, f, o=2): return filt(x, "low", f, o)
def hp(x, f, o=2): return filt(x, "high", f, o)
def bp(x, a, b, o=2): return filt(x, "band", [a, b], o)
def env(d, a, tau): t = T(d); return np.minimum(1, t / max(a, 1e-5)) * np.exp(-np.maximum(0, t - a) / tau)


def put(dst, src, at, gain=1.0):
    i = int(at * SR)
    n = min(len(src), len(dst) - i)
    if n > 0: dst[i:i + n] += src[:n] * gain
    return dst


def sweep(d, f0, f1, tau):
    t = T(d)
    return np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t / tau)) / SR)


def ring(d, freqs, tau, seed=0):
    """Struck metal: inharmonic partials."""
    t, r = T(d), np.random.default_rng(seed)
    return sum(np.sin(2 * np.pi * f * t + r.random() * 6) * np.exp(-t / (tau * (0.5 + r.random()) * (freqs[0] / f) ** 0.4)) / (i + 1) ** 0.5 for i, f in enumerate(freqs))


def click(freq, d=0.05, tau=0.008, tone=0.6):
    return bp(white(d), freq * 0.6, freq * 1.8) * env(d, 0.0004, tau) * 1.6 + tone * ring(d, [freq, freq * 1.52, freq * 2.31], tau * 1.4, int(freq))


def save(name, x, peak=0.9, fade=0.01):
    if name.rstrip("0123456789") in NAMES and "--all" not in sys.argv: return
    x = np.asarray(x, float)
    n = int(fade * SR)
    if n: x[-n:] *= np.linspace(1, 0, n)
    x = x / (np.abs(x).max() + 1e-9) * peak
    OUT.mkdir(parents=True, exist_ok=True)
    sf.write(OUT / f"{name}.mp3", x, SR, format="MP3", subtype="MPEG_LAYER_III")
    print("audio", name, f"{len(x) / SR:.2f}s")


def shot(name, boom=70, dur=0.75, bright=6500, blast=0.075, weight=1.0, mech=(0.045, 2400), tail=0.17, drive=3.2):
    """Crack, muzzle blast, chest thump, action noise, early reflections; then the overdriven limiter of a body-worn microphone."""
    x = np.zeros(int(dur * SR))
    put(x, hp(white(0.012), 1800) * env(0.012, 0.0001, 0.0022), 0, 2.4)
    b = white(dur)
    t = T(dur)
    for f, tau, g in ((bright, blast * 0.35, 1.0), (bright * 0.35, blast * 0.8, 1.2), (bright * 0.12, blast * 1.7, 1.5)): x += lp(b, f) * np.exp(-t / tau) * g
    x += sweep(dur, boom * 2.6, boom * 0.62, 0.03) * np.exp(-t / (blast * 1.5)) * 1.7 * weight
    x += lp(white(dur), 1500) * np.exp(-t / tail) * 0.3 * weight
    dry = x.copy()
    for d, g in ((0.021, 0.3), (0.037, 0.22), (0.061, 0.17), (0.097, 0.1)): put(x, lp(dry, 2600), d, g)
    if mech: put(x, click(mech[1], 0.06, 0.007), mech[0], 0.35); put(x, click(mech[1] * 0.7, 0.06, 0.009), mech[0] + 0.03, 0.25)
    x = np.tanh(x * drive) * (0.55 + 0.45 * np.exp(-t / 0.2))
    save(name, lp(x, 13000), 0.95, 0.08)


def weapons():
    shot("shot_mr7", 78, 0.7, 7500, 0.062, 0.9)
    shot("shot_kd12", 62, 0.8, 6200, 0.082, 1.2, (0.055, 2000))
    shot("shot_wasp", 105, 0.55, 7800, 0.045, 0.65, (0.032, 3000), 0.12, 2.7)
    shot("shot_mauler", 48, 1.0, 5200, 0.12, 1.6, None, 0.26, 3.8)
    shot("shot_warden", 60, 0.95, 7000, 0.09, 1.25, (0.055, 1900), 0.24, 3.4)
    shot("shot_longbow", 42, 1.35, 7600, 0.13, 1.8, None, 0.38, 4)
    shot("shot_c17", 115, 0.5, 8200, 0.042, 0.6, (0.03, 3300), 0.11, 2.6)
    x = lp(white(0.35), 3800) * env(0.35, 0.0008, 0.028) + 0.7 * sweep(0.35, 210, 80, 0.02) * env(0.35, 0.001, 0.035)
    put(x, click(2600, 0.06, 0.008), 0.03, 0.45); put(x, click(1900, 0.06, 0.009), 0.062, 0.35)
    save("shot_sup", x, 0.7)
    far = lp(white(1.8), 700) * env(1.8, 0.006, 0.12) * 1.4 + lp(white(1.8), 260) * env(1.8, 0.05, 0.5) + 0.8 * sweep(1.8, 95, 40, 0.06) * env(1.8, 0.004, 0.15)
    for d, g in ((0.18, 0.35), (0.33, 0.25), (0.52, 0.18)): put(far, lp(far.copy(), 420), d, g)
    save("shot_far", far, 0.8, 0.2)
    b = white(2.6); t = T(2.6)
    x = lp(b, 9000) * np.exp(-t / 0.05) + 1.4 * lp(b, 1400) * np.exp(-t / 0.22) + 1.8 * lp(b, 300) * np.exp(-t / 0.55) + 2.4 * sweep(2.6, 110, 26, 0.08) * np.exp(-t / 0.4)
    for _ in range(46): put(x, bp(white(0.03), 900, 5200) * env(0.03, 0.001, 0.006), 0.25 + R.random() ** 1.6 * 1.7, 0.1 + 0.2 * R.random())
    save("boom", np.tanh(x * 2.6), 0.97, 0.4)
    save("boom_far", lp(np.tanh(x * 1.6), 380), 0.85, 0.4)


def handling():
    def seq(name, d, parts, scrape=()):
        x = np.zeros(int(d * SR))
        for at, f, g in parts: put(x, click(f, 0.09, 0.011), at, g)
        for at, l, f, g in scrape: put(x, bp(white(l), f * 0.6, f * 1.6) * np.sin(np.pi * T(l) / l) ** 1.5, at, g)
        x += 0.02 * lp(white(d), 2500) * np.sin(np.pi * T(d) / d)
        save(name, x, 0.7)
    seq("mag_out", 0.4, [(0.02, 2300, 0.8), (0.07, 1300, 0.5), (0.2, 900, 0.25)], [(0.06, 0.16, 2300, 0.18)])
    seq("mag_in", 0.4, [(0.1, 1000, 0.7), (0.15, 1900, 1), (0.165, 750, 0.8)], [(0.0, 0.12, 2000, 0.16)])
    seq("rack", 0.42, [(0.03, 1700, 0.7), (0.12, 1200, 0.5), (0.24, 1500, 1), (0.255, 800, 0.9)], [(0.03, 0.1, 2600, 0.3), (0.17, 0.08, 3000, 0.3)])
    seq("bolt", 0.62, [(0.03, 2100, 0.6), (0.14, 1300, 0.7), (0.36, 1500, 0.8), (0.47, 2300, 0.8), (0.48, 900, 0.7)], [(0.06, 0.1, 2300, 0.3), (0.28, 0.1, 2500, 0.3)])
    seq("pump", 0.45, [(0.04, 1100, 0.9), (0.05, 600, 0.8), (0.24, 1300, 1), (0.25, 700, 0.9)], [(0.05, 0.1, 1500, 0.35), (0.16, 0.09, 1700, 0.35)])
    seq("shell", 0.26, [(0.05, 1500, 0.7), (0.12, 2400, 0.8), (0.13, 1000, 0.5)], [(0.05, 0.08, 1800, 0.2)])
    seq("dry", 0.12, [(0.005, 2900, 1)])
    seq("switch", 0.34, [(0.2, 1100, 0.25), (0.24, 2100, 0.18)], [(0.02, 0.28, 900, 0.5)])
    seq("pin", 0.3, [(0.02, 4200, 0.6), (0.14, 3100, 0.7)], [(0.03, 0.1, 4500, 0.2)])
    seq("light_switch", 0.1, [(0.004, 1900, 1), (0.02, 1200, 0.5)])
    seq("bounce", 0.2, [(0.0, 1500, 0.8), (0.004, 520, 1)])
    save("casing", ring(0.45, [5200, 7900, 11200], 0.06, 3) * 0.6 + put(np.zeros(int(0.45 * SR)), ring(0.2, [5600, 8300], 0.03, 4), 0.11, 0.5), 0.35)
    for i, g in enumerate((1, 1.12, 0.9)):
        d = 0.34
        save(f"foot_concrete{i}", lp(white(d), 520 * g) * env(d, 0.004, 0.03) * 1.8 + bp(white(d), 1500 * g, 5200) * env(d, 0.002, 0.016) * 0.5 + put(np.zeros(int(d * SR)), bp(white(0.12), 1800, 6000) * np.sin(np.pi * T(0.12) / 0.12) ** 2, 0.06, 0.13), 0.6)
        save(f"foot_metal{i}", lp(white(d), 480) * env(d, 0.003, 0.03) * 1.3 + ring(d, [212 * g, 361 * g, 590 * g, 1130 * g, 1710 * g], 0.09, i) * 0.3 + bp(white(d), 1500, 5000) * env(d, 0.002, 0.012) * 0.4, 0.6)
        save(f"foot_wood{i}", lp(white(d), 340 * g) * env(d, 0.003, 0.045) * 2.2 + sweep(d, 160 * g, 85, 0.03) * env(d, 0.002, 0.05) * 0.9 + bp(white(d), 900, 3000) * env(d, 0.002, 0.014) * 0.4, 0.6)
        crunch = np.zeros(int(d * SR))
        for _ in range(26): put(crunch, bp(white(0.02), 900, 5200) * env(0.02, 0.001, 0.004), R.random() ** 1.3 * 0.17, R.random())
        save(f"foot_dirt{i}", lp(white(d), 420 * g) * env(d, 0.006, 0.05) * 1.4 + crunch * 0.6, 0.55)
    save("land", lp(white(0.5), 260) * env(0.5, 0.003, 0.09) * 2 + sweep(0.5, 120, 48, 0.04) * env(0.5, 0.002, 0.08) + bp(white(0.5), 900, 4200) * env(0.5, 0.002, 0.05) * 0.35, 0.8)
    save("cloth", bp(white(0.4), 500, 3400) * np.sin(np.pi * T(0.4) / 0.4) ** 2 * (0.6 + 0.4 * np.sin(T(0.4) * 70)), 0.35)


def movement():
    # Own random numbers, so that adding this leaves every other sound as it is
    r = np.random.default_rng(77)
    d, t = 0.95, T(0.95)
    n = lambda: r.standard_normal(len(t))
    grit = bp(n(), 700, 4800) * np.abs(lp(n(), 38)) * 9
    x = bp(n(), 260, 2100) * 0.8 + grit * 0.5 + lp(n(), 240) * 0.9
    x *= np.minimum(1, t / 0.03) * np.exp(-t / 0.36) * np.clip((d - t) / 0.25, 0, 1)
    thump = lp(n(), 210) * env(d, 0.003, 0.05) * 1.6
    save("slide", x + thump, 0.7, 0.1)


def impacts():
    for i in range(2):
        d = 0.35
        deb = np.zeros(int(d * SR))
        for _ in range(16): put(deb, click(2500 + R.random() * 3500, 0.02, 0.003, 0.2), 0.02 + R.random() ** 1.5 * 0.28, 0.25 * R.random())
        save(f"hit_concrete{i}", hp(white(d), 900) * env(d, 0.0004, 0.014) + lp(white(d), 600) * env(d, 0.001, 0.03) * 1.2 + deb, 0.8)
        f = 900 + 500 * i
        save(f"hit_metal{i}", hp(white(d), 1500) * env(d, 0.0003, 0.008) + ring(d, [f, f * 1.47, f * 2.09, f * 2.96, f * 4.1], 0.08, 20 + i) * 0.6, 0.8)
    save("hit_wood", bp(white(0.25), 300, 2600) * env(0.25, 0.0005, 0.018) * 1.6 + sweep(0.25, 420, 170, 0.02) * env(0.25, 0.001, 0.03), 0.75)
    save("hit_dirt", lp(white(0.3), 900) * env(0.3, 0.002, 0.045), 0.7)
    save("hit_flesh", lp(white(0.25), 700) * env(0.25, 0.001, 0.028) * 1.4 + bp(white(0.25), 1200, 3200) * env(0.25, 0.001, 0.012) * 0.5, 0.75)
    g = np.zeros(int(1.3 * SR))
    put(g, hp(white(0.06), 2200) * env(0.06, 0.0005, 0.02), 0, 1.4)
    for _ in range(60): f = 2400 + R.random() * 6500; put(g, ring(0.16, [f, f * 1.34, f * 1.83], 0.02, int(f)), R.random() ** 2 * 1.0, 0.3 * R.random())
    save("glass", g, 0.8)
    t = T(0.22)
    save("whiz", bp(white(0.22), 1800, 7000) * np.exp(-((t - 0.05) / 0.028) ** 2) + put(np.zeros(int(0.22 * SR)), hp(white(0.004), 2500), 0.045, 1.6), 0.7)
    d = 0.75
    t = T(d)
    creak = np.sin(2 * np.pi * np.cumsum(180 + 60 * np.sin(t * 9) + 40 * R.random(len(t))) / SR) * np.sin(np.pi * t / d) ** 2
    x = 0.25 * lp(creak, 1500); put(x, click(1500, 0.08, 0.012), 0.02, 0.8); put(x, lp(white(0.15), 380) * env(0.15, 0.002, 0.03), 0.52, 1.4); put(x, click(900, 0.08, 0.012), 0.53, 0.6)
    save("door", x, 0.7)


def interface():
    t = T(0.09)
    save("ui_hover", np.sin(2 * np.pi * 1150 * t) * env(0.09, 0.001, 0.008), 0.18)
    save("ui_click", click(1700, 0.09, 0.01, 0.4) + 0.4 * np.sin(2 * np.pi * 640 * t) * env(0.09, 0.001, 0.02), 0.4)
    save("hitmark", click(3100, 0.08, 0.006, 0.8), 0.5)
    save("headmark", click(2300, 0.16, 0.012) + 0.6 * ring(0.16, [2900, 4400], 0.03, 5), 0.6)
    save("killmark", put(put(np.zeros(int(0.3 * SR)), click(1300, 0.12, 0.016), 0, 1), click(1900, 0.12, 0.018), 0.075, 0.9), 0.65)
    t = T(0.14); save("beep", np.sign(np.sin(2 * np.pi * 2050 * t)) * 0.4 * np.minimum(1, (0.14 - t) / 0.01) + np.sin(2 * np.pi * 2050 * t), 0.5)
    x = np.zeros(int(0.62 * SR))
    for i, f in enumerate((1320, 1320, 1760)): tt = T(0.11); put(x, np.sin(2 * np.pi * f * tt) * np.minimum(1, (0.11 - tt) / 0.02), i * 0.15)
    save("plant", x + 0.1 * bp(white(0.62), 900, 3000) * (np.abs(x) > 0.01), 0.5)
    # Two-tone squelch as on a duty radio
    x = 0.5 * bp(white(0.55), 700, 2900) * env(0.55, 0.005, 0.25)
    tt = T(0.12); put(x, np.sin(2 * np.pi * 980 * tt), 0.04, 0.7); put(x, np.sin(2 * np.pi * 1310 * tt), 0.18, 0.7)
    save("radio", x, 0.45)
    save("pickup", put(click(1000, 0.3, 0.014) + 0.25 * bp(white(0.3), 700, 3200) * np.sin(np.pi * T(0.3) / 0.3) ** 2, click(1800, 0.1, 0.012), 0.13, 0.7), 0.6)
    save("heart", put(np.zeros(int(0.7 * SR)), sweep(0.2, 90, 42, 0.03) * env(0.2, 0.005, 0.05), 0) + put(np.zeros(int(0.7 * SR)), sweep(0.2, 80, 38, 0.03) * env(0.2, 0.005, 0.05), 0.2, 0.7), 0.8)
    save("hurt", lp(white(0.3), 520) * env(0.3, 0.001, 0.05) * 1.5 + sweep(0.3, 150, 55, 0.03) * env(0.3, 0.001, 0.06), 0.85)
    d = 0.42; t = T(d)
    save("breath", bp(white(d), 450, 2300) * np.sin(np.pi * t / d) ** 2, 0.3)


def ambience():
    D, X = 12.0, 2.0

    def loop(name, x, peak):
        n, k = int(D * SR), int(X * SR)
        f = np.sqrt(np.linspace(0, 1, k))
        y = x[:n].copy(); y[:k] = x[:k] * f + x[n:n + k] * f[::-1]
        save(name, y, peak, 0)
    d = D + X
    t = T(d)

    def lfo(lo, seed):
        r = np.random.default_rng(seed)
        return 1 + lo * sum(np.sin(2 * np.pi * (0.05 + 0.23 * r.random()) * t + 6 * r.random()) for _ in range(4)) / 4
    wind = lp(hp(white(d), 90), 480) * lfo(0.8, 1) + 0.25 * bp(white(d), 500, 1300) * lfo(1.2, 2)
    loop("amb_yard", wind + 0.18 * np.sin(2 * np.pi * 50 * t) + 0.08 * np.sin(2 * np.pi * 100 * t), 0.5)
    rain = hp(white(d), 1300) * 0.6 + bp(white(d), 350, 1500) * 0.4
    for _ in range(420): put(rain, click(1500 + 4500 * R.random(), 0.02, 0.003, 0.5), R.random() * (d - 0.1), 1.2 * R.random())
    loop("amb_city", rain + 0.5 * wind, 0.5)
    forest = 0.8 * wind + 0.5 * bp(white(d), 1500, 5000) * lfo(1.1, 3) ** 2 * 0.4
    for _ in range(9):
        f, at = 2500 + 2200 * R.random(), R.random() * (d - 1)
        for k in range(R.integers(2, 6)):
            tt = T(0.09); put(forest, np.sin(2 * np.pi * (f * tt + 500 * np.sin(tt * 60) / 60)) * np.sin(np.pi * tt / 0.09) ** 2, at + k * 0.14, 0.09 + 0.12 * R.random())
    loop("amb_forest", forest, 0.45)
    loop("amb_base", wind * 0.8 + 0.25 * lp(np.sign(np.sin(2 * np.pi * 58 * t)), 240), 0.45)
    hum = sum(np.sin(2 * np.pi * f * t) * g for f, g in ((50, 1), (100, 0.6), (150, 0.25), (237, 0.1), (300, 0.1))) * 0.22 + 0.7 * lp(white(d), 240) + 0.12 * bp(white(d), 600, 1500) * lfo(0.5, 5)
    for _ in range(7): put(hum, ring(0.7, [820 + 900 * R.random(), 2600], 0.07, 9) * env(0.7, 0.001, 0.1), R.random() * (d - 1), 0.16)
    loop("amb_bunker", hum, 0.5)


if __name__ == "__main__":
    weapons(); handling(); movement(); impacts(); interface(); ambience()
