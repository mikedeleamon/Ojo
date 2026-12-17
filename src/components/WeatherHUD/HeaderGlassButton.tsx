import { Image as RNImage } from 'react-native';
import { Button, Host, Image } from '@expo/ui/swift-ui';
import {
    accessibilityLabel as a11yLabel,
    buttonStyle,
    contentShape,
    frame,
    glassEffect,
    opacity,
    resizable,
    shapes,
} from '@expo/ui/swift-ui/modifiers';
import { isGlassEffectAPIAvailable } from 'expo-glass-effect';
import {
    HeaderGlassButtonFallback,
    type HeaderGlassButtonProps,
} from './HeaderGlassButtonFallback';

const LIQUID_GLASS = isGlassEffectAPIAvailable();
const GLYPH_SIZE = 22;

/**
 * Home's Location and Settings buttons: a real SwiftUI Button wearing iOS 26's
 * clear glass, so the sky shows through and a press gets the system's own
 * response (the glass swells and lights under the finger) instead of a
 * hand-made opacity dip. The glyph is the app's own white pin / gear PNG, the
 * same images the Duo's nav-bar items use.
 *
 * The clear glass takes no tint on purpose. `glassTint` follows how pale the
 * horizon is, and these sit at the top of the sky, so it only reaches the
 * fallback.
 *
 * Before iOS 26 (no glass effect) and with the perf panel's glass switch off,
 * it falls back to the GlassCard + Pressable button.
 */
export function HeaderGlassButton(props: HeaderGlassButtonProps) {
    const { onPress, accessibilityLabel, glyph, size, disableGlass } = props;
    if (!LIQUID_GLASS || disableGlass) return <HeaderGlassButtonFallback {...props} />;

    // Metro serves the asset over http in development and a file:// path in a
    // release or OTA bundle; the SwiftUI Image reads either.
    const uri = RNImage.resolveAssetSource(glyph)?.uri;

    return (
        <Host style={{ width: size, height: size }} alignment='center'>
            <Button
                onPress={onPress}
                modifiers={[buttonStyle('plain'), a11yLabel(accessibilityLabel)]}
            >
                <Image
                    uiImage={uri}
                    modifiers={[
                        resizable(),
                        frame({ width: GLYPH_SIZE, height: GLYPH_SIZE }),
                        opacity(0.85),
                        // Out to the full circle: all of it glass, all tappable.
                        frame({ width: size, height: size }),
                        contentShape(shapes.circle()),
                        glassEffect({
                            glass: { variant: 'clear', interactive: true },
                            shape: 'circle',
                        }),
                    ]}
                />
            </Button>
        </Host>
    );
}
