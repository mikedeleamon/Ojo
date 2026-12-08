/**
 * captureBatch.ts
 * ───────────────
 * Rapid capture and batch import: the camera stays open, each shot (or each
 * photo picked from the library) joins a batch, Ojo labels and uploads them in
 * the background, and the person reviews the whole batch once, unsure pieces
 * first, before adding them all.
 *
 * Pure bookkeeping lives here so it can be tested; the camera screen and the
 * review screen are in src/views/CameraPage.
 */

import type { ArticleFormData } from '../types';
import { withType, type TypeGuess } from '../components/ArticleModal/detection';

export type BatchStatus = 'waiting' | 'identifying' | 'uploading' | 'ready' | 'failed';

export interface BatchItem {
  /** Stable id for the batch, not the server's. */
  key: string;
  /** Downsized photo: shown in the strip and the review list, and uploaded. */
  localUri: string;
  dataUri: string;
  width: number;
  height: number;
  status: BatchStatus;
  form: ArticleFormData;
  /** Types to offer when Ojo is unsure, most likely first. */
  guesses?: TypeGuess[];
  /** The form before the person answered "Which is it?", so Undo can restore it. */
  beforePick?: ArticleFormData;
  /** Set once the upload lands. */
  imageUrl?: string;
  /** Why the upload failed, in words for the person. */
  error?: string;
}

/** Most photos one library import takes, so a batch stays reviewable. */
export const IMPORT_MAX = 20;

/**
 * Below this, Ojo's type guess is shown as a question rather than an answer.
 * In the dev data people kept the auto-identified type for 21 of 25 pieces;
 * the misses were the low-confidence ones.
 */
export const UNSURE_BELOW = 0.5;

/** The person has answered "Which is it?" for this piece. */
export const isPicked = (item: BatchItem): boolean => !!item.beforePick;

/** A piece Ojo couldn't name, or named with little confidence, and nobody has settled yet. */
export const isUnsure = (item: BatchItem): boolean =>
  !isPicked(item) &&
  (!item.form.clothingType ||
    (item.form.identificationConfidence ?? 0) < UNSURE_BELOW);

/** The types to offer for a piece: none while it's still working, or once it's settled. */
export const guessesFor = (item: BatchItem): TypeGuess[] =>
  item.status === 'ready' && isUnsure(item) ? item.guesses ?? [] : [];

/**
 * Settle a piece's type. Ojo's own guess and confidence stay on the form: the
 * difference between the two is how a wrong guess is spotted later.
 */
export const pickType = (item: BatchItem, type: string): BatchItem => ({
  ...item,
  form: withType(item.form, type, item.guesses),
  beforePick: item.beforePick ?? item.form,
});

/** Back to the question, as it was before the pick. */
export const undoPick = (item: BatchItem): BatchItem =>
  item.beforePick ? { ...item, form: item.beforePick, beforePick: undefined } : item;

/** Whether a piece can be added: it has a type and its photo is uploaded. */
export const isAddable = (item: BatchItem): boolean =>
  item.status === 'ready' && !!item.form.clothingType && !!item.imageUrl;

/** Still being labelled or uploaded. */
export const isWorking = (item: BatchItem): boolean =>
  item.status === 'waiting' || item.status === 'identifying' || item.status === 'uploading';

/**
 * Review order: pieces that need a look first (failed uploads, then ones Ojo
 * is unsure of), then the rest, each group in the order they were shot. A piece
 * keeps its place once its type is picked, so the list doesn't move mid-answer.
 */
export const sortForReview = (items: readonly BatchItem[]): BatchItem[] => {
  const rank = (i: BatchItem) => (i.status === 'failed' ? 0 : isUnsure(i) || isPicked(i) ? 1 : 2);
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => rank(a.item) - rank(b.item) || a.idx - b.idx)
    .map(x => x.item);
};

/**
 * How many more pieces this batch can take before the free cap. Pieces in the
 * batch count against it, because they will be saved. Null limit = uncapped.
 */
export const roomLeft = (
  itemCount: number,
  itemLimit: number | null,
  inBatch: number,
): number =>
  itemLimit == null ? Infinity : Math.max(0, itemLimit - itemCount - inBatch);

/** The library picker's selection limit: the import ceiling or the room left. */
export const importLimit = (room: number): number => Math.min(IMPORT_MAX, room);

let seq = 0;
/** A batch-local key. */
export const newBatchKey = (): string => `b${Date.now().toString(36)}${(seq++).toString(36)}`;
