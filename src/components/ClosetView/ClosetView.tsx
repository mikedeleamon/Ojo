import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
    ScrollView,
    FlatList,
    TextInput,
    Pressable,
    Alert,
    RefreshControl,
    useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text, GlassGroup, GlassCard, IconButton } from '../primitives';
import { HangerIcon } from '../shared/HangerIcon';
import { useConfirm } from '../ConfirmDialog';
import ArticleModal from '../ArticleModal/ArticleModal';
import { Closet, ClothingArticle, ArticleFormData } from '../../types';
import { spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { hapticImpact } from '../../lib/haptics';
import { getErrorMessage } from '../../lib/auth';
import { LIMIT_CODES, limitCodeOf } from '../../config/limits';
import { makeStyles } from './ClosetView.styles';
import {
    SearchIcon,
    SortIcon,
    FilterIcon,
    GridIcon,
    ListIcon,
    MoreIcon,
    PlusIcon,
    CheckIcon,
    CloseIcon,
    TripFitIcon,
    ChevronRightIcon,
} from '../icons/ClosetIcons';
import { CSS_COLORS } from '../../lib/colors/cssColors';
import { recentlyWornWithAge } from '../../lib/outfitHistory';
import { useFocusEffect, useRouter } from 'expo-router';
import {
    METALLIC_GRADIENTS,
    METALLIC_START,
    METALLIC_END,
} from '../../lib/colors/metallicGradients';
import { CATEGORIES, COLORS, FABRICS, ARTICLE_GENDERS } from '../../lib/colors/palettes';
import { articleCategories } from '../../types';
import { SwipeableArticleCard, TileArticleCard } from './ArticleCard';
import ProgressMeter from './ProgressMeter';
import { useFoldLayout } from '../../context/FoldLayoutContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIconOnlyNav } from '../../hooks/useIconOnlyNav';
import { SparkleIcon } from '../icons/GlyphIcons';
import { useSideRail } from '../../hooks/useSideRail';
import { useSideColumnAction } from '../../hooks/useSideColumnBack';
import { PanePlaceholder } from '../layout/PanePlaceholder';

type SortMode = 'default' | 'type' | 'color' | 'wornRecent' | 'wornStale';


interface Props {
    closets: Closet[];
    initialSelectedId?: string;
    /** Open the create-closet form on mount — set by the widget's no-closet deep link (ojo://closet/new). */
    autoCreate?: boolean;
    onCreateCloset: (name: string) => Promise<unknown>;
    onRenameCloset: (id: string, name: string) => Promise<void>;
    onDeleteCloset: (id: string) => Promise<void>;
    onAddArticle: (closetId: string, data: ArticleFormData) => Promise<void>;
    onEditArticle: (
        closetId: string,
        articleId: string,
        data: ArticleFormData,
    ) => Promise<void>;
    onRemoveArticle: (closetId: string, articleId: string) => Promise<void>;
    onSetPreferred: (id: string) => Promise<void>;
    onTripFit?: () => void;
    /** Free-tier state from useClosetLimits. Omitted (or uncapped) means no
     *  ceiling — a Pro account, or the entitlement not yet resolved. */
    itemCount?: number;
    /** `null`/undefined = unlimited. Drives the counter and the banner. */
    itemLimit?: number | null;
    canAddItem?: boolean;
    canAddCloset?: boolean;
    showItemWarning?: boolean;
    /** Route to the paywall. Called instead of opening an add flow the account
     *  cannot complete, so the user meets the wall BEFORE doing the work. */
    onUpgrade?: (from: 'items' | 'closets') => void;
    /** Pull-to-refresh handler; resolves when the refetch settles. */
    onRefresh?: () => Promise<void>;
    /** Bottom padding so scroll content clears the floating pill tab bar */
    tabClearance?: number;
}

const ClosetView = ({
    closets,
    initialSelectedId,
    autoCreate = false,
    onCreateCloset,
    onRenameCloset,
    onDeleteCloset,
    onAddArticle,
    onEditArticle,
    onRemoveArticle,
    onSetPreferred,
    onTripFit,
    itemCount = 0,
    itemLimit = null,
    canAddItem = true,
    canAddCloset = true,
    showItemWarning = false,
    onUpgrade,
    onRefresh,
    tabClearance = 0,
}: Props) => {
    const { colors } = useTheme();
    const router = useRouter();
    const confirm = useConfirm();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { width: windowWidth } = useWindowDimensions();
    const fold = useFoldLayout();
    const { right: rightInset } = useSafeAreaInsets();
    // Regular iPhone: the banner's Go Pro link is a sparkle, not text (useIconOnlyNav).
    const iconOnlyNav = useIconOnlyNav();
    const twoPane = fold.mode === 'two-pane' && fold.axis === 'row' && fold.panes !== null;
    const listWidth = twoPane && fold.panes ? fold.panes.primary.width : windowWidth - rightInset;
    const tileWidth = Math.floor(
        (listWidth - spacing.md * 2 - spacing.sm) / 2,
    );

    const [viewMode, setViewMode] = useState<'list' | 'tile'>('list');
    const [selectedId, setSelectedId] = useState<string>(
        initialSelectedId && closets.find((c) => c._id === initialSelectedId)
            ? initialSelectedId
            : (closets[0]?._id ?? ''),
    );
    const [editingArticle, setEditingArticle] = useState<ClothingArticle | null>(null);
    const [addingManually, setAddingManually] = useState(false);
    const [creating, setCreating] = useState(false);
    const [newName, setNewName] = useState('');
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editName, setEditName] = useState('');
    const [query, setQuery] = useState('');
    const [activeCategories, setActiveCategories] = useState<string[]>([]);
    const [activeColors, setActiveColors] = useState<string[]>([]);
    const [activeFabrics, setActiveFabrics] = useState<string[]>([]);
    const [activeGenders, setActiveGenders] = useState<string[]>([]);
    const [showFilters, setShowFilters] = useState(false);
    const [wornAgeMap, setWornAgeMap] = useState<Map<string, number>>(new Map());
    const [sortBy, setSortBy] = useState<SortMode>('default');
    const [refreshing, setRefreshing] = useState(false);

    const handleRefresh = useCallback(async () => {
        if (!onRefresh) return;
        setRefreshing(true);
        try {
            await onRefresh();
        } finally {
            setRefreshing(false);
        }
    }, [onRefresh]);

    useFocusEffect(
        useCallback(() => {
            recentlyWornWithAge(30).then(setWornAgeMap).catch(() => {});
        }, []),
    );

    // Arriving via the widget's no-closet deep link (ojo://closet/new) opens the
    // create-closet form. Fires once when the flag flips true; if the user then
    // cancels, it won't reopen (deps unchanged) until a fresh navigation.
    useEffect(() => {
        if (!autoCreate) return;
        // The widget's ojo://closet/new deep link lands here directly, so it
        // has to respect the cap too — otherwise it is a way around the "+".
        if (canAddCloset) setCreating(true);
        else onUpgrade?.('closets');
    }, [autoCreate, canAddCloset, onUpgrade]);

    const selected = closets.find((c) => c._id === selectedId) ?? closets[0];
    const filterCount = activeCategories.length + activeColors.length + activeFabrics.length + activeGenders.length;
    const hasFilters = filterCount > 0 || !!query.trim();

    const clearFilters = () => {
        setActiveCategories([]);
        setActiveColors([]);
        setActiveFabrics([]);
        setActiveGenders([]);
        setQuery('');
    };

    const toggle = (arr: string[], set: (v: string[]) => void, val: string) =>
        set(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);

    const filteredArticles = useMemo(() => {
        if (!selected) return [];
        let arts = selected.articles;
        if (query.trim()) {
            const q = query.toLowerCase();
            arts = arts.filter(
                (a) =>
                    a.name?.toLowerCase().includes(q) ||
                    a.clothingType.toLowerCase().includes(q) ||
                    a.color?.toLowerCase().includes(q) ||
                    a.fabricType?.toLowerCase().includes(q) ||
                    articleCategories(a).some(c => c.toLowerCase().includes(q)),
            );
        }
        if (activeCategories.length)
            arts = arts.filter(
                (a) => articleCategories(a).some(c => activeCategories.includes(c)),
            );
        if (activeColors.length)
            arts = arts.filter((a) => a.color && activeColors.includes(a.color));
        if (activeFabrics.length)
            arts = arts.filter((a) => a.fabricType && activeFabrics.includes(a.fabricType));
        if (activeGenders.length)
            arts = arts.filter((a) => activeGenders.includes(a.gender ?? 'Unisex'));
        return arts;
    }, [selected, query, activeCategories, activeColors, activeFabrics, activeGenders]);

    const sortedArticles = useMemo(() => {
        if (sortBy === 'default') return filteredArticles;
        const arr = [...filteredArticles];
        if (sortBy === 'type')
            arr.sort((a, b) => a.clothingType.localeCompare(b.clothingType));
        else if (sortBy === 'color')
            arr.sort((a, b) => (a.color ?? '').localeCompare(b.color ?? ''));
        else if (sortBy === 'wornRecent')
            arr.sort((a, b) => (wornAgeMap.get(a._id) ?? 999) - (wornAgeMap.get(b._id) ?? 999));
        else if (sortBy === 'wornStale')
            arr.sort((a, b) => (wornAgeMap.get(b._id) ?? 999) - (wornAgeMap.get(a._id) ?? 999));
        return arr;
    }, [filteredArticles, sortBy, wornAgeMap]);

    // The piece in the detail pane. Two panes always show one, the tapped piece
    // or else the first, like a split view opening on its first row. Derived, not
    // stored, so folding to one column never pops the first piece up as a sheet.
    const detailArticle =
        editingArticle ?? (twoPane ? sortedArticles[0] ?? null : null);

    // Stable per-render handlers so the memoized article cards don't re-render
    // on every ClosetView update (filter/sort/edit-modal toggles). The article
    // is passed back up rather than captured per-cell.
    const selectedId_ = selected?._id;
    const handleEditArticle = useCallback(
        (a: ClothingArticle) => setEditingArticle(a),
        [],
    );
    const handleRemoveArticle = useCallback(
        (a: ClothingArticle) => {
            if (selectedId_) onRemoveArticle(selectedId_, a._id);
        },
        [onRemoveArticle, selectedId_],
    );

    const submitCreate = async () => {
        if (!newName.trim()) return;
        try {
            await onCreateCloset(newName.trim());
            setNewName('');
            setCreating(false);
        } catch (err) {
            // The server refused on the closet cap — offer the paywall rather
            // than reporting this as a failure, which it isn't.
            if (limitCodeOf(err)) {
                setNewName('');
                setCreating(false);
                onUpgrade?.(limitCodeOf(err) === LIMIT_CODES.item ? 'items' : 'closets');
                return;
            }
            Alert.alert('Error', getErrorMessage(err, 'Failed to create closet.'));
        }
    };

    const submitRename = async (id: string) => {
        if (!editName.trim()) return;
        try {
            await onRenameCloset(id, editName.trim());
            setEditingId(null);
        } catch {
            Alert.alert('Error', 'Failed to rename closet.');
        }
    };

    const handleDelete = async (id: string) => {
        const ok = await confirm({
            title: 'Delete closet?',
            message: 'This also deletes every piece in it.',
            confirmLabel: 'Delete',
            destructive: true,
        });
        if (!ok) return;
        try {
            await onDeleteCloset(id);
            if (selectedId === id)
                setSelectedId(closets.find((c) => c._id !== id)?._id ?? '');
        } catch {
            Alert.alert('Error', 'Failed to delete closet.');
        }
    };

    const openTabMenu = (c: Closet) => {
        Alert.alert(c.name, undefined, [
            // Preferred is set-only on the server: there is always one, so the
            // starred closet has nothing to offer here. Moving the star means
            // setting another closet as preferred.
            ...(c.isPreferred
                ? []
                : [{ text: '☆  Set as preferred', onPress: () => onSetPreferred(c._id) }]),
            {
                text: 'Rename',
                onPress: () => {
                    setSelectedId(c._id);
                    setEditingId(c._id);
                    setEditName(c.name);
                },
            },
            {
                text: 'Delete closet',
                style: 'destructive',
                onPress: () => handleDelete(c._id),
            },
            { text: 'Cancel', style: 'cancel' },
        ]);
    };

    // The progress meter's Snap: rapid capture into this closet, with the
    // suggested piece over the viewfinder. Over the free cap it's the paywall.
    const handleSnapNext = useCallback((hint: string) => {
        if (!selected) return;
        if (!canAddItem) { onUpgrade?.('items'); return; }
        router.push({ pathname: '/capture', params: { closetId: selected._id, hint } });
    }, [selected, canAddItem, onUpgrade, router]);

    const openAddChooser = () => {
        if (!selected) return;
        // Checked before the chooser opens, not after the photo is taken and
        // the attributes are filled in. The server refuses either way; the
        // point of checking here is that the user hasn't spent the effort yet.
        if (!canAddItem) { onUpgrade?.('items'); return; }
        // Pass the closet the user is viewing so the photo path files the new
        // item here too — matching "Enter Manually" (which uses selected._id)
        // instead of silently defaulting to the preferred closet.
        const closetId = selected._id;
        Alert.alert('Add to Closet', undefined, [
            {
                text: 'Use Photo',
                onPress: () => router.push({ pathname: '/capture', params: { closetId } }),
            },
            { text: 'Enter Manually', onPress: () => setAddingManually(true) },
            { text: 'Cancel', style: 'cancel' },
        ]);
    };

    // iPhone Duo: Add is the white button in the side column instead of the
    // floating +, shown whenever the + would be. The ref keeps the native item
    // stable while openAddChooser is rebuilt each render.
    const sideRail = useSideRail();
    const openAddRef = useRef(openAddChooser);
    openAddRef.current = openAddChooser;
    const showAdd = !!selected && !addingManually && (twoPane || !editingArticle);
    const sideColumnAdd = useMemo(
        () =>
            showAdd
                ? {
                      label: 'Add',
                      sfSymbol: 'plus',
                      variant: 'prominent' as const,
                      tintColor: '#FFFFFF',
                      onPress: () => openAddRef.current(),
                  }
                : null,
        [showAdd],
    );
    useSideColumnAction(sideColumnAdd);

    const openSortMenu = () => {
        const tick = (mode: SortMode) => (sortBy === mode ? '✓  ' : '    ');
        Alert.alert('Sort pieces', undefined, [
            { text: `${tick('default')}Default order`, onPress: () => setSortBy('default') },
            { text: `${tick('type')}By type`, onPress: () => setSortBy('type') },
            { text: `${tick('color')}By color`, onPress: () => setSortBy('color') },
            { text: `${tick('wornRecent')}Recently worn first`, onPress: () => setSortBy('wornRecent') },
            { text: `${tick('wornStale')}Least worn first`, onPress: () => setSortBy('wornStale') },
            { text: 'Cancel', style: 'cancel' },
        ]);
    };

    const Chip = ({
        label,
        active,
        color,
        onPress,
    }: {
        label: string;
        active: boolean;
        color?: string;
        onPress: () => void;
    }) => {
        const gradient = METALLIC_GRADIENTS[label];
        return (
            <Pressable
                style={[styles.chip, active && styles.chipActive]}
                onPress={onPress}
                accessibilityRole='checkbox'
                accessibilityLabel={label}
                accessibilityState={{ checked: active }}
            >
                {gradient ? (
                    <LinearGradient
                        colors={gradient}
                        start={METALLIC_START}
                        end={METALLIC_END}
                        style={styles.chipColor}
                    />
                ) : color ? (
                    <View style={[styles.chipColor, { backgroundColor: color }]} />
                ) : null}
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
            </Pressable>
        );
    };

    return (
        <View style={[styles.root, twoPane && { flexDirection: 'row' }]}>
            <View style={twoPane ? { width: listWidth } : { flex: 1 }}>
            {/* ── Closet tab bar ──
                Clipped to its own bounds: the inactive tabs are native glass,
                which otherwise draws past the scroll view's edge, across the
                fold or under the iPhone Duo's camera strip. */}
            <View style={styles.clipRow}>
            <GlassGroup spacing={8}>
            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.closetBar}
            >
                {closets.map((c) => {
                    const active = selectedId === c._id;
                    const onPress = () => {
                        setSelectedId(c._id);
                        setEditingId(null);
                        // The detail pane belongs to the closet it came from.
                        if (c._id !== selectedId) setEditingArticle(null);
                        clearFilters();
                    };
                    const content = (
                        <>
                            <HangerIcon
                                size={12}
                                color={active ? colors.saveBtnText : colors.textSecondary}
                                decorative
                            />
                            <Text
                                style={[
                                    styles.closetTabText,
                                    active && styles.closetTabTextActive,
                                ]}
                                numberOfLines={1}
                            >
                                {c.name}
                            </Text>
                            {c.isPreferred && <Text style={styles.starBadge}>★</Text>}
                            <Text
                                style={[
                                    styles.countBadge,
                                    active && styles.countBadgeActive,
                                ]}
                            >
                                {c.articles.length}
                            </Text>
                        </>
                    );
                    const a11y = `${c.name} closet, ${c.articles.length} pieces. Hold for options.`;
                    // Active tab is a solid accent pill; inactive tabs are native
                    // glass (GlassCard) so the GlassGroup merges them on iOS 26.
                    return active ? (
                        <Pressable
                            key={c._id}
                            style={[styles.closetTab, styles.closetTabInner, styles.closetTabActive]}
                            onPress={onPress}
                            onLongPress={() => { hapticImpact(); openTabMenu(c); }}
                            delayLongPress={400}
                            accessibilityLabel={a11y}
                        >
                            {content}
                        </Pressable>
                    ) : (
                        <GlassCard key={c._id} glassStyle='clear' style={styles.closetTab}>
                            <Pressable
                                style={styles.closetTabInner}
                                onPress={onPress}
                                onLongPress={() => { hapticImpact(); openTabMenu(c); }}
                                delayLongPress={400}
                                accessibilityLabel={a11y}
                            >
                                {content}
                            </Pressable>
                        </GlassCard>
                    );
                })}
                <GlassCard glassStyle='clear' style={styles.newClosetBtn}>
                    <Pressable
                        style={styles.iconBtnFill}
                        onPress={() => (canAddCloset ? setCreating(true) : onUpgrade?.('closets'))}
                        accessibilityLabel={canAddCloset ? 'New closet' : 'New closet — requires Ojo Pro'}
                        accessibilityRole='button'
                    >
                        <PlusIcon size={18} color={colors.textSecondary} decorative />
                    </Pressable>
                </GlassCard>
            </ScrollView>
            </GlassGroup>
            </View>

            {/* ── Rename inline form ── */}
            {selected && editingId === selected._id && (
                <View style={[styles.inlineForm, { marginHorizontal: spacing.md, marginBottom: spacing.sm }]}>
                    <TextInput
                        style={styles.inlineInput}
                        value={editName}
                        autoFocus
                        onChangeText={setEditName}
                        placeholder='New name…'
                        placeholderTextColor={colors.textMuted}
                        onSubmitEditing={() => submitRename(selected._id)}
                        accessibilityLabel="New closet name"
                    />
                    <Pressable
                        style={styles.inlineOk}
                        onPress={() => submitRename(selected._id)}
                        accessibilityRole="button"
                        accessibilityLabel="Confirm rename"
                    >
                        <CheckIcon size={16} color={colors.saveBtnText} decorative />
                    </Pressable>
                    <Pressable
                        style={styles.inlineCancel}
                        onPress={() => setEditingId(null)}
                        accessibilityRole="button"
                        accessibilityLabel="Cancel rename"
                    >
                        <CloseIcon size={16} color={colors.textMuted} decorative />
                    </Pressable>
                </View>
            )}

            {/* ── Create closet form ── */}
            {creating && (
                <View style={[styles.inlineForm, { marginHorizontal: spacing.md, marginBottom: spacing.sm }]}>
                    <TextInput
                        style={styles.inlineInput}
                        value={newName}
                        autoFocus
                        onChangeText={setNewName}
                        placeholder='Closet name…'
                        placeholderTextColor={colors.textMuted}
                        onSubmitEditing={submitCreate}
                        accessibilityLabel="Closet name"
                    />
                    <Pressable
                        style={styles.inlineOk}
                        onPress={submitCreate}
                        accessibilityRole="button"
                        accessibilityLabel="Create closet"
                    >
                        <Text style={styles.inlineOkText}>Add</Text>
                    </Pressable>
                    <Pressable
                        style={styles.inlineCancel}
                        onPress={() => { setCreating(false); setNewName(''); }}
                        accessibilityRole="button"
                        accessibilityLabel="Cancel"
                    >
                        <CloseIcon size={16} color={colors.textMuted} decorative />
                    </Pressable>
                </View>
            )}

            {/* ── Content header: title + view toggle + overflow ── */}
            <View style={styles.mainHead}>
                <Text style={styles.mainTitle} numberOfLines={1}>
                    {selected?.name ?? ''}
                </Text>
                {itemLimit !== null && (
                    <Text
                        style={styles.itemCounter}
                        accessibilityLabel={`${itemCount} of ${itemLimit} free slots used`}
                    >
                        {itemCount}/{itemLimit}
                    </Text>
                )}
                <View style={styles.headerRight}>
                    {/* Single cycling view-mode button — shows the mode you'll switch TO */}
                    <GlassCard glassStyle='clear' style={styles.viewCycleBtn}>
                        <Pressable
                            style={styles.iconBtnFill}
                            onPress={() => setViewMode(viewMode === 'list' ? 'tile' : 'list')}
                            accessibilityLabel={viewMode === 'list' ? 'Switch to tile view' : 'Switch to list view'}
                            accessibilityRole='button'
                        >
                            {viewMode === 'list' ? (
                                <GridIcon size={17} color={colors.textSecondary} decorative />
                            ) : (
                                <ListIcon size={17} color={colors.textSecondary} decorative />
                            )}
                        </Pressable>
                    </GlassCard>
                    {selected && (
                        <GlassCard glassStyle='clear' style={styles.overflowBtn}>
                            <Pressable
                                style={styles.iconBtnFill}
                                onPress={() => openTabMenu(selected)}
                                accessibilityLabel='Closet options'
                                accessibilityRole='button'
                            >
                                <MoreIcon size={17} color={colors.textSecondary} decorative />
                            </Pressable>
                        </GlassCard>
                    )}
                </View>
            </View>

            {/* ── Free-tier banner: heads-up near the cap, offer at it ── */}
            {itemLimit !== null && (showItemWarning || !canAddItem) && (
                <Pressable
                    style={styles.limitBanner}
                    onPress={() => onUpgrade?.('items')}
                    accessibilityRole='button'
                    accessibilityLabel='Upgrade to Ojo Pro for unlimited pieces'
                >
                    <Text style={styles.limitBannerText}>
                        {canAddItem
                            ? `${itemLimit - itemCount} piece${itemLimit - itemCount === 1 ? '' : 's'} left on the free plan.`
                            : `You've filled all ${itemLimit} free slots. Everything you've added stays right here.`}
                    </Text>
                    {iconOnlyNav ? (
                        <SparkleIcon size={20} color={colors.textPrimary} />
                    ) : (
                        <Text style={styles.limitBannerCta}>Go Pro →</Text>
                    )}
                </Pressable>
            )}

            {/* ── Search + sort + filter row ── */}
            <View style={styles.searchBar}>
                <GlassCard glassStyle='clear' style={styles.searchInputWrap}>
                    <SearchIcon size={15} color={colors.textMuted} />
                    <TextInput
                        style={styles.searchInput}
                        placeholder='Search your closet…'
                        placeholderTextColor={colors.textMuted}
                        value={query}
                        onChangeText={setQuery}
                        accessibilityLabel="Search your closet"
                    />
                    {query ? (
                        <IconButton
                            onPress={() => setQuery('')}
                            hitSlop={8}
                            accessibilityLabel='Clear search'
                            icon={<CloseIcon size={14} color={colors.textMuted} decorative />}
                        />
                    ) : null}
                </GlassCard>
                <GlassCard
                    glassStyle='clear'
                    style={[styles.sortBtn, sortBy !== 'default' && styles.sortBtnActive]}
                >
                    <Pressable
                        style={styles.iconBtnFill}
                        onPress={openSortMenu}
                        accessibilityLabel='Sort pieces'
                        accessibilityRole='button'
                    >
                        <SortIcon
                            size={17}
                            color={sortBy !== 'default' ? colors.textPrimary : colors.textSecondary}
                            decorative
                        />
                    </Pressable>
                </GlassCard>
                <GlassCard
                    glassStyle='clear'
                    style={[styles.filterBtn, (showFilters || filterCount > 0) && styles.filterBtnActive]}
                >
                    <Pressable
                        style={styles.filterBtnInner}
                        onPress={() => setShowFilters((v) => !v)}
                        accessibilityLabel={filterCount > 0 ? `Filters, ${filterCount} active` : 'Filters'}
                        accessibilityRole='button'
                    >
                        <FilterIcon size={15} color={filterCount > 0 ? colors.textPrimary : colors.textSecondary} decorative />
                        {filterCount > 0 && (
                            <View style={styles.filterCountBadge}>
                                <Text style={styles.filterCountText}>{filterCount}</Text>
                            </View>
                        )}
                    </Pressable>
                </GlassCard>
            </View>

            {showFilters && (
                <ScrollView
                    style={styles.filterPanel}
                    contentContainerStyle={{ gap: 12, padding: spacing.md }}
                >
                    <Text style={styles.filterGroupLabel}>Cut</Text>
                    <View style={styles.chipRow}>
                        {[...ARTICLE_GENDERS].map((g) => (
                            <Chip
                                key={g}
                                label={g}
                                active={activeGenders.includes(g)}
                                onPress={() => toggle(activeGenders, setActiveGenders, g)}
                            />
                        ))}
                    </View>
                    <Text style={styles.filterGroupLabel}>Style</Text>
                    <View style={styles.chipRow}>
                        {CATEGORIES.map((c) => (
                            <Chip
                                key={c}
                                label={c}
                                active={activeCategories.includes(c)}
                                onPress={() => toggle(activeCategories, setActiveCategories, c)}
                            />
                        ))}
                    </View>
                    <Text style={styles.filterGroupLabel}>Color</Text>
                    <View style={styles.chipRow}>
                        {COLORS.map((c) => (
                            <Chip
                                key={c}
                                label={c}
                                active={activeColors.includes(c)}
                                color={CSS_COLORS[c]}
                                onPress={() => toggle(activeColors, setActiveColors, c)}
                            />
                        ))}
                    </View>
                    <Text style={styles.filterGroupLabel}>Fabric</Text>
                    <View style={styles.chipRow}>
                        {FABRICS.map((f) => (
                            <Chip
                                key={f}
                                label={f}
                                active={activeFabrics.includes(f)}
                                onPress={() => toggle(activeFabrics, setActiveFabrics, f)}
                            />
                        ))}
                    </View>
                    {hasFilters && (
                        <Pressable
                            onPress={clearFilters}
                            accessibilityRole='button'
                            accessibilityLabel='Clear all filters'
                        >
                            <Text style={styles.clearFiltersText}>Clear all filters</Text>
                        </Pressable>
                    )}
                </ScrollView>
            )}

            {/* ── TripFit discovery banner (above article list so it's always reachable) ── */}
            {onTripFit && selected && selected.articles.length > 0 && (
                <GlassCard style={styles.tripBanner}>
                    <Pressable
                        style={styles.tripBannerInner}
                        onPress={onTripFit}
                        accessibilityRole='button'
                        accessibilityLabel='Open TripFit packing planner'
                    >
                        <TripFitIcon size={42} decorative />
                        <View style={styles.tripBannerInfo}>
                            <Text style={styles.tripBannerTitle}>TripFit</Text>
                            <Text style={styles.tripBannerDesc}>
                                Pack smarter for your next trip
                            </Text>
                        </View>
                        <ChevronRightIcon size={18} color={colors.textMuted} decorative />
                    </Pressable>
                </GlassCard>
            )}

            {/* ── Article list / tile grid ──
                FlatList (not a mapped ScrollView) so only on-screen article
                images mount — large closets no longer render every thumbnail at
                once. `key={viewMode}` forces a fresh list when the column count
                changes between list (1) and tile (2). */}
            <FlatList
                key={viewMode}
                data={sortedArticles}
                keyExtractor={(a) => a._id}
                numColumns={viewMode === 'tile' ? 2 : 1}
                columnWrapperStyle={
                    viewMode === 'tile' ? { gap: spacing.sm } : undefined
                }
                extraData={detailArticle?._id}
                renderItem={({ item }) =>
                    viewMode === 'tile' ? (
                        <TileArticleCard
                            article={item}
                            tileWidth={tileWidth}
                            selected={item._id === detailArticle?._id}
                            onEdit={handleEditArticle}
                            onRemove={handleRemoveArticle}
                        />
                    ) : (
                        <SwipeableArticleCard
                            article={item}
                            selected={item._id === detailArticle?._id}
                            onEdit={handleEditArticle}
                            onRemove={handleRemoveArticle}
                        />
                    )
                }
                contentContainerStyle={[
                    {
                        padding: spacing.md,
                        gap: spacing.sm,
                        paddingBottom: tabClearance > 0 ? tabClearance : 96,
                    },
                    sortedArticles.length === 0 && { flexGrow: 1 },
                ]}
                showsVerticalScrollIndicator={false}
                initialNumToRender={10}
                maxToRenderPerBatch={10}
                windowSize={7}
                refreshControl={
                    onRefresh ? (
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={handleRefresh}
                            tintColor={colors.textSecondary as string}
                        />
                    ) : undefined
                }
                ListHeaderComponent={
                    selected && selected.articles.length > 0 ? (
                        <ProgressMeter
                            closetId={selected._id}
                            articles={selected.articles}
                            onSnap={handleSnapNext}
                        />
                    ) : undefined
                }
                ListEmptyComponent={
                    !selected || selected.articles.length === 0 ? (
                        <View style={styles.emptyState}>
                            <HangerIcon size={36} color={colors.textMuted} />
                            <Text style={styles.emptyTitle}>No pieces yet</Text>
                            <Pressable
                                style={styles.addBtn}
                                onPress={openAddChooser}
                                accessibilityRole='button'
                                accessibilityLabel='Add your first piece'
                            >
                                <Text style={styles.addBtnText}>Add your first piece</Text>
                            </Pressable>
                        </View>
                    ) : (
                        <View style={styles.emptyState}>
                            <Text style={styles.emptyTitle}>No matches</Text>
                            <Pressable
                                onPress={clearFilters}
                                accessibilityRole='button'
                                accessibilityLabel='Clear filters'
                            >
                                <Text style={styles.clearFiltersText}>Clear filters</Text>
                            </Pressable>
                        </View>
                    )
                }
            />

            {/* ── Floating action button — opens the add-article chooser ──
                In two panes the piece opens beside the list, so the list keeps
                its button. */}
            {selected && !addingManually && (twoPane || !editingArticle) && !sideRail && (
                <Pressable
                    style={styles.fab}
                    onPress={openAddChooser}
                    accessibilityLabel='Add a piece'
                    accessibilityRole='button'
                >
                    <PlusIcon size={24} color={colors.saveBtnText} decorative />
                </Pressable>
            )}

            </View>

            {twoPane ? (
                <View style={{ flex: 1, paddingRight: rightInset }}>
                    {!detailArticle && !addingManually && (
                        <PanePlaceholder message='Add a piece and it opens here.' />
                    )}
                    {detailArticle && !addingManually && (
                        <ArticleModal
                            // A fresh form per piece, so switching never shows
                            // the last piece's unsaved values.
                            key={detailArticle._id}
                            inline={twoPane}
                            closetId={selected._id}
                            onClose={() => setEditingArticle(null)}
                            initialData={detailArticle}
                            onDelete={async () => {
                                await onRemoveArticle(selected._id, detailArticle._id);
                                setEditingArticle(null);
                            }}
                            onSubmit={async (data) => {
                                await onEditArticle(selected._id, detailArticle._id, data);
                                setEditingArticle(null);
                            }}
                        />
                    )}
        
                    {addingManually && selected && (
                        <ArticleModal
                            inline={twoPane}
                            closetId={selected._id}
                            onClose={() => setAddingManually(false)}
                            onSubmit={async (data) => {
                                await onAddArticle(selected._id, data);
                                setAddingManually(false);
                            }}
                        />
                    )}
                </View>
            ) : (
                <>
                {editingArticle && (
                    <ArticleModal
                        inline={twoPane}
                        closetId={selected._id}
                        onClose={() => setEditingArticle(null)}
                        initialData={editingArticle}
                        onDelete={async () => {
                            await onRemoveArticle(selected._id, editingArticle._id);
                            setEditingArticle(null);
                        }}
                        onSubmit={async (data) => {
                            await onEditArticle(selected._id, editingArticle._id, data);
                            setEditingArticle(null);
                        }}
                    />
                )}
    
                {addingManually && selected && (
                    <ArticleModal
                        inline={twoPane}
                        closetId={selected._id}
                        onClose={() => setAddingManually(false)}
                        onSubmit={async (data) => {
                            await onAddArticle(selected._id, data);
                            setAddingManually(false);
                        }}
                    />
                )}
                </>
            )}
        </View>
    );
};

export default ClosetView;
