import { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback, memo } from 'react';
import { useFocusEffect } from 'expo-router';
import {
    AppState,
    ScrollView,
    Image,
    Pressable,
    Linking,
    ActivityIndicator,
    useWindowDimensions,
    Animated as RNAnimated,
    Easing as RNEasing,
} from 'react-native';
import Animated, {
    useSharedValue,
    useAnimatedStyle,
    withTiming,
    interpolate,
    Easing,
} from 'react-native-reanimated';
import { View, Text, GlassCard, GlassGroup, IconButton } from '../primitives';
import { usePerfFlags } from '../../lib/debug/perfFlags';
import { EmptyState } from '../shared';
import OccasionChips from '../OccasionChips';
import { useClosets } from '../../hooks/useClosets';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { useTripMode } from '../../hooks/useTripMode';
import { useMorningBriefScheduler } from '../../hooks/useMorningBriefScheduler';
import { useSameDayNudgeScheduler } from '../../hooks/useSameDayNudgeScheduler';
import { useGapPromptScheduler } from '../../hooks/useGapPromptScheduler';
import { hapticImpact, hapticSuccess } from '../../lib/haptics';
import { useIconOnlyNav } from '../../hooks/useIconOnlyNav';
import { useAppNavigation } from '../../hooks/useAppNavigation';
import { buildWidgetInput, tomorrowDailyFor } from '../../lib/widget/buildInput';
import { updateWidgetSnapshot } from '../../lib/widget/updateWidgetSnapshot';
import { isWidgetBridgeAvailable } from '../../lib/widget/native';
import { buildTomorrowForWidget } from '../../lib/widget/tomorrowOutfit';
import { useEveningWindow } from '../../hooks/useEveningWindow';
import {
    tomorrowISO,
    tomorrowWeatherLine,
    tripForTomorrow,
    weekdayFor,
} from '../../lib/tomorrowOnHome';
import TomorrowCard from './TomorrowCard';
import type { TomorrowKit } from './tomorrowKit';
import { forTomorrow, genericForTomorrow } from '../../lib/scrollIntoTomorrow';
import { readWornToday, saveWornToday } from '../../lib/widget/wornToday';
import { useActiveLocation } from '../../context/ActiveLocationContext';
import { CURRENT_LOCATION_ID } from '../../lib/savedLocations';
import TripModeCard from '../TripMode/TripModeCard';
import ShareToInstagramSheet from '../ShareCard/ShareToInstagramSheet';
import TodayOutfitShareCard from '../ShareCard/TodayOutfitShareCard';
import { lookFor } from '../../lib/visualLibrary/looks';
import { outfitShareLink } from '../../lib/share/deepLinks';
import {
    generateOutfits,
    personalizedScoreLevel,
    buildWearContext,
    ENGINE_VERSION,
    OutfitRole,
    OutfitSlot,
    OutfitResult,
    articleZoneLabel,
    swapAlternatives,
    type SwapOption,
} from '../../lib/outfitEngine';
import SwapSheet from './SwapSheet';
import ShareIcon from '../icons/ShareIcon';
import CameraIcon from '../icons/CameraIcon';
import { addHistoryEntry, deleteHistoryEntry, recentlyWornWithAge, loadHistory } from '../../lib/outfitHistory';
import WearPicker from './WearPicker';
import {
    isPickForToday,
    makeOccasionPick,
    readOccasionPick,
    resolveOccasion,
    saveOccasionPick,
    type OccasionPick,
} from '../../lib/occasionToday';
import {
    draftFromSlots,
    emptyDraft,
    entriesToReplace,
    isUnchanged,
    newArticles,
    pickedOutfitResult,
    placeArticle,
    slotsFromDraft,
    type WearDraft,
} from '../../lib/wearPicker';
import { useClosetLimits } from '../../hooks/useClosetLimits';
import { UPGRADE_ROUTE } from '../../config/limits';
import { recordSuccessfulOutfit, maybeRequestReview } from '../../services/reviewManager';
import { derivePreferenceProfile, LEARNING_THRESHOLD } from '../../lib/userPreferences';
import { usePurchases } from '../../context/PurchasesContext';
import { useOneTimeMoment } from '../../hooks/useOneTimeMoment';
import ProMoment from '../ProMoment/ProMoment';
import {
    recordGaps,
    getGapSuggestions,
    GapSuggestion,
    GAP_SEARCH_TERMS,
    type GapType,
} from '../../lib/wardrobeGaps';
import {
    GAP_COPY,
    closetCovers,
    declineGap,
    gapCardBody,
    loadDeclinedGaps,
    loadPendingPrompt,
    loadQuietGaps,
    pickGap,
    snoozeGap,
} from '../../lib/gapPrompt';
import {
    ClothingArticle,
    CurrentWeather,
    DailyForecast,
    Forecast,
    LocationCoords,
    Settings,
    OutfitOccasion,
    OutfitHistoryEntry,
    WearContext,
    WearEngineMeta,
    WearNegative,
} from '../../types';
import { articleDisplayName } from '../../types';
import { tempScaleOf } from '../../lib/units';
import { spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import {
    CSS_COLORS,
    ROLE_LABELS,
    BREAKDOWN_LABELS,
    REMOVABLE_ROLES,
} from './constants';
import {
    outfitTabSubtitle,
    whyThisOutfit,
    weatherAwareAddClothesBody,
    weatherAwareInsufficientBody,
} from './copy';
import { HangerIcon } from '../shared/HangerIcon';
import GarmentSilhouette, { hasSilhouette } from '../GarmentSilhouette';
import GenericSuggestion from './GenericSuggestion';
import {
    buildGenericOutfit,
    type GenericOutfit,
} from '../../lib/archetypes/genericOutfit';
import { LayeringSection } from './LayeringSection';
import { makeStyles } from './OutfitSuggestion.styles';
import type { ScrollViewRef } from '../../types/nativeRefs';
import { runAfterInteractions } from '../../lib/runAfterInteractions';

/** Value equality for generic advice — see the guard in the effect below. */
const sameGenericOutfit = (
    a: GenericOutfit | null,
    b: GenericOutfit | null,
): boolean => {
    if (a === b) return true;
    if (!a || !b) return false;
    return (
        a.band === b.band &&
        a.headline === b.headline &&
        a.recommendation === b.recommendation &&
        a.notes.length === b.notes.length &&
        a.notes.every((n, i) => n === b.notes[i]) &&
        (a.timeline?.length ?? 0) === (b.timeline?.length ?? 0) &&
        (a.timeline ?? []).every(
            (s, i) =>
                s.time === b.timeline?.[i]?.time &&
                s.action === b.timeline?.[i]?.action,
        )
    );
};

// ─── Sub-components ───────────────────────────────────────────────────────────

export const ArticleThumb = ({
    article,
    role,
    onRemove,
    onSwap,
}: {
    article: ClothingArticle;
    role: OutfitRole;
    onRemove?: () => void;
    /** Long-press offers stand-ins for this piece (SwapSheet). */
    onSwap?: () => void;
}) => {
    const { colors, innerGlassTint } = useTheme();
    const perf = usePerfFlags();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    return (
        // Not glass by default — it sits inside the outfit card, which is no
        // longer glass either, so this would blur the animated sky directly.
        // `articleCard` already sets the translucent bg the fallback draws, so
        // it looks the same. See lib/debug/perfFlags.
        <GlassCard
            style={styles.articleCard}
            disableGlass={!perf.outfitInnerGlass}
            // Light skies: darkened with the card around it (see ThemeOverride).
            glassTint={innerGlassTint}
        >
            <Pressable
                style={styles.articleSwapArea}
                onLongPress={onSwap}
                delayLongPress={350}
                disabled={!onSwap}
                accessibilityRole={onSwap ? 'button' : undefined}
                accessibilityLabel={`${role === 'accessory' ? articleZoneLabel(article) : ROLE_LABELS[role]}: ${articleDisplayName(article)}`}
                accessibilityHint={onSwap ? 'Long-press for pieces that could replace it' : undefined}
                accessibilityActions={onSwap ? [{ name: 'longpress', label: 'Swap this piece' }] : undefined}
                onAccessibilityAction={(e) => {
                    if (e.nativeEvent.actionName === 'longpress') onSwap?.();
                }}
            >
            <View style={styles.articleImg}>
                {article.imageUrl ? (
                    <Image
                        source={{ uri: article.imageUrl }}
                        style={styles.articleImgFill}
                        resizeMode='cover'
                    />
                ) : hasSilhouette(article.clothingType) ? (
                    // A hanger reads as a *failed* image load. This garment
                    // simply was never photographed, which is a different (and
                    // fine) thing — so draw the garment.
                    <GarmentSilhouette
                        clothingType={article.clothingType}
                        size={22}
                    />
                ) : (
                    <HangerIcon
                        size={20}
                        color={colors.textMuted}
                    />
                )}
                {article.color && CSS_COLORS[article.color] && (
                    <View
                        style={[
                            styles.colorDot,
                            { backgroundColor: CSS_COLORS[article.color] },
                        ]}
                    />
                )}
            </View>
            <View style={styles.articleLabel}>
                <Text
                    style={styles.roleLabel}
                    numberOfLines={1}
                >
                    {role === 'accessory'
                        ? articleZoneLabel(article)
                        : ROLE_LABELS[role]}
                </Text>
                <Text
                    style={styles.articleName}
                    numberOfLines={1}
                >
                    {articleDisplayName(article)}
                </Text>
                {article.fabricType ? (
                    <Text style={styles.articleMeta}>{article.fabricType}</Text>
                ) : null}
            </View>
            </Pressable>
            {onRemove && (
                <Pressable
                    style={styles.articleRemoveBtn}
                    onPress={onRemove}
                    // 20 pt badge + 12 on each side = Apple's 44 pt minimum.
                    hitSlop={12}
                    accessibilityLabel='Remove from outfit'
                    accessibilityRole='button'
                >
                    <Text style={styles.articleRemoveText}>✕</Text>
                </Pressable>
            )}
        </GlassCard>
    );
};

export const ScoreBadge = ({
    score,
    isPersonalized,
}: {
    score: number;
    isPersonalized?: boolean;
    isLearning?: boolean;
}) => {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const color =
        score >= 80
            ? colors.ratingHigh
            : score >= 60
              ? colors.ratingMid
              : colors.ratingLow;
    const label = isPersonalized ? 'Your Score' : 'Outfit Score';
    return (
        <View style={[styles.scoreBadge, { borderColor: color }]}>
            <Text style={[styles.scoreBadgeText, { color }]}>
                {label}: {score}
                {isPersonalized ? ' ★' : ''}
            </Text>
            {/* {isLearning && !isPersonalized && (
                <Text style={[styles.scoreBadgeText, { color, fontSize: 10, opacity: 0.7 }]}>
                    personalizing…
                </Text>
            )} */}
        </View>
    );
};

// ─── Gap card ────────────────────────────────────────────────────────────────
// Asks before it sells. When the engine says the closet lacks something the
// weather needs, the card first asks whether the person owns it ("Snap it"):
// most do, and Ojo just hasn't seen it. The shopping link appears only after
// "I don't have one". See lib/gapPrompt.ts.

type GapCardState =
    | { kind: 'ask'; type: GapType; forTomorrow: boolean }
    | { kind: 'declined'; type: GapType }
    | { kind: 'shop'; suggestion: GapSuggestion };

const GapCard = ({
    state,
    onSnap,
    onDecline,
    onDismiss,
}: {
    state: GapCardState;
    onSnap: (type: GapType) => void;
    onDecline: (type: GapType) => void;
    onDismiss: () => void;
}) => {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const type = state.kind === 'shop' ? state.suggestion.type : state.type;
    const searchTerm = GAP_SEARCH_TERMS[type] ?? 'clothing';
    const shopLink = (
        <Pressable
            style={styles.gapShopLink}
            onPress={() =>
                Linking.openURL(
                    `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(searchTerm)}`,
                )
            }
            accessibilityRole='link'
            accessibilityLabel={GAP_COPY[type].shop}
        >
            <Text style={styles.gapShopText}>{GAP_COPY[type].shop} →</Text>
        </Pressable>
    );

    return (
        <View style={styles.gapCard}>
            <IconButton
                style={styles.gapDismiss}
                onPress={onDismiss}
                hitSlop={8}
                accessibilityLabel='Dismiss'
                icon={<Text style={styles.gapDismissText}>✕</Text>}
            />
            {state.kind === 'ask' ? (
                <>
                    <Text style={styles.gapEyebrow}>
                        {state.forTomorrow ? 'Missing for tomorrow' : 'Missing from this outfit'}
                    </Text>
                    <Text style={styles.gapTitle}>{GAP_COPY[type].title}</Text>
                    <Text style={styles.gapMessage}>{gapCardBody(type)}</Text>
                    <Pressable
                        style={styles.gapSnap}
                        onPress={() => onSnap(type)}
                        accessibilityRole='button'
                        accessibilityLabel={`Snap ${GAP_COPY[type].snap}`}
                    >
                        <CameraIcon size={16} color={colors.saveBtnText} />
                        <Text style={styles.gapSnapText}>Snap it</Text>
                    </Pressable>
                    <Pressable
                        style={styles.gapNoLink}
                        onPress={() => onDecline(type)}
                        hitSlop={6}
                        accessibilityRole='button'
                        accessibilityLabel="I don't have one"
                    >
                        <Text style={styles.gapNoText}>I don't have one</Text>
                    </Pressable>
                </>
            ) : state.kind === 'declined' ? (
                <>
                    <Text style={styles.gapMessage}>
                        Got it. Ojo won't ask about {GAP_COPY[type].title.toLowerCase()} for a
                        while, and will dress you around it.
                    </Text>
                    {shopLink}
                </>
            ) : (
                <>
                    <Text style={styles.gapMessage}>{state.suggestion.message}</Text>
                    {shopLink}
                </>
            )}
        </View>
    );
};

// ─── Main component ───────────────────────────────────────────────────────────

interface Props {
    weather: CurrentWeather;
    settings: Settings;
    forecasts: Forecast[];
    /** 10-day daily forecast — today's entry feeds the widget's H/L, rain % and sunset. */
    daily?: DailyForecast[];
    /** Active city display name — shown in the widget header. */
    city?: string;
    /** Coordinates behind `daily`. Only used to fetch the wider hourly window the
     *  Morning Outfit Brief needs; the on-screen weather is already resolved. */
    coords?: LocationCoords;
    /** Given where Home scrolls on into tomorrow (single column): what to dress
     *  tomorrow from. The small tomorrow card under today's outfit is then left out. */
    onTomorrowKit?: (kit: TomorrowKit) => void;
}

const OutfitSuggestion = ({ weather, settings, forecasts, daily, city, coords, onTomorrowKit }: Props) => {
    const { colors } = useTheme();
    const perf = usePerfFlags();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { closets, loading, error: closetsError, preferred, setPreferred, refresh } =
        useClosets();
    const reduceMotion = useReduceMotion();

    // Re-fetch closets each time this screen gains focus so outfit suggestions
    // stay current after the user adds clothes or sets a preferred closet in
    // the Closet tab without needing to fully restart the app.
    useFocusEffect(
        useCallback(() => {
            refresh();
        }, [refresh]),
    );
    const [settingPref, setSettingPref] = useState(false);
    const [activeIdx, setActiveIdx] = useState(0);
    const [showBreakdown, setShowBreakdown] = useState(false);
    const [wornLogged, setWornLogged] = useState(false);
    // Whether the confirmation panel's content has ever been needed. It stays
    // false until the first "Wore this today", then stays true forever after
    // (toggling wornLogged off via undo keeps the panel mounted rather than
    // tearing it down). This defers mounting the confirm panel's ArticleThumb
    // GlassCards until they're actually about to be shown — mounting them from
    // first render, while the panel sits at opacity 0 (the pre-log default),
    // is the same bug as the mini pill: iOS never properly initialises a
    // GlassView's blur if it's created while invisible and left there, so the
    // thumbnails stayed unrendered until something forced a relayout (leaving
    // and returning the tab). useLayoutEffect (not useEffect) so this flips
    // before paint — no frame where the panel is visible but empty.
    const [confirmEverNeeded, setConfirmEverNeeded] = useState(false);
    useLayoutEffect(() => {
        if (wornLogged) setConfirmEverNeeded(true);
    }, [wornLogged]);
    const [showShareSheet, setShowShareSheet] = useState(false);
    // The outfit captured by the "Logged for today" confirmation — either the
    // active generated outfit or the Trip Mode outfit, so the confirmation card
    // always shows whatever the user actually logged.
    const [loggedOutfit, setLoggedOutfit] = useState<{
        slots: OutfitSlot[];
        score: number;
        // Full source outfit (headline/layering/accessoryAlerts) so the home-screen
        // widget can show the worn outfit's description + cues, not just its items.
        result: OutfitResult | null;
    } | null>(null);
    const [worn, setWorn] = useState<Map<string, number>>(new Map());
    // Flip once each async load below actually resolves — lets the generation
    // effect wait on real completion instead of guessing a delay (see the
    // loading effect and the generation effect further down).
    const [wornReady, setWornReady] = useState(false);
    const [historyReady, setHistoryReady] = useState(false);
    const [removedByOutfit, setRemovedByOutfit] = useState<
        Map<number, Set<string>>
    >(new Map());
    // Swaps the user made, per outfit card: the re-scored outfit that replaces
    // the generated one, and each version they swapped away from (ranker
    // training negatives, logged with what they wear).
    const [swaps, setSwaps] = useState<
        Map<number, { outfit: OutfitResult; rejected: WearNegative[] }>
    >(new Map());
    // The piece being swapped, with its stand-ins; null when the sheet is closed.
    const [swapTarget, setSwapTarget] = useState<{
        outfitIdx: number;
        article: ClothingArticle;
        roleLabel: string;
        score: number;
        slots: OutfitSlot[];
        options: SwapOption[];
    } | null>(null);
    const [occasionOverride, setOccasionOverride] = useState<OutfitOccasion>(
        settings.occasion ?? 'everyday',
    );
    // The chip picked today (lib/occasionToday), and the Preferences default
    // it was picked over, so a new default can replace it.
    const occasionPickRef = useRef<OccasionPick | null>(null);
    const defaultOccasionRef = useRef<OutfitOccasion | undefined>(undefined);
    const settingsOccasionRef = useRef(settings.occasion);
    settingsOccasionRef.current = settings.occasion;
    const [gapCard, setGapCard] = useState<GapCardState | null>(null);
    const [gapDismissed, setGapDismissed] = useState(false);
    // Bumped when the person answers the card, so the effect below re-reads
    // what's been declined or snoozed.
    const [gapAnswered, setGapAnswered] = useState(0);
    // Outfit history drives the preference profile (the ranker's personalization
    // signal). The profile is derived from it + closets, never stored separately.
    const [history, setHistory] = useState<OutfitHistoryEntry[]>([]);
    const profile = useMemo(
        () => derivePreferenceProfile(closets, history),
        [closets, history],
    );
    const nav = useAppNavigation();
    // Regular iPhone: the Closet CTAs show the hanger, not text (useIconOnlyNav).
    const iconOnlyNav = useIconOnlyNav();

    // The day the ranker starts learning (10 logged outfits), shown once, under
    // "Logged for today" where the count is already on screen. Free accounts
    // only, and only once the entitlement is known, so a subscriber never sees
    // a pitch for what they already have.
    const { isPro, isReady, isConfigured } = usePurchases();
    const learningMoment = useOneTimeMoment(
        'ranker_learning',
        wornLogged && isConfigured && isReady && !isPro &&
            profile.totalOutfits >= LEARNING_THRESHOLD,
    );

    // ─── Trip Mode ────────────────────────────────────────────────────────────
    // When the user is in (or scheduled for) a saved trip today, the outfit they
    // planned in TripFit becomes the primary suggestion. It renders as a banner
    // at the top of this component; the normal generated carousel is demoted
    // behind a "See other ideas" toggle so there's a single today's-outfit answer.
    const tripMode = useTripMode();
    const [tripDismissed, setTripDismissed] = useState(false);
    const [showOtherIdeas, setShowOtherIdeas] = useState(false);
    const showTrip = tripMode.active && !!tripMode.trip && !tripDismissed;

    const tripBanner =
        showTrip && tripMode.trip ? (
            <TripModeCard
                trip={tripMode.trip}
                outfit={tripMode.outfit}
                dayIndex={tripMode.dayIndex}
                total={tripMode.total}
                locationConfirmed={tripMode.locationConfirmed}
                source={tripMode.source}
                driftNote={tripMode.driftNote}
                onWoreThis={() => handleWoreTrip()}
                onOpenTrip={() =>
                    nav.push('/(tabs)/tripfit', { planId: tripMode.trip!.id })
                }
                onDismiss={() => setTripDismissed(true)}
            />
        ) : null;

    // ─── Wore-today crossfade (UI-thread only via shared value) ───────────────
    // Opacity-only cross-fade. The container is a plain View whose height
    // follows whichever panel is *active* (in normal flow); the inactive panel
    // is lifted out of flow (absolute) and faded. We no longer interpolate the
    // container's `height` every frame — that animated a layout property on the
    // JS/native layout path (janky), and collapsed the whole section to height
    // 0 until the onLayout measurements landed, which briefly hid the outfit and
    // made its buttons untappable (the "breaking functionality" you saw).
    const confirmProgress = useSharedValue(0); // 0 = carousel, 1 = confirmation

    useEffect(() => {
        confirmProgress.value = withTiming(wornLogged ? 1 : 0, {
            duration: reduceMotion ? 0 : 280,
            easing: Easing.inOut(Easing.ease),
        });
    }, [wornLogged, reduceMotion]);

    const carouselAnimStyle = useAnimatedStyle(() => ({
        opacity: interpolate(confirmProgress.value, [0, 0.45, 1], [1, 0, 0]),
    }));

    const confirmAnimStyle = useAnimatedStyle(() => ({
        opacity: interpolate(confirmProgress.value, [0, 0.55, 1], [0, 0, 1]),
    }));

    // ─── #5: Swipe hint bounce (first render only) ──────────────────────────
    const hintAnim = useRef(new RNAnimated.Value(0)).current;
    const hintFired = useRef(false);

    // ─── Pager ───────────────────────────────────────────────────────────────
    // pagingEnabled snaps by the ScrollView's real frame width, so the card
    // width must match it exactly — otherwise the mismatch leaks a sliver of the
    // next card at the edge. We measure the frame via onLayout and use that;
    // the window-based value is only a first-render fallback before layout.
    const { width: windowWidth } = useWindowDimensions();
    const [pagerWidth, setPagerWidth] = useState(0);
    const cardWidth = pagerWidth || windowWidth - spacing.md * 4.1;
    const pagerRef = useRef<ScrollViewRef>(null);

    useEffect(() => {
        recentlyWornWithAge(7)
            .then(setWorn)
            .catch(() => {})
            .finally(() => setWornReady(true));
        loadHistory()
            .then(setHistory)
            .catch(() => {})
            .finally(() => setHistoryReady(true));
    }, []);

    // New settings regenerate the suggestions, but they don't undo what was
    // already logged: the "Logged for today" panel shows the outfit captured at
    // log time (loggedOutfit), not the regenerated ones. Clearing wornLogged
    // here also deleted today's worn record for the widget.
    useEffect(() => {
        setActiveIdx(0);
        setShowBreakdown(false);
        setRemovedByOutfit(new Map());
        setSwaps(new Map());
        // A new default from Preferences wins over today's chip; any other
        // settings change keeps the chip picked today.
        if (defaultOccasionRef.current !== settings.occasion) {
            if (defaultOccasionRef.current !== undefined) occasionPickRef.current = null;
            defaultOccasionRef.current = settings.occasion;
        }
        setOccasionOverride(resolveOccasion(occasionPickRef.current, settings.occasion));
    }, [settings]);

    // The chip picked today survives relaunches until midnight.
    useEffect(() => {
        let cancelled = false;
        void readOccasionPick().then((pick) => {
            if (cancelled || !pick) return;
            occasionPickRef.current = pick;
            setOccasionOverride(resolveOccasion(pick, settingsOccasionRef.current));
        });
        return () => {
            cancelled = true;
        };
    }, []);

    // Back in the app after midnight: yesterday's chip no longer counts.
    useEffect(() => {
        const sub = AppState.addEventListener('change', (state) => {
            const pick = occasionPickRef.current;
            if (state !== 'active' || !pick) return;
            if (isPickForToday(pick)) return;
            occasionPickRef.current = null;
            setOccasionOverride(settingsOccasionRef.current ?? 'everyday');
            setActiveIdx(0);
            setShowBreakdown(false);
            setRemovedByOutfit(new Map());
        });
        return () => sub.remove();
    }, []);

    const effectiveSettings = useMemo(
        () => ({ ...settings, occasion: occasionOverride }),
        [settings, occasionOverride],
    );

    const setPreferredCloset = async (id: string) => {
        setSettingPref(true);
        try {
            await setPreferred(id);
        } catch {}
        setSettingPref(false);
    };

    // Outfit generation is the app's heaviest synchronous compute. As a useMemo
    // it ran on the render/interaction thread, so every recompute (weather,
    // closet, preference, or worn-status change — several as data settles on
    // load) froze taps and navigation for its full duration. Instead we compute
    // it in a deferred effect (runAfterInteractions) and keep the result in
    // state, so generation never blocks an in-flight tap/scroll/navigation.
    const [gen, setGen] = useState<{
        outfits: OutfitResult[];
        status: ReturnType<typeof generateOutfits>['status'] | 'no_preferred';
    }>({ outfits: [], status: 'no_preferred' });
    const [generating, setGenerating] = useState(true);

    useEffect(() => {
        if (!preferred) {
            setGen({ outfits: [], status: 'no_preferred' });
            setGenerating(false);
            return;
        }
        // Hold until worn-history and outfit-history have actually finished
        // loading (see the loading effect above) rather than generating
        // immediately with their empty initial values. weather/worn/profile/
        // forecasts each resolve from separate async sources; generating (and
        // displaying) a result before they've all loaded meant the user saw
        // the engine "think out loud" through 2-4 intermediate outfits as each
        // one landed and re-triggered generation. Gating on real completion
        // — instead of guessing a debounce delay — makes this correct
        // regardless of how slow any one of those loads is, and doesn't add
        // artificial latency to later, deliberate changes (e.g. tapping an
        // occasion chip), since both flags are already true by then.
        if (!wornReady || !historyReady) return;
        setGenerating(true);
        // One pick per selected style plus the engine's wild card, and never
        // fewer than the usual three. Capped at 5: each style re-scores every
        // candidate.
        const topK = Math.max(3, Math.min(5, (effectiveSettings.clothingStyles?.length ?? 0) + 1));
        const task = runAfterInteractions(() => {
            const { results, status } = generateOutfits(
                preferred.articles,
                weather,
                effectiveSettings,
                worn,
                topK,
                profile,
                forecasts,
            );
            setGen({ outfits: results, status });
            setGenerating(false);
        });
        return () => task.cancel();
    }, [preferred, weather, effectiveSettings, worn, forecasts, profile, wornReady, historyReady]);

    const outfits = gen.outfits;
    const status = gen.status;

    // A fresh generation replaces every card, so swaps made on the old ones go.
    useEffect(() => {
        setSwaps((prev) => (prev.size === 0 ? prev : new Map()));
    }, [outfits]);

    // The cards as shown: each generated outfit, or the user's swapped version
    // of it. The widget and nudges keep reading `outfits` (the engine's own
    // answer) until something is actually logged as worn.
    const shown = useMemo(
        () => (swaps.size === 0 ? outfits : outfits.map((o, i) => swaps.get(i)?.outfit ?? o)),
        [outfits, swaps],
    );

    // Feeds the in-app review prompt's eligibility count. recordSuccessfulOutfit
    // caps itself at once per calendar day, since this memo above recomputes on
    // every weather/preference/worn-status change, not just once per "real"
    // generation. Never awaited/blocking — must not interrupt the outfit UI.
    useEffect(() => {
        if (status !== 'ok' || outfits.length === 0) return;
        recordSuccessfulOutfit()
            .then(() => maybeRequestReview())
            .catch(() => {});
    }, [status, outfits.length]);

    // ── Generic advice ────────────────────────────────────────────────────────
    // A signed-in user whose closet can't produce an outfit still gets a real,
    // weather-specific answer — built from what a typical wardrobe in their
    // climate holds. It is strictly a fallback: the moment the real closet can
    // dress them, this is never consulted, so an assumed garment can never turn
    // up mixed into suggestions from clothes they own.
    const needsGeneric =
        !loading &&
        (closets.length === 0 || status === 'empty_closet' || status === 'insufficient');

    const [generic, setGeneric] = useState<GenericOutfit | null>(null);
    // Primitives, not the LocationCoords object, so a caller that rebuilds it
    // inline can't re-trigger the work on every render.
    const genericLat = coords?.lat;
    const genericLon = coords?.lon;
    useEffect(() => {
        if (!needsGeneric) {
            // Drop it as soon as it stops being needed, so a closet that just
            // became wearable can't briefly render both answers. Guarded so an
            // already-null value doesn't publish a no-op update.
            setGeneric((prev) => (prev === null ? prev : null));
            return;
        }
        // Same treatment as real generation: off the render path, so an empty
        // closet's advice never blocks a tap or a tab switch.
        const task = runAfterInteractions(() => {
            const next = buildGenericOutfit({
                weather,
                settings: effectiveSettings,
                forecasts,
                coords:
                    typeof genericLat === 'number' && typeof genericLon === 'number'
                        ? { lat: genericLat, lon: genericLon }
                        : null,
            });
            // Keep the previous object when the advice is unchanged. The result
            // is a fresh object every run, so without this a churning dependency
            // would turn one recompute into an unbounded render loop.
            setGeneric((prev) => (sameGenericOutfit(prev, next) ? prev : next));
        });
        return () => task.cancel();
    }, [needsGeneric, weather, effectiveSettings, forecasts, genericLat, genericLon]);

    const safeIdx = Math.min(activeIdx, Math.max(0, outfits.length - 1));
    const activeOutfit: OutfitResult | null = shown[safeIdx] ?? null;

    // Pager cards mount their ArticleThumb subtree lazily: only indices that
    // have actually been viewed. Starts with just the active index — the
    // first paint mounts exactly one card's worth of thumbs. Neighbors are
    // pre-warmed two ways: (1) idle, via runAfterInteractions, once the active
    // card settles — the common case, since idle tasks usually
    // run within tens of ms and land well before any swipe; (2) synchronously
    // on onScrollBeginDrag, as a safety net — without it, a swipe that starts
    // before the idle warm has fired showed a blank neighbor card once the
    // page landed (worse than the alternative). setRenderedIdx no-ops when the
    // neighbor is already warmed, so the safety net costs nothing in the
    // common case where idle warming already ran. Once warmed, an index stays
    // mounted rather than thrashing as the user pages back and forth. Resets
    // whenever a fresh generation replaces `outfits`.
    const [renderedIdx, setRenderedIdx] = useState<Set<number>>(
        () => new Set([safeIdx]),
    );
    useEffect(() => {
        setRenderedIdx(new Set([safeIdx]));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [outfits]);
    const warmNeighbors = useCallback(() => {
        setRenderedIdx((prev) => {
            const next = new Set(prev);
            next.add(safeIdx);
            if (safeIdx > 0) next.add(safeIdx - 1);
            if (safeIdx < outfits.length - 1) next.add(safeIdx + 1);
            return next.size === prev.size ? prev : next;
        });
    }, [safeIdx, outfits.length]);
    useEffect(() => {
        const task = runAfterInteractions(warmNeighbors);
        return () => task.cancel();
    }, [warmNeighbors]);

    // The outfit the user logged as worn today, reshaped for the widget: the
    // actual worn slots (minus any removed items) but carrying the source
    // outfit's headline/layering/accessoryAlerts so the widget can still show
    // its description + cues. Takes precedence in buildWidgetInput.
    const wornOutfitForWidget = useMemo<OutfitResult | null>(() => {
        if (!wornLogged || !loggedOutfit?.result) return null;
        return {
            ...loggedOutfit.result,
            slots: loggedOutfit.slots,
            score: loggedOutfit.score,
        };
    }, [wornLogged, loggedOutfit]);

    // "Wore this" also has to survive the app closing: the background refresh
    // rewrites the widget while Ojo is closed, and would otherwise replace the
    // outfit the user committed to with the top suggestion. Saved for the day
    // on log, dropped on undo, and read back on mount so a relaunch keeps
    // showing it too (lib/widget/wornToday.ts). The same record brings back the
    // "Logged for today" panel when Home is rebuilt, so a logged outfit stays
    // logged for the rest of the day instead of reverting to suggestions.
    const [persistedWorn, setPersistedWorn] = useState<OutfitResult | null>(null);
    useEffect(() => {
        let cancelled = false;
        readWornToday()
            .then((o) => {
                if (cancelled || !o) return;
                setPersistedWorn(o);
                // Only if nothing was logged while the read was in flight.
                setLoggedOutfit((cur) => cur ?? { slots: o.slots, score: o.score, result: o });
                setWornLogged(true);
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, []);
    const prevWornRef = useRef<OutfitResult | null>(null);
    useEffect(() => {
        const prev = prevWornRef.current;
        prevWornRef.current = wornOutfitForWidget;
        if (wornOutfitForWidget) {
            void saveWornToday(wornOutfitForWidget);
            setPersistedWorn(wornOutfitForWidget);
        } else if (prev) {
            void saveWornToday(null);
            setPersistedWorn(null);
        }
    }, [wornOutfitForWidget]);
    const wornForWidget = wornOutfitForWidget ?? persistedWorn;

    // Tomorrow's outfit for the Tomorrow Prep widget's evening flip — generated
    // from tomorrow's daily forecast through the same synthetic-CurrentWeather
    // path TripFit uses for future days (buildTripWeather). Weather-only (null
    // outfit) when generation can't produce a wearable fit, so the widget can
    // still show tomorrow's forecast. Null when tomorrow is outside the daily
    // data (widget then falls back to today).
    //
    // This is a *second* full generateOutfits and it's purely for the widget, so
    // it must never run on the synchronous render path — that doubled the JS-
    // thread cost every time weather/closets settled. Computed after interactions
    // (so it can't stall taps/navigation) and skipped entirely when the native
    // widget bridge isn't present and it isn't evening (nothing consumes it
    // then). From 5 PM Home's own Tomorrow card shows the same pick.
    //
    // Built with the Preferences occasion, not today's chip: a "Date" picked
    // for tonight says nothing about tomorrow.
    const evening = useEveningWindow();
    const [tomorrowForWidget, setTomorrowForWidget] =
        useState<{ day: DailyForecast; outfit: OutfitResult | null } | null>(null);

    useEffect(() => {
        if (!isWidgetBridgeAvailable() && !evening) return;
        const day = tomorrowDailyFor(daily);
        if (!day) { setTomorrowForWidget(null); return; }
        if (!preferred) { setTomorrowForWidget({ day, outfit: null }); return; }
        const task = runAfterInteractions(() => {
            setTomorrowForWidget(
                buildTomorrowForWidget({
                    daily,
                    articles: preferred.articles,
                    settings,
                    worn,
                    profile,
                }),
            );
        });
        return () => task.cancel();
    }, [daily, preferred, settings, worn, profile, evening]);

    // ─── Tomorrow (Home, 5 PM to midnight) ──────────────────────────────────────
    const isMetric = settings.temperatureScale === 'Metric';
    const tomorrowTrip = useMemo(
        () =>
            evening
                ? tripForTomorrow({
                      activeTrip: tripMode.active ? tripMode.trip : null,
                      upcoming: tripMode.upcoming,
                  })
                : null,
        [evening, tripMode.active, tripMode.trip, tripMode.upcoming],
    );
    // Where Home scrolls on into tomorrow, hand it what tomorrow is dressed from.
    // Held back until the closet and history have loaded, so it never shows a
    // pick that changes a moment later.
    useEffect(() => {
        if (!onTomorrowKit || loading || !wornReady || !historyReady) return;
        onTomorrowKit({
            closet: preferred ? { name: preferred.name, articles: preferred.articles } : null,
            noCloset: closets.length === 0 && !closetsError,
            coords:
                typeof genericLat === 'number' && typeof genericLon === 'number'
                    ? { lat: genericLat, lon: genericLon }
                    : null,
            worn,
            profile,
            trip: tomorrowTrip,
        });
    }, [
        onTomorrowKit, loading, wornReady, historyReady, preferred, closets.length, closetsError,
        genericLat, genericLon, worn, profile, tomorrowTrip,
    ]);

    const tomorrowCard = useMemo(() => {
        if (!evening || onTomorrowKit) return null;
        const iso = tomorrowISO();
        const pick = tomorrowForWidget?.day.date === iso ? tomorrowForWidget : null;
        if (!pick && !tomorrowTrip) return null;
        // Nothing to dress them from tomorrow: the generic advice stands in.
        const generic =
            pick && !pick.outfit && (preferred || closets.length === 0)
                ? genericForTomorrow(
                      pick.day,
                      settings,
                      typeof genericLat === 'number' && typeof genericLon === 'number'
                          ? { lat: genericLat, lon: genericLon }
                          : null,
                  )
                : null;
        return (
            <TomorrowCard
                dayName={weekdayFor(iso)}
                weatherLine={pick ? tomorrowWeatherLine(pick.day, isMetric) : ''}
                headline={pick?.outfit?.headline ? forTomorrow(pick.outfit.headline) : generic?.headline}
                advice={generic?.recommendation}
                pieces={pick?.outfit?.slots.map((slot) => slot.article)}
                trip={tomorrowTrip}
                onOpenTrip={
                    tomorrowTrip
                        ? () => nav.push('/(tabs)/tripfit', { planId: tomorrowTrip.plan.id })
                        : undefined
                }
            />
        );
    }, [
        evening, onTomorrowKit, tomorrowForWidget, tomorrowTrip, isMetric, nav,
        preferred, closets.length, settings, genericLat, genericLon,
    ]);

    // ─── Home-screen widget sync ──────────────────────────────────────────────
    // Mirror today's answer — the worn outfit if the user logged one, else the
    // Trip Mode outfit when active, else the top generated outfit — to the iOS
    // widget whenever the resolved state settles.
    // Uses outfits[0] (the primary recommendation), not the swiped card, so the
    // widget stays stable while the user browses. No-ops off-iOS / without the
    // native bridge; thumbnail caching + timeline reload happen natively.
    //
    // Only for the device's own place. Browsing a saved city used to repoint
    // the widget there (Tokyo on the home screen of someone in Brooklyn), and
    // it stayed that way, since the browsed city is restored on relaunch. The
    // one exception is an account with no default city, whose saved cities are
    // the only weather it can show — those keep following the screen.
    const { activeId } = useActiveLocation();
    const widgetFollowsScreen = activeId === CURRENT_LOCATION_ID || !settings.location;
    useEffect(() => {
        if (loading || tripMode.loading) return;
        if (!widgetFollowsScreen) return;
        // Off screen, the background refresh owns the widget (it skips while
        // the app is active, for the same reason). When iOS relaunches Ojo in
        // the background, Home renders from cached weather without reading
        // GPS, and writing that could overwrite the refresh's fresh snapshot.
        if (AppState.currentState === 'background') return;
        void updateWidgetSnapshot(
            buildWidgetInput({
                todayOutfits: outfits,
                wornOutfit: wornForWidget,
                outfitStatus: status,
                closetCount: closets.length,
                weather,
                settings,
                daily,
                city,
                trip: {
                    active: tripMode.active,
                    plan: tripMode.trip,
                    outfit: tripMode.outfit,
                    dayIndex: tripMode.dayIndex,
                    total: tripMode.total,
                    driftNote: tripMode.driftNote,
                    locationConfirmed: tripMode.locationConfirmed,
                },
                upcoming: tripMode.upcoming,
                tomorrow: tomorrowForWidget,
            }),
        );
    }, [
        tomorrowForWidget,
        loading,
        widgetFollowsScreen,
        outfits,
        status,
        closets.length,
        wornForWidget,
        weather,
        settings,
        daily,
        city,
        tripMode.upcoming,
        tripMode.loading,
        tripMode.active,
        tripMode.trip,
        tripMode.outfit,
        tripMode.dayIndex,
        tripMode.total,
        tripMode.driftNote,
        tripMode.locationConfirmed,
    ]);

    // ─── Morning Outfit Brief ─────────────────────────────────────────────────
    // Same settled data as the widget sync above, feeding the rolling window of
    // local morning notifications. Generates its own outfits (one per upcoming
    // day) rather than reusing `tomorrowForWidget`, which is a single day and is
    // gated on the widget bridge being present — the brief has to work on devices
    // that never installed a widget.
    useMorningBriefScheduler({
        daily,
        articles: preferred?.articles ?? [],
        settings: effectiveSettings,
        worn,
        profile,
        city,
        lat: coords?.lat,
        lon: coords?.lon,
        ready: !loading,
    });

    // ─── Same-Day Weather Nudge ─────────────────────────────────────────────────
    // Reuses outfits[0] — already generated above from live weather + real hourly
    // forecasts — rather than regenerating anything, unlike the Brief.
    useSameDayNudgeScheduler({
        outfit: outfits[0] ?? null,
        city,
        ready: !loading,
    });

    // ─── Missing-piece ask ──────────────────────────────────────────────────────
    // Tonight's notification, when tomorrow's outfit has a gap (lib/gapPromptDay).
    useGapPromptScheduler({
        daily,
        articles: preferred?.articles ?? [],
        settings: effectiveSettings,
        worn,
        profile,
        ready: !loading,
    });

    // Which card Home shows: the ask from tonight's notification while it still
    // applies, else the first gap in this outfit, else (only for gaps the person
    // said they don't own) the old shopping suggestion.
    useEffect(() => {
        let stale = false;
        const articles = preferred?.articles ?? [];
        const gaps = activeOutfit?.gaps ?? [];
        (async () => {
            if (gaps.length) await recordGaps(gaps);
            const [quiet, pending, declined] = await Promise.all([
                loadQuietGaps(),
                loadPendingPrompt(),
                loadDeclinedGaps(),
            ]);
            if (stale) return;
            let next: GapCardState | null = null;
            if (pending && !quiet.has(pending.type) && articles.length > 0 && !closetCovers(pending.type, articles)) {
                next = { kind: 'ask', type: pending.type, forTomorrow: true };
            } else {
                const live = pickGap(gaps, quiet);
                if (live) {
                    next = { kind: 'ask', type: live, forTomorrow: false };
                } else {
                    const shop = (await getGapSuggestions()).find((g) => declined.has(g.type));
                    if (stale) return;
                    if (shop) next = { kind: 'shop', suggestion: shop };
                }
            }
            // Keep the "Got it" reply, and its shopping link, on screen after
            // "I don't have one" until the person closes it.
            setGapCard((prev) => (prev?.kind === 'declined' ? prev : next));
        })().catch(() => {});
        return () => {
            stale = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [safeIdx, outfits, preferred, gapAnswered]);

    const handleGapSnap = useCallback(
        (type: GapType) => {
            nav.push('/capture', {
                ...(preferred ? { closetId: preferred._id } : {}),
                from: 'gap',
                hint: `Snap ${GAP_COPY[type].snap}`,
            });
        },
        [nav, preferred],
    );

    const handleGapDecline = useCallback((type: GapType) => {
        setGapCard({ kind: 'declined', type });
        declineGap(type)
            .then(() => setGapAnswered((n) => n + 1))
            .catch(() => {});
    }, []);

    const handleGapDismiss = useCallback(() => {
        if (gapCard?.kind === 'ask') {
            // Snoozed for SNOOZE_DAYS; the effect then moves on to any other gap.
            setGapCard(null);
            snoozeGap(gapCard.type)
                .then(() => setGapAnswered((n) => n + 1))
                .catch(() => {});
            return;
        }
        setGapDismissed(true);
    }, [gapCard]);

    const handleRemoveSlot = (outfitIdx: number, articleId: string) => {
        setRemovedByOutfit((prev) => {
            const next = new Map(prev);
            const existing = new Set(next.get(outfitIdx) ?? []);
            existing.add(articleId);
            next.set(outfitIdx, existing);
            return next;
        });
        setWornLogged(false);
    };

    const removedIds = removedByOutfit.get(safeIdx) ?? new Set<string>();

    const handleSwapPress = (outfitIdx: number, slot: OutfitSlot) => {
        if (!preferred) return;
        const removed = removedByOutfit.get(outfitIdx) ?? new Set<string>();
        const slots = (shown[outfitIdx]?.slots ?? []).filter((s) => !removed.has(s.article._id));
        const options = swapAlternatives(
            slots,
            slot.article._id,
            preferred.articles,
            weather,
            effectiveSettings,
            worn,
            profile,
            forecasts,
            3,
        );
        hapticImpact();
        setSwapTarget({
            outfitIdx,
            article: slot.article,
            roleLabel: slot.role === 'accessory' ? articleZoneLabel(slot.article) : ROLE_LABELS[slot.role],
            // The outfit as it stands, scored the way the options are.
            score: options[0] ? options[0].outfit.score - options[0].delta : shown[outfitIdx]?.score ?? 0,
            slots,
            options,
        });
    };

    const handleSwapPick = (option: SwapOption) => {
        if (!swapTarget) return;
        const { outfitIdx, slots, score } = swapTarget;
        setSwaps((prev) => {
            const next = new Map(prev);
            const rejected = [
                ...(prev.get(outfitIdx)?.rejected ?? []),
                { articleIds: slots.map((s) => s.article._id), score, source: 'swap_rejected' as const },
            ];
            next.set(outfitIdx, { outfit: option.outfit, rejected });
            return next;
        });
        setSwapTarget(null);
        setWornLogged(false);
        hapticSuccess();
    };

    const activeSlots =
        activeOutfit?.slots.filter((s) => !removedIds.has(s.article._id)) ?? [];

    const filteredLayering = activeOutfit?.layering
        ? {
              ...activeOutfit.layering,
              layers: {
                  base: activeOutfit.layering.layers.base,
                  mid: removedIds.has(
                      activeOutfit.layering.layers.mid?.article._id ?? '',
                  )
                      ? null
                      : activeOutfit.layering.layers.mid,
                  outer: removedIds.has(
                      activeOutfit.layering.layers.outer?.article._id ?? '',
                  )
                      ? null
                      : activeOutfit.layering.layers.outer,
              },
          }
        : null;

    // Hide layering section once all removable layers have been stripped
    const showLayering =
        filteredLayering !== null &&
        (filteredLayering.layers.mid !== null ||
            filteredLayering.layers.outer !== null);

    // Shared logger so both the generated outfit and the Trip Mode outfit flow
    // into the same "Logged for today" confirmation.
    const logOutfitAsWorn = async (opts: {
        slots: OutfitSlot[];
        score: number;
        closetId: string;
        closetName: string;
        result: OutfitResult | null;
        context?: WearContext;
        engine?: WearEngineMeta;
        negatives?: WearNegative[];
    }) => {
        const articles = opts.slots.map((s) => s.article);
        if (articles.length === 0) return;
        hapticSuccess();
        // One outfit a day: logging again (from the picker, after "Wore
        // something else?", or after a relaunch) replaces whatever today
        // already has, so Insights, Style DNA and the Recap count the day once.
        const replaceIds = entriesToReplace(history);
        replaceIds.forEach((id) => { deleteHistoryEntry(id).catch(() => {}); });
        const entry = await addHistoryEntry({
            closetId: opts.closetId,
            closetName: opts.closetName,
            articleIds: articles.map((a) => a._id),
            articleSummary: articles
                .map((a) => articleDisplayName(a))
                .join(', '),
            context: opts.context,
            engine: opts.engine,
            negatives: opts.negatives,
        });
        setHistory((prev) => [entry, ...prev.filter((e) => !replaceIds.includes(e.id))]);
        setLoggedOutfit({ slots: opts.slots, score: opts.score, result: opts.result });
        setWornLogged(true);
    };

    const handleWoreThis = () => {
        if (!preferred || !activeOutfit || activeOutfit.status !== 'ok') return;
        // The outfits shown alongside the worn one are ranker training negatives:
        // the user saw them and picked this one instead.
        const negatives: WearNegative[] = shown
            .filter((o, i) => i !== safeIdx && o.status === 'ok' && o.slots.length > 0)
            .slice(0, 5)
            .map((o) => ({
                articleIds: o.slots.map((s) => s.article._id),
                score: o.score,
                source: 'shown_not_worn' as const,
            }));
        // Versions of this outfit the user swapped pieces out of.
        negatives.push(...(swaps.get(safeIdx)?.rejected ?? []).slice(-5));
        logOutfitAsWorn({
            slots: activeSlots,
            score: activeOutfit.score,
            closetId: preferred._id,
            closetName: preferred.name,
            result: activeOutfit,
            context: buildWearContext(weather, effectiveSettings, forecasts),
            engine: {
                score: activeOutfit.score,
                breakdown: activeOutfit.scoreBreakdown,
                rank: safeIdx,
                engineVersion: ENGINE_VERSION,
            },
            negatives: negatives.length > 0 ? negatives : undefined,
        });
    };

    const handleWoreTrip = () => {
        if (!tripMode.outfit || tripMode.outfit.slots.length === 0) return;
        logOutfitAsWorn({
            slots: tripMode.outfit.slots,
            score: tripMode.outfit.score,
            closetId: tripMode.closetId,
            closetName: tripMode.closetName,
            result: tripMode.outfit,
        });
    };

    const handleUndoLog = () => {
        setWornLogged(false);
    };

    // ── "What did you wear?" picker ──────────────────────────────────────────
    // Opened by "Wore something else" under the outfit, the same link under
    // "Logged for today", and the empty-closet card. Ojo's pick (or what was
    // logged) is filled in; pieces can be swapped, cleared or snapped. See
    // lib/wearPicker.ts and WearPicker.tsx.
    const { canAddItem, itemCount, itemLimit } = useClosetLimits();
    const [pickerOpen, setPickerOpen] = useState(false);
    const [pickerDraft, setPickerDraft] = useState<WearDraft>(emptyDraft);
    const [pickerFilled, setPickerFilled] = useState<'ojo' | 'logged' | 'none'>('ojo');
    // Pieces snapped from the picker this session: tagged "New" in it and
    // named under "Logged for today".
    const [snappedIds, setSnappedIds] = useState<ReadonlySet<string>>(new Set());
    // Closet pieces before the camera opened, so the ones it added can be
    // dropped into the picker on the way back.
    const snapBeforeRef = useRef<Set<string> | null>(null);
    const preferredRef = useRef(preferred);
    preferredRef.current = preferred;

    const openPicker = (slots: OutfitSlot[], filledWith: 'ojo' | 'logged' | 'none') => {
        setPickerDraft(draftFromSlots(slots));
        setPickerFilled(filledWith);
        setPickerOpen(true);
    };

    const handlePickerSnap = (hint: string) => {
        if (!preferred) return;
        setPickerOpen(false);
        if (!canAddItem) {
            nav.push(UPGRADE_ROUTE, { from: 'items' });
            return;
        }
        snapBeforeRef.current = new Set(preferred.articles.map((a) => a._id));
        nav.push('/capture', { closetId: preferred._id, from: 'wear', hint });
    };

    // Back from the camera: whatever it added goes where it's worn, and the
    // picker comes back up. addArticle patches the shared closet store before
    // the camera closes, so the new pieces are already here.
    useFocusEffect(
        useCallback(() => {
            const before = snapBeforeRef.current;
            if (!before) return;
            snapBeforeRef.current = null;
            const added = newArticles(before, preferredRef.current?.articles ?? []);
            if (added.length > 0) {
                setPickerDraft((d) => added.reduce(placeArticle, d));
                setSnappedIds((prev) => new Set([...prev, ...added.map((a) => a._id)]));
            }
            setPickerOpen(true);
        }, []),
    );

    const handlePickerUseOjo = () => {
        setPickerOpen(false);
        setWornLogged(false);
    };

    const handlePickerLog = () => {
        if (!preferred) return;
        setPickerOpen(false);
        const pick = activeOutfit && activeOutfit.status === 'ok' ? activeOutfit : null;
        // Ojo's pick, untouched: the same log as "Wore this today", score and all.
        if (pick && isUnchanged(pickerDraft, activeSlots)) {
            handleWoreThis();
            return;
        }
        // Every outfit Ojo showed was passed over, so each still teaches the ranker.
        const negatives: WearNegative[] = shown
            .filter((o) => o.status === 'ok' && o.slots.length > 0)
            .slice(0, 5)
            .map((o) => ({
                articleIds: o.slots.map((s) => s.article._id),
                score: o.score,
                source: 'shown_not_worn' as const,
            }));
        const result = pickedOutfitResult(pickerDraft, pick);
        logOutfitAsWorn({
            slots: slotsFromDraft(pickerDraft),
            score: 0,
            closetId: preferred._id,
            closetName: preferred.name,
            result,
            context: buildWearContext(weather, effectiveSettings, forecasts),
            negatives: negatives.length > 0 ? negatives : undefined,
        });
    };

    // Rendered by both the outfit card and the empty-closet card.
    const wearPicker = preferred ? (
        <WearPicker
            visible={pickerOpen}
            draft={pickerDraft}
            articles={preferred.articles}
            newIds={snappedIds}
            canUseOjo={!!activeOutfit && activeOutfit.status === 'ok'}
            filledWith={pickerFilled}
            capLabel={itemLimit != null ? `${itemCount} of ${itemLimit} free pieces` : null}
            onChange={setPickerDraft}
            onSnap={handlePickerSnap}
            onUseOjo={handlePickerUseOjo}
            onLog={handlePickerLog}
            onClose={() => setPickerOpen(false)}
        />
    ) : null;

    // Scroll the pager programmatically when activeIdx changes via dot taps or resets
    useEffect(() => {
        pagerRef.current?.scrollTo({ x: safeIdx * cardWidth, animated: true });
    }, [safeIdx, cardWidth]);

    // #5 — Fire a subtle swipe-hint bounce once after outfits appear
    useEffect(() => {
        if (!perf.outfitSwipeHint) return;
        if (reduceMotion || hintFired.current || outfits.length <= 1) return;
        hintFired.current = true;
        const timer = setTimeout(() => {
            RNAnimated.sequence([
                RNAnimated.timing(hintAnim, {
                    toValue: 1,
                    duration: 350,
                    easing: RNEasing.out(RNEasing.cubic),
                    useNativeDriver: true,
                }),
                RNAnimated.timing(hintAnim, {
                    toValue: 0,
                    duration: 450,
                    easing: RNEasing.inOut(RNEasing.cubic),
                    useNativeDriver: true,
                }),
            ]).start();
        }, 800);
        return () => clearTimeout(timer);
    }, [outfits.length, reduceMotion, perf.outfitSwipeHint]);

    if (loading) return null;

    // A failed fetch with nothing cached is an error, not an empty wardrobe —
    // the "No closet yet" pitch here would gaslight users who have closets.
    if (closetsError && closets.length === 0)
        return (
            <View style={styles.root}>
                <EmptyState
                    icon={<HangerIcon size={32} />}
                    title="Couldn't load your closet"
                    body={closetsError}
                    action={
                        <Pressable
                            style={styles.ctaBtn}
                            onPress={refresh}
                            accessibilityRole='button'
                            accessibilityLabel='Retry'
                        >
                            <Text style={styles.ctaBtnText}>Retry</Text>
                        </Pressable>
                    }
                />
            </View>
        );

    if (closets.length === 0)
        return (
            <View style={styles.root}>
                {generic ? (
                    <GenericSuggestion
                        outfit={generic}
                        title="Here's what to wear today"
                        ctaLabel='Set up your closet'
                        onCta={() => nav.push('/(tabs)/closet')}
                    />
                ) : (
                    <EmptyState
                        icon={<HangerIcon size={32} />}
                        title='No closet yet'
                        body="Create a closet, photograph your clothes with the camera, and Ojo will suggest the best outfits for today's weather."
                        action={
                            <Pressable
                                style={styles.ctaBtn}
                                onPress={() => nav.push('/(tabs)/closet')}
                                accessibilityRole='button'
                                accessibilityLabel='Set up closet'
                            >
                                {iconOnlyNav ? (
                                    <HangerIcon size={22} color={colors.saveBtnText} decorative />
                                ) : (
                                    <Text style={styles.ctaBtnText}>Set up closet</Text>
                                )}
                            </Pressable>
                        }
                    />
                )}
                {tomorrowCard}
            </View>
        );

    if (!preferred)
        return (
            <View style={styles.root}>
                <Text style={styles.sectionLabel}>Outfit</Text>
                <EmptyState
                    icon={<HangerIcon size={32} />}
                    title='Pick a preferred closet'
                    body='Select a closet to use for daily outfit suggestions.'
                />
                <View style={styles.closetPicker}>
                    {closets.map((c) => (
                        <Pressable
                            key={c._id}
                            style={styles.closetPickBtn}
                            onPress={() => setPreferredCloset(c._id)}
                            disabled={settingPref}
                            accessibilityRole='button'
                            accessibilityLabel={`${c.name}, ${c.articles.length} pieces`}
                        >
                            <HangerIcon
                                size={14}
                                color={colors.textSecondary}
                                decorative
                            />
                            <Text style={styles.closetPickName}>{c.name}</Text>
                            <Text style={styles.closetPickCount}>
                                {c.articles.length}
                            </Text>
                        </Pressable>
                    ))}
                </View>
            </View>
        );

    // First generation hasn't produced results yet — show a spinner rather than
    // a blank/empty state. Regenerations keep the previous outfit on screen
    // (outfits stays non-empty), so this only appears on the very first compute.
    if (generating && outfits.length === 0)
        return (
            <View style={styles.root}>
                <PreferredBadge
                    name={preferred.name}
                    onPress={() => nav.push('/(tabs)/closet')}
                />
                <View style={styles.generatingBox}>
                    <ActivityIndicator color={colors.textMuted} />
                </View>
            </View>
        );

    if (status === 'empty_closet' || status === 'insufficient')
        return (
            <View style={styles.root}>
                <PreferredBadge
                    name={preferred.name}
                    onPress={() => nav.push('/(tabs)/closet')}
                />
                {generic ? (
                    <GenericSuggestion
                        outfit={generic}
                        title="Here's what to wear today"
                        ctaLabel='Add clothes'
                        onCta={() => nav.push('/(tabs)/closet')}
                        secondaryLabel='Snap what you’re wearing'
                        onSecondary={() => openPicker([], 'none')}
                    />
                ) : (
                    <EmptyState
                        icon={<HangerIcon size={32} />}
                        title={
                            status === 'empty_closet'
                                ? 'This closet is empty'
                                : 'Not enough to build an outfit'
                        }
                        body={
                            status === 'empty_closet'
                                ? weatherAwareAddClothesBody(weather)
                                : weatherAwareInsufficientBody(weather)
                        }
                        action={
                            <Pressable
                                style={styles.ctaBtn}
                                onPress={() => nav.push('/(tabs)/closet')}
                                accessibilityRole='button'
                                accessibilityLabel='Add clothes'
                            >
                                {iconOnlyNav ? (
                                    <HangerIcon size={22} color={colors.saveBtnText} decorative />
                                ) : (
                                    <Text style={styles.ctaBtnText}>Add clothes</Text>
                                )}
                            </Pressable>
                        }
                    />
                )}
                {tomorrowCard}
                {wearPicker}
            </View>
        );

    if (!activeOutfit)
        return tripBanner ? (
            <View style={styles.root}>{tripBanner}</View>
        ) : null;

    // ── Personalization level for badge ───────────────────────────────────────
    const scoreLevel = personalizedScoreLevel(profile.totalOutfits);

    // #5 — Swipe hint: translate the pager slightly left, then snap back
    const hintTranslateX = hintAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -28],
    });

    // #10 — Why this outfit explanation
    const whyExplanation = activeOutfit
        ? whyThisOutfit(activeOutfit.scoreBreakdown)
        : null;

    // #4 — Reset outfit undo
    const handleResetOutfit = () => {
        setRemovedByOutfit((prev) => {
            const next = new Map(prev);
            next.delete(safeIdx);
            return next;
        });
        setSwaps((prev) => {
            if (!prev.has(safeIdx)) return prev;
            const next = new Map(prev);
            next.delete(safeIdx);
            return next;
        });
    };

    // Confirmation reflects whatever was logged (generated outfit or trip outfit).
    const confirmSlots = loggedOutfit?.slots ?? activeSlots;
    const confirmScore = loggedOutfit?.score ?? activeOutfit.score;
    const confirmArticles = confirmSlots.map((s) => s.article);
    // Pieces snapped from the picker that are in the logged outfit.
    const snappedLogged = confirmArticles.filter((a) => snappedIds.has(a._id));
    const repeatCount = history.filter((e) =>
        confirmArticles.every((a) => e.articleIds.includes(a._id)),
    ).length;

    // The generated suggestion's interactive content — hidden in Trip Mode until
    // the user opts into "other ideas".
    const showGenerated = !showTrip || showOtherIdeas;

    return (
        <View style={styles.root}>
            {/* ── Header (hidden while the trip outfit is the sole focus) ── */}
            {showGenerated && (
            <View style={styles.header}>
                <PreferredBadge
                    name={preferred.name}
                    onPress={() => nav.push('/(tabs)/closet')}
                />
                {!wornLogged && (
                    <View style={styles.scoreBadgeRow}>
                        <ScoreBadge
                            score={activeOutfit.score}
                            isPersonalized={scoreLevel === 'active'}
                            isLearning={scoreLevel === 'learning'}
                        />
                        <Pressable
                            onPress={() => setShowShareSheet(true)}
                            style={styles.overflowBtn}
                            accessibilityLabel='Share outfit'
                            accessibilityRole='button'
                            hitSlop={8}
                        >
                            <ShareIcon size={15} color={colors.textSecondary} />
                        </Pressable>
                    </View>
                )}
            </View>
            )}

            {/* ── Crossfade container — both panels always mounted. The active
                panel sits in normal flow and sizes the container; the inactive
                one is absolutely positioned so it never affects layout. ── */}
            <View>
                {/* ── Interactive panel: trip banner + generated suggestion ── */}
                {/* The animated style is attached only once a crossfade can
                    actually occur. Binding it from first render makes this
                    entire subtree — pager, cards, thumbnails, layering — a
                    standing animated layer that can't be flattened into its
                    parent, so it gets composited separately on every scrolled
                    frame, for a transition that hasn't happened yet.

                    `confirmEverNeeded` is the same condition already used to
                    gate the confirmation panel's children: false until the
                    first "Wore this today", true forever after. While it's
                    false, `wornLogged` is false too, so the style this replaces
                    resolves to plain opacity 1 — dropping it changes nothing
                    visually. */}
                <Animated.View
                    style={
                        perf.outfitCrossfade || confirmEverNeeded
                            ? [carouselAnimStyle, wornLogged && styles.crossfadeInactive]
                            : undefined
                    }
                    pointerEvents={wornLogged ? 'none' : 'auto'}
                >
                    {/* Trip banner and the generated suggestion are mutually
                        exclusive — opening "other ideas" hides the banner. */}
                    {!showOtherIdeas && tripBanner}

                    {/* Trip active → planned outfit is primary; the generated
                        suggestion is demoted behind this toggle. */}
                    {showTrip && (
                        <Pressable
                            style={styles.breakdownToggle}
                            onPress={() => setShowOtherIdeas((v) => !v)}
                            accessibilityRole='button'
                            accessibilityLabel={showOtherIdeas ? 'Hide other ideas' : 'See other ideas for today'}
                            hitSlop={8}
                        >
                            <Text style={styles.breakdownToggleText}>
                                {showOtherIdeas
                                    ? 'Hide other ideas'
                                    : 'See other ideas for today'}
                            </Text>
                        </Pressable>
                    )}

                    {showGenerated && (
                      <View style={styles.panelContent}>
                    {/* ── Occasion quick-switch ── */}
                    <OccasionChips
                        active={occasionOverride}
                        onChange={(o) => {
                            const pick = makeOccasionPick(o);
                            occasionPickRef.current = pick;
                            void saveOccasionPick(pick);
                            setOccasionOverride(o);
                            setActiveIdx(0);
                            setShowBreakdown(false);
                            setRemovedByOutfit(new Map());
                        }}
                    />

                    {/* #2 — Headline + #10 why-explanation as one title/caption
                        unit; the panel's rhythm applies around the group. */}
                    <View style={styles.headlineGroup}>
                        <Text style={styles.headline}>
                            {activeOutfit.headline}
                        </Text>
                        {whyExplanation && (
                            <Text style={styles.whyText}>{whyExplanation}</Text>
                        )}
                    </View>

                    {/* ── Outfit pager with #5 swipe hint bounce ──
                        With the hint off this deliberately passes no style at
                        all rather than an identity transform: binding an
                        interpolated value here makes the whole pager subtree a
                        permanently attached animated layer, which is the part
                        worth being able to switch off, not just the 800ms of
                        motion. */}
                    <RNAnimated.View
                        style={
                            perf.outfitSwipeHint
                                ? { transform: [{ translateX: hintTranslateX }] }
                                : undefined
                        }
                    >
                        <ScrollView
                            ref={pagerRef}
                            horizontal
                            pagingEnabled
                            showsHorizontalScrollIndicator={false}
                            scrollEventThrottle={16}
                            decelerationRate='fast'
                            onLayout={(e) => {
                                const w = e.nativeEvent.layout.width;
                                if (w > 0 && w !== pagerWidth) setPagerWidth(w);
                            }}
                            onScrollBeginDrag={warmNeighbors}
                            onMomentumScrollEnd={(e) => {
                                const page = Math.round(
                                    e.nativeEvent.contentOffset.x / cardWidth,
                                );
                                if (page !== activeIdx) {
                                    setActiveIdx(page);
                                    setShowBreakdown(false);
                                }
                            }}
                        >
                            {shown.map((outfit, i) => {
                                const cardRemovedIds =
                                    removedByOutfit.get(i) ??
                                    new Set<string>();
                                // Every card keeps its fixed-width slot so the
                                // ScrollView's total content size, paging snap
                                // points, and onMomentumScrollEnd page math all
                                // stay correct — only visited cards (see
                                // renderedIdx above) mount their ArticleThumb
                                // subtree. The active card mounts immediately;
                                // neighbors are pre-warmed idly after settling,
                                // with onScrollBeginDrag as a synchronous
                                // fallback so a swipe that starts before the
                                // idle warm fires never lands on a blank card.
                                const isNearActive = renderedIdx.has(i);
                                return (
                                    <View
                                        key={i}
                                        style={[
                                            styles.pagerCard,
                                            { width: cardWidth },
                                        ]}
                                    >
                                        {isNearActive && (
                                            <>
                                                <GlassGroup
                                                    spacing={12}
                                                    style={styles.pagerCardArticles}
                                                >
                                                    {outfit.slots
                                                        .filter(
                                                            (s) =>
                                                                !cardRemovedIds.has(
                                                                    s.article._id,
                                                                ),
                                                        )
                                                        .map((slot, j) => (
                                                            <ArticleThumb
                                                                key={slot.article._id}
                                                                article={slot.article}
                                                                role={slot.role}
                                                                onSwap={() => handleSwapPress(i, slot)}
                                                                onRemove={
                                                                    REMOVABLE_ROLES.includes(
                                                                        slot.role,
                                                                    )
                                                                        ? () =>
                                                                              handleRemoveSlot(
                                                                                  i,
                                                                                  slot.article._id,
                                                                              )
                                                                        : undefined
                                                                }
                                                            />
                                                        ))}
                                                </GlassGroup>
                                                <View style={styles.pagerCardFooter}>
                                                    <Text style={styles.pagerSubtitle}>
                                                        {outfitTabSubtitle(outfit)}
                                                    </Text>
                                                </View>
                                            </>
                                        )}
                                    </View>
                                );
                            })}
                        </ScrollView>
                    </RNAnimated.View>

                    {/* ── Page dots + reset ── */}
                    <View style={styles.dotsRow}>
                        {outfits.length > 1 && (
                            <View style={styles.dots}>
                                {outfits.map((_, i) => (
                                    <Pressable
                                        key={i}
                                        hitSlop={8}
                                        style={[
                                            styles.dot,
                                            i === safeIdx && styles.dotActive,
                                        ]}
                                        onPress={() => {
                                            setActiveIdx(i);
                                            setShowBreakdown(false);
                                        }}
                                        accessibilityLabel={`Outfit ${i + 1} of ${outfits.length}`}
                                        accessibilityRole='button'
                                        accessibilityState={{ selected: i === safeIdx }}
                                    />
                                ))}
                            </View>
                        )}
                        {/* Discoverability for the long-press: shown until the
                            card has been changed, when Reset takes its place. */}
                        {removedIds.size === 0 && !swaps.has(safeIdx) && (
                            <Text style={styles.swapHint}>Hold a piece to swap it</Text>
                        )}
                        {(removedIds.size > 0 || swaps.has(safeIdx)) && (
                            <Pressable
                                onPress={handleResetOutfit}
                                style={styles.resetLink}
                                hitSlop={8}
                                accessibilityRole='button'
                                accessibilityLabel='Reset outfit'
                            >
                                <Text style={styles.resetLinkText}>
                                    Reset outfit
                                </Text>
                            </Pressable>
                        )}
                    </View>

                    {/* ── Gap card ── */}
                    {gapCard && !gapDismissed && (
                        <GapCard
                            state={gapCard}
                            onSnap={handleGapSnap}
                            onDecline={handleGapDecline}
                            onDismiss={handleGapDismiss}
                        />
                    )}

                    {/* ── Score breakdown ── */}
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
                                    <Text style={styles.breakdownLabel}>
                                        {label}
                                    </Text>
                                    <View style={styles.breakdownBarBg}>
                                        <View
                                            style={[
                                                styles.breakdownBarFill,
                                                {
                                                    width: `${activeOutfit.scoreBreakdown[key]}%` as any,
                                                },
                                            ]}
                                        />
                                    </View>
                                    <Text style={styles.breakdownValue}>
                                        {activeOutfit.scoreBreakdown[key]}
                                    </Text>
                                </View>
                            ))}
                        </View>
                    )}

                    {/* ── Notes ── */}
                    {activeOutfit.notes.length > 0 && (
                        <View style={styles.notesList}>
                            {activeOutfit.notes.map((n, i) => (
                                <Text key={i} style={styles.note}>
                                    · {n}
                                </Text>
                            ))}
                        </View>
                    )}

                    {/* ── Layering recommendation ── */}
                    {showLayering && filteredLayering && (
                        <LayeringSection layering={filteredLayering} />
                    )}

                    {/* ── Wore this today (hero) ── flat solid button. */}
                    <Pressable
                        style={styles.woreThisBtn}
                        onPress={handleWoreThis}
                        accessibilityRole='button'
                        accessibilityLabel='Wore this today'
                    >
                        <Text style={styles.woreThisText}>
                            Wore this today
                        </Text>
                    </Pressable>
                    {/* The way in for pieces Ojo hasn't seen: pick or snap what
                        was actually worn. A camera mark, not a footnote link. */}
                    <Pressable
                        onPress={() => openPicker(activeSlots, 'ojo')}
                        style={({ pressed }) => [styles.woreElseBtn, pressed && { opacity: 0.6 }]}
                        hitSlop={6}
                        accessibilityRole='button'
                        accessibilityLabel='Wore something else'
                        accessibilityHint='Pick or snap the pieces you wore'
                    >
                        <CameraIcon size={16} color={colors.textPrimary} />
                        <Text style={styles.woreElseText}>Wore something else</Text>
                    </Pressable>
                      </View>
                    )}
                </Animated.View>

                {/* ── Confirmation panel ── */}
                <Animated.View
                    style={[confirmAnimStyle, !wornLogged && styles.crossfadeInactive]}
                    pointerEvents={wornLogged ? 'auto' : 'none'}
                >
                    {confirmEverNeeded && (
                        <>
                            <View style={styles.confirmCard}>
                                <Text style={styles.confirmTitle}>
                                    Logged for today
                                </Text>

                                <GlassGroup
                                    spacing={12}
                                    style={styles.pagerCardArticles}
                                >
                                    {confirmSlots.map((slot, j) => (
                                        <ArticleThumb
                                            key={j}
                                            article={slot.article}
                                            role={slot.role}
                                        />
                                    ))}
                                </GlassGroup>

                                <View style={styles.confirmStats}>
                                    <View style={styles.confirmStat}>
                                        <Text style={styles.confirmStatValue}>
                                            {history.length}
                                        </Text>
                                        <Text style={styles.confirmStatLabel}>
                                            outfits logged
                                        </Text>
                                    </View>
                                    {confirmScore > 0 && (
                                        <View style={styles.confirmStat}>
                                            <Text style={styles.confirmStatValue}>
                                                {confirmScore}
                                            </Text>
                                            <Text style={styles.confirmStatLabel}>
                                                outfit score
                                            </Text>
                                        </View>
                                    )}
                                    {repeatCount > 1 && (
                                        <View style={styles.confirmStat}>
                                            <Text style={styles.confirmStatValue}>
                                                {repeatCount}x
                                            </Text>
                                            <Text style={styles.confirmStatLabel}>
                                                worn this combo
                                            </Text>
                                        </View>
                                    )}
                                </View>

                                {snappedLogged.length > 0 && (
                                    <Text style={styles.confirmAdded}>
                                        {snappedLogged.length === 1
                                            ? `${articleDisplayName(snappedLogged[0])} added to your closet`
                                            : `${snappedLogged.length} pieces added to your closet`}
                                    </Text>
                                )}

                                {/* Right after logging is when people want to share
                                    it. The row previews the actual story card (the
                                    same component the share sheet exports, scaled
                                    down) so it's clear what tapping produces.
                                    Shares whatever was logged, a Trip Mode outfit
                                    included (confirmSlots). */}
                                <Pressable
                                    onPress={() => setShowShareSheet(true)}
                                    style={({ pressed }) => [styles.confirmShareRow, pressed && { opacity: 0.7 }]}
                                    accessibilityRole='button'
                                    accessibilityLabel="Share today's fit"
                                    accessibilityHint='Opens a story-sized card of this outfit to share'
                                >
                                    <View style={styles.confirmShareThumb} pointerEvents='none'>
                                        <View style={styles.confirmShareThumbInner}>
                                            <TodayOutfitShareCard
                                                slots={confirmSlots}
                                                score={confirmScore}
                                                isPersonalized={scoreLevel === 'active'}
                                                weather={weather}
                                                tempScale={tempScaleOf(settings)}
                                            />
                                        </View>
                                    </View>
                                    <View style={styles.confirmShareCopy}>
                                        <Text style={styles.confirmShareTitle}>Your fit card is ready</Text>
                                        <Text style={styles.confirmShareSub}>Story-sized, with today's weather</Text>
                                    </View>
                                    <ShareIcon size={18} color={colors.textPrimary} />
                                </Pressable>
                            </View>

                            {learningMoment.visible && (
                                <View style={styles.confirmMoment}>
                                    <ProMoment
                                        title={
                                            profile.totalOutfits === LEARNING_THRESHOLD
                                                ? 'Ojo just started learning your style'
                                                : 'Ojo is learning your style'
                                        }
                                        body={`${profile.totalOutfits} outfits in, your picks lean toward what you actually wear. Style DNA shows what it has noticed.`}
                                        cta='See your Style DNA'
                                        onPress={() => {
                                            learningMoment.dismiss();
                                            nav.push('/account/upgrade', { from: 'learning' });
                                        }}
                                        onDismiss={learningMoment.dismiss}
                                    />
                                </View>
                            )}

                            <Pressable
                                onPress={() => openPicker(confirmSlots, 'logged')}
                                style={({ pressed }) => [styles.woreElseBtn, pressed && { opacity: 0.6 }]}
                                hitSlop={6}
                                accessibilityRole='button'
                                accessibilityLabel='Wore something else?'
                                accessibilityHint='Pick or snap the pieces you wore'
                            >
                                <CameraIcon size={16} color={colors.textPrimary} />
                                <Text style={styles.woreElseText}>Wore something else?</Text>
                            </Pressable>
                        </>
                    )}
                </Animated.View>
            </View>

            {tomorrowCard}

            {wearPicker}

            <SwapSheet
                current={
                    swapTarget
                        ? { article: swapTarget.article, roleLabel: swapTarget.roleLabel, score: swapTarget.score }
                        : null
                }
                options={swapTarget?.options ?? []}
                onPick={handleSwapPick}
                onClose={() => setSwapTarget(null)}
            />

            <ShareToInstagramSheet
                visible={showShareSheet}
                onClose={() => setShowShareSheet(false)}
                renderCard={(cardRef) => (
                    <TodayOutfitShareCard
                        ref={cardRef}
                        slots={confirmSlots}
                        score={confirmScore}
                        isPersonalized={scoreLevel === 'active'}
                        weather={weather}
                        tempScale={tempScaleOf(settings)}
                    />
                )}
                renderSticker={(stickerRef, stickerVariant) => (
                    <TodayOutfitShareCard
                        ref={stickerRef}
                        variant={stickerVariant}
                        slots={confirmSlots}
                        score={confirmScore}
                        isPersonalized={scoreLevel === 'active'}
                        weather={weather}
                        tempScale={tempScaleOf(settings)}
                    />
                )}
                look={lookFor({ condition: weather.WeatherText, isDayTime: weather.IsDayTime, coords })}
                attributionURL={outfitShareLink()}
            />
        </View>
    );
};

export const PreferredBadge = ({
    name,
    onPress,
}: {
    name: string;
    onPress: () => void;
}) => {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    return (
        <Pressable
            style={styles.preferredBadge}
            onPress={onPress}
            accessibilityRole='button'
            accessibilityLabel={`Preferred closet: ${name}`}
        >
            <HangerIcon
                size={11}
                color={colors.textSecondary}
                decorative
            />
            <Text style={styles.preferredBadgeText}>{name}</Text>
        </Pressable>
    );
};

// Memoised for the same reason as its parent — this is the largest subtree on
// the screen, and it was being reconciled on every WeatherHUD state change.
// See the note above WeatherDetails' export.
export default memo(OutfitSuggestion);
