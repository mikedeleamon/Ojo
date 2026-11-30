import {
  importLimit,
  isAddable,
  isUnsure,
  roomLeft,
  sortForReview,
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
});
