/**
 * TomorrowCard — "Tonight and tomorrow", under today's outfit from 5 PM.
 *
 * Tonight's low (and rain, when the hourly data has it), then tomorrow's
 * forecast and the outfit Ojo would pick for it: the same pick the Tomorrow
 * Prep widget and Siri give (lib/widget/tomorrowOutfit). A preview, not a
 * second outfit card: small photos with names, nothing to swap or log, and no
 * layering sentence (the engine writes it as "today's temperature").
 *
 * When tomorrow is a trip day the outfit here would be for the wrong city (or
 * would ignore the one planned in TripFit), so the card says which trip day it
 * is and links to the trip instead.
 */

import { memo, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { View, Text, Pressable, Image } from '../primitives';
import GarmentSilhouette, { hasSilhouette } from '../GarmentSilhouette';
import { HangerIcon } from '../shared/HangerIcon';
import { articleDisplayName, type ClothingArticle } from '../../types';
import { useTheme } from '../../theme/ThemeContext';
import { fonts, fontSizes, fontWeights, radius, spacing, type ColorTokens } from '../../theme/tokens';
import type { TomorrowTrip } from '../../lib/tomorrowOnHome';

interface Props {
    /** "Down to 41°, rain likely from 9 PM", or null when the hourly data can't say. */
    tonight: string | null;
    /** "Wednesday". */
    dayName: string;
    /** "58° / 41° · Light rain · 60% rain". */
    weatherLine: string;
    /** The outfit's one-line headline, when there is an outfit. */
    headline?: string;
    /** Tomorrow's pieces. */
    pieces?: ClothingArticle[];
    /** Set when tomorrow is a day of a saved trip. */
    trip?: TomorrowTrip | null;
    onOpenTrip?: () => void;
}

function TomorrowCard({ tonight, dayName, weatherLine, headline, pieces, trip, onOpenTrip }: Props) {
    const { colors } = useTheme();
    const st = useMemo(() => makeStyles(colors), [colors]);
    const tripName = trip ? trip.plan.name || trip.plan.destination : '';

    return (
        <View style={st.card} accessibilityLabel={`Tonight and ${dayName}`}>
            {tonight ? (
                <View style={st.block}>
                    <Text style={st.label}>Tonight</Text>
                    <Text style={st.tonight}>{tonight}</Text>
                </View>
            ) : null}

            {tonight ? <View style={st.rule} /> : null}

            <View style={st.block}>
                <Text style={st.label}>{`Tomorrow · ${dayName}`}</Text>
                {trip ? (
                    <>
                        <Text style={st.headline}>
                            {`Day ${trip.day} of ${trip.total} in ${trip.plan.destination}`}
                        </Text>
                        <Text style={st.body}>Your outfit for it is planned in TripFit.</Text>
                        {onOpenTrip ? (
                            <Pressable
                                onPress={onOpenTrip}
                                style={({ pressed }) => [st.link, pressed && { opacity: 0.6 }]}
                                hitSlop={8}
                                accessibilityRole='button'
                                accessibilityLabel={`See your ${tripName} trip`}
                            >
                                <Text style={st.linkText}>See your trip</Text>
                            </Pressable>
                        ) : null}
                    </>
                ) : (
                    <>
                        <Text style={st.weather}>{weatherLine}</Text>
                        {headline ? <Text style={st.headline}>{headline}</Text> : null}
                        {pieces && pieces.length > 0 ? (
                            <View style={st.pieces}>
                                {pieces.map((a) => (
                                    <View key={a._id} style={st.piece}>
                                        <View style={st.photo}>
                                            {a.imageUrl ? (
                                                <Image source={{ uri: a.imageUrl }} style={st.photoFill} resizeMode='cover' />
                                            ) : hasSilhouette(a.clothingType) ? (
                                                <GarmentSilhouette clothingType={a.clothingType} size={20} />
                                            ) : (
                                                <HangerIcon size={18} color={colors.textMuted} />
                                            )}
                                        </View>
                                        <Text style={st.pieceName} numberOfLines={2}>
                                            {articleDisplayName(a)}
                                        </Text>
                                    </View>
                                ))}
                            </View>
                        ) : null}
                    </>
                )}
            </View>
        </View>
    );
}

const makeStyles = (colors: ColorTokens) =>
    StyleSheet.create({
        card: {
            gap: spacing.sm,
            marginTop: spacing.sm,
            padding: spacing.sm,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.glassBorder,
            backgroundColor: colors.glassBg,
        },
        block: { gap: spacing.xs },
        rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.glassBorder },
        label: {
            fontFamily: fonts.body,
            fontSize: fontSizes.xs,
            color: colors.textMuted,
            fontWeight: fontWeights.medium,
            textTransform: 'uppercase',
            letterSpacing: 1,
        },
        tonight: {
            fontFamily: fonts.body,
            fontSize: fontSizes.sm,
            color: colors.textPrimary,
        },
        weather: {
            fontFamily: fonts.body,
            fontSize: fontSizes.sm,
            color: colors.textSecondary,
        },
        headline: {
            fontFamily: fonts.body,
            fontSize: fontSizes.base,
            fontWeight: fontWeights.semibold,
            color: colors.textPrimary,
        },
        body: {
            fontFamily: fonts.body,
            fontSize: fontSizes.xs,
            color: colors.textSecondary,
            lineHeight: fontSizes.xs * 1.5,
        },
        pieces: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
        piece: { width: 64, alignItems: 'center', gap: 4 },
        photo: {
            width: 56,
            height: 56,
            borderRadius: radius.sm,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.glassBg,
            borderWidth: 1,
            borderColor: colors.glassBorder,
        },
        photoFill: { width: '100%', height: '100%' },
        pieceName: {
            fontFamily: fonts.body,
            fontSize: 11,
            color: colors.textSecondary,
            textAlign: 'center',
        },
        link: { alignSelf: 'flex-start', paddingVertical: 4 },
        linkText: {
            fontFamily: fonts.body,
            fontSize: fontSizes.sm,
            fontWeight: fontWeights.semibold,
            color: colors.textPrimary,
            textDecorationLine: 'underline',
        },
    });

export default memo(TomorrowCard);
