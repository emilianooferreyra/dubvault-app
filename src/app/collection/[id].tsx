import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { Artwork } from '@/components/artwork';
import { ListFooter } from '@/components/list-footer';
import { MINI_PLAYER_SPACE } from '@/components/mini-player';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getCollection } from '@/lib/api';
import { clock, releaseLine } from '@/lib/format';
import { usePages } from '@/lib/use-pages';
import { usePlayer } from '@/player/player-context';

export default function CollectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const player = usePlayer();
  const page = usePages(id, (cursor) => getCollection(id, cursor));
  const summary = page.first?.summary;

  const playFrom = (index: number) => {
    if (!summary) return;
    player.playCollection(summary, page.items, index, page.cursor);
    router.push('/player');
  };

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: summary?.title ?? '' }} />
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.list}
        data={page.items}
        keyExtractor={(item) => item.id}
        onEndReached={page.more}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          summary ? (
            <View style={styles.header}>
              <Artwork url={summary.artwork_url} size={240} style={styles.cover} />
              <View style={styles.titleRow}>
                <View style={styles.titleText}>
                  <ThemedText type="subtitle" numberOfLines={2}>
                    {summary.title}
                  </ThemedText>
                  {summary.artist ? <ThemedText>{summary.artist}</ThemedText> : null}
                  <ThemedText type="small" themeColor="textSecondary">
                    {releaseLine(summary)}
                  </ThemedText>
                </View>
                <Pressable
                  onPress={() => playFrom(0)}
                  disabled={!page.items.length}
                  style={[styles.play, { backgroundColor: theme.text }]}>
                  <ThemedText type="smallBold" style={{ color: theme.background }}>
                    Play
                  </ThemedText>
                </Pressable>
              </View>
              {page.first?.detail.description ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {page.first.detail.description}
                </ThemedText>
              ) : null}
            </View>
          ) : undefined
        }
        renderItem={({ item, index }) => {
          const active = player.current?.id === item.id;
          return (
            <Pressable
              onPress={() => playFrom(index)}
              style={({ pressed }) => [
                styles.row,
                pressed && { backgroundColor: theme.backgroundElement },
              ]}>
              <Artwork url={item.artwork_url ?? summary?.artwork_url ?? null} size={52} />
              <View style={styles.rowText}>
                <ThemedText numberOfLines={1} style={active ? styles.active : undefined}>
                  {item.title}
                </ThemedText>
                {item.artist && item.artist !== summary?.artist ? (
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    {item.artist}
                  </ThemedText>
                ) : null}
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {clock(item.duration_ms / 1000)}
              </ThemedText>
            </Pressable>
          );
        }}
        ListFooterComponent={<ListFooter loading={page.loading} error={page.error} onRetry={page.retry} />}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { padding: Spacing.three, paddingBottom: MINI_PLAYER_SPACE + Spacing.four },
  header: { gap: Spacing.three, marginBottom: Spacing.three },
  cover: { alignSelf: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.three },
  titleText: { flex: 1 },
  play: { paddingVertical: Spacing.two, paddingHorizontal: Spacing.four, borderRadius: 999 },
  // Flat rows, no cards: the covers carry the list.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    marginHorizontal: -Spacing.two,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.two,
  },
  rowText: { flex: 1 },
  active: { fontWeight: 700 },
});
