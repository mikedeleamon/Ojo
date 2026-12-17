import { useCallback, useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import SettingsScreen from '../../src/features/settings/SettingsScreen';
import { PageTitleHeader } from '../../src/components/layout/PageTitleHeader';
import { useFoldLayout } from '../../src/context/FoldLayoutContext';
import { useAuth } from '../../src/context/AuthContext';
import { useTheme } from '../../src/theme/ThemeContext';
import { useSideColumnBack, type SideColumnBack } from '../../src/hooks/useSideColumnBack';

// These run full screen in every layout, and lay themselves out in two panes.
const FULL_SCREEN_ROUTES = new Set(['recap', 'upgrade']);

// The pages that wear Account's header. Recap and Ojo Pro draw their own.
const PAGE_TITLES: Record<string, string> = {
    profile: 'Profile',
    password: 'Password',
    history: 'Wear Calendar',
    preferences: 'Style Preferences',
    location: 'Default City',
    'price-backfill': 'Add Prices',
    notifications: 'Notifications',
    'trip-mode': 'Trip Mode',
    permissions: 'Permissions',
    'data-usage': 'Data Usage',
    legal: 'Legal',
};

/**
 * One page inside Account, under the same header as Account itself. `beside` is
 * true when the settings list is showing next to the page, where there's nothing
 * to go back to.
 */
function AccountPage({ title, beside, children }: { title: string; beside: boolean; children: ReactNode }) {
    const { colors } = useTheme();
    const router = useRouter();
    // Falls back to /account when there's nothing to pop: Insights pushes
    // price-backfill from outside this stack.
    const goBack = useCallback(
        () => (router.canGoBack() ? router.back() : router.replace('/account')),
        [router],
    );
    // iPhone Duo: the button is in the side column. Beside the list it takes you
    // Home instead, since the list's own Home button is hidden there.
    const sideColumnItem = useMemo<SideColumnBack>(
        () => beside
            ? { label: 'Home', kind: 'home', onPress: () => router.navigate('/(tabs)'), tintColor: colors.textPrimary }
            : { label: 'Back', onPress: goBack, tintColor: colors.textPrimary },
        [beside, goBack, router, colors.textPrimary],
    );
    useSideColumnBack(sideColumnItem);

    return (
        // The pages inside leave the top edge to this.
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgDefault }} edges={['top', 'left', 'right']}>
            <PageTitleHeader title={title} onBack={beside ? undefined : goBack} backLabel='Go back' />
            <View style={{ flex: 1 }}>{children}</View>
        </SafeAreaView>
    );
}

export default function AccountLayout() {
    const { colors } = useTheme();
    const fold = useFoldLayout();
    const { logout } = useAuth();
    const segments = useSegments() as string[];
    const route = segments[segments.length - 1];
    // Two panes: the settings list stays on the left and the stack runs on the
    // right, so a row opens beside the list. The stack keeps its place in the
    // tree (by key), which means folding can't remount it and lose a form.
    const showList = fold.mode === 'two-pane' && fold.axis === 'row' && !FULL_SCREEN_ROUTES.has(route);

    return (
        <View style={{ flex: 1, flexDirection: showList ? 'row' : 'column', backgroundColor: colors.bgDefault }}>
        {showList && (
            <View key='list' style={{ width: fold.panes?.primary.width }}>
                <SettingsScreen onLogout={logout} embedded activeRoute={route} />
            </View>
        )}
        <View key='stack' style={{ flex: 1 }}>
        <Stack
            screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bgDefault } }}
            screenLayout={({ children, route: screen }) => {
                const title = PAGE_TITLES[screen.name];
                return title
                    ? <AccountPage title={title} beside={showList}>{children}</AccountPage>
                    : children;
            }}
        >
            <Stack.Screen name='index' />
        </Stack>
        </View>
        </View>
    );
}
