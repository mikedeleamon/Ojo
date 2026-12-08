/**
 * storyOptions.ts — the pure half of instagramShare: what a Story is, and the
 * options react-native-share gets for it. Kept free of react-native imports so
 * jest can load it (__tests__/storyOptions.test.ts), like
 * visualLibrary/cachePolicy.
 */

interface ShareStoryCommon {
  /** Optional https URL rendered as a tappable "Link" sticker on the story. */
  attributionURL?: string | null;
  backgroundTopColor?: string;
  backgroundBottomColor?: string;
}

export type ShareStoryInput =
  | (ShareStoryCommon & {
      kind: 'image';
      /** data:image/png;base64,... — the full card, used as the Story background. */
      backgroundImage: string;
    })
  | (ShareStoryCommon & {
      kind: 'photo';
      /** file:// URI (or data URI) of the person's own photo, already cropped to 9:16 (storyBackground.ts). */
      backgroundImage: string;
      /** data:image/png;base64,... — the card as a sticker, movable over the photo. */
      stickerImage: string;
    })
  | (ShareStoryCommon & {
      kind: 'video';
      /** file:// URI of a library loop (visualLibrary/cache ensureLocal) or the person's own clip. */
      backgroundVideo: string;
      /** data:image/png;base64,... — the card as a sticker, transparent outside its corners. */
      stickerImage: string;
    })
  | (ShareStoryCommon & {
      kind: 'sticker';
      /**
       * data:image/png;base64,... — the card alone, transparent around it.
       * Instagram lays it over a gradient of the two background colors, and
       * people can move, resize and rotate it like any sticker.
       */
      stickerImage: string;
    });

/**
 * The options react-native-share's INSTAGRAM_STORIES takes, minus `social`.
 * Null for a video that isn't a file:// URI: the iOS side
 * (InstagramStories.m) reads any other URL as a Photos library id, and with
 * an https URL its promise never settles and Instagram never opens.
 */
export function buildStoryOptions(
  input: ShareStoryInput,
  appId: string,
): Record<string, string> | null {
  const common = {
    appId,
    backgroundTopColor: input.backgroundTopColor ?? '#0F172A',
    backgroundBottomColor: input.backgroundBottomColor ?? '#1E293B',
    ...(input.attributionURL ? { attributionURL: input.attributionURL } : {}),
  };
  if (input.kind === 'image') return { ...common, backgroundImage: input.backgroundImage };
  if (input.kind === 'sticker') return { ...common, stickerImage: input.stickerImage };
  if (input.kind === 'photo') {
    return { ...common, backgroundImage: input.backgroundImage, stickerImage: input.stickerImage };
  }
  if (!input.backgroundVideo.startsWith('file://')) return null;
  return { ...common, backgroundVideo: input.backgroundVideo, stickerImage: input.stickerImage };
}
