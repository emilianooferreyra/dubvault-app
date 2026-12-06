import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { Artwork } from '@/components/artwork';
import { ListFooter } from '@/components/list-footer';
import { MINI_PLAYER_SPACE } from '@/components/mini-player';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getLibrary, type LibrarySort } from '@/lib/api';
import { collectionLine } from '@/lib/format';
import { usePages } from '@/lib/use-pages';

const SORT_LABEL: Record<LibrarySort, string> = { recent: 'Recent', added: 'Recently added' };

export default function LibraryScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [sort, setSort] = useState<LibrarySort>('recent');
  const library = usePages(sort, (cursor) => getLibrary(sort, cursor));

  return (
    <ThemedView style={styles.container}>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.list}
        data={library.items}
        keyExtractor={(item) => item.collection.id}
        onEndReached={library.more}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <Pressable onPress={() => setSort(sort === 'recent' ? 'added' : 'recent')} style={styles.sort}>
            <ThemedText type="small" themeColor="textSecondary">
              Sort: {SORT_LABEL[sort]}
            </ThemedText>
          </Pressable>
        }
        renderItem={({ item: { collection } }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/collection/[id]', params: { id: collection.id } })}
            style={({ pressed }) => [
              styles.row,
              pressed && { backgroundColor: theme.backgroundElement },
            ]}>
            <Artwork url={collection.artwork_url} size={56} />
            <View style={styles.rowText}>
              <ThemedText numberOfLines={1}>{collection.title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {collectionLine(collection)}
              </ThemedText>
            </View>
          </Pressable>
        )}
        ListFooterComponent={<ListFooter loading={library.loading} error={library.error} onRetry={library.retry} />}
        ListEmptyComponent={
          library.loading || library.error ? undefined : (
            <ThemedText themeColor="textSecondary">Your library is empty.</ThemedText>
          )
        }
      />
    </ThemedView>
  );
}


const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { padding: Spacing.three, paddingBottom: MINI_PLAYER_SPACE + Spacing.four },
  sort: { paddingVertical: Spacing.two },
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
});
