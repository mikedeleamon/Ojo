import { DETECTED_COLOR_TO_FORM, typeGuesses, withType } from '../detection';
import { DETECTABLE_COLOR_NAMES } from '../../../services/colorUtils';
import { COLORS } from '../../../lib/colors/palettes';
import type { GarmentCandidate, GarmentType } from '../../../services/clothingIdentifier.types';
import type { ArticleFormData } from '../../../types';

describe('DETECTED_COLOR_TO_FORM', () => {
  // An unmapped detected name falls through to the raw string, which matches no
  // picker chip — so the article silently saves a color the user can't re-select.
  it('maps every color the extractor can detect', () => {
    const unmapped = DETECTABLE_COLOR_NAMES.filter((n) => !DETECTED_COLOR_TO_FORM[n]);
    expect(unmapped).toEqual([]);
  });

  it('only maps to values that exist in the picker palette', () => {
    const palette = new Set(COLORS);
    const invalid = Object.entries(DETECTED_COLOR_TO_FORM)
      .filter(([, formValue]) => !palette.has(formValue))
      .map(([detected, formValue]) => `${detected} → ${formValue}`);
    expect(invalid).toEqual([]);
  });
});

const candidate = (garmentType: GarmentType, confidence: number, fabric = 'cotton'): GarmentCandidate => ({
  garmentType, confidence, fabric: { type: fabric, confidence: 'medium' },
});

describe('typeGuesses', () => {
  it('merges labels that share a closet type, so no type is offered twice', () => {
    const guesses = typeGuesses([
      candidate('dress-shirt', 0.3),
      candidate('dress-shirt', 0.3),
      candidate('polo', 0.25),
      candidate('long-sleeve-shirt', 0.2),
      candidate('t-shirt', 0.1),
      candidate('jacket', 0.05),
    ]);
    expect(guesses.map(g => g.type)).toEqual(['Shirt', 'T-Shirt', 'Jacket']);
  });

  it('ranks the second guess by its labels added together', () => {
    const guesses = typeGuesses([
      candidate('hoodie', 0.3),
      candidate('hoodie', 0.3),
      candidate('coat', 0.2),
      candidate('sweater', 0.15),
      candidate('cardigan', 0.15),
    ]);
    expect(guesses.map(g => g.type)).toEqual(['Hoodie', 'Sweater', 'Coat']);
  });

  it('leads with the type the form was filled with, even when a correction replaced the top label', () => {
    const guesses = typeGuesses([
      candidate('jeans', 0.4, 'denim (cotton)'),
      candidate('pants', 0.4),
      candidate('leggings', 0.2),
      candidate('jeans', 0.1, 'denim (cotton)'),
      candidate('shorts', 0.05),
    ]);
    expect(guesses.map(g => g.type)).toEqual(['Jeans', 'Pants', 'Shorts']);
    expect(guesses[0].fabricType).toBe('Denim');
  });

  it('offers nothing when the model did not run, and never offers "unknown"', () => {
    expect(typeGuesses([])).toEqual([]);
    expect(typeGuesses([candidate('unknown', 0.4), candidate('hat', 0.3)]).map(g => g.type)).toEqual(['Hat']);
  });
});

describe('withType', () => {
  const form = (over: Partial<ArticleFormData> = {}): ArticleFormData => ({
    name: '', clothingType: 'Jacket', topOrBottom: 'Top', clothingCategories: [], fabricType: 'Cotton',
    color: 'Grey', gender: 'Unisex', isAccessory: false, merchant: '', imageUrl: '', ...over,
  });
  const guesses = [
    { type: 'Jacket', fabricType: 'Cotton' },
    { type: 'Sweater', fabricType: 'Wool' },
    { type: 'Shirt', fabricType: 'Linen' },
  ];

  it("carries each guess's fabric as the person tries them in turn", () => {
    const sweater = withType(form(), 'Sweater', guesses);
    expect(sweater.fabricType).toBe('Wool');
    const shirt = withType(sweater, 'Shirt', guesses);
    expect(shirt.fabricType).toBe('Linen');
    expect(withType(shirt, 'Jacket', guesses).fabricType).toBe('Cotton');
  });

  it('keeps a fabric the person picked', () => {
    expect(withType(form({ fabricType: 'Leather' }), 'Sweater', guesses).fabricType).toBe('Leather');
  });

  it('sets and clears the accessory fields', () => {
    const hat = withType(form(), 'Hat');
    expect(hat).toMatchObject({ isAccessory: true, bodyZone: 'Head', topOrBottom: 'N/A' });
    expect(withType(hat, 'Coat')).toMatchObject({ isAccessory: false, bodyZone: undefined, topOrBottom: 'Top' });
  });
});
