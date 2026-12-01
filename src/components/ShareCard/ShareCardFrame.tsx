/**
 * ShareCardFrame — the one branded shell every Instagram-Story share template
 * renders inside (TodayOutfitShareCard, TripFitShareCard,
 * WeatherForecastShareCard). Fixes the 9:16 size, keeps content out of
 * Instagram's own chrome (profile chip / reply bar), and stamps the Ojo
 * footer, so "what a shared Ojo card looks like" only has one definition.
 * The 'sticker' variant is the same card as a rounded sticker, laid over a
 * video loop or Instagram's own gradient (ShareToInstagramSheet); 'clear' is
 * that sticker with no panel, for laying over a photo the way activity apps do.
 *
 * Deliberately ignores the user's in-app light/dark theme — a shared card is
 * public-facing brand surface, not a personal settings reflection, so it
 * always renders on the dark gradient regardless of ThemeContext.
 */

import { forwardRef } from 'react';
import { Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { View, Text } from '../primitives';
import OjoLogo from '../OjoLogo';
import styles, { CLEAR_TEXT_SHADOW, STICKER_LOGO, type ShareCardVariant } from './ShareCardFrame.styles';
import type { ViewRef } from '../../types/nativeRefs';

interface ShareCardFrameProps {
  /** Top→bottom gradient stops. Defaults to Ojo's standard dark brand gradient. */
  gradientColors?: readonly [string, string, ...string[]];
  /** 'sticker' and 'clear' drop the 9:16 size and gradient: Instagram draws the background. */
  variant?: ShareCardVariant;
  children: React.ReactNode;
}

const BRAND_GRADIENT = ['#0F172A', '#1E293B', '#0F172A'] as const;

const Footer = ({ style, variant }: { style?: object; variant: ShareCardVariant }) => (
  <View style={[styles.footer, style]}>
    <Text style={[styles.footerText, variant === 'clear' && CLEAR_TEXT_SHADOW]}>Styled by</Text>
    {variant === 'poster'
      ? <OjoLogo size={24} />
      : (
        <View style={variant === 'clear' ? styles.clearMarkShadow : undefined}>
          <Image source={STICKER_LOGO} style={styles.stickerLogo} accessibilityLabel='Ojo' />
        </View>
      )}
  </View>
);

const ShareCardFrame = forwardRef<ViewRef, ShareCardFrameProps>(
  ({ gradientColors, variant = 'poster', children }, ref) => variant !== 'poster' ? (
    <View ref={ref} style={variant === 'clear' ? styles.clear : styles.sticker} collapsable={false}>
      {children}
      <Footer style={variant === 'clear' ? styles.clearFooter : styles.stickerFooter} variant={variant} />
    </View>
  ) : (
    <View ref={ref} style={styles.frame} collapsable={false}>
      <LinearGradient
        colors={gradientColors ?? BRAND_GRADIENT}
        style={styles.gradient}
      />
      <View style={styles.safeArea}>
        <View style={styles.content}>{children}</View>
        <Footer variant='poster' />
      </View>
    </View>
  ),
);

ShareCardFrame.displayName = 'ShareCardFrame';

export default ShareCardFrame;
