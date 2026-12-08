/**
 * StoryVideoBackground — plays the person's own clip, muted and looping,
 * behind the sticker in the share sheet's preview. A web view stands in for a
 * video player because the shipped binary has none; storyBackground.ts writes
 * the page it loads next to the clip.
 */

import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

interface StoryVideoBackgroundProps {
  previewUri: string;
  readAccessUri: string;
}

// The web view wraps itself in a flex:1 box; pin that box over the whole
// story so it sits behind the sticker instead of pushing it down.
const StoryVideoBackground = ({ previewUri, readAccessUri }: StoryVideoBackgroundProps) => (
  <View style={styles.fill} pointerEvents='none'>
    <WebView
      source={{ uri: previewUri }}
      allowingReadAccessToURL={readAccessUri}
      allowFileAccess
      originWhitelist={['*']}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      scrollEnabled={false}
      bounces={false}
      opaque={false}
      style={styles.web}
      containerStyle={styles.web}
    />
  </View>
);

const styles = StyleSheet.create({
  fill: StyleSheet.absoluteFill,
  web: { flex: 1, backgroundColor: 'transparent' },
});

export default StoryVideoBackground;
