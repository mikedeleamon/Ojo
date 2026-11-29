import {
    __resetLaunchSplashForTests,
    getLaunchReady,
    isLaunchDone,
    launchWeatherFor,
    markLaunchDone,
    markLaunchReady,
    type LaunchWeather,
} from '../launchSplash';
import { buildBeat } from '../../components/LaunchSplash/beats';

describe('launchWeatherFor', () => {
    it.each([
        ['Thunderstorms', true, 'thunder'],
        ['Heavy Rain', true, 'rain'],
        ['Drizzle', false, 'drizzle'],
        ['Snow', true, 'snow'],
        ['Freezing Rain', true, 'ice'],
        ['Foggy', true, 'fog'],
        ['Haze', true, 'haze'],
        ['Hot', true, 'hot'],
        ['Cloudy', false, 'cloudy'],
        ['Partly Cloudy', true, 'partly'],
        ['Partly Cloudy', false, 'night'],
        ['Mostly Clear', true, 'clear'],
        ['Sunny', true, 'clear'],
        ['Clear', false, 'night'],
        ['Windy', true, 'wind'],
        ['Breezy', false, 'wind'],
    ] as const)('%s (day: %s) → %s', (condition, isDay, want) => {
        expect(launchWeatherFor(condition, isDay)).toBe(want);
    });
});

describe('launch signals', () => {
    beforeEach(() => __resetLaunchSplashForTests());

    it('keeps only the first ready, so a later city switch never replays it', () => {
        markLaunchReady('rain');
        markLaunchReady('clear');
        markLaunchReady(null);
        expect(getLaunchReady()).toEqual({ weather: 'rain' });
    });

    it('ignores a ready that arrives after the splash is gone', () => {
        markLaunchDone();
        markLaunchReady('snow');
        expect(getLaunchReady()).toBeNull();
        expect(isLaunchDone()).toBe(true);
    });
});

describe('buildBeat', () => {
    const ALL: LaunchWeather[] = ['rain', 'drizzle', 'thunder', 'snow', 'ice', 'wind', 'fog', 'haze', 'cloudy', 'partly', 'clear', 'hot', 'night'];
    const stages = [
        { W: 393, H: 852, logoX: 121.5, logoY: 351 },  // iPhone 16
        { W: 466, H: 678, logoX: 158, logoY: 264 },    // Duo cover
        { W: 951, H: 669, logoX: 400.5, logoY: 259.5 }, // Duo inner
    ];

    it.each(ALL)('%s: every particle and track is playable', w => {
        for (const stage of stages) {
            const beat = buildBeat(w, stage);
            expect(beat.holdMs).toBeGreaterThan(0);
            expect(beat.holdMs).toBeLessThanOrEqual(600);
            for (const p of beat.particles) {
                expect(p.duration).toBeGreaterThan(0);
                expect(p.delay).toBeGreaterThanOrEqual(0);
                expect(p.keys.length).toBeGreaterThanOrEqual(2);
                expect(p.keys[0].at).toBe(0);
                expect(p.keys[p.keys.length - 1].at).toBe(1);
                p.keys.forEach((k, i) => {
                    if (i) expect(k.at).toBeGreaterThan(p.keys[i - 1].at);
                    for (const v of [k.x, k.y, k.o, k.sx, k.sy]) expect(Number.isFinite(v)).toBe(true);
                    expect(k.o).toBeGreaterThanOrEqual(0);
                    expect(k.o).toBeLessThanOrEqual(1);
                });
            }
            for (const t of [beat.umbrella, beat.foldX, beat.foldY, beat.squint, beat.evaporate]) {
                if (!t) continue;
                expect(t.at.length).toBe(t.v.length);
                expect(t.at[0]).toBe(0);
                expect(t.at[t.at.length - 1]).toBe(1);
            }
        }
    });

    it('moves the umbrella only where the weather does', () => {
        const stage = stages[0];
        const moved = ALL.filter(w => buildBeat(w, stage).umbrella).sort();
        expect(moved).toEqual(['hot', 'thunder', 'wind']);
        const folded = ALL.filter(w => buildBeat(w, stage).foldX).sort();
        expect(folded).toEqual(['clear', 'cloudy', 'night', 'partly']);
    });
});
