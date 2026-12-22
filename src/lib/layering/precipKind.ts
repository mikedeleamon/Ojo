/**
 * What kind of precipitation a forecast names: rain, snow, or sleet (which here
 * also covers freezing rain, freezing drizzle, wintry mix and ice).
 *
 * Reads WeatherKit condition codes ("HeavySnow", "FreezingRain", "WintryMix")
 * and AccuWeather-style phrases ("Rain and Snow", "Ice") alike. Sleet is
 * checked first so "FreezingRain" isn't called rain, then snow, then rain.
 */
export type PrecipKind = 'rain' | 'snow' | 'sleet';

export const precipKindOf = (phrase: string | null | undefined): PrecipKind | null => {
  const p = (phrase ?? '').toLowerCase();
  if (/sleet|freezing|wintry|\bice\b|mixed/.test(p)) return 'sleet';
  if (/snow|flurr|blizzard/.test(p)) return 'snow';
  if (/rain|shower|storm|drizzle|hail/.test(p)) return 'rain';
  return null;
};

/** The word a sentence starts with: "Rain", "Snow", "Sleet". */
export const PRECIP_WORD: Record<PrecipKind, string> = { rain: 'Rain', snow: 'Snow', sleet: 'Sleet' };
