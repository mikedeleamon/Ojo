/**
 * WearPicker — "What did you wear?", opened by Home's "Wore something else"
 * links. Ojo's pick is filled in; tap a piece to swap it for another from the
 * closet, clear it, or snap it with the camera. A snapped piece joins the
 * closet and drops into its row. "Log this outfit" ends on the same "Logged
 * for today" panel as "Wore this today", replacing the day's entry.
 *
 * Bookkeeping (rows, where a piece goes, what counts as an outfit) lives in
 * lib/wearPicker.ts.
 */

import { memo, useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View, Text, Pressable, DragDismissSheet, SheetDragArea } from '../primitives';
import GarmentSilhouette, { hasSilhouette } from '../GarmentSilhouette';
import { HangerIcon } from '../shared/HangerIcon';
import { usePaneOverlay } from '../../hooks/usePaneOverlay';
import { useTheme } from '../../theme/ThemeContext';
import { fonts, fontSizes, radius, spacing, type ColorTokens } from '../../theme/tokens';
import { CSS_COLORS } from './constants';
import { articleDisplayName, type ClothingArticle } from '../../types';
import {
    choicesFor,
    hasDresses,
    isLoggable,
    pickerRows,
    placeArticle,
    setAccessory,
    setRole,
    type PickerRow,
    type WearDraft,
} from '../../lib/wearPicker';

interface Props {
    visible: boolean;
    draft: WearDraft;
    /** The preferred closet's pieces, to swap from. */
    articles: readonly ClothingArticle[];
    /** Pieces snapped from this picker, tagged "New". */
    newIds: ReadonlySet<string>;
    /** Ojo has outfits to go back to (not the empty-closet card). */
    canUseOjo: boolean;
    /** What the picker opened with: Ojo's pick, what was logged, or nothing. */
    filledWith: 'ojo' | 'logged' | 'none';
    /** "15 of 40 free pieces", or null when uncapped. */
    capLabel: string | null;
    onChange: (draft: WearDraft) => void;
    /** Opens the camera; `hint` is the line over the viewfinder. */
    onSnap: (hint: string) => void;
    onUseOjo: () => void;
    onLog: () => void;
    onClose: () => void;
}

const Thumb = ({ article, colors, size = 48 }: { article: ClothingArticle | null; colors: ColorTokens; size?: number }) => (
    <View
        style={[
            styles.thumb,
            { width: size, height: size, backgroundColor: colors.glassBg, borderColor: colors.glassBorder },
            !article && styles.thumbEmpty,
        ]}
    >
        {!article ? null : article.imageUrl ? (
            <Image source={{ uri: article.imageUrl }} style={StyleSheet.absoluteFill} resizeMode='cover' />
        ) : hasSilhouette(article.clothingType) ? (
            <GarmentSilhouette clothingType={article.clothingType} size={size * 0.5} />
        ) : (
            <HangerIcon size={size * 0.4} color={colors.textMuted} />
        )}
        {article?.color && CSS_COLORS[article.color] ? (
            <View style={[styles.dot, { backgroundColor: CSS_COLORS[article.color] }]} />
        ) : null}
    </View>
);

function WearPicker({
    visible, draft, articles, newIds, canUseOjo, filledWith, capLabel,
    onChange, onSnap, onUseOjo, onLog, onClose,
}: Props) {
    const { colors } = useTheme();
    const overlay = usePaneOverlay();
    const insets = useSafeAreaInsets();
    const [open, setOpen] = useState<string | null>(null);
    const dresses = useMemo(() => hasDresses(articles), [articles]);
    const rows = useMemo(() => pickerRows(draft, { hasDresses: dresses }), [draft, dresses]);
    const loggable = isLoggable(draft);

    const choose = (row: PickerRow, article: ClothingArticle | null) => {
        if (row.adding) {
            if (article) onChange(placeArticle(draft, article));
        } else if (row.role === 'accessory') {
            if (row.article) onChange(setAccessory(draft, row.article, article));
        } else {
            onChange(article ? placeArticle(draft, article) : setRole(draft, row.role, null));
        }
        setOpen(null);
    };

    return (
        <DragDismissSheet
            visible={visible}
            onClose={onClose}
            backdropStyle={styles.backdrop}
            sheetStyle={[
                styles.sheet,
                { backgroundColor: colors.bgDefault, borderColor: colors.glassBorder, paddingBottom: insets.bottom + spacing.sm },
                overlay,
            ]}
        >
                {/* Pull down from here to close; the list below scrolls. */}
                <SheetDragArea style={styles.head}>
                    <View style={[styles.grabber, { backgroundColor: colors.glassBorder }]} />
                    <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole='header'>
                        What did you wear?
                    </Text>
                    <Text style={[styles.sub, { color: colors.textSecondary }]}>
                        {filledWith === 'ojo'
                            ? 'Ojo’s pick is filled in. Tap a piece to change it.'
                            : filledWith === 'logged'
                                ? 'What you logged is filled in. Tap a piece to change it.'
                                : 'Pick what you’re wearing, or snap the pieces Ojo hasn’t seen.'}
                    </Text>
                </SheetDragArea>

                <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps='handled'>
                    {rows.map((row) => {
                        const expanded = open === row.key;
                        // An accessory row offers the ones not already worn (itself aside).
                        const choices = choicesFor(
                            row.role,
                            articles,
                            draft.accessories.filter((a) => a._id !== row.article?._id),
                        );
                        const isNew = !!row.article && newIds.has(row.article._id);
                        return (
                            <View
                                key={row.key}
                                style={[
                                    styles.row,
                                    { borderColor: isNew ? colors.successBorder : colors.glassBorder, backgroundColor: colors.glassBg },
                                ]}
                            >
                                <Pressable
                                    style={styles.rowMain}
                                    onPress={() => setOpen(expanded ? null : row.key)}
                                    accessibilityRole='button'
                                    accessibilityState={{ expanded }}
                                    accessibilityLabel={
                                        row.article
                                            ? `${row.label}: ${articleDisplayName(row.article)}. Tap to change.`
                                            : `${row.label}: none. Tap to add one.`
                                    }
                                >
                                    <Thumb article={row.article} colors={colors} />
                                    <View style={styles.rowText}>
                                        <Text style={[styles.label, { color: colors.textMuted }]}>{row.label}</Text>
                                        <Text
                                            style={[styles.name, { color: row.article ? colors.textPrimary : colors.textMuted }]}
                                            numberOfLines={1}
                                        >
                                            {row.article ? articleDisplayName(row.article) : 'Add one'}
                                        </Text>
                                        {isNew ? (
                                            <Text style={[styles.newLine, { color: colors.successText }]}>
                                                New · added to your closet
                                            </Text>
                                        ) : null}
                                    </View>
                                    <Text style={[styles.change, { color: colors.textSecondary }]}>
                                        {expanded ? 'Done' : row.article ? 'Change' : 'Add'}
                                    </Text>
                                </Pressable>

                                {expanded ? (
                                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choices}>
                                        <Pressable
                                            onPress={() => { setOpen(null); onSnap(row.snapHint); }}
                                            style={[styles.choice, styles.snapChoice, { borderColor: colors.textSecondary }]}
                                            accessibilityRole='button'
                                            accessibilityLabel={row.snapHint}
                                        >
                                            <Text style={[styles.snapPlus, { color: colors.textPrimary }]}>+</Text>
                                            <Text style={[styles.choiceText, { color: colors.textPrimary }]}>Snap</Text>
                                        </Pressable>
                                        {row.adding ? null : <Pressable
                                            onPress={() => choose(row, null)}
                                            style={[styles.choice, { borderColor: !row.article ? colors.textPrimary : colors.glassBorder }]}
                                            accessibilityRole='button'
                                            accessibilityLabel={`No ${row.label.toLowerCase()}`}
                                            accessibilityState={{ selected: !row.article }}
                                        >
                                            <Text style={[styles.choiceText, { color: colors.textSecondary }]}>None</Text>
                                        </Pressable>}
                                        {choices.map((a) => {
                                            const selected = row.article?._id === a._id;
                                            return (
                                                <Pressable
                                                    key={a._id}
                                                    onPress={() => choose(row, a)}
                                                    style={[styles.pieceChoice, { borderColor: selected ? colors.textPrimary : 'transparent' }]}
                                                    accessibilityRole='button'
                                                    accessibilityLabel={articleDisplayName(a)}
                                                    accessibilityState={{ selected }}
                                                >
                                                    <Thumb article={a} colors={colors} size={56} />
                                                </Pressable>
                                            );
                                        })}
                                    </ScrollView>
                                ) : null}
                            </View>
                        );
                    })}

                    <Pressable
                        onPress={() => onSnap('Snap a piece you’re wearing')}
                        style={({ pressed }) => [
                            styles.snapAny,
                            { borderColor: colors.glassBorder, backgroundColor: pressed ? colors.glassBgStrong : 'transparent' },
                        ]}
                        accessibilityRole='button'
                        accessibilityLabel='Snap a piece Ojo hasn’t seen'
                    >
                        <Text style={[styles.snapAnyText, { color: colors.textPrimary }]}>+  Snap a piece Ojo hasn’t seen</Text>
                    </Pressable>

                    {canUseOjo ? (
                        <Pressable onPress={onUseOjo} style={styles.link} accessibilityRole='button' accessibilityLabel='Pick one of Ojo’s outfits instead'>
                            <Text style={[styles.linkText, { color: colors.textSecondary }]}>Pick one of Ojo’s outfits instead</Text>
                        </Pressable>
                    ) : null}
                </ScrollView>

                <View style={styles.footer}>
                    {capLabel ? <Text style={[styles.cap, { color: colors.textMuted }]}>{capLabel}</Text> : null}
                    <Pressable
                        onPress={onLog}
                        disabled={!loggable}
                        style={[styles.logBtn, { backgroundColor: colors.saveBtnBg }, !loggable && { opacity: 0.45 }]}
                        accessibilityRole='button'
                        accessibilityLabel='Log this outfit'
                        accessibilityState={{ disabled: !loggable }}
                        accessibilityHint={loggable ? undefined : 'Pick a top and a bottom, or a dress'}
                    >
                        <Text style={[styles.logText, { color: colors.saveBtnText }]}>
                            {loggable ? 'Log this outfit' : 'Pick a top and a bottom, or a dress'}
                        </Text>
                    </Pressable>
                </View>
        </DragDismissSheet>
    );
}

export default memo(WearPicker);

const styles = StyleSheet.create({
    backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.4)' },
    sheet: {
        position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '88%',
        borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
        borderWidth: StyleSheet.hairlineWidth,
        paddingTop: spacing.xsPlus, paddingHorizontal: spacing.md, gap: spacing.xs,
    },
    head: { gap: spacing.xs },
    grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: spacing.xs },
    title: { fontFamily: fonts.display, fontSize: fontSizes.xl },
    sub: { fontFamily: fonts.body, fontSize: fontSizes.sm, marginBottom: spacing.xs },
    list: { gap: spacing.xsPlus, paddingBottom: spacing.sm },
    row: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
    rowMain: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.xsPlus },
    rowText: { flex: 1, gap: 1, minWidth: 0 },
    label: { fontFamily: fonts.bodySemiBold, fontSize: fontSizes.xs, letterSpacing: 0.8, textTransform: 'uppercase' },
    name: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.base },
    newLine: { fontFamily: fonts.body, fontSize: fontSizes.xs },
    change: { fontFamily: fonts.body, fontSize: fontSizes.xs },
    thumb: {
        borderRadius: radius.sm, overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
        borderWidth: StyleSheet.hairlineWidth,
    },
    thumbEmpty: { borderStyle: 'dashed', backgroundColor: 'transparent' },
    dot: { position: 'absolute', right: 4, bottom: 4, width: 9, height: 9, borderRadius: 4.5, borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)' },
    choices: { gap: spacing.xs, paddingHorizontal: spacing.xsPlus, paddingBottom: spacing.xsPlus, alignItems: 'center' },
    choice: {
        height: 60, minWidth: 60, paddingHorizontal: 10, borderRadius: radius.sm,
        borderWidth: 1, alignItems: 'center', justifyContent: 'center',
    },
    snapChoice: { borderStyle: 'dashed' },
    snapPlus: { fontFamily: fonts.bodyMedium, fontSize: 18, lineHeight: 20 },
    choiceText: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.xs },
    pieceChoice: { borderRadius: radius.sm + 2, borderWidth: 2, padding: 0 },
    snapAny: {
        paddingVertical: 12, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', alignItems: 'center',
        marginTop: spacing.xs,
    },
    snapAnyText: { fontFamily: fonts.bodyMedium, fontSize: fontSizes.sm },
    link: { alignSelf: 'center', paddingVertical: spacing.xsPlus },
    linkText: { fontFamily: fonts.body, fontSize: fontSizes.sm, textDecorationLine: 'underline' },
    footer: { gap: spacing.xs, paddingTop: spacing.xs },
    cap: { fontFamily: fonts.body, fontSize: fontSizes.xs, textAlign: 'center' },
    logBtn: { paddingVertical: 14, borderRadius: radius.pill, alignItems: 'center' },
    logText: { fontFamily: fonts.bodySemiBold, fontSize: fontSizes.base },
});
