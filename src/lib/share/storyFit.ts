/**
 * storyFit.ts — the pure half of storyBackground: where to crop a picked
 * photo so it fills a 9:16 Story exactly. Free of react-native imports so
 * jest can load it (__tests__/storyFit.test.ts).
 */

/** Instagram Stories' native size, the same 1080×1920 the cards export at. */
export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;

export interface CropRect {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

/**
 * The centered target-size rectangle of an image already scaled so it covers
 * the target (one side equal, the other at least as long). Rounds inward so
 * the rectangle never reaches past the image's edge.
 */
export function centerCrop(
  width: number,
  height: number,
  targetWidth = STORY_WIDTH,
  targetHeight = STORY_HEIGHT,
): CropRect {
  const w = Math.min(targetWidth, Math.floor(width));
  const h = Math.min(targetHeight, Math.floor(height));
  return {
    originX: Math.max(0, Math.floor((width - w) / 2)),
    originY: Math.max(0, Math.floor((height - h) / 2)),
    width: w,
    height: h,
  };
}

/** Longest clip Instagram takes as a Story background through the share API. */
export const MAX_STORY_VIDEO_SECONDS = 20;

/** The picker reports duration in milliseconds; a little slack for rounding in the trim UI. */
export function isClipTooLong(durationMs: number | null | undefined): boolean {
  return !!durationMs && durationMs > MAX_STORY_VIDEO_SECONDS * 1000 + 500;
}

/** A page that plays one clip muted, looping and filling the box, for the share sheet's preview. */
export function videoPreviewHtml(fileName: string): string {
  const src = encodeURIComponent(fileName);
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">`
    + `<style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}`
    + `video{position:fixed;top:0;left:0;width:100%;height:100%;object-fit:cover}</style></head>`
    + `<body><video src="${src}" autoplay muted loop playsinline></video></body></html>`;
}
