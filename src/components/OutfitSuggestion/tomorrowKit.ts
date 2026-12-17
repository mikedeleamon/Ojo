/**
 * What today's outfit card hands Home so that tomorrow, further down the page,
 * is dressed from the same closet with the same history behind it. That keeps
 * its first pick the one the Tomorrow widget and Siri give.
 */

import type { ClothingArticle } from '../../types';
import type { RecentlyWorn } from '../../lib/outfit/types';
import type { UserPreferenceProfile } from '../../lib/userPreferences';
import type { TomorrowTrip } from '../../lib/tomorrowOnHome';

export interface TomorrowKit {
    /** The preferred closet; null when there isn't one to dress from. */
    closet: { name: string; articles: ClothingArticle[] } | null;
    /** They have no closet at all (not merely one that failed to load). */
    noCloset: boolean;
    /** Picks the climate the generic advice is written for. */
    coords: { lat: number; lon: number } | null;
    worn: RecentlyWorn;
    profile: UserPreferenceProfile;
    /** Set when tomorrow is a day of a saved trip. */
    trip: TomorrowTrip | null;
}
