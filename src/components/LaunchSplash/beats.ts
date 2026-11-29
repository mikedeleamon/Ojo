/**
 * The launch splash's weather beats: what each weather does to the logo and
 * the particles it throws, once Home's first weather is known.
 *
 * Ported from the approved 2026-11-28 mockup (artifact A7BKem2Qth3zdCeyUgfPBM,
 * "The weather beat, then through the eye"). Its stage was a 393 x 852 iPhone
 * with the logo at (121.5, 351); positions here keep the same distances from
 * the logo, or the same share of the screen for things in the sky.
 *
 * Pure data: LaunchSplash renders it. Every particle is a plain view moved by
 * its transform and opacity, never an animated SVG prop (see the note in
 * WeatherIcons/ClearNightIcon about react-native-svg redrawing on every prop).
 */

import { ARC_D } from '../ojoLogoPaths';
import type { LaunchWeather } from '../../lib/launchSplash';
import { CANOPY, DROPS, LOGO_SIZE, SNOW_CAP_BASE, SNOW_CAP_D, SURF_X0, SURF_X1, bottomY, surfY } from './geometry';

export type Layer = 'back' | 'lift' | 'front';
export type EaseName = 'linear' | 'ease' | 'easeIn' | 'easeOut' | [number, number, number, number];

export interface GradientStop { offset: number; color: string; opacity: number }

export type Shape =
    /** A rain streak from the anchor down to (-tilt, len). */
    | { kind: 'streak'; len: number; width: number; color: string; tilt: number }
    /** A horizontal gust line from the anchor to (len, 0). */
    | { kind: 'gust'; len: number; width: number; color: string }
    | { kind: 'dot'; r: number; color: string }
    /** A raindrop, point up, its round end centred on the anchor. */
    | { kind: 'drop'; r: number; color: string }
    | { kind: 'rect'; w: number; h: number; color: string }
    /** SVG path in anchor coordinates; `box` is the area it may draw in. */
    | { kind: 'path'; d: string; box: [number, number, number, number]; fill?: string; stroke?: string; strokeWidth?: number; shift?: [number, number] }
    /** A path in the logo's own 307.2-unit space, drawn over the 150 pt mark. */
    | { kind: 'logoPath'; d: string; fill: string }
    | { kind: 'glow'; rx: number; ry: number; stops: GradientStop[] };

export interface Key { at: number; x: number; y: number; o: number; sx: number; sy: number }

export interface Particle {
    id: string;
    layer: Layer;
    shape: Shape;
    keys: Key[];
    duration: number;
    delay: number;
    ease: EaseName;
}

/** One value moving through keyframes; easing applies to the whole run. */
export interface Track { at: number[]; v: number[]; duration: number; delay: number; ease: EaseName }

export interface Beat {
    particles: Particle[];
    /** The umbrella's rotation, in degrees, around the handle. */
    umbrella?: Track;
    /** The canopy folding toward the shaft: horizontal and vertical scale. */
    foldX?: Track;
    foldY?: Track;
    /** The O's squinting (haze). */
    squint?: Track;
    /** 0 → 1: the green drops evaporating (heat). */
    evaporate?: Track;
    /** How long the beat plays before the eye opens. */
    holdMs: number;
}

export interface Stage {
    W: number;
    H: number;
    /** The logo's top-left corner on screen. */
    logoX: number;
    logoY: number;
}

// The mockup's stage, for converting its positions.
const SW = 393;
const SH = 852;
const SLY = 351;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

type KeyIn = Partial<Key> & { at: number };
/** Fills missing channels from the previous key (or the defaults). */
const keys = (list: KeyIn[]): Key[] => {
    let prev: Key = { at: 0, x: 0, y: 0, o: 1, sx: 1, sy: 1 };
    return list.map(k => (prev = { ...prev, ...k }));
};

const SUN_GLOW: GradientStop[] = [
    { offset: 0, color: '#FFF6D5', opacity: 0.95 },
    { offset: 0.45, color: '#FCD34D', opacity: 0.38 },
    { offset: 1, color: '#FCD34D', opacity: 0 },
];
const HEAT_GLOW: GradientStop[] = [
    { offset: 0, color: '#FFEDD5', opacity: 0.95 },
    { offset: 0.4, color: '#FB923C', opacity: 0.5 },
    { offset: 1, color: '#F97316', opacity: 0 },
];
const MIST: GradientStop[] = [
    { offset: 0, color: '#E5E7EB', opacity: 0.85 },
    { offset: 0.6, color: '#E5E7EB', opacity: 0.4 },
    { offset: 1, color: '#E5E7EB', opacity: 0 },
];

const CLOUD_D = 'M-60,20 a20,20 0 0 1 4,-38 a30,30 0 0 1 50,-14 a26,26 0 0 1 44,10 a24,24 0 0 1 22,42 Z';
const CLOUD_BOX: [number, number, number, number] = [-84, -66, 172, 90];

class Builder {
    readonly out: Particle[] = [];
    private n = 0;
    constructor(readonly s: Stage) {}

    add(layer: Layer, shape: Shape, list: KeyIn[], duration: number, delay: number, ease: EaseName) {
        this.out.push({ id: `p${this.n++}`, layer, shape, keys: keys(list), duration, delay, ease });
    }

    /** A mockup y near the logo, on this screen. */
    nearY(y: number) { return this.s.logoY + (y - SLY); }
    /** A mockup x measured from the logo's centre, on this screen. */
    nearX(x: number) { return this.s.W / 2 + (x - SW / 2); }
    /** A mockup x in the sky, as the same share of the width. */
    skyX(x: number) { return (x * this.s.W) / SW; }
    /** Above the top of the screen, in logo coordinates. */
    get topInLogo() { return -this.s.logoY; }
    /** The canopy's span on screen. */
    get canopyL() { return this.s.logoX + CANOPY.left; }
    get canopyR() { return this.s.logoX + CANOPY.right; }

    /** Rain across the screen; the canopy catches what would fall on it. */
    shower(o: { n: number; lmin: number; lmax: number; opacity: number; width?: number; dmin: number; dmax: number; spread: number; drift?: number; tilt?: number; color?: string }) {
        const { W, H } = this.s;
        const drift = o.drift ?? 12;
        for (let i = 0; i < o.n; i++) {
            const x = rnd(-6, W + 6);
            if (x > this.canopyL - 10 && x < this.canopyR + 10) continue;
            this.add('front', { kind: 'streak', len: rnd(o.lmin, o.lmax), width: o.width ?? 1.5, color: o.color ?? '#BFD7FF', tilt: o.tilt ?? 1.6 }, [
                { at: 0, x, y: -30, o: 0 },
                { at: 0.28, x: x - drift * 0.3, y: H * 0.3, o: o.opacity },
                { at: 1, x: x - drift, y: H + 20, o: o.opacity * 0.75 },
            ], rnd(o.dmin, o.dmax), rnd(0, o.spread), 'linear');
        }
    }

    /** Drops landing along the canopy, with an optional splash. */
    canopyHits(o: { delays: number[]; fall: number; scale?: number; splash: boolean }) {
        const span = SURF_X1 - SURF_X0;
        const sc = o.scale ?? 1;
        o.delays.forEach((delay, i) => {
            const X = SURF_X0 + span * (0.12 + (0.76 * (i + 0.5)) / o.delays.length) + (Math.random() - 0.5) * 4;
            const Y = surfY(X) - 1.5;
            this.add('lift', { kind: 'drop', r: 2.6, color: '#CFE3FF' }, [
                { at: 0, x: X, y: this.topInLogo - 20, sx: sc, sy: sc, o: 1 },
                { at: 0.96, y: Y },
                { at: 1, o: 0 },
            ], o.fall, delay, [0.55, 0, 1, 0.45]);
            if (!o.splash) return;
            for (const dir of [-1, 1]) {
                this.add('lift', { kind: 'dot', r: 1.5, color: '#E3EEFF' }, [
                    { at: 0, x: X, y: Y, o: 0 },
                    { at: 0.05, o: 1 },
                    { at: 0.45, x: X + dir * 9, y: Y - 9, o: 0.9 },
                    { at: 1, x: X + dir * 16, y: Y + 3, o: 0 },
                ], 320, delay + o.fall, [0.2, 0.6, 0.4, 1]);
            }
        });
    }

    /** Drops gathering at the canopy's tips and falling. */
    edgeDrips(list: [number, number][]) {
        for (const [X, delay] of list) {
            this.add('lift', { kind: 'dot', r: 2.3, color: '#CFE3FF' }, [
                { at: 0, x: X, y: CANOPY.edgeY - 1, sx: 0.2, sy: 0.2, o: 0 },
                { at: 0.3, y: CANOPY.edgeY, sx: 1, sy: 1, o: 1 },
                { at: 1, y: CANOPY.edgeY + 64, sx: 0.85, sy: 1.25, o: 0 },
            ], 560, delay, [0.45, 0, 0.9, 0.6]);
        }
    }

    glow(stops: GradientStop[], x: number, y: number, r: number) {
        this.add('back', { kind: 'glow', rx: r, ry: r, stops }, [{ at: 0, x, y, o: 0 }, { at: 1, o: 1 }], 520, 0, 'easeOut');
    }
}

const fold = (sx: number, delay: number): Pick<Beat, 'foldX' | 'foldY'> => ({
    foldX: { at: [0, 1], v: [1, sx], duration: 520, delay, ease: [0.6, 0, 0.3, 1] },
    foldY: { at: [0, 1], v: [1, 1 + (1 - sx) * 0.1], duration: 520, delay, ease: [0.6, 0, 0.3, 1] },
});

function rain(b: Builder): Beat {
    b.shower({ n: 30, lmin: 12, lmax: 22, opacity: 0.6, dmin: 420, dmax: 560, spread: 360 });
    b.canopyHits({ delays: [0, 120, 40, 200, 80, 160, 20, 240, 100], fall: 280, splash: true });
    b.edgeDrips([[CANOPY.left + 2, 240], [CANOPY.right - 2, 330]]);
    return { particles: b.out, holdMs: 320 };
}

function drizzle(b: Builder): Beat {
    b.shower({ n: 16, lmin: 7, lmax: 12, opacity: 0.38, width: 1.2, dmin: 620, dmax: 780, spread: 420, drift: 6 });
    b.canopyHits({ delays: [0, 170, 320, 90, 240], fall: 420, scale: 0.7, splash: false });
    b.edgeDrips([[CANOPY.right - 2, 440]]);
    return { particles: b.out, holdMs: 400 };
}

function thunder(b: Builder): Beat {
    const { W, H } = b.s;
    const flash = [0, 0.06, 0.2, 0.32, 0.7, 1];
    const flashO = [0, 1, 0.12, 0.85, 0, 0];
    const dx = b.skyX(92) - 92;
    b.add('back', { kind: 'path', d: 'M92,96 L66,188 L96,184 L60,300 L124,162 L92,166 L118,96 Z', box: [58, 94, 68, 208], fill: '#F5F3FF' },
        flash.map((at, i) => ({ at, x: dx, y: 0, o: flashO[i] })), 560, 0, 'linear');
    b.add('front', { kind: 'rect', w: W, h: H, color: '#DDD6FE' },
        flash.map((at, i) => ({ at, x: 0, y: 0, o: flashO[i] * 0.5 })), 560, 0, 'linear');
    b.shower({ n: 46, lmin: 16, lmax: 28, opacity: 0.7, width: 1.6, dmin: 300, dmax: 400, spread: 320, drift: 44, tilt: 5, color: '#C7D2FE' });
    b.canopyHits({ delays: [0, 60, 120, 30, 90, 150, 20, 110, 70, 140, 40], fall: 220, splash: true });
    b.edgeDrips([[CANOPY.left + 2, 180], [CANOPY.right - 2, 240]]);
    return {
        particles: b.out,
        // A short shudder when the lightning hits (kept on purpose, user 2026-11-28).
        umbrella: { at: [0, 0.12, 0.26, 0.4, 0.56, 0.74, 1], v: [0, 2.6, -2.6, 2, -1.4, 0.8, 0], duration: 460, delay: 40, ease: 'linear' },
        holdMs: 440,
    };
}

function snow(b: Builder): Beat {
    const { W, H } = b.s;
    for (let i = 0; i < 26; i++) {
        const x = rnd(0, W);
        if (x > b.canopyL - 8 && x < b.canopyR + 8) continue;
        const y0 = rnd(-40, H * 0.4);
        b.add('front', { kind: 'dot', r: rnd(1.4, 2.8), color: '#ffffff' }, [
            { at: 0, x, y: y0, o: 0 },
            { at: 0.3, x: x + 8, y: y0 + 110, o: 0.85 },
            { at: 1, x: x - 4, y: y0 + 340, o: 0 },
        ], rnd(900, 1300), rnd(0, 260), 'linear');
    }
    const n = 14;
    for (let i = 0; i < n; i++) {
        const X = SURF_X0 + 6 + ((SURF_X1 - SURF_X0 - 12) * (i + 0.5)) / n + (Math.random() - 0.5) * 4;
        const r = 1.6 + Math.random() * 1.5;
        const Y = surfY(X) - r + 0.8;
        const sy = b.topInLogo - 10 - Math.random() * 200;
        const sx = X + (Math.random() - 0.5) * 110;
        b.add('lift', { kind: 'dot', r, color: '#ffffff' }, [
            { at: 0, x: sx, y: sy, o: 0 },
            { at: 0.5, x: (sx + X) / 2 + 6, y: (sy + Y) / 2, o: 1 },
            { at: 1, x: X, y: Y, o: 1 },
        ], 620 + Math.random() * 260, i * 22, [0.25, 0.1, 0.35, 1]);
    }
    const { x: bx, y: by } = SNOW_CAP_BASE;
    b.add('lift', { kind: 'path', d: SNOW_CAP_D, box: [-bx, -by, LOGO_SIZE, LOGO_SIZE], fill: '#F1F6FB', shift: [-bx, -by] }, [
        { at: 0, x: bx, y: by, sy: 0.2, o: 0 },
        { at: 1, sy: 1, o: 1 },
    ], 420, 420, [0.2, 0.8, 0.2, 1]);
    return { particles: b.out, holdMs: 420 };
}

function ice(b: Builder): Beat {
    b.shower({ n: 18, lmin: 3, lmax: 6, opacity: 0.55, width: 2.2, dmin: 380, dmax: 480, spread: 300, drift: 8, color: '#E0F2FE' });
    for (let i = 0; i < 12; i++) {
        const X = SURF_X0 + (SURF_X1 - SURF_X0) * (0.08 + 0.84 * Math.random());
        const Y = surfY(X) - 1.2;
        const dir = Math.random() < 0.5 ? -1 : 1;
        b.add('lift', { kind: 'dot', r: 1.5, color: '#E0F2FE' }, [
            { at: 0, x: X, y: b.topInLogo - 10, o: 1 },
            { at: 0.55, y: Y },
            { at: 0.75, x: X + dir * 7, y: Y - 10, o: 0.9 },
            { at: 1, x: X + dir * 12, y: Y + 6, o: 0 },
        ], 440, i * 34, 'linear');
    }
    // Frost: a pale copy of the canopy fades in over it.
    b.add('lift', { kind: 'logoPath', d: ARC_D, fill: '#D6E9FF' }, [{ at: 0, o: 0 }, { at: 1, o: 0.55 }], 520, 260, 'easeOut');
    const lens = [9, 6, 12, 7, 11, 6, 10];
    lens.forEach((len, i) => {
        const X = CANOPY.left + 7 + ((CANOPY.right - CANOPY.left - 14) * i) / (lens.length - 1);
        if (Math.abs(X - CANOPY.shaftX) < 6) return; // leave the handle clear
        const Y = bottomY(X) - 0.5;
        b.add('lift', { kind: 'path', d: `M-2.1,0 L2.1,0 L0,${len} Z`, box: [-2.2, 0, 4.4, len + 0.5], fill: '#E8F4FF' }, [
            { at: 0, x: X, y: Y, sy: 0, o: 0.6 },
            { at: 1, sy: 1, o: 0.95 },
        ], 420, 300 + i * 40, [0.2, 0.8, 0.2, 1]);
    });
    return { particles: b.out, holdMs: 500 };
}

function wind(b: Builder): Beat {
    const { W } = b.s;
    ([[318, 70, 0], [352, 46, 90], [404, 84, 40], [446, 58, 150], [500, 72, 220]] as const).forEach(([y0, len, delay]) => {
        const y = b.nearY(y0);
        b.add('front', { kind: 'gust', len, width: 2.4, color: '#ffffff' }, [
            { at: 0, x: W + 20, y, o: 0 },
            { at: 0.3, x: W * 0.55, o: 0.65 },
            { at: 1, x: -len - 30, y: y - 6, o: 0 },
        ], 620, delay, 'linear');
    });
    return {
        particles: b.out,
        umbrella: { at: [0, 0.3, 0.55, 0.78, 1], v: [0, -17, -8, -13, -11], duration: 900, delay: 0, ease: 'easeOut' },
        holdMs: 380,
    };
}

function fog(b: Builder): Beat {
    const { W } = b.s;
    ([[380, 0, 1], [440, 140, -1], [498, 70, 1], [322, 210, -1]] as const).forEach(([y0, delay, dir]) => {
        const y = b.nearY(y0);
        const from = dir > 0 ? -280 : W + 280;
        const to = dir > 0 ? W + 140 : -140;
        b.add('front', { kind: 'glow', rx: 240, ry: 50, stops: MIST }, [
            { at: 0, x: from, y, o: 0 },
            { at: 0.5, x: (from + to) / 2, o: 1 },
            { at: 1, x: to, o: 0.5 },
        ], 1150, delay, [0.3, 0.1, 0.3, 1]);
    });
    return { particles: b.out, holdMs: 560 };
}

function haze(b: Builder): Beat {
    const { W, H } = b.s;
    b.add('back', { kind: 'rect', w: W, h: H, color: '#6B4E2A' }, [{ at: 0, o: 0 }, { at: 1, o: 0.5 }], 600, 0, 'easeOut');
    const sunX = b.skyX(300);
    b.add('back', { kind: 'dot', r: 28, color: '#F59E0B' }, [{ at: 0, x: sunX, y: 188, o: 0 }, { at: 1, y: 170, o: 0.6 }], 700, 0, 'easeOut');
    for (let i = 0; i < 36; i++) {
        const y = (rnd(110, 740) * H) / SH;
        const x = rnd(-40, W * 0.6);
        b.add('front', { kind: 'dot', r: rnd(0.8, 1.8), color: '#F5DEB3' }, [
            { at: 0, x, y, o: 0 },
            { at: 0.4, x: x + 60, y: y - 4, o: 0.75 },
            { at: 1, x: x + 150, y: y + 6, o: 0 },
        ], rnd(900, 1300), rnd(0, 300), 'linear');
    }
    return {
        particles: b.out,
        squint: { at: [0, 0.6, 1], v: [1, 0.56, 0.64], duration: 420, delay: 160, ease: [0.3, 0, 0.2, 1] },
        holdMs: 480,
    };
}

function cloudy(b: Builder): Beat {
    const { W } = b.s;
    ([[-1, 296, 318, 1.2, '#6B7280'], [1, 100, 332, 1.05, '#9CA3AF'], [-1, 214, 292, 0.8, '#4B5563']] as const).forEach(([dir, tx, ty, s, fill], i) => {
        const y = b.nearY(ty);
        b.add('back', { kind: 'path', d: CLOUD_D, box: CLOUD_BOX, fill }, [
            { at: 0, x: dir < 0 ? W + 150 : -150, y, sx: s, sy: s, o: 0 },
            { at: 1, x: b.nearX(tx), o: 0.9 },
        ], 720, i * 80, [0.2, 0.8, 0.2, 1]);
    });
    return { particles: b.out, ...fold(0.56, 280), holdMs: 480 };
}

function partly(b: Builder): Beat {
    const { W } = b.s;
    b.glow(SUN_GLOW, b.skyX(318), 150, 250);
    b.add('back', { kind: 'path', d: CLOUD_D, box: CLOUD_BOX, fill: '#E5E7EB' }, [
        { at: 0, x: W + 120, y: 150, sx: 1.25, sy: 1.25, o: 0.92 },
        { at: 1, x: b.skyX(196), y: 160 },
    ], 1000, 0, 'ease');
    return { particles: b.out, ...fold(0.16, 240), holdMs: 460 };
}

function clear(b: Builder): Beat {
    b.glow(SUN_GLOW, b.skyX(318), 150, 250);
    return {
        particles: b.out,
        foldX: { at: [0, 0.72, 1], v: [1, 0.14, 0.18], duration: 520, delay: 90, ease: [0.6, 0, 0.3, 1] },
        foldY: { at: [0, 0.72, 1], v: [1, 1.1, 1.08], duration: 520, delay: 90, ease: [0.6, 0, 0.3, 1] },
        holdMs: 380,
    };
}

function hot(b: Builder): Beat {
    b.glow(HEAT_GLOW, b.skyX(330), 130, 330);
    ([[132, 0], [178, 90], [262, 40], [96, 160], [300, 120]] as const).forEach(([x0, delay]) => {
        const x = b.nearX(x0);
        b.add('front', { kind: 'path', d: 'M0,0 q4,-8 0,-16 q-4,-8 0,-16 q4,-8 0,-16', box: [-4, -50, 8, 52], stroke: '#FDBA74', strokeWidth: 1.6 }, [
            { at: 0, x, y: b.nearY(640), o: 0 },
            { at: 0.4, y: b.nearY(600), o: 0.6 },
            { at: 1, y: b.nearY(556), o: 0 },
        ], 780, delay, 'easeOut');
    });
    // The green drops evaporate into steam.
    DROPS.forEach((p, k) => [-4, 4].forEach((dx, j) => {
        b.add('lift', { kind: 'path', d: 'M0,0 q-3,-5 0,-10 q3,-5 0,-10', box: [-3.5, -21, 7, 22], stroke: '#E5E7EB', strokeWidth: 1.4 }, [
            { at: 0, x: p.x + dx, y: p.y, o: 0 },
            { at: 0.4, y: p.y - 10, o: 0.75 },
            { at: 1, x: p.x + dx * 1.5, y: p.y - 28, o: 0 },
        ], 660, 200 + j * 110 + k * 60, 'easeOut');
    }));
    return {
        particles: b.out,
        umbrella: { at: [0, 1], v: [0, 8], duration: 560, delay: 0, ease: [0.3, 0, 0.2, 1] },
        evaporate: { at: [0, 1], v: [0, 1], duration: 560, delay: 120, ease: 'easeIn' },
        holdMs: 480,
    };
}

function night(b: Builder): Beat {
    const { W, H, logoY } = b.s;
    const cy = logoY + LOGO_SIZE / 2;
    for (let i = 0; i < 26; i++) {
        let x: number;
        let y: number;
        do {
            x = rnd(16, W - 16);
            y = (rnd(70, 600) * H) / SH;
        } while (Math.abs(x - W / 2) < 104 && Math.abs(y - cy) < 100);
        b.add('back', { kind: 'dot', r: rnd(0.7, 1.7), color: '#F8FAFC' }, [
            { at: 0, x, y, o: 0 },
            { at: 0.5, o: 1 },
            { at: 1, o: rnd(0.45, 0.9) },
        ], 520, rnd(0, 420), 'easeOut');
    }
    const r = 24;
    b.add('back', { kind: 'path', d: `M0,${-r} A${r},${r} 0 0 0 0,${r} A${r * 0.55},${r} 0 0 1 0,${-r} Z`, box: [-r - 1, -r - 1, 2 * r + 2, 2 * r + 2], fill: '#EEF2FF' }, [
        { at: 0, x: b.skyX(302), y: 158 + 26, o: 0 },
        { at: 1, y: 158, o: 1 },
    ], 640, 0, [0.2, 0.8, 0.2, 1]);
    return { particles: b.out, ...fold(0.16, 220), holdMs: 460 };
}

const BEATS: Record<LaunchWeather, (b: Builder) => Beat> = {
    rain, drizzle, thunder, snow, ice, wind, fog, haze, cloudy, partly, clear, hot, night,
};

export function buildBeat(weather: LaunchWeather, stage: Stage): Beat {
    return BEATS[weather](new Builder(stage));
}
