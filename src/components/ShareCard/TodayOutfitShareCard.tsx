import { forwardRef, useEffect, useState } from 'react';
import { Image, StyleSheet } from 'react-native';
import { View, Text } from '../primitives';
import { OutfitSlot } from '../../lib/outfit/types';
import { CurrentWeather } from '../../types';
import { humanizeConditionShort } from '../../lib/weather/humanizeCondition';
import WeatherIconDisplay from '../WeatherIconDisplay/WeatherIconDisplay';
import ShareCardFrame from './ShareCardFrame';
import frameStyles, { CLEAR_TEXT_SHADOW, contentWidth, type ShareCardVariant } from './ShareCardFrame.styles';
import cs from './shareCardCommon.styles';
import { useSharePending } from './sharePending';
import { garmentCutout } from '../../lib/share/garmentCutouts';
import { fonts, fontSizes } from '../../theme/tokens';
import type { ViewRef } from '../../types/nativeRefs';
import { degreesIn, type TempScale } from '../../lib/units';

interface TodayOutfitShareCardProps {
  slots: OutfitSlot[];
  score: number;
  isPersonalized?: boolean;
  weather: CurrentWeather;
  /** The user's temperature scale. */
  tempScale: TempScale;
  /** 'sticker' or 'clear' for a sticker Story; see ShareCardFrame. */
  variant?: ShareCardVariant;
}

const GRID_GAP = 8;

const scoreColor = (score: number) =>
  score >= 80 ? '#34D399' : score >= 60 ? '#FBBF24' : '#94A3B8';

/**
 * Tile size for up to 4 photos inside the frame's content width: 2 per row on
 * the poster, all in one row on a sticker so it stays short.
 */
function tileSize(count: number, variant: ShareCardVariant) {
  const perRow = variant !== 'poster' ? Math.max(1, count) : count <= 1 ? 1 : 2;
  // Floored: a fractional sum can overshoot the row by a hair and wrap the last tile.
  const width = Math.floor((contentWidth(variant) - GRID_GAP * (perRow - 1)) / perRow);
  return { width, height: width * 1.15 };
}

const styles = StyleSheet.create({
  clearTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  clearTemp: {
    fontFamily: fonts.display,
    fontSize: 56,
    lineHeight: 60,
    color: '#FFFFFF',
  },
  clearSide: {
    alignItems: 'flex-end',
    paddingBottom: 6,
  },
  clearSideText: {
    fontFamily: fonts.bodyMedium,
    fontSize: fontSizes.sm,
    color: '#FFFFFF',
  },
  clearPieces: {
    flexDirection: 'row',
    gap: GRID_GAP,
    marginTop: 14,
  },
  clearPiece: {
    flex: 1,
    height: 104,
  },
  clearPieceImage: {
    width: '100%',
    height: '100%',
  },
  clearScore: {
    fontFamily: fonts.bodySemiBold,
    fontSize: fontSizes.sm,
    marginTop: 14,
    textAlign: 'center',
  },
});

/**
 * The cut-out of each photo for a clear sticker: undefined while cutting,
 * then the cut-outs, or null when any piece couldn't be cut out (the card
 * falls back to photo tiles for all of them, so the row stays consistent).
 */
function useCutouts(urls: string[], enabled: boolean): string[] | null | undefined {
  const key = urls.join('|');
  const [result, setResult] = useState<{ key: string; cutouts: string[] | null } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    Promise.all(urls.map(garmentCutout)).then((cut) => {
      if (cancelled) return;
      setResult({ key, cutouts: cut.every((c): c is string => !!c) ? cut : null });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is urls' identity
  }, [key, enabled]);
  if (!enabled) return null;
  return result?.key === key ? result.cutouts : undefined;
}

const TodayOutfitShareCard = forwardRef<ViewRef, TodayOutfitShareCardProps>(
  ({ slots, score, isPersonalized, weather, tempScale, variant = 'poster' }, ref) => {
    const photos = slots.slice(0, 4);
    const clear = variant === 'clear';
    const cutouts = useCutouts(photos.map((s) => s.article.imageUrl ?? ''), clear);
    useSharePending(clear && cutouts === undefined);
    const { width, height } = tileSize(photos.length, variant);
    const temp = degreesIn(weather.Temperature.Imperial.Value, tempScale);
    // The phone's own locale, not a fixed US format.
    const dateLabel = new Date().toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });

    const scoreLabel = `${isPersonalized ? 'Your Score' : 'Outfit Score'}: ${score}${isPersonalized ? ' ★' : ''}`;

    const tiles = (
      <View style={cs.photoGrid}>
        {photos.map((slot, i) => (
          <View key={slot.article._id ?? i} style={[cs.photoTile, { width, height }]}>
            <Image
              source={{ uri: slot.article.imageUrl }}
              style={cs.photoImage}
              resizeMode='cover'
            />
          </View>
        ))}
      </View>
    );

    if (clear) {
      const shortDate = new Date().toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
      return (
        <ShareCardFrame ref={ref} variant='clear'>
          <View style={styles.clearTop}>
            <View>
              <Text style={[cs.eyebrow, { color: 'rgba(255,255,255,0.9)' }, CLEAR_TEXT_SHADOW]}>Today's Fit</Text>
              <Text style={[styles.clearTemp, CLEAR_TEXT_SHADOW]}>{temp}°</Text>
            </View>
            <View style={styles.clearSide}>
              <View style={frameStyles.clearMarkShadow}>
                <WeatherIconDisplay condition={weather.WeatherText} isDay={weather.IsDayTime} size='small' />
              </View>
              <Text style={[styles.clearSideText, CLEAR_TEXT_SHADOW]}>
                {humanizeConditionShort(weather.WeatherText)}
              </Text>
              <Text style={[styles.clearSideText, CLEAR_TEXT_SHADOW, { opacity: 0.9 }]}>{shortDate}</Text>
            </View>
          </View>

          {cutouts ? (
            <View style={styles.clearPieces}>
              {cutouts.map((uri, i) => (
                <View key={photos[i]?.article._id ?? i} style={[styles.clearPiece, frameStyles.clearMarkShadow]}>
                  <Image source={{ uri }} style={styles.clearPieceImage} resizeMode='contain' />
                </View>
              ))}
            </View>
          ) : tiles}

          <Text style={[styles.clearScore, { color: scoreColor(score) }, CLEAR_TEXT_SHADOW]}>{scoreLabel}</Text>
        </ShareCardFrame>
      );
    }

    return (
      <ShareCardFrame ref={ref} variant={variant}>
        <Text style={cs.eyebrow}>Today's Fit</Text>
        <Text style={cs.headline}>{dateLabel}</Text>

        <View style={cs.weatherChip}>
          <Text style={cs.weatherChipText}>
            {temp}° {humanizeConditionShort(weather.WeatherText)}
          </Text>
        </View>

        {tiles}

        <View style={[cs.scorePill, { borderColor: scoreColor(score) }]}>
          <Text style={[cs.scorePillText, { color: scoreColor(score) }]}>{scoreLabel}</Text>
        </View>
      </ShareCardFrame>
    );
  },
);

TodayOutfitShareCard.displayName = 'TodayOutfitShareCard';

export default TodayOutfitShareCard;
