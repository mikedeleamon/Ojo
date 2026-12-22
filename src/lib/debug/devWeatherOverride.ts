/**
 * devWeatherOverride — DEV TOOL. Forces the condition WeatherHUD's backdrop
 * draws, so every look (snow, sleet, fog, storm…) can be checked without
 * waiting for that weather somewhere real.
 *
 *   EXPO_PUBLIC_DEV_CONDITION="Snow" EXPO_PUBLIC_DEV_IS_DAY=false npx expo start --clear
 *
 * EXPO_PUBLIC_DEV_TEMP_F does the same for the temperature the weather glass
 * reacts to (devTempF below), and EXPO_PUBLIC_DEV_SUN_DEG for where the sun is
 * (devSun below).
 *
 * Any condition text classifyCondition understands works. Both variables are
 * inlined at bundle time, hence --clear when changing them. Read only under
 * __DEV__, so a release build ignores them even if they're set.
 */

const FORCED_CONDITION = __DEV__ ? process.env.EXPO_PUBLIC_DEV_CONDITION || null : null;
const FORCED_IS_DAY = __DEV__ ? process.env.EXPO_PUBLIC_DEV_IS_DAY || null : null;

export function devCondition(actual: string): string {
    return FORCED_CONDITION ?? actual;
}

export function devIsDay(actual: boolean): boolean {
    return FORCED_IS_DAY === null ? actual : FORCED_IS_DAY !== 'false';
}

const FORCED_TEMP_F = __DEV__ ? Number(process.env.EXPO_PUBLIC_DEV_TEMP_F || NaN) : NaN;

/**
 * Air temperature (°F) the weather glass reacts to, for checking frost and heat
 * without waiting for them: EXPO_PUBLIC_DEV_TEMP_F=18. Only the glass reads it;
 * the temperatures on screen stay real.
 */
export function devTempF(actual: number): number {
    return Number.isFinite(FORCED_TEMP_F) ? FORCED_TEMP_F : actual;
}

/**
 * DEV TOOL: a whole consistent weather scene, for recording marketing footage.
 * EXPO_PUBLIC_DEV_SCENE=rain | freezing | hot | swing rewrites the fetched current,
 * hourly and daily weather so every part of Home (icons, temperatures,
 * headline, outfit, backdrop, glass) agrees on one kind of day, rather than
 * only the backdrop changing. Read only under __DEV__.
 */
const SCENE = __DEV__ ? process.env.EXPO_PUBLIC_DEV_SCENE || null : null;

type ScenePreset = {
    text: string; precip: string | null; inchPerHr: number;
    temp: number; feels: number; hourly: number[]; hourlyText: [string, string];
    min: number; max: number; pop: number;
    /** Hourly peak gust (mph), one per hour like `hourly`; the layering steps show it. */
    gusts?: number[];
};

const SCENES: Record<string, ScenePreset> = {
    rain: { text: 'Rain', precip: 'Rain', inchPerHr: 0.12, temp: 46, feels: 42,
        hourly: [46, 47, 47, 46, 45, 44, 44, 43], hourlyText: ['Rain', 'Drizzle'], min: 41, max: 48, pop: 90,
        gusts: [18, 21, 24, 26, 22, 19, 17, 15] },
    freezing: { text: 'Snow', precip: 'Snow', inchPerHr: 0.05, temp: 18, feels: 9,
        hourly: [18, 19, 20, 20, 19, 17, 15, 14], hourlyText: ['Snow', 'Flurries'], min: 12, max: 21, pop: 70,
        gusts: [22, 24, 25, 23, 21, 20, 18, 17] },
    hot: { text: 'Clear', precip: null, inchPerHr: 0, temp: 96, feels: 101,
        hourly: [96, 97, 98, 98, 97, 95, 92, 89], hourlyText: ['Clear', 'MostlyClear'], min: 79, max: 98, pop: 0 },
    // A cold start that warms past the shed threshold (feels 68°) by early
    // afternoon and cools after sunset: the day the layering steps are for
    // (jacket on, off after lunch, back on for the walk home). hourly[0] is now.
    swing: { text: 'Mostly sunny', precip: null, inchPerHr: 0, temp: 40, feels: 34,
        hourly: [40, 43, 48, 54, 60, 66, 71, 74, 76, 74, 67, 59, 52], hourlyText: ['MostlySunny', 'MostlyClear'],
        min: 40, max: 76, pop: 5, gusts: [17, 16, 14, 12, 10, 9, 9, 10, 12, 18, 22, 26, 21] },
};

const f2c = (f: number) => Math.round(((f - 32) * 5) / 9);

export function devScene<C extends {
    WeatherText: string; HasPrecipitation: boolean; PrecipitationType?: string | null;
    Precip1hr?: { Imperial?: { Value: number }; Metric?: { Value: number } };
    Temperature: { Imperial: { Value: number; Unit: string }; Metric: { Value: number; Unit: string } };
    RealFeelTemperature: { Imperial: { Value: number; Unit: string }; Metric: { Value: number; Unit: string } };
}, H extends { IconPhrase: string; Temperature: { Value: number; Unit: string } },
   D extends { minTempF: number; maxTempF: number; dayPhrase: string; hasPrecipitation: boolean; precipProbability?: number }>(
    current: C, hourly: H[], daily: D[],
): { current: C; hourly: H[]; daily: D[] } {
    const p = SCENE ? SCENES[SCENE] : undefined;
    if (!p) return { current, hourly, daily };
    const wet = p.precip !== null;
    return {
        current: {
            ...current,
            WeatherText: p.text, HasPrecipitation: wet, PrecipitationType: p.precip,
            Precip1hr: { Imperial: { Value: p.inchPerHr }, Metric: { Value: Math.round(p.inchPerHr * 25.4) } },
            Temperature: { Imperial: { Value: p.temp, Unit: 'F' }, Metric: { Value: f2c(p.temp), Unit: 'C' } },
            RealFeelTemperature: { Imperial: { Value: p.feels, Unit: 'F' }, Metric: { Value: f2c(p.feels), Unit: 'C' } },
        },
        hourly: hourly.map((h, i) => {
            const t = p.hourly[i % p.hourly.length];
            // Feels-like keeps the scene's own offset, so the layering steps'
            // "feels" agree with the header instead of the real hour behind it.
            const feels = t + (p.feels - p.temp);
            const unit = h.Temperature.Unit;
            return {
                ...h,
                IconPhrase: i < 6 ? p.hourlyText[0] : p.hourlyText[1],
                Temperature: { ...h.Temperature, Value: unit === 'C' ? f2c(t) : t },
                RealFeelTemperature: { Value: unit === 'C' ? f2c(feels) : feels, Unit: unit },
                ...(p.gusts && { WindGust: p.gusts[i % p.gusts.length] }),
            };
        }),
        daily: daily.map((d, i) => (i === 0
            ? { ...d, minTempF: p.min, maxTempF: p.max, dayPhrase: p.text, hasPrecipitation: wet, precipProbability: p.pop }
            : d)),
    };
}

const FORCED_SUN_DEG = __DEV__ ? Number(process.env.EXPO_PUBLIC_DEV_SUN_DEG || NaN) : NaN;
const FORCED_SUN_RISING = __DEV__ ? process.env.EXPO_PUBLIC_DEV_SUN_RISING === 'true' : false;

/**
 * DEV TOOL: where the sun is, for checking the skies that follow it (clear and
 * partly cloudy) at any hour: EXPO_PUBLIC_DEV_SUN_DEG=45 is midday, 2 golden
 * hour, -4 sunset, -30 night. EXPO_PUBLIC_DEV_SUN_RISING=true makes it the
 * morning side. Pair it with EXPO_PUBLIC_DEV_IS_DAY, which the cards and icons
 * read. Only the sky reads this.
 */
export function devSun<S extends { elevationDeg: number; isRising: boolean }>(actual: S): S {
    return Number.isFinite(FORCED_SUN_DEG)
        ? { ...actual, elevationDeg: FORCED_SUN_DEG, isRising: FORCED_SUN_RISING }
        : actual;
}

/**
 * DEV TOOL: fake rain-lens data, for checking Home's Now badge, lens and
 * minute chart before the server sends them (or where it isn't raining):
 *
 *   EXPO_PUBLIC_DEV_RAIN=starts npx expo start --clear
 *
 *   starts  rain begins in 12 min and stops 40 min later
 *   ends    raining now, stops in 25 min
 *   later   next hour dry, a later hour reaches 60%
 *   dry     no badge; the lens shows low chances
 *   nodata  no next-hour data here: the badge falls back to this hour's 70%
 *
 * Read only under __DEV__, so a release build ignores it even if it's set.
 */
const FORCED_RAIN = __DEV__ ? process.env.EXPO_PUBLIC_DEV_RAIN || null : null;

const RAIN_CHANCES: Record<string, number[]> = {
    starts: [70, 60, 30, 10, 10, 10, 20, 30, 40, 60, 70, 60, 30],
    ends: [90, 40, 10, 5, 5, 10, 10, 20, 10, 5, 5, 5, 5],
    later: [5, 10, 20, 35, 60, 70, 50, 30, 10, 10, 5, 5, 5],
    dry: [0, 0, 5, 5, 10, 20, 10, 5, 0, 0, 0, 0, 0],
    nodata: [70, 60, 30, 10, 10, 10, 20, 30, 40, 60, 70, 60, 30],
};

export function devRain<C extends object, H extends { DateTime: string }>(
    current: C,
    hourly: H[],
): { current: C; hourly: H[] } {
    const chances = FORCED_RAIN ? RAIN_CHANCES[FORCED_RAIN] : undefined;
    if (!chances) return { current, hourly };
    const start = Math.floor(Date.now() / 60_000) * 60_000;
    const wet = (i: number) =>
        FORCED_RAIN === 'starts' ? i >= 12 && i < 52 : FORCED_RAIN === 'ends' ? i < 25 : false;
    // A rise and fall, so the bars look like rain rather than a block.
    const intensity = Array.from({ length: 75 }, (_, i) =>
        wet(i) ? Math.round((0.6 + 2.4 * Math.sin((Math.PI * ((i % 40) + 1)) / 41)) * 100) / 100 : 0,
    );
    const nextHour = {
        start: new Date(start).toISOString(),
        intensity,
        chance: intensity.map((v) => (v > 0 ? 80 : 5)),
    };
    return {
        current: FORCED_RAIN === 'nodata' ? current : { ...current, NextHour: nextHour },
        hourly: hourly.map((h, i) => ({ ...h, PrecipitationProbability: chances[i % chances.length] })),
    };
}
