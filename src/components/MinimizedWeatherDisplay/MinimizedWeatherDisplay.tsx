import { memo, useMemo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { Text, GlassCard } from '../primitives';
import WeatherIconDisplay from '../WeatherIconDisplay/WeatherIconDisplay';
import {
    ColorTokens,
    fonts,
    fontSizes,
    radius,
    spacing,
} from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { LIGHT_SKY_SCRIM } from '../../lib/weather/skyContrast';
import { LATER_AT } from '../../lib/weather/nextHour';
import { RAIN_BLUE } from './NextHourChart';

/** Rain chance on the hours (not Now) while the rain lens is on. */
const LENS_TEXT = '#CFE6FF';
/** Outline on hours at LATER_AT or more while the lens is on. */
const LENS_STRONG_BORDER = 'rgba(207, 230, 255, 0.85)';
const DROP = 'M12 2.5S5 10.5 5 15a7 7 0 0 0 14 0c0-4.5-7-12.5-7-12.5z';

const Drop = ({ size, fill, stroke }: { size: number; fill: string; stroke?: string }) => (
    <Svg width={size} height={size} viewBox='0 0 24 24'>
        <Path d={DROP} fill={fill} stroke={stroke} strokeWidth={stroke ? 2.6 : 0} strokeLinejoin='round' />
    </Svg>
);

/**
 * Now is frosted light glass: the native material tinted white, so it keeps its
 * depth and highlights instead of turning into a flat light card.
 *
 * 0.4 is as little white as its navy text allows: on a clear night the tile
 * measures L* 57 and the text 4.93:1 (0.3 drops to 3.77:1). Pale skies keep it
 * lighter (snow: L* 82, 10.7:1). It was 0.6, which read as near-white.
 */
const NOW_GLASS_TINT = 'rgba(255, 255, 255, 0.4)';

interface Props {
    weather: string;
    temperature: number;
    time: string;
    tempUnit: string;
    isDay: boolean;
    isNow?: boolean;
    /** Forwarded from the dev perf panel so the strip participates in the
     *  glass on/off bisection along with the rest of the HUD. */
    disableGlass?: boolean;
    /** The sky behind is pale (see skyContrast): darken the tile so its white
     *  text stays readable. */
    onLightSky?: boolean;

    // ── Rain lens (see lib/weather/nextHour) ──────────────────────────────────
    /** This hour's chance of rain, 0–100. Shown in place of the temperature while `lensOn`. */
    rainChance?: number;
    lensOn?: boolean;
    /** Fade the temperature ↔ chance swap in after this many ms (a ripple from Now). */
    swapDelay?: number;
    /** Animate the swap at all. Off until the lens is first used, so the strip
     *  doesn't fade in on every load. */
    animateSwap?: boolean;
    /** Now only: the news badge on the tile's corner ("12m", "Ends 25m", "70%", "4 PM"). */
    badge?: string | null;
    /** Now only: a small drop beside "Now" saying the tile can be tapped when there's no badge. */
    hint?: boolean;
    /** Now: toggles the lens. Other hours: opens or closes their details. */
    onPress?: () => void;
    /** This hour's details are open below the strip: a white ring marks it. */
    selected?: boolean;
    accessibilityLabel?: string;
    /** Now only: the next-hour chart that opens beside the tile's column. */
    chart?: ReactNode;
    onLayout?: (e: LayoutChangeEvent) => void;
}

const formatTime = (iso: string) =>
    new Date(iso).toLocaleString('en-US', { hour: 'numeric', hour12: true });

const makeStyles = (colors: ColorTokens) =>
    StyleSheet.create({
        card: {
            alignItems: 'center',
            gap: 6,
            paddingVertical: spacing.sm,
            paddingHorizontal: spacing.sm,
            backgroundColor: colors.glassBg,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.glassBorder,
            minWidth: 64,
        },
        cardNow: {
            borderColor: colors.glassBgStrong,
            backgroundColor: colors.glassBgStrong,
        },
        time: {
            fontFamily: fonts.body,
            fontSize: 11,
            color: colors.textSecondary,
        },
        timeNow: { color: colors.textPrimary, fontWeight: '600' as const },
        // Now is inverted on every sky: light glass with dark text, the way the
        // app marks the selected item elsewhere (the active occasion chip, the
        // active closet tab, "Wore this today"). One cue that reads on any sky.
        // The background colour is the fallback path's; on iOS 26 the native
        // glass takes NOW_GLASS_TINT.
        cardNowInverted: { backgroundColor: colors.saveBtnBg, borderColor: colors.saveBtnBg },
        onInverted: { color: colors.saveBtnText },
        // Light sky: the glass gets a navy scrim (backgroundColor is the
        // fallback path's copy of it), and the hour label goes full strength.
        cardLight: { backgroundColor: LIGHT_SKY_SCRIM },
        timeLight: { color: colors.textPrimary },
        temp: {
            fontFamily: fonts.body,
            fontSize: fontSizes.xs,
            color: colors.textPrimary,
        },
        // With a chart, Now lays its usual column out beside it.
        cardRow: { flexDirection: 'row', gap: 0 },
        column: { alignItems: 'center', gap: 6 },
        timeRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
        chance: {
            fontFamily: fonts.body,
            fontSize: fontSizes.xs,
            fontWeight: '600' as const,
            fontVariant: ['tabular-nums'],
            color: LENS_TEXT,
        },
        chanceRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
        selectedRing: {
            ...StyleSheet.absoluteFill,
            borderRadius: radius.md,
            borderWidth: 2,
            borderColor: '#FFFFFF',
        },
        strong: {
            ...StyleSheet.absoluteFill,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: LENS_STRONG_BORDER,
        },
        badge: {
            position: 'absolute',
            top: -7,
            right: -7,
            height: 18,
            paddingHorizontal: 6,
            borderRadius: 9,
            borderWidth: 1,
            borderColor: RAIN_BLUE,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 2,
        },
        badgeText: { fontFamily: fonts.body, fontSize: 10.5, fontWeight: '700' as const },
    });

const MinimizedWeatherDisplay = ({
    weather,
    temperature,
    time,
    tempUnit,
    isDay,
    isNow,
    disableGlass,
    onLightSky = false,
    rainChance,
    lensOn = false,
    swapDelay = 0,
    animateSwap = false,
    badge,
    hint = false,
    onPress,
    selected = false,
    accessibilityLabel,
    chart,
    onLayout,
}: Props) => {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const showChance = lensOn && rainChance !== undefined;
    const strong = showChance && !isNow && rainChance >= LATER_AT;
    // Now's glass is mid-tone on dark skies, where blue measured under 2:1;
    // its own navy text colour is what reads there. Blue stays on the badge.
    const nowInk = colors.saveBtnText;
    const value = showChance ? (
        <View style={styles.chanceRow}>
            <Drop size={8} fill={isNow ? nowInk : LENS_TEXT} />
            <Text style={[styles.chance, isNow && { color: nowInk }]}>{Math.round(rainChance)}%</Text>
        </View>
    ) : (
        <Text style={[styles.temp, isNow && styles.onInverted]}>
            {temperature}° {tempUnit}
        </Text>
    );
    const tile = (
        // One glass surface per hour, deliberately — this was consolidated into
        // a single card spanning the strip and that measured WORSE on an iPhone
        // 16. Offscreen tiles are clipped by the horizontal ScrollView and blur
        // nothing, and the gaps between tiles aren't blurred either, so ~5 small
        // visible patches cost less than one contiguous full-width surface.
        // Blurred AREA is what this screen is sensitive to, not surface count.
        <GlassCard
            glassStyle={isNow ? 'regular' : 'clear'}
            style={[
                styles.card,
                isNow && styles.cardNow,
                onLightSky && styles.cardLight,
                isNow && styles.cardNowInverted,
                chart !== undefined && styles.cardRow,
            ]}
            tintColor={!isNow && onLightSky ? LIGHT_SKY_SCRIM : undefined}
            glassTint={isNow ? NOW_GLASS_TINT : undefined}
            disableGlass={disableGlass}
        >
            {selected ? (
                <View style={styles.selectedRing} pointerEvents='none' />
            ) : strong ? (
                <View style={styles.strong} pointerEvents='none' />
            ) : null}
            <View style={styles.column}>
                <View style={styles.timeRow}>
                    <Text
                        style={[
                            styles.time,
                            onLightSky && styles.timeLight,
                            isNow && styles.timeNow,
                            isNow && styles.onInverted,
                        ]}
                    >
                        {isNow ? 'Now' : formatTime(time)}
                    </Text>
                    {hint && <Drop size={9} fill={lensOn ? nowInk : 'none'} stroke={nowInk} />}
                </View>
                <WeatherIconDisplay
                    condition={weather}
                    isDay={isDay}
                    size='small'
                    color={isNow ? colors.saveBtnText : undefined}
                />
                {/* Keyed on the mode so the swap fades in, rippling out from Now. */}
                <Animated.View
                    key={showChance ? 'chance' : 'temp'}
                    entering={animateSwap ? FadeIn.delay(swapDelay).duration(240) : undefined}
                >
                    {value}
                </Animated.View>
            </View>
            {chart}
        </GlassCard>
    );

    if (!onPress && !badge && !onLayout) return tile;
    return (
        <View onLayout={onLayout}>
            {onPress ? (
                <Pressable
                    onPress={onPress}
                    accessibilityRole='button'
                    accessibilityLabel={accessibilityLabel}
                    accessibilityState={isNow ? { expanded: lensOn } : { expanded: selected }}
                    style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
                >
                    {tile}
                </Pressable>
            ) : (
                tile
            )}
            {badge ? (
                <View
                    pointerEvents='none'
                    style={[styles.badge, { backgroundColor: lensOn ? '#FFFFFF' : RAIN_BLUE }]}
                >
                    <Drop size={9} fill={lensOn ? RAIN_BLUE : '#FFFFFF'} />
                    <Text style={[styles.badgeText, { color: lensOn ? RAIN_BLUE : '#FFFFFF' }]}>{badge}</Text>
                </View>
            ) : null}
        </View>
    );
};

export default memo(MinimizedWeatherDisplay);
