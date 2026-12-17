import { Stack } from 'expo-router';
import { useTheme } from '../../src/theme/ThemeContext';

// Locations draws its own header, but keeps a stack of its own for the iPhone
// Duo, where Back moves into a see-through bar (useSideColumnBack). That bar has
// to belong to the page: on the root stack's, which Home doesn't have, iOS faded
// it out over Home on the way back.
export default function LocationsLayout() {
    const { colors } = useTheme();
    return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bgDefault } }} />;
}
