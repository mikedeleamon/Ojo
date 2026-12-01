import { Image as RNImage } from 'react-native';
import { Button, Host, Image } from '@expo/ui/swift-ui';
import {
    accessibilityLabel as a11yLabel,
    buttonBorderShape,
    buttonStyle,
    frame,
    opacity,
    resizable,
    tint,
} from '@expo/ui/swift-ui/modifiers';
import { isGlassEffectAPIAvailable } from 'expo-glass-effect';
import {
    HeaderGlassButtonFallback,
    type HeaderGlassButtonProps,
} from './HeaderGlassButtonFallback';

const LIQUID_GLASS = isGlassEffectAPIAvailable();
const GLYPH_SIZE = 22;

/**
 * Home's Location and Settings buttons: a real SwiftUI Button with the iOS 26
 * glass style, so a press gets the system's own response (the glass swells and
 * lights under the finger) instead of a hand-made opacity dip. The glyph is the
 * app's own white pin / gear PNG, the same images the Duo's nav-bar items use.
 *
 * Before iOS 26 (no glass button style) and with the perf panel's glass switch
 * off, it falls back to the GlassCard + Pressable button.
 */
export function HeaderGlassButton(props: HeaderGlassButtonProps) {
    const { onPress, accessibilityLabel, glyph, size, glassTint, disableGlass } = props;
    if (!LIQUID_GLASS || disableGlass) return <HeaderGlassButtonFallback {...props} />;

    // Metro serves the asset over http in development and a file:// path in a
    // release or OTA bundle; the SwiftUI Image reads either.
    const uri = RNImage.resolveAssetSource(glyph)?.uri;

    return (
        <Host style={{ width: size, height: size }} alignment='center'>
            <Button
                onPress={onPress}
                modifiers={[
                    buttonStyle('glass'),
                    buttonBorderShape('circle'),
                    ...(glassTint ? [tint(glassTint)] : []),
                    a11yLabel(accessibilityLabel),
                ]}
            >
                <Image
                    uiImage={uri}
                    modifiers={[
                        resizable(),
                        // The glass style pads the label; this makes the circle
                        // come out at `size`.
                        frame({ width: GLYPH_SIZE, height: GLYPH_SIZE }),
                        frame({ width: size - 16, height: size - 16 }),
                        opacity(0.85),
                    ]}
                />
            </Button>
        </Host>
    );
}
