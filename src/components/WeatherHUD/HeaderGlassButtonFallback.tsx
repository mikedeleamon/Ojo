import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { GlassCard } from '../primitives';

export interface HeaderGlassButtonProps {
    onPress: () => void;
    accessibilityLabel: string;
    /** White glyph PNG (22 pt, @2x/@3x) the native button draws. */
    glyph: number;
    /** The same glyph as a React view, for the fallback button. */
    icon: ReactNode;
    /** Outer diameter in points. */
    size: number;
    /** Tints the glass on pale skies so the white glyph keeps its contrast. */
    glassTint?: string;
    /** The perf panel's glass switch; off draws the translucent fallback. */
    disableGlass?: boolean;
}

/**
 * The pre-iOS 26 / Android / glass-off header button: a GlassCard circle
 * around a Pressable that dims while held.
 */
export function HeaderGlassButtonFallback({
    onPress,
    accessibilityLabel,
    icon,
    size,
    glassTint,
    disableGlass,
}: HeaderGlassButtonProps) {
    return (
        <GlassCard
            glassStyle='clear'
            style={st.circle}
            tintColor={glassTint}
            disableGlass={disableGlass}
        >
            <Pressable
                onPress={onPress}
                accessibilityLabel={accessibilityLabel}
                accessibilityRole='button'
                style={({ pressed }) => [
                    st.inner,
                    { width: size, height: size, opacity: pressed ? 0.6 : 1 },
                ]}
            >
                {icon}
            </Pressable>
        </GlassCard>
    );
}

const st = StyleSheet.create({
    circle: { borderRadius: 999, overflow: 'hidden' },
    inner: { alignItems: 'center', justifyContent: 'center' },
});
