import {
  countPieces,
  meterFill,
  milestones,
  milestoneWindow,
  newlyReached,
  nextBestPiece,
  outfitCount,
  type ClosetCounts,
} from '../closetProgress';
import type { ClothingArticle } from '../../types';

const counts = (over: Partial<ClosetCounts> = {}): ClosetCounts => ({
  tops: 0, bottoms: 0, dresses: 0, shoes: 0, warmLayers: 0, outerwear: 0, ...over,
});

const art = (clothingType: string, extra: Partial<ClothingArticle> = {}) =>
  ({ _id: clothingType, clothingType, ...extra }) as ClothingArticle;

describe('closetProgress', () => {
  it('counts pieces by the role the outfit engine gives them', () => {
    const c = countPieces([
      art('T-Shirt'), art('Shirt'), art('Jeans'), art('Skirt'), art('Dress'),
      art('Sneakers'), art('Boots'), art('Hoodie'), art('Coat'), art('Watch'),
    ]);
    expect(c).toEqual({ tops: 2, bottoms: 2, dresses: 1, shoes: 2, warmLayers: 1, outerwear: 1 });
  });

  it('counts outfits as top × bottom (or a dress) × shoes', () => {
    expect(outfitCount(counts({ tops: 5, bottoms: 3, shoes: 2 }))).toBe(30);
    expect(outfitCount(counts({ tops: 5, bottoms: 3, dresses: 2, shoes: 2 }))).toBe(34);
    expect(outfitCount(counts({ tops: 5, bottoms: 3 }))).toBe(0);
  });

  it('fills the meter evenly per tick, so early outfits move it most', () => {
    expect(meterFill(0)).toBe(0);
    expect(meterFill(3)).toBeCloseTo(0.2);
    expect(meterFill(8)).toBeCloseTo(0.4);
    expect(meterFill(30)).toBeCloseTo(0.8 + 0.2 * (5 / 15));
    expect(meterFill(40)).toBe(1);
    expect(meterFill(400)).toBe(1);
    expect(meterFill(1)).toBeGreaterThan(meterFill(26) - meterFill(25));
  });

  it('names the next best piece the way the playbook does', () => {
    const next = nextBestPiece(counts({ tops: 5, bottoms: 3, shoes: 2 }));
    expect(next.kind).toBe('shoes');
    expect(next.gain).toBe(15);
    expect(next.title).toBe('Shoes add the most');
    expect(next.detail).toBe('A third pair: +15 outfits');

    const bottoms = nextBestPiece(counts({ tops: 6, bottoms: 1, shoes: 3 }));
    expect(bottoms.kind).toBe('bottom');
    expect(bottoms.detail).toBe('A second bottom: +18 outfits');

    expect(nextBestPiece(counts({ tops: 7, bottoms: 9, shoes: 9 })).detail).toBe('An eighth top: +81 outfits');
    expect(nextBestPiece(counts({ tops: 12, bottoms: 12, shoes: 12 })).detail).toBe('Another pair: +144 outfits');
  });

  it('finishes a first outfit that is one piece short', () => {
    const next = nextBestPiece(counts({ tops: 2, bottoms: 1 }));
    expect(next.kind).toBe('shoes');
    expect(next.title).toBe('One piece to your first outfit');
    expect(next.detail).toBe('A pair of shoes: +2 outfits');
  });

  it('lists everything a first outfit needs when one piece is not enough', () => {
    const next = nextBestPiece(counts({ tops: 1 }));
    expect(next.gain).toBe(0);
    expect(next.kind).toBe('bottom');
    expect(next.title).toBe('Your first outfit needs a bottom and shoes');
    expect(nextBestPiece(counts()).title).toBe('Your first outfit needs a top, a bottom and shoes');
  });

  it('suggests a dress only to someone who has one', () => {
    expect(nextBestPiece(counts({ dresses: 1 })).kind).toBe('shoes');
    // No tops or bottoms: another pair (+4) beats another dress (+3).
    expect(nextBestPiece(counts({ dresses: 4, shoes: 3 })).detail).toBe('A fourth pair: +4 outfits');
    expect(nextBestPiece(counts({ dresses: 4, shoes: 8 })).detail).toBe('Another dress: +8 outfits');
    expect(nextBestPiece(counts({ tops: 1, bottoms: 1, shoes: 3 })).kind).not.toBe('dress');
  });

  it('marks milestones reached, with what is left for the rest', () => {
    const all = milestones(counts({ tops: 3, bottoms: 2, shoes: 1, warmLayers: 1 }));
    const byId = Object.fromEntries(all.map(m => [m.id, m]));
    expect(byId.first.done).toBe(true);
    expect(byId.three.done).toBe(true);
    expect(byId.week.toGo).toBe('2 outfits to go');
    expect(byId.layers.toGo).toBe('A jacket or coat to go');
    expect(byId.month.done).toBe(false);

    const empty = milestones(counts({ tops: 1 }));
    expect(empty[0].toGo).toBe('A bottom and shoes to go');
  });

  it('shows the last two reached and the next two ahead', () => {
    // 30 outfits, no layers: two weeks and three weeks reached; layers and a month ahead.
    const win = milestoneWindow(milestones(counts({ tops: 5, bottoms: 3, shoes: 2 })));
    expect(win.map(m => m.id)).toEqual(['twoWeeks', 'threeWeeks', 'layers', 'month']);
    // Nothing yet: only the two ahead.
    expect(milestoneWindow(milestones(counts())).map(m => m.id)).toEqual(['first', 'three']);
  });

  it('finds milestones reached since last seen', () => {
    const all = milestones(counts({ tops: 3, bottoms: 3, shoes: 1 }));
    expect(newlyReached(all, ['first'])).toEqual(['three', 'week']);
    expect(newlyReached(all, ['first', 'three', 'week'])).toEqual([]);
  });
});
