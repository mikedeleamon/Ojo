/**
 * ClearPieceRow — the outfit pieces on a clear sticker (ShareCardFrame variant
 * 'clear'), shared by TodayOutfitShareCard and TripFitShareCard.
 *
 * Each closet photo is cut out of its background at share time
 * (lib/share/garmentCutouts) so the pieces float on the story. Until every cut
 * is done the row reports pending, and the share sheet holds its buttons. If
 * any piece can't be cut out (no Vision on this phone, no confident subject, a
 * dropped download) the whole row falls back to rounded photo tiles, so it
 * never mixes the two looks.
 */

import { useEffect, useState } from 'react';
import { Image, StyleSheet } from 'react-native';
import { View } from '../primitives';
import type { OutfitSlot } from '../../lib/outfit/types';
import { garmentCutout } from '../../lib/share/garmentCutouts';
import frameStyles, { contentWidth } from './ShareCardFrame.styles';
import cs from './shareCardCommon.styles';
import { useSharePending } from './sharePending';

const GRID_GAP = 8;

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: GRID_GAP,
    marginTop: 14,
  },
  piece: {
    flex: 1,
    height: 104,
  },
  pieceImage: {
    width: '100%',
    height: '100%',
  },
  tileRow: {
    flexDirection: 'row',
    gap: GRID_GAP,
    marginTop: 14,
  },
});

/** Undefined while cutting, then the cut-outs, or null when any piece couldn't be cut out. */
function useCutouts(urls: string[]): string[] | null | undefined {
  const key = urls.join('|');
  const [result, setResult] = useState<{ key: string; cutouts: string[] | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    Promise.all(urls.map(garmentCutout)).then((cut) => {
      if (cancelled) return;
      setResult({ key, cutouts: cut.every((c): c is string => !!c) ? cut : null });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is urls' identity
  }, [key]);
  return result?.key === key ? result.cutouts : undefined;
}

const ClearPieceRow = ({ slots }: { slots: OutfitSlot[] }) => {
  const photos = slots.slice(0, 4);
  const cutouts = useCutouts(photos.map((s) => s.article.imageUrl ?? ''));
  useSharePending(cutouts === undefined);

  if (cutouts) {
    return (
      <View style={styles.row}>
        {cutouts.map((uri, i) => (
          <View key={photos[i]?.article._id ?? i} style={[styles.piece, frameStyles.clearMarkShadow]}>
            <Image source={{ uri }} style={styles.pieceImage} resizeMode='contain' />
          </View>
        ))}
      </View>
    );
  }

  const perRow = Math.max(1, photos.length);
  const width = Math.floor((contentWidth('clear') - GRID_GAP * (perRow - 1)) / perRow);
  return (
    <View style={styles.tileRow}>
      {photos.map((slot, i) => (
        <View key={slot.article._id ?? i} style={[cs.photoTile, { width, height: width * 1.15 }]}>
          <Image source={{ uri: slot.article.imageUrl }} style={cs.photoImage} resizeMode='cover' />
        </View>
      ))}
    </View>
  );
};

export default ClearPieceRow;
