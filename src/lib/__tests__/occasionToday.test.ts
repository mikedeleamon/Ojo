import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  OCCASION_TODAY_KEY,
  makeOccasionPick,
  readOccasionPick,
  resolveOccasion,
  saveOccasionPick,
} from '../occasionToday';

const getItem = AsyncStorage.getItem as jest.Mock;
const setItem = AsyncStorage.setItem as jest.Mock;

describe('resolveOccasion', () => {
  it("uses today's pick", () => {
    expect(resolveOccasion({ dateISO: '2026-12-01', occasion: 'date' }, 'work', '2026-12-01')).toBe('date');
  });

  it("falls back to the settings default once the pick is from another day", () => {
    expect(resolveOccasion({ dateISO: '2026-11-30', occasion: 'date' }, 'work', '2026-12-01')).toBe('work');
  });

  it('falls back to everyday with no pick and no default', () => {
    expect(resolveOccasion(null, undefined, '2026-12-01')).toBe('everyday');
  });
});

describe('makeOccasionPick', () => {
  it('dates the pick by the local calendar day', () => {
    expect(makeOccasionPick('outdoor', new Date(2026, 11, 1, 23, 59))).toEqual({
      dateISO: '2026-12-01',
      occasion: 'outdoor',
    });
  });
});

describe('storage', () => {
  beforeEach(() => {
    getItem.mockReset();
    setItem.mockReset();
  });

  it('round-trips a pick', async () => {
    const pick = { dateISO: '2026-12-01', occasion: 'work' as const };
    await saveOccasionPick(pick);
    expect(setItem).toHaveBeenCalledWith(OCCASION_TODAY_KEY, JSON.stringify(pick));
    getItem.mockResolvedValueOnce(JSON.stringify(pick));
    await expect(readOccasionPick()).resolves.toEqual(pick);
  });

  it('ignores missing or malformed values', async () => {
    getItem.mockResolvedValueOnce(null);
    await expect(readOccasionPick()).resolves.toBeNull();
    getItem.mockResolvedValueOnce('{"occasion":3}');
    await expect(readOccasionPick()).resolves.toBeNull();
    getItem.mockResolvedValueOnce('not json');
    await expect(readOccasionPick()).resolves.toBeNull();
  });
});
