import { forwardRef } from 'react';
import { Image, StyleSheet } from 'react-native';
import { View, Text } from '../primitives';
import { OutfitSlot } from '../../lib/outfit/types';
import { DailyForecast } from '../../types';
import { fmtDate } from '../../views/TripFit/shared';
import WeatherIconDisplay from '../WeatherIconDisplay/WeatherIconDisplay';
import ShareCardFrame from './ShareCardFrame';
import frameStyles, { CLEAR_TEXT_SHADOW, contentWidth, type ShareCardVariant } from './ShareCardFrame.styles';
import cs from './shareCardCommon.styles';
import ClearPieceRow from './ClearPieceRow';
import { fonts, fontSizes } from '../../theme/tokens';
import type { ViewRef } from '../../types/nativeRefs';
import { formatTempRange, type TempScale } from '../../lib/units';

interface TripFitShareCardProps {
  destination: string;
  day: DailyForecast;
  slots: OutfitSlot[];
  /** e.g. "Day 2 of 5" */
  dayLabel?: string;
  /** The user's temperature scale; the day's temps arrive in °F. */
  tempScale: TempScale;
  /** 'sticker' or 'clear' for a sticker Story; see ShareCardFrame. */
  variant?: ShareCardVariant;
}

const GRID_GAP = 8;

/** As in TodayOutfitShareCard: 2 per row on the poster, one row on a sticker. */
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
    gap: 10,
  },
  clearHeadline: {
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: 40,
    color: '#FFFFFF',
    marginTop: 2,
  },
  clearSide: {
    alignItems: 'flex-end',
    paddingBottom: 4,
  },
  clearSideText: {
    fontFamily: fonts.bodyMedium,
    fontSize: fontSizes.sm,
    color: '#FFFFFF',
  },
});

const TripFitShareCard = forwardRef<ViewRef, TripFitShareCardProps>(
  ({ destination, day, slots, dayLabel, tempScale, variant = 'poster' }, ref) => {
    const photos = slots.slice(0, 4);
    const { width, height } = tileSize(photos.length, variant);
    const temps = formatTempRange(day.minTempF, day.maxTempF, tempScale);

    if (variant === 'clear') {
      return (
        <ShareCardFrame variant='clear' ref={ref}>
          <View style={styles.clearTop}>
            <View style={{ flex: 1 }}>
              <Text style={[cs.eyebrow, { color: 'rgba(255,255,255,0.9)' }, CLEAR_TEXT_SHADOW]}>{dayLabel ?? 'TripFit'}</Text>
              <Text style={[styles.clearHeadline, CLEAR_TEXT_SHADOW]} numberOfLines={2}>{destination}</Text>
            </View>
            <View style={styles.clearSide}>
              <View style={frameStyles.clearMarkShadow}>
                {/* A forecast day has no time of day: show its weather in daylight. */}
                <WeatherIconDisplay condition={day.dayPhrase} isDay size='small' />
              </View>
              <Text style={[styles.clearSideText, CLEAR_TEXT_SHADOW]}>{temps}</Text>
              <Text style={[styles.clearSideText, CLEAR_TEXT_SHADOW, { opacity: 0.9 }]}>{fmtDate(day.date)}</Text>
            </View>
          </View>

          <ClearPieceRow slots={slots} />
        </ShareCardFrame>
      );
    }

    return (
      <ShareCardFrame gradientColors={['#1E293B', '#334155', '#0F172A']} variant={variant} ref={ref}>
        <Text style={cs.eyebrow}>{dayLabel ?? 'TripFit'}</Text>
        <Text style={cs.headline}>{destination}</Text>
        <Text style={cs.subline}>{fmtDate(day.date)}</Text>

        <View style={cs.weatherChip}>
          <Text style={cs.weatherChipText}>{temps}</Text>
        </View>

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
      </ShareCardFrame>
    );
  },
);

TripFitShareCard.displayName = 'TripFitShareCard';

export default TripFitShareCard;
