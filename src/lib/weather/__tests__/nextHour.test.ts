import {
  readNextHour,
  rainBadgeFor,
  nextHourHeading,
  nextHourSpoken,
  nextHourHasRain,
  MIN_MINUTES_LEFT,
} from '../nextHour';
import type { NextHourRain } from '../../../types';

const START = new Date(2026, 10, 30, 9, 10).getTime(); // local 9:10
const MIN = 60_000;

/** 70 minutes of data; `wet` lists [from, to) minute ranges that rain. */
function data(wet: [number, number][], n = 70): NextHourRain {
  const intensity = Array.from({ length: n }, (_, i) => (wet.some(([a, b]) => i >= a && i < b) ? 1.5 : 0));
  return { start: new Date(START).toISOString(), intensity, chance: intensity.map((v) => (v > 0 ? 80 : 5)) };
}

describe('readNextHour', () => {
  it('finds rain starting, with its end when the data reaches it', () => {
    const v = readNextHour(data([[12, 52]]), START)!;
    expect(v.wetNow).toBe(false);
    expect(v.news).toMatchObject({ kind: 'starts', inMin: 12 });
    expect(nextHourHeading(v)).toBe('Rain 9:22 to 10:02');
    expect(v.intensity).toHaveLength(60);
  });

  it('counts down from the clock, not from when the data was fetched', () => {
    const v = readNextHour(data([[12, 52]]), START + 5 * MIN + 30_000)!;
    expect(v.news).toMatchObject({ kind: 'starts', inMin: 7 });
  });

  it('finds rain stopping', () => {
    const v = readNextHour(data([[0, 25]]), START)!;
    expect(v.wetNow).toBe(true);
    expect(v.news).toMatchObject({ kind: 'ends', inMin: 25 });
    expect(nextHourHeading(v)).toBe('Rain until 9:35, then dry');
  });

  it('ignores a short lull and a single wet minute', () => {
    const lull = readNextHour(data([[0, 10], [12, 70]]), START)!;
    expect(lull.news).toBeNull();
    const blip = readNextHour(data([[20, 21]]), START)!;
    expect(blip.news).toBeNull();
  });

  it('says "from" when the rain outlasts the data', () => {
    const v = readNextHour(data([[30, 70]]), START)!;
    expect(nextHourHeading(v)).toBe('Rain from 9:40');
  });

  it('drops stale data and tolerates a clock slightly behind', () => {
    expect(readNextHour(data([]), START + (70 - MIN_MINUTES_LEFT + 1) * MIN)).toBeNull();
    expect(readNextHour(data([[12, 52]]), START - 90_000)!.news).toMatchObject({ inMin: 12 });
    expect(readNextHour(undefined, START)).toBeNull();
    expect(readNextHour({ start: 'nope', intensity: [], chance: [] }, START)).toBeNull();
  });

  it('needs the chance as well as the intensity', () => {
    const d = data([[12, 52]]);
    d.chance = d.chance.map(() => 10);
    expect(readNextHour(d, START)!.news).toBeNull();
  });
});

describe('rainBadgeFor', () => {
  const starts = readNextHour(data([[12, 52]]), START);
  const dry = readNextHour(data([]), START);
  const steady = readNextHour(data([[0, 70]]), START);

  it('carries next-hour news first', () => {
    expect(rainBadgeFor(starts, true, [70, 60])).toEqual({ kind: 'starts', text: '12m' });
    expect(rainBadgeFor(readNextHour(data([[0, 25]]), START), true, [90])).toEqual({ kind: 'ends', text: 'Ends 25m' });
  });

  it("shows this hour's chance only where there's no next-hour data", () => {
    expect(rainBadgeFor(null, false, [70, 10])).toEqual({ kind: 'chance', text: '70%' });
    expect(rainBadgeFor(dry, true, [70, 10])).toBeNull();
  });

  it('points at the first likely later hour when the next hour is dry', () => {
    expect(rainBadgeFor(dry, true, [5, 10, 20, 45, 60])).toEqual({ kind: 'later', hourIndex: 3 });
    expect(rainBadgeFor(null, false, [20, 10, 40])).toEqual({ kind: 'later', hourIndex: 2 });
  });

  it('stays quiet on dry days, in steady rain, and without hourly chances', () => {
    expect(rainBadgeFor(dry, true, [0, 5, 20])).toBeNull();
    expect(rainBadgeFor(steady, true, [90, 90])).toBeNull();
    expect(rainBadgeFor(null, false, [undefined, undefined])).toBeNull();
  });
});

describe('nextHourHasRain', () => {
  it('opens the chart while it rains, when rain starts, and not on a dry hour', () => {
    const steady = readNextHour(data([[0, 70]]), START)!;
    expect(steady.news).toBeNull();
    expect(nextHourHasRain(steady)).toBe(true);
    expect(nextHourHeading(steady)).toBe('Rain all hour');
    expect(nextHourHasRain(readNextHour(data([[0, 25]]), START))).toBe(true);
    expect(nextHourHasRain(readNextHour(data([[12, 52]]), START))).toBe(true);
    expect(nextHourHasRain(readNextHour(data([]), START))).toBe(false);
    expect(nextHourHasRain(null)).toBe(false);
  });
});

describe('nextHourSpoken', () => {
  it('reads naturally', () => {
    expect(nextHourSpoken({ kind: 'starts', inMin: 1 })).toBe('Rain in 1 minute');
    expect(nextHourSpoken({ kind: 'ends', inMin: 25 })).toBe('Rain stopping in 25 minutes');
  });
});
