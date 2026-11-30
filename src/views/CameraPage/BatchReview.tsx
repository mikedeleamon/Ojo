/**
 * BatchReview — the one screen a rapid-capture or batch-import sitting ends on.
 *
 * Every piece shot or picked in the sitting is listed with Ojo's guess, the
 * ones that need a look first (failed uploads, then the ones Ojo is unsure
 * of). Tap a piece to fix it in the regular add form, ✕ to drop it, and one
 * button adds everything that's ready. See lib/captureBatch.ts.
 */

import { useMemo } from 'react';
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
import {
  isAddable,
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
      if (!item.form.clothingType) return 'Ojo couldn’t tell. Tap to pick a type.';
      return isUnsure(item) ? 'Ojo isn’t sure. Tap to check.' : 'Looks right';
  }
};

const titleFor = (item: BatchItem): string => {
  const { clothingType, color, name } = item.form;
  if (name) return name;
  if (!clothingType) return isWorking(item) ? 'New piece' : 'Unknown piece';
  return [color, clothingType].filter(Boolean).join(' ');
};

export default function BatchReview({
  items,
  adding,
  message,
  onBack,
  onEdit,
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
          <Text style={st.sub}>
            {needsType > 0
              ? `${needsType} need${needsType === 1 ? 's' : ''} a type before it can be added.`
              : 'Tap a piece to change it. Ojo’s guesses are a starting point.'}
          </Text>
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
          return (
            <View key={item.key} style={[st.row, flagged && st.rowFlagged]}>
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
                    <Text style={st.rowStatus} numberOfLines={2}>{statusLine(item)}</Text>
                  </View>
                </View>
              </Pressable>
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
    row: {
      flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
      padding: spacing.xs, paddingRight: spacing.sm, borderRadius: radius.md,
      backgroundColor: colors.glassBg, borderWidth: 1, borderColor: colors.glassBorder,
    },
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
