/**
 * ProgressMeter — the top of the Closet list: how many outfits this closet
 * can make, a meter with milestones that come quickly early on, and the one
 * piece that would add the most outfits, with a button to snap it.
 *
 * Counting and copy live in lib/closetProgress.ts. A milestone reached since
 * this closet was last on screen gets a "New" tag and a success haptic once,
 * so a sitting of adding pieces ends on what it unlocked.
 */

import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text, GlassCard } from '../primitives';
import { useTheme } from '../../theme/ThemeContext';
import { fonts, fontSizes, radius, spacing } from '../../theme/tokens';
import { CheckIcon } from '../icons/ClosetIcons';
import { hapticSuccess } from '../../lib/haptics';
import { storage, storageGetJSON } from '../../lib/storage';
import type { ClothingArticle } from '../../types';
import {
  METER_TICKS,
  countPieces,
  meterFill,
  milestoneWindow,
  milestones as allMilestones,
  newlyReached,
  nextBestPiece,
  outfitCount,
  type MilestoneId,
} from '../../lib/closetProgress';

/** Milestones each closet has shown, so only new ones are celebrated. */
const SEEN_KEY = 'ojo_closet_milestones_seen_v1';
type SeenMap = Record<string, string[]>;

interface Props {
  closetId: string;
  articles: readonly ClothingArticle[];
  /** Opens the camera for the suggested piece; `hint` is the viewfinder line. */
  onSnap: (hint: string) => void;
}

export default function ProgressMeter({ closetId, articles, onSnap }: Props) {
  const { colors, isDark } = useTheme();
  const st = useMemo(() => makeStyles(colors), [colors]);

  const counts = useMemo(() => countPieces(articles), [articles]);
  const outfits = outfitCount(counts);
  const all = useMemo(() => allMilestones(counts), [counts]);
  const shown = useMemo(() => milestoneWindow(all), [all]);
  const next = useMemo(() => nextBestPiece(counts), [counts]);
  const fill = meterFill(outfits);
  const meterDone = outfits >= METER_TICKS[METER_TICKS.length - 1];
  const firstAhead = shown.find(m => !m.done)?.id;

  // ── Celebrate milestones reached since this closet was last shown ──────────
  const [fresh, setFresh] = useState<MilestoneId | null>(null);
  const doneKey = all.filter(m => m.done).map(m => m.id).join(',');
  useEffect(() => {
    let live = true;
    (async () => {
      const seen = await storageGetJSON<SeenMap>(storage, SEEN_KEY, {});
      if (!live) return;
      const done = doneKey ? doneKey.split(',') : [];
      const before = seen[closetId];
      // First time this closet is shown: remember where it stands without
      // celebrating, or every existing closet would light up at once.
      const newIds = before ? newlyReached(all, before) : [];
      if (newIds.length > 0) {
        const id = newIds[newIds.length - 1];
        setFresh(id);
        hapticSuccess();
        const label = all.find(m => m.id === id)?.label;
        if (label) AccessibilityInfo.announceForAccessibility(`New milestone: ${label}`);
      }
      if (!before || newIds.length > 0 || before.length !== done.length) {
        await storage.setItem(SEEN_KEY, JSON.stringify({ ...seen, [closetId]: done }));
      }
    })().catch(() => {});
    return () => { live = false; };
    // `all` follows doneKey; keying on the string avoids re-running per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closetId, doneKey]);
  useEffect(() => { setFresh(null); }, [closetId]);

  const fillColors: [string, string] = isDark
    ? ['rgba(79, 238, 195, 0.95)', 'rgba(101, 186, 2, 0.95)']
    : ['rgba(18, 185, 140, 0.9)', 'rgba(76, 154, 22, 0.9)'];

  return (
    <View style={st.wrap}>
      <GlassCard style={st.card}>
        <View
          style={st.inner}
          accessible
          accessibilityLabel={`${outfits} outfit${outfits === 1 ? '' : 's'} your closet can make. ${shown
            .map(m => (m.done ? `${m.label}, reached` : `${m.label}, ${m.toGo}`))
            .join('. ')}.`}
        >
          <View style={st.bigLine}>
            <Text style={st.big}>{outfits}</Text>
            <Text style={st.bigCaption}>
              outfit{outfits === 1 ? '' : 's'} your closet can make
            </Text>
          </View>

          {!meterDone ? (
            <>
              <View style={st.track}>
                <LinearGradient
                  colors={fillColors}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[st.fill, { width: `${Math.max(fill * 100, outfits > 0 ? 4 : 0)}%` }]}
                />
                {METER_TICKS.slice(0, -1).map((t, i) => (
                  <View key={t} style={[st.tick, { left: `${((i + 1) / METER_TICKS.length) * 100}%` }]} />
                ))}
              </View>
              <View style={st.ticks}>
                {METER_TICKS.map(t => (
                  <Text key={t} style={[st.tickLabel, outfits >= t && st.tickReached]}>{t}</Text>
                ))}
              </View>
            </>
          ) : null}

          <View style={st.miles}>
            {shown.map(m => (
              <View key={m.id} style={st.mile}>
                <View style={[st.mark, m.done && st.markDone, m.id === firstAhead && st.markNext]}>
                  {m.done ? <CheckIcon size={10} strokeWidth={3} color={colors.bgDefault as string} decorative /> : null}
                </View>
                <Text
                  style={[st.mileText, m.done ? st.mileDone : m.id === firstAhead ? st.mileNext : null]}
                  numberOfLines={1}
                >
                  {m.label}
                  {!m.done && m.id === firstAhead && m.toGo ? (
                    <Text style={st.toGo}>{` · ${m.toGo}`}</Text>
                  ) : null}
                </Text>
                {m.id === fresh ? (
                  <View style={st.newTag}>
                    <Text style={st.newTagText}>New</Text>
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        </View>
      </GlassCard>

      <GlassCard style={st.card}>
        <View style={st.nextRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.nextTitle}>{next.title}</Text>
            <Text style={st.nextDetail}>{next.detail}</Text>
          </View>
          <Pressable
            style={st.snap}
            onPress={() => onSnap(next.hint)}
            accessibilityRole="button"
            accessibilityLabel={`${next.hint}. ${next.detail}`}
          >
            <Text style={st.snapText}>Snap</Text>
          </Pressable>
        </View>
      </GlassCard>
    </View>
  );
}

const makeStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
  StyleSheet.create({
    wrap: { gap: spacing.sm, marginBottom: spacing.xs },
    card: { borderRadius: radius.md },
    inner: { padding: 14, gap: 10 },
    bigLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
    big: { fontFamily: fonts.display, fontSize: 34, lineHeight: 38, color: colors.textPrimary },
    bigCaption: { flex: 1, fontFamily: fonts.body, fontSize: fontSizes.sm, color: colors.textSecondary },
    track: {
      height: 8, borderRadius: 4, overflow: 'hidden',
      backgroundColor: colors.glassBorder,
    },
    fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 4 },
    tick: {
      position: 'absolute', top: 0, bottom: 0, width: 2, marginLeft: -1,
      backgroundColor: colors.bgDefault, opacity: 0.55,
    },
    ticks: { flexDirection: 'row', marginTop: -4 },
    tickLabel: {
      flex: 1, textAlign: 'right', fontFamily: fonts.body, fontSize: fontSizes.xs,
      color: colors.textMuted,
    },
    tickReached: { color: colors.textPrimary },
    miles: { gap: 6, marginTop: 2 },
    mile: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    mark: {
      width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center',
      borderWidth: 1.5, borderColor: colors.glassBorder,
    },
    markDone: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
    markNext: { borderColor: colors.textPrimary },
    mileText: { flexShrink: 1, fontFamily: fonts.body, fontSize: fontSizes.sm, color: colors.textMuted },
    mileDone: { color: colors.textSecondary },
    mileNext: { color: colors.textPrimary },
    toGo: { color: colors.textSecondary },
    newTag: {
      paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.pill,
      backgroundColor: colors.successBg, borderWidth: 1, borderColor: colors.successBorder,
    },
    newTagText: { fontFamily: fonts.bodySemiBold, fontSize: 11, color: colors.successText },
    nextRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: 14 },
    nextTitle: { fontFamily: fonts.bodySemiBold, fontSize: fontSizes.base, color: colors.textPrimary },
    nextDetail: { fontFamily: fonts.body, fontSize: fontSizes.sm, color: colors.textSecondary, marginTop: 2 },
    snap: {
      paddingVertical: 8, paddingHorizontal: 16, borderRadius: radius.pill,
      backgroundColor: colors.saveBtnBg,
    },
    snapText: { fontFamily: fonts.bodySemiBold, fontSize: fontSizes.sm, color: colors.saveBtnText },
  });
