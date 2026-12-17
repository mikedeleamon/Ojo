/**
 * TomorrowScroll — what Home carries on into from 5 PM, below today's outfit:
 * a stretch of night, a sunrise line, then tomorrow as its own section
 * (forecast, hours and outfit). The sky behind changes as the line comes up
 * (TomorrowSky); WeatherHUD owns that and the top bar.
 *
 * Tonight has no section of its own: the hour tiles at the top of Home already
 * run past it, and today's layering steps say when to add or drop a layer.
 *
 * When tomorrow is a day of a saved trip, the weather and outfit here would be
 * for wherever the phone is now, so the section points to the trip instead.
 */

import { memo, useRef } from 'react';
import { StyleSheet, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text, Pressable, GlassCard } from '../primitives';
import MinimizedWeatherDisplay from '../MinimizedWeatherDisplay/MinimizedWeatherDisplay';
import WeatherIconDisplay from '../WeatherIconDisplay/WeatherIconDisplay';
import TomorrowOutfit from '../OutfitSuggestion/TomorrowOutfit';
import type { TomorrowKit } from '../OutfitSuggestion/tomorrowKit';
import { useAppNavigation } from '../../hooks/useAppNavigation';
import { usePerfFlags } from '../../lib/debug/perfFlags';
import {
    sunriseLabel,
    tomorrowGlassTempF,
    tomorrowHours,
    tomorrowSkies,
    tomorrowSummary,
} from '../../lib/scrollIntoTomorrow';
import { weekdayFor } from '../../lib/tomorrowOnHome';
import { fToC } from '../../lib/units';
import { backdropLayersFor } from '../../lib/weather/backdropLayers';
import { edgeSplashes, glassEffectFor } from '../../lib/weather/weatherGlass';
import { LIGHT_SKY_CARD_TINT, LIGHT_SKY_TEXT } from '../../lib/weather/skyContrast';
import { fonts, fontSizes, fontWeights, spacing } from '../../theme/tokens';
import type { DailyForecast, Forecast, Settings } from '../../types';

/** Room for the night to turn to dawn before the morning arrives. */
const NIGHT_GAP = 210;
/** Tomorrow is at least this much of the screen, so the line can reach the top
 *  and the morning sky can finish coming in even with no outfit below. */
const MIN_TOMORROW = 0.8;

interface Props {
    day: DailyForecast;
    today: DailyForecast | undefined;
    /** The forecast hours, far enough to cover tomorrow. */
    hours: Forecast[];
    settings: Settings;
    /** From today's outfit card; null until it has loaded. */
    kit: TomorrowKit | null;
    /** The sunrise line is over a pale sky (the current one, or dawn coming in). */
    lineOnLight: boolean;
    /** Tomorrow's skies are pale, or have cloud on them. */
    morningPale: boolean;
    morningCloudy: boolean;
    cardStyle: StyleProp<ViewStyle>;
    animate: boolean;
    /** The sunrise line's place in the scroll content. */
    onSunrise: (y: number) => void;
}

function TomorrowScroll({
    day, today, hours, settings, kit, lineOnLight, morningPale, morningCloudy, cardStyle, animate, onSunrise,
}: Props) {
    const perf = usePerfFlags();
    const nav = useAppNavigation();
    const { height } = useWindowDimensions();
    const isMetric = settings.temperatureScale === 'Metric';
    const temp = (f: number) => (isMetric ? fToC(f) : Math.round(f));

    // onLayout is relative to the parent, so the line's place in the page is
    // this block's offset plus the line's own.
    const at = useRef({ root: -1, line: -1 });
    const place = (key: 'root' | 'line', y: number) => {
        at.current[key] = y;
        const { root, line } = at.current;
        if (root >= 0 && line >= 0) onSunrise(root + line);
    };

    const trip = kit?.trip ?? null;
    const morning = tomorrowHours(hours);
    const sky = tomorrowSkies(day, hours).morning;
    const dayName = weekdayFor(day.date);

    // Over cloud or a pale sky the greys go full white with a halo, as on today's header.
    const skyText = morningPale || morningCloudy ? LIGHT_SKY_TEXT : null;
    const glassEffect = perf.weatherGlass
        ? glassEffectFor(backdropLayersFor(sky, true).rain, tomorrowGlassTempF(day, hours))
        : null;
    // The same test as today's card, read from tomorrow's sky.
    const splashing = glassEffect?.kind === 'rain' && edgeSplashes(sky);

    return (
        <View collapsable={false} onLayout={(e) => place('root', e.nativeEvent.layout.y)}>
            <View style={st.gap} />
            <View style={st.sunrise} onLayout={(e) => place('line', e.nativeEvent.layout.y)}>
                {lineOnLight && (
                    <LinearGradient pointerEvents='none' colors={SCRIM_COLORS} style={st.scrim} />
                )}
                <View style={st.line} />
                <Text style={[st.sunriseText, LIGHT_SKY_TEXT]}>{sunriseLabel(day)}</Text>
                <View style={st.line} />
            </View>

            {/* No extra room on a trip day: there's no morning sky to finish. */}
            <View style={[st.tomorrow, !trip && { minHeight: height * MIN_TOMORROW }]}>
                <Text
                    style={[st.day, skyText]}
                    accessibilityRole='header'
                    accessibilityLabel={`Tomorrow, ${dayName}`}
                >
                    {dayName}
                </Text>

                {trip ? (
                    <GlassCard
                        style={cardStyle}
                        disableGlass={!perf.outfitCardGlass}
                        glassTint={LIGHT_SKY_CARD_TINT}
                    >
                        <Text style={st.tripTitle}>
                            {`Day ${trip.day} of ${trip.total} in ${trip.plan.destination}`}
                        </Text>
                        <Text style={st.tripBody}>Your outfit for it is planned in TripFit.</Text>
                        <Pressable
                            onPress={() => nav.push('/(tabs)/tripfit', { planId: trip.plan.id })}
                            style={({ pressed }) => [st.tripLink, pressed && { opacity: 0.6 }]}
                            hitSlop={8}
                            accessibilityRole='button'
                            accessibilityLabel={`See your ${trip.plan.name || trip.plan.destination} trip`}
                        >
                            <Text style={st.tripLinkText}>See your trip</Text>
                        </Pressable>
                    </GlassCard>
                ) : (
                    <>
                        <Text style={[st.summary, skyText]}>{tomorrowSummary(day, hours, today)}</Text>
                        <View style={st.temps}>
                            <WeatherIconDisplay condition={day.dayPhrase} isDay size='medium' />
                            <Text style={[st.high, skyText]}>{temp(day.maxTempF)}°</Text>
                            <Text style={[st.low, skyText]}>/ {temp(day.minTempF)}°</Text>
                        </View>
                        {morning.length > 0 && (
                            <View style={st.hours}>
                                {morning.map((h) => (
                                    <MinimizedWeatherDisplay
                                        key={h.DateTime}
                                        weather={h.IconPhrase}
                                        temperature={temp(h.Temperature.Value)}
                                        time={h.DateTime}
                                        tempUnit={isMetric ? 'C' : 'F'}
                                        isDay={h.IsDaylight}
                                        disableGlass={!perf.glass}
                                        onLightSky={morningPale}
                                    />
                                ))}
                            </View>
                        )}
                        {kit && (
                            <TomorrowOutfit
                                kit={kit}
                                day={day}
                                settings={settings}
                                cardStyle={cardStyle}
                                onLightSky={morningPale}
                                glassEffect={glassEffect}
                                splashing={splashing}
                                animate={animate}
                            />
                        )}
                    </>
                )}
            </View>
        </View>
    );
}

/** A soft navy wash behind the sunrise line while pale sky is behind it. */
const SCRIM_COLORS = ['rgba(15,23,42,0)', 'rgba(15,23,42,0.35)', 'rgba(15,23,42,0)'] as const;

const st = StyleSheet.create({
    // Reaches past the line's own height, so the fade has room to be soft.
    scrim: { position: 'absolute', left: 0, right: 0, top: -48, bottom: -48 },
    hours: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.md },
    gap: { height: NIGHT_GAP },
    sunrise: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: spacing.md },
    line: { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.55)' },
    sunriseText: { fontFamily: fonts.body, fontSize: fontSizes.sm, fontWeight: fontWeights.medium },
    tomorrow: { paddingTop: 36, gap: spacing.sm },
    day: { textAlign: 'center', fontFamily: fonts.hero, fontSize: 36, color: '#FFFFFF' },
    summary: {
        marginTop: -6,
        marginHorizontal: spacing.md,
        textAlign: 'center',
        fontFamily: fonts.body,
        fontSize: fontSizes.lg,
        color: 'rgba(255,255,255,0.85)',
    },
    temps: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 10,
        marginBottom: spacing.xs,
    },
    high: { fontFamily: fonts.hero, fontSize: 56, color: '#FFFFFF' },
    low: { fontFamily: fonts.hero, fontSize: 28, color: 'rgba(255,255,255,0.8)' },
    tripTitle: {
        fontFamily: fonts.body,
        fontSize: fontSizes.base,
        fontWeight: fontWeights.semibold,
        color: '#FFFFFF',
    },
    tripBody: {
        marginTop: spacing.xs,
        fontFamily: fonts.body,
        fontSize: fontSizes.sm,
        color: 'rgba(255,255,255,0.85)',
    },
    tripLink: { alignSelf: 'flex-start', paddingVertical: spacing.xs },
    tripLinkText: {
        fontFamily: fonts.body,
        fontSize: fontSizes.sm,
        fontWeight: fontWeights.semibold,
        color: '#FFFFFF',
        textDecorationLine: 'underline',
    },
});

export default memo(TomorrowScroll);
