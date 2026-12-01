import { DEFAULT_STORY_COLORS, storyColorsFor } from '../storyColors';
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
