import { StyleSheet } from 'react-native';
import {
    ColorTokens,
    fonts,
    fontSizes,
    fontWeights,
    spacing,
    radius,
} from '../../theme/tokens';
import { CARD_WIDTH, CARD_HEIGHT } from '../ShareCard/ShareCardFrame.styles';

/** Mini story card in the "Logged for today" share row: 360pt card → 44pt wide. */
const SHARE_THUMB_SCALE = 44 / CARD_WIDTH;

export const makeStyles = (colors: ColorTokens) => StyleSheet.create({
    root: { gap: spacing.sm },
    // Uniform rhythm for the generated-suggestion panel (occasion chips through
    // "Wore this today") — every section lands on the same gap regardless of
    // which optional blocks (gap card, breakdown, notes, layering) render that
    // day, instead of each one carrying its own ad-hoc margin.
    panelContent: { gap: spacing.sm },
    // Cross-fade: the inactive panel is pulled out of flow so only the active
    // panel drives the container's height (no per-frame height animation).
    crossfadeInactive: { position: 'absolute', top: 0, left: 0, right: 0 },
    // Space-reserving box shown while the first outfit generation runs off-thread.
    generatingBox: { minHeight: 220, alignItems: 'center', justifyContent: 'center' },
    sectionLabel: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textMuted,
        fontWeight: fontWeights.medium,
        textTransform: 'uppercase',
        letterSpacing: 1,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    preferredBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 5,
        paddingHorizontal: 10,
        backgroundColor: colors.glassBg,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: colors.glassBorder,
    },
    preferredBadgeText: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textSecondary,
    },
    scoreBadgeRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    scoreBadge: {
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: radius.pill,
        borderWidth: 1,
    },
    scoreBadgeText: {
        fontFamily: fonts.body,
        fontSize: fontSizes.sm,
        fontWeight: fontWeights.semibold,
    },
    shareBtn: {
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: 'transparent',
    },
    shareBtnText: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        fontWeight: fontWeights.medium,
    },
    overflowBtn: {
        width: 28,
        height: 28,
        borderRadius: 8,
        backgroundColor: colors.glassBg,
        borderWidth: 1,
        borderColor: colors.glassBorder,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pagerCard: {
        gap: spacing.sm,
    },
    pagerCardArticles: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: spacing.sm,
        padding: spacing.sm,
        backgroundColor: colors.glassBg,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.glassBorder,
    },
    pagerCardFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 2,
    },
    pagerSubtitle: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textMuted,
        fontStyle: 'italic',
    },
    dots: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 2,
    },
    dot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: colors.glassBorder,
    },
    dotActive: {
        width: 18,
        height: 6,
        borderRadius: 3,
        backgroundColor: colors.textPrimary,
    },
    // Headline + why-text read as one title/caption unit (proximity), so they
    // get a tight internal gap — the panel's rhythm (spacing.sm) applies around
    // the pair, not between them.
    headlineGroup: { gap: 2 },
    headline: {
        fontFamily: fonts.body,
        fontSize: fontSizes.sm,
        color: colors.textSecondary,
        lineHeight: fontSizes.sm * 1.5,
    },
    whyText: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        fontStyle: 'italic',
        color: colors.textMuted,
        lineHeight: fontSizes.xs * 1.5,
    },
    dotsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: spacing.sm,
    },
    resetLink: { paddingVertical: 2, paddingHorizontal: 4 },
    swapHint: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textMuted,
    },
    resetLinkText: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textSecondary,
        textDecorationLine: 'underline',
    },
    articleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    // The tappable part of a piece (photo + label): long-press to swap it.
    articleSwapArea: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xsPlus },
    articleCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.xsPlus,
        backgroundColor: colors.glassBg,
        borderRadius: radius.sm,
        padding: spacing.xsPlus,
        flex: 1,
        minWidth: 140,
    },
    articleImg: {
        width: 44,
        height: 44,
        borderRadius: 8,
        backgroundColor: colors.glassBg,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    articleImgFill: { width: 44, height: 44 },
    colorDot: {
        position: 'absolute',
        bottom: 2,
        right: 2,
        width: 8,
        height: 8,
        borderRadius: 4,
        borderWidth: 1,
        borderColor: 'rgba(0,0,0,0.2)',
    },
    // A badge on the photo's top-left corner rather than a slot at the end of
    // the row. In the row it took ~27 pt of a 141 pt card on a 6.3" iPhone,
    // leaving the text 46 pt, so "OUTERWEAR" wrapped mid-word. Absolute
    // children don't take part in the row, so the text gets that width back.
    // The tap target stays ~44 pt through hitSlop on the Pressable.
    articleRemoveBtn: {
        position: 'absolute',
        top: 2,
        left: 2,
        width: 20,
        height: 20,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(15, 23, 42, 0.82)',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: 'rgba(255, 255, 255, 0.35)',
    },
    articleRemoveText: {
        fontSize: 10,
        lineHeight: 12,
        color: '#FFFFFF',
    },
    articleLabel: { flex: 1, gap: 2 },
    roleLabel: {
        fontFamily: fonts.body,
        fontSize: 10,
        color: colors.textLabel,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
    },
    articleName: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textPrimary,
        fontWeight: fontWeights.medium,
    },
    articleMeta: {
        fontFamily: fonts.body,
        fontSize: 10,
        color: colors.textLabel,
    },
    breakdownToggle: { paddingVertical: 6, alignSelf: 'flex-start' },
    breakdownToggleText: {
        fontFamily: fonts.body,
        fontSize: fontSizes.base,
        color: colors.textSecondary,
        textDecorationLine: 'underline',
    },
    breakdownRow: { gap: 6 },
    breakdownItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    breakdownLabel: {
        fontFamily: fonts.body,
        fontSize: 10,
        color: colors.textMuted,
        width: 46,
    },
    breakdownBarBg: {
        flex: 1,
        height: 4,
        backgroundColor: colors.glassBg,
        borderRadius: 2,
        overflow: 'hidden',
    },
    breakdownBarFill: {
        height: 4,
        backgroundColor: colors.textSecondary,
        borderRadius: 2,
    },
    breakdownValue: {
        fontFamily: fonts.body,
        fontSize: 10,
        color: colors.textMuted,
        width: 24,
        textAlign: 'right',
    },
    notesList: { gap: 4 },
    note: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textSecondary,
        lineHeight: fontSizes.xs * 1.5,
    },
    woreThisBtn: {
        // Extra weight before the commit action: panelContent's gap (spacing.sm)
        // plus this margin totals spacing.md (20) above the button, vs. the
        // uniform spacing.sm between every other section.
        marginTop: spacing.xsPlus,
        paddingVertical: 14, // ~44pt tall — meets the minimum tap-target size
        paddingHorizontal: spacing.md,
        borderRadius: radius.sm,
        alignItems: 'center' as const,
        justifyContent: 'center' as const,
        backgroundColor: colors.saveBtnBg,
    },
    woreThisText: {
        fontFamily: fonts.body,
        fontSize: fontSizes.sm,
        fontWeight: fontWeights.semibold,
        color: colors.saveBtnText,
    },
    confirmCard: {
        gap: spacing.sm,
        padding: spacing.sm,
        backgroundColor: 'rgba(52,211,153,0.06)',
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: 'rgba(52,211,153,0.25)',
    },
    confirmTitle: {
        fontFamily: fonts.display,
        fontSize: fontSizes.lg,
        color: colors.successText,
        textAlign: 'center' as const,
    },
    confirmStats: {
        flexDirection: 'row' as const,
        justifyContent: 'space-around' as const,
        paddingTop: spacing.xs,
    },
    confirmStat: {
        alignItems: 'center' as const,
        gap: 2,
    },
    confirmStatValue: {
        fontFamily: fonts.display,
        fontSize: fontSizes.xl,
        color: colors.textPrimary,
        fontWeight: fontWeights.bold,
    },
    confirmStatLabel: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textMuted,
    },
    // Share row at the foot of the "Logged for today" card: a hairline divider,
    // then a mini story card, two lines of copy and the share glyph.
    confirmShareRow: {
        flexDirection: 'row' as const,
        alignItems: 'center' as const,
        gap: spacing.sm,
        marginTop: spacing.xs,
        paddingTop: spacing.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: colors.glassBorder,
    },
    // Outer box is the scaled size; it clips the full-size card inside.
    confirmShareThumb: {
        width: CARD_WIDTH * SHARE_THUMB_SCALE,
        height: CARD_HEIGHT * SHARE_THUMB_SCALE,
        borderRadius: 6,
        overflow: 'hidden' as const,
        borderWidth: 1,
        borderColor: colors.glassBorder,
    },
    // Must carry the card's real size: the transform pivots about its own box
    // (same trick as ShareToInstagramSheet's preview).
    confirmShareThumbInner: {
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        transform: [{ scale: SHARE_THUMB_SCALE }],
        transformOrigin: 'top left',
    },
    confirmShareCopy: {
        flex: 1,
        gap: 2,
    },
    confirmShareTitle: {
        fontFamily: fonts.bodySemiBold,
        fontSize: fontSizes.base,
        color: colors.textPrimary,
    },
    confirmShareSub: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textSecondary,
    },
    confirmMoment: { marginTop: spacing.sm },
    woreElseBtn: {
        flexDirection: 'row' as const,
        alignItems: 'center' as const,
        justifyContent: 'center' as const,
        alignSelf: 'center' as const,
        gap: 7,
        paddingVertical: 10,
        paddingHorizontal: 14,
    },
    woreElseText: {
        fontFamily: fonts.bodyMedium,
        fontSize: fontSizes.sm,
        color: colors.textPrimary,
    },
    confirmAdded: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.successText,
        textAlign: 'center' as const,
    },
    confirmUndo: {
        alignSelf: 'center' as const,
        paddingVertical: 6,
        paddingHorizontal: 12,
    },
    confirmUndoText: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textSecondary,
        textDecorationLine: 'underline' as const,
    },
    // ── Generic suggestion (empty/sparse closet) ─────────────────────────────
    // Visually quieter than the real outfit card on purpose: this is advice,
    // not the user's wardrobe, and it should read as a placeholder that wants
    // replacing rather than as the finished product.
    genericCard: {
        gap: spacing.xs,
        padding: spacing.md,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.glassBorder,
        backgroundColor: colors.glassBg,
    },
    genericLabel: {
        fontFamily: fonts.body,
        fontSize: 10,
        letterSpacing: 0.09 * 10,
        textTransform: 'uppercase' as const,
        color: colors.textMuted,
    },
    genericTitle: {
        fontFamily: fonts.display,
        fontSize: fontSizes.lg,
        color: colors.textPrimary,
    },
    genericHeadline: {
        fontFamily: fonts.body,
        fontSize: fontSizes.base,
        fontWeight: fontWeights.semibold,
        color: colors.textPrimary,
        marginTop: spacing.xs,
    },
    genericBody: {
        fontFamily: fonts.body,
        fontSize: fontSizes.sm,
        color: colors.textSecondary,
        lineHeight: fontSizes.sm * 1.6,
    },
    genericTimeline: {
        gap: 6,
        marginTop: spacing.xs,
        paddingLeft: spacing.xs,
        borderLeftWidth: 1,
        borderLeftColor: colors.glassBorder,
    },
    // The step's words on the left, its hour's feels-like and gusts on the right.
    genericTimelineStep: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    genericTimelineRow: { gap: 1, flex: 1 },
    genericTimelineTime: {
        fontFamily: fonts.body,
        fontSize: 10,
        letterSpacing: 0.06 * 10,
        textTransform: 'uppercase' as const,
        color: colors.textMuted,
    },
    genericTimelineAction: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textSecondary,
        lineHeight: fontSizes.xs * 1.5,
    },
    genericNote: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textMuted,
        lineHeight: fontSizes.xs * 1.5,
        marginTop: spacing.xs,
    },
    ctaBtn: {
        // No marginTop — EmptyState's own container already gaps (spacing.sm)
        // before the action slot; an added margin here just double-counted it.
        paddingVertical: 14, // ~44pt tall — meets the minimum tap-target size
        paddingHorizontal: spacing.md,
        backgroundColor: colors.saveBtnBg,
        borderRadius: radius.sm,
        alignItems: 'center',
    },
    ctaBtnText: {
        fontFamily: fonts.body,
        fontSize: fontSizes.sm,
        fontWeight: fontWeights.semibold,
        color: colors.saveBtnText,
    },
    // No marginTop — root's own gap (spacing.sm) already separates this from
    // the EmptyState above it.
    closetPicker: { gap: 8 },
    closetPickBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        padding: spacing.sm,
        backgroundColor: colors.glassBg,
        borderRadius: radius.sm,
        borderWidth: 1,
        borderColor: colors.glassBorder,
    },
    closetPickName: {
        flex: 1,
        fontFamily: fonts.body,
        fontSize: fontSizes.base,
        color: colors.textPrimary,
    },
    closetPickCount: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textMuted,
    },
    // Missing-piece card: tinted glass like the rest of the panel, white text,
    // and the white pill the app uses for its main action.
    gapCard: {
        backgroundColor: colors.glassBg,
        borderRadius: radius.sm,
        borderWidth: 1,
        borderColor: colors.glassBorder,
        padding: spacing.md,
        gap: spacing.xsPlus,
    },
    gapDismiss: {
        position: 'absolute',
        top: 10,
        right: 12,
        zIndex: 1,
    },
    gapDismissText: {
        fontSize: 12,
        color: colors.textMuted,
    },
    gapEyebrow: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        fontWeight: fontWeights.semibold,
        letterSpacing: 0.8,
        textTransform: 'uppercase',
        color: colors.textMuted,
    },
    gapTitle: {
        fontFamily: fonts.display,
        fontSize: fontSizes.lg,
        color: colors.textPrimary,
        paddingRight: 20,
    },
    gapMessage: {
        fontFamily: fonts.body,
        fontSize: fontSizes.sm,
        color: colors.textSecondary,
        lineHeight: fontSizes.sm * 1.45,
        paddingRight: 20,
    },
    gapSnap: {
        marginTop: spacing.xs,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 12,
        borderRadius: radius.pill,
        backgroundColor: colors.saveBtnBg,
    },
    gapSnapText: {
        fontFamily: fonts.body,
        fontSize: fontSizes.base,
        fontWeight: fontWeights.semibold,
        color: colors.saveBtnText,
    },
    gapNoLink: {
        alignSelf: 'center',
        paddingVertical: 6,
    },
    gapNoText: {
        fontFamily: fonts.body,
        fontSize: fontSizes.sm,
        color: colors.textSecondary,
    },
    gapShopLink: {
        alignSelf: 'flex-start',
        paddingVertical: 4,
    },
    gapShopText: {
        fontFamily: fonts.body,
        fontSize: fontSizes.sm,
        fontWeight: fontWeights.medium,
        color: colors.textPrimary,
    },
});

export const makeLayerStyles = (colors: ColorTokens) => StyleSheet.create({
    root: {
        gap: 8,
        paddingTop: 4,
        borderTopWidth: 1,
        borderTopColor: colors.glassBorder,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    title: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textMuted,
        textTransform: 'uppercase',
        letterSpacing: 1,
        fontWeight: fontWeights.medium,
    },
    confidencePip: {
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: radius.pill,
        borderWidth: 1,
    },
    confidenceText: {
        fontFamily: fonts.body,
        fontSize: 10,
        fontWeight: fontWeights.semibold,
    },
    layerStack: {
        gap: 4,
        paddingVertical: 4,
        paddingHorizontal: 10,
        backgroundColor: colors.glassBg,
        borderRadius: radius.sm,
        borderWidth: 1,
        borderColor: colors.glassBorder,
    },
    layerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    layerTierLabel: {
        fontFamily: fonts.body,
        fontSize: 10,
        color: colors.textLabel,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        width: 36,
    },
    layerRowDivider: {
        width: 1,
        height: 10,
        backgroundColor: colors.glassBorder,
    },
    layerDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        borderWidth: 1,
        borderColor: 'rgba(0,0,0,0.2)',
    },
    layerName: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textPrimary,
        flex: 1,
    },
    layerFabric: {
        fontFamily: fonts.body,
        fontSize: 10,
        color: colors.textLabel,
    },
    recommendation: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textSecondary,
        lineHeight: fontSizes.xs * 1.6,
    },
    timeline: { gap: 5, marginTop: 2 },
    timelineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    timelineTime: {
        fontFamily: fonts.body,
        fontSize: 10,
        color: colors.textLabel,
        width: 68,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
    },
    timelineDivider: {
        width: 1,
        height: 10,
        backgroundColor: colors.glassBorder,
    },
    timelineAction: {
        fontFamily: fonts.body,
        fontSize: fontSizes.xs,
        color: colors.textSecondary,
        flex: 1,
    },
});
