import {
  buildGapPromptItem,
  closetCovers,
  declineGap,
  gapCardBody,
  loadDeclinedGaps,
  loadPendingPrompt,
  loadQuietGaps,
  pickGap,
  promptAllowed,
  recordPromptDate,
  loadPromptDates,
  savePendingPrompt,
  snoozeGap,
  tomorrowISO,
  MAX_PROMPTS_PER_WEEK,
} from '../gapPrompt';
import type { ClothingArticle } from '../../types';

const mockStore = new Map<string, string>();

jest.mock('../storage', () => ({
  storage: {
    getItem:    async (k: string) => mockStore.get(k) ?? null,
    setItem:    async (k: string, v: string) => { mockStore.set(k, v); },
    removeItem: async (k: string) => { mockStore.delete(k); },
  },
  storageGetJSON: async <T,>(s: { getItem: (k: string) => Promise<string | null> }, k: string, fallback: T) => {
    const raw = await s.getItem(k);
    return raw ? (JSON.parse(raw) as T) : fallback;
  },
}));

const at = (day: number, hour = 9) => new Date(2026, 10, day, hour, 0);
const piece = (clothingType: string): ClothingArticle =>
  ({ _id: clothingType, clothingType } as unknown as ClothingArticle);

beforeEach(() => mockStore.clear());

describe('pickGap', () => {
  it('asks about weather gear before shoes, and shoes before a mid layer', () => {
    expect(pickGap(['missing_mid_layer', 'missing_footwear', 'missing_rain_layer'])).toBe('missing_rain_layer');
    expect(pickGap(['missing_mid_layer', 'missing_footwear'])).toBe('missing_footwear');
  });

  it('skips gaps the person declined or snoozed', () => {
    expect(pickGap(['missing_coat', 'missing_footwear'], new Set(['missing_coat']))).toBe('missing_footwear');
    expect(pickGap(['missing_coat'], new Set(['missing_coat']))).toBeNull();
  });

  it('returns null with no gaps', () => {
    expect(pickGap(undefined)).toBeNull();
    expect(pickGap([])).toBeNull();
  });
});

describe('copy', () => {
  it("names what Ojo hasn't seen, matching the rule that raised the gap", () => {
    // A rain-layer gap only fires with no outerwear at all.
    expect(gapCardBody('missing_rain_layer')).toBe("Ojo hasn't seen a jacket or coat in your closet. Have one?");
  });

  it('builds the evening notification for tomorrow', () => {
    const item = buildGapPromptItem('missing_coat', { date: '2026-11-30' });
    expect(item).toEqual({
      type: 'missing_coat',
      forDate: '2026-11-30',
      title: 'Cold tomorrow',
      body: "Ojo hasn't seen a coat in your closet. Have one? Snap it tonight and it's in tomorrow's outfit.",
    });
    expect(buildGapPromptItem('missing_footwear', { date: '2026-11-30' }).body).toMatch(/Snap a pair tonight/);
  });
});

describe('closetCovers', () => {
  it('counts any outerwear for rain, coat and jacket gaps', () => {
    expect(closetCovers('missing_rain_layer', [piece('Coat')])).toBe(true);
    expect(closetCovers('missing_jacket', [piece('T-Shirt')])).toBe(false);
  });

  it('needs actual boots for a boots gap, and any shoes for a footwear gap', () => {
    expect(closetCovers('missing_boots', [piece('Sneakers')])).toBe(false);
    expect(closetCovers('missing_boots', [piece('Boots')])).toBe(true);
    expect(closetCovers('missing_footwear', [piece('Sneakers')])).toBe(true);
  });
});

describe('weekly cap', () => {
  it(`allows ${MAX_PROMPTS_PER_WEEK} evenings in any seven days`, () => {
    const now = at(29);
    expect(promptAllowed([], now)).toBe(true);
    expect(promptAllowed(['2026-11-25'], now)).toBe(true);
    expect(promptAllowed(['2026-11-24', '2026-11-27'], now)).toBe(false);
  });

  it('lets an evening drop out of the window after a week', () => {
    expect(promptAllowed(['2026-11-22', '2026-11-27'], at(29))).toBe(true);
  });

  it("doesn't count tonight against a reschedule of tonight", () => {
    expect(promptAllowed(['2026-11-27', '2026-11-29'], at(29))).toBe(true);
  });

  it('records one entry per evening', async () => {
    await recordPromptDate(at(29, 10));
    await recordPromptDate(at(29, 15));
    expect(await loadPromptDates()).toEqual(['2026-11-29']);
  });
});

describe("I don't have one", () => {
  it('quiets a declined gap for 60 days', async () => {
    await declineGap('missing_coat', at(1));
    expect((await loadDeclinedGaps(at(20))).has('missing_coat')).toBe(true);
    expect((await loadDeclinedGaps(new Date(2027, 0, 5))).has('missing_coat')).toBe(false);
  });

  it('hides a snoozed gap for a week without counting it as declined', async () => {
    await snoozeGap('missing_jacket', at(1));
    expect((await loadQuietGaps(at(5))).has('missing_jacket')).toBe(true);
    expect((await loadDeclinedGaps(at(5))).has('missing_jacket')).toBe(false);
    expect((await loadQuietGaps(at(9))).has('missing_jacket')).toBe(false);
  });
});

describe('pending prompt', () => {
  it("is what Home asks about until the day it's about has passed", async () => {
    await savePendingPrompt(buildGapPromptItem('missing_rain_layer', { date: '2026-11-30' }));
    expect(await loadPendingPrompt(at(29, 20))).toEqual({ type: 'missing_rain_layer', forDate: '2026-11-30' });
    expect(await loadPendingPrompt(at(30, 8))).not.toBeNull();
    expect(await loadPendingPrompt(new Date(2026, 11, 1, 8))).toBeNull();
  });

  it('clears', async () => {
    await savePendingPrompt(buildGapPromptItem('missing_coat', { date: '2026-11-30' }));
    await savePendingPrompt(null);
    expect(await loadPendingPrompt(at(29))).toBeNull();
  });

  it("computes tomorrow's local date across a month end", () => {
    expect(tomorrowISO(at(30))).toBe('2026-12-01');
  });
});
