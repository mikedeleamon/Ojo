/**
 * LaunchSplash — the cold-start animation (approved 2026-11-28: "the weather
 * beat, then through the eye").
 *
 *   1. Its first frame is the native launch screen: black, with the logo at
 *      150 pt in the centre (ios/Ojo/SplashScreen.storyboard). The native
 *      splash is hidden only once this has drawn, so the handoff can't be seen.
 *   2. While the app loads, the O's blink and the umbrella holds still.
 *   3. When Home's first weather settles (lib/launchSplash), the umbrella plays
 *      that weather's beat (beats.ts).
 *   4. The left O opens onto Home's real sky and the screen flies through it.
 *
 * Reduce Motion swaps all of it for a plain crossfade. Everything moves views
 * by transform and opacity on the UI thread; no SVG prop is ever animated.
 */

import React, { Component, memo, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
    Easing,
    Extrapolation,
    cancelAnimation,
    interpolate,
    runOnJS,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withDelay,
    withRepeat,
    withSequence,
    withTiming,
    type SharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, Ellipse, G, Path, RadialGradient, Stop } from 'react-native-svg';
import * as SplashScreen from 'expo-splash-screen';
import { ARC_D } from '../ojoLogoPaths';
import { markLaunchDone, markLaunchReady, useLaunchCovering, useLaunchReady } from '../../lib/launchSplash';
import { buildBeat, type Beat, type EaseName, type Particle, type Track } from './beats';
import { DROPS, EYE, EYE_RIGHT, FOLD_ORIGIN, LOGO_SIZE, UMB_PIVOT } from './geometry';

/** Past this, the splash opens even if nothing said it was ready. */
const MAX_WAIT_MS = 6000;
/** Flying through the eye. */
const REVEAL_MS = 720;
/** The first blink, after the splash is on screen; then one every ~1.4 s. */
const FIRST_BLINK_MS = 150;
const BLINK_MS = 219;
const blinkOnce = () => {
    const close = { duration: 92, easing: Easing.inOut(Easing.quad) };
    return withSequence(withTiming(0.08, close), withDelay(35, withTiming(1, close)));
};
/** The logo's own coordinate space, for paths drawn over it (frost). */
const VIEWBOX = '0 0 307.2 307.2';

const CURVES: Record<Exclude<EaseName, 'linear' | [number, number, number, number]>, [number, number, number, number]> = {
    ease: [0.25, 0.1, 0.25, 1],
    easeIn: [0.42, 0, 1, 1],
    easeOut: [0, 0, 0.58, 1],
};
const curve = (e: Exclude<EaseName, 'linear'>) => (Array.isArray(e) ? e : CURVES[e]);
const easing = (e: EaseName) => (e === 'linear' ? Easing.linear : Easing.bezier(...curve(e)));
const linear = (x: number) => {
    'worklet';
    return x;
};
/** The same curve as a plain function a worklet can call. */
const easingFn = (e: EaseName) => (e === 'linear' ? linear : Easing.bezierFn(...curve(e)));

/** Starts a track's clock: 0 → 1 over its duration, after its delay. */
const runTrack = (sv: SharedValue<number>, t: Track | undefined) => {
    if (!t) return;
    sv.value = withDelay(t.delay, withTiming(1, { duration: t.duration, easing: easing(t.ease) }));
};

// ─── Particles ───────────────────────────────────────────────────────────────

const ParticleShape = ({ p }: { p: Particle }) => {
    const s = p.shape;
    switch (s.kind) {
        case 'streak':
            return (
                <View
                    style={{
                        position: 'absolute', left: -s.width / 2, top: 0, width: s.width, height: s.len,
                        borderRadius: s.width / 2, backgroundColor: s.color,
                        transformOrigin: 'top', transform: [{ rotate: `${Math.atan2(s.tilt, s.len)}rad` }],
                    }}
                />
            );
        case 'gust':
            return <View style={{ position: 'absolute', left: 0, top: -s.width / 2, width: s.len, height: s.width, borderRadius: s.width / 2, backgroundColor: s.color }} />;
        case 'drop':
            // A teardrop: a square with one sharp corner, turned to point up and
            // drawn out a little.
            return (
                <View
                    style={{
                        position: 'absolute', left: -s.r, top: -s.r, width: s.r * 2, height: s.r * 2,
                        borderTopLeftRadius: 0, borderTopRightRadius: s.r, borderBottomLeftRadius: s.r, borderBottomRightRadius: s.r,
                        backgroundColor: s.color, transform: [{ scaleY: 1.3 }, { rotate: '45deg' }],
                    }}
                />
            );
        case 'dot':
            return <View style={{ position: 'absolute', left: -s.r, top: -s.r, width: s.r * 2, height: s.r * 2, borderRadius: s.r, backgroundColor: s.color }} />;
        case 'rect':
            return <View style={{ position: 'absolute', left: 0, top: 0, width: s.w, height: s.h, backgroundColor: s.color }} />;
        case 'path': {
            const [bx, by, bw, bh] = s.box;
            return (
                <Svg style={{ position: 'absolute', left: bx, top: by }} width={bw} height={bh} viewBox={`${bx} ${by} ${bw} ${bh}`}>
                    <G transform={s.shift ? `translate(${s.shift[0]} ${s.shift[1]})` : undefined}>
                        <Path
                            d={s.d}
                            fill={s.fill ?? 'none'}
                            stroke={s.stroke}
                            strokeWidth={s.strokeWidth}
                            strokeLinecap='round'
                            strokeLinejoin='round'
                        />
                    </G>
                </Svg>
            );
        }
        case 'logoPath':
            return (
                <Svg style={{ position: 'absolute', left: 0, top: 0 }} width={LOGO_SIZE} height={LOGO_SIZE} viewBox={VIEWBOX}>
                    <Path d={s.d} fill={s.fill} />
                </Svg>
            );
        case 'glow': {
            const id = `launchGlow${p.id}`;
            return (
                <Svg style={{ position: 'absolute', left: -s.rx, top: -s.ry }} width={s.rx * 2} height={s.ry * 2}>
                    <Defs>
                        <RadialGradient id={id} cx='50%' cy='50%' rx='50%' ry='50%' fx='50%' fy='50%'>
                            {s.stops.map(st => (
                                <Stop key={st.offset} offset={st.offset} stopColor={st.color} stopOpacity={st.opacity} />
                            ))}
                        </RadialGradient>
                    </Defs>
                    <Ellipse cx={s.rx} cy={s.ry} rx={s.rx} ry={s.ry} fill={`url(#${id})`} />
                </Svg>
            );
        }
    }
};

/**
 * One particle: a zero-size view at its anchor, so scaling happens around the
 * anchor, carrying a static shape. Shows its first keyframe while it waits.
 * Every particle reads the beat's one clock (ms since the beat started), so
 * however long the beat takes to mount, they all start together.
 */
const ParticleView = memo(({ p, clock }: { p: Particle; clock: SharedValue<number> }) => {
    const ease = useMemo(() => easingFn(p.ease), [p]);
    const { delay, duration } = p;
    const at = p.keys.map(k => k.at);
    const xs = p.keys.map(k => k.x);
    const ys = p.keys.map(k => k.y);
    const os = p.keys.map(k => k.o);
    const sxs = p.keys.map(k => k.sx);
    const sys = p.keys.map(k => k.sy);

    const style = useAnimatedStyle(() => {
        const v = ease(Math.min(1, Math.max(0, (clock.value - delay) / duration)));
        const c = Extrapolation.CLAMP;
        return {
            opacity: interpolate(v, at, os, c),
            transform: [
                { translateX: interpolate(v, at, xs, c) },
                { translateY: interpolate(v, at, ys, c) },
                { scaleX: interpolate(v, at, sxs, c) },
                { scaleY: interpolate(v, at, sys, c) },
            ],
        };
    });

    return (
        <Animated.View style={[st.anchor, style]}>
            <ParticleShape p={p} />
        </Animated.View>
    );
});

const Particles = ({ list, clock }: { list: Particle[]; clock: SharedValue<number> }) => (
    <>
        {list.map(p => (
            <ParticleView key={p.id} p={p} clock={clock} />
        ))}
    </>
);

// ─── The logo, in parts that move on their own ───────────────────────────────
//
// Images, not react-native-svg: iOS shows the native launch image in Display
// P3, so the same hex values drawn as sRGB would look duller the moment this
// takes over. These carry the native image's pixel values, tagged Display P3
// (scripts/render-launch-logo-parts.py), and match it exactly.

const PART = {
    oLeft: require('../../../assets/images/launch/logo_o_left.png'),
    oRight: require('../../../assets/images/launch/logo_o_right.png'),
    arc: require('../../../assets/images/launch/logo_arc.png'),
    j: require('../../../assets/images/launch/logo_j.png'),
    dotLeft: require('../../../assets/images/launch/logo_dot_left.png'),
    dotRight: require('../../../assets/images/launch/logo_dot_right.png'),
};

const PART_COUNT = Object.keys(PART).length;

const LogoPart = ({ source, onLoad }: { source: number; onLoad: () => void }) => (
    <Image source={source} style={st.box} fadeDuration={0} onLoad={onLoad} />
);

// ─── The splash ──────────────────────────────────────────────────────────────

function LaunchSplashInner() {
    const { width: W, height: H } = useWindowDimensions();
    const reduceMotion = useReducedMotion();
    const ready = useLaunchReady();
    const covering = useLaunchCovering();

    // A background launch (location or refresh wake) has no launch screen to
    // continue, and by the time anyone opens the app it's already running.
    const [skipped] = useState(() => AppState.currentState === 'background');
    // Set when the weather arrives; the clocks start once it has mounted.
    const [play, setPlay] = useState<{ beat: Beat | null } | null>(null);
    const beat = play?.beat ?? null;
    const [revealing, setRevealing] = useState(false);

    const logoX = (W - LOGO_SIZE) / 2;
    const logoY = (H - LOGO_SIZE) / 2;
    const eyeX = logoX + EYE.cx;
    const eyeY = logoY + EYE.cy;

    const blink = useSharedValue(1);
    const umbP = useSharedValue(0);
    const foldP = useSharedValue(0);
    const squintP = useSharedValue(0);
    const evapP = useSharedValue(0);
    const rev = useSharedValue(0);
    const clock = useSharedValue(0);
    const fade = useSharedValue(1);

    // Hide the native launch screen only once this one looks the same: every
    // logo part decoded, then two frames for them to reach the screen. Only
    // from then on can anyone see this, so the blinking starts then too.
    const nativeHidden = useRef(false);
    const shownAt = useRef(0);
    const [shown, setShown] = useState(false);
    const hideNative = () => {
        if (nativeHidden.current) return;
        nativeHidden.current = true;
        requestAnimationFrame(() => requestAnimationFrame(() => {
            SplashScreen.hideAsync().catch(() => {});
            shownAt.current = Date.now();
            setShown(true);
        }));
    };
    const partsLoaded = useRef(0);
    const onPartLoad = () => {
        partsLoaded.current += 1;
        if (partsLoaded.current >= PART_COUNT) hideNative();
    };

    useEffect(() => {
        if (skipped) {
            SplashScreen.hideAsync().catch(() => {});
            markLaunchDone();
            return;
        }
        // If an image never reports in, don't hold the native screen forever.
        const hideTimer = setTimeout(hideNative, 1500);
        const timer = setTimeout(() => markLaunchReady(null), MAX_WAIT_MS);
        return () => {
            clearTimeout(hideTimer);
            clearTimeout(timer);
        };
    }, []);

    // Loading: the O's blink every second or so; the umbrella holds still.
    useEffect(() => {
        if (!shown || skipped || reduceMotion || ready) return;
        blink.value = withDelay(FIRST_BLINK_MS, withRepeat(withSequence(
            blinkOnce(),
            withDelay(1200, withTiming(1, { duration: 0 })),
        ), -1));
        return () => cancelAnimation(blink);
    }, [shown, reduceMotion]);

    // Ready: the weather's beat, then through the eye. Waits for this screen
    // to be showing, and for one whole blink to have been seen: on a quick
    // launch (Home's weather is cached) ready can land before the first blink
    // is due, and the blink is the logo saying hello.
    useEffect(() => {
        if (!ready || skipped || !shown) return;
        if (reduceMotion) {
            setRevealing(true);
            fade.value = withTiming(0, { duration: 320, easing: Easing.inOut(Easing.quad) }, done => {
                if (done) runOnJS(markLaunchDone)();
            });
            return;
        }
        const beat = ready.weather ? buildBeat(ready.weather, { W, H, logoX, logoY }) : null;
        cancelAnimation(blink);
        if (Date.now() - shownAt.current >= FIRST_BLINK_MS + BLINK_MS) {
            // A blink has been seen: don't wait out another, open the eyes now.
            blink.value = withTiming(1, { duration: 120 });
            setPlay({ beat });
            return;
        }
        blink.value = blinkOnce();
        const timer = setTimeout(() => setPlay({ beat }), BLINK_MS + 20);
        return () => clearTimeout(timer);
    }, [ready, shown]);

    // The beat's views are mounted: give them two frames to reach the screen,
    // then start every clock at once. (A storm is ~80 views; started any
    // earlier, a slow mount could swallow the whole beat.)
    useEffect(() => {
        if (!play) return;
        const b = play.beat;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let raf = requestAnimationFrame(() => {
            raf = requestAnimationFrame(() => {
                runTrack(umbP, b?.umbrella);
                runTrack(foldP, b?.foldX);
                runTrack(squintP, b?.squint);
                runTrack(evapP, b?.evaporate);
                const end = Math.max(0, ...(b?.particles ?? []).map(p => p.delay + p.duration));
                if (end) clock.value = withTiming(end, { duration: end, easing: Easing.linear });

                const hold = b?.holdMs ?? 0;
                timer = setTimeout(() => setRevealing(true), hold);
                rev.value = withDelay(hold, withTiming(REVEAL_MS, { duration: REVEAL_MS, easing: Easing.linear }, done => {
                    if (done) runOnJS(markLaunchDone)();
                }));
            });
        });
        return () => {
            cancelAnimationFrame(raf);
            if (timer) clearTimeout(timer);
        };
    }, [play]);

    // ── Styles driven by the clocks ──────────────────────────────────────────

    const rootStyle = useAnimatedStyle(() => ({ opacity: fade.value }));

    // Flying through: everything but the front weather zooms around the eye,
    // accelerating. The splash goes in its last 120 ms.
    // The hole covers the whole screen at 80% of the reveal, whatever the
    // screen's size, so the splash's last fade never shows a circle's edge.
    const cover = Math.hypot(Math.max(eyeX, W - eyeX), Math.max(eyeY, H - eyeY)) / EYE.hole;
    const zoomStyle = useAnimatedStyle(() => {
        const t = rev.value / REVEAL_MS;
        return {
            opacity: rev.value < 600 ? 1 : Math.max(0, 1 - (rev.value - 600) / 120),
            transform: [{ scale: Math.pow(cover, (t * t) / 0.64) }],
        };
    }, [cover]);
    const easeOut = (x: number) => {
        'worklet';
        const c = Math.min(1, Math.max(0, x));
        return 1 - (1 - c) * (1 - c);
    };
    const coverStyle = useAnimatedStyle(() => ({ opacity: 1 - easeOut(rev.value / 120) }));
    const backStyle = useAnimatedStyle(() => ({ opacity: 1 - easeOut(rev.value / 220) }));
    // The logo holds for the first 30% of its fade, then goes (ease-in).
    const liftStyle = useAnimatedStyle(() => {
        const c = Math.min(1, rev.value / 560);
        const p = c * c;
        return { opacity: p < 0.3 ? 1 : 1 - (p - 0.3) / 0.7 };
    });
    const frontStyle = useAnimatedStyle(() => ({
        opacity: rev.value < 480 ? 1 : Math.max(0, 1 - (rev.value - 480) / 240),
    }));

    const sq = beat?.squint;
    const eyeStyle = useAnimatedStyle(() => {
        const squint = sq ? interpolate(squintP.value, sq.at, sq.v, Extrapolation.CLAMP) : 1;
        const open = easeOut(rev.value / 120);
        return { transform: [{ scaleY: blink.value * (squint + (1 - squint) * open) }] };
    }, [sq]);

    const um = beat?.umbrella;
    const umbStyle = useAnimatedStyle(() => ({
        transform: [{ rotate: `${um ? interpolate(umbP.value, um.at, um.v, Extrapolation.CLAMP) : 0}deg` }],
    }), [um]);

    const fx = beat?.foldX;
    const fy = beat?.foldY;
    const foldStyle = useAnimatedStyle(() => ({
        transform: [
            { scaleX: fx ? interpolate(foldP.value, fx.at, fx.v, Extrapolation.CLAMP) : 1 },
            { scaleY: fy ? interpolate(foldP.value, fy.at, fy.v, Extrapolation.CLAMP) : 1 },
        ],
    }), [fx, fy]);

    const ev = beat?.evaporate;
    const dropStyle = useAnimatedStyle(() => {
        const e = ev ? interpolate(evapP.value, ev.at, ev.v, Extrapolation.CLAMP) : 0;
        return { opacity: 1 - e, transform: [{ translateY: -10 * e }, { scale: 1 - 0.65 * e }] };
    }, [ev]);

    const layers = useMemo(() => {
        const by = { back: [] as Particle[], lift: [] as Particle[], front: [] as Particle[] };
        beat?.particles.forEach(p => by[p.layer].push(p));
        return by;
    }, [beat]);

    // The black, with a hole cut at the eye. Solid views around a small square
    // that carries the round hole, so zooming 40x never rasterises a full-screen
    // SVG: plain views stay sharp at any scale.
    const h2 = EYE.hole + 2;
    const S = h2 * 2;
    const holeD = `M0 0H${S}V${S}H0Z M${h2 + EYE.hole} ${h2} A${EYE.hole} ${EYE.hole} 0 1 0 ${h2 - EYE.hole} ${h2} A${EYE.hole} ${EYE.hole} 0 1 0 ${h2 + EYE.hole} ${h2} Z`;

    if (skipped || !covering) return null;

    return (
        <Animated.View
            style={[StyleSheet.absoluteFill, rootStyle]}
            pointerEvents={revealing ? 'none' : 'auto'}
            accessibilityElementsHidden
            importantForAccessibility='no-hide-descendants'
        >
            <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: [eyeX, eyeY, 0] }, zoomStyle]}>
                <View style={[st.black, { left: 0, top: 0, width: W, height: eyeY - h2 + 1 }]} />
                <View style={[st.black, { left: 0, top: eyeY + h2 - 1, width: W, height: H - (eyeY + h2 - 1) }]} />
                <View style={[st.black, { left: 0, top: eyeY - h2, width: eyeX - h2 + 1, height: S }]} />
                <View style={[st.black, { left: eyeX + h2 - 1, top: eyeY - h2, width: W - (eyeX + h2 - 1), height: S }]} />
                <Svg style={{ position: 'absolute', left: eyeX - h2, top: eyeY - h2 }} width={S} height={S}>
                    <Path d={holeD} fill='#000' fillRule='evenodd' />
                </Svg>

                <Animated.View style={[StyleSheet.absoluteFill, backStyle]} pointerEvents='none'>
                    <Particles list={layers.back} clock={clock} />
                </Animated.View>

                <View style={[st.logo, { left: logoX, top: logoY }]}>
                    <Animated.View
                        style={[
                            st.black,
                            { left: EYE.cx - EYE.cover, top: EYE.cy - EYE.cover, width: EYE.cover * 2, height: EYE.cover * 2, borderRadius: EYE.cover },
                            coverStyle,
                        ]}
                    />
                    <Animated.View style={[st.box, liftStyle]}>
                        <Animated.View style={[st.box, { transformOrigin: [EYE.cx, EYE.cy, 0] }, eyeStyle]}>
                            <LogoPart onLoad={onPartLoad} source={PART.oLeft} />
                        </Animated.View>
                        <Animated.View style={[st.box, { transformOrigin: [EYE_RIGHT.cx, EYE_RIGHT.cy, 0] }, eyeStyle]}>
                            <LogoPart onLoad={onPartLoad} source={PART.oRight} />
                        </Animated.View>
                        <Animated.View style={[st.box, { transformOrigin: [UMB_PIVOT.x, UMB_PIVOT.y, 0] }, umbStyle]}>
                            <Animated.View style={[st.box, { transformOrigin: [FOLD_ORIGIN.x, FOLD_ORIGIN.y, 0] }, foldStyle]}>
                                <LogoPart onLoad={onPartLoad} source={PART.arc} />
                            </Animated.View>
                            <LogoPart onLoad={onPartLoad} source={PART.j} />
                        </Animated.View>
                        <Animated.View style={[st.box, { transformOrigin: [DROPS[0].x, DROPS[0].y, 0] }, dropStyle]}>
                            <LogoPart onLoad={onPartLoad} source={PART.dotLeft} />
                        </Animated.View>
                        <Animated.View style={[st.box, { transformOrigin: [DROPS[1].x, DROPS[1].y, 0] }, dropStyle]}>
                            <LogoPart onLoad={onPartLoad} source={PART.dotRight} />
                        </Animated.View>
                        <Particles list={layers.lift} clock={clock} />
                    </Animated.View>
                </View>
            </Animated.View>

            <Animated.View style={[StyleSheet.absoluteFill, frontStyle]} pointerEvents='none'>
                <Particles list={layers.front} clock={clock} />
            </Animated.View>
        </Animated.View>
    );
}

/**
 * If the splash itself ever throws, get out of the way: hide the native
 * screen, tell everyone it's done, and draw nothing.
 */
class SplashBoundary extends Component<{ children: React.ReactNode }, { failed: boolean }> {
    state = { failed: false };
    static getDerivedStateFromError() {
        return { failed: true };
    }
    componentDidCatch() {
        SplashScreen.hideAsync().catch(() => {});
        markLaunchDone();
    }
    render() {
        return this.state.failed ? null : this.props.children;
    }
}

export default function LaunchSplash() {
    return (
        <SplashBoundary>
            <LaunchSplashInner />
        </SplashBoundary>
    );
}

const st = StyleSheet.create({
    anchor: { position: 'absolute', left: 0, top: 0, width: 0, height: 0 },
    black: { position: 'absolute', backgroundColor: '#000' },
    logo: { position: 'absolute', width: LOGO_SIZE, height: LOGO_SIZE },
    box: { position: 'absolute', left: 0, top: 0, width: LOGO_SIZE, height: LOGO_SIZE },
});
