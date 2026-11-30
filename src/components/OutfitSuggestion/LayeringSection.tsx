import { useMemo } from 'react';
import { View, Text, GlassCard } from '../primitives';
import { usePerfFlags } from '../../lib/debug/perfFlags';
import { articleDisplayName } from '../../types';
import type { OutfitSlot } from '../../lib/outfit/types';
import type { LayeringResult } from '../../lib/layering/types';
import { useTheme } from '../../theme/ThemeContext';
import { CSS_COLORS, LAYER_TIERS } from './constants';
import { makeLayerStyles } from './OutfitSuggestion.styles';
import StepWeather from './StepWeather';

const ConfidencePip = ({ value }: { value: number }) => {
    const { colors } = useTheme();
    const layerStyles = useMemo(() => makeLayerStyles(colors), [colors]);
    const pct = Math.round(value * 100);
    const col =
        pct >= 80
            ? colors.ratingHigh
            : pct >= 60
              ? colors.ratingMid
              : colors.ratingLow;
    return (
        <View style={[layerStyles.confidencePip, { borderColor: col }]}>
            <Text style={[layerStyles.confidenceText, { color: col }]}>
                Confidence Score: {pct}%
            </Text>
        </View>
    );
};

const LayerRow = ({
    label,
    slot,
}: {
    label: string;
    slot: OutfitSlot | null;
}) => {
    const { colors } = useTheme();
    const layerStyles = useMemo(() => makeLayerStyles(colors), [colors]);
    if (!slot) return null;
    const name = articleDisplayName(slot.article);
    const dotColor = slot.article.color ? CSS_COLORS[slot.article.color] : null;
    return (
        <View style={layerStyles.layerRow}>
            <Text style={layerStyles.layerTierLabel}>{label}</Text>
            <View style={layerStyles.layerRowDivider} />
            {dotColor && (
                <View style={[layerStyles.layerDot, { backgroundColor: dotColor }]} />
            )}
            <Text style={layerStyles.layerName} numberOfLines={1}>
                {name}
            </Text>
            {slot.article.fabricType ? (
                <Text style={layerStyles.layerFabric}>{slot.article.fabricType}</Text>
            ) : null}
        </View>
    );
};

export const LayeringSection = ({ layering }: { layering: LayeringResult }) => {
    const { colors, innerGlassTint } = useTheme();
    const perf = usePerfFlags();
    const layerStyles = useMemo(() => makeLayerStyles(colors), [colors]);
    const hasLayers =
        layering.layers.base || layering.layers.mid || layering.layers.outer;
    return (
        <View style={layerStyles.root}>
            <View style={layerStyles.header}>
                <Text style={layerStyles.title}>Layering</Text>
                <ConfidencePip value={layering.confidence} />
            </View>

            {hasLayers && (
                // Not glass by default: it sits inside the outfit card, which
                // is no longer a glass surface either, so this would blur the
                // animated sky directly. The style already carries the
                // translucent bg + border the fallback path draws, so it looks
                // the same. See lib/debug/perfFlags.
                <GlassCard
                    style={layerStyles.layerStack}
                    disableGlass={!perf.outfitInnerGlass}
                    glassTint={innerGlassTint}
                >
                    {LAYER_TIERS.map(({ key, label }) => (
                        <LayerRow
                            key={key}
                            label={label}
                            slot={layering.layers[key]}
                        />
                    ))}
                </GlassCard>
            )}

            <Text style={layerStyles.recommendation}>{layering.recommendation}</Text>

            {layering.timeline && layering.timeline.length > 0 && (
                <View style={layerStyles.timeline}>
                    {layering.timeline.map((step, i) => (
                        <View key={i} style={layerStyles.timelineRow}>
                            <Text style={layerStyles.timelineTime}>{step.time}</Text>
                            <View style={layerStyles.timelineDivider} />
                            <Text style={layerStyles.timelineAction}>{step.action}</Text>
                            <StepWeather step={step} />
                        </View>
                    ))}
                </View>
            )}
        </View>
    );
};
