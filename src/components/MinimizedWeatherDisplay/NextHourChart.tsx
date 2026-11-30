import { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
    Easing,
    FadeIn,
    runOnJS,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { Text } from '../primitives';
import { fonts } from '../../theme/tokens';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import {
    CHART_MINUTES,
    NextHourView,
    nextHourHeading,
    shortClock,
} from '../../lib/weather/nextHour';

/** How far the Now tile grows when its chart opens. */
export const NEXT_HOUR_CHART_W = 184;
const BAR_H = 28;
/** Intensity (mm/h) that fills a bar: moderate rain. */
const FULL_MM_H = 3.6;
const OPEN_MS = 340;
const EASE = Easing.bezier(0.22, 0.8, 0.24, 1);

/** The badge's blue. Not used on Now's glass itself, which is mid-tone on dark
 *  skies; text and bars there take the tile's own navy. */
export const RAIN_BLUE = '#1D4ED8';

interface Props {
    open: boolean;
    view: NextHourView | null;
    /** Text colour of the tile it sits in (Now is light glass with dark text). */
    color: string;
}

/**
 * The next hour's rain, one bar per minute, opening sideways inside the Now
 * tile. Width is animated rather than laid out once, so the tile and the hours
 * after it slide over as it opens and back as it closes.
 */
const NextHourChart = ({ open, view, color }: Props) => {
    const reduceMotion = useReduceMotion();
    const width = useSharedValue(open ? NEXT_HOUR_CHART_W : 0);
    const [mounted, setMounted] = useState(open);
    // Keeps drawing the last reading while the tile closes, in case a refresh
    // clears the data mid-animation.
    const lastView = useRef(view);
    if (view) lastView.current = view;

    useEffect(() => {
        if (open) setMounted(true);
        width.value = withTiming(
            open ? NEXT_HOUR_CHART_W : 0,
            { duration: reduceMotion ? 0 : OPEN_MS, easing: EASE },
            (finished) => {
                if (finished && !open) runOnJS(setMounted)(false);
            },
        );
    }, [open, reduceMotion, width]);

    const style = useAnimatedStyle(() => ({ width: width.value }));
    const v = lastView.current;
    if (!mounted || !v) return null;

    const bars = v.intensity.slice(0, CHART_MINUTES);
    const ticks = [0, 30, 60].map((o) => (o === 0 ? 'Now' : shortClock(v.startMs + o * 60_000)));

    return (
        <Animated.View style={[styles.clip, style]}>
            <Animated.View
                entering={reduceMotion ? undefined : FadeIn.delay(140).duration(240)}
                style={styles.inner}
            >
                <Text style={[styles.heading, { color }]} numberOfLines={1}>
                    {nextHourHeading(v)}
                </Text>
                <View style={[styles.bars, { borderBottomColor: color }]}>
                    {bars.map((mm, i) => (
                        <View
                            key={i}
                            style={[
                                styles.bar,
                                mm > 0
                                    ? { height: Math.max(2, Math.min(BAR_H, Math.round((mm / FULL_MM_H) * BAR_H))), backgroundColor: color }
                                    : { height: 2, backgroundColor: color, opacity: 0.18 },
                            ]}
                        />
                    ))}
                </View>
                <View style={styles.ticks}>
                    {ticks.map((t) => (
                        <Text key={t} style={[styles.tick, { color }]}>
                            {t}
                        </Text>
                    ))}
                </View>
            </Animated.View>
        </Animated.View>
    );
};

const styles = StyleSheet.create({
    clip: { overflow: 'hidden', alignSelf: 'stretch', justifyContent: 'center' },
    inner: { width: NEXT_HOUR_CHART_W, paddingLeft: 10, gap: 5 },
    heading: { fontFamily: fonts.body, fontSize: 11, fontWeight: '600' },
    bars: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: 1,
        height: 30,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    bar: { flex: 1, borderTopLeftRadius: 1, borderTopRightRadius: 1 },
    ticks: { flexDirection: 'row', justifyContent: 'space-between' },
    tick: { fontFamily: fonts.body, fontSize: 10, opacity: 0.7 },
});

export default memo(NextHourChart);
