import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

// The "..." at the end of a list: a spinner while the next page loads, or the
// error with a way to try again.
export function ListFooter({ loading, error, onRetry }: { loading: boolean; error: string | null; onRetry: () => void }) {
  if (loading) return <ActivityIndicator style={styles.footer} />;
  if (!error) return null;
  return (
    <Pressable onPress={onRetry} style={styles.footer}>
      <ThemedText type="small" themeColor="textSecondary">
        {error} · Tap to retry
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  footer: { padding: Spacing.four, alignItems: 'center' },
});
