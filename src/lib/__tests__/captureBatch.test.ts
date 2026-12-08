import {
  guessesFor,
  importLimit,
  isAddable,
  isPicked,
  isUnsure,
  pickType,
  roomLeft,
  sortForReview,
  undoPick,
  IMPORT_MAX,
  type BatchItem,
} from '../captureBatch';
import type { ArticleFormData } from '../../types';

const item = (key: string, over: Partial<BatchItem> = {}, form: Partial<ArticleFormData> = {}): BatchItem => ({
  key,
  localUri: `file://${key}.jpg`,
  dataUri: 'data:image/jpeg;base64,AA',
  width: 1200,
  height: 1600,
  status: 'ready',
  imageUrl: `https://img/${key}.jpg`,
  ...over,
  form: {
    name: '', clothingType: 'T-Shirt', topOrBottom: 'Top', clothingCategories: [],
    fabricType: '', color: '', gender: 'Unisex', isAccessory: false, merchant: '',
    imageUrl: '', identificationConfidence: 0.9,
    ...form,
  } as ArticleFormData,
});

describe('captureBatch', () => {
  it('treats a missing or low-confidence type as unsure', () => {
    expect(isUnsure(item('a'))).toBe(false);
    expect(isUnsure(item('b', {}, { identificationConfidence: 0.3 }))).toBe(true);
    expect(isUnsure(item('c', {}, { clothingType: '' }))).toBe(true);
  });

  it('only adds pieces with a type and an uploaded photo', () => {
    expect(isAddable(item('a'))).toBe(true);
    expect(isAddable(item('b', { status: 'uploading' }))).toBe(false);
    expect(isAddable(item('c', { imageUrl: undefined }))).toBe(false);
    expect(isAddable(item('d', {}, { clothingType: '' }))).toBe(false);
  });

  it('reviews failed, then unsure, then sure pieces, each in shooting order', () => {
    const order = sortForReview([
      item('sure1'),
      item('unsure1', {}, { identificationConfidence: 0.2 }),
      item('failed', { status: 'failed' }),
      item('sure2'),
      item('unsure2', {}, { clothingType: '' }),
    ]).map(i => i.key);
    expect(order).toEqual(['failed', 'unsure1', 'unsure2', 'sure1', 'sure2']);
  });

  it('counts the batch against the free cap', () => {
    expect(roomLeft(35, 40, 0)).toBe(5);
    expect(roomLeft(35, 40, 3)).toBe(2);
    expect(roomLeft(40, 40, 0)).toBe(0);
    expect(roomLeft(39, 40, 4)).toBe(0);
    expect(roomLeft(120, null, 10)).toBe(Infinity);
  });

  it(`limits one import to ${IMPORT_MAX} photos or the room left`, () => {
    expect(importLimit(Infinity)).toBe(IMPORT_MAX);
    expect(importLimit(5)).toBe(5);
  });

  describe('one-tap guesses', () => {
    const guesses = [
      { type: 'Sweater', fabricType: 'Wool' },
      { type: 'Hoodie', fabricType: 'Cotton' },
      { type: 'T-Shirt', fabricType: 'Cotton' },
    ];
    const unsure = item('u', { guesses }, {
      clothingType: 'Sweater', fabricType: 'Wool',
      detectedGarmentType: 'sweater', identificationConfidence: 0.3,
    });

    it('offers guesses only for an unsure piece that has finished uploading', () => {
      expect(guessesFor(unsure)).toEqual(guesses);
      expect(guessesFor({ ...unsure, status: 'uploading' })).toEqual([]);
      expect(guessesFor({ ...unsure, status: 'failed' })).toEqual([]);
      expect(guessesFor(item('sure', { guesses }))).toEqual([]);
    });

    it('can still be added with the first guess when the question is skipped', () => {
      expect(isAddable(unsure)).toBe(true);
    });

    it("settles the piece and keeps Ojo's own guess on record", () => {
      const picked = pickType(unsure, 'Hoodie');
      expect(isPicked(picked)).toBe(true);
      expect(isUnsure(picked)).toBe(false);
      expect(guessesFor(picked)).toEqual([]);
      expect(picked.form).toMatchObject({
        clothingType: 'Hoodie', fabricType: 'Cotton',
        detectedGarmentType: 'sweater', identificationConfidence: 0.3,
      });
    });

    it('undoes back to the original question', () => {
      expect(undoPick(pickType(pickType(unsure, 'Hoodie'), 'Coat'))).toEqual({ ...unsure, beforePick: undefined });
      expect(undoPick(unsure)).toBe(unsure);
    });

    it('makes a piece with no type addable once one is picked', () => {
      const blank = item('b', {}, { clothingType: '' });
      expect(isAddable(blank)).toBe(false);
      expect(isAddable(pickType(blank, 'Scarf'))).toBe(true);
    });

    it('keeps a settled piece where it was in the list', () => {
      const order = sortForReview([item('sure'), pickType(unsure, 'Hoodie'), item('u2', {}, { identificationConfidence: 0.1 })]);
      expect(order.map(i => i.key)).toEqual(['u', 'u2', 'sure']);
    });
  });
});
