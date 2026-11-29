/**
 * Where things are on the Ojo logo, in points of the 150 pt mark the native
 * splash draws (ios/Ojo/SplashScreen.storyboard: 150 x 150, centred).
 *
 * Measured from the real paths in assets/images/logos/ojoLogo.svg with the
 * browser's getBBox/getPointAtLength (the 2026-11-28 mockup did the same at
 * runtime). Re-measure if the logo's geometry changes.
 */

export const LOGO_SIZE = 150;

/** Where the umbrella rotates: on the handle, 22 logo units above its foot. */
export const UMB_PIVOT = { x: 79.1, y: 108.7 };
/** Where the canopy folds toward: the top of the shaft. */
export const FOLD_ORIGIN = { x: 79.1, y: 19.12 };
/** The canopy's left and right tips, and the height of its lower edge. */
export const CANOPY = { left: 37.11, right: 119.9, edgeY: 55.14, shaftX: 79.1 };

/** The left O: its centre, the hole cut through the black, and the disc that covers it until the reveal. */
export const EYE = { cx: 37.76, cy: 82.99, hole: 24.18, cover: 25.31 };
export const EYE_RIGHT = { cx: 119.15, cy: 82.99 };

/** The middle of each green drop under the O's. */
export const DROPS = [
    { x: 37.35, y: 129.59 },
    { x: 118.97, y: 129.59 },
];

// The canopy's top surface and its scalloped lower edge, one sample per point
// from x = 37 to 120.
const X0 = 37;
const SURF = [
    50.19, 47.58, 47.58, 45.48, 43.54, 41.97, 40.44, 39.06, 37.81, 36.6, 35.55, 34.6, 33.57, 32.63,
    31.76, 30.92, 30.19, 29.48, 28.81, 28.23, 27.61, 27.08, 26.58, 26.1, 25.65, 25.22, 24.82,
    24.45, 24.14, 23.82, 23.55, 23.28, 23.07, 22.85, 22.67, 22.52, 22.38, 22.27, 22.19, 22.16,
    22.15, 22.15, 22.15, 22.15, 22.16, 22.2, 22.28, 22.39, 22.54, 22.69, 22.86, 23.09, 23.31,
    23.55, 23.85, 24.17, 24.48, 24.86, 25.26, 25.69, 26.14, 26.62, 27.13, 27.66, 28.28, 28.87,
    29.54, 30.25, 31.06, 31.82, 32.7, 33.64, 34.67, 35.62, 36.68, 37.89, 39.14, 40.53, 42.06,
    43.73, 45.56, 47.78, 47.78, 50.27,
];
const BOTTOM = [
    54.69, 53.48, 53.48, 52.79, 52.33, 51.97, 51.69, 51.53, 51.53, 51.53, 51.53, 51.7, 51.98, 52.3,
    52.74, 53.44, 53.44, 53.44, 53.44, 52.88, 52.37, 51.97, 51.69, 51.46, 51.46, 51.46, 51.46,
    51.48, 51.69, 52.02, 52.43, 52.95, 53.35, 53.35, 53.35, 53.35, 52.67, 52.21, 51.9, 51.81,
    51.64, 51.64, 51.64, 51.64, 51.77, 52.01, 52.22, 52.63, 53.22, 53.22, 53.22, 53.22, 53.04,
    52.46, 52.02, 51.69, 51.48, 51.36, 51.36, 51.36, 51.36, 51.57, 51.83, 52.22, 52.72, 53.19,
    53.19, 53.19, 53.19, 52.53, 52.07, 51.73, 51.5, 51.33, 51.33, 51.33, 51.33, 51.53, 51.78,
    52.15, 52.64, 53.33, 53.33, 54.53,
];

const at = (ys: number[], x: number) => ys[Math.max(0, Math.min(ys.length - 1, Math.round(x - X0)))];
/** The canopy's top at x: where rain lands and snow settles. */
export const surfY = (x: number) => at(SURF, x);
/** The canopy's lower edge at x: where icicles hang. */
export const bottomY = (x: number) => at(BOTTOM, x);
export const SURF_X0 = X0;
export const SURF_X1 = X0 + SURF.length - 1;

/** A cap of snow on the canopy, thickest in the middle. */
export const SNOW_CAP_D = (() => {
    const xa = SURF_X0 + 3, xb = SURF_X1 - 3;
    const upper: string[] = [];
    const lower: string[] = [];
    for (let x = xa; x <= xb; x++) {
        const sy = surfY(x);
        const th = 0.9 + 4.6 * Math.pow(Math.sin((Math.PI * (x - xa)) / (xb - xa)), 0.7);
        upper.push(`${x},${(sy - th).toFixed(2)}`);
        lower.unshift(`${x},${(sy + 1).toFixed(2)}`);
    }
    return `M${upper.join(' L')} L${lower.join(' L')} Z`;
})();
/** The bottom of the snow cap, where it grows from. */
export const SNOW_CAP_BASE = { x: (SURF_X0 + SURF_X1) / 2, y: Math.max(...SURF) + 1 };
