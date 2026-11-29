/**
 * OjoLogo — the Ojo mark (two O's, gradient J bar, teardrop dots), hand-ported
 * from assets/images/logos/ojoLogo.svg. Ported rather than imported because the
 * project has no react-native-svg-transformer; this mirrors how WeatherIcons/*
 * carry their path data.
 *
 * Only the two O's change between the brand's dark- and light-surface marks
 * (the arc, gradient J, and dots are saturated brand color that read on
 * either), so that single fill is the `oColor` prop — default #fefefe for dark
 * surfaces; pass a dark ink for a light one.
 */

import { useId } from 'react';
import Svg, { Defs, LinearGradient, Stop, Path } from 'react-native-svg';
import {
  ARC_D,
  DOT_LEFT_D,
  DOT_RIGHT_D,
  J_BAR_D,
  J_EDGE_LEFT_D,
  J_EDGE_RIGHT_D,
  O_LEFT_D,
  O_RIGHT_D,
} from './ojoLogoPaths';


interface OjoLogoProps {
  /** Rendered square size in dp. */
  size?: number;
  /** Fill for the two O's. Defaults to the dark-surface white; pass a dark ink
   *  (e.g. '#111113') to render the mark on a light background. */
  oColor?: string;
}

const OjoLogo = ({ size = 36, oColor = '#fefefe' }: OjoLogoProps) => {
  // Gradient ids are effectively global in react-native-svg, and the logo can
  // mount twice at once (masthead + story card behind the share sheet).
  const gid = `ojoJ${useId().replace(/:/g, '')}`;

  return (
    <Svg width={size} height={size} viewBox='0 0 307.2 307.2'>
      <Defs>
        <LinearGradient
          id={gid}
          x1='-205.08'
          y1='1133.56'
          x2='-204.66'
          y2='1709.56'
          gradientTransform='translate(193.29 -166.43) scale(0.24)'
          gradientUnits='userSpaceOnUse'
        >
          <Stop offset='0' stopColor='#4feec3' />
          <Stop offset='0.41' stopColor='#4feec3' />
          <Stop offset='0.74' stopColor='#9ede55' />
          <Stop offset='1' stopColor='#65ba02' />
        </LinearGradient>
      </Defs>

      <Path d={ARC_D} fill='#47efb7' />
      <Path d={O_LEFT_D} fill={oColor} fillRule='evenodd' />
      <Path d={O_RIGHT_D} fill={oColor} fillRule='evenodd' />
      <Path d={J_BAR_D} fill={`url(#${gid})`} />
      <Path d={J_EDGE_RIGHT_D} fill='#4feec3' />
      <Path d={J_EDGE_LEFT_D} fill='#4feec3' />
      <Path d={DOT_LEFT_D} fill='#56b107' />
      <Path d={DOT_RIGHT_D} fill='#56b107' />
    </Svg>
  );
};

export default OjoLogo;
