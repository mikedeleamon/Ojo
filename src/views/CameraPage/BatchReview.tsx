/**
 * BatchReview — the one screen a rapid-capture or batch-import sitting ends on.
 *
 * Every piece shot or picked in the sitting is listed with Ojo's guess, the
 * ones that need a look first (failed uploads, then the ones Ojo is unsure
 * of). An unsure piece asks "Which is it?" with Ojo's three best guesses, one tap
 * each; skipped, it keeps the first. Tap a piece to fix it in the regular add
 * form, ✕ to drop it, and one button adds everything that's ready. See lib/captureBatch.ts.
 */

import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { fonts, fontSizes, fontWeights, radius, spacing } from '../../theme/tokens';
import { GuessChips, TypePickerSheet } from '../../components/ArticleModal/TypePicker';
import {
  guessesFor,
  isAddable,
  isPicked,
  isUnsure,
  isWorking,
  sortForReview,
  type BatchItem,
} from '../../lib/captureBatch';

interface Props {
  items: BatchItem[];
  adding: boolean;
  /** A line about the last add, e.g. pieces the server refused. */
  message: string | null;
  onBack: () => void;
  onEdit: (key: string) => void;
  onPickType: (key: string, type: string) => void;
  onUndoPick: (key: string) => void;
  onRemove: (key: string) => void;
  onRetry: (key: string) => void;
  onAddAll: () => void;
}

const statusLine = (item: BatchItem): string => {
  switch (item.status) {
    case 'waiting':
    case 'identifying':
      return 'Ojo is looking…';
    case 'uploading':
      return 'Uploading…';
    case 'failed':
      return item.error ?? "The photo didn't upload. Tap to try again.";
    default:
      if (isPicked(item)) return 'You picked this';
      if (guessesFor(item).length > 0) return 'Which is it?';
      if (!item.form.clothingType) return 'Ojo couldn’t tell';
      return isUnsure(item) ? 'Ojo isn’t sure. Tap to check.' : 'Looks right';
  }
};

const titleFor = (item: BatchItem): string => {
  const { clothingType, color, name } = item.form;
  if (name) return name;
  // While the type is a question, the title doesn't answer it.
  if (!clothingType || guessesFor(item).length > 0) {
    if (color) return `${color} piece`;
    return isWorking(item) || clothingType ? 'New piece' : 'Unknown piece';
  }
  return [color, clothingType].filter(Boolean).join(' ');
};

export default function BatchReview({
  items,
  adding,
  message,
  onBack,
  onEdit,
  onPickType,
  onUndoPick,
  onRemove,
  onRetry,
  onAddAll,
}: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const st = useMemo(() => makeStyles(colors), [colors]);

  const ordered = useMemo(() => sortForReview(items), [items]);
  const working = items.filter(isWorking).length;
  const addable = items.filter(isAddable).length;
  const needsType = items.filter(i => i.status === 'ready' && !i.form.clothingType).length;

  const asking = items.some(i => i.form.clothingType && guessesFor(i).length > 0);
  const settled = items.every(i => i.status === 'ready');
  const sub = [
    asking ? 'Skip a question and Ojo uses its first guess.' : null,
    needsType > 0
      ? `${needsType} need${needsType === 1 ? 's' : ''} a type before ${needsType === 1 ? 'it' : 'they'} can be added.`
      : null,
  ].filter(Boolean).join(' ')
    || (settled
      ? 'All set. Tap a piece to change it.'
      : 'Tap a piece to change it. Ojo’s guesses are a starting point.');

  // The piece whose full type list is open (More, or Pick a type).
  const [pickingKey, setPickingKey] = useState<string | null>(null);
  const picking = items.find(i => i.key === pickingKey);

  const addLabel = adding
    ? 'Adding…'
    : working > 0
      ? `Finishing ${working} photo${working === 1 ? '' : 's'}…`
      : `Add ${addable} piece${addable === 1 ? '' : 's'}`;
  const canAdd = !adding && working === 0 && addable > 0;

  return (
    <View style={[st.root, { paddingTop: insets.top, paddingRight: insets.right }]}>
      <View style={st.header}>
        <View style={{ flex: 1 }}>
          <Text style={st.title} accessibilityRole="header">Review {items.length}</Text>
          <Text style={st.sub} accessibilityLiveRegion="polite">{sub}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={st.list}>
        {message ? (
          <View style={st.message} accessibilityLiveRegion="polite">
            <Text style={st.messageText}>{message}</Text>
          </View>
        ) : null}
        {ordered.map(item => {
          const flagged = item.status === 'failed' || (!isWorking(item) && isUnsure(item));
          const guesses = guessesFor(item);
          const needsPick = item.status === 'ready' && !item.form.clothingType && guesses.length === 0;
          return (
            <View key={item.key} style={[st.card, flagged && st.rowFlagged]}>
              <View style={st.row}>
                <Pressable
                  style={st.rowMain}
                  onPress={() => (item.status === 'failed' ? onRetry(item.key) : onEdit(item.key))}
                  disabled={isWorking(item) || adding}
                  accessibilityRole="button"
                  accessibilityLabel={`${titleFor(item)}. ${statusLine(item)}`}
                >
                  <Image source={{ uri: item.localUri }} style={st.thumb} resizeMode="cover" />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.rowTitle} numberOfLines={1}>{titleFor(item)}</Text>
                    <View style={st.statusRow}>
                      {isWorking(item) ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
                      {flagged ? <View style={st.dot} /> : null}
                      {isPicked(item) ? <Text style={st.check}>✓</Text> : null}
                      <Text style={st.rowStatus} numberOfLines={2}>{statusLine(item)}</Text>
                    </View>
                  </View>
                </Pressable>
                {isPicked(item) ? (
                  <Pressable
                    style={st.undo}
                    onPress={() => onUndoPick(item.key)}
                    disabled={adding}
                    accessibilityRole="button"
                    accessibilityLabel={`Undo ${titleFor(item)}`}
                  >
                    <Text style={st.undoText}>Undo</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  style={st.remove}
                  onPress={() => onRemove(item.key)}
                  disabled={adding}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${titleFor(item)} from this batch`}
                >
                  <Text style={st.removeText}>✕</Text>
                </Pressable>
              </View>
              {guesses.length > 0 ? (
                <GuessChips
                  types={guesses.map(g => g.type)}
                  lead={item.form.clothingType}
                  label={titleFor(item)}
                  disabled={adding}
                  onPick={type => onPickType(item.key, type)}
                  onMore={() => setPickingKey(item.key)}
                />
              ) : needsPick ? (
                <Pressable
                  style={st.pickType}
                  onPress={() => setPickingKey(item.key)}
                  disabled={adding}
                  accessibilityRole="button"
                  accessibilityLabel={`Pick a type, ${titleFor(item)}`}
                >
                  <Text style={st.pickTypeText}>Pick a type</Text>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </ScrollView>

      <View style={[st.footer, { paddingBottom: (insets.bottom || 0) + spacing.sm }]}>
        <Pressable
          style={[st.primary, !canAdd && { opacity: 0.5 }]}
          onPress={onAddAll}
          disabled={!canAdd}
          accessibilityRole="button"
          accessibilityLabel={addLabel}
          accessibilityState={{ disabled: !canAdd, busy: adding || working > 0 }}
        >
          <Text style={st.primaryText}>{addLabel}</Text>
        </Pressable>
        <Pressable
          style={st.secondary}
          onPress={onBack}
          disabled={adding}
          accessibilityRole="button"
          accessibilityLabel="Keep shooting"
        >
          <Text style={st.secondaryText}>Keep shooting</Text>
        </Pressable>
      </View>

      <TypePickerSheet
        visible={!!picking}
        // Nothing is marked: the type is still a question.
        value=""
        onPick={type => {
          if (picking) onPickType(picking.key, type);
          setPickingKey(null);
        }}
        onClose={() => setPickingKey(null)}
      />
    </View>
  );
}

const makeStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bgDefault },
    header: {
      flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm,
      paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.sm,
      borderBottomWidth: 1, borderBottomColor: colors.glassBorder,
    },
    title: { fontFamily: fonts.display, fontSize: 26, color: colors.textPrimary },
    sub: { fontFamily: fonts.body, fontSize: fontSizes.sm, color: colors.textSecondary, marginTop: 2 },
    list: { padding: spacing.md, gap: spacing.sm },
    message: {
      padding: spacing.sm, borderRadius: radius.sm,
      backgroundColor: colors.glassBg, borderWidth: 1, borderColor: colors.glassBorder,
    },
    messageText: { fontFamily: fonts.body, fontSize: fontSizes.sm, color: colors.textPrimary },
    card: {
      gap: spacing.xsPlus, padding: spacing.xs, borderRadius: radius.md,
      backgroundColor: colors.glassBg, borderWidth: 1, borderColor: colors.glassBorder,
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingRight: spacing.xs },
    rowFlagged: { borderColor: 'rgba(251,191,36,0.55)' },
    rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    thumb: { width: 60, height: 60, borderRadius: radius.sm, backgroundColor: colors.glassBorder },
    rowTitle: {
      fontFamily: fonts.body, fontSize: fontSizes.base,
      fontWeight: fontWeights.medium, color: colors.textPrimary,
    },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
    dot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#FBBF24' },
    rowStatus: { flexShrink: 1, fontFamily: fonts.body, fontSize: fontSizes.xs, color: colors.textSecondary },
    check: { fontSize: fontSizes.xs, color: '#34D399', fontWeight: fontWeights.semibold },
    undo: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xs },
    undoText: {
      fontFamily: fonts.body, fontSize: fontSizes.sm,
      fontWeight: fontWeights.medium, color: colors.textPrimary,
    },
    pickType: {
      minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill,
      backgroundColor: colors.glassBg, borderWidth: 1, borderColor: colors.glassBorder,
    },
    pickTypeText: {
      fontFamily: fonts.body, fontSize: 14,
      fontWeight: fontWeights.medium, color: colors.textPrimary,
    },
    remove: { padding: 6 },
    removeText: { fontSize: 14, color: colors.textMuted },
    footer: {
      gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.sm,
      borderTopWidth: 1, borderTopColor: colors.glassBorder,
    },
    primary: { paddingVertical: 14, borderRadius: radius.pill, backgroundColor: colors.saveBtnBg, alignItems: 'center' },
    primaryText: {
      fontFamily: fonts.body, fontSize: fontSizes.base,
      fontWeight: fontWeights.semibold, color: colors.saveBtnText,
    },
    secondary: {
      paddingVertical: 13, borderRadius: radius.pill, alignItems: 'center',
      backgroundColor: colors.glassBg, borderWidth: 1, borderColor: colors.glassBorder,
    },
    secondaryText: { fontFamily: fonts.body, fontSize: fontSizes.base, color: colors.textSecondary },
  });
