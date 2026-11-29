/**
 * The cold-start launch animation's two signals (see components/LaunchSplash).
 *
 *   ready — the first screen behind the splash has something to show. Home
 *           sends it from WeatherHUD's first settled load, with the weather it
 *           settled on; AuthGate sends it with no weather when launch lands on
 *           sign-in or onboarding instead. Only the first call counts, so a
 *           city switch or a refresh later can never replay the animation.
 *   done  — the animation has finished and the overlay is gone. Until then
 *           WeatherHUD keeps its own loader hidden, so the sky seen through
 *           the logo's eye is never covered by a second loader.
 *
 * Module state rather than context: the overlay sits above every provider in
 * app/_layout.tsx, and WeatherHUD is far below them.
 */

import { useSyncExternalStore } from 'react';
import { classifyCondition } from './weather/conditions';

/** The weathers the splash has a beat for. */
export type LaunchWeather =
    | 'rain'
    | 'drizzle'
    | 'thunder'
    | 'snow'
    | 'ice'
    | 'wind'
    | 'fog'
    | 'haze'
    | 'cloudy'
    | 'partly'
    | 'clear'
    | 'hot'
    | 'night';

export interface LaunchReady {
    /** Null when there's no weather to show (signed out, or the load failed). */
    weather: LaunchWeather | null;
}

let ready: LaunchReady | null = null;
let done = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => {
        listeners.delete(l);
    };
};

export function markLaunchReady(weather: LaunchWeather | null): void {
    if (ready || done) return;
    ready = { weather };
    emit();
}

export function markLaunchDone(): void {
    if (done) return;
    done = true;
    emit();
}

export const getLaunchReady = (): LaunchReady | null => ready;
export const isLaunchDone = (): boolean => done;

export const useLaunchReady = (): LaunchReady | null =>
    useSyncExternalStore(subscribe, getLaunchReady, getLaunchReady);

/** True while the launch animation still covers the screen. */
export const useLaunchCovering = (): boolean =>
    !useSyncExternalStore(subscribe, isLaunchDone, isLaunchDone);

/**
 * The splash beat for a WeatherKit condition. Follows the same classifier as
 * Home's sky, plus wind, which Home has no sky of its own for: "Windy" and
 * "Breezy" classify as clear there.
 */
export function launchWeatherFor(condition: string, isDay: boolean): LaunchWeather {
    const kind = classifyCondition(condition);
    const c = condition.toLowerCase();
    switch (kind) {
        case 'thunderstorm':
            return 'thunder';
        case 'snow':
        case 'ice':
        case 'drizzle':
        case 'rain':
        case 'hot':
        case 'fog':
        case 'haze':
        case 'cloudy':
            return kind;
        case 'partlyCloudy':
            return isDay ? 'partly' : 'night';
        case 'sunny':
        case 'clear':
            if (c.includes('wind') || c.includes('breez')) return 'wind';
            return isDay ? 'clear' : 'night';
    }
}

/** Test-only: put the signals back to a fresh launch. */
export function __resetLaunchSplashForTests(): void {
    ready = null;
    done = false;
    listeners.clear();
}
