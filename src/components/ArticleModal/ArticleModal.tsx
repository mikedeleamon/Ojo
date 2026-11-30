import { useState, useRef, useEffect, useMemo } from 'react';
import {
    Modal,
    ScrollView,
    TextInput,
    Pressable,
    Image,
    Alert,
    AccessibilityInfo,
    findNodeHandle,
    View as RNView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Svg, Path } from 'react-native-svg';
import * as ImageManipulator from 'expo-image-manipulator';
import { View, Text } from '../primitives';
import {
    pickImage,
    captureImage,
    showAccessDeniedAlert,
    uploadImageToR2,
} from '../../lib/imageService';
import { getErrorMessage } from '../../lib/auth';
import {
    ClothingArticle,
    ArticleFormData,
    BodyZone,
    articleCategories,
} from '../../types';
import { identifyClothing } from '../../services/clothingIdentifier';
import { fonts, fontSizes } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import CameraIcon from '../icons/CameraIcon';
import { PhotoLibraryIcon } from '../icons/GlyphIcons';

import {
    CATEGORIES,
    COLORS,
    FABRICS,
    ARTICLE_GENDERS,
} from '../../lib/colors/palettes';
import {
    TYPE_GROUPS,
    TYPE_DEFAULTS,
    KNOWN_TYPES,
    GARMENT_TO_FORM_TYPE,
    DETECTED_COLOR_TO_FORM,
    detectedFabricToForm,
} from './detection';

const BODY_ZONES: BodyZone[] = [
    'Head',
    'Neck',
    'Wrist',
    'Hand',
    'Waist',
    'Ankle',
    'Carried',
];
const TOP_BOTTOM: string[] = ['Top', 'Bottom', 'Full body', 'Footwear', 'N/A'];
// What the chips say. The stored values above stay as they are (the engine reads them).
const TOP_BOTTOM_LABELS: Record<string, string> = {
    Top: 'Upper body',
    Bottom: 'Lower body',
    'Full body': 'Full body',
    Footwear: 'Feet',
    'N/A': 'None of these',
};

const SWATCH: Record<string, string> = {
    Black: '#1a1a1a',
    White: '#f0f0f0',
    Grey: '#9ca3af',
    Brown: '#92400e',
    Beige: '#d4b896',
    Cream: '#fef3c7',
    Silver: '#c0c0c0',
    Gold: '#d4af37',
    Bronze: '#a0785a',
    'Rose Gold': '#c9776a',
    Champagne: '#f4e4c1',
    Navy: '#1e3a5f',
    Indigo: '#4338ca',
    Cobalt: '#2563eb',
    Blue: '#3b82f6',
    'Electric Blue': '#0ea5e9',
    'Sky Blue': '#38bdf8',
    Periwinkle: '#a5b4fc',
    Teal: '#0d9488',
    Cyan: '#06b6d4',
    'Baby Blue': '#bae6fd',
    Green: '#22c55e',
    Mint: '#34d399',
    Lime: '#a3e635',
    Sage: '#86efac',
    Olive: '#65a30d',
    Khaki: '#a16207',
    Red: '#ef4444',
    Scarlet: '#f43f5e',
    Crimson: '#dc2626',
    Burgundy: '#9b1c1c',
    Orange: '#f97316',
    Coral: '#fb923c',
    Peach: '#fdba74',
    Rust: '#c2410c',
    Yellow: '#fbbf24',
    Purple: '#a855f7',
    Plum: '#7c3aed',
    Lilac: '#d8b4fe',
    Lavender: '#c4b5fd',
    Pink: '#f9a8d4',
    Rose: '#fb7185',
    'Dusty Rose': '#fda4af',
    Blush: '#fecdd3',
    Magenta: '#e879f9',
    'Hot Pink': '#ec4899',
    Fuchsia: '#d946ef',
};

import {
    METALLIC_GRADIENTS,
    METALLIC_START,
    METALLIC_END,
} from '../../lib/colors/metallicGradients';
import { makeSt } from './ArticleModal.styles';
import type { ViewRef } from '../../types/nativeRefs';

// ─── Default state + edit hydration ───────────────────────────────────────────

const EMPTY: ArticleFormData = {
    name: '',
    clothingType: '',
    topOrBottom: '',
    clothingCategories: [],
    fabricType: '',
    color: '',
    gender: 'Unisex',
    isAccessory: false,
    bodyZone: undefined,
    merchant: '',
    purchasePrice: undefined,
    imageUrl: '',
    detectedGarmentType: undefined,
    detectedColors: undefined,
    detectedFabric: undefined,
    identificationConfidence: undefined,
};

const toForm = (a: ClothingArticle): ArticleFormData => ({
    name: a.name ?? '',
    clothingType: a.clothingType ?? '',
    topOrBottom: a.topOrBottom ?? '',
    clothingCategories: articleCategories(a),
    fabricType: a.fabricType ?? '',
    color: a.color ?? '',
    gender: a.gender ?? 'Unisex',
    isAccessory: a.isAccessory ?? false,
    bodyZone: a.bodyZone,
    merchant: a.merchant ?? '',
    purchasePrice: a.purchasePrice,
    imageUrl: a.imageUrl ?? '',
    detectedGarmentType: a.detectedGarmentType,
    detectedColors: a.detectedColors,
    detectedFabric: a.detectedFabric,
    identificationConfidence: a.identificationConfidence,
});

// ─── Sub-components ───────────────────────────────────────────────────────────

// Four pie-slice quadrants: red · blue · green · yellow
const MultiSwatch = () => (
    <Svg
        width={28}
        height={28}
        viewBox='0 0 28 28'
    >
        <Path
            d='M14,14 L14,0 A14,14 0 0,1 28,14 Z'
            fill='#ef4444'
        />
        <Path
            d='M14,14 L28,14 A14,14 0 0,1 14,28 Z'
            fill='#3b82f6'
        />
        <Path
            d='M14,14 L14,28 A14,14 0 0,1 0,14 Z'
            fill='#22c55e'
        />
        <Path
            d='M14,14 L0,14 A14,14 0 0,1 14,0 Z'
            fill='#fbbf24'
        />
    </Svg>
);

const FieldLabel = ({ children }: { children: React.ReactNode }) => {
    const { colors } = useTheme();
    const st = useMemo(() => makeSt(colors), [colors]);
    return <Text style={st.label}>{children}</Text>;
};

// Grouped visual type picker — replaces the flat 26-item ActionSheet.
// Cross-platform (no ActionSheetIOS), always visible, one tap to select.
// Tapping the active type again does nothing — a type must always be set.
const TypePickerField = ({
    value,
    onChange,
}: {
    value: string;
    onChange: (type: string) => void;
}) => {
    const { colors } = useTheme();
    const st = useMemo(() => makeSt(colors), [colors]);
    return (
        <View style={st.field}>
            <FieldLabel>
                Type <Text style={st.required}>*</Text>
            </FieldLabel>
            <View style={st.typeGroups}>
                {TYPE_GROUPS.map((group) => (
                    <View
                        key={group.label}
                        style={st.typeGroup}
                    >
                        <Text style={st.typeGroupLabel}>{group.label}</Text>
                        <View style={st.chipGrid}>
                            {group.types.map((type) => (
                                <Pressable
                                    key={type}
                                    style={[
                                        st.chip,
                                        value === type && st.chipActive,
                                    ]}
                                    onPress={() => {
                                        if (value !== type) onChange(type);
                                    }}
                                    accessibilityRole='radio'
                                    accessibilityLabel={type}
                                    accessibilityState={{
                                        selected: value === type,
                                    }}
                                >
                                    <Text
                                        style={[
                                            st.chipText,
                                            value === type && st.chipTextActive,
                                        ]}
                                    >
                                        {type}
                                    </Text>
                                </Pressable>
                            ))}
                        </View>
                    </View>
                ))}
            </View>
        </View>
    );
};

// Inline chip grid — all options visible, one tap to select / deselect
const ChipField = ({
    label,
    value,
    items,
    itemLabels,
    onValueChange,
    required = false,
}: {
    label: string;
    value: string;
    items: string[];
    /** Display text per stored value, when the two differ. */
    itemLabels?: Record<string, string>;
    onValueChange: (v: string) => void;
    required?: boolean;
}) => {
    const { colors } = useTheme();
    const st = useMemo(() => makeSt(colors), [colors]);
    return (
        <View style={st.field}>
            <FieldLabel>
                {label}
                {required && <Text style={st.required}> *</Text>}
            </FieldLabel>
            <View style={st.chipGrid}>
                {items.map((item) => (
                    <Pressable
                        key={item}
                        style={[st.chip, value === item && st.chipActive]}
                        onPress={() =>
                            onValueChange(value === item ? '' : item)
                        }
                        accessibilityRole='radio'
                        accessibilityLabel={itemLabels?.[item] ?? item}
                        accessibilityState={{ selected: value === item }}
                    >
                        <Text
                            style={[
                                st.chipText,
                                value === item && st.chipTextActive,
                            ]}
                        >
                            {itemLabels?.[item] ?? item}
                        </Text>
                    </Pressable>
                ))}
            </View>
        </View>
    );
};

const MultiChipField = ({
    label,
    values,
    items,
    onValueChange,
    required = false,
}: {
    label: string;
    values: string[];
    items: string[];
    onValueChange: (v: string[]) => void;
    required?: boolean;
}) => {
    const { colors } = useTheme();
    const st = useMemo(() => makeSt(colors), [colors]);
    const toggle = (item: string) =>
        onValueChange(
            values.includes(item)
                ? values.filter((x) => x !== item)
                : [...values, item],
        );
    return (
        <View style={st.field}>
            <FieldLabel>
                {label}
                {required && <Text style={st.required}> *</Text>}
            </FieldLabel>
            <View style={st.chipGrid}>
                {items.map((item) => {
                    const active = values.includes(item);
                    return (
                        <Pressable
                            key={item}
                            style={[st.chip, active && st.chipActive]}
                            onPress={() => toggle(item)}
                            accessibilityRole='checkbox'
                            accessibilityLabel={item}
                            accessibilityState={{ checked: active }}
                        >
                            <Text
                                style={[
                                    st.chipText,
                                    active && st.chipTextActive,
                                ]}
                            >
                                {item}
                            </Text>
                        </Pressable>
                    );
                })}
            </View>
        </View>
    );
};

// Color swatch dots — visual and compact
const ColorField = ({
    value,
    onValueChange,
}: {
    value: string;
    onValueChange: (v: string) => void;
}) => {
    const { colors } = useTheme();
    const st = useMemo(() => makeSt(colors), [colors]);
    return (
        <View style={st.field}>
            <FieldLabel>
                Color{value ? <Text style={st.colorLabel}> {value}</Text> : ''}
            </FieldLabel>
            <View style={st.swatchGrid}>
                {COLORS.map((c) => (
                    <Pressable
                        key={c}
                        onPress={() => onValueChange(value === c ? '' : c)}
                        accessibilityLabel={c}
                        accessibilityRole='radio'
                        accessibilityState={{ selected: value === c }}
                        style={[
                            st.swatchRing,
                            value === c && st.swatchRingActive,
                        ]}
                        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                    >
                        {c === 'Multi' ? (
                            <View style={st.swatch}>
                                <MultiSwatch />
                            </View>
                        ) : METALLIC_GRADIENTS[c] ? (
                            <LinearGradient
                                colors={METALLIC_GRADIENTS[c]}
                                start={METALLIC_START}
                                end={METALLIC_END}
                                style={st.swatch}
                            />
                        ) : (
                            <View
                                style={[
                                    st.swatch,
                                    {
                                        backgroundColor:
                                            SWATCH[c] ?? colors.glassBg,
                                    },
                                ]}
                            />
                        )}
                    </Pressable>
                ))}
            </View>
        </View>
    );
};


// The quick add's top half: the photo as shot (with an optional Crop), Ojo's
// guess as three tags, and More details for everything else. In the dev data
// people kept the auto-identified type for 21 of 25 pieces, so accepting the
// guess is the default and changing it is one tap away.
const QuickGuess = ({
    form,
    identifying,
    previewError,
    onPreviewError,
    localUri,
    onCrop,
    showDetails,
    onShowDetails,
    onTypeChange,
}: {
    form: ArticleFormData;
    identifying: boolean;
    previewError: boolean;
    onPreviewError: () => void;
    localUri?: string;
    onCrop?: () => void;
    showDetails: boolean;
    onShowDetails: () => void;
    onTypeChange: (type: string) => void;
}) => {
    const { colors } = useTheme();
    const st = useMemo(() => makeSt(colors), [colors]);
    const tags: { key: string; label: string; dot?: string }[] = [];
    if (form.clothingType) tags.push({ key: 'type', label: form.clothingType });
    if (form.color) tags.push({ key: 'color', label: form.color, dot: SWATCH[form.color] ?? colors.glassBg });
    if (form.fabricType) tags.push({ key: 'fabric', label: form.fabricType });
    const noGuess = !identifying && !form.clothingType;

    return (
        <View style={st.quickSection}>
            <View style={st.quickPhotoWrap}>
                {localUri && !previewError ? (
                    <Image
                        source={{ uri: localUri }}
                        style={st.quickPhoto}
                        resizeMode='cover'
                        onError={onPreviewError}
                        accessibilityLabel='Photo of the piece'
                    />
                ) : (
                    <View style={[st.quickPhoto, st.imagePlaceholder]}>
                        <Text style={st.imagePlaceholderText}>Image unavailable</Text>
                    </View>
                )}
                {onCrop && (
                    <Pressable
                        style={st.cropPill}
                        onPress={onCrop}
                        hitSlop={6}
                        accessibilityRole='button'
                        accessibilityLabel='Crop photo'
                    >
                        <Text style={st.cropPillText}>Crop</Text>
                    </Pressable>
                )}
            </View>

            <View style={st.guessHead}>
                <Text style={st.label}>Ojo thinks</Text>
                {!showDetails && !noGuess && !identifying && (
                    <Pressable
                        onPress={onShowDetails}
                        hitSlop={8}
                        accessibilityRole='button'
                        accessibilityLabel='Change details'
                    >
                        <Text style={st.changeLink}>Change</Text>
                    </Pressable>
                )}
            </View>

            {identifying ? (
                <View style={st.guessChips}>
                    <View style={st.guessChip}>
                        <Text style={st.guessChipText}>Identifying…</Text>
                    </View>
                </View>
            ) : noGuess ? (
                !showDetails && (
                    <>
                        <Text style={st.guessNote}>
                            Ojo couldn't tell what this is. Pick a type to save it.
                        </Text>
                        <TypePickerField value={form.clothingType} onChange={onTypeChange} />
                    </>
                )
            ) : (
                <View style={st.guessChips}>
                    {tags.map((t) => (
                        <View key={t.key} style={st.guessChip}>
                            {t.dot ? (
                                <View style={[st.guessDot, { backgroundColor: t.dot }]} />
                            ) : (
                                <Text style={st.guessCheck}>✓</Text>
                            )}
                            <Text style={st.guessChipText}>{t.label}</Text>
                        </View>
                    ))}
                </View>
            )}

            {!showDetails && (
                <Pressable
                    style={st.detailsRow}
                    onPress={onShowDetails}
                    accessibilityRole='button'
                    accessibilityLabel='More details: name, style, store, price'
                >
                    <View style={{ flex: 1 }}>
                        <Text style={st.detailsTitle}>More details</Text>
                        <Text style={st.detailsSub}>Name, style, store, price</Text>
                    </View>
                    <Text style={st.detailsChev}>›</Text>
                </Pressable>
            )}
        </View>
    );
};

// ─── Main component ───────────────────────────────────────────────────────────

interface Props {
    /** Render in place (the two-pane Closet) rather than as a sheet. */
    inline?: boolean;
    /**
     * The camera's fast add: Ojo's guess as three tags, every other field
     * folded under More details, and Save & add another. Only for adds that
     * start from a photo (initialImageData).
     */
    quick?: boolean;
    /** Pieces already added in this camera sitting, shown in the header. */
    addedCount?: number;
    /** Opens the optional crop for the photo (quick mode). */
    onCrop?: () => void;
    closetId: string;
    onClose: () => void;
    /** `another` is set by Save & add another (quick mode). */
    onSubmit: (data: ArticleFormData, opts?: { another?: boolean }) => Promise<void>;
    initialData?: ClothingArticle;
    onDelete?: () => Promise<void>;
    // Pre-captured image from the tab-bar FAB — triggers auto-identification on mount
    initialImageData?: {
        uri: string;
        localUri: string;
        width: number;
        height: number;
    } | null;
}

const ArticleModal = ({
    inline = false,
    quick: quickProp = false,
    addedCount = 0,
    onCrop,
    closetId,
    onClose,
    onSubmit,
    initialData,
    onDelete,
    initialImageData,
}: Props) => {
    const { colors } = useTheme();
    const st = useMemo(() => makeSt(colors), [colors]);
    const isEditing = !!initialData;
    const quick = quickProp && !isEditing && !!initialImageData;
    // Quick mode keeps the long form folded away until asked for.
    const [showDetails, setShowDetails] = useState(false);
    const [form, setForm] = useState<ArticleFormData>(
        initialData ? toForm(initialData) : EMPTY,
    );
    const [priceText, setPriceText] = useState(
        initialData?.purchasePrice != null
            ? String(initialData.purchasePrice)
            : '',
    );
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [identifying, setIdentifying] = useState(false);
    const [previewError, setPreviewError] = useState(false);
    const [topLabelText, setTopLabelText] = useState<string>('');
    const uploadIgnoredRef = useRef(false);

    const headerRef = useRef<ViewRef>(null);
    useEffect(() => {
        const id = setTimeout(() => {
            if (headerRef.current) {
                const node = findNodeHandle(headerRef.current);
                if (node) AccessibilityInfo.setAccessibilityFocus(node);
            }
        }, 350); // allow the slide animation to finish
        return () => clearTimeout(id);
    }, []);

    // When the tab-bar FAB provides a pre-captured image, kick off identification
    // and upload automatically so the form arrives pre-filled.
    useEffect(() => {
        if (!initialImageData) return;
        const { uri, localUri, width, height } = initialImageData;
        if (localUri && width && height) {
            runIdentification(localUri, width, height);
        }
        setUploading(true);
        uploadImageToR2(uri, closetId)
            .then((r2Url) => {
                if (uploadIgnoredRef.current) return;
                if (r2Url) {
                    set('imageUrl', r2Url);
                } else {
                    Alert.alert(
                        'Upload failed',
                        'Could not upload the image. You can add one manually.',
                    );
                }
            })
            .finally(() => setUploading(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []); // intentionally runs once on mount only

    const set = <K extends keyof ArticleFormData>(
        key: K,
        val: ArticleFormData[K],
    ) => {
        if (key === 'imageUrl') setPreviewError(false);
        setForm((f) => ({ ...f, [key]: val }));
    };

    const runIdentification = async (
        localUri: string,
        width: number,
        height: number,
    ) => {
        setIdentifying(true);
        try {
            // Crop to a centred square covering 80% of the shorter edge. Whatever the
            // user is photographing — a shirt, a hat, or a shoe held up to the camera —
            // is almost always the centre of the frame, so a centred crop keeps the
            // subject in view regardless of where it sits vertically. The previous
            // "top 55% of height" crop was tuned for full-body product shots and
            // deliberately excluded shoes, which made the classifier fall back to
            // clothing classes (boots → shirt, loafers → dress) on single-item photos.
            const side = Math.min(width, height) * 0.8;
            const originX = (width - side) / 2;
            const originY = (height - side) / 2;
            const cropped = await ImageManipulator.manipulateAsync(
                localUri,
                [{ crop: { originX, originY, width: side, height: side } }],
                { format: ImageManipulator.SaveFormat.JPEG },
            );
            const result = await identifyClothing(cropped.uri, {
                confidenceThreshold: 0.35,
                maxColors: 3,
            });

            // Debug — check Metro console to see what ML Kit + palette returned
            console.log(
                '[Ojo] identification result:',
                JSON.stringify(
                    {
                        garmentType: result.garmentType,
                        topLabelText: result.topLabelText,
                        confidence: result.confidence,
                        colorsCount: result.colors.length,
                        colors: result.colors,
                        fabric: result.fabric.type,
                        rawLabels: result.rawLabels
                            .slice(0, 6)
                            .map(
                                (l) =>
                                    `${l.text} (${(l.confidence * 100).toFixed(0)}%)`,
                            ),
                    },
                    null,
                    2,
                ),
            );

            setTopLabelText(result.topLabelText);

            setForm((f) => {
                const next = {
                    ...f,
                    // Always store raw detection data
                    detectedGarmentType: result.garmentType,
                    detectedColors: result.colors,
                    detectedFabric: result.fabric,
                    identificationConfidence: result.confidence,
                };

                // ── Auto-fill clothingType (+ cascading defaults) ──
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

                // ── Auto-fill color (most prominent detected color) ──
                if (!f.color && result.colors.length > 0) {
                    const topColor = result.colors[0];
                    const formColor = DETECTED_COLOR_TO_FORM[topColor.name];
                    if (formColor) next.color = formColor;
                }

                // ── Auto-fill fabric ──
                if (!f.fabricType && result.fabric.type !== 'unknown') {
                    const formFabric = detectedFabricToForm(result.fabric);
                    if (formFabric) next.fabricType = formFabric;
                }

                return next;
            });
        } catch (err) {
            console.warn('[Ojo] identification failed:', err);
            // Non-fatal — item saves without detected fields
        } finally {
            setIdentifying(false);
        }
    };

    // Applies smart defaults when the clothing type changes.
    //  - topOrBottom is always overwritten (fully derived from type).
    //  - fabricType is updated when: (a) the field is empty, OR (b) it still holds the
    //    previous type's auto-suggested value — meaning the user never manually changed it.
    //    If the user explicitly picked a fabric, switching types preserves their choice.
    //  - isAccessory + bodyZone are set from TYPE_DEFAULTS for known accessories and
    //    cleared when switching to a non-accessory type.
    const handleTypeChange = (type: string) => {
        const newDefaults = TYPE_DEFAULTS[type] ?? {};
        const prevDefaults = TYPE_DEFAULTS[form.clothingType] ?? {};

        setForm((f) => {
            // Fabric is considered "auto-set" if it's empty or still matches what the
            // previous type suggested. In that case, follow the new type's suggestion.
            // If the user picked something else themselves, leave it alone.
            const fabricIsAutoValue =
                f.fabricType === '' || f.fabricType === prevDefaults.fabricType;

            // Gender: follow the new type's default only when the current value still
            // matches the previous type's suggestion (i.e. user hasn't manually changed it).
            const genderIsAutoValue =
                f.gender === 'Unisex' ||
                f.gender === prevDefaults.gender ||
                f.gender === undefined;

            return {
                ...f,
                clothingType: type,
                topOrBottom: newDefaults.topOrBottom ?? f.topOrBottom,
                fabricType: fabricIsAutoValue
                    ? (newDefaults.fabricType ?? '')
                    : f.fabricType,
                gender: genderIsAutoValue
                    ? (newDefaults.gender ?? 'Unisex')
                    : f.gender,
                isAccessory: newDefaults.isAccessory ?? false,
                bodyZone: newDefaults.isAccessory
                    ? (newDefaults.bodyZone ?? f.bodyZone) // accessory → keep or set zone
                    : undefined, // non-accessory → clear zone
            };
        });
    };

    const handlePickImage = async () => {
        const result = await pickImage();
        if (result.denied) {
            showAccessDeniedAlert('library');
            return;
        }
        if (result.error) {
            Alert.alert('Error', result.error);
            return;
        }
        if (result.uri) {
            if (result.localUri && result.width && result.height) {
                runIdentification(result.localUri, result.width, result.height);
            }
            // Upload to R2 and set the public URL. uploadIgnoredRef guards against a
            // stale result overwriting a subsequent Remove.
            uploadIgnoredRef.current = false;
            setUploading(true);
            try {
                const r2Url = await uploadImageToR2(result.uri, closetId);
                if (uploadIgnoredRef.current) return;
                if (r2Url) {
                    set('imageUrl', r2Url);
                } else {
                    Alert.alert(
                        'Error',
                        'Failed to upload image. Please try again.',
                    );
                }
            } finally {
                setUploading(false);
            }
        }
    };

    const handleCaptureImage = async () => {
        const result = await captureImage();
        if (result.denied) {
            showAccessDeniedAlert('camera');
            return;
        }
        if (result.error) {
            Alert.alert('Error', result.error);
            return;
        }
        if (result.uri) {
            if (result.localUri && result.width && result.height) {
                runIdentification(result.localUri, result.width, result.height);
            }
            // Upload to R2 and set the public URL. uploadIgnoredRef guards against a
            // stale result overwriting a subsequent Remove.
            uploadIgnoredRef.current = false;
            setUploading(true);
            try {
                const r2Url = await uploadImageToR2(result.uri, closetId);
                if (uploadIgnoredRef.current) return;
                if (r2Url) {
                    set('imageUrl', r2Url);
                } else {
                    Alert.alert(
                        'Error',
                        'Failed to upload image. Please try again.',
                    );
                }
            } finally {
                setUploading(false);
            }
        }
    };

    const handleDelete = async () => {
        setDeleting(true);
        try {
            await onDelete?.();
        } catch (err) {
            setError(getErrorMessage(err, "Couldn't delete this piece. Try again."));
        } finally {
            setDeleting(false);
        }
    };

    const handleSubmit = async (another = false) => {
        setError(null);
        if (!form.clothingType) {
            setError('Choose a type first.');
            return;
        }
        setSaving(true);
        try {
            await onSubmit({
                ...form,
                // Derive the legacy field from the first selected category so old
                // server code that reads clothingCategory still works.
                clothingCategory: form.clothingCategories[0] ?? '',
            }, another ? { another: true } : undefined);
        } catch (err) {
            setError(getErrorMessage(err, "Couldn't save this piece. Try again."));
        } finally {
            setSaving(false);
        }
    };

    // For all named types the classification is unambiguous — the manual Accessory
    // toggle and Top/Bottom chips are hidden. Only 'Other' (or no type yet) needs them.
    const typeIsAmbiguous = !KNOWN_TYPES.has(form.clothingType);

    const content = (
            <SafeAreaView
                style={st.root}
                // As a sheet, 'right' clears the iPhone Duo's camera and status
                // strip, which a page sheet spans on the cover (0 on other
                // iPhones). Inline, the pane around it already stops at the rail.
                edges={inline ? ['top', 'bottom'] : ['top', 'bottom', 'right']}
            >
                {/* Header */}
                <View style={st.header}>
                    <RNView
                        ref={headerRef}
                        accessible={true}
                        accessibilityLabel={
                            isEditing ? 'Edit piece' : 'Add a piece'
                        }
                    >
                        <Text style={st.title}>
                            {isEditing ? 'Edit piece' : 'Add a piece'}
                        </Text>
                    </RNView>
                    <View style={st.headerRight}>
                    {quick && addedCount > 0 && (
                        <View style={st.addedPill}>
                            <Text style={st.addedPillText}>
                                {addedCount} added
                            </Text>
                        </View>
                    )}
                    {/* In the two-pane Closet (iPhone Duo) the pane always shows a
                        piece, so ✕ only fell back to the first one and looked
                        dead. The footer's Cancel still backs out of an add. */}
                    {(!inline || quick) && (
                    <Pressable
                        style={st.closeBtn}
                        onPress={onClose}
                        accessibilityRole='button'
                        accessibilityLabel='Close'
                        hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
                    >
                        <Text style={st.closeBtnText}>✕</Text>
                    </Pressable>
                    )}
                    </View>
                </View>

                <ScrollView
                    contentContainerStyle={st.body}
                    keyboardShouldPersistTaps='handled'
                >
                    {error ? (
                        <View
                            style={st.errorBox}
                            accessibilityLiveRegion='assertive'
                            accessible={true}
                            accessibilityLabel={error}
                        >
                            <Text style={st.errorText}>{error}</Text>
                        </View>
                    ) : null}

                    {quick && (
                        <QuickGuess
                            form={form}
                            identifying={identifying}
                            previewError={previewError}
                            onPreviewError={() => setPreviewError(true)}
                            localUri={initialImageData?.localUri}
                            onCrop={onCrop}
                            showDetails={showDetails}
                            onShowDetails={() => setShowDetails(true)}
                            onTypeChange={handleTypeChange}
                        />
                    )}

                    {/* Image */}
                    {!quick && (
                    <View style={st.imageSection}>
                        {form.imageUrl && !previewError ? (
                            <View style={st.previewWrap}>
                                <Image
                                    source={{ uri: form.imageUrl }}
                                    style={st.preview}
                                    resizeMode='cover'
                                    onError={() => setPreviewError(true)}
                                    accessibilityLabel='Selected photo preview'
                                />
                                <Pressable
                                    style={st.clearImg}
                                    onPress={() => {
                                        uploadIgnoredRef.current = true;
                                        setUploading(false);
                                        set('imageUrl', '');
                                    }}
                                    accessibilityRole='button'
                                >
                                    <Text style={st.clearImgText}>Remove</Text>
                                </Pressable>
                            </View>
                        ) : (
                            <View style={st.imagePlaceholder}>
                                <Text style={st.imagePlaceholderText}>
                                    {previewError
                                        ? 'Image unavailable'
                                        : 'No image'}
                                </Text>
                            </View>
                        )}

                        {/* Photo source buttons */}
                        <View style={st.imageButtons}>
                            <Pressable
                                style={st.imageBtn}
                                onPress={handleCaptureImage}
                                accessibilityRole='button'
                            >
                                <CameraIcon
                                    size={20}
                                    color={colors.textSecondary}
                                />
                                <Text style={st.imageBtnText}>Camera</Text>
                            </Pressable>
                            <Pressable
                                style={st.imageBtn}
                                onPress={handlePickImage}
                                accessibilityRole='button'
                            >
                                <PhotoLibraryIcon
                                    size={20}
                                    color={colors.textSecondary}
                                />
                                <Text style={st.imageBtnText}>Library</Text>
                            </Pressable>
                        </View>

                        {/* Detection results */}
                        {identifying ||
                        form.detectedGarmentType != null ||
                        (form.detectedColors &&
                            form.detectedColors.length > 0) ? (
                            <View style={st.detectionCard}>
                                {identifying ? (
                                    <Text style={st.detectionLabel}>
                                        🔍 Identifying…
                                    </Text>
                                ) : (
                                    <>
                                        <Text style={st.detectionLabel}>
                                            ✨ DETECTED
                                        </Text>

                                        {/* Headline: e.g. "Red T-Shirt" */}
                                        {(() => {
                                            const colorName = form
                                                .detectedColors?.[0]
                                                ? (DETECTED_COLOR_TO_FORM[
                                                      form.detectedColors[0]
                                                          .name
                                                  ] ??
                                                  form.detectedColors[0].name)
                                                : '';
                                            // Prefer the mapped form-type name; fall back to raw ML Kit label text
                                            const garmentName =
                                                form.detectedGarmentType &&
                                                form.detectedGarmentType !==
                                                    'unknown'
                                                    ? (GARMENT_TO_FORM_TYPE[
                                                          form
                                                              .detectedGarmentType
                                                      ] ??
                                                      form.detectedGarmentType)
                                                    : topLabelText;
                                            const headline = [
                                                colorName,
                                                garmentName,
                                            ]
                                                .filter(Boolean)
                                                .join(' ');
                                            return headline ? (
                                                <Text
                                                    style={st.detectionHeadline}
                                                >
                                                    {headline}
                                                </Text>
                                            ) : null;
                                        })()}

                                        {/* Detail chips: fabric + confidence */}
                                        <View style={st.detectionRow}>
                                            {form.detectedFabric &&
                                                form.detectedFabric.type !==
                                                    'unknown' && (
                                                    <View
                                                        style={st.detectionChip}
                                                    >
                                                        <Text
                                                            style={
                                                                st.detectionChipText
                                                            }
                                                        >
                                                            {
                                                                form
                                                                    .detectedFabric
                                                                    .type
                                                            }
                                                        </Text>
                                                    </View>
                                                )}
                                            {form.identificationConfidence !=
                                                null &&
                                                form.identificationConfidence >
                                                    0 && (
                                                    <View
                                                        style={[
                                                            st.detectionChip,
                                                            st.detectionChipMuted,
                                                        ]}
                                                    >
                                                        <Text
                                                            style={
                                                                st.detectionChipTextMuted
                                                            }
                                                        >
                                                            {Math.round(
                                                                form.identificationConfidence *
                                                                    100,
                                                            )}
                                                            % conf.
                                                        </Text>
                                                    </View>
                                                )}
                                        </View>

                                        {/* Color swatches */}
                                        {form.detectedColors &&
                                            form.detectedColors.length > 0 && (
                                                <View
                                                    style={st.detectionColors}
                                                >
                                                    {form.detectedColors.map(
                                                        (c, i) => (
                                                            <View
                                                                key={i}
                                                                style={
                                                                    st.detectionSwatchWrap
                                                                }
                                                            >
                                                                <View
                                                                    style={[
                                                                        st.detectionSwatch,
                                                                        {
                                                                            backgroundColor:
                                                                                c.hex,
                                                                        },
                                                                    ]}
                                                                />
                                                                <Text
                                                                    style={
                                                                        st.detectionSwatchLabel
                                                                    }
                                                                >
                                                                    {c.name}
                                                                </Text>
                                                            </View>
                                                        ),
                                                    )}
                                                </View>
                                            )}
                                    </>
                                )}
                            </View>
                        ) : null}
                    </View>

                    )}

                    {(!quick || showDetails) && (<>
                    {/* Name */}
                    <View style={st.field}>
                        <FieldLabel>
                            Name <Text style={st.optional}>(optional)</Text>
                        </FieldLabel>
                        <TextInput
                            style={st.input}
                            placeholder='e.g. "Navy Peacoat"'
                            placeholderTextColor={colors.textMuted}
                            value={form.name}
                            onChangeText={(v) => set('name', v)}
                            accessibilityLabel='Name (optional)'
                        />
                    </View>

                    {/* Type — grouped visual picker, cross-platform, replaces ActionSheet */}
                    <TypePickerField
                        value={form.clothingType}
                        onChange={handleTypeChange}
                    />

                    {/* Where it's worn (topOrBottom) — only shown for 'Other'; auto-derived for all known types */}
                    {typeIsAmbiguous && (
                        <ChipField
                            label="Where it's worn"
                            value={form.topOrBottom}
                            items={TOP_BOTTOM}
                            itemLabels={TOP_BOTTOM_LABELS}
                            onValueChange={(v) => set('topOrBottom', v)}
                        />
                    )}

                    {/* Category — multi-select */}
                    <MultiChipField
                        label='Style'
                        values={form.clothingCategories}
                        items={CATEGORIES}
                        onValueChange={(v) => set('clothingCategories', v)}
                    />

                    {/* Gender — auto-set for Dress/Skirt/Blouse, always overridable */}
                    <ChipField
                        label='Cut'
                        value={form.gender ?? 'Unisex'}
                        items={[...ARTICLE_GENDERS]}
                        onValueChange={(v) => set('gender', v || 'Unisex')}
                    />

                    {/* Fabric — auto-suggested for some types, always overridable */}
                    <ChipField
                        label='Fabric'
                        value={form.fabricType}
                        items={FABRICS}
                        onValueChange={(v) => set('fabricType', v)}
                    />

                    {/* Color */}
                    <ColorField
                        value={form.color}
                        onValueChange={(v) => set('color', v)}
                    />

                    {/* Merchant */}
                    <View style={st.field}>
                        <FieldLabel>Store</FieldLabel>
                        <TextInput
                            style={st.input}
                            placeholder='e.g. Zara'
                            placeholderTextColor={colors.textMuted}
                            value={form.merchant}
                            onChangeText={(v) => set('merchant', v)}
                            accessibilityLabel='Store'
                        />
                    </View>

                    {/* Purchase Price — optional; unlocks cost-per-wear analytics */}
                    <View style={st.field}>
                        <FieldLabel>
                            Purchase Price{' '}
                            <Text style={st.optional}>(optional)</Text>
                        </FieldLabel>
                        <TextInput
                            style={st.input}
                            placeholder='e.g. 79.99'
                            placeholderTextColor={colors.textMuted}
                            keyboardType='decimal-pad'
                            value={priceText}
                            onChangeText={(v) => {
                                setPriceText(v);
                                if (v === '') {
                                    set('purchasePrice', undefined);
                                } else {
                                    const parsed = parseFloat(v);
                                    if (!isNaN(parsed))
                                        set('purchasePrice', parsed);
                                }
                            }}
                            accessibilityLabel='Purchase price in dollars (optional)'
                        />
                        {form.purchasePrice == null && (
                            <Text
                                style={{
                                    fontFamily: fonts.body,
                                    fontSize: fontSizes.xs,
                                    color: colors.textMuted,
                                    marginTop: 2,
                                }}
                            >
                                💡 Add a price to unlock cost-per-wear in
                                Insights.
                            </Text>
                        )}
                    </View>

                    {/* Accessory toggle — only for 'Other' / unset type.
              All named accessories set isAccessory automatically from the type. */}
                    {typeIsAmbiguous && (
                        <View style={st.field}>
                            <FieldLabel>Is it an accessory?</FieldLabel>
                            <View style={st.chipGrid}>
                                <Pressable
                                    style={[
                                        st.chip,
                                        form.isAccessory && st.chipActive,
                                    ]}
                                    onPress={() =>
                                        setForm((f) => ({
                                            ...f,
                                            isAccessory: !f.isAccessory,
                                            bodyZone: f.isAccessory
                                                ? undefined
                                                : f.bodyZone,
                                        }))
                                    }
                                    accessibilityRole='checkbox'
                                    accessibilityLabel='Accessory'
                                    accessibilityState={{
                                        checked: form.isAccessory,
                                    }}
                                >
                                    <Text
                                        style={[
                                            st.chipText,
                                            form.isAccessory &&
                                                st.chipTextActive,
                                        ]}
                                    >
                                        Accessory
                                    </Text>
                                </Pressable>
                            </View>
                        </View>
                    )}

                    {/* Body Zone — only relevant (and visible) when the item is an accessory */}
                    {form.isAccessory && (
                        <ChipField
                            label='Worn on'
                            value={form.bodyZone ?? ''}
                            items={BODY_ZONES}
                            onValueChange={(v) =>
                                set('bodyZone', (v as BodyZone) || undefined)
                            }
                        />
                    )}

                    </>)}

                    {isEditing && onDelete && (
                        <View style={st.dangerSection}>
                            <Pressable
                                style={[
                                    st.deleteBtn,
                                    deleting && { opacity: 0.5 },
                                ]}
                                onPress={handleDelete}
                                disabled={deleting}
                                accessibilityRole='button'
                                accessibilityLabel={
                                    deleting
                                        ? 'Deleting piece'
                                        : 'Delete piece'
                                }
                                accessibilityState={{
                                    busy: deleting,
                                    disabled: deleting,
                                }}
                            >
                                <Text style={st.deleteBtnText}>
                                    {deleting ? 'Deleting…' : 'Delete piece'}
                                </Text>
                            </Pressable>
                        </View>
                    )}
                </ScrollView>

                {/* Footer */}
                {quick ? (
                <View style={st.quickFooter}>
                    <Pressable
                        style={[
                            st.quickPrimary,
                            (saving || uploading) && { opacity: 0.5 },
                        ]}
                        onPress={() => handleSubmit(true)}
                        disabled={saving || uploading}
                        accessibilityRole='button'
                        accessibilityLabel={
                            uploading ? 'Uploading photo' : saving ? 'Adding' : 'Save and add another'
                        }
                        accessibilityState={{
                            busy: saving || uploading,
                            disabled: saving || uploading,
                        }}
                    >
                        <Text style={st.submitBtnText}>
                            {uploading
                                ? 'Uploading photo…'
                                : saving
                                  ? 'Adding…'
                                  : 'Save & add another'}
                        </Text>
                    </Pressable>
                    <Pressable
                        style={[
                            st.quickSecondary,
                            (saving || uploading) && { opacity: 0.5 },
                        ]}
                        onPress={() => handleSubmit(false)}
                        disabled={saving || uploading}
                        accessibilityRole='button'
                        accessibilityLabel='Save and finish'
                    >
                        <Text style={st.cancelBtnText}>Save and finish</Text>
                    </Pressable>
                </View>
                ) : (
                <View style={st.footer}>
                    <Pressable
                        style={st.cancelBtn}
                        onPress={onClose}
                        accessibilityRole='button'
                    >
                        <Text style={st.cancelBtnText}>Cancel</Text>
                    </Pressable>
                    <Pressable
                        style={[
                            st.submitBtn,
                            (saving || uploading) && { opacity: 0.5 },
                        ]}
                        onPress={() => handleSubmit()}
                        disabled={saving || uploading}
                        accessibilityRole='button'
                        accessibilityLabel={
                            uploading
                                ? 'Uploading photo'
                                : saving
                                  ? isEditing
                                      ? 'Saving'
                                      : 'Adding'
                                  : isEditing
                                    ? 'Save changes'
                                    : 'Add to closet'
                        }
                        accessibilityState={{
                            busy: saving || uploading,
                            disabled: saving || uploading,
                        }}
                    >
                        <Text style={st.submitBtnText}>
                            {uploading
                                ? 'Uploading photo…'
                                : saving
                                  ? isEditing
                                      ? 'Saving…'
                                      : 'Adding…'
                                  : isEditing
                                    ? 'Save changes'
                                    : 'Add to closet'}
                        </Text>
                    </Pressable>
                </View>
                )}
            </SafeAreaView>
    );

    // In two panes this sits in the right pane instead of a sheet across the fold.
    if (inline) return <RNView style={{ flex: 1 }}>{content}</RNView>;

    return (
        <Modal
            visible
            animationType='slide'
            presentationStyle='pageSheet'
            onRequestClose={onClose}
        >
            {content}
        </Modal>
    );
};

export { ArticleFormData };
export default ArticleModal;
