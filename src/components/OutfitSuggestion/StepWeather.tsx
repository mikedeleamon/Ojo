import { memo, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { View, Text } from '../primitives';
import { useSettings } from '../../context/SettingsContext';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { degreesIn, tempScaleOf } from '../../lib/units';
import type { TimelineStep } from '../../lib/layering/types';

/** Feels-like reads in the light blue the rest of Ojo uses for it. */
const FEELS_BLUE = '#93C5FD';
/** Gusts this strong (mph) cut through a light layer, so they're bold. */
export const STRONG_GUST_MPH = 25;
const KMH_PER_MPH = 1.609344;

/**
 * The numbers behind a layering step, on its right: "feels 52°" over
 * "gusts 25 mph". Renders nothing when the step has neither (older servers).
 */
const StepWeather = ({ step }: { step: TimelineStep }) => {
    const { colors } = useTheme();
    const { settings } = useSettings();
    const styles = useMemo(() => makeStyles(), []);
    const { feelsF, gustMph } = step;
    if (feelsF === undefined && gustMph === undefined) return null;
    const scale = tempScaleOf(settings);
    const strong = gustMph !== undefined && gustMph >= STRONG_GUST_MPH;
    const gust =
        gustMph === undefined
            ? null
            : scale === 'metric'
              ? `gusts ${Math.round(gustMph * KMH_PER_MPH)} km/h`
              : `gusts ${gustMph} mph`;
    return (
        <View style={styles.root}>
            {feelsF !== undefined && (
                <Text style={styles.feels}>feels {degreesIn(feelsF, scale)}°</Text>
            )}
            {gust && (
                <Text
                    style={[
                        styles.gust,
                        { color: strong ? colors.textPrimary : colors.textMuted },
                        strong && styles.gustStrong,
                    ]}
                >
                    {gust}
                </Text>
            )}
        </View>
    );
};

const makeStyles = () =>
    StyleSheet.create({
        root: { alignItems: 'flex-end', gap: 1, flexShrink: 0 },
        feels: {
            fontFamily: fonts.body,
            fontSize: 12,
            fontWeight: '600',
            fontVariant: ['tabular-nums'],
            color: FEELS_BLUE,
        },
        gust: { fontFamily: fonts.body, fontSize: 10.5, fontVariant: ['tabular-nums'] },
        gustStrong: { fontWeight: '700' },
    });

export default memo(StepWeather);
