import { DEFAULT_STORY_COLORS, recapStoryColors, storyColorsFor } from '../storyColors';
import { ALL_LOOKS } from '../../visualLibrary/looks';

const HEX = /^#[0-9a-f]{6}$/i;

describe('storyColorsFor', () => {
  it('uses Ojo navy for the recap and when there is no look', () => {
    expect(storyColorsFor(undefined)).toEqual(DEFAULT_STORY_COLORS);
    expect(storyColorsFor('recap')).toEqual(DEFAULT_STORY_COLORS);
  });

  it('gives Instagram two #RRGGBB colors for every weather look', () => {
    for (const look of ALL_LOOKS) {
      const { top, bottom } = storyColorsFor(look);
      expect(top).toMatch(HEX);
      expect(bottom).toMatch(HEX);
    }
  });

  it('follows the look, not one fixed navy', () => {
    const distinct = new Set(ALL_LOOKS.map((look) => storyColorsFor(look).top));
    expect(distinct.size).toBeGreaterThan(3);
  });
});

describe('recapStoryColors', () => {
  it('darkens the recap gradient the way the screen scrim does', () => {
    // #2DD4BF under rgba(8,11,20,0.82) -> (45*.18+8*.82, 212*.18+11*.82, 191*.18+20*.82)
    const { top, bottom } = recapStoryColors(['#2DD4BF', '#10B981', '#A3E635']);
    expect(top.toLowerCase()).toBe('#0f2f33');
    expect(bottom).toMatch(HEX);
  });

  it('falls back to navy for anything that is not #RRGGBB', () => {
    expect(recapStoryColors(['rgba(0,0,0,1)', '#000000'])).toEqual(DEFAULT_STORY_COLORS);
  });
});
