import type { ArticleFormData, BodyZone } from '../../types';
import type { GarmentCandidate, GarmentType, FabricGuess } from '../../services/clothingIdentifier.types';

/**
 * Grouped clothing-type picker layout.
 * Order determines display order in the form.
 */
export const TYPE_GROUPS: { label: string; types: string[] }[] = [
  { label: 'Tops',        types: ['T-Shirt', 'Shirt', 'Blouse'] },
  { label: 'Layers',      types: ['Sweater', 'Hoodie'] },
  { label: 'Bottoms',     types: ['Pants', 'Jeans', 'Shorts', 'Skirt'] },
  { label: 'Outerwear',   types: ['Jacket', 'Coat'] },
  { label: 'Full Body',   types: ['Dress'] },
  { label: 'Footwear',    types: ['Shoes', 'Sneakers', 'Boots', 'Sandals'] },
  { label: 'Accessories', types: ['Hat', 'Cap', 'Scarf', 'Gloves', 'Belt', 'Bag', 'Watch', 'Jewelry', 'Socks'] },
  { label: 'Other',       types: ['Other'] },
];

/**
 * Defaults inferred when a type is selected.
 *  - topOrBottom  → always derived from type
 *  - fabricType   → suggested only when the field is still empty (non-destructive)
 *  - isAccessory  → fully driven by type for all known accessories
 *  - bodyZone     → set for known accessories; cleared when switching to non-accessory
 */
export const TYPE_DEFAULTS: Record<string, Partial<ArticleFormData>> = {
  Shirt:    { topOrBottom: 'Top' },
  'T-Shirt':{ topOrBottom: 'Top',      fabricType: 'Cotton' },
  Blouse:   { topOrBottom: 'Top', gender: "Women's" },
  Sweater:  { topOrBottom: 'N/A',      fabricType: 'Wool'   },
  Hoodie:   { topOrBottom: 'N/A',      fabricType: 'Cotton' },
  Jacket:   { topOrBottom: 'Top' },
  Coat:     { topOrBottom: 'Top' },
  Pants:    { topOrBottom: 'Bottom' },
  Jeans:    { topOrBottom: 'Bottom',   fabricType: 'Denim'  },
  Shorts:   { topOrBottom: 'Bottom' },
  Skirt:    { topOrBottom: 'Bottom', gender: "Women's" },
  Dress:    { topOrBottom: 'Full body', gender: "Women's" },
  Shoes:    { topOrBottom: 'Footwear' },
  Sneakers: { topOrBottom: 'Footwear' },
  Boots:    { topOrBottom: 'Footwear' },
  Sandals:  { topOrBottom: 'Footwear' },
  Hat:      { topOrBottom: 'N/A', isAccessory: true, bodyZone: 'Head'    },
  Cap:      { topOrBottom: 'N/A', isAccessory: true, bodyZone: 'Head'    },
  Scarf:    { topOrBottom: 'N/A', isAccessory: true, bodyZone: 'Neck'    },
  Gloves:   { topOrBottom: 'N/A', isAccessory: true, bodyZone: 'Hand'    },
  Belt:     { topOrBottom: 'N/A', isAccessory: true, bodyZone: 'Waist'   },
  Bag:      { topOrBottom: 'N/A', isAccessory: true, bodyZone: 'Carried' },
  Watch:    { topOrBottom: 'N/A', isAccessory: true, bodyZone: 'Wrist'   },
  Jewelry:  { topOrBottom: 'N/A', isAccessory: true, bodyZone: 'Neck'    },
  Socks:    { topOrBottom: 'N/A', isAccessory: true, bodyZone: 'Ankle'   },
};

/**
 * Types with unambiguous classification. For these, the manual Accessory
 * toggle and Top/Bottom chip field are hidden — auto-derived from the type.
 */
export const KNOWN_TYPES = new Set(
  TYPE_GROUPS.flatMap(g => g.types).filter(t => t !== 'Other'),
);

/** Maps ML pipeline GarmentType → form clothingType values. */
export const GARMENT_TO_FORM_TYPE: Partial<Record<GarmentType, string>> = {
  't-shirt':           'T-Shirt',
  'long-sleeve-shirt': 'Shirt',
  'dress-shirt':       'Shirt',
  'polo':              'Shirt',
  'tank-top':          'T-Shirt',
  'hoodie':            'Hoodie',
  'sweatshirt':        'Sweater',
  'sweater':           'Sweater',
  'cardigan':          'Sweater',
  'jacket':            'Jacket',
  'blazer':            'Jacket',
  'coat':              'Coat',
  'puffer':            'Jacket',
  'vest':              'Jacket',
  'jeans':             'Jeans',
  'pants':             'Pants',
  'shorts':            'Shorts',
  'leggings':          'Pants',
  'skirt':             'Skirt',
  'dress':             'Dress',
  'jumpsuit':          'Dress',
  'hat':               'Hat',
  'cap':               'Cap',
  'scarf':             'Scarf',
  'gloves':            'Gloves',
  'belt':              'Belt',
  'bag':               'Bag',
  'shoes':             'Shoes',
  'boots':             'Boots',
  'sneakers':          'Sneakers',
  'sandals':           'Sandals',
  'socks':             'Socks',
  'watch':             'Watch',
};

/**
 * Maps detected color names (from colorUtils) → the form's COLORS list.
 * Every entry in colorUtils' COLOR_TABLE must appear here — colorUtils.test.ts
 * has no visibility into this file, so an unmapped name silently falls through
 * to the raw detected string and won't match any picker chip.
 */
export const DETECTED_COLOR_TO_FORM: Record<string, string> = {
  'white': 'White', 'off-white': 'Cream', 'cream': 'Cream',
  'light gray': 'Grey', 'gray': 'Grey', 'charcoal': 'Grey', 'dark gray': 'Grey',
  'black': 'Black',
  'navy': 'Navy', 'dark blue': 'Navy', 'blue': 'Blue', 'light blue': 'Sky Blue',
  'sky blue': 'Sky Blue', 'cobalt': 'Cobalt', 'denim blue': 'Blue',
  'slate blue': 'Navy', 'dusty blue': 'Sky Blue', 'periwinkle': 'Periwinkle',
  'teal': 'Teal', 'turquoise': 'Teal',
  'forest green': 'Green', 'hunter green': 'Green', 'olive': 'Olive',
  'green': 'Green', 'mint': 'Mint', 'sage': 'Sage', 'seafoam': 'Mint',
  'red': 'Red', 'crimson': 'Crimson', 'burgundy': 'Burgundy', 'wine': 'Burgundy',
  'maroon': 'Burgundy',
  'coral': 'Coral', 'salmon': 'Coral', 'orange': 'Orange', 'peach': 'Peach',
  'rust': 'Rust', 'terracotta': 'Rust',
  'tan': 'Beige', 'camel': 'Beige', 'khaki': 'Khaki', 'beige': 'Beige',
  'taupe': 'Beige', 'brown': 'Brown', 'chocolate': 'Brown',
  'yellow': 'Yellow', 'mustard': 'Yellow', 'gold': 'Gold',
  'pink': 'Pink', 'hot pink': 'Hot Pink', 'blush': 'Blush', 'mauve': 'Pink',
  'dusty rose': 'Dusty Rose',
  'purple': 'Purple', 'lavender': 'Lavender', 'plum': 'Plum',
  // 'silver' is no longer detectable from a photo (it was a near-duplicate of
  // light gray and kept winning); kept here so articles saved before that
  // change still map their stored detectedColors to a real picker value.
  'silver': 'Silver',
};

/** Extracts the best-matching form fabric from a detected fabric string. */
export function detectedFabricToForm(fabric: FabricGuess): string {
  const t = fabric.type.toLowerCase();
  if (t.includes('denim'))     return 'Denim';
  if (t.includes('leather'))   return 'Leather';
  if (t.includes('silk'))      return 'Silk';
  if (t.includes('linen'))     return 'Linen';
  if (t.includes('wool'))      return 'Wool';
  if (t.includes('cotton'))    return 'Cotton';
  if (t.includes('polyester')) return 'Polyester';
  if (t.includes('nylon') || t.includes('spandex') || t.includes('synthetic')) return 'Synthetic';
  return '';
}

// ─── One-tap guesses ──────────────────────────────────────────────────────────

/** A closet type Ojo offers when it isn't sure, with the fabric that goes with it. */
export interface TypeGuess {
  type: string;
  fabricType: string;
}

/** How many guesses an unsure piece offers. */
export const GUESS_COUNT = 3;

/**
 * The closet types to offer, most likely first. Several model labels share one
 * closet type (dress shirt, polo and long sleeve are all Shirt), so their scores
 * are added together; otherwise the same type could fill all three places. The
 * first candidate is the type the form is filled with, so it always leads.
 */
export function typeGuesses(candidates: readonly GarmentCandidate[], max = GUESS_COUNT): TypeGuess[] {
  const byType = new Map<string, { score: number; fabricType: string }>();
  for (const c of candidates) {
    const type = GARMENT_TO_FORM_TYPE[c.garmentType];
    if (!type) continue;
    const seen = byType.get(type);
    // Candidates come most likely first, so the first label's fabric stands.
    if (seen) seen.score += c.confidence;
    else byType.set(type, { score: c.confidence, fabricType: detectedFabricToForm(c.fabric) });
  }
  const lead = candidates[0] && GARMENT_TO_FORM_TYPE[candidates[0].garmentType];
  return [...byType]
    .sort(([a, x], [b, y]) => Number(b === lead) - Number(a === lead) || y.score - x.score)
    .slice(0, max)
    .map(([type, { fabricType }]) => ({ type, fabricType }));
}

/**
 * The form with another type, and the defaults that follow from it.
 *  - topOrBottom is always overwritten (fully derived from type).
 *  - fabricType and gender follow the new type only while they still hold what
 *    the previous type suggested; a value the person picked is kept.
 *  - isAccessory + bodyZone are set for known accessories and cleared otherwise.
 * `guesses` are the piece's one-tap guesses, whose fabrics count as suggestions.
 */
export function withType(
  f: ArticleFormData,
  type: string,
  guesses: readonly TypeGuess[] = [],
): ArticleFormData {
  const next = TYPE_DEFAULTS[type] ?? {};
  const prev = TYPE_DEFAULTS[f.clothingType] ?? {};
  const suggestedFabric = (t: string) =>
    guesses.find(g => g.type === t)?.fabricType || TYPE_DEFAULTS[t]?.fabricType;

  const fabricIsAuto = f.fabricType === '' || f.fabricType === suggestedFabric(f.clothingType);
  const genderIsAuto =
    f.gender === 'Unisex' || f.gender === prev.gender || f.gender === undefined;

  return {
    ...f,
    clothingType: type,
    topOrBottom: next.topOrBottom ?? f.topOrBottom,
    fabricType: fabricIsAuto ? (suggestedFabric(type) ?? '') : f.fabricType,
    gender: genderIsAuto ? (next.gender ?? 'Unisex') : f.gender,
    isAccessory: next.isAccessory ?? false,
    bodyZone: next.isAccessory ? ((next.bodyZone as BodyZone) ?? f.bodyZone) : undefined,
  };
}
