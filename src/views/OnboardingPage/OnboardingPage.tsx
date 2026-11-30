import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Animated, Image,
  ScrollView, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Svg, Path, Circle } from 'react-native-svg';
import { View, Text, Pressable, GlassCard, GlassGroup, AppSlider } from '../../components/primitives';
import OjoLogoIcon from '../../components/icons/OjoLogoIcon';
import { BrandPane } from '../../components/layout/BrandPane';
import { useFoldLayout } from '../../context/FoldLayoutContext';
import { useSettings } from '../../hooks/useSettings';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { markOnboardingComplete } from '../../lib/onboarding';
import CityAutocomplete from '../../features/settings/components/CityAutocomplete';
import { getCurrentLocation } from '../../lib/location';
import { coarsen } from '../../lib/coarseLocation';
import { reverseGeocode } from '../../lib/geocoding';
import {
  requestPermission, registerPushToken, NOTIF_DEFAULTS, localHourToUTC, deviceTimeZone,
} from '../../lib/notifications';
import { hapticSuccess } from '../../lib/haptics';
import { auth } from '../../lib/auth';
import axios from '../../api/client';
import { spacing, radius } from '../../theme/tokens';
import { fToC, cToF } from '../../lib/units';
import { useTheme } from '../../theme/ThemeContext';
import { ColorTokens } from '../../theme/tokens';
import { makeStyles } from './OnboardingPage.styles';
import { GENDERS } from '../../lib/colors/palettes';
import { useClosets } from '../../hooks/useClosets';
import { roleOf } from '../../lib/outfit/roles';
import type { OutfitRole } from '../../lib/outfit/types';
import GarmentSilhouette from '../../components/GarmentSilhouette';

const STYLES_LIST = ['Casual', 'Business Casual', 'Formal', 'Athletic', 'Streetwear', 'Minimalist'];
const TEMP_UNITS  = ['Imperial', 'Metric'] as const;
/** Morning Brief hour turned on by onboarding, in the user's own time zone. */
const BRIEF_HOUR_LOCAL = 7;
/**
 * Step 3's first outfit. A dress counts as both top and bottom; a sweater or
 * hoodie counts as the top, since plenty of people wear one over nothing else
 * worth photographing.
 */
const FIRST_OUTFIT: {
  key: string; label: string; add: string; hint: string; ghost: string; roles: OutfitRole[];
}[] = [
  { key: 'top',    label: 'Top',    add: 'Add a top',    hint: 'Snap a top you wear',          ghost: 'T-Shirt',  roles: ['top', 'midLayer', 'fullBody'] },
  { key: 'bottom', label: 'Bottom', add: 'Add a bottom', hint: 'Snap a bottom you wear',       ghost: 'Jeans',    roles: ['bottom', 'fullBody'] },
  { key: 'shoes',  label: 'Shoes',  add: 'Add shoes',    hint: 'Snap the shoes you wear most', ghost: 'Sneakers', roles: ['footwear'] },
];

/**
 * Six steps: Welcome → Location → First outfit → Preferences → Notifications → Done.
 *
 * Step 3 used to ask for a closet name and nothing else, so people finished
 * onboarding with an empty closet and a Home screen that couldn't dress them.
 * It now asks for one outfit's worth of pieces (top, bottom, shoes) through
 * the regular camera, and names the closet "My Closet" itself. "Skip for now"
 * is on this step, before any camera permission screen, which keeps the
 * one-button pre-permission rule App Review enforced on build 31.
 *
 * Location is step 2 because it is the app's most fundamental input — no
 * coordinates, no weather, no recommendation — and because Welcome has just
 * told the user Ojo dresses them for their weather, so the ask is motivated at
 * the moment it lands. It used to happen implicitly on the first Home render,
 * where the OS prompt appeared with no explanation while the weather HUD was
 * already trying to load, and a denial left a screen that silently fell back to
 * whatever city was in settings.
 *
 * Manual city search sits alongside the permission button rather than behind a
 * "denied" branch: someone who declines the OS prompt must not hit a dead end.
 */
const TOTAL_STEPS = 6;

// Notification types surfaced on the enable step, so users see the value
// before the OS permission prompt appears.
const NOTIF_HIGHLIGHTS: { emoji: string; title: string; desc: string }[] = [
  { emoji: '🌅', title: 'Morning Outfit Brief', desc: 'Your weather and outfit, ready when you wake up.' },
  { emoji: '🌧️', title: 'Weather Change Alert', desc: 'A heads-up when rain or a cold front moves in.' },
  { emoji: '🌡️', title: 'Temperature Swing Warning', desc: 'Know when to layer up before you head out.' },
  { emoji: '🧥', title: 'Missing Piece Heads-up', desc: "An evening note, at most twice a week, when tomorrow needs something Ojo hasn't seen in your closet." },
];

interface Props { onComplete?: () => void; }

// ── Step progress dots ────────────────────────────────────────────────────────
const Dots = ({ step, colors }: { step: number; colors: ColorTokens }) => (
  <View style={{ flexDirection: 'row', gap: 6, marginBottom: spacing.xs }}>
    {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
      <View
        key={i}
        style={[
          { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.glassBorder },
          i === step - 1 && { width: 18, borderRadius: radius.pill, backgroundColor: colors.saveBtnBg },
          i < step - 1  && { backgroundColor: 'rgba(52,211,153,0.65)' },
        ]}
      />
    ))}
  </View>
);

// ── Circular icon container ───────────────────────────────────────────────────
const StepIcon = ({ children, colors }: { children: React.ReactNode; colors: ColorTokens }) => (
  <View style={{
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: colors.glassBg, borderWidth: 1, borderColor: colors.glassBorder,
    alignItems: 'center', justifyContent: 'center',
  }}>{children}</View>
);

// ── Arrow icon used inside primary buttons ────────────────────────────────────
const ArrowRight = ({ color }: { color: string }) => (
  <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
    <Path
      d="M3 8h10M9 4l4 4-4 4"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

// ── Animated loading dots (final step) ────────────────────────────────────────
const LoadingDots = ({ colors }: { colors: ColorTokens }) => {
  const anims = useRef([
    new Animated.Value(0.4),
    new Animated.Value(0.4),
    new Animated.Value(0.4),
  ]).current;

  useEffect(() => {
    const loops = anims.map((a, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 200),
          Animated.timing(a, { toValue: 1,   duration: 400, useNativeDriver: true }),
          Animated.timing(a, { toValue: 0.4, duration: 400, useNativeDriver: true }),
        ]),
      ),
    );
    loops.forEach(l => l.start());
    return () => loops.forEach(l => l.stop());
  }, []);

  return (
    <View style={{ flexDirection: 'row', gap: 6, marginTop: spacing.sm }}>
      {anims.map((a, i) => (
        <Animated.View key={i} style={[{
          width: 7, height: 7, borderRadius: 3.5,
          backgroundColor: colors.glassBorder,
        }, { opacity: a }]} />
      ))}
    </View>
  );
};


// ─────────────────────────────────────────────────────────────────────────────

export default function OnboardingPage({ onComplete }: Props) {
  const { colors } = useTheme();
  const st = useMemo(() => makeStyles(colors), [colors]);
  const { settings, saveSettings } = useSettings();
  const reduceMotion = useReduceMotion();

  const twoPane = useFoldLayout().mode === 'two-pane';
  const [step, setStep] = useState(1);

  const [cityLabel,  setCityLabel]  = useState<string | null>(settings.location || null);
  const [hasCoords,  setHasCoords]  = useState<boolean>(settings.lat != null && settings.lon != null);
  const [locLoading, setLocLoading] = useState(false);
  const [locErr,     setLocErr]     = useState<string | null>(null);

  const router = useRouter();
  const { closets, preferred, createCloset } = useClosets();
  const [closetErr,     setClosetErr]     = useState<string | null>(null);
  const [openingCamera, setOpeningCamera] = useState(false);
  // Photos that failed to load fall back to the garment drawing, as in Closet.
  const [brokenImgs, setBrokenImgs] = useState<ReadonlySet<string>>(new Set());

  // The newest piece filling each slot, read live from the shared closet
  // store, so a piece saved in the camera shows here the moment it lands.
  const firstCloset = preferred ?? closets[0] ?? null;
  const slotPieces = useMemo(() => {
    const arts = firstCloset?.articles ?? [];
    return FIRST_OUTFIT.map(slot => {
      for (let i = arts.length - 1; i >= 0; i--) {
        if (slot.roles.includes(roleOf(arts[i]))) return arts[i];
      }
      return null;
    });
  }, [firstCloset]);
  const filledCount = slotPieces.filter(Boolean).length;
  const nextSlot = slotPieces.findIndex(p => !p);
  const outfitDone = nextSlot === -1;

  const [styleChoice,  setStyleChoice]  = useState<string[]>(settings.clothingStyles?.length ? settings.clothingStyles : ['Casual']);
  const [genderChoice, setGenderChoice] = useState<string>(settings.gender || 'All');
  const [tempUnit,     setTempUnit]     = useState<'Imperial' | 'Metric'>(
    (settings.temperatureScale as 'Imperial' | 'Metric') || 'Imperial',
  );
  const isMetric = tempUnit === 'Metric';
  const [hotTemp,  setHotTemp]  = useState(
    isMetric ? Math.round(fToC(settings.hiTempThreshold ?? 85)) : (settings.hiTempThreshold ?? 85),
  );
  const [coldTemp, setColdTemp] = useState(
    isMetric ? Math.round(fToC(settings.lowTempThreshold ?? 55)) : (settings.lowTempThreshold ?? 55),
  );
  const [humidity, setHumidity] = useState(settings.humidityPreference ?? 60);

  const [notifLoading, setNotifLoading] = useState(false);

  const slideAnim   = useRef(new Animated.Value(0)).current;
  const opacityAnim = useRef(new Animated.Value(1)).current;

  const transition = (toStep: number, dir: 'forward' | 'back') => {
    // Reduce Motion: jump straight to the step with no slide/fade.
    if (reduceMotion) {
      setStep(toStep);
      slideAnim.setValue(0);
      opacityAnim.setValue(1);
      return;
    }
    const outX = dir === 'forward' ? -36 : 36;
    const inX  = dir === 'forward' ?  36 : -36;
    Animated.parallel([
      Animated.timing(opacityAnim, { toValue: 0,    duration: 200, useNativeDriver: true }),
      Animated.timing(slideAnim,   { toValue: outX,  duration: 200, useNativeDriver: true }),
    ]).start(() => {
      setStep(toStep);
      slideAnim.setValue(inX);
      Animated.parallel([
        Animated.timing(opacityAnim, { toValue: 1, duration: 240, useNativeDriver: true }),
        Animated.timing(slideAnim,   { toValue: 0,  duration: 240, useNativeDriver: true }),
      ]).start();
    });
  };

  const advance = (toStep: number) => transition(toStep, 'forward');
  const goBack  = (toStep: number) => transition(toStep, 'back');

  /**
   * Persist whatever coordinates we ended up with, however they were obtained.
   * Only the ~1 km rounding is stored (lib/coarseLocation.ts); a GPS label has
   * already been looked up from the exact fix by the time this runs.
   */
  const persistLocation = async (lat: number, lon: number, label: string) => {
    setHasCoords(true);
    setCityLabel(label);
    try {
      await saveSettings({ ...settings, location: label, lat: coarsen(lat), lon: coarsen(lon) });
    } catch { /* non-fatal — the value still stands for this session */ }
  };

  const handleUseMyLocation = async () => {
    setLocLoading(true);
    setLocErr(null);
    try {
      const pos = await getCurrentLocation();
      if (!pos) {
        setLocErr('Location unavailable. Search for your city instead.');
        return;
      }
      const label = (await reverseGeocode(pos.lat, pos.lng)) ?? 'Current location';
      await persistLocation(pos.lat, pos.lng, label);
      hapticSuccess();
    } catch {
      setLocErr('Location unavailable. Search for your city instead.');
    } finally {
      setLocLoading(false);
    }
  };

  // Opens the regular camera for one slot. Save and finish brings the person
  // back here (from=onboarding); Save & add another lets them shoot all three
  // in one go. The closet is created on the first tap, named like the one the
  // camera makes for an account without any.
  const openCameraFor = async (i: number) => {
    if (openingCamera) return;
    setClosetErr(null);
    setOpeningCamera(true);
    try {
      const closet = firstCloset ?? await createCloset('My Closet');
      router.push({
        pathname: '/capture',
        params: { closetId: closet._id, from: 'onboarding', hint: FIRST_OUTFIT[Math.max(0, i)].hint },
      });
    } catch {
      setClosetErr("Couldn't set up your closet. Check your connection and try again, or skip for now.");
    } finally {
      setOpeningCamera(false);
    }
  };

  // Step 4 → 5: persist preferences, then move on to the notifications step.
  // Completion is marked later, when leaving the notifications step, so an app
  // closed on that step brings onboarding back rather than silently skipping
  // the notification prompt.
  const handleFinish = async () => {
    const hiTempF  = isMetric ? cToF(hotTemp)  : hotTemp;
    const lowTempF = isMetric ? cToF(coldTemp) : coldTemp;
    try {
      await saveSettings({
        ...settings,
        clothingStyles:     styleChoice,
        temperatureScale:   tempUnit,
        gender:             genderChoice,
        hiTempThreshold:    hiTempF,
        lowTempThreshold:   lowTempF,
        humidityPreference: humidity,
      });
    } catch { /* non-fatal */ }
    advance(5);
  };

  // Step 5 → 6: mark onboarding done and slide to the "all set" screen.
  const finishOnboarding = async () => {
    await markOnboardingComplete();
    advance(6);
  };

  const handleEnableNotifications = async () => {
    setNotifLoading(true);
    try {
      const status = await requestPermission();
      if (status === 'granted') {
        await registerPushToken();
        // Turn on the notifications we just showcased so granting permission
        // actually produces notifications. Without this the toggle is a no-op
        // and the user hears nothing until they dig into Settings. They can
        // still fine-tune or disable any of these there.
        //
        // The brief hour goes up as a local hour plus time zone, the same shape
        // the Notifications screen saves. NOTIF_DEFAULTS alone carries only 12
        // UTC, which lands at 4am in Los Angeles and 9pm in Tokyo.
        await axios.put(
          '/api/notifications/settings',
          {
            ...NOTIF_DEFAULTS,
            morningBriefEnabled:   true,
            morningBriefHourLocal: BRIEF_HOUR_LOCAL,
            morningBriefHourUTC:   localHourToUTC(BRIEF_HOUR_LOCAL),
            timeZone:              deviceTimeZone(),
            weatherChangeEnabled:  true,
            tempSwingEnabled:      true,
            // The evening "Have one? Snap it" prompt (lib/gapPrompt.ts), listed
            // above as Missing Piece Heads-up.
            closetGapEnabled:      true,
          },
          auth(),
        );
      }
    } catch { /* non-fatal — proceed regardless of the permission outcome */ }
    finally {
      setNotifLoading(false);
      finishOnboarding();
    }
  };

  const handleSkip = async () => {
    await markOnboardingComplete();
    onComplete?.();
  };

  useEffect(() => {
    if (step === 6) {
      const t = setTimeout(() => onComplete?.(), 1800);
      return () => clearTimeout(t);
    }
  }, [step, onComplete]);

  return (
    <SafeAreaView
      style={[st.root, twoPane && { flexDirection: 'row' }]}
      edges={twoPane ? ['right'] : undefined}
    >
      {twoPane && <BrandPane />}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={st.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <GlassCard style={st.card}>
            <Animated.View
              style={{ opacity: opacityAnim, transform: [{ translateX: slideAnim }] }}
            >

              {/* ── Step 1: Welcome ─────────────────────────────────────────── */}
              {step === 1 && (
                <View style={st.stepShell}>
                  <Dots step={1} colors={colors} />
                  {!twoPane && <OjoLogoIcon width={st.logo.width} height={st.logo.height} />}
                  <Text style={st.heading}>Welcome to Ojo</Text>
                  <Text style={st.sub}>
                    Let's take 60 seconds to set up your wardrobe so Ojo can suggest
                    perfect outfits every day.
                  </Text>
                  <GlassGroup spacing={12} style={st.illustrationRow}>
                    <GlassCard style={st.iconPill}>
                      <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
                        <Path d="M12 2a3 3 0 0 1 3 3v1l4 2v14H5V8l4-2V5a3 3 0 0 1 3-3z"
                          stroke={colors.textSecondary} strokeWidth={1.4} strokeLinejoin="round" />
                      </Svg>
                    </GlassCard>
                    <GlassCard style={st.iconPill}>
                      <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
                        <Path d="M3 6l4-3h10l4 3-4 4v11H7V10L3 6z"
                          stroke={colors.textSecondary} strokeWidth={1.4} strokeLinejoin="round" />
                      </Svg>
                    </GlassCard>
                    <GlassCard style={st.iconPill}>
                      <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
                        <Path d="M3 16l4-8h4l1 4h9v4H3z"
                          stroke={colors.textSecondary} strokeWidth={1.4} strokeLinejoin="round" />
                      </Svg>
                    </GlassCard>
                    <GlassCard style={st.iconPill}>
                      <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
                        <Path d="M4 6l3-3 5 3 5-3 3 3v14H4V6z"
                          stroke={colors.textSecondary} strokeWidth={1.4} strokeLinejoin="round" />
                      </Svg>
                    </GlassCard>
                  </GlassGroup>
                  <Pressable
                    style={st.primaryBtn}
                    onPress={() => advance(2)}
                    accessibilityRole="button"
                    accessibilityLabel="Let's go"
                  >
                    <Text style={st.primaryBtnText}>Let's go</Text>
                    <ArrowRight color={colors.saveBtnText} />
                  </Pressable>
                  <Pressable
                    onPress={handleSkip}
                    accessibilityRole="button"
                    accessibilityLabel="Skip setup"
                  >
                    <Text style={st.skipLink}>Skip setup</Text>
                  </Pressable>
                </View>
              )}

              {/* ── Step 2: Location ─────────────────────────────────────────── */}
              {step === 2 && (
                <View style={st.stepShell}>
                  <Dots step={2} colors={colors} />
                  <StepIcon colors={colors}>
                    <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
                      <Path
                        d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z"
                        stroke={colors.textSecondary} strokeWidth={1.5}
                        strokeLinecap="round" strokeLinejoin="round"
                      />
                      <Circle cx={12} cy={10} r={2.6} stroke={colors.textSecondary} strokeWidth={1.5} />
                    </Svg>
                  </StepIcon>
                  <Text style={st.stepHeading}>Where are you?</Text>
                  <Text style={st.stepDesc}>
                    Ojo dresses you for your weather, so it needs to know where that is.
                  </Text>

                  {cityLabel && hasCoords ? (
                    <View style={st.successBadge}>
                      <Svg width={18} height={18} viewBox="0 0 18 18" fill="none">
                        <Circle cx={9} cy={9} r={8} stroke="rgba(52,211,153,0.8)" strokeWidth={1.5} />
                        <Path d="M5.5 9l2.5 2.5 4.5-4.5" stroke="rgba(52,211,153,0.9)"
                          strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
                      </Svg>
                      <Text style={st.successText}>{cityLabel}</Text>
                    </View>
                  ) : null}

                  {locErr ? <Text style={st.errText}>{locErr}</Text> : null}

                  <Pressable
                    style={[st.primaryBtn, locLoading && st.primaryBtnDisabled]}
                    onPress={handleUseMyLocation}
                    disabled={locLoading}
                    accessibilityRole="button"
                    accessibilityLabel={locLoading ? 'Getting your location' : 'Use my location'}
                    accessibilityState={{ busy: locLoading, disabled: locLoading }}
                  >
                    <Text style={st.primaryBtnText}>
                      {locLoading ? 'Locating…' : cityLabel ? 'Use my location again' : 'Use my location'}
                    </Text>
                  </Pressable>

                  <View style={{ width: '100%' }}>
                    <Text style={st.prefLabel}>Or search for your city</Text>
                    <CityAutocomplete
                      onSelect={(city) => {
                        if (city) void persistLocation(city.lat, city.lon, city.name);
                      }}
                      initialQuery={settings.location || ''}
                      accessibilityLabel="Search for your city"
                    />
                  </View>

                  <View style={st.navRow}>
                    <Pressable
                      style={st.ghostBtn}
                      onPress={() => goBack(1)}
                      accessibilityRole="button"
                      accessibilityLabel="Back"
                    >
                      <Text style={st.ghostBtnText}>Back</Text>
                    </Pressable>
                    <Pressable
                      style={[st.primaryBtn, !hasCoords && st.primaryBtnDisabled]}
                      onPress={() => advance(3)}
                      disabled={!hasCoords}
                      accessibilityRole="button"
                      accessibilityLabel="Next"
                      accessibilityState={{ disabled: !hasCoords }}
                    >
                      <Text style={st.primaryBtnText}>Next</Text>
                      <ArrowRight color={colors.saveBtnText} />
                    </Pressable>
                  </View>
                </View>
              )}

              {/* ── Step 3: First outfit ─────────────────────────────────────── */}
              {step === 3 && (
                <View style={st.stepShell}>
                  <Dots step={3} colors={colors} />
                  <Text style={st.stepHeading}>
                    {outfitDone ? "That's an outfit" : "Start with today's outfit"}
                  </Text>
                  <Text style={st.stepDesc}>
                    {outfitDone
                      ? 'Tomorrow morning Ojo dresses you from your own closet. Add more any time from the Closet tab.'
                      : "Add a top, a bottom and the shoes you'd wear. Tomorrow morning Ojo dresses you from your own closet."}
                  </Text>

                  <View style={st.slotRow}>
                    {FIRST_OUTFIT.map((slot, i) => {
                      const piece = slotPieces[i];
                      return (
                        <Pressable
                          key={slot.key}
                          style={[st.slot, piece ? st.slotFull : null]}
                          onPress={() => openCameraFor(i)}
                          disabled={openingCamera}
                          accessibilityRole="button"
                          accessibilityLabel={piece ? `${slot.label} added. Add another ${slot.label.toLowerCase()}` : slot.add}
                        >
                          {piece?.imageUrl && !brokenImgs.has(piece.imageUrl) ? (
                            <Image
                              source={{ uri: piece.imageUrl }}
                              style={st.slotImg}
                              resizeMode="cover"
                              onError={() => {
                                const url = piece.imageUrl!;
                                setBrokenImgs(prev => new Set(prev).add(url));
                              }}
                            />
                          ) : (
                            <GarmentSilhouette
                              clothingType={piece?.clothingType ?? slot.ghost}
                              size={34}
                              color={piece ? colors.textPrimary : colors.textMuted}
                            />
                          )}
                          <Text style={[st.slotLabel, piece ? st.slotLabelFull : null]}>{slot.label}</Text>
                          {piece ? (
                            <View style={st.slotTick}>
                              <Svg width={10} height={10} viewBox="0 0 24 24" fill="none">
                                <Path d="M5 12.5 L10 17 L19 7" stroke="#062b1f" strokeWidth={3.2}
                                  strokeLinecap="round" strokeLinejoin="round" />
                              </Svg>
                            </View>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>

                  <Text style={st.slotProgress}>
                    {outfitDone ? '3 of 3' : `${filledCount} of 3 · about a minute`}
                  </Text>
                  {closetErr ? <Text style={st.errText}>{closetErr}</Text> : null}

                  <View style={st.navRow}>
                    <Pressable
                      style={st.ghostBtn}
                      onPress={() => goBack(2)}
                      accessibilityRole="button"
                      accessibilityLabel="Back"
                    >
                      <Text style={st.ghostBtnText}>Back</Text>
                    </Pressable>
                    {outfitDone ? (
                      <Pressable
                        style={st.primaryBtn}
                        onPress={() => { hapticSuccess(); advance(4); }}
                        accessibilityRole="button"
                        accessibilityLabel="Next"
                      >
                        <Text style={st.primaryBtnText}>Next</Text>
                        <ArrowRight color={colors.saveBtnText} />
                      </Pressable>
                    ) : (
                      <Pressable
                        style={[st.primaryBtn, openingCamera && st.primaryBtnDisabled]}
                        onPress={() => openCameraFor(nextSlot)}
                        disabled={openingCamera}
                        accessibilityRole="button"
                        accessibilityLabel={FIRST_OUTFIT[nextSlot]?.add ?? 'Add a piece'}
                        accessibilityState={{ busy: openingCamera, disabled: openingCamera }}
                      >
                        <Text style={st.primaryBtnText}>
                          {openingCamera ? 'Opening…' : FIRST_OUTFIT[nextSlot]?.add ?? 'Add a piece'}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                  {!outfitDone && (
                    <Pressable
                      onPress={() => advance(4)}
                      accessibilityRole="button"
                      accessibilityLabel="Skip for now"
                    >
                      <Text style={st.skipLink}>Skip for now</Text>
                    </Pressable>
                  )}
                </View>
              )}

              {/* ── Step 4: Preferences ──────────────────────────────────────── */}
              {step === 4 && (
                <View style={st.stepShell}>
                  <Dots step={4} colors={colors} />
                  <StepIcon colors={colors}>
                    <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
                      <Path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"
                        stroke={colors.textSecondary} strokeWidth={1.5} />
                      <Path
                        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
                        stroke={colors.textSecondary} strokeWidth={1.5} strokeLinecap="round"
                      />
                    </Svg>
                  </StepIcon>
                  <Text style={st.stepHeading}>Your preferences</Text>
                  <Text style={st.stepDesc}>Help Ojo suggest outfits that match your style.</Text>

                  <View style={st.prefSection}>
                    <Text style={st.prefLabel}>Clothing style</Text>
                    <View style={st.chipGrid}>
                      {STYLES_LIST.map(s => {
                        const active = styleChoice.includes(s);
                        return (
                          <Pressable
                            key={s}
                            style={[st.chip, active && st.chipActive]}
                            onPress={() => {
                              setStyleChoice(prev =>
                                prev.includes(s)
                                  ? prev.length > 1 ? prev.filter(x => x !== s) : prev
                                  : [...prev, s]
                              );
                            }}
                            accessibilityRole="checkbox"
                            accessibilityLabel={s}
                            accessibilityState={{ checked: active }}
                          >
                            <Text style={[st.chipText, active && st.chipTextActive]}>{s}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  <View style={st.prefSection}>
                    <Text style={st.prefLabel}>Wardrobe style</Text>
                    <View style={st.chipGrid}>
                      {GENDERS.map(g => (
                        <Pressable
                          key={g}
                          style={[st.chip, genderChoice === g && st.chipActive]}
                          onPress={() => setGenderChoice(g)}
                          accessibilityRole="radio"
                          accessibilityLabel={g}
                          accessibilityState={{ selected: genderChoice === g }}
                        >
                          <Text style={[st.chipText, genderChoice === g && st.chipTextActive]}>{g}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>

                  <View style={st.prefSection}>
                    <Text style={st.prefLabel}>Temperature units</Text>
                    <View style={st.segmented}>
                      {TEMP_UNITS.map((u, i) => (
                        <Pressable
                          key={u}
                          style={[
                            st.seg,
                            tempUnit === u && st.segActive,
                            i < TEMP_UNITS.length - 1 && st.segDivider,
                          ]}
                          onPress={() => {
                            if (u === tempUnit) return;
                            if (u === 'Metric') {
                              setHotTemp(Math.round(fToC(hotTemp)));
                              setColdTemp(Math.round(fToC(coldTemp)));
                            } else {
                              setHotTemp(Math.round(cToF(hotTemp)));
                              setColdTemp(Math.round(cToF(coldTemp)));
                            }
                            setTempUnit(u);
                          }}
                          accessibilityRole="radio"
                          accessibilityLabel={u === 'Imperial' ? 'Fahrenheit, Imperial' : 'Celsius, Metric'}
                          accessibilityState={{ selected: tempUnit === u }}
                        >
                          <Text style={[st.segText, tempUnit === u && st.segTextActive]}>
                            {u === 'Imperial' ? '°F Imperial' : '°C Metric'}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>

                  <View style={st.prefSection}>
                    <Text style={st.prefLabel}>Temperature feel</Text>
                    <View style={st.sliderRow}>
                      <View style={st.sliderMeta}>
                        <Text style={st.sliderLabel}>Hot above</Text>
                        <Text style={st.sliderValue}>{Math.round(hotTemp)}°{isMetric ? 'C' : 'F'}</Text>
                      </View>
                      <AppSlider
                        minimumValue={isMetric ? 10 : 50}
                        maximumValue={isMetric ? 49 : 120}
                        value={hotTemp}
                        step={1}
                        onValueChange={setHotTemp}
                        style={{ width: '100%' }}
                        accessibilityLabel="Hot above temperature"
                      />
                    </View>
                    <View style={st.sliderRow}>
                      <View style={st.sliderMeta}>
                        <Text style={st.sliderLabel}>Cold below</Text>
                        <Text style={st.sliderValue}>{Math.round(coldTemp)}°{isMetric ? 'C' : 'F'}</Text>
                      </View>
                      <AppSlider
                        minimumValue={isMetric ? -18 : 0}
                        maximumValue={isMetric ? 21 : 70}
                        value={coldTemp}
                        step={1}
                        onValueChange={setColdTemp}
                        style={{ width: '100%' }}
                        accessibilityLabel="Cold below temperature"
                      />
                    </View>
                  </View>

                  <View style={st.prefSection}>
                    <Text style={st.prefLabel}>Humidity sensitivity</Text>
                    <View style={st.sliderRow}>
                      <View style={st.sliderMeta}>
                        <Text style={st.sliderLabel}>Threshold</Text>
                        <Text style={st.sliderValue}>{Math.round(humidity)}%</Text>
                      </View>
                      <AppSlider
                        minimumValue={0}
                        maximumValue={100}
                        value={humidity}
                        step={1}
                        onValueChange={setHumidity}
                        style={{ width: '100%' }}
                        accessibilityLabel="Humidity sensitivity threshold"
                      />
                    </View>
                  </View>

                  <View style={st.navRow}>
                    <Pressable
                      style={st.ghostBtn}
                      onPress={() => goBack(3)}
                      accessibilityRole="button"
                      accessibilityLabel="Back"
                    >
                      <Text style={st.ghostBtnText}>Back</Text>
                    </Pressable>
                    <Pressable
                      style={st.primaryBtn}
                      onPress={handleFinish}
                      accessibilityRole="button"
                      accessibilityLabel="Finish setup"
                    >
                      <Text style={st.primaryBtnText}>Finish setup</Text>
                      <ArrowRight color={colors.saveBtnText} />
                    </Pressable>
                  </View>
                </View>
              )}

              {/* ── Step 5: Notifications ────────────────────────────────────── */}
              {step === 5 && (
                <View style={st.stepShell}>
                  <Dots step={5} colors={colors} />
                  <StepIcon colors={colors}>
                    <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
                      <Path
                        d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"
                        stroke={colors.textSecondary} strokeWidth={1.5}
                        strokeLinecap="round" strokeLinejoin="round"
                      />
                      <Path
                        d="M13.73 21a2 2 0 0 1-3.46 0"
                        stroke={colors.textSecondary} strokeWidth={1.5}
                        strokeLinecap="round" strokeLinejoin="round"
                      />
                    </Svg>
                  </StepIcon>
                  <Text style={st.stepHeading}>Stay one step ahead</Text>
                  <Text style={st.stepDesc}>
                    Let Ojo send timely nudges so you're always dressed for what's
                    outside. You're in control — fine-tune everything in Settings.
                  </Text>

                  <View style={st.notifList}>
                    {NOTIF_HIGHLIGHTS.map(n => (
                      <View key={n.title} style={st.notifRow}>
                        <Text style={st.notifEmoji}>{n.emoji}</Text>
                        <View style={st.notifTextWrap}>
                          <Text style={st.notifRowTitle}>{n.title}</Text>
                          <Text style={st.notifRowDesc}>{n.desc}</Text>
                        </View>
                      </View>
                    ))}
                  </View>

                  {/* This step sits in front of the system notification prompt,
                      so it follows the rule App Review enforced on the camera
                      pre-prompt in build 31 (5.1.1(iv)), as the HIG words it:
                      "Include only one button", titled "Continue" or "Next", and
                      no way to "leave the screen or window without viewing the
                      system alert". So: no "Enable"/"Allow" label, no "Maybe
                      later", and no Back — every other step keeps its Back, and
                      preferences stay editable in Settings. The choice is made
                      in the system alert; handleEnableNotifications finishes
                      onboarding whatever the answer. */}
                  <View style={st.navRow}>
                    <Pressable
                      style={[st.primaryBtn, notifLoading && st.primaryBtnDisabled]}
                      onPress={handleEnableNotifications}
                      disabled={notifLoading}
                      accessibilityRole="button"
                      accessibilityLabel="Continue"
                      accessibilityState={{ busy: notifLoading, disabled: notifLoading }}
                    >
                      <Text style={st.primaryBtnText}>Continue</Text>
                      <ArrowRight color={colors.saveBtnText} />
                    </Pressable>
                  </View>
                </View>
              )}

              {/* ── Step 6: Done ─────────────────────────────────────────────── */}
              {step === 6 && (
                <View style={st.stepShell}>
                  <Dots step={6} colors={colors} />
                  <Svg width={56} height={56} viewBox="0 0 24 24" fill="none">
                    <Circle cx={12} cy={12} r={10} stroke="rgba(52,211,153,0.8)" strokeWidth={1.5} />
                    <Path
                      d="M7.5 12l3 3 6-6"
                      stroke="rgba(52,211,153,0.9)"
                      strokeWidth={1.8}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                  <Text style={st.stepHeading}>You're all set!</Text>
                  <Text style={st.stepDesc}>Taking you to your dashboard…</Text>
                  <LoadingDots colors={colors} />
                </View>
              )}

            </Animated.View>
          </GlassCard>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
