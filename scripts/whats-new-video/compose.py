#!/usr/bin/env python3
"""Compose the Ojo 1.2.0 "What's new" video from real app footage.

Every shot is a recording (or a still) of the app, laid over one of the app's
own sky loops from scripts/visual-library/work/dist/loops, cropped to the UI
that matters, with a white caption on the sky. Script and shot list: docs/video-1.2.0-whats-new.md.

    python3 scripts/whats-new-video/compose.py            # both cuts
    python3 scripts/whats-new-video/compose.py --cut main
    python3 scripts/whats-new-video/compose.py --stills   # one PNG per shot, for review

Footage goes in scripts/whats-new-video/footage/<shot id>.(mov|mp4|png).
A missing shot renders as a labelled placeholder so the cut still builds.
Everything generated lands in scripts/whats-new-video/work/ (gitignored).
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
FOOTAGE = HERE / "footage"
WORK = HERE / "work"
LOOPS = ROOT / "scripts/visual-library/work/dist/loops"
FONTS = ROOT / "assets/fonts"
ICON = ROOT / "assets/ojo_app_icon@1x.png"
BADGE = HERE / "assets/app-store-badge.png"  # Apple's official badge (assets/download-on-the-app-store.svg), rasterized

W, H, FPS = 1080, 1920, 30
# Shots crossfade for FADE seconds. With every duration = k*0.5 + FADE, each cut
# lands on a 0.5 s grid: the beat of a 120 BPM track.
FADE = 0.25

SERIF = FONTS / "DMSerifDisplay-Regular.ttf"
SANS = FONTS / "Outfit_400Regular.ttf"
SANS_MED = FONTS / "Outfit_500Medium.ttf"

# Reels/TikTok safe zone: the app's own UI covers roughly the top 250 px, the
# bottom 350 px and the right ~120 px. Everything that must be read stays inside.
SAFE_TOP = 270
SAFE_BOTTOM = H - 350
PANEL_GAP = 56          # space between the caption and the app panel
PANEL_MAX_W = 920       # centred: 80 px left, 80 px right (the action column overlaps only the edge)
PANEL_RADIUS = 56
ZOOM = 0.05      # the close-up grows from 95% to 100% over each shot
CAP_RISE = 36    # px the caption rises as it fades in
# Apple's marketing guidelines: simple fades/dissolves, and the device artwork is
# never cropped, tilted, shadowed or animated. Each shot opens on the whole,
# still iPhone, then dissolves to a close-up of the screen.
SHOT_TRANSITION = "fade"
BEZEL = HERE / "assets/bezel/iphone17pro-deepblue.png"  # Apple Design Resources (gitignored; licence in that folder)
BEZEL_SCREEN = (72, 69, 1206, 2622)   # screen opening in the bezel PNG, in its pixels
PHONE_SECS = 1.2                      # how long the whole phone shows before the close-up
DISSOLVE = 0.35
# Camera: (shot second, target) keyframes. "full" frames the whole phone; a number
# is the screen y (recording pixels) to centre a close-up on. Moves ease in and out.
CAMERA = {
    "glass":    [(0, "full"), (0.9, "full"), (1.7, 1530), (2.9, 1530), (3.7, 1950)],
    "frost":    [(0, "full"), (0.45, "full"), (1.15, 1450), (1.9, 1450), (2.7, 1800)],
    "heat":     [(0, "full"), (0.45, "full"), (1.15, 1640)],
    "swap":     [(0, "full"), (0.6, "full"), (1.3, 1790)],
    "calendar": [(0, "full"), (0.6, "full"), (1.3, 800), (1.8, 800), (2.5, 2000)],
    "dna":      [(0, "full"), (0.6, "full"), (1.3, 620), (2.9, 620), (3.7, 1650)],
}
CLOSE_W = 920   # close-up: the 1206 px screen width fills this many output px
# Apple: if an app sequence is shortened, say so.
DISCLAIMERS: dict[str, str] = {}  # e.g. {"swap": "Sequence shortened."} when ranges are joined

# id: seconds, sky loop, headline, small label (or None), trim start (s) or [(start, end), ...]
SHOTS = {
    "glass": (4.25, "rain", "Rain today?\nOjo\u2019s got your outfit.", None, 0.5),
    "frost": (3.25, "snow", "Freezing? It frosts over.", None, 0.4),
    "heat": (3.25, "hot", "Heat wave? It shimmers.", None, 0.4),
    "swap": (4.75, "hot", "Swap any piece.", None, [(2.3, 7.05)]),
    "calendar": (4.25, "sky.goldenHour", "Every outfit, logged.", None, 2.4),
    "dna": (5.25, "sky.afterglow", "Meet your Style DNA.", "Ojo Pro", [(0.6, 5.85)]),
    "end": (3.75, "sky.sunset", None, None, 0),
}

CUTS = {
    "main": ["glass", "frost", "heat", "swap", "calendar", "dna", "end"],
    "short": ["glass", "frost", "heat", "end"],
}

# Source-pixel crops (x, y, w, h) of the 1206x2622 recordings: just the UI that matters.
CROPS = {
    "glass": (0, 1125, 1206, 1090),     # outfit grid with rain beads (below the real-weather line)
    "swap": (0, 800, 1206, 1700),       # outfit grid and the swap sheet
    "calendar": (0, 360, 1206, 1760),  # stats, 6-month strip, month grid / day sheet
    "dna": (0, 160, 1206, 1340),        # art, name, traits
}

# Touch marks drawn on the source: (from s, to s, x, y) in source pixels.
TAPS = {
    "swap": [(2.25, 3.15, 372, 1680), (5.3, 5.65, 600, 1761)],
    "dna": [(3.55, 3.9, 354, 1400)],
}

SHORT_OVERRIDES = {
    "dna": (3.25, "Meet your Style DNA.", "Ojo Pro"),
}


def run(cmd: list[str]) -> None:
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        sys.stderr.write(r.stderr[-3000:])
        raise SystemExit(f"command failed: {' '.join(cmd[:6])} …")


def font(path: Path, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(path), size)


def shadowed_text(img: Image.Image, xy_center_top: tuple[int, int], text: str, fnt, fill, spacing: int) -> int:
    """Centre multi-line white text with a soft shadow so it reads on pale skies.
    Returns the y just below the block."""
    d = ImageDraw.Draw(img)
    box = d.multiline_textbbox((0, 0), text, font=fnt, spacing=spacing, align="center")
    tw, th = box[2] - box[0], box[3] - box[1]
    x = xy_center_top[0] - tw // 2 - box[0]
    y = xy_center_top[1] - box[1]
    shadow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).multiline_text((x, y + 3), text, font=fnt, fill=(8, 20, 40, 120), spacing=spacing, align="center")
    shadow = shadow.filter(ImageFilter.GaussianBlur(10))
    img.alpha_composite(shadow)
    ImageDraw.Draw(img).multiline_text((x, y), text, font=fnt, fill=fill, spacing=spacing, align="center")
    return xy_center_top[1] + th


def caption_png(shot: str, headline: str | None, sub: str | None, out: Path) -> int:
    """Draw the caption layer; returns the y where the caption ends."""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    if shot == "end":
        icon = Image.open(ICON).convert("RGBA").resize((220, 220), Image.LANCZOS)
        mask = Image.new("L", icon.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, 219, 219), radius=50, fill=255)
        icon.putalpha(mask)
        img.alpha_composite(icon, ((W - 220) // 2, SAFE_TOP + 40))
        y = shadowed_text(img, (W // 2, SAFE_TOP + 300), "Ojo", font(SERIF, 120), (255, 255, 255, 255), 0)
        y = shadowed_text(img, (W // 2, y + 30), "Outfit Forecast", font(SANS_MED, 46), (255, 255, 255, 235), 0)
        y = shadowed_text(img, (W // 2, y + 90), "Dress for the weather\nyou\u2019re actually in.", font(SERIF, 72), (255, 255, 255, 255), 16)
        y = shadowed_text(img, (W // 2, y + 70), "New in 1.2: ask Siri what to wear,\nand widgets that follow you.", font(SANS, 38), (255, 255, 255, 230), 10)
        badge = Image.open(BADGE).convert("RGBA")
        bw = 400
        badge = badge.resize((bw, round(badge.height * bw / badge.width)), Image.LANCZOS)
        by = y + 56
        assert by + badge.height <= SAFE_BOTTOM, "end card runs into the bottom UI zone"
        # Apple: the badge must not be animated, so it goes on its own static layer.
        layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        layer.alpha_composite(badge, ((W - bw) // 2, by))
        layer.save(out.with_name(out.stem + "-badge.png"))
        bottom = by + badge.height
    else:
        if DISCLAIMERS.get(shot):
            shadowed_text(img, (W // 2, SAFE_BOTTOM - 44), DISCLAIMERS[shot], font(SANS, 28), (255, 255, 255, 200), 0)
        bottom = shadowed_text(img, (W // 2, SAFE_TOP), headline or "", font(SERIF, 84), (255, 255, 255, 255), 12)
        if sub:
            bottom = shadowed_text(img, (W // 2, bottom + 28), sub, font(SANS_MED, 40), (255, 255, 255, 230), 10)
    img.save(out)
    return bottom


def phone_mask(w: int, h: int, out: Path) -> None:
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w - 1, h - 1), radius=PANEL_RADIUS, fill=255)
    m.save(out)


def ring_png(out: Path, d: int = 150) -> None:
    img = Image.new("RGBA", (d, d), (0, 0, 0, 0))
    g = ImageDraw.Draw(img)
    g.ellipse((10, 10, d - 11, d - 11), fill=(255, 255, 255, 80), outline=(255, 255, 255, 235), width=8)
    img.filter(ImageFilter.GaussianBlur(0.6)).save(out)


def placeholder(shot: str, out: Path) -> None:
    img = Image.new("RGB", (1206, 2622), (15, 23, 42))
    shadowed_text_img = img.convert("RGBA")
    shadowed_text(shadowed_text_img, (603, 1200), f"footage needed:\n{shot}", font(SANS_MED, 90), (255, 255, 255, 200), 20)
    shadowed_text_img.convert("RGB").save(out)


def find_footage(shot: str) -> Path | None:
    for ext in ("mov", "mp4", "png", "jpg"):
        p = FOOTAGE / f"{shot}.{ext}"
        if p.exists():
            return p
    return None


def render_shot(shot: str, dur: float, loop: str, headline, sub, trim: float, tag: str) -> Path:
    cap = WORK / f"cap-{tag}-{shot}.png"
    cap_bottom = caption_png(shot, headline, sub, cap)
    out = WORK / f"seg-{tag}-{shot}.mp4"
    bg = LOOPS / f"{loop}.mp4"
    if not bg.exists():
        raise SystemExit(f"missing sky loop {bg} - run the visual-library pipeline first")

    inputs = ["-stream_loop", "-1", "-t", f"{dur}", "-i", str(bg)]
    if shot == "end":
        graph = (
            f"[0:v]scale={W}:{H},setsar=1,fps={FPS}[bg];"
            f"[1:v]format=rgba[cap];"
            f"[bg][cap]overlay=0:0[b1];"
            f"[b1][2:v]overlay=0:0,format=yuv420p[v]"
        )
        cmd = ["ffmpeg", "-y", *inputs, "-loop", "1", "-t", f"{dur}", "-i", str(cap),
               "-loop", "1", "-t", f"{dur}", "-i", str(cap.with_name(cap.stem + "-badge.png"))]
    else:
        src = find_footage(shot)
        if src is None:
            src = WORK / f"placeholder-{shot}.png"
            placeholder(shot, src)
        is_still = src.suffix in (".png", ".jpg")
        # Probe aspect so the frame keeps the device's proportions.
        probe = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", str(src)],
            capture_output=True, text=True,
        ).stdout.strip().split(",")
        sw, sh = int(probe[0]), int(probe[1])
        crop = CROPS.get(shot)
        crop_f = ""
        if crop:
            cx, cy, cw, ch = crop
            crop_f = f"crop={cw}:{ch}:{cx}:{cy},"
            sw, sh = cw, ch
        # Fit between the caption and the bottom of the safe zone, keeping proportions.
        area_top = cap_bottom + PANEL_GAP
        max_h = SAFE_BOTTOM - area_top - (70 if DISCLAIMERS.get(shot) else 0)
        ph = max_h - max_h % 2
        pw = int(round(ph * sw / sh / 2) * 2)
        if pw > PANEL_MAX_W:
            pw = PANEL_MAX_W
            ph = int(round(pw * sh / sw / 2) * 2)
        top = area_top + (max_h - ph) // 2
        mask = WORK / f"mask-{pw}x{ph}.png"
        if not mask.exists():
            phone_mask(pw, ph, mask)
        px = (W - pw) // 2
        if is_still:
            src_in = ["-loop", "1", "-t", f"{dur}", "-i", str(src)]
        elif isinstance(trim, list):
            # Several (start, end) ranges of one recording, joined with a short dissolve.
            joined = WORK / f"ranges-{tag}-{shot}.mp4"
            taps = TAPS.get(shot, [])
            ring = WORK / "ring.png"
            ring_png(ring)
            pre, cur = f"[0:v]fps={FPS}[s0];", "[s0]"
            for k, (a, b, x, y) in enumerate(taps):
                pre += f"{cur}[1:v]overlay={x - 75}:{y - 75}:shortest=1:enable='between(t,{a},{b})'[s{k + 1}];"
                cur = f"[s{k + 1}]"
            n = len(trim)
            pre += f"{cur}split={n}" + "".join(f"[a{i}]" for i in range(n)) + ";"
            parts = "".join(
                f"[a{i}]trim={a}:{b},setpts=PTS-STARTPTS,format=yuv420p[r{i}];" for i, (a, b) in enumerate(trim)
            )
            chain, prev, off = [], "[r0]", 0.0
            for i in range(1, len(trim)):
                off += (trim[i - 1][1] - trim[i - 1][0]) - 0.2
                lab = f"[j{i}]" if i < len(trim) - 1 else "[out]"
                chain.append(f"{prev}[r{i}]xfade=transition=fade:duration=0.2:offset={off:.3f}{lab}")
                prev = lab
            graph_r = pre + parts + (";".join(chain) if chain else "[r0]null[out]")
            run(["ffmpeg", "-y", "-i", str(src), "-loop", "1", "-i", str(ring), "-filter_complex", graph_r, "-map", "[out]", "-c:v", "libx264", "-crf", "14", str(joined)])
            src_in = ["-t", f"{dur}", "-i", str(joined)]
        else:
            # No input seek: Simulator recordings only write frames when the screen
            # changes, so a seek can land in a gap. fps= below fills holds first.
            src_in = ["-i", str(src)]
        if shot in CAMERA:
            clip = joined if isinstance(trim, list) else src
            return render_camera_shot(shot, dur, loop, cap, cap_bottom, clip, 0 if isinstance(trim, list) else trim, out)
        # Whole phone: Apple's bezel scaled to fit the same box, screen behind the opening.
        bw0, bh0 = Image.open(BEZEL).size
        fh = max_h - max_h % 2
        fw = int(round(fh * bw0 / bh0 / 2) * 2)
        f = fh / bh0
        sx, sy, sww, shh = BEZEL_SCREEN
        scr_w, scr_h = int(round(sww * f / 2) * 2), int(round(shh * f / 2) * 2)
        fx, fy = (W - fw) // 2, area_top + (max_h - fh) // 2
        t0 = PHONE_SECS
        graph = (
            f"[0:v]scale={W}:{H},setsar=1,fps={FPS}[bg];"
            f"[1:v]fps={FPS},trim=start={0 if (is_still or isinstance(trim, list)) else trim},setpts=PTS-STARTPTS,"
            f"tpad=stop_mode=clone:stop_duration={dur},split[full][forcrop];"
            # the phone
            f"[full]scale={scr_w}:{scr_h}:flags=lanczos,format=rgba[scr];"
            f"[4:v]scale={fw}:{fh}:flags=lanczos,format=rgba[bz];"
            f"color=c=black@0:s={fw}x{fh}:r={FPS}:d={dur},format=rgba[cv];"
            f"[cv][scr]overlay={round(sx * f)}:{round(sy * f)}:format=auto[t1];"
            f"[t1][bz]overlay=0:0:format=auto,fade=out:st={t0}:d={DISSOLVE}:alpha=1[phone];"
            # the close-up
            f"[forcrop]{crop_f}scale={pw}:{ph}:flags=lanczos,format=rgba[ph0];"
            f"[2:v]format=gray,scale={pw}:{ph}[m];"
            f"[ph0][m]alphamerge,scale=w='2*trunc({pw}*({1 - ZOOM}+{ZOOM}*min(1,t/{dur}))/2)':h='2*trunc({ph}*({1 - ZOOM}+{ZOOM}*min(1,t/{dur}))/2)':eval=frame:flags=bicubic,"
            f"fade=in:st={t0}:d={DISSOLVE}:alpha=1[cl];"
            f"[cl]split[cl1][cl2];"
            f"[cl2]colorchannelmixer=rr=0:gg=0:bb=0:aa=0.28,boxblur=30:3[sh];"
            f"[bg][phone]overlay={fx}:{fy}[b0];"
            f"[b0][sh]overlay=x='(main_w-overlay_w)/2':y='{top + ph // 2 + 10}-overlay_h/2':eval=frame[b1];"
            f"[b1][cl1]overlay=x='(main_w-overlay_w)/2':y='{top + ph // 2}-overlay_h/2':eval=frame[b2];"
            f"[3:v]format=rgba,fade=in:st=0.05:d=0.35:alpha=1[cap];"
            f"[b2][cap]overlay=0:'{CAP_RISE}*pow(max(0,1-t/0.4),2)',trim=duration={dur},format=yuv420p[v]"
        )
        cmd = ["ffmpeg", "-y", *inputs, *src_in, "-loop", "1", "-t", f"{dur}", "-i", str(mask), "-loop", "1", "-t", f"{dur}", "-i", str(cap),
               "-loop", "1", "-t", f"{dur}", "-i", str(BEZEL)]
    cmd += ["-filter_complex", graph, "-map", "[v]", "-r", str(FPS), "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-an", str(out)]
    run(cmd)
    return out


def _ease(u: float) -> float:
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def _camera_at(keys, t, s_full, s_close, phone_w, phone_h, view_h):
    """Interpolated (scale, cx, cy) in phone pixels for shot time t."""
    sx0, sy0 = BEZEL_SCREEN[0], BEZEL_SCREEN[1]
    half = view_h / (2 * s_close)
    def resolve(target):
        if target == "full":
            return s_full, phone_w / 2, phone_h / 2
        cy = target + sy0
        cy = max(sy0 + half, min(sy0 + BEZEL_SCREEN[3] - half, cy))
        return s_close, sx0 + BEZEL_SCREEN[2] / 2, cy
    pts = [(k, resolve(v)) for k, v in keys]
    if t <= pts[0][0]:
        return pts[0][1]
    for (t0, a), (t1, b) in zip(pts, pts[1:]):
        if t <= t1:
            u = _ease((t - t0) / (t1 - t0))
            # interpolate scale in log space so the zoom feels even
            import math
            sc = math.exp(math.log(a[0]) + (math.log(b[0]) - math.log(a[0])) * u)
            return sc, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u
    return pts[-1][1]


def render_camera_shot(shot, dur, loop, cap, cap_bottom, src_clip, trim_start, out):
    """Whole iPhone (Apple bezel) with the recording behind the screen, then a camera
    move in to the key part of the screen. Frames are composed in Python."""
    import numpy as np
    n = int(round(dur * FPS))
    sw, sh = 1206, 2622
    rd = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-i", str(src_clip), "-vf",
         f"fps={FPS},trim=start={trim_start},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration={dur},scale={sw}:{sh}",
         "-frames:v", str(n), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    bgp = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-stream_loop", "-1", "-i", str(LOOPS / f"{loop}.mp4"), "-vf", f"fps={FPS},scale={W}:{H}",
         "-frames:v", str(n), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    enc = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
         "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", str(out)], stdin=subprocess.PIPE)

    bezel = Image.open(BEZEL).convert("RGBA")
    pw0, ph0 = bezel.size
    caption = Image.open(cap).convert("RGBA")
    area_top = cap_bottom + PANEL_GAP
    view_h = SAFE_BOTTOM - area_top - (70 if DISCLAIMERS.get(shot) else 0)
    view_w = PANEL_MAX_W
    vx, vy = (W - view_w) // 2, area_top
    s_full = min(view_h / ph0, view_w / pw0)
    s_close = CLOSE_W / sw
    mask = Image.new("L", (view_w, view_h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, view_w - 1, view_h - 1), radius=PANEL_RADIUS, fill=255)
    keys = CAMERA[shot]
    for i in range(n):
        t = i / FPS
        raw = rd.stdout.read(sw * sh * 3)
        braw = bgp.stdout.read(W * H * 3)
        if len(raw) < sw * sh * 3 or len(braw) < W * H * 3:
            break
        screen = Image.frombytes("RGB", (sw, sh), raw)
        phone = Image.new("RGBA", (pw0, ph0), (0, 0, 0, 0))
        phone.paste(screen, BEZEL_SCREEN[:2])
        phone.alpha_composite(bezel)
        sc, cx, cy = _camera_at(keys, t, s_full, s_close, pw0, ph0, view_h)
        rw, rh = view_w / sc, view_h / sc
        box = (int(round(cx - rw / 2)), int(round(cy - rh / 2)), int(round(cx + rw / 2)), int(round(cy + rh / 2)))
        view = phone.crop(box).resize((view_w, view_h), Image.BICUBIC)
        a = view.getchannel("A")
        view.putalpha(Image.fromarray(np.minimum(np.array(a), np.array(mask))))
        frame = Image.frombytes("RGB", (W, H), braw).convert("RGBA")
        frame.alpha_composite(view, (vx, vy))
        # caption: rise + fade in
        if t < 0.45:
            ca = max(0.0, min(1.0, (t - 0.05) / 0.35))
            dy = int(CAP_RISE * (1 - min(1.0, t / 0.4)) ** 2)
            c = caption.copy()
            c.putalpha(Image.fromarray((np.array(caption.getchannel("A")) * ca).astype("uint8")))
            frame.alpha_composite(c, (0, dy))
        else:
            frame.alpha_composite(caption)
        enc.stdin.write(frame.convert("RGB").tobytes())
    enc.stdin.close()
    enc.wait()
    rd.kill()
    bgp.kill()
    return out


def join(segments: list[tuple[Path, float, str]], out: Path) -> None:
    """Crossfade the segments end to end."""
    if len(segments) == 1:
        shutil.copy(segments[0][0], out)
        return
    cmd = ["ffmpeg", "-y"]
    for p, _, _ in segments:
        cmd += ["-i", str(p)]
    parts, prev, offset = [], "[0:v]", 0.0
    for i in range(1, len(segments)):
        offset += segments[i - 1][1] - FADE
        label = f"[x{i}]" if i < len(segments) - 1 else "[v]"
        kind = "fade" if segments[i][2] == "end" else SHOT_TRANSITION
        parts.append(f"{prev}[{i}:v]xfade=transition={kind}:duration={FADE}:offset={offset:.3f}{label}")
        prev = label
    cmd += ["-filter_complex", ";".join(parts), "-map", "[v]", "-c:v", "libx264", "-preset", "slow", "-crf", "18",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)]
    run(cmd)


def build(cut: str) -> Path:
    WORK.mkdir(parents=True, exist_ok=True)
    segs = []
    for shot in CUTS[cut]:
        dur, loop, headline, sub, trim = SHOTS[shot]
        if cut == "short" and shot in SHORT_OVERRIDES:
            dur, headline, sub = SHORT_OVERRIDES[shot]
        segs.append((render_shot(shot, dur, loop, headline, sub, trim, cut), dur, shot))
        print(f"  {cut}: {shot} ({dur}s)")
    out = HERE / "out" / f"ojo-1.2-whats-new-{cut}.mp4"
    out.parent.mkdir(exist_ok=True)
    join(segs, out)
    total = sum(d for _, d, _ in segs) - FADE * (len(segs) - 1)
    print(f"wrote {out.relative_to(ROOT)} ({total:.1f}s)")
    return out


def stills(cut: str) -> None:
    """Grab one frame from the middle of each segment for review."""
    for shot in CUTS[cut]:
        seg = WORK / f"seg-{cut}-{shot}.mp4"
        if seg.exists():
            dur = SHOTS[shot][0]
            run(["ffmpeg", "-y", "-ss", f"{dur * 0.6:.2f}", "-i", str(seg), "-frames:v", "1", "-vf", "scale=540:-1", str(WORK / f"still-{cut}-{shot}.png")])


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cut", choices=["main", "short", "both"], default="both")
    ap.add_argument("--stills", action="store_true")
    a = ap.parse_args()
    for c in (["main", "short"] if a.cut == "both" else [a.cut]):
        if a.stills:
            stills(c)
        else:
            build(c)
