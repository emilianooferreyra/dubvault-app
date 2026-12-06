import { Image } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

// Collection cover; an empty rounded square while there is none, as in the design.
export function Artwork({ url, size, style }: { url: string | null; size: number; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const box = { width: size, height: size, borderRadius: Math.max(6, size * 0.06) };
  return (
    <View style={[box, styles.box, { backgroundColor: theme.backgroundSelected }, style]}>
      {url ? <Image source={url} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
});
