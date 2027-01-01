"""Cuts the recorded sounds of LOWCAM from free sound libraries. Needs numpy, scipy, soundfile, git.

  python3 tools/build_recorded.py <folder for the downloaded libraries> [weapons handling steps impacts ambience]

Everything that is not in this file is synthesised by build_audio.py. Licences and credits: docs/assets/SOUND_CREDITS.md
"""
import subprocess
import sys
from math import gcd
from pathlib import Path
import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt, sosfiltfilt

SR = 44100
OUT = Path(__file__).resolve().parent.parent / "apps/web/public/assets/audio"
# Library, fixed version, folder in it
LIBS = {
    "gun": ("https://github.com/buddingmonkey/FreeFirearmsSFXLibrary", "beb2f4041f3d6740fa0aeaf0e71159bd65a78c1b", "Prepared SFX/"),
    "raw": ("https://github.com/buddingmonkey/FreeFirearmsSFXLibrary", "beb2f4041f3d6740fa0aeaf0e71159bd65a78c1b", "Master Tracks/"),
    "ocu": ("https://github.com/facebookincubator/Meta-open-sound", "a35af6ccc89efbb119778d41d12db03ecafb3889", "corpora/oculus-audio-pack/ogg/"),
}
# Loudest 50 ms above 200 Hz in dB, for the surroundings (amb_) the average of everything, so that the balance between sounds stays as it was tuned in the game
LEVEL = {
    "amb_base": -18.7, "amb_bunker": -17.4, "amb_city": -22.1, "amb_forest": -24.2, "amb_yard": -19.4, "bolt": -16.6, "boom": -9.1, "boom_far": -18.6, "bounce": -18.8, "breath": -22.3, "casing": -19.8, "cloth": -20.2, "door": -18.2, "dry": -20.4, "foot_concrete": -19.4, "foot_dirt": -20.4, "foot_metal": -18.5, "foot_wood": -22.4, "glass": -19.7, "hit_dirt": -15.8, "hit_flesh": -17.7, "hit_metal": -17.1, "hurt": -20.4, "land": -20.7, "light_switch": -18.9, "mag_in": -18.4, "mag_out": -19.5, "pickup": -19.4, "pump": -19.7, "rack": -17.6, "shell": -18.4, "shot_c": -8.6, "shot_far": -18.0, "shot_kd": -11.1, "shot_longbow": -12.3, "shot_mauler": -12.5, "shot_mr": -9.3, "shot_sup": -18.6, "shot_warden": -11.7, "shot_wasp": -8.4, "slide": -16.1, "switch": -13.7
}
ROOT = Path()


def fetch(lib, name):
    url, rev, sub = LIBS[lib]
    d = ROOT / url.rsplit("/", 1)[1]
    git = lambda *a: subprocess.run(["git", "-c", "gc.auto=0", "-C", str(d), *a], check=True, capture_output=True)
    if not (d / ".git").exists():
        d.mkdir(parents=True, exist_ok=True)
        git("init", "-q"); git("remote", "add", "origin", url)
        git("config", "remote.origin.promisor", "true"); git("config", "remote.origin.partialclonefilter", "blob:none")
        git("fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", rev)
    f = d / (sub + name)
    if not f.exists(): git("checkout", "-q", rev, "--", sub + name)
    return f


def cut(lib, name, at=0.0, d=None, rate=1.0):
    """One mono piece of a recording. A rate below 1 makes it slower and deeper."""
    x, sr = sf.read(fetch(lib, name))
    x = x.mean(1) if x.ndim > 1 else x
    x = x[int(at * sr):int((at + d) * sr) if d else None]
    to, src = SR, round(sr * rate)
    g = gcd(to, src)
    while max(to, src) / g > 4000: src = round(src / 50) * 50; g = gcd(to, src)
    return resample_poly(x, to // g, src // g)


def onset(x, pre=0.002):
    """Starts a recording right at its first hard sound."""
    i = int(np.argmax(np.abs(x) > np.abs(x).max() * 0.15))
    return x[max(0, i - int(pre * SR)):]


def filt(x, kind, f, order=2): return sosfilt(butter(order, f / (SR / 2), kind, output="sos"), x)
def lp(x, f): return filt(x, "low", f)
def hp(x, f): return filt(x, "high", f)
def norm(x): return x / (np.abs(x).max() + 1e-9)


def squeeze(x, k=0.5, release=0.05):
    """Brings up what follows the first crack, like the automatic level of a small camera: instant down, slow up."""
    w = int(0.002 * SR)
    p = np.abs(np.pad(x, (0, -len(x) % w))).reshape(-1, w).max(1)
    fall = np.exp(-0.002 / release)
    for i in range(1, len(p)): p[i] = max(p[i], p[i - 1] * fall)
    e = np.interp(np.arange(len(x)) / w, np.arange(len(p)), p) / p.max()
    return norm(x * (e + 0.003) ** -k)


def mix(d, *parts):
    """Layers of (sound, gain, start)."""
    y = np.zeros(int(d * SR))
    for x, g, at in parts:
        i = int(at * SR); n = min(len(x), len(y) - i); y[i:i + n] += norm(x)[:n] * g
    return y


def loudness(x, sr):
    y = sosfiltfilt(butter(2, 200 / (sr / 2), "high", output="sos"), x)
    w = min(int(0.05 * sr), len(y))
    return 10 * np.log10(np.convolve(y * y, np.ones(w) / w, "valid").max() + 1e-12)


def level_of(name, x): return 20 * np.log10(np.sqrt(np.mean(x * x))) if name.startswith("amb_") else loudness(x, SR)


def save(name, x, fade=0.03, lead=0.002):
    x = filt(np.array(x, float), "high", 30)
    a, b = int(lead * SR), int(fade * SR)
    if a: x[:a] *= np.linspace(0, 1, a)
    if b: x[-b:] *= np.linspace(1, 0, b) ** 1.5
    x *= 10 ** ((LEVEL[name.rstrip("0123456789")] - level_of(name, x)) / 20)
    # Peaks that no longer fit are rounded off, the way a small microphone does it
    over = np.abs(x) > 0.7
    x[over] = np.sign(x[over]) * (0.7 + 0.2 * np.tanh((np.abs(x[over]) - 0.7) / 0.2))
    sf.write(OUT / f"{name}.mp3", x, SR, format="MP3", subtype="MPEG_LAYER_III", compression_level=0.35)
    print("recorded", name, f"{len(x) / SR:.2f}s", f"peak {np.abs(x).max():.2f}", f"level {level_of(name, x):.1f}/{LEVEL[name.rstrip('0123456789')]}")


def shot(name, near, far, d, room=0.5, thump=0.8, drive=2.5, deep=0.45, k=0.5):
    """The crack from a microphone next to the gun, the echo of the place from one further away, and the same gun slowed down
    for the push in the chest, which microphones in the open hardly pick up. Then the overloaded small microphone."""
    n = int(d * SR)
    # Below 40 Hz there is only wind in the recordings
    piece = lambda g, r=1.0: norm(filt(onset(cut("gun", g, rate=r)), "high", 40, 4)[:n])
    crack = piece(near)
    crack = crack + 0.7 * hp(crack, 2500)
    low = lp(lp(piece(far, deep), 170), 300)
    x = mix(d, (squeeze(mix(d, (crack, 1, 0), (piece(far), room, 0)), k), 1, 0), (squeeze(low, 0.3), thump, 0))
    save(name, np.tanh(norm(x) * drive), d * 0.55)


def weapons():
    shot("shot_mr7", "AR-15/D_32P.wav", "AR-15/D_24P.wav", 0.9, k=0.35)
    shot("shot_kd12", "AK-47/C_28P.wav", "AK-47/C_31P.wav", 1.0, 0.55, 1.0, k=0.35)
    shot("shot_wasp", "Carl Gustav M45/G_31P.wav", "Carl Gustav M45/G_20P.wav", 0.7, 0.4, 0.6, 2.2, 0.55, 0.35)
    shot("shot_mauler", "Nova/O_21P.wav", "Nova/O_17P.wav", 1.4, 0.6, 1.3, 3, 0.4)
    shot("shot_warden", "Marlin 336/I_22P.wav", "Marlin 336/I_17P.wav", 1.3, 0.6, 1.0, 2.8)
    shot("shot_longbow", "1917/B_24P.wav", "Mosin Nagant/M_26P.wav", 1.9, 0.9, 1.3, 3.2, 0.38)
    shot("shot_c17", "Walther PPQ/X_39P.wav", "Walther PPQ/X_31P.wav", 0.7, 0.45, 0.6, 2.2, 0.6)
    hiss, low = onset(cut("raw", "Savage 10 .300 Blackout/T_15.wav", 0.5, 0.6)), onset(cut("gun", "AR-15/D_32P.wav", rate=0.8))
    save("shot_sup", mix(0.45, (lp(hiss, 6500), 1, 0), (squeeze(lp(hp(low, 60), 700)), 0.8, 0)), 0.25)
    far = onset(cut("gun", "Mosin Nagant/M_26P.wav"))[:int(2.0 * SR)]
    save("shot_far", lp(lp(np.tanh(norm(far) * 5), 900), 1400), 1.0, 0.006)
    # No free recording of a grenade: several big guns, slowed down, with real rubble on top
    big = lambda f, r: onset(cut("gun", f, rate=r))
    x = mix(2.6, (big("Nova/O_17P.wav", 0.42), 1, 0), (big("1917/B_16P.wav", 0.3), 1, 0.004), (big("CD/H_16P.wav", 0.8), 0.7, 0), (big("Mosin Nagant/M_26P.wav", 0.5), 0.5, 0.03),
            *((hp(cut("ocu", f"FEETHmn_Shoe{k}Land_OS_0{i}.ogg", rate=r), 300), g, at) for k, i, r, g, at in (("Dirt", 1, 0.7, 0.14, 0.3), ("Dirt", 2, 0.8, 0.12, 0.5), ("Grass", 1, 0.8, 0.08, 0.7), ("Dirt", 1, 0.9, 0.08, 0.95), ("Dirt", 2, 1.1, 0.05, 1.25))))
    x = squeeze(filt(x, "high", 28, 4), 0.3, 0.05)
    save("boom", np.tanh((norm(x) + 1.2 * norm(lp(lp(x, 110), 160))) * 3), 1.2)
    save("boom_far", lp(lp(np.tanh(norm(x) * 3), 420), 600), 1.2, 0.01)


def handling():
    take = lambda name, f, at, d, fade=0.05: save(name, hp(cut("raw", f, at, d), 90), fade, 0.006)
    take("mag_out", "AR-15/D_5.wav", 1.18, 0.46)
    take("mag_in", "AR-15/D_4.wav", 0.92, 0.50)
    take("rack", "AR-15/D_15.wav", 0.24, 0.42)
    take("bolt", "Tikka/W_16.wav", 0.28, 1.0, 0.1)
    take("pump", "Nova/O_6.wav", 1.01, 0.5)
    take("shell", "Nova/O_3.wav", 1.67, 0.42)
    take("dry", "AR-15/D_16.wav", 0.36, 0.14)
    ocu = lambda name, f, at=0.0, d=None, fade=0.06: save(name, hp(cut("ocu", f + ".ogg", at, d), 60), fade)
    ocu("switch", "CLOTHMvmt_MovementWithGear_OS_04", 0.28, 0.45)
    ocu("cloth", "CLOTHMvmt_ClothingMovement_OS_01", 0, 0.6, 0.15)
    ocu("casing", "BLLTShel_ShellCasingConcrete_OS_01", 0, 0.8, 0.2)
    ocu("bounce", "METLImpt_MetalObjDrop_OS_01", 0, 0.4, 0.15)
    ocu("light_switch", "MECHSwtch_SwitchSmallOn_OS_01", 0, 0.25)
    ocu("pickup", "OBJBag_KnapsackNylonOpen_OS_01", 0.06, 0.6, 0.2)
    ocu("door", "DOORWood_FrontDoorOpen_OS_01")
    ocu("glass", "GLASBrk_WindowPaneSmallBreak_OS_01", 0, None, 0.15)
    ocu("breath", "HMNBrth_MaleBreathing_OS_01", 1.02, 0.62, 0.2)


def steps():
    step = lambda s, i: cut("ocu", f"FEETHmn_Shoe{s}Run_OS_0{i + 1}.ogg")
    for i in range(5):
        # Grit under the boot, without which hard floors vanish on a phone speaker
        grit = hp(step("Dirt", i), 1200)
        for s, g in (("Concrete", 0.3), ("Metal", 0.16), ("Wood", 0.12)): save(f"foot_{s.lower()}{i}", mix(0.34, (step(s, i), 1, 0), (grit, g, 0.004)), 0.12)
        save(f"foot_dirt{i}", step("Dirt", i), 0.08)
    o = lambda f: cut("ocu", f + ".ogg")
    save("land", mix(0.6, (o("FEETHmn_ShoeConcreteLand_OS_01"), 1, 0), (o("FEETHmn_ShoeDirtLand_OS_01")[int(0.03 * SR):], 0.4, 0), (o("CLOTHMvmt_MovementWithGear_OS_02"), 0.3, 0)), 0.2)
    save("slide", mix(1.0, (o("FEETHmn_ShoeDirtLand_OS_01")[int(0.03 * SR):], 0.8, 0), (o("FEETHmn_ShoeGrassLand_OS_01"), 0.6, 0.06), (o("FEETHmn_ShoeDirtLand_OS_02")[int(0.05 * SR):], 0.5, 0.22), (o("CLOTHMvmt_MovementWithGear_OS_03"), 0.5, 0)), 0.35)


def impacts():
    o = lambda f, **k: cut("ocu", f + ".ogg", **k)
    save("hit_metal0", o("METLImpt_MetalHitSurface_OS_02", d=0.6), 0.35)
    save("hit_metal1", o("METLImpt_MetalHitSurface_OS_04", d=0.6), 0.35)
    save("hit_dirt", o("FEETHmn_ShoeDirtLand_OS_02", at=0.055, d=0.35), 0.2)
    save("hit_flesh", mix(0.35, (o("FGHTImpt_PunchRegular_OS_03"), 1, 0), (o("GORESqsh_BloodSquishSlimy_OS_04", at=0.34, d=0.2), 0.3, 0.008)), 0.2)
    save("hurt", mix(0.4, (o("FGHTImpt_PunchHarder_OS_01"), 1, 0), (o("CLOTHMvmt_MovementWithGear_OS_02"), 0.25, 0)), 0.2)


def ambience():
    D, X = 20.0, 3.0

    def loop(name, *parts):
        k = int(X * SR); n = int(D * SR)
        x = sum(g * p[:n + k] / np.sqrt(np.mean(p[:n + k] ** 2)) for p, g in parts)
        f = np.sqrt(np.linspace(0, 1, k))
        y = x[:n].copy(); y[:k] = x[:k] * f + x[n:n + k] * f[::-1]
        # The game loops from 0.06 s after the start to 0.06 s before the end, so that much is repeated
        save(name, np.append(y, y[:int(0.12 * SR)]), 0, 0)

    def bed(f):
        """The calmest stretch of a long recording: nothing that would stand out when it comes round again."""
        x, n = cut("ocu", f + "_LOOP_01.ogg"), int((D + X) * SR)
        w = int(0.05 * SR); e = np.sqrt((x[:len(x) // w * w] ** 2).reshape(-1, w).mean(1))
        at = min(range(0, len(x) - n, SR), key=lambda i: e[i // w:(i + n) // w].max() / e[i // w:(i + n) // w].mean())
        return hp(x[at:at + n], 35)
    wind = bed("WINDVege_LightWindTreesBirds")
    loop("amb_yard", (lp(wind, 900), 1), (lp(bed("AMBUrbn_CityAmerican"), 700), 0.5))
    loop("amb_city", (bed("RAIN_CityRain"), 1))
    loop("amb_forest", (bed("AMBForst_Forest"), 1), (bed("WINDVege_WindTreesBirdsFlies"), 0.6))
    loop("amb_base", (lp(wind, 1500), 1), (bed("AMBInd_RoomToneMachineRoom"), 0.35))
    loop("amb_bunker", (bed("AMBInd_RoomToneMachineRoom"), 1), (bed("AMBHome_RoomTone"), 0.5))


NAMES = set(LEVEL)
if __name__ == "__main__":
    ROOT = Path(sys.argv[1]).resolve()
    for part in (weapons, handling, steps, impacts, ambience):
        if len(sys.argv) < 3 or part.__name__ in sys.argv[2:]: part()
