import { STAR_SEEDS, STAR_SKIES, STATIC_STAR_SEEDS, starsForSky } from '../backdropSpec';

const field = (sky: 'clear' | 'partly') => [...starsForSky(STAR_SEEDS, sky), ...starsForSky(STATIC_STAR_SEEDS, sky)];

describe('star skies', () => {
    it('shows every star at full strength on a clear night', () => {
        expect(field('clear')).toEqual([...STAR_SEEDS, ...STATIC_STAR_SEEDS]);
        expect(STAR_SKIES.clear.brightness).toBe(1);
    });

    it('shows fewer, fainter stars on a partly cloudy night', () => {
        expect(field('partly').length).toBeLessThan(field('clear').length / 2);
        expect(STAR_SKIES.partly.brightness).toBeLessThan(0.7);
    });

    it('still spreads the partly cloudy stars over the whole sky', () => {
        // Every fifth of the screen's height has some, on both its left and right halves overall.
        const stars = field('partly');
        for (let i = 0; i < 5; i++) {
            expect(stars.filter((s) => s.yf >= i / 5 && s.yf < (i + 1) / 5).length).toBeGreaterThanOrEqual(2);
        }
        const left = stars.filter((s) => s.xf < 0.5).length;
        expect(left / stars.length).toBeGreaterThan(0.3);
        expect(left / stars.length).toBeLessThan(0.7);
    });
});
