// ─── Garment Types ───────────────────────────────────────────────────────────

export type GarmentType =
  | 't-shirt'
  | 'long-sleeve-shirt'
  | 'dress-shirt'
  | 'polo'
  | 'tank-top'
  | 'hoodie'
  | 'sweatshirt'
  | 'sweater'
  | 'cardigan'
  | 'jacket'
  | 'blazer'
  | 'coat'
  | 'puffer'
  | 'vest'
  | 'jeans'
  | 'pants'
  | 'shorts'
  | 'leggings'
  | 'skirt'
  | 'dress'
  | 'jumpsuit'
  | 'hat'
  | 'cap'
  | 'scarf'
  | 'gloves'
  | 'belt'
  | 'bag'
  | 'shoes'
  | 'boots'
  | 'sneakers'
  | 'sandals'
  | 'socks'
  | 'watch'
  | 'unknown';

// ─── Fabric Types ─────────────────────────────────────────────────────────────

export type FabricConfidence = 'high' | 'medium' | 'low';

export interface FabricGuess {
  type: string;
  confidence: FabricConfidence;
  note?: string;
}

// ─── Color ────────────────────────────────────────────────────────────────────

export interface DetectedColor {
  name: string;
  hex: string;
  prominence: number;
}

// ─── Result ───────────────────────────────────────────────────────────────────

export interface ClothingIdentificationResult {
  garmentType: GarmentType;
  /** Raw text of the best ML Kit label — displayed when garmentType is 'unknown'. */
  topLabelText: string;
  colors: DetectedColor[];
  fabric: FabricGuess;
  confidence: number;
  rawLabels: RawLabel[];
  /**
   * What the piece could be: `garmentType` first, then every label the model
   * scored, most likely first. Empty when the model didn't run.
   */
  candidates: GarmentCandidate[];
}

export interface GarmentCandidate {
  garmentType: GarmentType;
  confidence: number;
  fabric: FabricGuess;
}

export interface RawLabel {
  text: string;
  confidence: number;
}

// ─── Config ───────────────────────────────────────────────────────────────────

export interface ClothingIdentifierConfig {
  modelPath?: string;
  confidenceThreshold?: number;
  maxColors?: number;
}
