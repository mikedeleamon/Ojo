import { memo } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { View, Text, GlassCard } from '../primitives';
import { fonts, spacing } from '../../theme/tokens';
import { LIGHT_SKY_SCRIM } from '../../lib/weather/skyContrast';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import type { HourDetails } from '../../lib/weather/hourDetails';

interface Props {
    details: HourDetails;
    disableGlass?: boolean;
    /** Pale sky behind: the same navy scrim the hour tiles take, so white text reads. */
    onLightSky?: boolean;
}

/**
 * The card under the hours when one is tapped: that hour's feels-like, rain,
 * wind and gusts. Text sits on glass over the sky, so it stays white
 * (see feedback on white text).
 */
const HourDetailsCard = ({ details, disableGlass, onLightSky = false }: Props) => {
    const reduceMotion = useReduceMotion();
    return (
        <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(200)} style={styles.wrap}>
            <GlassCard
                glassStyle='clear'
                tintColor={onLightSky ? LIGHT_SKY_SCRIM : undefined}
                disableGlass={disableGlass}
                style={styles.card}
                accessible
                accessibilityLabel={[
                    details.title,
                    details.gapText,
                    ...details.stats.map((s) => `${s.label} ${s.value === '—' ? 'unknown' : s.value}`),
                    details.windNote,
                ]
                    .filter(Boolean)
                    .join('. ')}
            >
                <View style={styles.head}>
                    <Text style={styles.title}>{details.title}</Text>
                    {details.gapText ? <Text style={styles.soft}>{details.gapText}</Text> : null}
                </View>
                <View style={styles.stats}>
                    {details.stats.map((s) => (
                        <View key={s.label} style={styles.stat}>
                            <Text style={styles.label}>{s.label}</Text>
                            <Text style={styles.value}>{s.value}</Text>
                        </View>
                    ))}
                </View>
                {details.windNote ? <Text style={styles.soft}>{details.windNote}</Text> : null}
            </GlassCard>
        </Animated.View>
    );
};

const styles = StyleSheet.create({
    wrap: { marginHorizontal: spacing.md, marginBottom: spacing.md },
    card: {
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 16,
        gap: 10,
        backgroundColor: 'rgba(255,255,255,0.12)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.22)',
    },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
    title: { fontFamily: fonts.body, fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
    soft: { fontFamily: fonts.body, fontSize: 12.5, color: 'rgba(255,255,255,0.75)' },
    stats: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, gap: 1 },
    label: { fontFamily: fonts.body, fontSize: 11, color: 'rgba(255,255,255,0.65)' },
    value: { fontFamily: fonts.body, fontSize: 16, fontWeight: '500', fontVariant: ['tabular-nums'], color: '#FFFFFF' },
});

export default memo(HourDetailsCard);
