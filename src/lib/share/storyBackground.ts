/**
 * storyBackground.ts — the person's own photo or clip behind a shared sticker,
 * the way Strava puts an activity's stats over your own picture.
 *
 * Instagram takes the photo or clip as the Story background and the card as a
 * separate sticker, so people can still move, resize and rotate it there:
 * nothing is burned into the media. Uses only native code already in the
 * binary (expo-image-picker, expo-image-manipulator, expo-file-system), so it
 * ships over the air.
 *
 * - Photo: the system photo picker, which needs no Photos permission. The
 *   photo is scaled and center-cropped to 1080×1920 here, so the sheet's
 *   preview is exactly what Instagram shows.
 * - Video: the picker's trim screen, capped at MAX_STORY_VIDEO_SECONDS and
 *   exported as 1080p H.264, the format Instagram takes. Next to the clip it
 *   writes a tiny page that plays it, because the binary has no video
 *   thumbnail module: the sheet previews the clip in a web view.
 */

import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import {
  STORY_HEIGHT,
  STORY_WIDTH,
  MAX_STORY_VIDEO_SECONDS,
  centerCrop,
  isClipTooLong,
  videoPreviewHtml,
} from './storyFit';

export { MAX_STORY_VIDEO_SECONDS };

export type OwnBackground =
  | { kind: 'photo'; uri: string }
  | {
      kind: 'video';
      /** file:// URI of the trimmed clip, for Instagram. */
      uri: string;
      /** file:// URI of the page that plays it, for the preview. */
      previewUri: string;
      /** The folder holding both, which the web view may read. */
      readAccessUri: string;
    };

export type PickOutcome =
  | { ok: true; background: OwnBackground }
  | { ok: false; reason: 'cancelled' | 'too-long' | 'error' };

/** Scales and center-crops a photo to fill a 1080×1920 Story; returns a file:// JPEG. */
async function fitToStory(uri: string): Promise<string> {
  const save = { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG };
  // Scale to Story width first; the result's height says which side overflows
  // (read from the output, so the photo's EXIF rotation is already applied).
  let scaled = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: STORY_WIDTH } }], save);
  if (scaled.height < STORY_HEIGHT) {
    // Wider than 9:16 (most photos): scale to Story height and trim the sides instead.
    scaled = await ImageManipulator.manipulateAsync(uri, [{ resize: { height: STORY_HEIGHT } }], save);
  }
  const cropped = await ImageManipulator.manipulateAsync(
    scaled.uri,
    [{ crop: centerCrop(scaled.width, scaled.height) }],
    save,
  );
  return cropped.uri;
}

export async function pickStoryPhoto(): Promise<PickOutcome> {
  try {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 1 });
    const asset = result.canceled ? null : result.assets?.[0];
    if (!asset) return { ok: false, reason: 'cancelled' };
    return { ok: true, background: { kind: 'photo', uri: await fitToStory(asset.uri) } };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

export async function pickStoryVideo(): Promise<PickOutcome> {
  try {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: 'videos',
      // Editing shows the trim screen, which holds the clip to videoMaxDuration.
      allowsEditing: true,
      videoMaxDuration: MAX_STORY_VIDEO_SECONDS,
      // Marked deprecated in the picker's types, but still what the iOS picker exports with.
      videoExportPreset: ImagePicker.VideoExportPreset.H264_1920x1080,
    });
    const asset = result.canceled ? null : result.assets?.[0];
    if (!asset) return { ok: false, reason: 'cancelled' };
    if (isClipTooLong(asset.duration)) return { ok: false, reason: 'too-long' };
    if (!asset.uri.startsWith('file://')) return { ok: false, reason: 'error' };

    const clip = new File(asset.uri);
    const folder = clip.parentDirectory;
    const page = new File(folder, `${clip.name}.preview.html`);
    if (page.exists) page.delete();
    page.create();
    page.writeSync(videoPreviewHtml(clip.name));
    return {
      ok: true,
      background: { kind: 'video', uri: asset.uri, previewUri: page.uri, readAccessUri: folder.uri },
    };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
