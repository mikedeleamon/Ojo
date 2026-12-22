import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
    ScrollView,
    TextInput,
    ActivityIndicator,
    Pressable,
    StyleSheet,
    Alert,
    Image,
    Animated,
    useWindowDimensions,
    View as RNView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text, GlassCard, GlassGroup } from '../../components/primitives';
import OccasionChips from '../../components/OccasionChips';
import { HangerIcon } from '../../components/shared';
import CameraIcon from '../../components/icons/CameraIcon';
import SuitcaseIcon from '../../components/icons/SuitcaseIcon';
import { PackingCategoryIcon } from '../../components/icons/PackingCategoryIcon';
import { useTheme, ForceDarkPalette } from '../../theme/ThemeContext';
import { useTabBarPadding } from '../../hooks/useTabBarPadding';
import { useSideRail } from '../../hooks/useSideRail';
import { useSideColumnBack } from '../../hooks/useSideColumnBack';
import {
    fonts,
    fontSizes,
    radius,
    spacing,
    darkColors,
} from '../../theme/tokens';
import type { ColorTokens } from '../../theme/tokens';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { usePurchases } from '../../context/PurchasesContext';
import { generateOutfits } from '../../lib/outfitEngine';
import { recordGaps } from '../../lib/wardrobeGaps';
import { gradientFor } from '../../components/WeatherHUD/weatherPalette';
import { humanizeCondition } from '../../lib/weather/humanizeCondition';
import api from '../../api/client';
import { authHeaders } from '../../lib/auth';
import { newPlanId, findTwinPlan } from '../../lib/tripStorage';
import CityAutocomplete from '../../features/settings/components/CityAutocomplete';
import type { CitySuggestion } from '../../lib/citySearch';
import TripCalendar from './TripCalendar';
import type {
    DailyForecast,
    ClothingArticle,
    OutfitOccasion,
    Settings,
    SavedTripFitPlan,
} from '../../types';
import { articleDisplayName } from '../../types';
import {
    PACKING_GROUPS,
    FORECAST_WINDOW_DAYS,
    type DayPlan,
    activeOutfit,
    buildTripWeather,
    fmtDate,
    fmtShortDate,
    categoryKey,
    daysUntil,
    isInForecastWindow,
    isForecastStale,
    tripFitStatus,
    rehydratePlans,
    snapshotFromPlans,
    outfitKey,
    pickTripCandidate,
} from './shared';
import PhraseWeatherIcon from '../../components/WeatherIcons/PhraseWeatherIcon';
import { PlaneIcon, PinIcon, RefreshIcon } from '../../components/icons/GlyphIcons';
import ShareToInstagramSheet from '../../components/ShareCard/ShareToInstagramSheet';
import TripFitShareCard from '../../components/ShareCard/TripFitShareCard';
import { lookFor } from '../../lib/visualLibrary/looks';
import PackingListShareCard from '../../components/ShareCard/PackingListShareCard';
import { tripShareLink } from '../../lib/share/deepLinks';
import type { ScrollViewRef } from '../../types/nativeRefs';
import { useSettings } from '../../hooks/useSettings';
import { formatTempRange, tempScaleOf } from '../../lib/units';
import { useFoldLayout } from '../../context/FoldLayoutContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// ─── Local date helper ──────────────────────────────────────────────────────────
// Build a yyyy-mm-dd string from a Date using LOCAL components, so a calendar
// selection (local midnight) never shifts a day under negative UTC offsets.
const toISODate = (d: Date): string =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate(),
    ).padStart(2, '0')}`;

const fromISODate = (iso: string): Date => new Date(iso + 'T12:00:00');

// ─── ThumbImage ───────────────────────────────────────────────────────────────

const ThumbImage = ({
    article,
    size,
    colors,
}: {
    article: ClothingArticle;
    size: number;
    colors: ColorTokens;
}) => {
    const [err, setErr] = useState(false);
    return (
        <GlassCard
            glassStyle='clear'
            style={{
                width: size,
                height: size,
                borderRadius: radius.sm - 2,
                alignItems: 'center',
                justifyContent: 'center',
            }}
        >
            {article.imageUrl && !err ? (
                <Image
                    source={{ uri: article.imageUrl }}
                    style={{ width: size, height: size }}
                    resizeMode='cover'
                    onError={() => setErr(true)}
                    accessibilityLabel={articleDisplayName(article)}
                />
            ) : (
                <HangerIcon size={size * 0.4} color={colors.textMuted} decorative />
            )}
        </GlassCard>
    );
};

// ─── DayCard ─────────────────────────────────────────────────────────────────

const DayCard = ({
    plan,
    colors,
    cardWidth,
    animValue,
    isReplanning,
    onReplan,
    onShare,
}: {
    plan: DayPlan;
    colors: ColorTokens;
    cardWidth: number;
    animValue: Animated.Value;
    isReplanning: boolean;
    onReplan: () => void;
    onShare: () => void;
}) => {
    const { settings } = useSettings();
    const tempScale = tempScaleOf(settings);
    const outfit = activeOutfit(plan);
    const articles = outfit.slots.map(
        (s: { article: ClothingArticle }) => s.article,
    );
    // Four thumbs across the card's content box: the page slot, less the card's
    // outer gutter (spacing.xs a side), less the GlassCard's own padding
    // (spacing.md a side), less the three gaps between the thumbs. Dropping any
    // of those terms overflows the row and wraps the fourth thumb.
    const thumbSize = Math.floor(
        (cardWidth - spacing.xs * 2 - spacing.md * 2 - spacing.xs * 3) / 4,
    );

    const translateY = animValue.interpolate({
        inputRange: [0, 1],
        outputRange: [20, 0],
    });

    return (
        <Animated.View
            style={{
                transform: [{ translateY }],
                width: cardWidth,
                paddingHorizontal: spacing.xs,
            }}
        >
            <GlassCard style={dayCardSt.card} glassStyle='regular'>
                <RNView style={dayCardSt.dateRow}>
                    <PhraseWeatherIcon
                        phrase={plan.day.dayPhrase}
                        size={16}
                        color={colors.textSecondary}
                        decorative
                    />
                    <Text style={[dayCardSt.dateLabel, { color: colors.textSecondary }]}>
                        {fmtDate(plan.day.date)}
                    </Text>
                </RNView>
                <Text style={[dayCardSt.tempRow, { color: colors.textMuted }]}>
                    {formatTempRange(plan.day.minTempF, plan.day.maxTempF, tempScale)} ·{' '}
                    {humanizeCondition(plan.day.dayPhrase)}
                </Text>

                <RNView style={dayCardSt.thumbGrid}>
                    {articles.slice(0, 4).map((a: ClothingArticle, i: number) => (
                        <ThumbImage
                            key={a._id ?? i}
                            article={a}
                            size={thumbSize}
                            colors={colors}
                        />
                    ))}
                </RNView>

                {outfit.notes.length > 0 && (
                    <Text
                        style={[dayCardSt.note, { color: colors.textMuted }]}
                        numberOfLines={2}
                    >
                        {outfit.notes[0]}
                    </Text>
                )}

                <GlassCard glassStyle='clear' style={dayCardSt.replanBtn}>
                    <Pressable
                        onPress={onReplan}
                        disabled={isReplanning}
                        style={dayCardSt.replanInner}
                        accessibilityRole='button'
                        accessibilityLabel={isReplanning ? 'Replanning this day' : 'Replan this day'}
                        accessibilityState={{ busy: isReplanning }}
                        hitSlop={8}
                    >
                        {isReplanning ? (
                            <ActivityIndicator size='small' color={colors.textPrimary} />
                        ) : (
                            <Text
                                style={[dayCardSt.replanIcon, { color: colors.textSecondary }]}
                            >
                                ↺
                            </Text>
                        )}
                    </Pressable>
                </GlassCard>

                <GlassCard glassStyle='clear' style={dayCardSt.shareBtn}>
                    <Pressable
                        onPress={onShare}
                        style={dayCardSt.replanInner}
                        accessibilityRole='button'
                        accessibilityLabel='Share this day to Instagram'
                        hitSlop={8}
                    >
                        <CameraIcon size={16} color={colors.textSecondary} decorative />
                    </Pressable>
                </GlassCard>
            </GlassCard>
        </Animated.View>
    );
};

const dayCardSt = StyleSheet.create({
    card: { padding: spacing.md, gap: 8, minHeight: 200, borderRadius: radius.lg },
    dateRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    dateLabel: { fontFamily: fonts.bodySemiBold, fontSize: fontSizes.sm },
    tempRow: { fontFamily: fonts.body, fontSize: fontSizes.xs },
    thumbGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
    note: { fontFamily: fonts.body, fontSize: fontSizes.xs, fontStyle: 'italic' },
    replanBtn: {
        position: 'absolute',
        top: spacing.xs,
        right: spacing.xs,
        borderRadius: radius.pill,
        overflow: 'hidden',
    },
    shareBtn: {
        position: 'absolute',
        top: spacing.xs,
        right: spacing.xs + 38,
        borderRadius: radius.pill,
        overflow: 'hidden',
    },
    replanInner: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
    replanIcon: { fontSize: 18, lineHeight: 22 },
});

// ─── SkeletonCard ─────────────────────────────────────────────────────────────

const SkeletonCard = ({ cardWidth }: { cardWidth: number }) => {
    const shimmer = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(shimmer, { toValue: 1, duration: 700, useNativeDriver: true }),
                Animated.timing(shimmer, { toValue: 0, duration: 700, useNativeDriver: true }),
            ]),
        );
        loop.start();
        return () => loop.stop();
    }, [shimmer]);

    const shimmerOpacity = shimmer.interpolate({
        inputRange: [0, 1],
        outputRange: [0.35, 0.85],
    });

    return (
        <RNView style={{ width: cardWidth, paddingHorizontal: spacing.xs }}>
            <GlassCard glassStyle='regular' style={skSt.card}>
                <Animated.View style={{ opacity: shimmerOpacity, gap: 10 }}>
                    <GlassCard glassStyle='clear' style={[skSt.line, { width: '45%' }]} />
                    <GlassCard glassStyle='clear' style={[skSt.line, { width: '70%' }]} />
                    <RNView style={skSt.thumbRow}>
                        {[0, 1, 2, 3].map((i) => (
                            <GlassCard key={i} glassStyle='clear' style={skSt.thumbBox} />
                        ))}
                    </RNView>
                    <GlassCard glassStyle='clear' style={[skSt.line, { width: '85%' }]} />
                </Animated.View>
            </GlassCard>
        </RNView>
    );
};

const skSt = StyleSheet.create({
    card: { padding: spacing.md, gap: 10, minHeight: 200, borderRadius: radius.lg },
    line: { height: 11, borderRadius: 6 },
    thumbRow: { flexDirection: 'row', gap: spacing.xs },
    thumbBox: { width: 52, height: 52, borderRadius: radius.sm - 2 },
});

// ─── HeroBanner ───────────────────────────────────────────────────────────────

// Vibrant weather-gradient banner designed for the dark palette (light text on
// dark glass). Forced dark so it looks the same in light and dark mode, matching
// the trip tiles in TripLibrary.
const HeroBanner = ({
    plans,
    destination,
}: {
    plans: DayPlan[];
    destination: string;
}) => {
    const { settings } = useSettings();
    const allMin = plans.map((p) => p.day.minTempF);
    const allMax = plans.map((p) => p.day.maxTempF);
    const tempRange = formatTempRange(Math.min(...allMin), Math.max(...allMax), tempScaleOf(settings));

    const startStr = fmtShortDate(fromISODate(plans[0].day.date));
    const endStr = fmtShortDate(fromISODate(plans[plans.length - 1].day.date));

    const phraseCounts: Record<string, number> = {};
    for (const p of plans)
        phraseCounts[p.day.dayPhrase] = (phraseCounts[p.day.dayPhrase] ?? 0) + 1;
    const dominantPhrase = Object.entries(phraseCounts).sort(
        (a, b) => b[1] - a[1],
    )[0][0];

    const gradColors = gradientFor(dominantPhrase, true) as string[];

    return (
        <ForceDarkPalette>
            <RNView style={{ borderRadius: radius.lg, overflow: 'hidden' }}>
                <LinearGradient
                    colors={gradColors as [string, string, ...string[]]}
                    style={StyleSheet.absoluteFill}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                />
                <GlassCard glassStyle='regular' style={heroBannerSt.card}>
                    <PhraseWeatherIcon phrase={dominantPhrase} size={36} />
                    <Text style={[heroBannerSt.destination, { color: darkColors.textPrimary }]}>
                        {destination}
                    </Text>
                    <Text style={[heroBannerSt.dateRange, { color: darkColors.textSecondary }]}>
                        {startStr} – {endStr}
                    </Text>
                    <Text style={[heroBannerSt.tempRange, { color: darkColors.textPrimary }]}>
                        {tempRange}
                    </Text>
                </GlassCard>
            </RNView>
        </ForceDarkPalette>
    );
};

const heroBannerSt = StyleSheet.create({
    card: { padding: spacing.md, gap: 4 },
    emoji: { fontSize: 36, lineHeight: 42 },
    destination: { fontFamily: fonts.display, fontSize: fontSizes.xxl, marginTop: 2 },
    dateRange: { fontFamily: fonts.body, fontSize: fontSizes.sm },
    tempRange: { fontFamily: fonts.bodySemiBold, fontSize: fontSizes.md },
});

// ─── PackingRow ───────────────────────────────────────────────────────────────

const PackingRow = ({
    article,
    colors,
    isChecked,
    onToggle,
}: {
    article: ClothingArticle;
    colors: ColorTokens;
    isChecked: boolean;
    onToggle: () => void;
}) => (
    <Pressable
        onPress={onToggle}
        style={[packSt.row, { borderBottomColor: colors.glassBorder }]}
        accessibilityRole='checkbox'
        accessibilityState={{ checked: isChecked }}
    >
        <GlassCard
            glassStyle='clear'
            style={[
                packSt.checkCircle,
                { borderColor: isChecked ? colors.saveBtnBg : colors.glassBorder },
            ]}
        >
            {isChecked && (
                <Text style={[packSt.checkMark, { color: colors.saveBtnBg }]}>✓</Text>
            )}
        </GlassCard>
        <RNView style={{ flex: 1, gap: 2 }}>
            <Text
                style={[
                    packSt.name,
                    { color: isChecked ? colors.textMuted : colors.textPrimary },
                    isChecked && packSt.checkedName,
                ]}
            >
                {articleDisplayName(article)}
            </Text>
            <Text style={[packSt.meta, { color: colors.textMuted }]}>
                {[article.clothingType, article.color].filter(Boolean).join(' · ')}
            </Text>
        </RNView>
    </Pressable>
);

const packSt = StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
        borderBottomWidth: StyleSheet.hairlineWidth,
        gap: spacing.sm,
    },
    checkCircle: {
        width: 24,
        height: 24,
        borderRadius: 12,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    checkMark: { fontSize: 13, fontFamily: fonts.bodySemiBold, lineHeight: 16 },
    name: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.sm },
    checkedName: { textDecorationLine: 'line-through' },
    meta: { fontFamily: fonts.body, fontSize: fontSizes.xs },
});

// ─── GroupedPackingList ───────────────────────────────────────────────────────

const GroupedPackingList = ({
    packingList,
    checkedIds,
    onToggle,
    colors,
}: {
    packingList: ClothingArticle[];
    checkedIds: Set<string>;
    onToggle: (id: string) => void;
    colors: ColorTokens;
}) => {
    const unpacked = packingList.filter((a) => !checkedIds.has(a._id));
    const packed = packingList.filter((a) => checkedIds.has(a._id));

    const unpGrouped: Record<string, ClothingArticle[]> = {};
    for (const a of unpacked) {
        const k = categoryKey(a);
        (unpGrouped[k] ??= []).push(a);
    }

    return (
        <RNView>
            {PACKING_GROUPS.map(({ key, label }) => {
                const items = unpGrouped[key];
                if (!items?.length) return null;
                return (
                    <RNView key={key}>
                        <RNView style={groupSt.sectionHeaderRow}>
                            <PackingCategoryIcon
                                category={key}
                                size={12}
                                color={colors.textMuted}
                            />
                            <Text style={[groupSt.sectionHeader, { color: colors.textMuted }]}>
                                {label}
                            </Text>
                        </RNView>
                        {items.map((a) => (
                            <PackingRow
                                key={a._id}
                                article={a}
                                colors={colors}
                                isChecked={false}
                                onToggle={() => onToggle(a._id)}
                            />
                        ))}
                    </RNView>
                );
            })}

            {packed.length > 0 && (
                <RNView>
                    <Text
                        style={[
                            groupSt.sectionHeader,
                            { color: colors.textMuted, marginTop: spacing.sm },
                        ]}
                    >
                        ✓ Packed
                    </Text>
                    {packed.map((a) => (
                        <PackingRow
                            key={a._id}
                            article={a}
                            colors={colors}
                            isChecked
                            onToggle={() => onToggle(a._id)}
                        />
                    ))}
                </RNView>
            )}
        </RNView>
    );
};

const groupSt = StyleSheet.create({
    sectionHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 8,
    },
    sectionHeader: {
        fontFamily: fonts.bodySemiBold,
        fontSize: fontSizes.xs,
        textTransform: 'uppercase',
        letterSpacing: 0.8,
    },
});


// ─── Props ──────────────────────────────────────────────────────────────────────

export interface PlannerPrefill {
    destination?: string;
    startDate?: Date | null;
    endDate?: Date | null;
    occasion?: OutfitOccasion;
    sourceAirlineTripId?: string;
}

// Free tier: one saved trip. Saving a second requires Ojo Pro. Only gates
// *new* saves (onSave / onSaveForLater below) — updates to an already-saved
// trip (replan, forecast refresh, packing checkmarks) go through `persist`
// directly and are never blocked by this.
const FREE_TRIP_LIMIT = 1;

interface TripPlannerProps {
    articles: ClothingArticle[];
    closetId: string;
    settings: Settings;
    existingPlan?: SavedTripFitPlan;
    prefill?: PlannerPrefill;
    /**
     * Every already-saved trip. The free-tier cap needs the records, not just a
     * count: saving a trip the user already has adopts that record rather than
     * adding one (see upsertPlan's dedupe), so it must not be charged a slot.
     */
    savedPlans: SavedTripFitPlan[];
    onBack: () => void;
    onPersist: (plan: SavedTripFitPlan) => Promise<SavedTripFitPlan>;
    onDeleted: (id: string) => void;
    /**
     * False when the trip is only previewed (the two-pane detail pane showing
     * the next trip unasked): a pending trip then waits for a tap before it
     * spends a forecast fetch and a save. Defaults to true.
     */
    autoGenerate?: boolean;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function TripPlanner({
    articles,
    closetId,
    settings,
    existingPlan,
    prefill,
    savedPlans,
    onBack,
    onPersist,
    onDeleted,
    autoGenerate = true,
}: TripPlannerProps) {
    const { colors } = useTheme();
    const reduceMotion = useReduceMotion();
    const { width: windowWidth } = useWindowDimensions();
    const fold = useFoldLayout();
    const { right: rightInset } = useSafeAreaInsets();
    const besideLibrary = fold.mode === 'two-pane' && fold.axis === 'row';
    // In two panes the planner only gets the right-hand pane.
    const contentWidth = besideLibrary && fold.panes
        ? fold.panes.secondary.width - rightInset
        : windowWidth - rightInset;
    const router = useRouter();
    const { isPro, isReady, isConfigured } = usePurchases();

    // One card per page: a card must be exactly as wide as the pager's frame, or
    // snapToInterval lands each card off-centre and leaks a clipped sliver of the
    // next one at the edge. The frame is the screen minus st.scroll's horizontal
    // padding (spacing.md a side); we measure it via onLayout and only fall back
    // to that derivation before the first layout lands.
    const [pagerWidth, setPagerWidth] = useState(0);
    const cardWidth = pagerWidth || contentWidth - spacing.md * 2;

    // ── Form state ──
    const [destination, setDestination] = useState(
        existingPlan?.destination ?? prefill?.destination ?? '',
    );
    const [tripName, setTripName] = useState(existingPlan?.name ?? '');
    const [tripStart, setTripStart] = useState<Date | null>(
        existingPlan ? fromISODate(existingPlan.startDate) : prefill?.startDate ?? null,
    );
    const [tripEnd, setTripEnd] = useState<Date | null>(
        existingPlan ? fromISODate(existingPlan.endDate) : prefill?.endDate ?? null,
    );
    const [selectedOccasion, setSelectedOccasion] = useState<OutfitOccasion>(
        existingPlan?.occasion ?? prefill?.occasion ?? 'everyday',
    );

    // ── Result / interaction state ──
    const [loading, setLoading] = useState(false);
    const [savingPending, setSavingPending] = useState(false);
    const [plans, setPlans] = useState<DayPlan[]>(
        existingPlan ? rehydratePlans(existingPlan, articles) : [],
    );
    const [error, setError] = useState<string | null>(null);
    const [activeIdx, setActiveIdx] = useState(0);
    const [shareDayIdx, setShareDayIdx] = useState<number | null>(null);
    const [showPackingShare, setShowPackingShare] = useState(false);
    const [checkedIds, setCheckedIds] = useState<Set<string>>(
        new Set(existingPlan?.checkedIds ?? []),
    );
    const [replanningIdx, setReplanningIdx] = useState<number | null>(null);
    const [isSaved, setIsSaved] = useState(!!existingPlan);
    const [refreshAvailable, setRefreshAvailable] = useState(
        existingPlan
            ? tripFitStatus(existingPlan) === 'planned' &&
                  isInForecastWindow(existingPlan.startDate) &&
                  isForecastStale(existingPlan)
            : false,
    );

    // ── Refs (avoid stale closures when persisting after a state update) ──
    const pagerRef = useRef<ScrollViewRef>(null);
    const forecastDaysRef = useRef<DailyForecast[]>([]);
    const animValues = useRef<Animated.Value[]>([]).current;
    const planIdRef = useRef<string>(existingPlan?.id ?? newPlanId());
    const createdAtRef = useRef<string>(existingPlan?.createdAt ?? new Date().toISOString());
    const latRef = useRef<number>(existingPlan?.lat ?? 0);
    const lonRef = useRef<number>(existingPlan?.lon ?? 0);
    const fetchedAtRef = useRef<string | undefined>(existingPlan?.forecastFetchedAt);
    const sourceTripRef = useRef<string | undefined>(
        existingPlan?.sourceAirlineTripId ?? prefill?.sourceAirlineTripId,
    );
    const plansRef = useRef<DayPlan[]>(plans);
    const checkedRef = useRef<Set<string>>(checkedIds);
    useEffect(() => { plansRef.current = plans; }, [plans]);
    useEffect(() => { checkedRef.current = checkedIds; }, [checkedIds]);

    // ── Derived ──
    const { days, startISO } = useMemo(() => {
        if (!tripStart || !tripEnd) return { days: 0, startISO: null as string | null };
        const count =
            Math.round((tripEnd.getTime() - tripStart.getTime()) / 86_400_000) + 1;
        return { days: count, startISO: toISODate(tripStart) };
    }, [tripStart, tripEnd]);

    const beyondWindow = useMemo(
        () => (startISO ? daysUntil(startISO) > FORECAST_WINDOW_DAYS : false),
        [startISO],
    );

    const status = useMemo(() => {
        if (tripEnd && daysUntil(toISODate(tripEnd)) < 0) return 'completed' as const;
        return plans.length ? ('planned' as const) : ('pending' as const);
    }, [tripEnd, plans.length]);

    const packingList: ClothingArticle[] = useMemo(() => {
        const seen = new Set<string>();
        const result: ClothingArticle[] = [];
        for (const plan of plans) {
            const outfit = activeOutfit(plan);
            if (!outfit) continue;
            for (const slot of outfit.slots) {
                if (!seen.has(slot.article._id)) {
                    seen.add(slot.article._id);
                    result.push(slot.article);
                }
            }
        }
        return result;
    }, [plans]);

    // ── Stagger animation ──
    const runStagger = useCallback(
        (count: number) => {
            animValues.splice(0);
            for (let i = 0; i < count; i++) animValues.push(new Animated.Value(0));
            if (reduceMotion) {
                animValues.forEach((v) => v.setValue(1));
            } else {
                Animated.stagger(
                    80,
                    animValues.map((v) =>
                        Animated.timing(v, { toValue: 1, duration: 320, useNativeDriver: true }),
                    ),
                ).start();
            }
        },
        [animValues, reduceMotion],
    );

    // Run the entrance animation once for a rehydrated saved plan.
    useEffect(() => {
        if (existingPlan && plans.length) runStagger(plans.length);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ── Build a SavedTripFitPlan from current state ──
    const buildPlan = useCallback(
        (override?: Partial<SavedTripFitPlan>): SavedTripFitPlan => {
            const snap = override?.days ?? snapshotFromPlans(plansRef.current);
            return {
                id: planIdRef.current,
                name: tripName.trim() || undefined,
                destination: destination.trim(),
                lat: latRef.current,
                lon: lonRef.current,
                startDate: tripStart ? toISODate(tripStart) : existingPlan?.startDate ?? '',
                endDate: tripEnd ? toISODate(tripEnd) : existingPlan?.endDate ?? '',
                occasion: selectedOccasion,
                closetId,
                days: snap,
                checkedIds: override?.checkedIds ?? [...checkedRef.current],
                forecastFetchedAt: snap.length ? fetchedAtRef.current : undefined,
                sourceAirlineTripId: sourceTripRef.current,
                createdAt: createdAtRef.current,
                updatedAt: new Date().toISOString(),
                ...override,
            };
        },
        [tripName, destination, tripStart, tripEnd, selectedOccasion, closetId, existingPlan],
    );

    const persist = useCallback(
        async (override?: Partial<SavedTripFitPlan>) => {
            const plan = buildPlan(override);
            const saved = await onPersist(plan);
            // The store folds a new plan into an existing record for the same
            // trip (see upsertPlan's dedupe), so the id this session minted may
            // not be the one that was written. Adopt the real one — delete and
            // share both read planIdRef, and would otherwise address a record
            // that does not exist.
            planIdRef.current = saved.id;
            setIsSaved(true);
            setRefreshAvailable(false);
        },
        [buildPlan, onPersist],
    );

    // ── Core: fetch forecast + generate day-by-day outfits ──
    const generate = useCallback(async (): Promise<boolean> => {
        if (!destination.trim() || !(latRef.current || lonRef.current)) {
            Alert.alert('Select a destination', 'Choose a city from the suggestions list.');
            return false;
        }
        if (!tripStart || !tripEnd) {
            Alert.alert('Select dates', 'Pick a start and end date on the calendar.');
            return false;
        }

        setLoading(true);
        setError(null);
        setActiveIdx(0);

        try {
            const coords = { lat: latRef.current, lon: lonRef.current };

            const res = await api.get<DailyForecast[]>('/api/weather/daily', {
                params: { lat: coords.lat, lon: coords.lon },
                ...authHeaders(),
            });
            const allDays: DailyForecast[] = res.data ?? [];

            const start = toISODate(tripStart);
            const slicedDays = allDays.filter((d) => d.date >= start).slice(0, days);

            if (!slicedDays.length) {
                throw new Error(
                    'Selected dates are beyond the forecast window. Choose dates within the next 10 days.',
                );
            }

            forecastDaysRef.current = slicedDays;

            const effectiveSettings = { ...settings, occasion: selectedOccasion };
            const usedAcrossTrip = new Set<string>();
            const earlierOutfits = new Set<string>();
            const newPlans: DayPlan[] = slicedDays.map((day) => {
                const weather = buildTripWeather(day);
                const { results } = generateOutfits(
                    articles,
                    weather,
                    effectiveSettings,
                    new Set(usedAcrossTrip),
                    8,
                );
                const pick = pickTripCandidate(results, earlierOutfits);
                const chosen = results[pick];
                if (chosen) {
                    for (const slot of chosen.slots) usedAcrossTrip.add(slot.article._id);
                    earlierOutfits.add(outfitKey(chosen));
                }
                return { day, candidates: results, candidateIdx: pick };
            });

            for (const p of newPlans) {
                const chosen = activeOutfit(p);
                if (chosen?.gaps?.length) recordGaps(chosen.gaps).catch(() => {});
            }

            fetchedAtRef.current = new Date().toISOString();
            setPlans(newPlans);
            plansRef.current = newPlans;
            runStagger(newPlans.length);
            return true;
        } catch (err: any) {
            const msg: string =
                err?.response?.data?.error ?? err?.message ?? 'Could not plan trip.';
            setError(msg);
            return false;
        } finally {
            setLoading(false);
        }
    }, [destination, tripStart, tripEnd, days, articles, settings, selectedOccasion, runStagger]);

    // Auto-generate when opening a pending trip that has entered the forecast window.
    useEffect(() => {
        if (
            autoGenerate &&
            existingPlan &&
            tripFitStatus(existingPlan) === 'pending' &&
            isInForecastWindow(existingPlan.startDate)
        ) {
            (async () => {
                const ok = await generate();
                if (ok) await persist();
            })();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    /**
     * True when the free-tier cap should send the user to the paywall instead
     * of planning or saving — and it has pushed that route already.
     *
     * Checked at *plan* time as well as at save time. Generating a full trip's
     * outfits and only then refusing to keep them is the worst version of this:
     * the user waits through a forecast fetch and a per-day generation pass,
     * sees the thing they wanted, and is told no. Asking up front costs them a
     * tap. The save-side checks stay as a backstop — the plan-time count can be
     * stale if another device saved a trip since this screen loaded.
     *
     * Four things have to be true before a trip costs a slot:
     *
     *  - There is something to buy. With no RevenueCat key configured the
     *    paywall has no products, and capping would strand the user in front of
     *    a screen that cannot sell them anything (the rule useClosetLimits
     *    applies to the closet caps).
     *  - The entitlement is actually known. `isPro` is false for the whole
     *    window between launch and RevenueCat resolving CustomerInfo, so
     *    gating on it alone bounces a paying subscriber to the paywall on a
     *    cold start. Unresolved fails open: the window is short, and wrongly
     *    letting a free user through is far cheaper than wrongly blocking
     *    someone who paid.
     *  - This planner isn't already editing a saved plan. Those go back to
     *    their own record by id, whatever the user has since retyped.
     *  - The trip isn't one the user already has saved. `upsertPlan` adopts
     *    the existing record for the same city and dates rather than adding a
     *    second one, so re-planning a saved trip creates nothing to charge for.
     */
    const blockedByFreeLimit = useCallback((): boolean => {
        if (!isConfigured || !isReady || isPro) return false;
        if (isSaved) return false;
        if (savedPlans.length < FREE_TRIP_LIMIT) return false;
        if (tripStart && tripEnd && findTwinPlan(savedPlans, {
            destination,
            startDate: toISODate(tripStart),
            endDate:   toISODate(tripEnd),
        })) return false;

        router.push({ pathname: '/account/upgrade', params: { from: 'trips' } });
        return true;
    }, [isConfigured, isReady, isPro, isSaved, savedPlans, destination, tripStart, tripEnd, router]);

    // ── New-trip: plan (generate only; user saves explicitly) ──
    const onPlan = useCallback(async () => {
        // Ahead of generate(), not after it — see blockedByFreeLimit. Also
        // ahead of generate's own "pick a city" / "pick dates" alerts: a user
        // who cannot plan another trip at all shouldn't first be coached
        // through filling the form in. The refresh-banner call site is
        // unaffected, since that only fires on an already-saved trip and the
        // guard returns false for those.
        if (blockedByFreeLimit()) return;
        const ok = await generate();
        // An already-saved trip (e.g. forecast refresh) persists immediately.
        if (ok && isSaved) await persist();
    }, [generate, isSaved, persist, blockedByFreeLimit]);

    // ── Save a brand-new in-window trip ──
    const onSave = useCallback(async () => {
        if (blockedByFreeLimit()) return;
        await persist();
    }, [persist, blockedByFreeLimit]);

    // ── Save a beyond-window trip for later (pending, no outfits yet) ──
    const onSaveForLater = useCallback(async () => {
        if (blockedByFreeLimit()) return;
        if (!destination.trim() || !(latRef.current || lonRef.current) || !tripStart || !tripEnd) {
            Alert.alert('Add details', 'Choose a destination from the suggestions list and pick trip dates.');
            return;
        }
        setSavingPending(true);
        try {
            await persist({ days: [], checkedIds: [], forecastFetchedAt: undefined });
            onBack();
        } finally {
            setSavingPending(false);
        }
    }, [destination, tripStart, tripEnd, persist, onBack, blockedByFreeLimit]);

    // ── Replan a single day ──
    const onReplanDay = useCallback(
        async (idx: number) => {
            const day = forecastDaysRef.current[idx] ?? plansRef.current[idx]?.day;
            if (!day) return;
            setReplanningIdx(idx);
            try {
                const prev = plansRef.current;
                const current = prev[idx];
                if (!current) return;

                let next = [...prev];
                const nextIdx = current.candidateIdx + 1;
                if (nextIdx < current.candidates.length) {
                    next[idx] = { ...current, candidateIdx: nextIdx };
                } else {
                    // Exhausted candidates — regenerate, penalising the current outfit.
                    const excluded = new Set<string>();
                    const cur = current.candidates[current.candidateIdx];
                    if (cur) for (const slot of cur.slots) excluded.add(slot.article._id);
                    const effectiveSettings = { ...settings, occasion: selectedOccasion };
                    const { results } = generateOutfits(
                        articles,
                        buildTripWeather(day),
                        effectiveSettings,
                        excluded,
                        8,
                    );
                    next[idx] = {
                        day,
                        candidates: results.length ? results : current.candidates,
                        candidateIdx: 0,
                    };
                }

                setPlans(next);
                plansRef.current = next;

                if (!reduceMotion && animValues[idx]) {
                    animValues[idx].setValue(0);
                    Animated.timing(animValues[idx], {
                        toValue: 1,
                        duration: 320,
                        useNativeDriver: true,
                    }).start();
                }

                if (isSaved) await persist({ days: snapshotFromPlans(next) });
            } finally {
                setReplanningIdx(null);
            }
        },
        [articles, settings, selectedOccasion, reduceMotion, animValues, isSaved, persist],
    );

    // ── Toggle a packed item ──
    const toggleChecked = useCallback(
        (id: string) => {
            const next = new Set(checkedRef.current);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            setCheckedIds(next);
            checkedRef.current = next;
            if (isSaved) persist({ checkedIds: [...next] }).catch(() => {});
        },
        [isSaved, persist],
    );

    // ── Rename (saved trips) ──
    const onRenameSubmit = useCallback(() => {
        if (isSaved) persist().catch(() => {});
    }, [isSaved, persist]);

    // ── Delete ──
    const onDelete = useCallback(() => {
        Alert.alert('Delete trip', 'Remove this trip and its packing list?', [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Delete',
                style: 'destructive',
                onPress: () => onDeleted(planIdRef.current),
            },
        ]);
    }, [onDeleted]);

    // ── Share packing list ──
    const handleSharePacking = useCallback(() => {
        if (!packingList.length) return;
        setShowPackingShare(true);
    }, [packingList]);

    const packingDateRangeLabel =
        days > 0 && tripStart && tripEnd
            ? `${days} day${days !== 1 ? 's' : ''} · ${fmtShortDate(tripStart)} – ${fmtShortDate(tripEnd)}`
            : undefined;

    const st = useMemo(() => makeStyles(colors), [colors]);
    const tabPad = useTabBarPadding();
    const calContainerWidth = contentWidth - spacing.md * 2;
    const showForm = !isSaved;

    // iPhone Duo: Back sits in the side column with the other page buttons
    // (TripFit is its own Stack for this; see app/(tabs)/tripfit/_layout.tsx).
    // Same rule as the in-page chevron: none beside the library for a saved trip.
    const sideRail = useSideRail();
    const showBack = !(besideLibrary && isSaved);
    const sideColumnBack = useMemo(
        () => (showBack ? { label: isSaved ? 'Trips' : 'Cancel', onPress: onBack, tintColor: colors.textPrimary } : null),
        [showBack, isSaved, onBack, colors.textPrimary],
    );
    useSideColumnBack(sideColumnBack);

    return (
        // The planner is a mode of the TripFit tab, not a pushed screen, so the
        // tab bar stays visible — clear it with `tabPad` instead of a bottom edge.
        <SafeAreaView style={st.root} edges={['top']}>
            {/* Header */}
            <View style={st.header}>
                {/* Beside the library a saved trip has nowhere to go back to: the
                    trips are already on the left. A new trip keeps it as Cancel. */}
                {showBack && !sideRail && (
                    <Pressable
                        onPress={onBack}
                        style={st.backBtn}
                        accessibilityLabel='Back to trips'
                        accessibilityRole='button'
                    >
                        <Text style={[st.backArrow, { color: colors.textPrimary }]}>‹</Text>
                    </Pressable>
                )}
                <Text style={st.title}>{isSaved ? 'Your Trip' : 'New Trip'}</Text>
            </View>

            <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={[st.scroll, { paddingBottom: tabPad }]}
                keyboardShouldPersistTaps='handled'
            >
                {/* Name (always available) */}
                <View style={st.inputSection}>
                    <Text style={st.label}>Trip name (optional)</Text>
                    <TextInput
                        style={[
                            st.textInput,
                            {
                                color: colors.textPrimary,
                                borderColor: colors.glassBorder,
                                backgroundColor: colors.glassBg,
                            },
                        ]}
                        placeholder='e.g. Summer in Lisbon'
                        placeholderTextColor={colors.textMuted}
                        value={tripName}
                        onChangeText={setTripName}
                        onSubmitEditing={onRenameSubmit}
                        onBlur={onRenameSubmit}
                        returnKeyType='done'
                        autoCapitalize='words'
                        accessibilityLabel='Trip name'
                    />
                </View>

                {showForm ? (
                    <>
                        {/* Destination */}
                        <View style={st.inputSection}>
                            <Text style={st.label}>Destination</Text>
                            <CityAutocomplete
                                initialQuery={destination}
                                onSelect={(city: CitySuggestion | null) => {
                                    if (city) {
                                        setDestination(city.name);
                                        latRef.current = city.lat;
                                        lonRef.current = city.lon;
                                    } else {
                                        // Editing away from a prior pick invalidates it —
                                        // force a fresh selection before planning/saving.
                                        setDestination('');
                                        latRef.current = 0;
                                        lonRef.current = 0;
                                    }
                                }}
                                placeholder='e.g. New York, Tokyo, London'
                                accessibilityLabel='Search for a destination city'
                            />
                        </View>

                        {/* Calendar */}
                        <View style={st.inputSection}>
                            <Text style={st.label}>Trip Dates</Text>
                            <TripCalendar
                                startDate={tripStart}
                                endDate={tripEnd}
                                onRangeChange={(start, end) => {
                                    setTripStart(start);
                                    setTripEnd(end);
                                }}
                                maxDays={FORECAST_WINDOW_DAYS}
                                containerWidth={calContainerWidth}
                            />
                            {days > 0 && tripStart && tripEnd && (
                                <Text style={[st.dateSummary, { color: colors.textSecondary }]}>
                                    {days} day{days !== 1 ? 's' : ''} · {fmtShortDate(tripStart)} –{' '}
                                    {fmtShortDate(tripEnd)}
                                </Text>
                            )}
                        </View>

                        {/* Occasion */}
                        <View style={st.inputSection}>
                            <Text style={st.label}>Occasion</Text>
                            <OccasionChips
                                active={selectedOccasion}
                                onChange={setSelectedOccasion}
                            />
                        </View>

                        {/* Primary action: generate (in window) or save for later (beyond window) */}
                        {beyondWindow ? (
                            <>
                                <RNView style={st.infoNote}>
                                    <GlassCard glassStyle='clear' style={st.infoInner}>
                                        <RNView style={st.infoRow}>
                                            <PlaneIcon size={14} color={colors.textSecondary} />
                                            <Text style={[st.infoText, { color: colors.textSecondary }]}>
                                                This trip is beyond the 10-day forecast. Save it now and
                                                we'll generate outfits once it's within range.
                                            </Text>
                                        </RNView>
                                    </GlassCard>
                                </RNView>
                                <Pressable
                                    style={[
                                        st.planBtn,
                                        { backgroundColor: colors.saveBtnBg },
                                        (savingPending || days === 0) && st.planBtnDisabled,
                                    ]}
                                    onPress={onSaveForLater}
                                    disabled={savingPending || days === 0}
                                    accessibilityRole='button'
                                    accessibilityLabel={savingPending ? 'Saving trip for later' : 'Save trip for later'}
                                    accessibilityState={{ busy: savingPending, disabled: savingPending || days === 0 }}
                                >
                                    {savingPending ? (
                                        <ActivityIndicator color={colors.saveBtnText} />
                                    ) : (
                                        <Text style={[st.planBtnText, { color: colors.saveBtnText }]}>
                                            Save trip for later
                                        </Text>
                                    )}
                                </Pressable>
                            </>
                        ) : (
                            <Pressable
                                style={[
                                    st.planBtn,
                                    { backgroundColor: colors.saveBtnBg },
                                    (loading || days === 0) && st.planBtnDisabled,
                                ]}
                                onPress={onPlan}
                                disabled={loading || days === 0}
                                accessibilityRole='button'
                                accessibilityLabel={loading ? 'Planning trip' : 'Plan trip'}
                                accessibilityState={{ busy: loading, disabled: loading || days === 0 }}
                            >
                                {loading ? (
                                    <ActivityIndicator color={colors.saveBtnText} />
                                ) : (
                                    <RNView style={st.planBtnRow}>
                                        <Text style={[st.planBtnText, { color: colors.saveBtnText }]}>
                                            Plan my trip
                                        </Text>
                                        <PlaneIcon size={16} color={colors.saveBtnText} decorative />
                                    </RNView>
                                )}
                            </Pressable>
                        )}
                    </>
                ) : (
                    /* Saved summary */
                    <RNView style={st.summaryRow}>
                        <RNView style={st.summaryTextRow}>
                            <PinIcon size={14} color={colors.textSecondary} />
                            <Text style={[st.summaryText, { color: colors.textSecondary }]}>
                                {destination} · {selectedOccasion}
                                {tripStart && tripEnd
                                    ? ` · ${fmtShortDate(tripStart)}–${fmtShortDate(tripEnd)}`
                                    : ''}
                            </Text>
                        </RNView>
                        <StatusBadge status={status} startDate={startISO} colors={colors} st={st} />
                    </RNView>
                )}

                {/* Refresh banner for stale planned trips */}
                {refreshAvailable && !loading && (
                    <Pressable onPress={onPlan} accessibilityRole='button'>
                        <GlassCard glassStyle='clear' style={st.refreshCard}>
                            <RNView style={st.refreshRow}>
                                <RefreshIcon size={14} color={colors.textPrimary} />
                                <Text style={[st.refreshText, { color: colors.textPrimary }]}>
                                    The forecast may have changed — tap to regenerate outfits.
                                </Text>
                            </RNView>
                        </GlassCard>
                    </Pressable>
                )}

                {/* Pending placeholder (saved, beyond window) */}
                {isSaved && status === 'pending' && !loading && startISO && (
                    <GlassCard glassStyle='regular' style={st.pendingCard}>
                        <SuitcaseIcon size={40} color={colors.textMuted} strokeWidth={1.3} />
                        <Text style={[st.pendingTitle, { color: colors.textPrimary }]}>
                            Outfits unlock soon
                        </Text>
                        <Text style={[st.pendingSub, { color: colors.textMuted }]}>
                            We'll build your day-by-day plan when {destination} comes within the
                            10-day forecast — about {Math.max(0, daysUntil(startISO) - FORECAST_WINDOW_DAYS)}{' '}
                            day(s) from now.
                        </Text>
                    </GlassCard>
                )}

                {/* Error */}
                {error && (
                    <RNView
                        style={{
                            borderRadius: radius.sm,
                            borderWidth: 1,
                            borderColor: 'rgba(239,68,68,0.4)',
                            overflow: 'hidden',
                        }}
                    >
                        <GlassCard glassStyle='clear' style={st.errorInner}>
                            <Text style={st.errorText}>{error}</Text>
                        </GlassCard>
                    </RNView>
                )}

                {/* Skeleton loading */}
                {loading && (
                    <>
                        <Text style={st.sectionHeader}>Day-by-Day Outfits</Text>
                        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
                            {[0, 1, 2].map((i) => (
                                <SkeletonCard key={i} cardWidth={cardWidth} />
                            ))}
                        </ScrollView>
                    </>
                )}

                {/* Results */}
                {!loading && plans.length > 0 && (
                    <>
                        <HeroBanner plans={plans} destination={destination} />

                        {/* Save CTA for a freshly planned, not-yet-saved trip */}
                        {!isSaved && (
                            <Pressable
                                style={[st.planBtn, { backgroundColor: colors.saveBtnBg }]}
                                onPress={onSave}
                                accessibilityRole='button'
                                accessibilityLabel='Save trip'
                            >
                                <Text style={[st.planBtnText, { color: colors.saveBtnText }]}>
                                    Save to My Trips
                                </Text>
                            </Pressable>
                        )}

                        <Text style={st.sectionHeader}>Day-by-Day Outfits</Text>

                        <GlassGroup spacing={12}>
                            <ScrollView
                                ref={pagerRef}
                                horizontal
                                snapToInterval={cardWidth}
                                snapToAlignment='start'
                                disableIntervalMomentum
                                decelerationRate='normal'
                                scrollEventThrottle={16}
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={{ paddingVertical: spacing.xs }}
                                // snapToInterval snaps by cardWidth, so a card has to
                                // be exactly this frame's width. Measure the frame
                                // rather than deriving it — see cardWidth.
                                onLayout={(e) => {
                                    const w = e.nativeEvent.layout.width;
                                    if (w > 0 && w !== pagerWidth) setPagerWidth(w);
                                }}
                                onMomentumScrollEnd={(e) => {
                                    const page = Math.round(
                                        e.nativeEvent.contentOffset.x / cardWidth,
                                    );
                                    setActiveIdx(Math.max(0, Math.min(page, plans.length - 1)));
                                }}
                            >
                                {plans.map((plan, i) => (
                                    <DayCard
                                        key={i}
                                        plan={plan}
                                        colors={colors}
                                        cardWidth={cardWidth}
                                        animValue={animValues[i] ?? new Animated.Value(1)}
                                        isReplanning={replanningIdx === i}
                                        onReplan={() => onReplanDay(i)}
                                        onShare={() => setShareDayIdx(i)}
                                    />
                                ))}
                            </ScrollView>
                        </GlassGroup>

                        {/* Dot indicators */}
                        {plans.length > 1 && (
                            <RNView style={st.dotsRow}>
                                <GlassCard glassStyle='clear' style={st.dotsPill}>
                                    {plans.map((_, i) => (
                                        <Pressable
                                            key={i}
                                            hitSlop={8}
                                            onPress={() => {
                                                setActiveIdx(i);
                                                pagerRef.current?.scrollTo({
                                                    x: i * cardWidth,
                                                    animated: true,
                                                });
                                            }}
                                            style={[
                                                st.dot,
                                                i === activeIdx && st.dotActive,
                                                {
                                                    backgroundColor:
                                                        i === activeIdx
                                                            ? colors.textPrimary
                                                            : colors.glassBorder,
                                                },
                                            ]}
                                            accessibilityRole='button'
                                            accessibilityLabel={`Day ${i + 1}`}
                                            accessibilityState={{ selected: i === activeIdx }}
                                        />
                                    ))}
                                </GlassCard>
                            </RNView>
                        )}

                        {/* Packing list header */}
                        <RNView style={st.sectionHeaderRow}>
                            <RNView>
                                <Text style={st.sectionHeader}>Packing List</Text>
                                <Text style={[st.sectionSub, { color: colors.textMuted }]}>
                                    {packingList.length - checkedIds.size} remaining ·{' '}
                                    {packingList.length} total
                                </Text>
                            </RNView>
                            <GlassCard glassStyle='clear' style={st.shareBtn}>
                                <Pressable
                                    onPress={handleSharePacking}
                                    style={st.shareBtnInner}
                                    accessibilityRole='button'
                                    accessibilityLabel='Share packing list'
                                >
                                    <Text style={[st.shareBtnText, { color: colors.textSecondary }]}>
                                        ↑ Share
                                    </Text>
                                </Pressable>
                            </GlassCard>
                        </RNView>

                        <GlassCard glassStyle='regular' style={st.packCard}>
                            <GroupedPackingList
                                packingList={packingList}
                                checkedIds={checkedIds}
                                onToggle={toggleChecked}
                                colors={colors}
                            />
                        </GlassCard>
                    </>
                )}

                {/* Delete (saved trips only) */}
                {isSaved && (
                    <Pressable
                        onPress={onDelete}
                        style={st.deleteBtn}
                        accessibilityRole='button'
                        accessibilityLabel='Delete trip'
                    >
                        <Text style={st.deleteText}>Delete trip</Text>
                    </Pressable>
                )}
            </ScrollView>

            {shareDayIdx !== null && plans[shareDayIdx] && (
                <ShareToInstagramSheet
                    visible
                    onClose={() => setShareDayIdx(null)}
                    renderCard={(cardRef) => (
                        <TripFitShareCard
                            ref={cardRef}
                            destination={destination}
                            day={plans[shareDayIdx].day}
                            slots={activeOutfit(plans[shareDayIdx]).slots}
                            dayLabel={`Day ${shareDayIdx + 1} of ${plans.length}`}
                            tempScale={tempScaleOf(settings)}
                        />
                    )}
                    renderSticker={(stickerRef, stickerVariant) => (
                        <TripFitShareCard
                            ref={stickerRef}
                            variant={stickerVariant}
                            destination={destination}
                            day={plans[shareDayIdx].day}
                            slots={activeOutfit(plans[shareDayIdx]).slots}
                            dayLabel={`Day ${shareDayIdx + 1} of ${plans.length}`}
                            tempScale={tempScaleOf(settings)}
                        />
                    )}
                    // A forecast day has no time of day: show its weather in daylight.
                    look={lookFor({ condition: plans[shareDayIdx].day.dayPhrase, isDayTime: true })}
                    attributionURL={tripShareLink(planIdRef.current)}
                />
            )}

            {showPackingShare && (
                <ShareToInstagramSheet
                    visible
                    onClose={() => setShowPackingShare(false)}
                    renderCard={(cardRef) => (
                        <PackingListShareCard
                            ref={cardRef}
                            destination={destination}
                            packingList={packingList}
                            dateRangeLabel={packingDateRangeLabel}
                        />
                    )}
                    attributionURL={tripShareLink(planIdRef.current)}
                />
            )}
        </SafeAreaView>
    );
}

// ─── StatusBadge ────────────────────────────────────────────────────────────────

const StatusBadge = ({
    status,
    startDate,
    colors,
    st,
}: {
    status: 'pending' | 'planned' | 'completed';
    startDate: string | null;
    colors: ColorTokens;
    st: ReturnType<typeof makeStyles>;
}) => {
    const label =
        status === 'completed'
            ? 'Completed'
            : status === 'pending'
              ? startDate
                  ? `In ${Math.max(0, daysUntil(startDate))}d`
                  : 'Pending'
              : 'Planned';
    return (
        <GlassCard glassStyle='clear' style={st.badge}>
            <Text style={[st.badgeText, { color: colors.textSecondary }]}>{label}</Text>
        </GlassCard>
    );
};

// ─── Styles ───────────────────────────────────────────────────────────────────

function makeStyles(colors: ReturnType<typeof useTheme>['colors']) {
    return StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bgDefault },
        header: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            gap: spacing.sm,
        },
        backBtn: { padding: 4 },
        backArrow: { fontSize: 28, lineHeight: 32 },
        title: { fontFamily: fonts.display, fontSize: fontSizes.xl, color: colors.textPrimary },
        scroll: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
        inputSection: { gap: spacing.xs },
        label: {
            fontFamily: fonts.bodySemiBold,
            fontSize: fontSizes.sm,
            color: colors.textSecondary,
        },
        textInput: {
            fontFamily: fonts.body,
            fontSize: fontSizes.base,
            borderWidth: 1,
            borderRadius: radius.sm,
            paddingHorizontal: spacing.sm,
            paddingVertical: 12,
        },
        dateSummary: { fontFamily: fonts.body, fontSize: fontSizes.xs, marginTop: 4 },
        planBtn: {
            borderRadius: radius.sm,
            paddingVertical: 14,
            alignItems: 'center',
            justifyContent: 'center',
        },
        planBtnDisabled: { opacity: 0.5 },
        planBtnText: { fontFamily: fonts.bodySemiBold, fontSize: fontSizes.base },
        infoNote: { borderRadius: radius.sm, overflow: 'hidden' },
        infoInner: { padding: spacing.sm },
        infoText: { fontFamily: fonts.body, fontSize: fontSizes.sm, flex: 1 },
        // Icon + copy rows. `alignItems: flex-start` keeps the glyph on the
        // first line when the text wraps, rather than centring against the block.
        infoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
        refreshRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
        summaryTextRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            flex: 1,
        },
        planBtnRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        summaryRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: spacing.sm,
        },
        summaryText: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.sm, flex: 1 },
        badge: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
        badgeText: {
            fontFamily: fonts.bodySemiBold,
            fontSize: fontSizes.xs,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
        },
        refreshCard: { padding: spacing.sm, borderRadius: radius.sm },
        refreshText: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.sm, flex: 1 },
        pendingCard: {
            padding: spacing.lg,
            borderRadius: radius.md,
            alignItems: 'center',
            gap: 6,
        },
        pendingTitle: { fontFamily: fonts.display, fontSize: fontSizes.lg },
        pendingSub: { fontFamily: fonts.body, fontSize: fontSizes.sm, textAlign: 'center' },
        errorInner: { padding: spacing.sm, backgroundColor: 'rgba(239,68,68,0.12)' },
        errorText: { fontFamily: fonts.body, fontSize: fontSizes.sm, color: '#f87171' },
        sectionHeader: {
            fontFamily: fonts.bodySemiBold,
            fontSize: fontSizes.md,
            color: colors.textPrimary,
            marginTop: spacing.xs,
        },
        sectionSub: { fontFamily: fonts.body, fontSize: fontSizes.xs },
        sectionHeaderRow: {
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            marginTop: spacing.xs,
        },
        dotsRow: { alignItems: 'center', marginTop: 6 },
        dotsPill: {
            flexDirection: 'row',
            gap: 6,
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: radius.pill,
        },
        dot: { width: 7, height: 7, borderRadius: 4 },
        dotActive: { width: 18, height: 7, borderRadius: 4 },
        packCard: {
            borderRadius: radius.md,
            paddingHorizontal: spacing.sm,
            paddingBottom: spacing.xs,
        },
        shareBtn: { borderRadius: radius.pill, overflow: 'hidden' },
        shareBtnInner: { paddingHorizontal: 12, paddingVertical: 5 },
        shareBtnText: { fontFamily: fonts.bodySemiBold, fontSize: fontSizes.xs },
        deleteBtn: { alignItems: 'center', paddingVertical: spacing.md, marginTop: spacing.sm },
        deleteText: { fontFamily: fonts.bodySemiBold, fontSize: fontSizes.sm, color: '#f87171' },
    });
}
