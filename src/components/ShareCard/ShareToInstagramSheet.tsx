/**
 * ShareToInstagramSheet — the one bottom sheet every "Share to Instagram" entry
 * point (OutfitSuggestion, TripPlanner, WeatherHUD, Recap) opens. Renders the
 * passed card template at full 9:16 size (so glass/blur/fonts capture correctly
 * — off-screen capture is unreliable for native blur views) but scales it down
 * visually for the preview; captureRef still snapshots the card's own layer at
 * 1080×1920, so the export matches the preview 1:1.
 *
 * Primary action shares to Instagram Stories; the secondary action opens the OS
 * sheet (Save Image / Messages / …), which is also the automatic fallback when
 * Instagram or the Facebook App ID isn't configured.
 *
 * Sticker mode: when the caller passes a `renderSticker` and Instagram can take
 * the share, the card goes to Instagram as a sticker, not a flat background,
 * so people can move, resize and rotate it, and add their own photo behind it.
 * They pick its look here: 'Card' (the navy panel) or 'Clear' (no panel, the
 * text and cut-out pieces floating). The choice is remembered. Instagram draws
 * a gradient of the two background colors behind it, and the preview shows
 * that same gradient; "Save or share elsewhere" exports exactly the preview.
 *
 * Video mode (docs/prerendered-visuals-plan.md, Phase 1): when the caller
 * also passes a `look`, and that look's loop is cached or downloads within
 * VIDEO_WAIT_MS, the loop replaces the gradient behind the sticker. The preview is the loop's poster frame with the sticker over
 * it — a still, so the sheet needs no video player — and "Save or share
 * elsewhere" exports exactly that preview as a PNG. Without a sticker (no
 * renderSticker, or no Instagram) it's the poster flow: the whole 9:16 card.
 *
 * Own background (the Strava effect): in sticker mode people can put their own
 * photo or clip behind the sticker instead (storyBackground.ts). Instagram
 * gets it as the Story background with the card still a movable sticker on
 * top. The preview shows the cropped photo, or plays the clip muted. The pick
 * lasts until the sheet closes.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, View as RNView, type LayoutChangeEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text, Pressable, DragDismissSheet } from '../primitives';
import { EXPORT_SCALE, useShareCapture } from '../../hooks/useShareCapture';
import {
  shareToInstagramStory,
  shareImageElsewhere,
  isInstagramShareAvailable,
  type ShareStoryOutcome,
} from '../../lib/share/instagramShare';
import { hapticSuccess } from '../../lib/haptics';
import { ensureLocal } from '../../lib/visualLibrary/cache';
import { loopFor } from '../../lib/visualLibrary/manifest';
import type { LoopKey } from '../../lib/visualLibrary/looks';
import { storyColorsFor } from '../../lib/share/storyColors';
import { storage } from '../../lib/storage';
import styles from './ShareToInstagramSheet.styles';
import type { StickerVariant } from './ShareCardFrame.styles';
import { SharePendingContext } from './sharePending';
import type { ViewRef } from '../../types/nativeRefs';
import { usePaneOverlay } from '../../hooks/usePaneOverlay';
import {
  pickStoryPhoto,
  pickStoryVideo,
  MAX_STORY_VIDEO_SECONDS,
  type OwnBackground,
  type PickOutcome,
} from '../../lib/share/storyBackground';
import StoryVideoBackground from './StoryVideoBackground';

interface ShareToInstagramSheetProps {
  visible: boolean;
  onClose: () => void;
  /** The card template to render + capture, given the ref it must forward. */
  renderCard: (ref: React.RefObject<ViewRef | null>) => React.ReactNode;
  attributionURL?: string | null;
  /** The gradient Instagram draws behind a sticker. Defaults to the look's own colors. */
  backgroundTopColor?: string;
  backgroundBottomColor?: string;
  /** The weather look (or 'recap') behind this card: its loop for video mode, its colors for the gradient. */
  look?: LoopKey;
  /** The same card as a sticker in the chosen look, given the ref it must forward. Enables sticker mode. */
  renderSticker?: (ref: React.RefObject<ViewRef | null>, variant: StickerVariant) => React.ReactNode;
}

/** Remembers whether people last shared the Card or the Clear sticker. */
const STICKER_STYLE_KEY = 'ojo.share.stickerStyle';

const STICKER_STYLES: readonly { variant: StickerVariant; label: string }[] = [
  { variant: 'sticker', label: 'Card' },
  { variant: 'clear', label: 'Clear' },
];

/**
 * How long the sheet waits for a loop before settling on the poster. A cached
 * loop resolves at once; an uncached one keeps downloading after this and is
 * ready for the next share.
 */
const VIDEO_WAIT_MS = 2000;

/** iOS 17+ only (plan rule 3); older iOS and Android keep the poster. */
const VIDEO_PLATFORM_OK =
  Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 17;

type BackgroundChoice = 'ojo' | 'photo' | 'video';

interface VideoStory {
  video: string;
  poster: string;
}

const ShareToInstagramSheet = ({
  visible,
  onClose,
  renderCard,
  attributionURL,
  backgroundTopColor,
  backgroundBottomColor,
  look,
  renderSticker,
}: ShareToInstagramSheetProps) => {
  const overlay = usePaneOverlay();
  const { ref, capture, capturing } = useShareCapture();
  const sticker = useShareCapture();
  const [error, setError] = useState<string | null>(null);
  const igAvailable = isInstagramShareAvailable();

  const stickerMode = igAvailable && !!renderSticker;
  const [stickerVariant, setStickerVariant] = useState<StickerVariant>('sticker');
  const lookColors = storyColorsFor(look);
  const topColor = backgroundTopColor ?? lookColors.top;
  const bottomColor = backgroundBottomColor ?? lookColors.bottom;

  useEffect(() => {
    storage.getItem(STICKER_STYLE_KEY).then((saved) => {
      if (saved === 'sticker' || saved === 'clear') setStickerVariant(saved);
    }).catch(() => {});
  }, []);

  const chooseStickerVariant = (variant: StickerVariant) => {
    setStickerVariant(variant);
    storage.setItem(STICKER_STYLE_KEY, variant).catch(() => {});
  };

  // Cards that aren't ready to capture yet (a clear sticker cutting out its
  // pieces) report here; the share buttons wait for them.
  const [pendingKeys, setPendingKeys] = useState<ReadonlySet<string>>(() => new Set());
  const reportPending = useCallback((key: string, pending: boolean) => {
    setPendingKeys((prev) => {
      if (prev.has(key) === pending) return prev;
      const next = new Set(prev);
      if (pending) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const videoEligible = VIDEO_PLATFORM_OK && stickerMode && !!look;
  const [videoStory, setVideoStory] = useState<VideoStory | null>(null);
  const [resolving, setResolving] = useState(false);
  const [posterLoaded, setPosterLoaded] = useState(false);
  const stickerSize = useRef<{ width: number; height: number } | null>(null);

  // Decide the mode each time the sheet opens. The loop and its poster are
  // fetched together; both must land for video mode.
  useEffect(() => {
    if (!visible || !videoEligible || !look) {
      setVideoStory(null);
      setPosterLoaded(false);
      setResolving(false);
      return;
    }
    let cancelled = false;
    const loop = loopFor(look);
    setResolving(true);
    Promise.all([ensureLocal(loop, VIDEO_WAIT_MS), ensureLocal(loop?.poster, VIDEO_WAIT_MS)])
      .then(([video, poster]) => {
        if (!cancelled) setVideoStory(video && poster ? { video, poster } : null);
      })
      .finally(() => {
        if (!cancelled) setResolving(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, videoEligible, look]);

  // The person's own photo or clip behind the sticker; null is Ojo's own background.
  const [own, setOwn] = useState<OwnBackground | null>(null);
  const [picking, setPicking] = useState(false);
  const [ownPhotoLoaded, setOwnPhotoLoaded] = useState(false);
  useEffect(() => {
    if (!visible) setOwn(null);
  }, [visible]);
  const backgroundChoices: readonly { choice: BackgroundChoice; label: string }[] = [
    { choice: 'ojo', label: 'Ojo' },
    { choice: 'photo', label: 'My photo' },
    ...(VIDEO_PLATFORM_OK ? [{ choice: 'video' as const, label: 'My video' }] : []),
  ];

  const chooseBackground = async (choice: BackgroundChoice) => {
    setError(null);
    if (choice === 'ojo') {
      setOwn(null);
      return;
    }
    // Tapping Photo or Video again picks a different one.
    setPicking(true);
    let outcome: PickOutcome;
    try {
      outcome = await (choice === 'photo' ? pickStoryPhoto() : pickStoryVideo());
    } finally {
      setPicking(false);
    }
    if (outcome.ok) {
      setOwnPhotoLoaded(false);
      setOwn(outcome.background);
    } else if (outcome.reason === 'too-long') {
      setError(`Pick a clip of ${MAX_STORY_VIDEO_SECONDS} seconds or less.`);
    } else if (outcome.reason === 'error') {
      setError(choice === 'photo' ? "Couldn't use that photo — try another." : "Couldn't use that video — try another.");
    }
  };

  // Ojo's loop only matters when it's the background.
  const loopBusy = !own && (resolving || (!!videoStory && !posterLoaded));
  const ownBusy = picking || (own?.kind === 'photo' && !ownPhotoLoaded);
  const busy = capturing || sticker.capturing || loopBusy || ownBusy || pendingKeys.size > 0;

  const onStickerLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    stickerSize.current = { width: Math.round(width * EXPORT_SCALE), height: Math.round(height * EXPORT_SCALE) };
  };

  /** Haptic + close on success, an error line on failure, nothing on cancel. */
  const settle = (result: ShareStoryOutcome) => {
    if (result.ok) {
      hapticSuccess();
      onClose();
    } else if (result.reason !== 'cancelled') {
      setError("Couldn't share — try again.");
    }
  };

  const handleShare = async () => {
    setError(null);
    try {
      if (stickerMode && stickerSize.current) {
        const stickerImage = await sticker.capture(stickerSize.current);
        const common = { stickerImage, attributionURL, backgroundTopColor: topColor, backgroundBottomColor: bottomColor };
        const result = await shareToInstagramStory(
          own?.kind === 'photo'
            ? { kind: 'photo', backgroundImage: own.uri, ...common }
            : own?.kind === 'video'
              ? { kind: 'video', backgroundVideo: own.uri, ...common }
              : videoStory
                ? { kind: 'video', backgroundVideo: videoStory.video, ...common }
                : { kind: 'sticker', ...common },
        );
        // Instagram gone since the sheet opened: share the preview as an image instead.
        if (!result.ok && (result.reason === 'not-installed' || result.reason === 'unavailable')) {
          settle(await shareImageElsewhere(await capture()));
        } else {
          settle(result);
        }
        return;
      }
      const image = await capture();
      settle(await shareToInstagramStory({
        kind: 'image',
        backgroundImage: image,
        attributionURL,
        backgroundTopColor: topColor,
        backgroundBottomColor: bottomColor,
      }));
    } catch {
      setError("Couldn't capture the card — try again.");
    }
  };

  const handleShareElsewhere = async () => {
    setError(null);
    try {
      // With a sticker `ref` is on the whole preview (background + sticker), so the PNG matches it.
      settle(await shareImageElsewhere(await capture()));
    } catch {
      setError("Couldn't capture the card — try again.");
    }
  };

  return (
    // Nothing in this sheet scrolls, so a pull anywhere on it closes it.
    <DragDismissSheet
      visible={visible}
      onClose={onClose}
      backdropStyle={styles.backdrop}
      backdropLabel='Dismiss'
      sheetStyle={[styles.sheet, overlay]}
      dragAnywhere
    >
        {/* Grabber + scaled preview of the story card */}
        <View style={styles.grabber} />
        <View style={styles.previewWrap} pointerEvents='none'>
          <SharePendingContext.Provider value={reportPending}>
            <View style={styles.previewInner}>
              {stickerMode && renderSticker ? (
                <RNView ref={ref} style={styles.videoPreview} collapsable={false}>
                  {own?.kind === 'photo' ? (
                    <Image
                      source={{ uri: own.uri }}
                      style={StyleSheet.absoluteFill}
                      resizeMode='cover'
                      onLoad={() => setOwnPhotoLoaded(true)}
                    />
                  ) : own?.kind === 'video' ? (
                    <>
                      <LinearGradient colors={[topColor, bottomColor]} style={StyleSheet.absoluteFill} />
                      <StoryVideoBackground previewUri={own.previewUri} readAccessUri={own.readAccessUri} />
                    </>
                  ) : videoStory ? (
                    <Image
                      source={{ uri: videoStory.poster }}
                      style={StyleSheet.absoluteFill}
                      onLoad={() => setPosterLoaded(true)}
                    />
                  ) : (
                    <LinearGradient colors={[topColor, bottomColor]} style={StyleSheet.absoluteFill} />
                  )}
                  <RNView onLayout={onStickerLayout}>{renderSticker(sticker.ref, stickerVariant)}</RNView>
                </RNView>
              ) : (
                renderCard(ref)
              )}
            </View>
          </SharePendingContext.Provider>
        </View>

        {stickerMode && (
          <View style={styles.styleRow}>
            <View style={styles.styleToggle} accessibilityRole='radiogroup' accessibilityLabel='Sticker style'>
              {STICKER_STYLES.map(({ variant, label }) => {
                const on = variant === stickerVariant;
                return (
                  <Pressable
                    key={variant}
                    style={[styles.styleOption, on && styles.styleOptionOn]}
                    onPress={() => chooseStickerVariant(variant)}
                    accessibilityRole='radio'
                    accessibilityLabel={label}
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.styleOptionText, on && styles.styleOptionTextOn]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.styleToggle} accessibilityRole='radiogroup' accessibilityLabel='Background'>
              {backgroundChoices.map(({ choice, label }) => {
                const on = choice === (own?.kind ?? 'ojo');
                return (
                  <Pressable
                    key={choice}
                    style={[styles.styleOption, styles.backgroundOption, on && styles.styleOptionOn]}
                    onPress={() => chooseBackground(choice)}
                    disabled={picking}
                    accessibilityRole='radio'
                    accessibilityLabel={choice === 'ojo' ? 'Ojo background' : label}
                    accessibilityHint={choice === 'ojo' ? undefined : on ? 'Picks a different one' : 'Opens your library'}
                    accessibilityState={{ selected: on, disabled: picking }}
                  >
                    <Text style={[styles.styleOptionText, on && styles.styleOptionTextOn]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.styleHint}>Move and resize it in Instagram</Text>
          </View>
        )}

        <View style={styles.actions}>
          <Pressable
            style={styles.primaryBtn}
            onPress={handleShare}
            disabled={busy}
            accessibilityRole='button'
            accessibilityLabel={busy ? 'Preparing' : (igAvailable ? 'Share to Instagram Stories' : 'Share')}
            accessibilityState={{ busy, disabled: busy }}
          >
            <Text style={styles.primaryBtnText}>
              {busy
                ? 'Preparing…'
                : igAvailable
                  ? 'Share to Instagram Stories'
                  : 'Share'}
            </Text>
          </Pressable>

          <Pressable
            style={styles.secondaryBtn}
            onPress={handleShareElsewhere}
            disabled={busy}
            accessibilityRole='button'
            accessibilityLabel='Save or share elsewhere'
            accessibilityState={{ disabled: busy }}
          >
            <Text style={styles.secondaryBtnText}>Save or share elsewhere…</Text>
          </Pressable>

          <Pressable
            style={styles.closeBtn}
            onPress={onClose}
            accessibilityRole='button'
            accessibilityLabel='Close'
          >
            <Text style={styles.closeBtnText}>Not now</Text>
          </Pressable>

          {error && <Text style={styles.hint}>{error}</Text>}
        </View>
    </DragDismissSheet>
  );
};

export default ShareToInstagramSheet;
