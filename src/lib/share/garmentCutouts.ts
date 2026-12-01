/**
 * garmentCutouts.ts — closet photos with their background removed, for the
 * clear share sticker (ShareCardFrame variant 'clear').
 *
 * Closet photos are stored as shot, background and all, so a clear sticker
 * made from them would show each piece as a rectangle of someone's bedroom.
 * At share time each photo is downloaded and run through the same iOS Vision
 * subject cut-out colorExtractor uses (vision/native segmentGarment, iOS 17+).
 *
 * Every failure resolves null: no bridge (Android, older iOS), no confident
 * subject, a download that didn't land. The card then falls back to rounded
 * photo tiles, so a clear sticker is never missing its pieces.
 */

import { Directory, File, Paths } from 'expo-file-system';
import { isVisionBridgeAvailable, segmentGarment } from '../vision/native';

/** One cut-out per photo URL for the session; reopening the sheet is instant. */
const cutouts = new Map<string, Promise<string | null>>();

/** A short stable name for a URL's download (djb2), so two photos never collide. */
function downloadName(url: string): string {
  let hash = 5381;
  for (let i = 0; i < url.length; i++) hash = ((hash << 5) + hash + url.charCodeAt(i)) | 0;
  const ext = /\.(jpe?g|png|heic|webp)(?:\?|$)/i.exec(url)?.[1] ?? 'jpg';
  return `${(hash >>> 0).toString(36)}.${ext.toLowerCase()}`;
}

async function cutOut(url: string): Promise<string | null> {
  if (url.startsWith('file://')) return segmentGarment(url);
  if (!/^https?:\/\//i.test(url)) return null;

  const dir = new Directory(Paths.cache, 'share-cutouts');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const source = new File(dir, downloadName(url));
  try {
    if (source.exists) source.delete(); // left from an interrupted run
    const downloaded = await File.downloadFileAsync(url, source, { idempotent: true });
    // segmentGarment writes its PNG to the temp folder, so the download can go.
    return await segmentGarment(downloaded.uri);
  } finally {
    if (source.exists) source.delete();
  }
}

/**
 * The file:// URI of `url`'s piece cut out on a transparent background, or
 * null when it can't be cut out. Never rejects.
 */
export function garmentCutout(url: string): Promise<string | null> {
  if (!isVisionBridgeAvailable()) return Promise.resolve(null);
  let pending = cutouts.get(url);
  if (!pending) {
    pending = cutOut(url).catch((e) => {
      console.warn('[Ojo][share] cut-out failed:', e);
      cutouts.delete(url); // a dropped download is worth retrying next share
      return null;
    });
    cutouts.set(url, pending);
  }
  return pending;
}
