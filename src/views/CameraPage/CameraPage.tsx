/**
 * CameraPage — fullScreen native camera with swipe-up / gallery-button access
 * to the photo roll, plus a crop step before the ArticleModal opens.
 *
 * Lifecycle:
 *   - CameraView is mounted ONLY when the screen is focused, so the camera
 *     hardware is released the moment the user dismisses or background.
 *   - Close (X) → dismisses the fullScreenModal back to /(tabs).
 *
 * Two modes:
 *
 * Rapid capture (the Add tab and Closet's +): the camera stays open. Each shot,
 * and each photo picked from the library (several at once), joins a batch;
 * Ojo labels and uploads them one by one in the background while the person
 * keeps shooting; a strip shows the batch, and Review opens one screen
 * (BatchReview) to check them, unsure ones first, and add them all.
 * See lib/captureBatch.ts.
 *
 * One piece (?from=onboarding|gap|wear, which ask for a specific piece):
 *   shutter / swipe / gallery  →  photo, downsized, straight to ArticleModal
 *   Crop on the photo (optional) → CropPreview → back to ArticleModal
 *   Save & add another          →  camera again, with an "N added" count
 *   Save and finish             →  Closet tab (or back to where the camera was
 *                                  opened from: onboarding, Home's gap card)
 *
 * The crop step used to run on every piece. It's optional now: most photos of
 * one piece are already framed, and the extra screen was a big share of the
 * ~78 seconds a piece took. The photo is kept as shot (no background removal).
 */

import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  Pressable,
  Alert,
  AppState,
  Linking,
  View,
  Text,
  TextInput,
  Image,
  ActivityIndicator,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, CameraType, useCameraPermissions } from 'expo-camera';
import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import {
  Gesture,
  GestureDetector,
} from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  runOnJS,
} from 'react-native-reanimated';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useIsFocused } from 'expo-router';
import { Svg, Path, Circle } from 'react-native-svg';
import * as ImageManipulator from 'expo-image-manipulator';
import ArticleModal from '../../components/ArticleModal/ArticleModal';
import { useClosets } from '../../hooks/useClosets';
import { useClosetLimits } from '../../hooks/useClosetLimits';
import { FREE_ITEM_LIMIT, UPGRADE_ROUTE } from '../../config/limits';
import { hapticImpact, hapticSelection, hapticSuccess } from '../../lib/haptics';
import axios from '../../api/client';
import { auth, getErrorMessage } from '../../lib/auth';
import { useTheme } from '../../theme/ThemeContext';
import { useFoldLayout } from '../../context/FoldLayoutContext';
import { markCameraReturning } from '../../lib/cameraTabReturn';
import {
  pickImage,
  pickImages,
  showAccessDeniedAlert,
  uploadImageToR2,
  MAX_FILE_BYTES,
} from '../../lib/imageService';
import {
  importLimit,
  isAddable,
  isUnsure,
  isWorking,
  newBatchKey,
  pickType,
  roomLeft,
  undoPick,
  type BatchItem,
} from '../../lib/captureBatch';
import { identifyPhoto, applyIdentification, guessesToAsk } from '../../components/ArticleModal/identify';
import BatchReview from './BatchReview';
import { ArticleFormData, ClothingArticle } from '../../types';
import { fonts, fontSizes, fontWeights, radius, spacing } from '../../theme/tokens';

// ─── Constants ────────────────────────────────────────────────────────────────

const LIQUID_GLASS = isGlassEffectAPIAvailable();

// Swipe-up threshold: translationY more negative than this triggers gallery
const SWIPE_Y_THRESHOLD  = -60;
const SWIPE_VY_THRESHOLD = -200;

// ─── Icons ────────────────────────────────────────────────────────────────────

const FlipIcon = ({ color }: { color: string }) => (
  <Svg
    width={24} height={24} viewBox="0 0 24 24" fill="none"
    stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
  >
    <Path d="M1 4v6h6" />
    <Path d="M23 20v-6h-6" />
    <Path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4-4.64 4.36A9 9 0 0 1 3.51 15" />
  </Svg>
);

const GalleryIcon = ({ color }: { color: string }) => (
  <Svg
    width={24} height={24} viewBox="0 0 24 24" fill="none"
    stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
  >
    <Path d="M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h4" />
    <Path d="m21 15-3.1-3.1a2 2 0 0 0-2.814.014L9 18" />
    <Path d="m14 19.5 3 3 3-3" />
    <Path d="M17 22v-9" />
    <Circle cx={9} cy={10} r={2} fill={color} stroke="none" />
  </Svg>
);

const CloseIcon = ({ color }: { color: string }) => (
  <Svg
    width={22} height={22} viewBox="0 0 24 24" fill="none"
    stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"
  >
    <Path d="M18 6 6 18M6 6l12 12" />
  </Svg>
);

// ─── Permission / no-closet screens ──────────────────────────────────────────

/**
 * Shown before the system camera prompt, while the OS is still able to ask.
 *
 * One button, and it always leads to the system prompt. App Review rejected
 * build 31 (guideline 5.1.1(iv)) for the version this replaced, which labelled
 * the button "Allow Camera" and put a Cancel beside it: a screen in front of a
 * permission request may explain it, but must not read as the grant itself or
 * let the user back out before iOS asks. Declining belongs to "Don't Allow" in
 * the system alert, which lands on CameraDeniedScreen below. Don't add a second
 * action here.
 */
function CameraPrePromptScreen({ onContinue }: { onContinue: () => void }) {
  const { colors } = useTheme();
  const st = useMemo(() => makePStyles(colors), [colors]);
  return (
    <View style={st.root}>
      <Text style={st.title}>Camera Access</Text>
      <Text style={st.body}>
        Ojo uses your camera so you can photograph clothing to add to your closet.
      </Text>
      <Pressable style={st.btn} onPress={onContinue} accessibilityRole="button">
        <Text style={st.btnText}>Continue</Text>
      </Pressable>
    </View>
  );
}

/**
 * Shown once the OS will no longer ask: the user chose "Don't Allow", or camera
 * access is restricted on this device. requestPermission would resolve straight
 * back to denied without showing anything, so Settings is the only way to the
 * camera. Closing is offered here and not on the pre-prompt, because the system
 * prompt has already been shown and there is no request left to put off.
 */
function CameraDeniedScreen({
  onOpenSettings,
  onClose,
}: {
  onOpenSettings: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const st = useMemo(() => makePStyles(colors), [colors]);
  return (
    <View style={st.root}>
      <Text style={st.title}>Camera access is off</Text>
      <Text style={st.body}>
        To photograph clothing for your closet, turn on camera access for Ojo in
        Settings.
      </Text>
      <Pressable style={st.btn} onPress={onOpenSettings} accessibilityRole="button">
        <Text style={st.btnText}>Open Settings</Text>
      </Pressable>
      <Pressable style={st.linkBtn} onPress={onClose} accessibilityRole="button">
        <Text style={st.linkText}>Close</Text>
      </Pressable>
    </View>
  );
}

/**
 * Shown instead of the camera when a free account is already at its item cap.
 *
 * Deliberately placed ahead of the capture flow rather than at the save: being
 * refused after photographing, cropping and describing a garment is the worst
 * moment to meet a paywall, and the server will refuse that save regardless.
 * The copy leads with what the user keeps, because nothing is being taken away
 * — the cap only stops the next addition.
 */
function LimitReachedScreen({
  limit,
  onUpgrade,
  onCancel,
}: {
  limit: number;
  onUpgrade: () => void;
  onCancel: () => void;
}) {
  const { colors } = useTheme();
  const st = useMemo(() => makePStyles(colors), [colors]);
  return (
    <View style={st.root}>
      <Text style={st.title}>Closet full</Text>
      <Text style={st.body}>
        You've filled all {limit} free slots. Everything you've
        added stays exactly where it is — Ojo Pro lifts the cap so you can keep
        going.
      </Text>
      <Pressable style={st.btn} onPress={onUpgrade} accessibilityRole="button">
        <Text style={st.btnText}>See Ojo Pro</Text>
      </Pressable>
      <Pressable style={st.linkBtn} onPress={onCancel} accessibilityRole="button">
        <Text style={st.linkText}>Not now</Text>
      </Pressable>
    </View>
  );
}

function NoClosetScreen({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { colors } = useTheme();
  const st = useMemo(() => makePStyles(colors), [colors]);
  const inputStyle = useMemo(() => StyleSheet.create({
    input: {
      width: '100%',
      paddingVertical: 12,
      paddingHorizontal: spacing.md,
      backgroundColor: colors.glassBg,
      borderWidth: 1,
      borderColor: colors.glassBorder,
      borderRadius: radius.sm,
      color: colors.textPrimary,
      fontFamily: fonts.body,
      fontSize: fontSizes.base,
      textAlign: 'center',
    },
    errorText: {
      fontFamily: fonts.body,
      fontSize: fontSizes.xs,
      color: 'rgba(252,165,165,0.9)',
      textAlign: 'center',
    },
  }), [colors]);

  const [name, setName] = useState('My Wardrobe');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setCreating(true);
    setCreateError(null);
    try {
      await axios.post('/api/closets', { name: trimmed }, auth());
      router.replace('/(tabs)/closet');
    } catch {
      setCreateError('Could not create closet. Try again.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <View style={st.root}>
      <Text style={st.title}>No closet yet</Text>
      <Text style={st.body}>
        Name your first closet to start adding clothes.
      </Text>
      <TextInput
        style={inputStyle.input}
        value={name}
        onChangeText={setName}
        placeholder="My Wardrobe"
        placeholderTextColor={colors.textMuted}
        returnKeyType="done"
        onSubmitEditing={create}
        accessibilityLabel="Closet name"
      />
      {createError ? <Text style={inputStyle.errorText}>{createError}</Text> : null}
      <Pressable
        style={[st.btn, (creating || !name.trim()) && { opacity: 0.5 }]}
        onPress={create}
        disabled={creating || !name.trim()}
        accessibilityRole="button"
        accessibilityLabel={creating ? 'Creating closet' : 'Create closet'}
      >
        <Text style={st.btnText}>{creating ? 'Creating…' : 'Create & open closet'}</Text>
      </Pressable>
      <Pressable
        style={st.linkBtn}
        onPress={onClose}
        accessibilityRole="button"
      >
        <Text style={st.linkText}>Cancel</Text>
      </Pressable>
    </View>
  );
}

// Theme-driven version of the permission / empty-state styles. Previously
// hardcoded to dark, so the screen stayed dark when the user switched to light.
const makePStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
  StyleSheet.create({
    root: {
      flex: 1, alignItems: 'center', justifyContent: 'center',
      backgroundColor: colors.bgDefault, padding: spacing.lg, gap: spacing.md,
    },
    title: { fontFamily: fonts.display, fontSize: fontSizes.xl, color: colors.textPrimary },
    body: {
      fontFamily: fonts.body, fontSize: fontSizes.base,
      color: colors.textSecondary, textAlign: 'center',
    },
    btn: {
      paddingVertical: 14, paddingHorizontal: spacing.lg,
      borderRadius: radius.pill, backgroundColor: colors.saveBtnBg,
    },
    btnText: {
      fontFamily: fonts.body, fontSize: fontSizes.base,
      fontWeight: fontWeights.semibold, color: colors.saveBtnText,
    },
    linkBtn: { paddingVertical: 8 },
    linkText: {
      fontFamily: fonts.body, fontSize: fontSizes.sm,
      color: colors.textSecondary,
    },
  });

// ─── Captured / cropped image shapes ──────────────────────────────────────────

interface ImageData {
  uri:      string;   // base64 data URI  ("data:image/jpeg;base64,…")
  localUri: string;   // local file path
  width:    number;
  height:   number;
}

/** A blank form for a batch piece; Ojo's guess fills it in. */
const EMPTY_FORM: ArticleFormData = {
  name: '',
  clothingType: '',
  topOrBottom: '',
  clothingCategories: [],
  fabricType: '',
  color: '',
  gender: 'Unisex',
  isAccessory: false,
  merchant: '',
  imageUrl: '',
};

/** Longest edge of the photo that's uploaded when the crop is skipped. */
const MAX_PHOTO_EDGE = 1600;

/**
 * Downsize a full-resolution photo for upload. With the crop optional, a raw
 * 12 MP capture would otherwise go to the server at several megabytes, past
 * MAX_FILE_BYTES; 1600 px on the long edge is more than the closet grid and
 * the add sheet ever show.
 */
async function preparePhoto(src: { localUri: string; width: number; height: number }): Promise<ImageData> {
  const scale = Math.min(1, MAX_PHOTO_EDGE / Math.max(src.width, src.height));
  const actions: ImageManipulator.Action[] = scale < 1
    ? [{ resize: src.width >= src.height
        ? { width: Math.round(src.width * scale) }
        : { height: Math.round(src.height * scale) } }]
    : [];
  const result = await ImageManipulator.manipulateAsync(src.localUri, actions, {
    format: ImageManipulator.SaveFormat.JPEG,
    compress: 0.82,
    base64: true,
  });
  if (!result.base64) throw new Error('Could not read the photo.');
  return {
    uri:      `data:image/jpeg;base64,${result.base64}`,
    localUri: result.uri,
    width:    result.width,
    height:   result.height,
  };
}

// ─── Crop preview ─────────────────────────────────────────────────────────────
// 1:1 crop with pan-to-position. Image is rendered at a scale that just covers
// the crop frame, so panning can position any portion of the image inside it.

interface CropPreviewProps {
  image:    ImageData;
  onCancel: () => void;
  onConfirm: (cropped: ImageData) => void;
  paneWidth?: number;
}

function CropPreview({ image, onCancel, onConfirm, paneWidth }: CropPreviewProps) {
  const { width: windowW, height: screenH } = useWindowDimensions();
  // In two panes the crop stays in the left pane, clear of the fold.
  const screenW = paneWidth ?? windowW;
  const insets = useSafeAreaInsets();

  // Crop frame sized to fit screen width minus padding, capped to height region
  const FRAME_PAD = spacing.lg;
  const CONTROLS_H = 120 + (insets.bottom || 0);
  const TOP_BAR_H  = 60 + (insets.top || 0);
  const verticalRoom = screenH - CONTROLS_H - TOP_BAR_H;
  const cropSize = Math.min(screenW - FRAME_PAD * 2, verticalRoom - FRAME_PAD * 2);

  // Image area = full content area between top bar and bottom controls
  const contentTop    = TOP_BAR_H;
  const contentHeight = screenH - CONTROLS_H - TOP_BAR_H;

  // Frame coords (in screen space, relative to content area top)
  const frameX = (screenW - cropSize) / 2;
  const frameY = contentTop + (contentHeight - cropSize) / 2;

  // Image is rendered at a scale that *covers* the crop frame
  const baseScale = Math.max(cropSize / image.width, cropSize / image.height);
  const dispW = image.width  * baseScale;
  const dispH = image.height * baseScale;

  // Initial position centers image in the crop frame
  const initTX = frameX + cropSize / 2 - dispW / 2;
  const initTY = frameY + cropSize / 2 - dispH / 2;

  // Allowed pan bounds — image must always cover the frame
  const minTX = frameX + cropSize - dispW;
  const maxTX = frameX;
  const minTY = frameY + cropSize - dispH;
  const maxTY = frameY;

  const translateX = useSharedValue(initTX);
  const translateY = useSharedValue(initTY);
  const ctxX = useSharedValue(0);
  const ctxY = useSharedValue(0);

  const pan = Gesture.Pan()
    .onStart(() => {
      'worklet';
      ctxX.value = translateX.value;
      ctxY.value = translateY.value;
    })
    .onUpdate(e => {
      'worklet';
      const nx = ctxX.value + e.translationX;
      const ny = ctxY.value + e.translationY;
      translateX.value = Math.max(minTX, Math.min(maxTX, nx));
      translateY.value = Math.max(minTY, Math.min(maxTY, ny));
    });

  const animStyle = useAnimatedStyle(() => ({
    position: 'absolute',
    width: dispW,
    height: dispH,
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
    ],
  }));

  const [processing, setProcessing] = useState(false);

  const applyCrop = useCallback(async () => {
    if (processing) return;
    setProcessing(true);
    try {
      // Compute the crop region in original image natural-pixel coordinates
      const tx = translateX.value;
      const ty = translateY.value;
      const originX = Math.max(0, Math.round((frameX - tx) / baseScale));
      const originY = Math.max(0, Math.round((frameY - ty) / baseScale));
      const cropW = Math.min(
        image.width - originX,
        Math.round(cropSize / baseScale),
      );
      const cropH = Math.min(
        image.height - originY,
        Math.round(cropSize / baseScale),
      );

      const result = await ImageManipulator.manipulateAsync(
        image.localUri,
        [{ crop: { originX, originY, width: cropW, height: cropH } }],
        {
          format: ImageManipulator.SaveFormat.JPEG,
          compress: 0.85,
          base64: true,
        },
      );

      if (!result.base64) {
        throw new Error('Crop produced no image data.');
      }

      const approxBytes = result.base64.length * 0.75;
      if (approxBytes > MAX_FILE_BYTES) {
        Alert.alert('Image too large', 'Try a smaller crop region.');
        return;
      }

      onConfirm({
        uri:      `data:image/jpeg;base64,${result.base64}`,
        localUri: result.uri,
        width:    result.width,
        height:   result.height,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not crop image.';
      Alert.alert('Crop failed', msg);
    } finally {
      setProcessing(false);
    }
  }, [
    processing, translateX, translateY, frameX, frameY, baseScale,
    cropSize, image.localUri, image.width, image.height, onConfirm,
  ]);

  return (
    <View style={[cropStyles.root, paneWidth != null && { width: paneWidth }]}>
      {/* Image with pan transform */}
      <GestureDetector gesture={pan}>
        <View style={StyleSheet.absoluteFill}>
          <Animated.View style={animStyle}>
            <Image
              source={{ uri: image.uri }}
              style={{ width: dispW, height: dispH }}
              resizeMode="cover"
            />
          </Animated.View>

          {/* Frame overlay — dims everything outside the 1:1 crop region */}
          {/* Top dim */}
          <View
            style={[
              cropStyles.dim,
              { top: 0, left: 0, right: 0, height: frameY },
            ]}
          />
          {/* Bottom dim */}
          <View
            style={[
              cropStyles.dim,
              { top: frameY + cropSize, left: 0, right: 0, bottom: 0 },
            ]}
          />
          {/* Left dim */}
          <View
            style={[
              cropStyles.dim,
              { top: frameY, left: 0, width: frameX, height: cropSize },
            ]}
          />
          {/* Right dim */}
          <View
            style={[
              cropStyles.dim,
              {
                top: frameY,
                left: frameX + cropSize,
                right: 0,
                height: cropSize,
              },
            ]}
          />
          {/* Frame border */}
          <View
            style={[
              cropStyles.frame,
              { top: frameY, left: frameX, width: cropSize, height: cropSize },
            ]}
            pointerEvents="none"
          />
        </View>
      </GestureDetector>

      {/* Top bar — title only */}
      <View
        style={[cropStyles.topBar, { paddingTop: (insets.top || 0) + 12 }]}
        pointerEvents="box-none"
      >
        <Text style={cropStyles.topTitle}>Crop</Text>
        <Text style={cropStyles.topHint}>Drag to position</Text>
      </View>

      {/* Bottom controls */}
      <View
        style={[
          cropStyles.bottomBar,
          { paddingBottom: (insets.bottom || 0) + 16 },
        ]}
      >
        <Pressable
          style={cropStyles.secondaryBtn}
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel crop"
        >
          <Text style={cropStyles.secondaryBtnText}>Cancel</Text>
        </Pressable>
        <Pressable
          style={[cropStyles.primaryBtn, processing && { opacity: 0.5 }]}
          onPress={applyCrop}
          disabled={processing}
          accessibilityRole="button"
          accessibilityLabel={processing ? 'Processing crop' : 'Use this crop'}
          accessibilityState={{ busy: processing }}
        >
          {processing ? (
            <ActivityIndicator color="#0D1B2A" />
          ) : (
            <Text style={cropStyles.primaryBtnText}>Use crop</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const cropStyles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },
  dim: {
    position: 'absolute',
    backgroundColor: 'rgba(0,0,0,0.62)',
  },
  frame: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.95)',
    borderRadius: 2,
  },
  topBar: {
    position: 'absolute',
    top: 0, left: 0, right: 0,
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingBottom: 8,
    gap: 2,
  },
  topTitle: {
    fontFamily: fonts.display,
    fontSize: fontSizes.lg,
    color: '#fff',
  },
  topHint: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: 'rgba(255,255,255,0.55)',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  secondaryBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
  },
  secondaryBtnText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.base,
    fontWeight: fontWeights.medium,
    color: 'rgba(255,255,255,0.92)',
  },
  primaryBtn: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
  },
  primaryBtnText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.base,
    fontWeight: fontWeights.semibold,
    color: '#0D1B2A',
  },
});

// ─── Main component ───────────────────────────────────────────────────────────

export default function CameraPage() {
  const insets    = useSafeAreaInsets();
  const { colors } = useTheme();
  const fold = useFoldLayout();
  const twoPane = fold.mode === 'two-pane' && fold.axis === 'row' && fold.panes !== null;
  const primaryWidth = twoPane && fold.panes ? fold.panes.primary.width : undefined;
  // Messages that replace the camera sit in the right pane, away from the fold.
  const inSecondaryPane = (node: React.ReactNode) =>
    twoPane || insets.right > 0 ? (
      <View style={{ flex: 1, paddingLeft: primaryWidth ?? 0, paddingRight: insets.right, backgroundColor: colors.bgDefault }}>
        {node}
      </View>
    ) : node;
  const router    = useRouter();
  const isFocused = useIsFocused();
  const cameraRef = useRef<CameraView>(null);

  // Optional ?return=/(tabs)/<path> — set by the camera-tab redirect at
  // app/(tabs)/camera.tsx. When present, dismissing the modal navigates to
  // that path so the user doesn't land back on the redirect placeholder.
  // When absent (e.g. opened from the Closet add button), dismiss simply
  // pops the modal so the caller's tab stays selected.
  // ?from=onboarding|gap|wear — opened from a screen the person should land back on
  // after Save and finish, instead of the Closet tab. ?hint= is the line shown
  // over the viewfinder ("Snap your rain jacket").
  const { return: returnParam, closetId: closetIdParam, from: fromParam, hint: hintParam } =
    useLocalSearchParams<{ return?: string; closetId?: string; from?: string; hint?: string }>();

  const [permission, requestPermission, getPermission] = useCameraPermissions();

  // The hook reads the permission once, on mount. Without this, someone who
  // goes from CameraDeniedScreen to Settings and turns the camera on comes back
  // to a screen still telling them it's off.
  useEffect(() => {
    const sub = AppState.addEventListener('change', next => {
      if (next === 'active') getPermission();
    });
    return () => sub.remove();
  }, [getPermission]);

  const [facing,     setFacing]     = useState<CameraType>('back');
  const [capturing,  setCapturing]  = useState(false);
  // The full-resolution original, kept so Crop works from the best pixels.
  const [original,   setOriginal]   = useState<ImageData | null>(null);
  // What the add sheet shows and uploads: downsized, or the crop of `original`.
  const [photo,      setPhoto]      = useState<ImageData | null>(null);
  const [cropping,   setCropping]   = useState(false);
  const [addedCount, setAddedCount] = useState(0);

  // Rapid capture: on unless the camera was opened to ask for one piece.
  const rapid = !fromParam;
  const [batch,      setBatch]      = useState<BatchItem[]>([]);
  const [reviewing,  setReviewing]  = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [adding,     setAdding]     = useState(false);
  const [batchNote,  setBatchNote]  = useState<string | null>(null);
  const workingRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);

  const { closets, loading: closetsLoading, addArticle, createCloset } = useClosets();
  const { canAddItem, itemLimit, itemCount } = useClosetLimits();
  // Pieces this sitting can still take before the free cap.
  const room = roomLeft(itemCount, itemLimit, batch.length);
  // Prefer the closet the user launched from (passed by the Closet tab's add
  // chooser); fall back to the preferred/first closet for the global Add tab.
  const targetCloset = useMemo(
    () =>
      (closetIdParam ? closets.find(c => c._id === closetIdParam) : null) ??
      closets.find(c => c.isPreferred) ??
      closets[0] ??
      null,
    [closets, closetIdParam],
  );

  const dismiss = useCallback(() => {
    if (returnParam) {
      // Came from the camera-tab redirect. dismissTo pops the modal but leaves
      // the placeholder tab active, so it re-focuses. The flag tells it to move
      // on to the return path instead of opening the camera again.
      markCameraReturning();
      router.dismissTo(returnParam as any);
    } else if (router.canDismiss()) {
      // Came from a non-tab entry (e.g. Closet add button) — just pop;
      // the caller's tab stays selected underneath.
      router.dismiss();
    } else {
      router.back();
    }
  }, [router, returnParam]);

  // After Save and finish: back to the screen that opened the camera when it
  // asked for that, otherwise the Closet tab, where the new pieces are.
  const finish = useCallback(() => {
    if (fromParam) {
      dismiss();
      return;
    }
    // dismissTo is essential when returnParam is set (came from the camera
    // tab): otherwise the camera-tab placeholder would re-focus and re-push
    // the modal.
    router.dismissTo('/(tabs)/closet');
  }, [fromParam, dismiss, router]);

  // ✕ after adding pieces counts as finishing, so they're on screen next. With
  // an unsaved batch it asks first rather than dropping the photos silently.
  const leave = addedCount > 0 ? finish : dismiss;
  const closeCamera = useCallback(() => {
    if (batch.length === 0) {
      leave();
      return;
    }
    Alert.alert(
      `Discard ${batch.length} piece${batch.length === 1 ? '' : 's'}?`,
      "They haven't been added to your closet yet.",
      [
        { text: 'Review them', onPress: () => setReviewing(true) },
        { text: 'Discard', style: 'destructive', onPress: leave },
      ],
    );
  }, [batch.length, leave]);

  // ── Batch: background labelling and upload ─────────────────────────────────
  const updateItem = useCallback((key: string, patch: Partial<BatchItem>) => {
    if (!mountedRef.current) return;
    setBatch(prev => prev.map(i => (i.key === key ? { ...i, ...patch } : i)));
  }, []);

  const addToBatch = useCallback((src: { localUri: string; width: number; height: number }) => {
    setBatch(prev => [
      ...prev,
      {
        key: newBatchKey(),
        localUri: src.localUri,
        dataUri: '',
        width: src.width,
        height: src.height,
        status: 'waiting',
        form: { ...EMPTY_FORM },
      },
    ]);
  }, []);

  // One piece at a time, in shooting order: downsize, label, upload. One at a
  // time keeps the classifier and the network from competing with the camera.
  useEffect(() => {
    if (workingRef.current) return;
    const next = batch.find(i => i.status === 'waiting');
    const closetId = targetCloset?._id;
    if (!next || !closetId) return;
    workingRef.current = true;
    (async () => {
      let item = next;
      try {
        updateItem(item.key, { status: 'identifying' });
        const prepared = await preparePhoto(item);
        item = { ...item, localUri: prepared.localUri, dataUri: prepared.uri, width: prepared.width, height: prepared.height };
        updateItem(item.key, { localUri: item.localUri, dataUri: item.dataUri, width: item.width, height: item.height });
        try {
          const result = await identifyPhoto(item.localUri, item.width, item.height);
          item = { ...item, form: applyIdentification(item.form, result) };
          updateItem(item.key, { form: item.form, guesses: guessesToAsk(result) });
        } catch {
          // No guess: the piece still uploads and asks for a type in review.
        }
        updateItem(item.key, { status: 'uploading' });
        const url = await uploadImageToR2(item.dataUri, closetId);
        updateItem(item.key, url
          ? { status: 'ready', imageUrl: url, form: { ...item.form, imageUrl: url } }
          : { status: 'failed', error: "The photo didn't upload. Tap to try again." });
      } catch (err) {
        updateItem(item.key, { status: 'failed', error: getErrorMessage(err, "Couldn't read this photo. Tap to try again.") });
      } finally {
        workingRef.current = false;
        // Wake the effect for the next waiting piece.
        if (mountedRef.current) setBatch(prev => [...prev]);
      }
    })();
  }, [batch, targetCloset, updateItem]);

  const retryItem = useCallback((key: string) => {
    updateItem(key, { status: 'waiting', error: undefined });
  }, [updateItem]);

  const pickItemType = useCallback((key: string, type: string) => {
    hapticSelection();
    setBatch(prev => prev.map(i => (i.key === key ? pickType(i, type) : i)));
  }, []);

  const undoItemPick = useCallback((key: string) => {
    setBatch(prev => prev.map(i => (i.key === key ? undoPick(i) : i)));
  }, []);

  const removeItem = useCallback((key: string) => {
    setBatch(prev => {
      const next = prev.filter(i => i.key !== key);
      if (next.length === 0) setReviewing(false);
      return next;
    });
  }, []);

  // Add every piece that's ready, in shooting order. If the server refuses one
  // (the cap was reached from another device, or the network dropped), stop,
  // keep what was added, and say how many weren't.
  const addBatch = useCallback(async () => {
    const closetId = targetCloset?._id;
    if (!closetId || adding) return;
    const ready = batch.filter(isAddable);
    setAdding(true);
    setBatchNote(null);
    const added = new Set<string>();
    let failure: string | null = null;
    for (const item of ready) {
      try {
        await addArticle(closetId, {
          ...item.form,
          imageUrl: item.imageUrl ?? item.form.imageUrl,
          clothingCategory: item.form.clothingCategories[0] ?? '',
        });
        added.add(item.key);
      } catch (err) {
        failure = getErrorMessage(err, "Couldn't add this piece.");
        break;
      }
    }
    if (!mountedRef.current) return;
    setAdding(false);
    setAddedCount(n => n + added.size);
    const left = batch.filter(i => !added.has(i.key));
    setBatch(left);
    if (left.length === 0) {
      hapticSuccess();
      finish();
      return;
    }
    const notAdded = left.length;
    setBatchNote(
      failure
        ? `Added ${added.size}. ${notAdded} weren't added: ${failure}`
        : `Added ${added.size}. ${notAdded} still need${notAdded === 1 ? 's' : ''} a look.`,
    );
  }, [targetCloset, adding, batch, addArticle, finish]);

  // Downsize and open the add sheet. Shared by the shutter and the library.
  const openPhoto = useCallback(async (src: ImageData) => {
    try {
      const prepared = await preparePhoto(src);
      setOriginal(src);
      setPhoto(prepared);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not read the photo.';
      Alert.alert('Photo failed', msg);
    }
  }, []);

  // ── Capture from camera ────────────────────────────────────────────────────
  const handleCapture = useCallback(async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    try {
      const shot = await cameraRef.current.takePictureAsync({
        quality: 0.85,
        base64: false,    // base64 added when downsized — keep capture light
        exif: false,
      });
      if (!shot?.uri) return;
      hapticImpact();   // tactile "thunk" confirming the shutter fired
      if (rapid) {
        // Straight into the batch; the camera is ready for the next piece.
        addToBatch({ localUri: shot.uri, width: shot.width, height: shot.height });
        return;
      }
      await openPhoto({
        uri:      shot.uri,           // local URI is enough for display and crop
        localUri: shot.uri,
        width:    shot.width,
        height:   shot.height,
      });
    } catch (err) {
      Alert.alert('Capture failed', 'Could not take a photo. Please try again.');
    } finally {
      setCapturing(false);
    }
  }, [capturing, openPhoto, rapid, addToBatch]);

  // ── Pick from gallery ──────────────────────────────────────────────────────
  const handleGallery = useCallback(async () => {
    if (rapid) {
      // Batch import: several photos at once, up to IMPORT_MAX or the free
      // slots left, whichever is smaller.
      if (room <= 0) {
        Alert.alert('No free slots left', 'Add or remove the pieces in this batch first.');
        return;
      }
      const picked = await pickImages(importLimit(room));
      if (picked.denied) {
        showAccessDeniedAlert('library');
        return;
      }
      if (picked.error) {
        Alert.alert('Error', picked.error);
        return;
      }
      picked.photos.slice(0, importLimit(room)).forEach(addToBatch);
      if (picked.photos.length > 0) setReviewing(true);
      return;
    }
    // No forced square crop here either: the photo comes as it is and is
    // downsized like a capture; Crop on the add sheet is there if wanted.
    const result = await pickImage({ crop: false });
    if (result.denied) {
      showAccessDeniedAlert('library');
      return;
    }
    if (result.error) {
      Alert.alert('Error', result.error);
      return;
    }
    if (result.uri && result.localUri && result.width && result.height) {
      setCapturing(true);
      try {
        await openPhoto({
          uri:      result.uri,
          localUri: result.localUri,
          width:    result.width,
          height:   result.height,
        });
      } finally {
        setCapturing(false);
      }
    }
  }, [openPhoto, rapid, room, addToBatch]);

  // ── Swipe-up gesture → gallery ────────────────────────────────────────────
  const swipeUp = Gesture.Pan().onEnd(e => {
    'worklet';
    if (
      e.translationY < SWIPE_Y_THRESHOLD &&
      e.velocityY < SWIPE_VY_THRESHOLD
    ) {
      runOnJS(handleGallery)();
    }
  });

  // ── ArticleModal handlers ──────────────────────────────────────────────────
  const handleModalClose = useCallback(() => {
    // Closing the sheet drops the photo and goes back to the camera.
    setPhoto(null);
    setOriginal(null);
  }, []);

  const handleModalSubmit = useCallback(
    async (data: ArticleFormData, opts?: { another?: boolean }) => {
      // First-ever item with no closet yet: create a default closet on the fly
      // instead of silently dropping the save (the old dead end — the form
      // just did nothing). Errors propagate to ArticleModal's inline error.
      const closetId =
        targetCloset?._id ?? (await createCloset('My Closet'))._id;
      await addArticle(closetId, data);
      setPhoto(null);
      setOriginal(null);
      if (opts?.another) {
        // Camera stays open for the next piece. If that was the last free
        // slot, the cap guard below swaps the camera for the limit screen.
        hapticSuccess();
        setAddedCount(n => n + 1);
        return;
      }
      finish();
    },
    [targetCloset, addArticle, createCloset, finish],
  );

  // ─── Guards ─────────────────────────────────────────────────────────────────
  // Order matters: the closet count has to load before the cap can be judged,
  // and the cap is judged before the camera permission prompt — there is no
  // point asking for camera access to take a photo that cannot be saved.
  if (closetsLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center',
                     backgroundColor: '#0F172A' }}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }
  if (!canAddItem) {
    return inSecondaryPane(
      <LimitReachedScreen
        limit={itemLimit ?? FREE_ITEM_LIMIT}
        onUpgrade={() => router.replace({ pathname: UPGRADE_ROUTE, params: { from: 'items' } } as any)}
        onCancel={closeCamera}
      />,
    );
  }
  if (!permission) return null;
  if (!permission.granted) {
    return inSecondaryPane(
      permission.canAskAgain ? (
        <CameraPrePromptScreen onContinue={requestPermission} />
      ) : (
        <CameraDeniedScreen
          onOpenSettings={() => Linking.openSettings()}
          onClose={dismiss}
        />
      ),
    );
  }
  if (!targetCloset) return inSecondaryPane(<NoClosetScreen onClose={dismiss} />);

  // ── Batch review ───────────────────────────────────────────────────────────
  if (reviewing && batch.length > 0) {
    const editing = editingKey ? batch.find(i => i.key === editingKey) : null;
    return inSecondaryPane(
      <>
        <BatchReview
          items={batch}
          adding={adding}
          message={batchNote}
          onBack={() => { setReviewing(false); setBatchNote(null); }}
          onEdit={setEditingKey}
          onPickType={pickItemType}
          onUndoPick={undoItemPick}
          onRemove={removeItem}
          onRetry={retryItem}
          onAddAll={addBatch}
        />
        {editing ? (
          // The regular form, prefilled, for one piece in the batch. Saving
          // here only updates the batch; nothing reaches the closet until
          // "Add N pieces".
          <ArticleModal
            key={editing.key}
            closetId={targetCloset._id}
            initialData={{ ...editing.form, _id: editing.key, imageUrl: editing.imageUrl ?? '' } as unknown as ClothingArticle}
            onClose={() => setEditingKey(null)}
            onSubmit={async (data) => {
              updateItem(editing.key, {
                form: { ...data, identificationConfidence: 1 },
                // Saved in the form: Undo would throw these edits away.
                beforePick: undefined,
                imageUrl: data.imageUrl || editing.imageUrl,
              });
              setEditingKey(null);
            }}
            onDelete={async () => {
              removeItem(editing.key);
              setEditingKey(null);
            }}
          />
        ) : null}
      </>,
    );
  }

  // ── Optional crop, opened from the add sheet ──────────────────────────────
  if (photo && original && cropping) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <CropPreview
          image={original}
          onCancel={() => setCropping(false)}
          onConfirm={(croppedImg) => {
            setPhoto(croppedImg);
            setCropping(false);
          }}
          paneWidth={primaryWidth}
        />
      </View>
    );
  }

  // ── Control bar (bottom) ───────────────────────────────────────────────────
  const iconColor = 'rgba(255,255,255,0.92)';
  const barBottom = insets.bottom + spacing.md;

  const ControlBar = () => {
    const inner = (
      <View style={st.barInner}>
        <Pressable
          style={st.sideBtn}
          onPress={handleGallery}
          accessibilityRole="button"
          accessibilityLabel="Open photo library"
        >
          <GalleryIcon color={iconColor} />
        </Pressable>

        <Pressable
          style={[st.shutter, (capturing || (rapid && room <= 0)) && { opacity: 0.6 }]}
          onPress={handleCapture}
          disabled={capturing || (rapid && room <= 0)}
          accessibilityRole="button"
          accessibilityLabel="Take photo"
        >
          <View style={st.shutterInner} />
        </Pressable>

        <Pressable
          style={st.sideBtn}
          onPress={() => setFacing(f => (f === 'back' ? 'front' : 'back'))}
          accessibilityRole="button"
          accessibilityLabel="Flip camera"
        >
          <FlipIcon color={iconColor} />
        </Pressable>
      </View>
    );

    return (
      <View style={[st.barWrap, { bottom: barBottom }]}>
        {LIQUID_GLASS ? (
          <GlassView
            glassEffectStyle="regular"
            colorScheme="dark"
            style={st.barGlass}
          >
            {inner}
          </GlassView>
        ) : (
          <BlurView tint="dark" intensity={70} style={st.barBlur}>
            <View style={[StyleSheet.absoluteFill, st.barOverlay]} />
            {inner}
          </BlurView>
        )}
      </View>
    );
  };

  // ── Close button (top-left) — dismisses the camera modal back to (tabs) ──
  const closeTop = (insets.top || 0) + 8;

  const CloseButton = () => {
    const inner = (
      <View style={st.closeInner}>
        <CloseIcon color={'rgba(255,255,255,0.95)'} />
      </View>
    );
    return (
      <Pressable
        style={[st.closeWrap, { top: closeTop }]}
        onPress={closeCamera}
        accessibilityRole="button"
        accessibilityLabel="Close camera and return"
        hitSlop={8}
      >
        {LIQUID_GLASS ? (
          <GlassView
            glassEffectStyle="regular"
            colorScheme="dark"
            style={st.closeGlass}
          >
            {inner}
          </GlassView>
        ) : (
          <BlurView tint="dark" intensity={60} style={st.closeBlur}>
            <View style={[StyleSheet.absoluteFill, st.closeOverlay]} />
            {inner}
          </BlurView>
        )}
      </Pressable>
    );
  };

  return (
    <View style={[st.root, twoPane && { flexDirection: 'row' }]}>
      <View style={twoPane ? { width: primaryWidth } : { flex: 1 }}>
      <GestureDetector gesture={swipeUp}>
        <View style={StyleSheet.absoluteFill}>
          {/* Mount the live camera ONLY when this screen is focused.
              When unfocused (modal dismissed or backgrounded), the hardware
              is released. */}
          {isFocused ? (
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing={facing}
            />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]} />
          )}

          {/* Swipe hint above the control bar */}
          {batch.length === 0 ? (
            <View style={[st.swipeHint, { bottom: barBottom + 80 }]}>
              <Text style={st.swipeHintText}>↑  swipe for library</Text>
            </View>
          ) : null}

          {capturing ? (
            <View style={st.busy} pointerEvents="none">
              <ActivityIndicator color="#fff" size="large" />
            </View>
          ) : null}
        </View>
      </GestureDetector>

      {/* What to shoot, or how many pieces this sitting has. */}
      {batch.length > 0 || addedCount > 0 || hintParam ? (
        <View style={[st.topPill, { top: closeTop + 7 }]} pointerEvents="none">
          <Text style={st.topPillText} accessibilityLiveRegion="polite">
            {batch.length > 0
              ? `${batch.length} in this batch${Number.isFinite(room) && room <= 3 ? ` · ${room} free slot${room === 1 ? '' : 's'} left` : ''}`
              : addedCount > 0
                ? `${addedCount} added · next piece`
                : hintParam}
          </Text>
        </View>
      ) : null}

      {/* The batch so far, newest last, and the way to review it. */}
      {rapid && batch.length > 0 ? (
        <View style={[st.strip, { bottom: barBottom + 104 }]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={st.stripRow}
            style={{ flex: 1 }}
          >
            {batch.map(item => (
              <View key={item.key} style={st.mini}>
                <Image source={{ uri: item.localUri }} style={st.miniImg} />
                {isWorking(item) ? (
                  <View style={st.miniBusy}><ActivityIndicator size="small" color="#fff" /></View>
                ) : item.status === 'failed' || isUnsure(item) ? (
                  <View style={st.miniFlag}><Text style={st.miniFlagText}>{item.status === 'failed' ? '!' : '?'}</Text></View>
                ) : null}
              </View>
            ))}
          </ScrollView>
          <Pressable
            style={st.reviewBtn}
            onPress={() => setReviewing(true)}
            accessibilityRole="button"
            accessibilityLabel={`Review ${batch.length} piece${batch.length === 1 ? '' : 's'}`}
          >
            <Text style={st.reviewBtnText}>Review {batch.length}</Text>
          </Pressable>
        </View>
      ) : null}

      <CloseButton />
      <ControlBar />
      </View>

      {/* Add sheet — opens as soon as a photo is taken or picked. Keyed by
          the photo so a crop restarts identification and the upload. */}
      {photo && (twoPane ? (
        <View style={{ flex: 1, paddingRight: insets.right, backgroundColor: colors.bgDefault }}>
          <ArticleModal
            key={photo.localUri}
            inline
            quick
            addedCount={addedCount}
            closetId={targetCloset._id}
            onClose={handleModalClose}
            onSubmit={handleModalSubmit}
            onCrop={() => setCropping(true)}
            initialImageData={photo}
          />
        </View>
      ) : (
        <ArticleModal
          key={photo.localUri}
          quick
          addedCount={addedCount}
          closetId={targetCloset._id}
          onClose={handleModalClose}
          onSubmit={handleModalSubmit}
          onCrop={() => setCropping(true)}
          initialImageData={photo}
        />
      ))}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const st = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },

  // Close (X) — top-left
  closeWrap: {
    position: 'absolute',
    left: spacing.md,
    width: 42, height: 42,
    borderRadius: 21,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 8,
  },
  closeGlass: {
    width: '100%', height: '100%',
    borderRadius: 21,
    alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden',
  },
  closeBlur: {
    width: '100%', height: '100%',
    borderRadius: 21,
    alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  closeOverlay: {
    borderRadius: 21,
    backgroundColor: 'rgba(10,10,20,0.55)',
  },
  closeInner: {
    width: '100%', height: '100%',
    alignItems: 'center', justifyContent: 'center',
  },

  // Control bar
  barWrap: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    borderRadius: radius.pill,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 12,
  },
  barGlass: {
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  barBlur: {
    borderRadius: radius.pill,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  barOverlay: {
    borderRadius: radius.pill,
    backgroundColor: 'rgba(10,10,20,0.55)',
  },
  barInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: spacing.lg,
  },

  sideBtn: {
    width: 48, height: 48,
    alignItems: 'center', justifyContent: 'center',
  },

  // Shutter — white ring with white fill
  shutter: {
    width: 72, height: 72,
    borderRadius: 36,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.90)',
    alignItems: 'center', justifyContent: 'center',
  },
  shutterInner: {
    width: 58, height: 58,
    borderRadius: 29,
    backgroundColor: 'rgba(255,255,255,0.92)',
  },

  swipeHint: {
    position: 'absolute',
    alignSelf: 'center',
  },
  busy: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  strip: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: 6,
    borderRadius: radius.md,
    backgroundColor: 'rgba(10,10,20,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  stripRow: { gap: 6, alignItems: 'center' },
  mini: { width: 44, height: 44, borderRadius: 10, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.12)' },
  miniImg: { width: '100%', height: '100%' },
  miniBusy: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)',
  },
  miniFlag: {
    position: 'absolute', top: 3, right: 3, width: 15, height: 15, borderRadius: 7.5,
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#FBBF24',
  },
  miniFlagText: { fontSize: 10, fontWeight: '700', color: '#1f1400' },
  reviewBtn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.93)',
  },
  reviewBtnText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.semibold,
    color: '#0D1B2A',
  },
  topPill: {
    position: 'absolute',
    alignSelf: 'center',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(10,10,20,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  topPillText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.sm,
    fontWeight: fontWeights.semibold,
    color: '#fff',
  },
  swipeHintText: {
    fontFamily: fonts.body,
    fontSize: fontSizes.xs,
    color: 'rgba(255,255,255,0.40)',
    letterSpacing: 0.3,
  },
});
