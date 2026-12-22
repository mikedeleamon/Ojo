#!/usr/bin/env python3
"""Compose Ojo's ten short ads for Instagram Reels and TikTok (1080x1920, 30 fps).

Every ad is real app footage (Simulator recordings of the 1.3.0 app on the demo
account) laid over one of the app's own sky loops, with one feature per ad, a
hook on the first frame, and an end card with the App Store badge.

    python3 scripts/whats-new-video/ads/compose_ads.py              # all ten
    python3 scripts/whats-new-video/ads/compose_ads.py --only 01 05
    python3 scripts/whats-new-video/ads/compose_ads.py --paid       # end cards without "Link in bio"
    python3 scripts/whats-new-video/ads/compose_ads.py --sheet      # contact sheets of what's rendered
    python3 scripts/whats-new-video/ads/compose_ads.py --trial      # ad 10 shows the free-trial button

Footage: ads/footage/<take>.mov (recorded with ads/rec.sh). Output: ads/out/.
Coordinates in BEATS are recording pixels (1206x2622) and recording seconds.
"""
from __future__ import annotations

import argparse
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
VIDEO = HERE.parent
ROOT = HERE.parents[2]
FOOTAGE = HERE / "footage"
OUT = HERE / "out"
WORK = HERE / "work"
LOOPS = ROOT / "scripts/visual-library/work/dist/loops"
FONTS = ROOT / "assets/fonts"
ICON = ROOT / "assets/ojo_app_icon@1x.png"
BADGE = VIDEO / "assets/app-store-badge.png"  # Apple's badge, unaltered

W, H, FPS = 1080, 1920, 30
SRC_W, SRC_H = 1206, 2622
# Reels/TikTok cover roughly the top 250 px, the bottom 350 px and a right column.
SAFE_TOP, SAFE_BOTTOM = 270, H - 350
PANEL_W, PANEL_RADIUS = 920, 48
CAP_GAP = 40          # caption bottom to panel top
NOTE_H = 46           # footnote line under the panel
FADE = 0.3            # dissolve between beats (and the dip into the end card)
END_SECS = 3.0
DRIFT = 0.035         # slow push-in on beats with a fixed camera

SERIF = FONTS / "DMSerifDisplay-Regular.ttf"
SANS = FONTS / "Outfit_400Regular.ttf"
SANS_MED = FONTS / "Outfit_500Medium.ttf"


@dataclass
class Beat:
    src: str                       # footage take
    a: float                       # recording start (s)
    b: float                       # recording end (s); b == a holds that frame
    dur: float                     # seconds on screen
    cam: object                    # (cx, cy, zoom) or [(t, (cx, cy, zoom)), ...]
    head: str
    sub: str | None = None
    taps: list = field(default_factory=list)   # (from s, to s, x, y) on the recording
    panel_h: int | None = None     # shorter panel, centred in the space


@dataclass
class Ad:
    num: str
    slug: str
    loop: str
    beats: list
    tagline: str
    offer: str
    note: str


FREE = "Free on iPhone."
PRO = "Ojo Pro: $2.99 a month or $19.99 a year."
DEMO_WX = "Demo account and demo weather. Sequence shortened."
DEMO = "Demo account. Sequence shortened."


def ads(trial: bool) -> list[Ad]:
    price_beat = (
        Beat("paywall", 20.0, 23.6, 3.4, (603, 1800, 1.0), "$2.99 a month,\nor $19.99 a year.", "That’s $1.66 a month.",
             taps=[(21.3, 21.75, 870, 1720)], panel_h=700)
        if trial else
        Beat("paywall", 20.0, 23.6, 3.4, (603, 1555, 1.0), "$2.99 a month,\nor $19.99 a year.", "That’s $1.66 a month.",
             taps=[(21.3, 21.75, 870, 1720)], panel_h=470)
    )
    return [
        Ad("01", "layers", "sky.dawn", [
            Beat("layers", 0.3, 3.4, 3.0, (603, 1270, 1.0), "40° at 7 AM.\n76° by 2 PM.", "So what do you wear?"),
            Beat("layers", 11.5, 11.5, 2.6, (603, 950, 1.0), "Ojo builds the outfit\nfrom your own closet."),
            Beat("layers", 13.2, 18.6, 5.0, [(0, (603, 960, 1.0)), (1.4, (603, 960, 1.0)), (2.4, (603, 1040, 1.2))],
                 "Then tells you when\nto lose the jacket.", "And when it goes back on."),
        ], "Dress for the whole day,\nnot just the morning.", FREE, DEMO_WX),

        Ad("02", "rain", "rain", [
            Beat("rain", 0.4, 3.2, 2.6, (603, 1300, 1.0), "Will it rain before\nyou get to the train?"),
            Beat("rain", 3.2, 7.4, 3.6, [(0, (603, 1300, 1.0)), (0.7, (603, 1300, 1.0)), (1.5, (560, 1660, 1.25))],
                 "Ojo shows the rain\nminute by minute.", taps=[(3.3, 3.75, 150, 1740)]),
            Beat("rain", 22.6, 24.8, 2.2, (603, 1150, 1.0), "Swap in the rain coat.", taps=[(22.65, 23.8, 887, 752)]),
            Beat("rain", 31.2, 33.9, 2.4, [(0, (603, 1550, 1.0)), (1.25, (603, 1550, 1.0)), (1.85, (603, 900, 1.0))],
                 "Swap in the rain coat.", taps=[(32.45, 32.9, 600, 1730)]),
            Beat("rain", 37.0, 43.0, 3.8, (603, 880, 1.15), "Keep it on till\nthe rain clears.", "Ojo tells you when to shed it."),
        ], "Dressed for the rain\nbefore it starts.", FREE, DEMO_WX),

        Ad("03", "widgets", "sky.dawnGold", [
            Beat("widgets", 0.2, 3.4, 3.0, (603, 860, 1.0), "Stop checking the weather\njust to get dressed."),
            Beat("widgets", 3.4, 5.3, 2.6, (603, 1250, 1.3), "Your outfit and when to layer,\nright on your Home Screen."),
            Beat("widgets", 5.25, 8.5, 2.6, (603, 900, 1.0), "Tap for the whole day.", taps=[(5.3, 5.7, 600, 500)]),
        ], "Get dressed\nat a glance.", FREE, DEMO_WX),

        Ad("04", "tomorrow", "snow", [
            Beat("tomorrow", 0.3, 3.5, 2.6, (603, 950, 1.0), "11 PM. No idea what\nto wear tomorrow?"),
            Beat("tomorrow", 7.0, 9.4, 2.4, (603, 900, 1.0), "After 5 PM, keep scrolling\ninto tomorrow."),
            Beat("tomorrow", 15.8, 19.6, 2.8, (603, 1050, 1.0), "Snow all day.\n27° high.", "Now you know tonight."),
            Beat("tomorrow", 26.0, 28.8, 3.0, (603, 1100, 1.0), "Tomorrow’s outfit,\npicked before bed."),
        ], "Wake up already knowing\nwhat to wear.", FREE, DEMO),

        Ad("05", "outfit", "sky.goldenHour", [
            Beat("outfit", 0.2, 3.0, 2.6, (603, 1180, 1.0), "Full closet.\nNothing to wear."),
            Beat("outfit", 2.9, 9.2, 3.6, (603, 1180, 1.0), "Pick where you’re going.\nOjo picks the outfit.",
                 taps=[(2.95, 3.35, 411, 729), (5.05, 5.45, 798, 729)]),
            Beat("outfit", 24.8, 28.4, 2.8, (603, 1550, 1.0), "Not feeling the shoes?\nSwap them.", taps=[(27.0, 27.45, 600, 1946)]),
            Beat("outfit", 33.6, 37.6, 3.2, (603, 1000, 1.0), "One tap logs it.", "Ojo learns what you actually wear.",
                 taps=[(34.15, 34.55, 600, 1225)]),
        ], "Your closet, styled for\ntoday’s weather.", FREE, DEMO_WX),

        Ad("06", "import", "sky.clearDay", [
            Beat("import", 19.5, 29.5, 2.6, (603, 1150, 1.0), "Add up to 20 pieces\nat once.", "Straight from your camera roll."),
            Beat("import", 32.3, 40.0, 2.8, (603, 900, 1.0), "Ojo works out\nwhat each piece is.", taps=[(32.45, 32.95, 1078, 430)]),
            Beat("import", 131.0, 135.6, 3.4, (603, 1180, 1.2), "Not sure what it is?\nPick one of three guesses.",
                 taps=[(133.55, 134.0, 801, 1190)]),
        ], "Snap it. Sort it.\nWear it.", "Free for your first 40 pieces.", DEMO),

        Ad("07", "trip", "sky.sunset", [
            Beat("trip", 3.0, 15.0, 2.6, (603, 700, 1.0), "Packing for New York\nin December?"),
            Beat("trip", 19.0, 30.0, 2.0, (603, 1300, 1.0), "Pick your dates."),
            Beat("trip", 55.3, 60.8, 3.0, [(0, (603, 1450, 1.0)), (0.5, (603, 1450, 1.0)), (1.3, (603, 1250, 1.0))],
                 "Ojo checks the forecast\nfor every day.", taps=[(55.35, 55.75, 600, 2030)]),
            Beat("trip", 98.0, 104.0, 3.0, (603, 1110, 1.1), "Then it writes\nyour packing list.", taps=[(102.2, 102.65, 128, 1120)]),
            Beat("trip", 115.0, 118.0, 2.6, (603, 1150, 1.0), "Free plans one trip at a time.\nOjo Pro keeps every trip."),
        ], "Pack for the weather\nyou’ll actually get.", FREE, DEMO),

        Ad("08", "styledna", "sky.afterglow", [
            Beat("styledna", 0.3, 1.9, 2.8, (603, 580, 1.0), "What’s your style\nactually called?", panel_h=600),
            Beat("insights", 15.0, 15.0, 2.6, (603, 1350, 1.0), "Learned from the outfits\nyou actually wore."),
            Beat("styledna", 2.0, 6.6, 3.2, (603, 1760, 1.0), "Then share it\nto your Story.", taps=[(3.95, 4.35, 350, 1310)]),
        ], "Meet your\nStyle DNA.", PRO, DEMO),

        Ad("09", "insights", "sky.blueHour", [
            Beat("insights", 0.3, 3.4, 2.8, (603, 1060, 1.0), "53 pieces.\nOnly 29 worn this quarter."),
            Beat("insights", 22.0, 22.0, 2.8, (603, 800, 1.2), "That tee: $0.25 a wear.\nThat jacket: $171."),
            Beat("insights", 27.6, 28.98, 2.4, (603, 870, 1.1), "Pieces you never wear?\nQueue them to donate.",
                 taps=[(28.3, 28.7, 986, 924)]),
            Beat("insights", 28.96, 28.96, 2.4, (603, 2000, 1.0), "Pieces you never wear?\nQueue them to donate.", panel_h=620),
        ], "Wear more of what\nyou already own.", FREE, DEMO),

        Ad("10", "paywall", "sky.lowSun", [
            Beat("paywall", 0.5, 4.6, 3.0, (603, 1880, 1.0), "What does $1.66 a month\nactually get you?",
                 taps=[(3.85, 4.3, 180, 2330)]),
            Beat("paywall", 5.0, 11.5, 2.8, (603, 1100, 1.0), "Your Style DNA, learned\nfrom what you wear."),
            Beat("paywall", 14.0, 17.0, 3.0, (603, 950, 1.0), "Free covers 40 pieces,\none closet and one trip.", "Pro takes the limits off."),
            price_beat,
        ], "Start free. Upgrade when\nyou outgrow it.", PRO, DEMO),
    ]


# ---------------------------------------------------------------- drawing

def font(path: Path, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(path), size)


def fit(path: Path, text: str, size: int, max_w: int, spacing: int) -> ImageFont.FreeTypeFont:
    d = ImageDraw.Draw(Image.new("L", (8, 8)))
    while size > 40:
        f = font(path, size)
        box = d.multiline_textbbox((0, 0), text, font=f, spacing=spacing, align="center")
        if box[2] - box[0] <= max_w:
            return f
        size -= 2
    return font(path, size)


def text_block(img: Image.Image, cx: int, top: int, text: str, fnt, fill, spacing: int) -> int:
    """White text with a soft wide shadow plus a tight one, so it holds on pale skies.
    Returns the y below the block."""
    d = ImageDraw.Draw(img)
    box = d.multiline_textbbox((0, 0), text, font=fnt, spacing=spacing, align="center")
    tw, th = box[2] - box[0], box[3] - box[1]
    x, y = cx - tw // 2 - box[0], top - box[1]
    for blur, alpha, dy in ((14, 120, 4), (3, 70, 2)):
        sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).multiline_text((x, y + dy), text, font=fnt, fill=(6, 16, 34, alpha), spacing=spacing, align="center")
        img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(blur)))
    ImageDraw.Draw(img).multiline_text((x, y), text, font=fnt, fill=fill, spacing=spacing, align="center")
    return top + th


def caption_layer(head: str, sub: str | None, hook: bool = False) -> tuple[Image.Image, int]:
    """The caption as a W x 420 layer placed at SAFE_TOP; returns it and its bottom (frame y).
    The hook (first beat) is set larger: it is the frame that has to stop the scroll."""
    img = Image.new("RGBA", (W, 420), (0, 0, 0, 0))
    hf = fit(SERIF, head, 94 if hook else 82, 980 if hook else 960, 10)
    bottom = text_block(img, W // 2, 4, head, hf, (255, 255, 255, 255), 10)
    if sub:
        sf = fit(SANS_MED, sub, 42, 960, 8)
        bottom = text_block(img, W // 2, bottom + 24, sub, sf, (255, 255, 255, 236), 8)
    assert bottom < 400, f"caption too tall: {head!r}"
    return img, SAFE_TOP - 4 + bottom


def note_layer(text: str) -> Image.Image:
    img = Image.new("RGBA", (W, NOTE_H), (0, 0, 0, 0))
    text_block(img, W // 2, 10, text, font(SANS, 26), (255, 255, 255, 205), 0)
    return img


def end_card(ad: Ad, paid: bool) -> Image.Image:
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    icon = Image.open(ICON).convert("RGBA").resize((190, 190), Image.LANCZOS)
    m = Image.new("L", icon.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, 189, 189), radius=43, fill=255)
    icon.putalpha(m)
    img.alpha_composite(icon, ((W - 190) // 2, SAFE_TOP + 20))
    y = text_block(img, W // 2, SAFE_TOP + 250, "Ojo", font(SERIF, 112), (255, 255, 255, 255), 0)
    y = text_block(img, W // 2, y + 26, "Outfit Forecast", font(SANS_MED, 42), (255, 255, 255, 235), 0)
    y = text_block(img, W // 2, y + 80, ad.tagline, fit(SERIF, ad.tagline, 70, 960, 12), (255, 255, 255, 255), 12)
    y = text_block(img, W // 2, y + 44, ad.offer, fit(SANS_MED, ad.offer, 38, 960, 0), (255, 255, 255, 235), 0)
    badge = Image.open(BADGE).convert("RGBA")
    bw = 380
    badge = badge.resize((bw, round(badge.height * bw / badge.width)), Image.LANCZOS)
    by = y + 52
    img.alpha_composite(badge, ((W - bw) // 2, by))
    bottom = by + badge.height
    if not paid:
        bottom = text_block(img, W // 2, bottom + 30, "Link in bio", font(SANS_MED, 36), (255, 255, 255, 240), 0)
    assert bottom <= SAFE_BOTTOM, f"end card for {ad.slug} runs into the bottom UI zone ({bottom})"
    return img


def scrim() -> Image.Image:
    """Navy wash over the sky: stronger behind the caption and the footnote/end-card lines."""
    ys = np.arange(H, dtype=np.float32)
    top = np.interp(ys, [0, 200, 700, 1000], [0.42, 0.40, 0.20, 0.16])
    bottom = np.interp(ys, [1300, 1560, 1920], [0.0, 0.18, 0.26])
    a = np.clip(top + bottom, 0, 1)
    arr = np.zeros((H, W, 4), dtype=np.uint8)
    arr[..., 0], arr[..., 1], arr[..., 2] = 8, 18, 38
    arr[..., 3] = np.repeat((a[:, None] * 255).astype(np.uint8), W, axis=1)
    return Image.fromarray(arr, "RGBA")


def ring_img(d: int = 132) -> Image.Image:
    img = Image.new("RGBA", (d, d), (0, 0, 0, 0))
    g = ImageDraw.Draw(img)
    g.ellipse((8, 8, d - 9, d - 9), fill=(255, 255, 255, 70), outline=(255, 255, 255, 240), width=7)
    return img.filter(ImageFilter.GaussianBlur(0.6))


def rounded_mask(w: int, h: int) -> Image.Image:
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), radius=PANEL_RADIUS, fill=255)
    return m


def shadow_for(w: int, h: int) -> tuple[Image.Image, int]:
    pad = 60
    s = Image.new("RGBA", (w + 2 * pad, h + 2 * pad), (0, 0, 0, 0))
    ImageDraw.Draw(s).rounded_rectangle((pad, pad + 14, pad + w, pad + h + 14), radius=PANEL_RADIUS, fill=(4, 12, 28, 110))
    return s.filter(ImageFilter.GaussianBlur(26)), pad


def scale_alpha(img: Image.Image, a: float) -> Image.Image:
    if a >= 0.999:
        return img
    out = img.copy()
    out.putalpha(img.getchannel("A").point(lambda v: int(v * a)))
    return out


def _ease(u: float) -> float:
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def cam_at(beat: Beat, u: float) -> tuple[float, float, float]:
    if isinstance(beat.cam, tuple):
        cx, cy, z = beat.cam
        return cx, cy, z * (1 + DRIFT * u / beat.dur)
    keys = beat.cam
    if u <= keys[0][0]:
        return keys[0][1]
    for (t0, p), (t1, q) in zip(keys, keys[1:]):
        if u <= t1:
            k = _ease((u - t0) / (t1 - t0))
            return tuple(p[i] + (q[i] - p[i]) * k for i in range(3))
    return keys[-1][1]


# ---------------------------------------------------------------- media

def frames(beat: Beat):
    """Recording frames for the beat, already retimed to its duration."""
    src = FOOTAGE / f"{beat.src}.mov"
    size = SRC_W * SRC_H * 3
    if beat.b - beat.a < 0.05:
        # a held frame: the first frame at or after `a` (Simulator takes only write frames on change)
        raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{beat.a:.3f}", "-i", str(src), "-frames:v", "1",
                              "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
        if len(raw) < size:
            raw = subprocess.run(["ffmpeg", "-v", "error", "-sseof", "-0.05", "-i", str(src), "-frames:v", "1",
                                  "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
        held = Image.frombytes("RGB", (SRC_W, SRC_H), raw[:size])
        while True:
            yield held
    n = int(round(beat.dur * FPS)) + 2
    ss = max(0.0, beat.a - 8)
    a = beat.a - ss
    k = beat.dur / (beat.b - beat.a)
    vf = (f"fps=60,trim=start={a:.3f}:end={beat.b - ss:.3f},setpts=(PTS-STARTPTS)*{k:.6f},fps={FPS},"
          f"tpad=stop_mode=clone:stop_duration={beat.dur + 1}")
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-ss", f"{ss:.3f}", "-i", str(src), "-vf", vf, "-frames:v", str(n),
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    last = None
    while True:
        raw = p.stdout.read(size)
        if len(raw) < size:
            break
        last = Image.frombytes("RGB", (SRC_W, SRC_H), raw)
        yield last
    p.kill()
    while last is not None:      # never run dry: hold the last frame
        yield last


def sky(loop: str, n: int):
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-stream_loop", "-1", "-i", str(LOOPS / f"{loop}.mp4"),
                          "-vf", f"fps={FPS},scale={W}:{H}:flags=bicubic", "-frames:v", str(n),
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    size = W * H * 3
    last = None
    while True:
        raw = p.stdout.read(size)
        if len(raw) < size:
            break
        last = Image.frombytes("RGB", (W, H), raw)
        yield last
    while last is not None:
        yield last


# ---------------------------------------------------------------- render

def render(ad: Ad, paid: bool) -> Path:
    OUT.mkdir(parents=True, exist_ok=True)
    caps = [caption_layer(b.head, b.sub, hook=(k == 0)) for k, b in enumerate(ad.beats)]
    area_top = max(c[1] for c in caps) + CAP_GAP
    area_bottom = SAFE_BOTTOM - NOTE_H
    area_h = area_bottom - area_top
    note = note_layer(ad.note)
    card = end_card(ad, paid)
    ring = ring_img()
    wash = scrim()

    # timeline: each beat starts FADE before the previous one ends; the end card last
    starts, t = [], 0.0
    for b in ad.beats:
        starts.append(t)
        t += b.dur - FADE
    end_start = t
    total = end_start + END_SECS
    n = int(round(total * FPS))

    panels = []
    for b in ad.beats:
        ph = min(b.panel_h or area_h, area_h)
        ph -= ph % 2
        top = area_top + (area_h - ph) // 2
        sh, pad = shadow_for(PANEL_W, ph)
        panels.append(dict(ph=ph, top=top, mask=rounded_mask(PANEL_W, ph), shadow=sh, pad=pad))

    readers: dict[int, object] = {}
    bg = sky(ad.loop, n + 2)
    out = OUT / f"{ad.num}-{ad.slug}{'-paid' if paid else ''}.mp4"
    enc = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
         "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-map", "0:v", "-map", "1:a", "-shortest",
         "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-profile:v", "high",
         "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(out)],
        stdin=subprocess.PIPE)

    def draw_beat(frame: Image.Image, i: int, u: float, alpha: float, cap_alpha: float) -> None:
        b, P = ad.beats[i], panels[i]
        if i not in readers:
            readers[i] = frames(b)
        src = next(readers[i])
        cx, cy, z = cam_at(b, u)
        s = PANEL_W / SRC_W * z
        vw, vh = PANEL_W / s, P["ph"] / s
        cx = min(max(cx, vw / 2), SRC_W - vw / 2) if vw <= SRC_W else SRC_W / 2
        cy = min(max(cy, vh / 2), SRC_H - vh / 2) if vh <= SRC_H else SRC_H / 2
        box = (cx - vw / 2, cy - vh / 2, cx + vw / 2, cy + vh / 2)
        view = src.resize((PANEL_W, P["ph"]), Image.BICUBIC, box=box).convert("RGBA")
        # touch marks, at the recording time this output frame shows
        rec_t = b.a + (b.b - b.a) * min(1.0, u / b.dur)
        for (t0, t1, x, y) in b.taps:
            if t0 <= rec_t <= t1:
                env = min(1.0, (rec_t - t0) / 0.08, (t1 - rec_t) / 0.12)
                d = int(ring.width * (0.82 + 0.18 * _ease((rec_t - t0) / 0.2)))
                r = scale_alpha(ring.resize((d, d), Image.BICUBIC), max(0.0, env))
                view.alpha_composite(r, (int((x - box[0]) * s - d / 2), int((y - box[1]) * s - d / 2)))
        view.putalpha(P["mask"] if alpha >= 0.999 else P["mask"].point(lambda v: int(v * alpha)))
        px = (W - PANEL_W) // 2
        frame.alpha_composite(scale_alpha(P["shadow"], alpha), (px - P["pad"], P["top"] - P["pad"]))
        frame.alpha_composite(view, (px, P["top"]))
        if cap_alpha > 0:
            frame.alpha_composite(scale_alpha(caps[i][0], cap_alpha), (0, SAFE_TOP - 4))

    for f in range(n):
        t = f / FPS
        frame = next(bg).convert("RGBA")
        frame.alpha_composite(wash)
        last = len(ad.beats) - 1
        if t < end_start + FADE:
            active = [i for i, s0 in enumerate(starts) if s0 <= t < s0 + ad.beats[i].dur]
            if t >= end_start and last not in active:
                active.append(last)          # the last beat plays on under the end dissolve
            # dip: the last beat is gone by mid-dissolve, then the end card comes up
            out_a = 1.0 - _ease(min(1.0, 2 * (t - end_start) / FADE)) if t >= end_start else 1.0
            for j, i in enumerate(active):
                u = t - starts[i]
                newer = j == len(active) - 1 and len(active) > 1
                k = (u / FADE) if newer else 1.0
                a = _ease(k) if newer else 1.0
                key = (ad.beats[i].head, ad.beats[i].sub)
                if newer:
                    prev_key = (ad.beats[i - 1].head, ad.beats[i - 1].sub)
                    cap_a = 1.0 if key == prev_key else _ease(max(0.0, 2 * k - 1))
                elif len(active) > 1:
                    nxt = active[j + 1]
                    nk = (t - starts[nxt]) / FADE
                    same = (ad.beats[nxt].head, ad.beats[nxt].sub) == key
                    cap_a = 0.0 if same else 1.0 - _ease(min(1.0, 2 * nk))
                else:
                    cap_a = 1.0
                fade = out_a if i == last else 1.0
                draw_beat(frame, i, u, a * fade, cap_a * fade)
            frame.alpha_composite(scale_alpha(note, out_a), (0, area_bottom))
        if t >= end_start:
            frame.alpha_composite(scale_alpha(card, _ease(max(0.0, 2 * (t - end_start) / FADE - 1))))
        if f == 0:
            frame.convert("RGB").save(OUT / f"{ad.num}-{ad.slug}-cover.jpg", quality=92)
        enc.stdin.write(frame.convert("RGB").tobytes())
    enc.stdin.close()
    enc.wait()
    for r in readers.values():
        r.close()
    print(f"wrote {out.relative_to(ROOT)} ({total:.1f}s)")
    return out


def sheet(path: Path) -> None:
    """One frame per second, for review."""
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                               capture_output=True, text=True).stdout)
    shots = []
    t = 0.0
    while t < dur:
        raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.2f}", "-i", str(path), "-frames:v", "1",
                              "-vf", "scale=270:480", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
        if len(raw) == 270 * 480 * 3:
            shots.append((t, Image.frombytes("RGB", (270, 480), raw)))
        t += 1.0
    cols = 8
    rows = (len(shots) + cols - 1) // cols
    img = Image.new("RGB", (cols * 274, rows * 500), (20, 20, 20))
    d = ImageDraw.Draw(img)
    for k, (t, im) in enumerate(shots):
        x, y = (k % cols) * 274, (k // cols) * 500
        img.paste(im, (x, y))
        d.text((x + 4, y + 482), f"{t:.0f}s", fill=(255, 255, 0))
    img.save(path.with_name(path.stem + "-sheet.jpg"), quality=85)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--paid", action="store_true")
    ap.add_argument("--trial", action="store_true")
    ap.add_argument("--sheet", action="store_true")
    a = ap.parse_args()
    for ad in ads(a.trial):
        if a.only and ad.num not in a.only and ad.slug not in a.only:
            continue
        if a.sheet:
            p = OUT / f"{ad.num}-{ad.slug}{'-paid' if a.paid else ''}.mp4"
            if p.exists():
                sheet(p)
                print(f"sheet {p.stem}")
        else:
            render(ad, a.paid)
