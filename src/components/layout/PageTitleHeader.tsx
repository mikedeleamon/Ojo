import { StyleSheet } from 'react-native';
import { Pressable, Text, View } from '../primitives';
import { useTheme } from '../../theme/ThemeContext';
import { spacing } from '../../theme/tokens';
import { useSideRail } from '../../hooks/useSideRail';

interface Props {
    title: string;
    /** Left out when there's nowhere to go back to (a page beside the list). */
    onBack?: () => void;
    /** What VoiceOver calls the chevron. */
    backLabel?: string;
}

/**
 * The header of Account, the pages inside it, and Locations: a back chevron, the
 * page name in the display face, and a rule under both.
 *
 * On the iPhone Duo the chevron is left out; the page puts Back in the side
 * column instead (useSideColumnBack).
 */
export function PageTitleHeader({ title, onBack, backLabel = 'Go to Home' }: Props) {
    const { colors } = useTheme();
    const sideRail = useSideRail();

    return (
        <View style={[styles.header, { borderBottomColor: colors.glassBorder }]}>
            {!sideRail && onBack && (
                <Pressable
                    onPress={onBack}
                    hitSlop={12}
                    style={styles.backBtn}
                    accessibilityLabel={backLabel}
                    accessibilityRole='button'
                >
                    <Text style={[styles.backArrow, { color: colors.textPrimary }]}>‹</Text>
                </Pressable>
            )}
            <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole='header'>
                {title}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        padding: spacing.md,
        paddingBottom: 12,
        borderBottomWidth: 1,
    },
    backBtn: { padding: 4 },
    backArrow: { fontSize: 28, lineHeight: 32 },
    title: {
        fontFamily: 'DMSerifDisplay',
        fontSize: 28,
        flexShrink: 1,
    },
});
