/**
 * identify.ts
 * ───────────
 * Ojo's guess for a photo of one piece, as form fields. Shared by the add
 * sheet (ArticleModal) and the camera's batch review, so a piece shot in a
 * batch gets the same guess it would have got on its own.
 */

import * as ImageManipulator from 'expo-image-manipulator';
import { identifyClothing } from '../../services/clothingIdentifier';
import { UNSURE_BELOW } from '../../lib/captureBatch';
import type { ArticleFormData, BodyZone } from '../../types';
import {
    TYPE_DEFAULTS,
    GARMENT_TO_FORM_TYPE,
    DETECTED_COLOR_TO_FORM,
    detectedFabricToForm,
    typeGuesses,
    type TypeGuess,
} from './detection';

export type Identification = Awaited<ReturnType<typeof identifyClothing>>;

/**
 * Run the classifier on a centred square covering 80% of the shorter edge.
 * Whatever is being photographed (a shirt, a hat, a shoe held up to the
 * camera) is almost always the centre of the frame, so a centred crop keeps
 * the subject in view wherever it sits vertically. The earlier "top 55% of
 * height" crop was tuned for full-body product shots and cut shoes out, which
 * made the classifier fall back to clothing classes (boots → shirt).
 */
export async function identifyPhoto(
    localUri: string,
    width: number,
    height: number,
): Promise<Identification> {
    const side = Math.min(width, height) * 0.8;
    const cropped = await ImageManipulator.manipulateAsync(
        localUri,
        [{ crop: { originX: (width - side) / 2, originY: (height - side) / 2, width: side, height: side } }],
        { format: ImageManipulator.SaveFormat.JPEG },
    );
    return identifyClothing(cropped.uri, { confidenceThreshold: 0.35, maxColors: 3 });
}

/** The types to ask about: none when Ojo is sure, or when the model didn't run. */
export const guessesToAsk = (result: Identification): TypeGuess[] =>
    result.confidence < UNSURE_BELOW ? typeGuesses(result.candidates) : [];

/**
 * Fold a guess into the form. Raw detection data is always stored; type,
 * colour and fabric are filled only where the person hasn't set them, and a
 * type brings its defaults (where it's worn, cut, accessory zone) with it.
 */
export function applyIdentification(f: ArticleFormData, result: Identification): ArticleFormData {
    const next: ArticleFormData = {
        ...f,
        detectedGarmentType: result.garmentType,
        detectedColors: result.colors,
        detectedFabric: result.fabric,
        identificationConfidence: result.confidence,
    };

    const formType = GARMENT_TO_FORM_TYPE[result.garmentType];
    if (formType && !f.clothingType) {
        next.clothingType = formType;
        const defaults = TYPE_DEFAULTS[formType] ?? {};
        next.topOrBottom = defaults.topOrBottom ?? f.topOrBottom;
        next.gender = defaults.gender ?? 'Unisex';
        next.isAccessory = defaults.isAccessory ?? false;
        next.bodyZone = defaults.isAccessory
            ? ((defaults.bodyZone as BodyZone) ?? f.bodyZone)
            : undefined;
    }

    if (!f.color && result.colors.length > 0) {
        const formColor = DETECTED_COLOR_TO_FORM[result.colors[0].name];
        if (formColor) next.color = formColor;
    }

    if (!f.fabricType && result.fabric.type !== 'unknown') {
        const formFabric = detectedFabricToForm(result.fabric);
        if (formFabric) next.fabricType = formFabric;
    }

    return next;
}
