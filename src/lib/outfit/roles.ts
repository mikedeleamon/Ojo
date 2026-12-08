import type { ClothingArticle, BodyZone } from '../../types';
import type { OutfitRole } from './types';

/**
 * Exported (read-only) so the archetype catalog test can assert every archetype's
 * `clothingType` is a real key here. A type missing from this map falls through
 * to 'top' silently — see docs/zero-catalog-first-value.md §2.2.
 */
export const ROLE_MAP: Record<string, OutfitRole> = {
  Shirt: 'top', 'T-Shirt': 'top', Blouse: 'top',
  Hoodie: 'midLayer', Sweater: 'midLayer',
  Jacket: 'outerwear', Coat: 'outerwear',
  Pants: 'bottom', Jeans: 'bottom', Shorts: 'bottom', Skirt: 'bottom',
  Dress: 'fullBody',
  Shoes: 'footwear', Sneakers: 'footwear', Boots: 'footwear', Sandals: 'footwear',
  Hat: 'accessory', Cap: 'accessory', Scarf: 'accessory', Gloves: 'accessory',
  Belt: 'accessory', Bag: 'accessory', Watch: 'accessory', Jewelry: 'accessory', Socks: 'accessory',
};

export const roleOf = (a: ClothingArticle): OutfitRole =>
  ROLE_MAP[a.clothingType] ?? (a.isAccessory ? 'accessory' : 'top');

const ZONE_FROM_TYPE: Record<string, BodyZone> = {
  Hat: 'Head', Cap: 'Head',
  Scarf: 'Neck', Jewelry: 'Neck',
  Gloves: 'Hand',
  Belt: 'Waist',
  Watch: 'Wrist',
  Socks: 'Ankle',
  Bag: 'Carried',
};

export const zoneOf = (a: ClothingArticle): BodyZone =>
  a.bodyZone ?? ZONE_FROM_TYPE[a.clothingType] ?? 'Carried';

/** Human-readable zone label for an accessory article. */
export const articleZoneLabel = (a: ClothingArticle): string =>
  a.bodyZone ?? ZONE_FROM_TYPE[a.clothingType] ?? 'Extra';
