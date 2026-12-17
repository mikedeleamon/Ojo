/**
 * TomorrowSky — a whole sky of tomorrow's (its colors and its weather), faded
 * in over tonight's by how far Home's sunrise line has travelled up the screen.
 *
 * Home stacks two of these, dawn then mid-morning, so scrolling past tonight
 * runs through the night into the morning. The colors and layers come from the
 * same functions today's sky uses (gradientFor, backdropLayersFor), so every
 * weather gets its own change without a case of its own here.
 */

import { StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import CloudDrift from './CloudDrift';
import FlakeFall from './FlakeFall';
import FogDrift from './FogDrift';
import SunGlare from './SunGlare';
import StormIconLightning from '../WeatherIcons/StormIconLightning';
import { gradientFor } from '../../lib/weather/conditions';
import { backdropLayersFor } from '../../lib/weather/backdropLayers';
import { SNOW_GROUPS } from '../../lib/weather/backdropSpec';
import {
    cloudBackdropLift,
    isLightSky,
    lightSkyFade,
    HAZY_BACKDROP_LIFT,
    PARTICLE_BACKDROP_LIFT,
} from '../../lib/weather/skyContrast';

export interface SunPosition {
    elevationDeg: number;
    isRising: boolean;
}

export const DAWN_SUN: SunPosition = { elevationDeg: 1, isRising: true };
export const MORNING_SUN: SunPosition = { elevationDeg: 16, isRising: true };

/** The colors, weather layers and readability of one of tomorrow's skies. */
export function skyFor(condition: string, sun: SunPosition) {
    const gradient = gradientFor(condition, true, sun.elevationDeg, sun.isRising);
    const layers = backdropLayersFor(condition, true);
    const light = isLightSky(gradient);
    return { gradient, layers, light, cloudy: !!layers.clouds };
}

interface Props {
    condition: string;
    sun: SunPosition;
    scrollY: SharedValue<number>;
    /** The sunrise line's place in the page; 0 until it has been laid out. */
    sunriseY: SharedValue<number>;
    /** The sky starts to show when the line is this far down the screen (0–1)… */
    start: number;
    /** …and is complete after it has risen this much further. */
    span: number;
    height: number;
    /** Mount the falling and drifting weather (only while this sky can be seen). */
    particles: boolean;
    animate: boolean;
}

export default function TomorrowSky({
    condition, sun, scrollY, sunriseY, start, span, height, particles, animate,
}: Props) {
    const { gradient, layers, light } = skyFor(condition, sun);
    const fade = light || layers.clouds
        ? lightSkyFade(
              gradient,
              layers.clouds
                  ? cloudBackdropLift(layers.clouds, light)
                  : layers.glare || layers.fog
                    ? HAZY_BACKDROP_LIFT
                    : PARTICLE_BACKDROP_LIFT,
          )
        : null;

    const style = useAnimatedStyle(() => {
        const line = sunriseY.value;
        const risen = line > 0 ? (scrollY.value + height * start - line) / (height * span) : 0;
        // Never on a page that hasn't been scrolled, however short it is.
        const scrolled = scrollY.value / (height * 0.1);
        return { opacity: Math.max(0, Math.min(1, risen, scrolled)) };
    }, [height, start, span]);

    return (
        <Animated.View style={[StyleSheet.absoluteFill, style]} pointerEvents='none'>
            <LinearGradient
                colors={gradient as unknown as [string, string, ...string[]]}
                style={StyleSheet.absoluteFill}
            />
            {particles && (
                <>
                    {layers.glare && <SunGlare animate={animate} />}
                    {layers.rain && (
                        <StormIconLightning
                            fullWidth
                            fullHeight
                            showCloud={false}
                            showBolts={false}
                            showRain
                            showFlash={layers.flash}
                            rainVariant={layers.rain === 'storm' ? undefined : layers.rain}
                            animate={animate}
                        />
                    )}
                    {layers.flakes && <FlakeFall groups={SNOW_GROUPS} animate={animate} />}
                    {layers.fog && <FogDrift animate={animate} />}
                    {layers.clouds && <CloudDrift cover={layers.clouds} dim={!light} animate={animate} />}
                </>
            )}
            {fade && (
                <LinearGradient
                    colors={fade.colors}
                    locations={fade.locations}
                    style={StyleSheet.absoluteFill}
                />
            )}
        </Animated.View>
    );
}
