/**
 * TomorrowOutfit — tomorrow's outfit card, further down Home in the evening.
 *
 * Looks and browses like today's card (closet, score, occasion chips, a few
 * options, long-press to swap) but it's a preview: nothing here is logged,
 * saved, sent to the widget or turned into a reminder, and a chip or swap made
 * here doesn't carry over to the morning. That's why it isn't a second
 * OutfitSuggestion, which does all of those things.
 *
 * With no chip touched, the first option is the one the Tomorrow widget and
 * Siri give (lib/widget/tomorrowOutfit).
 *
 * With no closet, or one that can't make an outfit, it's today's generic
 * suggestion worked out for tomorrow's weather instead.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { View, Text, Pressable, GlassCard, GlassGroup } from '../primitives';
import OccasionChips from '../OccasionChips';
import WeatherGlassOverlay from '../WeatherGlass/WeatherGlassOverlay';
import RainEdgeSplash, { SPLASH_RISE } from '../WeatherGlass/RainEdgeSplash';
import SwapSheet from './SwapSheet';
import GenericSuggestion from './GenericSuggestion';
import { ArticleThumb, PreferredBadge, ScoreBadge } from './OutfitSuggestion';
import { makeStyles } from './OutfitSuggestion.styles';
import { BREAKDOWN_LABELS, REMOVABLE_ROLES, ROLE_LABELS } from './constants';
import { outfitTabSubtitle, whyThisOutfit } from './copy';
import type { TomorrowKit } from './tomorrowKit';
import type { ScrollViewRef } from '../../types/nativeRefs';
import { useAppNavigation } from '../../hooks/useAppNavigation';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { usePerfFlags } from '../../lib/debug/perfFlags';
import { hapticImpact, hapticSuccess } from '../../lib/haptics';
import { runAfterInteractions } from '../../lib/runAfterInteractions';
import { synthesizeDayWeather } from '../../lib/outfit/dayOutfit';
import {
    articleZoneLabel,
    generateOutfits,
    personalizedScoreLevel,
    swapAlternatives,
    type OutfitResult,
    type OutfitSlot,
    type SwapOption,
} from '../../lib/outfitEngine';
import { forTomorrow, genericForTomorrow, tomorrowNotes } from '../../lib/scrollIntoTomorrow';
import type { GenericOutfit } from '../../lib/archetypes/genericOutfit';
import type { GlassEffect } from '../../lib/weather/weatherGlass';
import {
    LIGHT_SKY_CARD_TEXT,
    LIGHT_SKY_CARD_TINT,
    LIGHT_SKY_INNER_TINT,
} from '../../lib/weather/skyContrast';
import { ThemeOverride, useTheme } from '../../theme/ThemeContext';
import { spacing } from '../../theme/tokens';
import type { ClothingArticle, DailyForecast, OutfitOccasion, Settings } from '../../types';

interface Props {
    kit: TomorrowKit;
    day: DailyForecast;
    settings: Settings;
    cardStyle: StyleProp<ViewStyle>;
    /** Tomorrow's sky is pale: darken the card as today's is darkened. */
    onLightSky: boolean;
    /** Rain beads, frost or heat shimmer for tomorrow's weather. */
    glassEffect: GlassEffect | null;
    /** Tomorrow's rain hits hard enough to plip off the card's top edge. */
    splashing: boolean;
    animate: boolean;
}

interface Generated {
    outfits: OutfitResult[];
    swapped: Map<number, OutfitResult>;
    removed: Map<number, Set<string>>;
    /** Set when there is nothing of theirs to dress them from. */
    generic: GenericOutfit | null;
}

const NOTHING: Generated = { outfits: [], swapped: new Map(), removed: new Map(), generic: null };

function TomorrowOutfit({
    kit, day, settings, cardStyle, onLightSky, glassEffect, splashing, animate,
}: Props) {
    const perf = usePerfFlags();
    const reduceMotion = useReduceMotion();
    const nav = useAppNavigation();
    const closet = kit.closet;
    const articles = closet?.articles;
    const { worn, profile, noCloset, coords } = kit;

    // Null until a chip is tapped: the engine then sees exactly the settings
    // the widget's pick was made with.
    const [picked, setPicked] = useState<OutfitOccasion | null>(null);
    const effective = useMemo(
        () => (picked ? { ...settings, occasion: picked } : settings),
        [settings, picked],
    );
    const weather = useMemo(() => synthesizeDayWeather(day), [day]);

    const [gen, setGen] = useState<Generated>(NOTHING);
    useEffect(() => {
        const topK = Math.max(3, Math.min(5, (effective.clothingStyles?.length ?? 0) + 1));
        const task = runAfterInteractions(() => {
            let outfits: OutfitResult[] = [];
            let needsGeneric = noCloset;
            if (articles) {
                const { results, status } = generateOutfits(articles, weather, effective, worn, topK, profile);
                outfits = results.filter((r) => r.slots.length > 0);
                // Judged on tomorrow's weather: a closet can dress today and not this.
                needsGeneric = status === 'empty_closet' || status === 'insufficient';
            }
            const generic = needsGeneric ? genericForTomorrow(day, effective, coords) : null;
            setGen({ ...NOTHING, outfits, generic });
        });
        return () => task.cancel();
    }, [articles, noCloset, coords, day, weather, effective, worn, profile]);

    // Still working it out, or nothing to say: the forecast stands alone.
    const { generic } = gen;
    if (!generic && (!closet || gen.outfits.length === 0)) return null;

    const rain = glassEffect?.kind === 'rain' ? glassEffect : null;
    const onTheGlass = glassEffect?.kind === 'rain' ? null : glassEffect;

    // The plips sit outside the card, which clips, as they do on today's.
    return (
        <View>
            <GlassCard
                style={cardStyle}
                disableGlass={!perf.outfitCardGlass}
                glassTint={onLightSky ? LIGHT_SKY_CARD_TINT : undefined}
            >
                <WeatherGlassOverlay effect={rain} animate={animate} />
                <ThemeOverride
                    colors={onLightSky ? LIGHT_SKY_CARD_TEXT : undefined}
                    innerGlassTint={onLightSky ? LIGHT_SKY_INNER_TINT : undefined}
                >
                    {generic || !closet ? (
                        generic && (
                            <GenericSuggestion
                                outfit={generic}
                                title="Here's what to wear tomorrow"
                                ctaLabel={noCloset ? 'Set up your closet' : 'Add clothes'}
                                onCta={() => nav.push('/(tabs)/closet')}
                            />
                        )
                    ) : (
                        <Options
                            closetName={closet.name}
                            articles={closet.articles}
                            gen={gen}
                            setGen={setGen}
                            day={day}
                            weather={weather}
                            settings={effective}
                            occasion={picked ?? settings.occasion ?? 'everyday'}
                            onOccasion={setPicked}
                            worn={worn}
                            profile={profile}
                        />
                    )}
                </ThemeOverride>
                <WeatherGlassOverlay effect={onTheGlass} animate={animate} />
            </GlassCard>
            {rain && splashing && (
                <RainEdgeSplash density={rain.density} animate={animate && !reduceMotion} style={st.splash} />
            )}
        </View>
    );
}

// Over the card's top edge, inside its side margins.
const st = StyleSheet.create({
    splash: { top: -SPLASH_RISE, left: spacing.md, right: spacing.md },
});

interface OptionsProps {
    closetName: string;
    articles: ClothingArticle[];
    gen: Generated;
    setGen: React.Dispatch<React.SetStateAction<Generated>>;
    day: DailyForecast;
    weather: ReturnType<typeof synthesizeDayWeather>;
    settings: Settings;
    occasion: OutfitOccasion;
    onOccasion: (o: OutfitOccasion) => void;
    worn: TomorrowKit['worn'];
    profile: TomorrowKit['profile'];
}

/** The card's contents, apart so they read the card's own theme colors. */
function Options({
    closetName, articles, gen, setGen, day, weather, settings, occasion, onOccasion, worn, profile,
}: OptionsProps) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const nav = useAppNavigation();
    const { width: windowWidth } = useWindowDimensions();

    const [activeIdx, setActiveIdx] = useState(0);
    const [showBreakdown, setShowBreakdown] = useState(false);
    const [pagerWidth, setPagerWidth] = useState(0);
    const cardWidth = pagerWidth || windowWidth - spacing.md * 4.1;
    const pagerRef = useRef<ScrollViewRef>(null);
    const [swapTarget, setSwapTarget] = useState<{
        outfitIdx: number;
        article: ClothingArticle;
        roleLabel: string;
        score: number;
        options: SwapOption[];
    } | null>(null);

    // A new set of options starts from the first one.
    useEffect(() => {
        setActiveIdx(0);
        setShowBreakdown(false);
        setSwapTarget(null);
        pagerRef.current?.scrollTo({ x: 0, animated: false });
    }, [gen.outfits]);

    const shown = gen.outfits.map((o, i) => gen.swapped.get(i) ?? o);
    const idx = Math.min(activeIdx, shown.length - 1);
    const active = shown[idx];
    const piecesOf = (i: number): OutfitSlot[] =>
        shown[i].slots.filter((s) => !gen.removed.get(i)?.has(s.article._id));
    const changed = gen.swapped.has(idx) || (gen.removed.get(idx)?.size ?? 0) > 0;
    const why = whyThisOutfit(active.scoreBreakdown);
    const notes = tomorrowNotes(active.notes, day);

    const removePiece = (i: number, id: string) =>
        setGen((g) => {
            const removed = new Map(g.removed);
            removed.set(i, new Set(removed.get(i)).add(id));
            return { ...g, removed };
        });

    const reset = () =>
        setGen((g) => {
            const swapped = new Map(g.swapped);
            const removed = new Map(g.removed);
            swapped.delete(idx);
            removed.delete(idx);
            return { ...g, swapped, removed };
        });

    const openSwap = (i: number, slot: OutfitSlot) => {
        const options = swapAlternatives(
            piecesOf(i), slot.article._id, articles, weather, settings, worn, profile, [], 3,
        );
        hapticImpact();
        setSwapTarget({
            outfitIdx: i,
            article: slot.article,
            roleLabel: slot.role === 'accessory' ? articleZoneLabel(slot.article) : ROLE_LABELS[slot.role],
            score: options[0] ? options[0].outfit.score - options[0].delta : shown[i].score,
            options,
        });
    };

    const pickSwap = (option: SwapOption) => {
        if (!swapTarget) return;
        const { outfitIdx } = swapTarget;
        setGen((g) => ({ ...g, swapped: new Map(g.swapped).set(outfitIdx, option.outfit) }));
        setSwapTarget(null);
        hapticSuccess();
    };

    return (
        <View style={styles.panelContent}>
            <View style={styles.header}>
                <PreferredBadge name={closetName} onPress={() => nav.push('/(tabs)/closet')} />
                <ScoreBadge
                    score={active.score}
                    isPersonalized={personalizedScoreLevel(profile.totalOutfits) === 'active'}
                />
            </View>

            <OccasionChips active={occasion} onChange={onOccasion} />

            <View style={styles.headlineGroup}>
                <Text style={styles.headline}>{forTomorrow(active.headline)}</Text>
                {why && <Text style={styles.whyText}>{forTomorrow(why)}</Text>}
            </View>

            <ScrollView
                ref={pagerRef}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                decelerationRate='fast'
                onLayout={(e) => {
                    const w = e.nativeEvent.layout.width;
                    if (w > 0 && w !== pagerWidth) setPagerWidth(w);
                }}
                onMomentumScrollEnd={(e) => {
                    const page = Math.round(e.nativeEvent.contentOffset.x / cardWidth);
                    if (page !== activeIdx) {
                        setActiveIdx(page);
                        setShowBreakdown(false);
                    }
                }}
            >
                {shown.map((outfit, i) => (
                    <View key={i} style={[styles.pagerCard, { width: cardWidth }]}>
                        {/* Only the cards around the current one mount their tiles. */}
                        {Math.abs(i - idx) <= 1 && (
                            <>
                                <GlassGroup spacing={12} style={styles.pagerCardArticles}>
                                    {piecesOf(i).map((slot) => (
                                        <ArticleThumb
                                            key={slot.article._id}
                                            article={slot.article}
                                            role={slot.role}
                                            onSwap={() => openSwap(i, slot)}
                                            onRemove={
                                                REMOVABLE_ROLES.includes(slot.role)
                                                    ? () => removePiece(i, slot.article._id)
                                                    : undefined
                                            }
                                        />
                                    ))}
                                </GlassGroup>
                                <View style={styles.pagerCardFooter}>
                                    <Text style={styles.pagerSubtitle}>{outfitTabSubtitle(outfit)}</Text>
                                </View>
                            </>
                        )}
                    </View>
                ))}
            </ScrollView>

            <View style={styles.dotsRow}>
                {shown.length > 1 && (
                    <View style={styles.dots}>
                        {shown.map((_, i) => (
                            <Pressable
                                key={i}
                                hitSlop={8}
                                style={[styles.dot, i === idx && styles.dotActive]}
                                onPress={() => {
                                    setActiveIdx(i);
                                    setShowBreakdown(false);
                                    pagerRef.current?.scrollTo({ x: i * cardWidth, animated: true });
                                }}
                                accessibilityRole='button'
                                accessibilityLabel={`Outfit ${i + 1} of ${shown.length} for tomorrow`}
                                accessibilityState={{ selected: i === idx }}
                            />
                        ))}
                    </View>
                )}
                {changed ? (
                    <Pressable
                        onPress={reset}
                        style={styles.resetLink}
                        hitSlop={8}
                        accessibilityRole='button'
                        accessibilityLabel='Reset outfit'
                    >
                        <Text style={styles.resetLinkText}>Reset outfit</Text>
                    </Pressable>
                ) : (
                    <Text style={styles.swapHint}>Hold a piece to swap it</Text>
                )}
            </View>

            <Pressable
                style={styles.breakdownToggle}
                onPress={() => setShowBreakdown((v) => !v)}
                hitSlop={8}
                accessibilityRole='button'
                accessibilityLabel={showBreakdown ? 'Hide breakdown' : 'Score breakdown'}
            >
                <Text style={styles.breakdownToggleText}>
                    {showBreakdown ? 'Hide breakdown' : 'Score breakdown'}
                </Text>
            </Pressable>
            {showBreakdown && (
                <View style={styles.breakdownRow}>
                    {BREAKDOWN_LABELS.map(({ key, label }) => (
                        <View key={key} style={styles.breakdownItem}>
                            <Text style={styles.breakdownLabel}>{label}</Text>
                            <View style={styles.breakdownBarBg}>
                                <View
                                    style={[styles.breakdownBarFill, { width: `${active.scoreBreakdown[key]}%` }]}
                                />
                            </View>
                            <Text style={styles.breakdownValue}>{active.scoreBreakdown[key]}</Text>
                        </View>
                    ))}
                </View>
            )}

            {notes.length > 0 && (
                <View style={styles.notesList}>
                    {notes.map((n, i) => (
                        <Text key={i} style={styles.note}>· {n}</Text>
                    ))}
                </View>
            )}

            <SwapSheet
                current={
                    swapTarget
                        ? { article: swapTarget.article, roleLabel: swapTarget.roleLabel, score: swapTarget.score }
                        : null
                }
                options={swapTarget?.options ?? []}
                onPick={pickSwap}
                onClose={() => setSwapTarget(null)}
                currentLabel='In this outfit'
            />
        </View>
    );
}

export default TomorrowOutfit;
