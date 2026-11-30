/**
 * closetProgress.ts
 * ─────────────────
 * The Closet's progress meter: how many outfits a closet can make, which
 * milestones that reaches, and which one piece would add the most outfits.
 *
 * An outfit here is a top and a bottom (or a dress) plus a pair of shoes,
 * the three pieces onboarding asks for. Layers and accessories don't
 * multiply the count: they ride on top of an outfit, and counting them would
 * make the number jump in ways nobody can check. So
 *
 *   outfits = (tops × bottoms + dresses) × shoes
 *
 * and with 5 tops, 3 bottoms and 2 pairs of shoes (30 outfits) a third pair
 * adds 15 and a fourth bottom adds 10.
 *
 * Milestones sit close together early (3, 8, 15, then 25 and 40): progress
 * bars only keep people going when early progress comes fast. Each names
 * something the closet can now do, and each claim holds at its threshold
 * (8 outfits covers a week without wearing the same outfit twice).
 * See scripts/closet-photo-model/playbook.html, "Show what the next piece
 * unlocks".
 */

import type { ClothingArticle } from '../types';
import { roleOf } from './outfit/roles';

export interface ClosetCounts {
  tops: number;
  bottoms: number;
  dresses: number;
  shoes: number;
  /** Sweaters and hoodies. */
  warmLayers: number;
  /** Jackets and coats. */
  outerwear: number;
}

export const countPieces = (articles: readonly ClothingArticle[]): ClosetCounts => {
  const c: ClosetCounts = { tops: 0, bottoms: 0, dresses: 0, shoes: 0, warmLayers: 0, outerwear: 0 };
  for (const a of articles) {
    switch (roleOf(a)) {
      case 'top': c.tops++; break;
      case 'bottom': c.bottoms++; break;
      case 'fullBody': c.dresses++; break;
      case 'footwear': c.shoes++; break;
      case 'midLayer': c.warmLayers++; break;
      case 'outerwear': c.outerwear++; break;
      default: break;
    }
  }
  return c;
};

export const outfitCount = (c: ClosetCounts): number =>
  (c.tops * c.bottoms + c.dresses) * c.shoes;

// ── Meter ────────────────────────────────────────────────────────────────────

/** Outfit counts the meter marks, evenly spaced along it. */
export const METER_TICKS = [3, 8, 15, 25, 40] as const;

/**
 * How full the meter is, 0 to 1. Each gap between ticks takes the same
 * length, so the early ticks (3 apart) fill as much bar as the late ones
 * (15 apart): the bar moves fast at the start, slower later.
 */
export const meterFill = (outfits: number): number => {
  const n = METER_TICKS.length;
  if (outfits <= 0) return 0;
  if (outfits >= METER_TICKS[n - 1]) return 1;
  let lo = 0;
  for (let i = 0; i < n; i++) {
    const hi = METER_TICKS[i];
    if (outfits < hi) {
      return (i + (outfits - lo) / (hi - lo)) / n;
    }
    lo = hi;
  }
  return 1;
};

// ── Milestones ───────────────────────────────────────────────────────────────

export type MilestoneId =
  | 'first' | 'three' | 'week' | 'layers' | 'twoWeeks' | 'threeWeeks' | 'month';

export interface Milestone {
  id: MilestoneId;
  label: string;
  done: boolean;
  /** For one not reached: what's left, e.g. "3 outfits to go". */
  toGo?: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What the first outfit still needs, e.g. ["a bottom", "shoes"]. */
export const missingForFirstOutfit = (c: ClosetCounts): string[] => {
  const missing: string[] = [];
  if (c.dresses === 0) {
    if (c.tops === 0) missing.push('a top');
    if (c.bottoms === 0) missing.push('a bottom');
  }
  if (c.shoes === 0) missing.push('shoes');
  return missing;
};

const joinAnd = (parts: string[]): string =>
  parts.length <= 1
    ? (parts[0] ?? '')
    : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const countMilestone = (
  id: MilestoneId,
  label: string,
  target: number,
  outfits: number,
): Milestone =>
  outfits >= target
    ? { id, label, done: true }
    : { id, label, done: false, toGo: `${plural(target - outfits, 'outfit')} to go` };

/**
 * Every milestone in order. Layers sits between the week and two weeks: it
 * doesn't depend on the count, and that's about where closets pick up a
 * sweater and a jacket.
 */
export const milestones = (c: ClosetCounts): Milestone[] => {
  const outfits = outfitCount(c);
  const missing = missingForFirstOutfit(c);
  const layerNeeds = [
    c.warmLayers === 0 ? 'a sweater or hoodie' : null,
    c.outerwear === 0 ? 'a jacket or coat' : null,
  ].filter((x): x is string => !!x);

  return [
    missing.length === 0
      ? { id: 'first', label: 'First outfit', done: true }
      : { id: 'first', label: 'First outfit', done: false, toGo: `${capitalise(joinAnd(missing))} to go` },
    countMilestone('three', 'Three outfits to choose from', 3, outfits),
    countMilestone('week', 'A week without a repeat', 8, outfits),
    layerNeeds.length === 0
      ? { id: 'layers', label: 'Layers for cold days', done: true }
      : { id: 'layers', label: 'Layers for cold days', done: false, toGo: `${capitalise(joinAnd(layerNeeds))} to go` },
    countMilestone('twoWeeks', 'Two weeks without a repeat', 15, outfits),
    countMilestone('threeWeeks', 'Three weeks without a repeat', 25, outfits),
    countMilestone('month', 'A month without a repeat', 40, outfits),
  ];
};

/**
 * The few milestones worth showing: the last two reached, then the next two
 * ahead. The first one ahead is the one to work toward.
 */
export const milestoneWindow = (all: readonly Milestone[]): Milestone[] => [
  ...all.filter(m => m.done).slice(-2),
  ...all.filter(m => !m.done).slice(0, 2),
];

/** Milestones reached now that weren't in `seen`, in order. */
export const newlyReached = (all: readonly Milestone[], seen: readonly string[]): MilestoneId[] => {
  const s = new Set(seen);
  return all.filter(m => m.done && !s.has(m.id)).map(m => m.id);
};

// ── Next best piece ──────────────────────────────────────────────────────────

export type PieceKind = 'shoes' | 'bottom' | 'top' | 'dress';

export interface NextPiece {
  kind: PieceKind;
  /** Outfits one more of this kind adds. 0 when the first outfit needs more than one piece. */
  gain: number;
  /** Card title, e.g. "Shoes add the most". */
  title: string;
  /** Card line, e.g. "A third pair: +15 outfits". */
  detail: string;
  /** Line over the viewfinder, e.g. "Snap a pair of shoes". */
  hint: string;
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

/** "A third pair", "An eighth top", "Another top" past ten. */
const nth = (have: number, noun: string): string => {
  const word = ORDINALS[have];
  if (!word) return `Another ${noun}`;
  return `${word === 'eighth' ? 'An' : 'A'} ${word} ${noun}`;
};

const NOUN: Record<PieceKind, { one: (have: number) => string; title: string; hint: string }> = {
  shoes: { one: h => (h === 0 ? 'A pair of shoes' : nth(h, 'pair')), title: 'Shoes add the most', hint: 'Snap a pair of shoes' },
  bottom: { one: h => (h === 0 ? 'A bottom' : nth(h, 'bottom')), title: 'Bottoms add the most', hint: 'Snap pants, jeans or a skirt' },
  top: { one: h => (h === 0 ? 'A top' : nth(h, 'top')), title: 'Tops add the most', hint: 'Snap a top' },
  dress: { one: () => 'Another dress', title: 'Dresses add the most', hint: 'Snap a dress' },
};

const HAVE: Record<PieceKind, keyof ClosetCounts> = {
  shoes: 'shoes', bottom: 'bottoms', top: 'tops', dress: 'dresses',
};

/**
 * The one piece that adds the most outfits. Ties go to shoes, then bottoms,
 * then tops: closets run short of those in that order. A dress is suggested
 * only to someone who already has one.
 *
 * With no outfit yet and more than one piece missing, no single piece adds
 * an outfit; the card then names everything the first outfit needs and
 * suggests the first of them.
 */
export const nextBestPiece = (c: ClosetCounts): NextPiece => {
  const gains: Record<PieceKind, number> = {
    shoes: c.tops * c.bottoms + c.dresses,
    bottom: c.tops * c.shoes,
    top: c.bottoms * c.shoes,
    dress: c.dresses > 0 ? c.shoes : -1,
  };
  const order: PieceKind[] = ['shoes', 'bottom', 'top', 'dress'];
  let best: PieceKind = order[0];
  for (const k of order) if (gains[k] > gains[best]) best = k;

  if (gains[best] <= 0) {
    const missing = missingForFirstOutfit(c);
    const kind: PieceKind =
      missing[0] === 'a top' ? 'top' : missing[0] === 'a bottom' ? 'bottom' : 'shoes';
    return {
      kind,
      gain: 0,
      title: `Your first outfit needs ${joinAnd(missing)}`,
      detail: 'A top, a bottom and shoes make an outfit',
      hint: NOUN[kind].hint,
    };
  }

  const noun = NOUN[best];
  const gain = gains[best];
  const outfits = outfitCount(c);
  return {
    kind: best,
    gain,
    title: outfits === 0 ? 'One piece to your first outfit' : noun.title,
    detail: `${noun.one(c[HAVE[best]])}: +${plural(gain, 'outfit')}`,
    hint: noun.hint,
  };
};
