/**
 * TypePicker — choosing a clothing type. Shared by the add form, the camera's
 * quick add and the batch review.
 *
 *   TypePickerField  every type, grouped (in the form)
 *   TypePickerSheet  the same list in a bottom sheet ("More")
 *   GuessChips       Ojo's three guesses as buttons, plus More
 */

import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { fonts, fontSizes, fontWeights, radius, spacing } from '../../theme/tokens';
import { usePaneOverlay } from '../../hooks/usePaneOverlay';
import { DragDismissSheet, SheetDragArea } from '../primitives/DragDismissSheet';
import { TYPE_GROUPS } from './detection';
import { makeSt } from './ArticleModal.styles';

const TypeGroups = ({
    value,
    onChange,
    roomy = false,
}: {
    value: string;
    onChange: (type: string) => void;
    /** Full-height tap targets, for the sheet. */
    roomy?: boolean;
}) => {
    const { colors } = useTheme();
    const st = useMemo(() => makeSt(colors), [colors]);
    return (
        <View style={st.typeGroups}>
            {TYPE_GROUPS.map((group) => (
                <View
                    key={group.label}
                    style={st.typeGroup}
                >
                    <Text style={st.typeGroupLabel}>{group.label}</Text>
                    <View style={st.chipGrid}>
                        {group.types.map((type) => (
                            <Pressable
                                key={type}
                                style={[
                                    st.chip,
                                    roomy && styles.roomyChip,
                                    value === type && st.chipActive,
                                ]}
                                onPress={() => onChange(type)}
                                accessibilityRole='radio'
                                accessibilityLabel={type}
                                accessibilityState={{
                                    selected: value === type,
                                }}
                            >
                                <Text
                                    style={[
                                        st.chipText,
                                        value === type && st.chipTextActive,
                                    ]}
                                >
                                    {type}
                                </Text>
                            </Pressable>
                        ))}
                    </View>
                </View>
            ))}
        </View>
    );
};

// Grouped visual type picker — replaces the flat 26-item ActionSheet.
// Cross-platform (no ActionSheetIOS), always visible, one tap to select.
// Tapping the active type again does nothing — a type must always be set.
export const TypePickerField = ({
    value,
    onChange,
}: {
    value: string;
    onChange: (type: string) => void;
}) => {
    const { colors } = useTheme();
    const st = useMemo(() => makeSt(colors), [colors]);
    return (
        <View style={st.field}>
            <Text style={st.label}>
                Type <Text style={st.required}>*</Text>
            </Text>
            <TypeGroups
                value={value}
                onChange={(type) => {
                    if (value !== type) onChange(type);
                }}
            />
        </View>
    );
};

/** Every type in a bottom sheet, for when none of Ojo's guesses fit. */
export const TypePickerSheet = ({
    visible,
    value,
    onPick,
    onClose,
}: {
    visible: boolean;
    value: string;
    onPick: (type: string) => void;
    onClose: () => void;
}) => {
    const { colors } = useTheme();
    const overlay = usePaneOverlay();
    return (
        <DragDismissSheet
            visible={visible}
            onClose={onClose}
            backdropStyle={styles.backdrop}
            sheetStyle={[
                styles.sheet,
                { backgroundColor: colors.bgDefault, borderColor: colors.glassBorder },
                overlay,
            ]}
        >
            {/* Pull down from here to close; the list scrolls. */}
            <SheetDragArea style={styles.head}>
                <View style={[styles.grabber, { backgroundColor: colors.glassBorder }]} />
                <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole='header'>
                    What is it?
                </Text>
            </SheetDragArea>
            <ScrollView contentContainerStyle={styles.list}>
                <TypeGroups value={value} onChange={onPick} roomy />
            </ScrollView>
        </DragDismissSheet>
    );
};

/**
 * Ojo's guesses for a piece it isn't sure of, one tap each. `selected` is the
 * answer the form holds (solid); `lead` is the guess a skipped piece keeps
 * (a little brighter).
 */
export const GuessChips = ({
    types,
    selected,
    lead,
    label,
    disabled = false,
    onPick,
    onMore,
}: {
    types: string[];
    selected?: string;
    lead?: string;
    /** What the choice is about, for VoiceOver. */
    label: string;
    disabled?: boolean;
    onPick: (type: string) => void;
    onMore: () => void;
}) => {
    const { colors } = useTheme();
    return (
        <View style={styles.guesses}>
            {types.map((type) => {
                const on = type === selected;
                return (
                    <Pressable
                        key={type}
                        style={({ pressed }) => [
                            styles.guess,
                            {
                                backgroundColor: on
                                    ? colors.saveBtnBg
                                    : type === lead ? colors.glassBgStrong : colors.glassBg,
                                borderColor: on
                                    ? colors.saveBtnBg
                                    : type === lead ? colors.textMuted : colors.glassBorder,
                            },
                            pressed && styles.pressed,
                        ]}
                        onPress={() => onPick(type)}
                        disabled={disabled}
                        accessibilityRole='button'
                        accessibilityLabel={`${type}, ${label}`}
                        accessibilityState={{ selected: on, disabled }}
                    >
                        <Text
                            style={[
                                styles.guessText,
                                { color: on ? colors.saveBtnText : colors.textPrimary },
                                on && { fontWeight: fontWeights.semibold },
                            ]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                        >
                            {type}
                        </Text>
                    </Pressable>
                );
            })}
            <Pressable
                style={({ pressed }) => [styles.more, pressed && styles.pressed]}
                onPress={onMore}
                disabled={disabled}
                accessibilityRole='button'
                accessibilityLabel={`Pick another type, ${label}`}
            >
                <Text style={[styles.moreText, { color: colors.textSecondary }]}>More</Text>
            </Pressable>
        </View>
    );
};

const styles = StyleSheet.create({
    backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.4)' },
    sheet: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        maxHeight: '75%',
        borderTopLeftRadius: radius.lg,
        borderTopRightRadius: radius.lg,
        borderWidth: StyleSheet.hairlineWidth,
        paddingTop: spacing.xsPlus,
        paddingHorizontal: spacing.md,
        gap: spacing.sm,
    },
    head: { gap: spacing.sm },
    grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: spacing.xs },
    title: { fontFamily: fonts.display, fontSize: fontSizes.xl },
    list: { paddingBottom: spacing.xl },
    roomyChip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 },

    guesses: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    guess: {
        flex: 1, minHeight: 44, paddingHorizontal: spacing.xs, borderRadius: radius.pill,
        borderWidth: 1, alignItems: 'center', justifyContent: 'center',
    },
    guessText: { fontFamily: fonts.body, fontSize: 14, fontWeight: fontWeights.medium },
    more: { width: 52, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    moreText: { fontFamily: fonts.body, fontSize: fontSizes.sm },
    pressed: { opacity: 0.7 },
});
