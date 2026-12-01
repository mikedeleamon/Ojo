/**
 * DragDismissSheet — a bottom sheet in a transparent Modal that can be pulled
 * down to close, like a system sheet. It follows the finger, closes on a long
 * enough pull or a quick flick, and springs back otherwise; the backdrop fades
 * with the pull. Tapping the backdrop still closes it.
 *
 * Where the drag starts:
 * - `dragAnywhere`: the whole sheet (for sheets with no scrolling list, where a
 *   pull can't be mistaken for a scroll).
 * - otherwise: whatever sits inside a <SheetDragArea> (the grabber and title),
 *   so a list below keeps its own vertical scrolling.
 */

import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
    Extrapolation,
    interpolate,
    runOnJS,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    withTiming,
} from 'react-native-reanimated';

/** A pull this far (pt) closes the sheet on release. */
const CLOSE_DISTANCE = 110;
/** A downward flick this fast (pt/s) closes it from any distance. */
const CLOSE_VELOCITY = 900;
/** Pulling up gives this fraction of the finger's travel, as resistance. */
const UPWARD_RESISTANCE = 0.12;
/** The backdrop is fully faded once the sheet is this far down. */
const BACKDROP_FADE_DISTANCE = 400;

// The builder's type; gesture-handler 3's exported `PanGesture` is its hook API.
type PanGesture = ReturnType<typeof Gesture.Pan>;
const DragContext = createContext<PanGesture | null>(null);

interface Props {
    visible: boolean;
    onClose: () => void;
    /** The sheet's own look and position (absolute, bottom: 0). */
    sheetStyle: StyleProp<ViewStyle>;
    /** The dimmed layer behind the sheet (absoluteFill plus a colour). */
    backdropStyle: StyleProp<ViewStyle>;
    backdropLabel?: string;
    dragAnywhere?: boolean;
    children: ReactNode;
}

export function DragDismissSheet({
    visible,
    onClose,
    sheetStyle,
    backdropStyle,
    backdropLabel = 'Close',
    dragAnywhere = false,
    children,
}: Props) {
    const { height } = useWindowDimensions();
    const drag = useSharedValue(0);

    // A sheet closed by a pull is left below the screen; bring it back for the
    // next open (the Modal's own slide does the entrance).
    useEffect(() => {
        if (visible) drag.value = 0;
    }, [visible, drag]);

    const pan = Gesture.Pan()
        .activeOffsetY([-8, 8])
        .failOffsetX([-24, 24])
        .onUpdate((e) => {
            drag.value = e.translationY > 0 ? e.translationY : e.translationY * UPWARD_RESISTANCE;
        })
        .onEnd((e) => {
            if (e.translationY > CLOSE_DISTANCE || e.velocityY > CLOSE_VELOCITY) {
                drag.value = withTiming(height, { duration: 220 }, (finished) => {
                    if (finished) runOnJS(onClose)();
                });
            } else {
                drag.value = withSpring(0, { damping: 22, stiffness: 260 });
            }
        });

    const sheetMotion = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value }] }));
    const backdropFade = useAnimatedStyle(() => ({
        opacity: interpolate(drag.value, [0, BACKDROP_FADE_DISTANCE], [1, 0], Extrapolation.CLAMP),
    }));

    const sheet = <Animated.View style={[sheetStyle, sheetMotion]}>{children}</Animated.View>;

    return (
        <Modal visible={visible} transparent animationType='slide' onRequestClose={onClose}>
            {/* A Modal is its own native window, so gestures need their own root. */}
            <GestureHandlerRootView style={styles.root}>
                <Animated.View style={[backdropStyle, backdropFade]}>
                    <Pressable
                        style={StyleSheet.absoluteFill}
                        onPress={onClose}
                        accessibilityRole='button'
                        accessibilityLabel={backdropLabel}
                    />
                </Animated.View>
                {dragAnywhere ? (
                    <GestureDetector gesture={pan}>{sheet}</GestureDetector>
                ) : (
                    <DragContext.Provider value={pan}>{sheet}</DragContext.Provider>
                )}
            </GestureHandlerRootView>
        </Modal>
    );
}

/** The part of a DragDismissSheet a pull can start from (grabber, title). */
export function SheetDragArea({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
    const pan = useContext(DragContext);
    if (!pan) return <Animated.View style={style}>{children}</Animated.View>;
    return (
        <GestureDetector gesture={pan}>
            <Animated.View style={style}>{children}</Animated.View>
        </GestureDetector>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1 },
});
