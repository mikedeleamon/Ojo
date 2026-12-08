import { useState, useEffect, useCallback, useMemo } from 'react';
import {
    StyleSheet,
    ScrollView,
    Switch,
    Animated,
    Alert,
    Linking,
    AppState,
    Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import {
    View,
    Text,
    Pressable,
    GlassCard,
} from '../../../components/primitives';
import Loading from '../../../components/Loading/Loading';
import SunnyIcon from '../../../components/WeatherIcons/SunnyIcon';
import { useSpinAnimation } from '../../../hooks/useSpinAnimation';
import { NotificationSettings } from '../../../types';
import {
    NOTIF_DEFAULTS,
    getPermissionStatus,
    requestPermission,
    registerPushToken,
    scheduleWeeklyRecap,
    cancelWeeklyRecap,
    cancelTripPackingReminder,
    cancelAllTripMorningNotifications,
    cancelMorningBriefs,
    cancelSameDayNudges,
    getBriefPreview,
    TRIP_PACKING_PREF_KEY,
    TRIP_MODE_MORNING_PREF_KEY,
    localHourToUTC,
    utcHourToLocal,
    deviceTimeZone,
    PermissionStatus,
    type BriefDay,
    cancelGapPrompt,
} from '../../../lib/notifications';
import { releaseReconcile } from '../../../lib/launchReconcile';
import {
    getBackgroundLocationAccess,
    requestBackgroundLocation,
    type BackgroundLocationAccess,
} from '../../../lib/background/locationAccess';
import { syncBackgroundWork } from '../../../lib/background/lifecycle';
import { storage } from '../../../lib/storage';
import { hapticSuccess } from '../../../lib/haptics';
import axios from '../../../api/client';
import { authHeaders, getErrorMessage } from '../../../lib/auth';
import {
    spacing,
    radius,
    fonts,
    fontSizes,
    fontWeights,
} from '../../../theme/tokens';
import { makeStyles } from './screens.styles';
import { useTheme } from '../../../theme/ThemeContext';
import { ColorTokens } from '../../../theme/tokens';

const HOUR_OPTIONS = [6, 7, 8, 9, 10];
const HOUR_LABEL = (h: number) => {
    const period = h < 12 ? 'am' : 'pm';
    const display = h <= 12 ? h : h - 12;
    return `${display}${period}`;
};

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const makeLocalStyles = (colors: ColorTokens, isDark: boolean) =>
    StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bgDefault },
        content: {
            padding: spacing.md,
            gap: spacing.md,
            paddingBottom: spacing.xl,
        },
        section: { gap: spacing.sm },
        card: {
            backgroundColor: colors.glassBg,
            borderWidth: 1,
            borderColor: colors.glassBorder,
            borderRadius: radius.md,
            paddingVertical: 14,
            paddingHorizontal: spacing.md,
            gap: 12,
        },
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: spacing.sm,
        },
        rowLabel: { flex: 1, gap: 3 },
        rowTitle: {
            fontFamily: fonts.body,
            fontSize: fontSizes.base,
            fontWeight: fontWeights.medium,
            color: colors.textPrimary,
        },
        rowSubtitle: {
            fontFamily: fonts.body,
            fontSize: fontSizes.sm - 1,
            color: colors.textMuted,
            lineHeight: (fontSizes.sm - 1) * 1.55,
        },
        subConfig: { gap: 8, paddingTop: 4 },
        subLabel: {
            fontFamily: fonts.body,
            fontSize: fontSizes.xs,
            fontWeight: fontWeights.medium,
            letterSpacing: 0.5,
            textTransform: 'uppercase',
            color: colors.textMuted,
        },
        chipRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 6,
        },
        // Extra breathing room above so the preview reads as a separate beat from the
        // hour picker rather than a caption on it.
        previewLabel: { paddingTop: 4 },
        preview: {
            backgroundColor: colors.glassBg,
            borderWidth: 1,
            borderColor: colors.glassBorder,
            borderRadius: radius.md,
            padding: spacing.sm,
            gap: 3,
        },
        previewTitle: {
            fontFamily: fonts.body,
            fontSize: fontSizes.sm,
            fontWeight: fontWeights.medium,
            color: colors.textPrimary,
        },
        previewBody: {
            fontFamily: fonts.body,
            fontSize: fontSizes.sm - 1,
            color: colors.textSecondary,
            lineHeight: (fontSizes.sm - 1) * 1.55,
        },
        // Native glass on iOS 26+ (GlassCard drops the background and border
        // and tints the material with permGlassTint). Elsewhere, Android
        // included, GlassCard renders a plain View with these translucent amber
        // styles as the fallback.
        permBanner: {
            backgroundColor: isDark
                ? 'rgba(250, 204, 21, 0.08)'
                : 'rgba(250, 204, 21, 0.18)',
            borderWidth: 1,
            borderColor: isDark
                ? 'rgba(250, 204, 21, 0.25)'
                : 'rgba(180, 130, 0, 0.45)',
            borderRadius: radius.md,
            padding: spacing.md,
            gap: 10,
        },
        permText: {
            fontFamily: fonts.body,
            fontSize: fontSizes.sm,
            color: isDark ? 'rgba(253, 224, 71, 0.9)' : '#78350f',
            lineHeight: fontSizes.sm * 1.5,
        },
        permBtn: {
            alignSelf: 'flex-start',
            paddingVertical: 7,
            paddingHorizontal: 14,
            backgroundColor: isDark
                ? 'rgba(250, 204, 21, 0.12)'
                : 'rgba(250, 204, 21, 0.30)',
            borderWidth: 1,
            borderColor: isDark
                ? 'rgba(250, 204, 21, 0.30)'
                : 'rgba(180, 130, 0, 0.55)',
            borderRadius: radius.pill,
        },
        permBtnText: {
            fontFamily: fonts.body,
            fontSize: fontSizes.sm,
            fontWeight: fontWeights.medium,
            color: isDark ? 'rgba(253, 224, 71, 1)' : '#78350f',
        },
    });

// ─── Sub-components ───────────────────────────────────────────────────────────

const Row = ({
    children,
    st,
}: {
    children: React.ReactNode;
    st: ReturnType<typeof makeLocalStyles>;
}) => <View style={st.row}>{children}</View>;

const RowLabel = ({
    title,
    subtitle,
    st,
}: {
    title: string;
    subtitle: string;
    st: ReturnType<typeof makeLocalStyles>;
}) => (
    <View style={st.rowLabel}>
        <Text style={st.rowTitle}>{title}</Text>
        <Text style={st.rowSubtitle}>{subtitle}</Text>
    </View>
);

const ChipRow = ({
    options,
    selected,
    onSelect,
    labelFn,
    s,
}: {
    options: number[];
    selected: number;
    onSelect: (v: number) => void;
    labelFn: (v: number) => string;
    s: ReturnType<typeof makeStyles>;
}) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {options.map((v) => (
            <Pressable
                key={v}
                style={[s.chip, v === selected && s.chipActive]}
                onPress={() => onSelect(v)}
                accessibilityRole='button'
                accessibilityLabel={labelFn(v)}
                accessibilityState={{ selected: v === selected }}
            >
                <Text style={[s.chipText, v === selected && s.chipTextActive]}>
                    {labelFn(v)}
                </Text>
            </Pressable>
        ))}
    </View>
);

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function NotificationsScreen() {
    const { colors, isDark } = useTheme();
    const s = useMemo(() => makeStyles(colors), [colors]);
    const st = useMemo(() => makeLocalStyles(colors, isDark), [colors, isDark]);
    // A light amber tint in the glass itself, so the banner still reads as a
    // notice while keeping the glass's depth.
    const permGlassTint = isDark ? 'rgba(250, 204, 21, 0.12)' : 'rgba(250, 204, 21, 0.22)';

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [permission, setPermission] =
        useState<PermissionStatus>('undetermined');
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState('');
    const [localHour, setLocalHour] = useState(7);
    const [ns, setNs] = useState<NotificationSettings>(NOTIF_DEFAULTS);
    // Copy for the next scheduled brief, written by the scheduler on the home
    // screen. Read rather than recomputed: this screen has no weather or closet
    // context, and wiring it up just to render a preview would be the wrong trade.
    const [preview, setPreview] = useState<BriefDay | null>(null);
    const savingRotate = useSpinAnimation(1_500);

    // "Always" location is what lets these notifications follow the user
    // instead of describing wherever Ojo was last opened (lib/background).
    // Re-read on every return to the app, since the only way back from
    // "blocked" is the Settings app.
    const [locAccess, setLocAccess] = useState<BackgroundLocationAccess | null>(null);
    useEffect(() => {
        const read = () => {
            getBackgroundLocationAccess().then(setLocAccess).catch(() => {});
        };
        read();
        const sub = AppState.addEventListener('change', (next) => {
            if (next === 'active') read();
        });
        return () => sub.remove();
    }, []);
    useEffect(() => {
        // Granted here or in Settings: start following the phone now rather
        // than at the next launch.
        if (locAccess === 'always') syncBackgroundWork().catch(() => {});
    }, [locAccess]);

    const set = useCallback(
        <K extends keyof NotificationSettings>(
            key: K,
            val: NotificationSettings[K],
        ) => setNs((prev) => ({ ...prev, [key]: val })),
        [],
    );

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            const perm = await getPermissionStatus();
            if (!cancelled) setPermission(perm);
            try {
                const [
                    { data },
                    localTripPacking,
                    localTripMorning,
                    briefPreview,
                ] = await Promise.all([
                    axios.get('/api/notifications/settings', authHeaders()),
                    storage.getItem(TRIP_PACKING_PREF_KEY),
                    storage.getItem(TRIP_MODE_MORNING_PREF_KEY),
                    getBriefPreview(),
                ]);
                if (!cancelled) {
                    setPreview(briefPreview);
                    const merged = { ...NOTIF_DEFAULTS, ...data };
                    // tripPackingEnabled + tripModeMorningEnabled are stored locally — the
                    // local value wins if present.
                    if (localTripPacking !== null) {
                        merged.tripPackingEnabled = localTripPacking === 'true';
                    }
                    if (localTripMorning !== null) {
                        merged.tripModeMorningEnabled =
                            localTripMorning === 'true';
                    }
                    setNs(merged);
                    // Prefer the hour the user actually picked. Deriving it
                    // from the stored UTC hour is only correct until the clocks
                    // change — after a DST transition that round trip shows an
                    // hour the user never chose. Accounts saved before
                    // morningBriefHourLocal existed still take the old path.
                    setLocalHour(
                        merged.morningBriefHourLocal ??
                        utcHourToLocal(merged.morningBriefHourUTC),
                    );
                }
            } catch {
                // Fall back to defaults; still try to read local trip-packing pref
                try {
                    const localTripPacking = await storage.getItem(
                        TRIP_PACKING_PREF_KEY,
                    );
                    if (!cancelled && localTripPacking !== null) {
                        setNs((prev) => ({
                            ...prev,
                            tripPackingEnabled: localTripPacking === 'true',
                        }));
                    }
                } catch {
                    /* ignore */
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        load();
        return () => {
            cancelled = true;
        };
    }, []);

    const handleRequestPermission = async () => {
        // Once the OS has recorded a denial it won't re-prompt — requestPermission
        // would just return 'denied' again. Send the user straight to system
        // settings instead, which is what the "Open Settings" label promises.
        if (permission === 'denied') {
            Linking.openSettings();
            return;
        }
        const status = await requestPermission();
        setPermission(status);
        if (status === 'granted') {
            await registerPushToken();
        } else if (status === 'denied') {
            Alert.alert(
                'Notifications Blocked',
                'Enable notifications for Ojo in Settings to receive alerts.',
                [
                    { text: 'Not now', style: 'cancel' },
                    {
                        text: 'Open Settings',
                        onPress: () => Linking.openSettings(),
                    },
                ],
            );
        }
    };

    const handleLocationContinue = async () => {
        // Same rule as the notification banner: before iOS has asked, this
        // button only leads to the system prompt; once iOS has recorded an
        // answer it won't ask again, so the button hands off to Settings.
        if (locAccess === 'blocked') {
            Linking.openSettings();
            return;
        }
        setLocAccess(await requestBackgroundLocation());
    };

    const handleSave = async () => {
        setSaving(true);
        setError('');
        setSaved(false);
        try {
            // The Morning Brief is scheduled on-device now, so it needs notification
            // permission but not a push token — only the server-sent alerts do.
            // The Missing Piece Heads-up (closetGapEnabled) is local too now.
            const needsToken = ns.weatherChangeEnabled;

            const needsPermission =
                needsToken || ns.morningBriefEnabled || ns.sameDayNudgeEnabled ||
                ns.closetGapEnabled;

            if (needsPermission && permission !== 'granted') {
                const status = await requestPermission();
                setPermission(status);
                if (status !== 'granted') {
                    setError(
                        'Notification permission is required to enable these alerts.',
                    );
                    return;
                }
            }
            if (needsToken) await registerPushToken();

            const toSave: NotificationSettings = {
                ...ns,
                // Both are sent: the local hour + zone is what the server
                // schedules from, the UTC hour stays as a compatibility cache.
                morningBriefHourLocal: localHour,
                morningBriefHourUTC: localHourToUTC(localHour),
            };

            await axios.put(
                '/api/notifications/settings',
                { ...toSave, timeZone: deviceTimeZone() },
                authHeaders(),
            );

            if (ns.weeklyRecapEnabled) {
                await scheduleWeeklyRecap(ns.weeklyRecapDay);
            } else {
                await cancelWeeklyRecap();
            }

            // Turning the brief off must take effect now — the scheduled window would
            // otherwise keep firing for its remaining days. Turning it on can't be honoured
            // here: the copy needs weather and closet data this screen doesn't have,
            // so useMorningBriefScheduler fills the window on the next home-screen
            // visit. That's also why the preview clears rather than repopulating.
            if (!ns.morningBriefEnabled) {
                await cancelMorningBriefs();
                setPreview(null);
            }

            // Same treatment: off takes effect now; on is deferred to the next
            // home-screen sync, since the content needs today's live outfit
            // generation, which this screen doesn't have.
            if (!ns.sameDayNudgeEnabled) {
                await cancelSameDayNudges();
            }

            // Same again for the evening missing-piece prompt.
            if (!ns.closetGapEnabled) {
                await cancelGapPrompt();
            }

            await storage.setItem(
                TRIP_PACKING_PREF_KEY,
                ns.tripPackingEnabled ? 'true' : 'false',
            );
            if (!ns.tripPackingEnabled) {
                await cancelTripPackingReminder();
            }

            await storage.setItem(
                TRIP_MODE_MORNING_PREF_KEY,
                ns.tripModeMorningEnabled ? 'true' : 'false',
            );
            if (!ns.tripModeMorningEnabled) {
                await cancelAllTripMorningNotifications();
            }
            // When enabled, per-trip nudges are (re)scheduled by useTripPlans on next
            // load — its reconcile pass self-gates on this pref + notification permission.
            //
            // That pass runs once per session, and by the time this screen can be
            // reached it has already run and read the old value of this pref. Release
            // the claim so the next mount of useTripPlans acts on the new one:
            // without it, switching the nudges back on left them unscheduled until
            // the app was force-quit, and switching them off left the pass believing
            // it had already scheduled a set that has since been cancelled.
            releaseReconcile('tripPlans');

            setSaved(true);
            hapticSuccess();
            setTimeout(() => setSaved(false), 3000);
        } catch (err) {
            setError(
                getErrorMessage(err, 'Failed to save notification settings.'),
            );
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <Loading />;

    const anyEnabled =
        ns.morningBriefEnabled ||
        ns.weatherChangeEnabled ||
        ns.tempSwingEnabled ||
        ns.closetGapEnabled ||
        ns.weeklyRecapEnabled ||
        ns.tripPackingEnabled ||
        ns.tripModeMorningEnabled ||
        ns.sameDayNudgeEnabled;

    return (
        <SafeAreaView
            style={st.root}
            edges={['bottom', 'right']}
        >
            <ScrollView contentContainerStyle={st.content}>
                {/* Before iOS has asked, this button opens the system prompt, so it
                    follows the rule App Review enforced on the camera pre-prompt in
                    build 31 (5.1.1(iv)): titled "Continue", never "Enable" or
                    "Allow". Once a denial is recorded iOS won't ask again, and the
                    button hands off to Settings instead. */}
                {permission !== 'granted' && (
                    <GlassCard style={st.permBanner} glassTint={permGlassTint}>
                        <Text style={st.permText}>
                            {permission === 'denied'
                                ? 'Push notifications are blocked for Ojo.'
                                : 'Ojo will ask your permission before sending notifications.'}
                        </Text>
                        <Pressable
                            style={st.permBtn}
                            onPress={handleRequestPermission}
                            accessibilityRole='button'
                            accessibilityLabel={
                                permission === 'denied'
                                    ? 'Open Settings'
                                    : 'Continue'
                            }
                        >
                            <Text style={st.permBtnText}>
                                {permission === 'denied'
                                    ? 'Open Settings'
                                    : 'Continue'}
                            </Text>
                        </Pressable>
                    </GlassCard>
                )}

                {/* Location-based alerts only. One button, "Continue", per the
                    pre-permission rule above; declining happens in iOS's own
                    prompt, and after that the button opens Settings. */}
                {/* iOS only: Android builds don't declare background location
                    (AndroidManifest removes it), so the banner could never
                    reach "Always" there. */}
                {Platform.OS === 'ios' &&
                    permission === 'granted' &&
                    (ns.morningBriefEnabled ||
                        ns.weatherChangeEnabled ||
                        ns.closetGapEnabled ||
                        ns.sameDayNudgeEnabled) &&
                    locAccess !== null &&
                    locAccess !== 'always' && (
                        <GlassCard style={st.permBanner} glassTint={permGlassTint}>
                            <Text style={st.permText}>
                                {locAccess === 'blocked'
                                    ? 'Ojo can’t use your location in the background, so these notifications describe wherever you last opened the app. To have them follow you, set Location to Always in Settings.'
                                    : 'These notifications describe wherever you last opened Ojo. Ojo will ask to use your location in the background so they follow you instead.'}
                            </Text>
                            <Pressable
                                style={st.permBtn}
                                onPress={handleLocationContinue}
                                accessibilityRole='button'
                                accessibilityLabel={
                                    locAccess === 'blocked'
                                        ? 'Open Settings'
                                        : 'Continue'
                                }
                            >
                                <Text style={st.permBtnText}>
                                    {locAccess === 'blocked'
                                        ? 'Open Settings'
                                        : 'Continue'}
                                </Text>
                            </Pressable>
                        </GlassCard>
                    )}

                <View style={st.section}>
                    <Text style={s.sectionLabel}>Daily</Text>

                    <GlassCard style={st.card}>
                        <Row st={st}>
                            <RowLabel
                                st={st}
                                title='Morning Outfit Brief'
                                subtitle='What to wear, and the weather that decided it. Built from your closet each morning.'
                            />
                            <Switch
                                value={ns.morningBriefEnabled}
                                onValueChange={(v) =>
                                    set('morningBriefEnabled', v)
                                }
                                trackColor={{
                                    false: colors.glassBorder,
                                    true: colors.toggleTrackActive,
                                }}
                                thumbColor={
                                    ns.morningBriefEnabled
                                        ? colors.toggleThumbActive
                                        : colors.textMuted
                                }
                                accessibilityLabel='Morning Outfit Brief'
                            />
                        </Row>

                        {ns.morningBriefEnabled && (
                            <View style={st.subConfig}>
                                <Text style={st.subLabel}>Send at</Text>
                                <ChipRow
                                    s={s}
                                    options={HOUR_OPTIONS}
                                    selected={localHour}
                                    onSelect={setLocalHour}
                                    labelFn={HOUR_LABEL}
                                />
                            </View>
                        )}
                    </GlassCard>

                    <GlassCard style={st.card}>
                        <Row st={st}>
                            <RowLabel
                                st={st}
                                title='Temperature Swing Warning'
                                subtitle='Alerts you to dress in layers when the daily swing is large.'
                            />
                            <Switch
                                value={ns.tempSwingEnabled}
                                onValueChange={(v) =>
                                    set('tempSwingEnabled', v)
                                }
                                trackColor={{
                                    false: colors.glassBorder,
                                    true: colors.toggleTrackActive,
                                }}
                                thumbColor={
                                    ns.tempSwingEnabled
                                        ? colors.toggleThumbActive
                                        : colors.textMuted
                                }
                                accessibilityLabel='Temperature Swing Warning'
                            />
                        </Row>

                        {ns.tempSwingEnabled && (
                            <View style={st.subConfig}>
                                <View style={s.sliderMeta}>
                                    <Text style={st.subLabel}>
                                        Alert when swing exceeds
                                    </Text>
                                    <Text style={s.sliderValue}>
                                        {ns.tempSwingThresholdF}°F
                                    </Text>
                                </View>
                                <Slider
                                    style={{ width: '100%', height: 36 }}
                                    minimumValue={10}
                                    maximumValue={40}
                                    step={5}
                                    value={ns.tempSwingThresholdF}
                                    onValueChange={(v) =>
                                        set('tempSwingThresholdF', v)
                                    }
                                    minimumTrackTintColor={
                                        colors.toggleThumbActive
                                    }
                                    maximumTrackTintColor={colors.glassBorder}
                                    thumbTintColor={colors.toggleThumbActive}
                                />
                            </View>
                        )}
                    </GlassCard>
                </View>

                <View style={st.section}>
                    <Text style={s.sectionLabel}>Alerts</Text>

                    <GlassCard style={st.card}>
                        <Row st={st}>
                            <RowLabel
                                st={st}
                                title='Weather Change Alert'
                                subtitle='Notifies you in the afternoon if rain or a cold front moves in unexpectedly.'
                            />
                            <Switch
                                value={ns.weatherChangeEnabled}
                                onValueChange={(v) =>
                                    set('weatherChangeEnabled', v)
                                }
                                trackColor={{
                                    false: colors.glassBorder,
                                    true: colors.toggleTrackActive,
                                }}
                                thumbColor={
                                    ns.weatherChangeEnabled
                                        ? colors.toggleThumbActive
                                        : colors.textMuted
                                }
                                accessibilityLabel='Weather Change Alert'
                            />
                        </Row>
                    </GlassCard>

                    <GlassCard style={st.card}>
                        <Row st={st}>
                            <RowLabel
                                st={st}
                                title='Same-Day Weather Nudge'
                                subtitle="A precise heads-up — with the exact layer to change — the moment today's forecast actually shifts."
                            />
                            <Switch
                                value={ns.sameDayNudgeEnabled}
                                onValueChange={(v) =>
                                    set('sameDayNudgeEnabled', v)
                                }
                                trackColor={{
                                    false: colors.glassBorder,
                                    true: colors.toggleTrackActive,
                                }}
                                thumbColor={
                                    ns.sameDayNudgeEnabled
                                        ? colors.toggleThumbActive
                                        : colors.textMuted
                                }
                                accessibilityLabel='Same-Day Weather Nudge'
                            />
                        </Row>

                        {ns.sameDayNudgeEnabled && ns.weatherChangeEnabled && (
                            <Text style={[s.hint, st.subConfig]}>
                                Weather Change Alert is also on — you may get
                                two alerts about the same shift. That one fires
                                at a fixed afternoon time; this one fires at the
                                actual hour.
                            </Text>
                        )}
                    </GlassCard>

                    <GlassCard style={st.card}>
                        <Row st={st}>
                            <RowLabel
                                st={st}
                                title='Missing Piece Heads-up'
                                subtitle="An evening note, at most twice a week, when tomorrow needs something Ojo hasn't seen in your closet."
                            />
                            <Switch
                                value={ns.closetGapEnabled}
                                onValueChange={(v) =>
                                    set('closetGapEnabled', v)
                                }
                                trackColor={{
                                    false: colors.glassBorder,
                                    true: colors.toggleTrackActive,
                                }}
                                thumbColor={
                                    ns.closetGapEnabled
                                        ? colors.toggleThumbActive
                                        : colors.textMuted
                                }
                                accessibilityLabel='Missing Piece Heads-up'
                            />
                        </Row>
                    </GlassCard>
                </View>

                <View style={st.section}>
                    <Text style={s.sectionLabel}>Trips</Text>

                    <GlassCard style={st.card}>
                        <Row st={st}>
                            <RowLabel
                                st={st}
                                title='Trip Packing Reminder'
                                subtitle='Reminds you to check your TripFit packing list a week out and again 2 days before each trip.'
                            />
                            <Switch
                                value={ns.tripPackingEnabled}
                                onValueChange={(v) =>
                                    set('tripPackingEnabled', v)
                                }
                                trackColor={{
                                    false: colors.glassBorder,
                                    true: colors.toggleTrackActive,
                                }}
                                thumbColor={
                                    ns.tripPackingEnabled
                                        ? colors.toggleThumbActive
                                        : colors.textMuted
                                }
                                accessibilityLabel='Trip Packing Reminder'
                            />
                        </Row>
                    </GlassCard>

                    <GlassCard style={st.card}>
                        <Row st={st}>
                            <RowLabel
                                st={st}
                                title='Trip Mode Morning Outfit'
                                subtitle="A morning nudge points you to the outfit you planned for that day: on a trip's first day, then each day after once Ojo confirms you've arrived."
                            />
                            <Switch
                                value={ns.tripModeMorningEnabled}
                                onValueChange={(v) =>
                                    set('tripModeMorningEnabled', v)
                                }
                                trackColor={{
                                    false: colors.glassBorder,
                                    true: colors.toggleTrackActive,
                                }}
                                thumbColor={
                                    ns.tripModeMorningEnabled
                                        ? colors.toggleThumbActive
                                        : colors.textMuted
                                }
                                accessibilityLabel='Trip Mode Morning Outfit'
                            />
                        </Row>
                    </GlassCard>
                </View>

                <View style={st.section}>
                    <Text style={s.sectionLabel}>Weekly</Text>

                    <GlassCard style={st.card}>
                        <Row st={st}>
                            <RowLabel
                                st={st}
                                title='Weekly Wardrobe Recap'
                                subtitle='A weekly prompt to review your outfit history and discover new combinations.'
                            />
                            <Switch
                                value={ns.weeklyRecapEnabled}
                                onValueChange={(v) =>
                                    set('weeklyRecapEnabled', v)
                                }
                                trackColor={{
                                    false: colors.glassBorder,
                                    true: colors.toggleTrackActive,
                                }}
                                thumbColor={
                                    ns.weeklyRecapEnabled
                                        ? colors.toggleThumbActive
                                        : colors.textMuted
                                }
                                accessibilityLabel='Weekly Wardrobe Recap'
                            />
                        </Row>

                        {ns.weeklyRecapEnabled && (
                            <View style={st.subConfig}>
                                <Text style={st.subLabel}>Send on</Text>
                                <ChipRow
                                    s={s}
                                    options={[0, 1, 2, 3, 4, 5, 6]}
                                    selected={ns.weeklyRecapDay}
                                    onSelect={(v) => set('weeklyRecapDay', v)}
                                    labelFn={(v) => DAY_LABELS[v]}
                                />
                            </View>
                        )}
                    </GlassCard>
                </View>

                {error !== '' && (
                    <View style={[s.statusMsg, s.error]}>
                        <Text
                            style={{
                                color: colors.errorText,
                                fontFamily: fonts.body,
                                fontSize: 13,
                            }}
                        >
                            {error}
                        </Text>
                    </View>
                )}
                {saved && (
                    <View style={[s.statusMsg, s.success]}>
                        <Text
                            style={{
                                color: colors.successText,
                                fontFamily: fonts.body,
                                fontSize: 13,
                            }}
                        >
                            Notification settings saved.
                        </Text>
                    </View>
                )}

                <Pressable
                    style={[
                        s.saveBtn,
                        (saving || !anyEnabled) && s.saveBtnDisabled,
                    ]}
                    onPress={handleSave}
                    disabled={saving}
                    accessibilityRole='button'
                    accessibilityLabel={saving ? 'Saving' : 'Save Changes'}
                    accessibilityState={{
                        busy: saving,
                        disabled: saving || !anyEnabled,
                    }}
                >
                    {saving ? (
                        <Animated.View
                            style={{
                                width: 20,
                                height: 20,
                                transform: [{ rotate: savingRotate }],
                            }}
                        >
                            <SunnyIcon
                                size={20}
                                decorative
                            />
                        </Animated.View>
                    ) : (
                        <Text style={s.saveBtnText}>Save Changes</Text>
                    )}
                </Pressable>

                <Text style={[s.hint, { textAlign: 'center' }]}>
                    All notifications need permission to reach you.{'\n'}
                    Morning Brief and Weekly Recap are prepared on your device —
                    open Ojo now and then to keep them current.
                </Text>
            </ScrollView>
        </SafeAreaView>
    );
}
