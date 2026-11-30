import { withStepWeather } from '../layeringEngine';
import type { Forecast } from '../../types';

const at = (h: number, extra: Partial<Forecast> = {}): Forecast => ({
  IconPhrase: 'Cloudy',
  Temperature: { Value: 56, Unit: 'F' },
  DateTime: new Date(2026, 10, 30, h).toISOString(),
  IsDaylight: true,
  ...extra,
});

describe('withStepWeather', () => {
  const forecasts = [
    at(12, { RealFeelTemperature: { Value: 55.6, Unit: 'F' }, WindGust: 12 }),
    at(15, { RealFeelTemperature: { Value: 52, Unit: 'F' }, WindGust: 25.4 }),
    at(18),
  ];

  it("gives each step its own hour's feels-like and gust", () => {
    const [noon, three] = withStepWeather(
      [{ time: '12 PM', action: 'Shell off', hour: 12 }, { time: '3 PM', action: 'Shell back on', hour: 15 }],
      forecasts,
    );
    expect(noon).toMatchObject({ feelsF: 56, gustMph: 12 });
    expect(three).toMatchObject({ feelsF: 52, gustMph: 25 });
  });

  it('adds nothing when the hour or the fields are missing', () => {
    const [six, nine] = withStepWeather(
      [{ time: '6 PM', action: 'a', hour: 18 }, { time: '9 PM', action: 'b', hour: 21 }],
      forecasts,
    );
    expect(six).toEqual({ time: '6 PM', action: 'a', hour: 18 });
    expect(nine).toEqual({ time: '9 PM', action: 'b', hour: 21 });
  });
});
