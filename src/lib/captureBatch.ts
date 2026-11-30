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

/** A piece Ojo couldn't name, or named with little confidence. */
export const isUnsure = (item: BatchItem): boolean =>
  !item.form.clothingType ||
  (item.form.identificationConfidence ?? 0) < UNSURE_BELOW;

/** Whether a piece can be added: it has a type and its photo is uploaded. */
export const isAddable = (item: BatchItem): boolean =>
  item.status === 'ready' && !!item.form.clothingType && !!item.imageUrl;

/** Still being labelled or uploaded. */
export const isWorking = (item: BatchItem): boolean =>
  item.status === 'waiting' || item.status === 'identifying' || item.status === 'uploading';

/**
 * Review order: pieces that need a look first (failed uploads, then ones Ojo
 * is unsure of), then the rest, each group in the order they were shot.
 */
export const sortForReview = (items: readonly BatchItem[]): BatchItem[] => {
  const rank = (i: BatchItem) => (i.status === 'failed' ? 0 : isUnsure(i) ? 1 : 2);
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
