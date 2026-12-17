import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { redirectSystemPath } from './+native-intent';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Font from 'expo-font';
import { ThemeProvider, useTheme } from '../src/theme/ThemeContext';
import { SettingsProvider } from '../src/context/SettingsContext';
import { ActiveLocationProvider } from '../src/context/ActiveLocationContext';
import { WeatherProvider } from '../src/context/WeatherContext';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { PurchasesProvider } from '../src/context/PurchasesContext';
import { ConfirmProvider } from '../src/components/ConfirmDialog';
import { FoldLayoutProvider } from '../src/context/FoldLayoutContext';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { isOnboardingComplete, isOnboardingPending } from '../src/lib/onboarding';
import { recordAppOpen } from '../src/services/reviewManager';
import { reconcileWeeklyRecap, reconcileMorningBriefs, reconcileSameDayNudges } from '../src/lib/notifications';
import { claimReconcile } from '../src/lib/launchReconcile';
import { markLaunchReady } from '../src/lib/launchSplash';
import LaunchSplash from '../src/components/LaunchSplash/LaunchSplash';
// The background tasks themselves are defined from the app entry (index.ts).
import { syncBackgroundWork } from '../src/lib/background/lifecycle';
import * as Sentry from '@sentry/react-native';
import { scrubBreadcrumb, scrubEvent } from '../src/lib/sentryScrub';

// Crash and error reporting. Off in development so local work doesn't burn
// quota or bury real production events.
//
// What we send is deliberately narrow: it matches what the privacy policy
// already declares in src/config/legal.ts §2.2 — device info, app version,
// and error reports, nothing more. The wizard's defaults collected more than
// that, and each one is off for a specific reason noted below. Turning any of
// them on means updating the policy and the App Store privacy labels first.
Sentry.init({
  dsn: 'https://06b067cae6dd4e7ec877a2b838d5ee7a@o4511952303423488.ingest.us.sentry.io/4511952313712640',

  enabled: !__DEV__,
  environment: __DEV__ ? 'development' : 'production',

  // Would attach IP addresses and user context to every event. The policy's
  // "Information We Do NOT Collect" section doesn't carve out room for it.
  sendDefaultPii: false,

  // Would forward console output. This app logs enough user-adjacent detail
  // that it isn't safe to ship off-device wholesale.
  enableLogs: false,

  // Session Replay records the screen — closet photos, name, email, city.
  // Undeclared, and the app is open to users as young as 13, so replay of a
  // minor's session is not something to enable casually.
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 0,

  // Coordinates travel as query params on the weather and trip endpoints, and
  // Sentry records request URLs verbatim. Both hooks strip query strings — see
  // src/lib/sentryScrub.ts for why a crash report never needs that precision.
  beforeBreadcrumb: scrubBreadcrumb,
  beforeSend: scrubEvent,
});

// Held until LaunchSplash has drawn its first frame, which matches this one.
SplashScreen.preventAutoHideAsync();

// The reconcilers below are claimed through lib/launchReconcile: AuthGate's
// effect can re-run on every segment change, but each of them only needs to
// happen once — and, since the answer is per-account, once *per signed-in
// session* rather than per app process, which is what the guards they replaced
// got wrong. Signing into a second account re-arms all of them (AuthContext).
//
//   weeklyRecap  — re-applies the current schedule, self-healing stale copy.
//   morningBrief — cancel-only: catches the brief being switched off on another
//                  device, since settings sync through the server but scheduled
//                  notifications don't. Refilling the window needs weather and
//                  closet data, so that stays with useMorningBriefScheduler on
//                  the home screen.
//   sameDayNudge — cancel-only, same reasoning as the Brief's.
//   backgroundWork — registers the background refresh and, with "Always"
//                  location, the area-change region (lib/background/tasks.ts).

// ─── Auth redirect ───────────────────────────────────────────────────────────
function AuthGate({ children }: { children: React.ReactNode }) {
  const { isReady, isLoggedIn } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!isReady) return;

    const segs = segments as readonly string[];
    const inAuthGroup    = segs[0] === '(auth)';
    const onResetScreen  = segs[1] === 'reset-password';
    const onOnboarding   = segs[1] === 'onboarding';
    // Onboarding's first-outfit step opens the camera modal on top of itself.
    const onCapture      = segs[0] === 'capture';

    // Reset-password deep link must always reach its screen, even for users
    // who are already signed in.
    if (onResetScreen) {
      markLaunchReady(null);
      return;
    }

    // Launch landing anywhere but Home has no weather for the splash to wait
    // for; Home sends its own ready from WeatherHUD.
    if (!isLoggedIn) {
      markLaunchReady(null);
      if (!inAuthGroup) router.replace('/(auth)/login');
      return;
    }

    if (isLoggedIn) {
      Promise.all([
        isOnboardingPending(),
        isOnboardingComplete(),
      ]).then(([pending, done]) => {
        if (claimReconcile('weeklyRecap')) {
          reconcileWeeklyRecap().catch(() => {});
        }

        if (claimReconcile('morningBrief')) {
          reconcileMorningBriefs().catch(() => {});
        }

        if (claimReconcile('sameDayNudge')) {
          reconcileSameDayNudges().catch(() => {});
        }

        if (claimReconcile('backgroundWork')) {
          syncBackgroundWork().catch(() => {});
        }

        // Onboarding is shown only when it was explicitly requested by completing
        // the sign-up form (the `pending` flag) and hasn't been finished yet.
        // Users signed in from remembered credentials or the login screen have no
        // pending flag, so they skip straight to the tabs.
        if (pending && !done) {
          markLaunchReady(null);
          if (!onOnboarding && !onCapture) router.replace('/(auth)/onboarding');
        } else if ((!pending || done) && inAuthGroup && !onOnboarding) {
          router.replace('/(tabs)');
        }
      });
    }
  }, [isReady, isLoggedIn, segments]);

  if (!isReady) return null;

  return <>{children}</>;
}

// ─── Notification tap routing ────────────────────────────────────────────────
// Local notifications carry an optional `data.url` (`ojo://…`) — the same
// scheme the widget deep links use, mapped through the same +native-intent
// table so notification taps and widget taps can't drift apart. Covers both
// cold starts (the response that launched the app) and warm taps. Renders
// nothing; lives inside AuthGate so the login redirect still wins when
// signed out.
function NotificationDeepLinkRouter() {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();
  const handledId = useRef<string | null>(null);

  useEffect(() => {
    if (!response) return;
    const url = response.notification.request.content.data?.url;
    if (typeof url !== 'string') return;

    // Each tap is one response object; dedupe so re-renders don't re-navigate.
    const id = `${response.notification.request.identifier}:${response.notification.date}`;
    if (handledId.current === id) return;
    handledId.current = id;

    try {
      const mapped = redirectSystemPath({ path: url, initial: false });
      if (mapped && mapped.startsWith('/')) router.push(mapped as never);
    } catch {
      // Never let a bad link crash launch — the app just opens normally.
    }
  }, [response, router]);

  return null;
}

// ─── Root layout ─────────────────────────────────────────────────────────────
export default Sentry.wrap(function RootLayout() {
  const [fontsLoaded, setFontsLoaded] = useState(false);

  // Counts cold starts only (this effect runs once per process launch, not
  // per foreground resume) — feeds the in-app review eligibility check.
  useEffect(() => {
    recordAppOpen().catch(() => {});
  }, []);

  // The native launch screen is hidden by LaunchSplash, once its own first
  // frame (identical to the native one) is on screen.
  useEffect(() => {
    const loadFonts = async () => {
      try {
        await Font.loadAsync({
          DMSerifDisplay: require('../assets/fonts/DMSerifDisplay-Regular.ttf'),
          'Fraunces-SemiBold': require('../assets/fonts/Fraunces-SemiBold.ttf'),
          Outfit:          require('../assets/fonts/Outfit_400Regular.ttf'),
          'Outfit-Light':    require('../assets/fonts/Outfit_300Light.ttf'),
          'Outfit-Regular':  require('../assets/fonts/Outfit_400Regular.ttf'),
          'Outfit-Medium':   require('../assets/fonts/Outfit_500Medium.ttf'),
          'Outfit-SemiBold': require('../assets/fonts/Outfit_600SemiBold.ttf'),
          'Outfit-Bold':     require('../assets/fonts/Outfit_700Bold.ttf'),
        });
      } finally {
        setFontsLoaded(true);
      }
    };
    loadFonts();
  }, []);

  // LaunchSplash covers everything from the first frame, fonts loading
  // included, and stays in the same place in the tree so it never restarts.
  return (
    <View style={{ flex: 1 }}>
      {fontsLoaded && (
        <ErrorBoundary>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <ThemeProvider>
              <SafeAreaProvider>
                <FoldLayoutProvider>
                <AuthProvider>
                  <PurchasesProvider>
                  <SettingsProvider>
                    <ActiveLocationProvider>
                    <WeatherProvider>
                      <ConfirmProvider>
                        <AuthGate>
                          <ThemedStatusBar />
                          <NotificationDeepLinkRouter />
                          {/* Stack so the camera screen can present as a fullScreenModal
                              that covers the native tab bar. All other routes are
                              auto-discovered and inherit default options. */}
                          <Stack screenOptions={{ headerShown: false }}>
                            <Stack.Screen
                              name="capture"
                              options={{
                                presentation: 'fullScreenModal',
                                animation: 'slide_from_bottom',
                                gestureEnabled: false,
                              }}
                            />
                            {/* Locations opens from Home's button on the left,
                                so it comes in from that side, and swipes back
                                out to it. */}
                            <Stack.Screen
                              name="locations"
                              options={{
                                animation: 'slide_from_left',
                                animationMatchesGesture: true,
                              }}
                            />
                          </Stack>
                        </AuthGate>
                      </ConfirmProvider>
                    </WeatherProvider>
                    </ActiveLocationProvider>
                  </SettingsProvider>
                  </PurchasesProvider>
                </AuthProvider>
                </FoldLayoutProvider>
              </SafeAreaProvider>
            </ThemeProvider>
          </GestureHandlerRootView>
        </ErrorBoundary>
      )}
      <LaunchSplash />
    </View>
  );
});

function ThemedStatusBar() {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
}
