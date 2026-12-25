#!/usr/bin/env python3
"""Готовит записи оркестра для музыки игры.

    python3 tools/samples.py <папка с VSCO-2-CE> <папка с VCSL>

Нужны ffmpeg и numpy. Из библиотек Versilian (CC0) берутся файлы из списков ниже. У нот измеряется высота, и они
подстраиваются ровно под полутон; протяжным вшивается бесшовная петля; громкость нот набора выравнивается. Хор и пэд
синтезируются здесь же. Каждый набор — один файл audio/<набор>.mp3, где записи идут подряд, а js/music-bank.js хранит,
где какая: [нота, начало, длина, период петли].
"""
import fcntl, hashlib, json, os, re, subprocess, sys
import numpy as np

RATE = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAP = 0.1    # тишина между записями
MARK = 0.03  # щелчок в начале файла: по нему игра узнаёт, на сколько декодер MP3 сдвинул звук
NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}

V, C = 'vsco', 'vcsl'
STR, AERO, STRUCK, DRUM = 'Strings/', 'Aerophones/', 'Idiophones/Struck Idiophones/', 'Membranophones/Struck Membranophones/'
KNOCK = 'VSCO 1 Percussion/drums/other/ethnic/giant/'
# набор: (вид, сдвиг названий по октавам, качество MP3, [(библиотека, шаблон, имена)]); sus — тянется, hit — затухает само (сек)
SETS = {
    'strings': ('sus', 1, 5, [(V, STR + 'Cello Section/susvib/susvib_%s_v3_1.wav', 'C1 E1 G1 B1 D2 F2 A2'),
                              (V, STR + 'Viola Section/susvib/ViolaEns_susvib_%s_v2_1.wav', 'B2'),
                              (V, STR + 'Violin Section/susVib/VlnEns_susVib_%s_v2.wav', 'D3 F#3 A3 C4 E4 G4 B4')]),
    'trem': ('sus', 1, 6, [(V, STR + 'Cello Section/trem/trem_%s_v2_1.wav', 'E1 A2'), (V, STR + 'Violin Section/Trem/VlnEns_Trem_%s_v2.wav', 'D3 A3 E4')]),
    'violin': ('sus', 0, 5, [(V, STR + 'Solo Violin/Arco Vib/LLVln_ArcoVib_%s_f.wav', 'G3 C4 E4 A4 C5 E5 A5 C6 E6')]),
    'horn': ('sus', 1, 6, [(V, 'Brass/F Horn/sus/MOHorn_sus_%s_v2_1.wav', 'C1 G1 A#1 D2 F2 A2 C3'),
                           (V, 'Brass/F Horn/sus/MOHorn_sus_%s_v1_1.wav', 'D4 F4')]),
    'brass': ('sus', 1, 6, [(V, 'Brass/Tenor Trombone/sus/tenortbn_sus_%s_v2_1.wav', 'A#0 D#1 A#1 D2 F2 C3 F3')]),
    'flute': ('sus', 1, 6, [(V, 'Woodwinds/Flute/susvib/LDFlute_susvib_%s_v1_1.wav', 'C3 E3 A3 C4 E4 A4 C5 E5')]),
    'oboe': ('sus', 1, 6, [(V, 'Woodwinds/Oboe/Vib/Oboe_Vib_%s_v1_Main.wav', 'A#2 D3 F3 A#3 D4 F4 A#4 D5')]),
    'clarinet': ('sus', 1, 6, [(V, 'Woodwinds/Clarinet/susLong/DCClar_susLong_%s_v2_rr1_sum.wav', 'D2 F2 A#2 D3 A#3 D4')]),
    'harmonica': ('sus', 1, 5, [(C, AERO + 'Free Aerophones/Harmonica-Hohner-Super64/Sustains/Vib/Hohner-Super64_Vib_%s.wav', 'E3 G3 C4 E4 G4 C5')]),
    'glass': ('sus', 1, 6, [(C, 'Idiophones/Friction Idiophones/Wine Glasses/Sustains/Slow/glass%s_Main.wav', '1_D#4_Slow_1 2_F#4_Slow_1 3_A#4_Slow_1 4_D5_Slow_2')]),
    'organ': ('sus', 1, 6, [(C, AERO + 'Edge-blown Aerophones/Pipe Organ/Quiet/NT5_Man3Quiet_%s_rr1.wav', 'C2 F#2 C3 F#3 C4 F#4')]),
    'bowed': (3.4, 1, 6, [(C, STRUCK + 'Vibraphone/Bowed/Vibes_bowed_%s_rr1_Main.wav', 'E3 G3 D4 A4 E5')]),
    'harp': (2.6, 0, 6, [(C, 'Chordophones/Composite Chordophones/Concert Harp/KSHarp_%s1.wav', 'G1_f D2_mf A2_mf E3_mf B3_mf F4_mf C5_mf G5_mf D6_mf')]),
    'glock': (1.8, 1, 6, [(C, STRUCK + 'Glockenspiel/glock_medium_%s_01.wav', 'G4 C5 G5 C6')]),
    'chimes': (2.8, 1, 6, [(C, STRUCK + 'Hand Chimes/sus_%s_r01_main.wav', 'C3 F#3 C4 F#4 C5')]),
    'tubular': (3.4, 1, 6, [(C, STRUCK + 'Tubular Bells 1/chimes_%s.wav', 'C3_f_rr1 F#3_fff_rr1 C4_ff_rr2')]),
    'pizz': (0.6, 1, 6, [(V, STR + 'Cello Section/pizzT/pizzT_%s_v2_RR1.wav', 'C1 G1 D2 A2'), (V, STR + 'Violin Section/Pizz/VlnEns_Pizz_%s_v2_rr1.wav', 'D3 A3 E4 B4')]),
    'spic': (0.42, 1, 6, [(V, STR + 'Cello Section/spic/spic_%s_v2_RR1.wav', 'C1 G1 D2 A2'), (V, STR + 'Violin Section/Spic/VlnEns_Spic_%s_v2_rr1.wav', 'D3 A3 E4 B4'),
                          (V, STR + 'Cello Section/spic/spic_%s_v2_RR2.wav', 'C1 G1 D2 A2'), (V, STR + 'Violin Section/Spic/VlnEns_Spic_%s_v2_rr2.wav', 'D3 A3 E4 B4')]),
    'bass': (1.5, 1, 6, [(V, STR + 'Solo Contrabass/Pizz/BKCtbss_Pizz_%s.wav', 'E0_v3_rr1 A#0_v3_rr1 E1_v3_rr1 A1_v1_rr1 E2_v1_rr1')]),
    # у литавр сильнее всех звучит не основной тон, а квинта над ним: их высота измерена и вписана
    'timpani': (1.9, {'2': 46.82, '3': 49.5, '4': 52.42}, 6, [(V, 'Percussion/Timpani/Timpani%s_Hit_v3_rr1_Sum.wav', '2 3 4')]),
    'harpsi': (1.6, 1, 6, [(C, 'Chordophones/Zithers/Harpsichord, English/Sustains/Normal/ZuckermannKitHarpsi_Normal_Sus_%s_rr1.wav', 'C2 E2 A#2 E3 A#3 E4 A#4')]),
    'piano': (2.4, 1, 6, [(C, 'Chordophones/Zithers/Upright Piano, Knight/Sustains/Player_vl2_rr1_%s.wav', 'A1 C#2 F2 A2 C#3 F3 A3 C#4 F4 A4 C#5 F5')]),
    'marimba': (0.9, 1, 6, [(C, STRUCK + 'Marimba/Marimba_hit_Outrigger_%s_med_01.wav', 'F1 C2 G2 B2 F3 C4 G4 B4 F5')]),
    # у кенийской калимбы свой, не темперированный строй: высота каждого язычка измерена
    'kalimba': (1.2, {'B2_k8': 58.92, 'C#3_k7': 61.2, 'D#3_k6': 63.09, 'F#3_k5': 66.17, 'G#3_k4': 68.44, 'B3_k3': 71.18, 'C#4_k2': 73.2, 'D#4_k13': 75.27,
                      'F#4_k14': 78.36, 'A4_k1': 80.64, 'B4_k15': 83.52}, 6,
                [(C, 'Idiophones/Plucked Idiophones/Kalimba, Kenya/Mbira6_Normal_MainSpirit_%s_vl3_rr2.wav', 'B2_k8 C#3_k7 D#3_k6 F#3_k5 G#3_k4 B3_k3 C#4_k2 D#4_k13 F#4_k14 A4_k1 B4_k15')]),
}
# удары и шумы без высоты: имя: (длина, библиотека, файл)
HITS = {
    'boom1': (1.8, V, KNOCK + 'mallet/EthnicLargeMallet_hit_mf_1.wav'), 'boom2': (2.2, V, KNOCK + 'mallet/EthnicLargeMallet_hit_ff_1.wav'),
    'taiko1': (1.2, V, KNOCK + 'sticks/EthnicLargeSticks_hit_mp_1.wav'), 'taiko2': (1.4, V, KNOCK + 'sticks/EthnicLargeSticks_hit_f_1.wav'), 'taiko3': (1.4, V, KNOCK + 'sticks/EthnicLargeSticks_hit_f_2.wav'),
    'frame1': (0.9, C, DRUM + 'Frame Drum/HDrumL_Hit_v2_rr1_Sum.wav'), 'frame2': (1.0, C, DRUM + 'Frame Drum/HDrumL_Hit_v3_rr1_Sum.wav'),
    'framehi1': (0.5, C, DRUM + 'Frame Drum/HDrumS_HitMuted_v2_rr1_Sum.wav'), 'framehi2': (0.5, C, DRUM + 'Frame Drum/HDrumS_HitMuted_v3_rr1_Sum.wav'),
    'dum1': (0.6, C, DRUM + 'Darbuka/Darbuka_1_hit_vl1_rr1.wav'), 'dum2': (0.6, C, DRUM + 'Darbuka/Darbuka_1_hit_vl2_rr1.wav'),
    'tek1': (0.3, C, DRUM + 'Darbuka/Darbuka_3_hit_vl1_rr1.wav'), 'tek2': (0.3, C, DRUM + 'Darbuka/Darbuka_3_hit_vl2_rr1.wav'), 'tek3': (0.3, C, DRUM + 'Darbuka/Darbuka_3_hit_vl2_rr2.wav'),
    'rope1': (0.45, C, DRUM + 'Snare Drum, Rope Tension/Low/RopeSnare_low_sn_Main_vl1_rr1.wav'), 'rope2': (0.45, C, DRUM + 'Snare Drum, Rope Tension/Low/RopeSnare_low_sn_Main_vl2_rr1.wav'),
    'rope3': (0.45, C, DRUM + 'Snare Drum, Rope Tension/Low/RopeSnare_low_sn_Main_vl2_rr2.wav'), 'rope4': (0.6, C, DRUM + 'Snare Drum, Rope Tension/Low/RopeSnare_low_sn_Main_vl3_rr1.wav'),
    'anvil': (0.9, C, STRUCK + 'Anvil/Anvil_Hit1_v2_rr1_Mid.wav'), 'brake': (0.7, C, STRUCK + 'Brake Drum/BrakeDrum1_Hammer_v2_rr1_Mid.wav'),
    'wood1': (0.18, C, STRUCK + 'Woodblock/wood_click_mp.wav'), 'wood2': (0.18, C, STRUCK + 'Woodblock/wood_click2_mp.wav'), 'ratchet': (0.7, C, STRUCK + 'Ratchet/Ratchet1_Crank_rr1_Mid.wav'),
    'log1': (0.4, V, 'Percussion/LogDrumLo_MedM_v2_rr1_Sum.wav'), 'log2': (0.4, V, 'Percussion/LogDrumHi_MedM_v2_rr1_Sum.wav'),
    'tri1': (1.6, C, STRUCK + 'Triangles/Legacy/1/triangle1_hit_mp.wav'), 'tri2': (0.2, C, STRUCK + 'Triangles/Legacy/1/triangle1_hit_mp_muted1.wav'),
    'tamb1': (0.35, V, 'Percussion/Tamb1-Hit_v1_rr1_Sum.wav'), 'tamb2': (0.4, V, 'Percussion/Tamb1-Hit_v2_rr1_Sum.wav'), 'sleigh': (0.5, C, STRUCK + 'Sleigh Bells/Sleighbells_Hit_rr1_Mid.wav'),
    'clash': (2.6, C, STRUCK + 'Clash Cymbals 1/cymbal_crash1_ff2.wav'), 'sizzle': (2.4, C, STRUCK + 'Suspended Cymbal 1/susCymb1_hit_mp1.wav'),
    'cresc': (None, C, STRUCK + 'Suspended Cymbal 1/susCymb1_cresc_2s.wav'), 'gong': (4.5, C, STRUCK + 'Gong 1/gong_mf.wav'),
    'chimeup': (3.0, C, STRUCK + 'Mark Trees/Legacy/windchimes_asc1.wav'), 'chimedown': (3.0, C, STRUCK + 'Mark Trees/Legacy/windchimes_desc1.wav'),
    'hat1': (0.12, C, STRUCK + 'Hi-Hat Cymbal/HiHat_HitC_v2_rr1_Mid.wav'), 'hat2': (0.12, C, STRUCK + 'Hi-Hat Cymbal/HiHat_HitC_v4_rr1_Mid.wav'), 'hato': (0.5, C, STRUCK + 'Hi-Hat Cymbal/HiHat_HitO_rr1_Mid.wav'),
    'shk1': (0.16, C, STRUCK + 'Shaker, Small/Mid_ShakerHighFaster_Down_rr1.wav'), 'shk2': (0.16, C, STRUCK + 'Shaker, Small/Mid_ShakerHighFaster_Up_rr1.wav'),
    'conga': (0.45, C, DRUM + 'Conga/Conga_HitN_v2_rr1_Sum.wav'), 'quinto': (0.4, C, DRUM + 'Conga/Quinto_HitN_v2_rr1_Sum.wav'),
    'tumba': (0.6, C, DRUM + 'Conga/Tumba_HitN_v2_rr1_Sum.wav'), 'slap': (0.3, C, DRUM + 'Conga/Conga_HitFM_v2_rr1_Sum.wav'),
    'snare1': (0.35, C, DRUM + 'Snare Drum, Modern 1/Snare2_HitSN_v5_rr1_Mid.wav'), 'snare2': (0.4, C, DRUM + 'Snare Drum, Modern 1/Snare2_HitSN_v9_rr1_Mid.wav'),
    'clap1': (0.25, C, STRUCK + 'Claps/Clap_rr1.wav'), 'clap2': (0.25, C, STRUCK + 'Claps/Clap_rr2.wav'),
    'troll': (2.6, V, 'Percussion/Timpani/Rolls/Timpani2_Roll_v3_rr1_Sum.wav'),
}


def ff(args, data=None):
    p = subprocess.run(['ffmpeg', '-v', 'error', *args], input=data, stdout=subprocess.PIPE, check=True)
    return p.stdout


def read(path):
    raw = ff(['-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(RATE), '-'])
    return np.frombuffer(raw, np.float32).astype(np.float64)


def stretch(x, ratio):
    """Ускорить запись в ratio раз (выше и короче)."""
    if abs(ratio - 1) < 2e-5:
        return x
    raw = ff(['-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-af', f'asetrate={round(RATE * ratio)},aresample={RATE}:filter_size=64',
              '-f', 'f32le', '-ac', '1', '-'], x.astype(np.float32).tobytes())
    return np.frombuffer(raw, np.float32).astype(np.float64)


def rms(x, win):
    n = max(1, int(win * RATE))
    c = np.cumsum(np.concatenate([[0], x * x]))
    i = np.arange(len(x))
    a, b = np.maximum(0, i - n // 2), np.minimum(len(x), i + n // 2 + 1)
    return np.sqrt((c[b] - c[a]) / (b - a) + 1e-18)


def hz(m): return 440 * 2 ** ((m - 69) / 12)


def spectrum(x, a, dur):
    s = x[int(a * RATE):int((a + dur) * RATE)]
    n = 1 << 19
    return np.abs(np.fft.rfft(s * np.hanning(len(s)), n)), n


def peak_cents(X, n, f, width=45):
    """Насколько центов пик у частоты f выше неё, и его сила."""
    a, b = int(f * 2 ** (-width / 1200) * n / RATE), int(f * 2 ** (width / 1200) * n / RATE) + 2
    seg = X[a:b] ** 2
    i = int(np.argmax(seg))
    lo, hi = max(0, i - 30), min(len(seg), i + 31)
    w = seg[lo:hi]
    k = a + lo + float((np.arange(len(w)) * w).sum() / w.sum())
    return 1200 * np.log2(k * RATE / n / f), float(seg[i])


def tuning(x, midi, sus):
    """Высота записи в долях полутона от ожидаемой: по первым гармоникам, у ударных — по основному тону."""
    X, n = spectrum(x, 0.35 if sus else 0.06, min(2.0 if sus else 0.8, len(x) / RATE - 0.4))
    got = [peak_cents(X, n, hz(midi) * h) for h in (range(1, 6) if sus else (1,))]
    return sum(c * p for c, p in got) / sum(p for _, p in got)


def check_octave(x, midi, sus):
    """Название файла не должно врать на октаву: сколько в спектре нечётных гармоник против чётных и что под нотой."""
    X, n = spectrum(x, 0.3 if sus else 0.05, min(1.5 if sus else 0.7, len(x) / RATE - 0.35))
    e = lambda f: peak_cents(X, n, f)[1]
    f = hz(midi)
    odd, even = sum(e(f * h) for h in (1, 3, 5)), sum(e(f * h) for h in (2, 4, 6))
    below = sum(e(f * h / 2) for h in (1, 3, 5))
    return odd / (odd + even), below / (odd + even)


def trim(x, level=0.06):
    env = rms(x, 0.006)
    i = int(np.argmax(env > level * np.percentile(env, 98)))
    i = max(0, i - int(0.004 * RATE))
    y = x[i:].copy()
    k = int(0.003 * RATE)
    y[:k] *= np.linspace(0, 1, k)
    return y


def loop(x, amin=0.55, amax=1.2, pmin=1.5, pmax=2.3, xf=0.35, margin=0.14):
    """Вшивает петлю: после отметки a сигнал повторяется с периодом p; хвост длиннее периода на margin."""
    x = x - x.mean()
    lim = int(min(len(x) / RATE, amax + pmax + 0.2) * RATE)
    x = x[:lim].copy()
    env = rms(x, 0.45)                                   # ровная громкость: без «волн» на стыке
    ref = np.median(env[int(0.5 * RATE):])
    g = np.clip(ref / env, 0.4, 2.5)
    k = np.clip((np.arange(len(x)) / RATE - 0.25) / 0.35, 0, 1)
    x *= 1 + (g - 1) * k
    n = int(xf * RATE)
    best = (-2, 0, 0)
    for a in np.arange(amin, amax, 0.05):
        ia = int(a * RATE)
        head = x[ia - n:ia]
        lo, hi = ia + int(pmin * RATE), min(len(x), ia + int(pmax * RATE))
        if hi - lo < n:
            continue
        seg = x[lo - n:hi]
        size = 1 << int(np.ceil(np.log2(len(seg) + n)))
        cor = np.fft.irfft(np.fft.rfft(seg, size) * np.conj(np.fft.rfft(head, size)), size)[:len(seg) - n]
        c = np.cumsum(np.concatenate([[0], seg * seg]))
        en = np.sqrt((c[n:n + len(cor)] - c[:len(cor)]) * (head @ head)) + 1e-12
        r = cor / en
        i = int(np.argmax(r))
        if r[i] > best[0]:
            best = (float(r[i]), ia, lo + i - ia)
    r, a, p = best
    end = a + p
    w = np.linspace(0, 1, n)
    y = x[:end].copy()
    w2 = np.sin(w * np.pi / 2) ** 2 if r > 0.5 else w
    norm = 1 / np.sqrt(w2 ** 2 + (1 - w2) ** 2 + 2 * max(r, 0) * w2 * (1 - w2))
    y[end - n:end] = (x[end - n:end] * (1 - w2) + x[a - n:a] * w2) * norm
    m = int(margin * RATE)
    return np.concatenate([y, y[a:a + m]]), p / RATE, r


def fade(x, dur, tail=0.35):
    x = x[:int(dur * RATE)].copy() if dur else x.copy()
    k = min(len(x) // 2, int(tail * RATE * (min(1, (dur or 1) / 1.5))))
    x[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    return x


def choir(midi, dur=4.2, voices=9, seed=1):
    """Хор на «а»: у каждого голоса своя высота, вибрато и фазы; гармоники проходят через форманты."""
    r = np.random.default_rng(seed * 1000 + midi)
    t = np.arange(int(dur * RATE)) / RATE
    man = midi < 60
    form = [(650, 90, 1), (1080, 100, 0.5), (2650, 170, 0.16), (3300, 200, 0.12)] if man else [(780, 110, 1), (1220, 120, 0.45), (2900, 200, 0.16), (3900, 260, 0.1)]
    out = np.zeros(len(t))
    for v in range(voices):
        drift = np.interp(t, np.arange(0, dur + 0.5, 0.5), r.normal(0, 4, int(dur / 0.5) + 2)[:len(np.arange(0, dur + 0.5, 0.5))])
        vib = 16 * np.clip((t - 0.25) / 0.8, 0, 1) * np.sin(2 * np.pi * r.uniform(4.9, 6.1) * t + r.uniform(0, 6.28))
        f = hz(midi) * 2 ** ((r.normal(0, 7) + drift + vib) / 1200)
        ph = 2 * np.pi * np.cumsum(f) / RATE
        k = r.uniform(0.96, 1.05)
        late = r.uniform(0, 0.09)
        env = np.clip((t - late) / 0.3, 0, 1) ** 1.5
        for h in range(1, int(min(40, 5200 / hz(midi))) + 1):
            fh = f * h
            g = sum(a / (1 + ((fh - F * k) / B) ** 2) for F, B, a in form) + 0.05
            out += np.sin(ph * h + r.uniform(0, 6.28)) * g * h ** -0.75 * env
        air = r.normal(0, 1, len(t)) * env
        X = np.fft.rfft(air)
        fr = np.fft.rfftfreq(len(t), 1 / RATE)
        out += np.fft.irfft(X * sum(a / (1 + ((fr - F) / (B * 3)) ** 2) for F, B, a in form), len(t)) * 0.05
    return out / np.abs(out).max()


def pad(midi, dur=4.4, seed=2):
    """Тёплый пэд: семь расстроенных пил через мягкий фильтр, который медленно дышит, и чистая октава сверху."""
    r = np.random.default_rng(seed * 1000 + midi)
    t = np.arange(int(dur * RATE)) / RATE
    out = np.zeros(len(t))
    cut = 900 + 6 * (midi - 48) + 260 * np.sin(2 * np.pi * t / 3.7 + 1)
    for d in (-13, -8, -3, 0, 4, 9, 14):
        f = hz(midi) * 2 ** (d / 1200)
        for h in range(1, int(min(48, 6000 / f)) + 1):
            out += np.sin(2 * np.pi * f * h * t + r.uniform(0, 6.28)) / h / np.sqrt(1 + (f * h / cut) ** 4)
    out += 0.9 * np.sin(2 * np.pi * hz(midi + 12) * t) * (0.7 + 0.3 * np.sin(2 * np.pi * 0.31 * t))
    return out * np.clip(t / 0.25, 0, 1) / np.abs(out).max()


def whale(seed, dur=4.6):
    """Песня кита: стон, который плавно ходит по высоте, с хрипотцой и далёким эхом."""
    r = np.random.default_rng(seed)
    t = np.arange(int(dur * RATE)) / RATE
    pts = {1: [150, 210, 330, 300, 190, 140], 2: [420, 380, 240, 260, 210, 170]}[seed]
    f = np.interp(t, np.linspace(0, dur * 0.8, len(pts)), pts)
    f = np.convolve(np.pad(f, 8000, 'edge'), np.hanning(16001) / np.hanning(16001).sum(), 'valid')[:len(t)]
    ph = 2 * np.pi * np.cumsum(f * (1 + 0.012 * np.sin(2 * np.pi * 5.1 * t))) / RATE
    x = np.sin(ph) + 0.35 * np.sin(2 * ph + 0.5) + 0.12 * np.sin(3 * ph) + 0.05 * np.sin(ph * 5.02)
    x *= (1 + 0.25 * np.sin(2 * np.pi * 23 * t) * (t < 1.2)) * np.interp(t, [0, 0.5, dur * 0.6, dur * 0.85, dur], [0, 1, 0.8, 0, 0])
    y = x.copy()
    for d, g in ((0.19, 0.5), (0.41, 0.4), (0.67, 0.3), (0.98, 0.2)):
        k = int(d * RATE)
        y[k:] += x[:-k] * g
    return fade(y, dur, 0.5)


def bubbles(dur=2.4, seed=5):
    """Стайка пузырей: каждый — короткий тон, который уходит вверх."""
    r = np.random.default_rng(seed)
    out = np.zeros(int((dur + 0.3) * RATE))
    for at in np.sort(r.uniform(0, dur, 26) ** 1.3 / dur ** 0.3):
        f, d = r.uniform(420, 1500), r.uniform(0.03, 0.09)
        t = np.arange(int(d * 3 * RATE)) / RATE
        b = np.sin(2 * np.pi * f * (t + 1.6 * t * t / d * 0.35)) * np.exp(-t / d) * np.clip(t / 0.003, 0, 1) * r.uniform(0.3, 1)
        i = int(at * RATE)
        out[i:i + len(b)] += b[:len(out) - i]
    return out


def low(midi, dur=3.6):
    """Синтезаторный бас: чистый низ и мягкая пила над ним, чтобы его было слышно и на телефоне."""
    t = np.arange(int(dur * RATE)) / RATE
    out = 1.1 * np.sin(2 * np.pi * hz(midi) * t)
    for d in (-6, 5):
        f = hz(midi) * 2 ** (d / 1200)
        cut = 260 + 900 * np.exp(-t / 0.16)
        for h in range(1, int(min(40, 4000 / f)) + 1):
            out += 0.55 * np.sin(2 * np.pi * f * h * t + h * 0.7) / h / np.sqrt(1 + (f * h / cut) ** 4)
    return out * np.clip(t / 0.006, 0, 1) / np.abs(out).max()


def synpluck(midi, dur=0.7):
    """Синтезаторный щипок для бегущих фигур: пила через быстро закрывающийся фильтр."""
    t = np.arange(int(dur * RATE)) / RATE
    out = np.zeros(len(t))
    cut = 500 + 3800 * np.exp(-t / 0.07)
    for d in (-7, 6):
        f = hz(midi) * 2 ** (d / 1200)
        for h in range(1, int(min(50, 9000 / f)) + 1):
            out += np.sin(2 * np.pi * f * h * t + h * 0.3) / h / np.sqrt(1 + (f * h / cut) ** 4)
    return out * np.clip(t / 0.003, 0, 1) * np.exp(-t / 0.22)


def kick(dur=0.45):
    t = np.arange(int(dur * RATE)) / RATE
    f = 47 + 110 * np.exp(-t / 0.022)
    x = np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-t / 0.13)
    return np.tanh(1.7 * x + 0.12 * np.random.default_rng(3).normal(0, 1, len(t)) * np.exp(-t / 0.004))


def ear(f):
    """Во сколько раз слух ослабляет частоту f: кривая A."""
    return (12194 ** 2 * f ** 4) / ((f ** 2 + 20.6 ** 2) * np.sqrt((f ** 2 + 107.7 ** 2) * (f ** 2 + 737.9 ** 2)) * (f ** 2 + 12194 ** 2))


def loud(x):
    """Громкость на слух: среднеквадратичная после подъёма середины (грубая кривая A)."""
    X = np.fft.rfft(x)
    a = ear(np.fft.rfftfreq(len(x), 1 / RATE) + 1e-9)
    y = np.fft.irfft(X * np.sqrt(a), len(x))
    return float(np.sqrt(np.mean(y ** 2)))


# Мягкость: сколько громкости ноты (дБ от всей) может приходиться на 2–6 кГц — там слух острее всего. Инструменты записаны
# вплотную, и у скрипки или гармоники туда попадало до 80 % звука — из динамика телефона это режет уши. Из зала так
# не слышно: воздух и расстояние съедают верх. Где предел превышен, верх ноты плавно убирается ровно настолько,
# насколько нужно, поэтому и соседние ноты звучат ровнее. Выше 6 кГц предел ещё на 14 дБ строже.
SOFT = {'violin': -13, 'harmonica': -13, 'harpsi': -12, 'strings': -13, 'trem': -13, 'spic': -13, 'bowed': -15, 'glock': -14, 'tubular': -15,
        'flute': -15, 'oboe': -15, 'clarinet': -16, 'harp': -17, 'piano': -17, 'organ': -18, 'kalimba': -18, 'pizz': -17}


def step(f, a, b):
    k = np.clip(np.log2(f / a) / np.log2(b / a), 0, 1)
    return k * k * (3 - 2 * k)


def soften(x, limit, midi):
    """Убирает верх записи, пока на 2–6 кГц не останется limit дБ громкости; возвращает запись и на сколько убрано.
    Основной тон не в счёт: у самых высоких нот он сам там."""
    n = len(x) + RATE // 4                               # запас, чтобы фильтр не завернулся с конца в начало
    X = np.fft.rfft(x, n)
    f = np.fft.rfftfreq(n, 1 / RATE) + 1e-9
    e = np.abs(X) ** 2 * ear(f) ** 2
    mid, top = step(f, 1300, 3400), step(f, 4200, 8400)
    band, high = (f >= max(2000, 1.4 * hz(midi))) & (f < 6000), f >= 6000
    share = lambda p, m: 10 * np.log10(p[m].sum() / p.sum() + 1e-12)
    a = b = 0
    while a < 24 and share(e * 10 ** (-a * mid / 10), band) > limit:
        a += 0.5
    while b < 30 and share(e * 10 ** (-(a * mid + b * top) / 10), high) > limit - 14:
        b += 0.5
    return np.fft.irfft(X * 10 ** (-(a * mid + b * top) / 20), n)[:len(x)], a, b


def peak_loud(x, win=0.25):
    """Громкость самого громкого места: у нарастающей тарелки оно в конце."""
    n = int(win * RATE)
    return max(loud(x[i:i + n]) for i in range(0, max(1, len(x) - n + 1), n // 2))


def tape(name, takes, q):
    """Записи подряд в один MP3 → громкость набора и таблица [нота или имя, начало, длина, период петли]."""
    lv = float(np.mean([loud(x[int(0.3 * RATE):int(1.5 * RATE)] if p or name == 'bowed' else x[:int(0.35 * RATE)]) for _, x, p in takes]))
    out, rows, at = [np.zeros(int(GAP * RATE))], [], GAP
    out[0][int(MARK * RATE)] = 0.95
    for key, x, p in takes:
        rows.append([key, round(at, 4), round(len(x) / RATE, 4)] + ([round(p, 5)] if p else [round(peak_loud(x), 4)] if name == 'hits' else []))
        out += [x, np.zeros(int(GAP * RATE))]
        at += len(x) / RATE + GAP
        at = sum(len(o) for o in out) / RATE
    y = np.concatenate(out).astype(np.float32)
    path = os.path.join(ROOT, 'audio', name + '.mp3')
    ff(['-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-q:a', str(q), '-map_metadata', '-1', path], y.tobytes())
    print(f'{name:10} {len(takes):2} записей {len(y) / RATE:5.1f} с {os.path.getsize(path) // 1024:4} КБ', flush=True)
    at = [int(np.argmax((e := rms(x, 0.012)) > 0.5 * e[:int(0.5 * RATE)].max())) / RATE for _, x, p in takes if p]
    v = hashlib.md5(open(path, 'rb').read()).hexdigest()[:6]
    return {'v': v, 'lv': round(lv, 4), 'at': round(float(np.median(at)), 3) if at else 0, 't': rows}


def note_of(name, octave, x, sus):
    m = re.search(r'([A-G])(#?)(\d)', name)
    midi = 12 * (int(m[3]) + 1 + octave) + NOTE[m[1]] + (1 if m[2] else 0)
    odd, below = check_octave(x, midi, sus)
    return midi, odd, below


def build(name, libs):
    kind, octave, q, groups = SETS[name]
    sus = kind == 'sus'
    takes = []
    for lib, pat, names in groups:
        for nm in names.split():
            x = trim(read(os.path.join(libs[lib], pat % nm)), 0.06 if sus else 0.02)
            if isinstance(octave, dict):
                midi, c, note = round(octave[nm]), 100 * (octave[nm] - round(octave[nm])), ''
            else:
                midi, odd, below = note_of(nm, octave, x, sus)
                note = '' if odd > 0.04 and below < 0.5 else f'  октава? нечётных {odd:.2f}, ниже {below:.2f}'
                c = tuning(x, midi, sus)
            x = stretch(x, 2 ** (-c / 1200))
            if name in SOFT:
                x, a, b = soften(x, SOFT[name], midi)
                note += f'  верх −{a:g} и −{b:g} дБ' if a + b else ''
            p = 0
            if sus:
                x, p, r = loop(x)
                note += f'  стык {r:.2f}'
            else:
                x = fade(x, kind)
            print(f'  {name} {nm:14} → {midi} ({c:+.0f} центов){note}', flush=True)
            takes.append([midi, x, p])
    level(takes, sus)
    return tape(name, sorted(takes, key=lambda t: t[0]), q)


def level(takes, sus):
    for t in takes:
        x = t[1]
        t[1] = x / (loud(x[int(0.3 * RATE):]) if sus else loud(x[:int(0.35 * RATE)]))
    k = 0.89 / max(np.abs(t[1]).max() for t in takes)
    for t in takes:
        t[1] = t[1] * k


def synth(name, fn, notes):
    takes = []
    for m in notes:
        x, p, r = loop(fn(m))
        takes.append([m, x, p])
    level(takes, True)
    return tape(name, takes, 6)


def main():
    libs = {V: sys.argv[1], C: sys.argv[2]}
    only = sys.argv[3].split(',') if len(sys.argv) > 3 else None
    path = os.path.join(ROOT, 'js', 'music-bank.js')
    bank = {}
    for name in SETS:
        if not only or name in only:
            bank[name] = build(name, libs)
    if not only or 'choir' in only:
        bank['choir'] = synth('choir', choir, [48, 53, 58, 63, 68, 73, 78])
    if not only or 'pad' in only:
        bank['pad'] = synth('pad', pad, [43, 48, 53, 58, 63, 68, 73, 78])
    if not only or 'low' in only:
        bank['low'] = synth('low', low, [26, 31, 36, 41, 46])
    if not only or 'syn' in only:
        takes = [[m, fade(synpluck(m), 0.7), 0] for m in range(48, 89, 5)]
        level(takes, False)
        bank['syn'] = tape('syn', takes, 6)
    if not only or 'hits' in only:
        takes = []
        for nm, (dur, lib, f) in HITS.items():
            x = fade(trim(read(os.path.join(libs[lib], f)), 0.02 if dur else 0.002), dur)
            takes.append([nm, x / np.abs(x).max() * 0.89, 0])
        for nm, x in (('whale1', whale(1)), ('whale2', whale(2)), ('bubbles', bubbles()), ('kick', kick())):
            takes.append([nm, x / np.abs(x).max() * 0.89, 0])
        bank['hits'] = tape('hits', takes, 5)
    if not only or 'waves' in only:
        waves = []
        for i in (1, 2):                                 # шум прибоя: океанский барабан
            x = trim(read(os.path.join(libs[C], f'Membranophones/Other Membranophones/Ocean Drum/OceanDrum_Sus_{i}_Mid.wav')), 0.05)[:int(9 * RATE)]
            waves.append(['waves%d' % i, fade(x / np.abs(x).max() * 0.8, len(x) / RATE, 1.2), 0])
        bank['waves'] = tape('waves', waves, 7)
    with open(path, 'a+', encoding='utf8') as f:              # наборы можно готовить параллельно
        fcntl.flock(f, fcntl.LOCK_EX)
        f.seek(0)
        old = re.search(r'AK\.MBank = (.*);\n', f.read(), re.S)
        bank = dict(sorted({**(json.loads(old[1]) if only and old else {}), **bank}.items()))
        body = ',\n'.join('  ' + json.dumps(k) + ': ' + json.dumps(v, separators=(',', ':')) for k, v in bank.items())
        f.truncate(0)
        f.write("'use strict';\n// Сделано tools/samples.py: где в audio/<набор>.mp3 лежит каждая запись — [нота или имя, начало, длина, период петли], с;\n// v — метка версии файла, lv — громкость набора на слух (у hits вместо периода — громкость удара), at — сколько секунд нота набирает звук\n"
                + 'window.AK.MBank = {\n' + body + '\n};\n')


if __name__ == '__main__':
    main()
