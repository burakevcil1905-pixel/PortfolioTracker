import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AssetCategory, NewsArticle } from '../types';
import { theme } from '../theme/theme';
import { api } from '../services/api';
import { useResponsive } from '../hooks/useResponsive';
import { CATEGORIES, formatRelativeTime } from '../utils/format';

export const NewsScreen: React.FC = () => {
  const { contentMaxWidth, horizontalPadding } = useResponsive();
  const [onlyMine, setOnlyMine] = useState(true);
  const [category, setCategory] = useState<AssetCategory | 'all'>('all');
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadNews = useCallback(
    async (targetPage: number, replace: boolean, forceRefresh = false) => {
      try {
        const res = await api.getNews({
          page: targetPage,
          limit: 10,
          category,
          onlyMine,
          refresh: forceRefresh,
        });
        setHasMore(res.pagination.hasMore);
        setPage(targetPage);
        setArticles((prev) => (replace ? res.items : [...prev, ...res.items]));
      } catch (e) {
        console.warn('[NewsScreen] error:', e);
      } finally {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [category, onlyMine]
  );

  useEffect(() => {
    setLoading(true);
    void loadNews(1, true, false);
  }, [loadNews]);

  const renderArticle = ({ item }: { item: NewsArticle }) => {
    const sentimentMeta =
      item.sentiment === 'positive'
        ? { label: 'Pozitif Etki', bg: theme.colors.primarySoft, color: theme.colors.primary }
        : item.sentiment === 'negative'
        ? { label: 'Negatif Risk', bg: theme.colors.dangerSoft, color: theme.colors.danger }
        : { label: 'Nötr / İzle', bg: theme.colors.accentSoft, color: '#A5B4FC' };

    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => Linking.openURL(item.url).catch(() => {})}
        activeOpacity={0.8}
      >
        <View style={styles.metaRow}>
          <Text style={styles.source}>{item.source}</Text>
          <Text style={styles.dot}>•</Text>
          <Text style={styles.time}>{formatRelativeTime(item.publishedAt)}</Text>
          <View style={[styles.sentPill, { backgroundColor: sentimentMeta.bg }]}>
            <Text style={[styles.sentText, { color: sentimentMeta.color }]}>
              {sentimentMeta.label}
            </Text>
          </View>
        </View>

        <Text style={styles.headline}>{item.title}</Text>

        {/* AI Impact Insight Box */}
        <View style={styles.aiBox}>
          <Ionicons name="sparkles" size={13} color="#C4B5FD" style={{ marginTop: 2 }} />
          <Text style={styles.aiText}>{item.aiInsight}</Text>
        </View>

        <View style={styles.bottomRow}>
          <View style={styles.chipsRow}>
            {item.relatedSymbols.slice(0, 4).map((sym) => (
              <View key={sym} style={styles.chip}>
                <Text style={styles.chipText}>{sym.replace('.IS', '')}</Text>
              </View>
            ))}
          </View>
          <View style={styles.openRow}>
            <Text style={styles.openText}>Habere Git</Text>
            <Ionicons name="open-outline" size={13} color={theme.colors.textSecondary} />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={{ flex: 1, width: '100%', maxWidth: contentMaxWidth, alignSelf: 'center' }}>
      <View style={[styles.header, { paddingHorizontal: horizontalPadding }]}>
        <Text style={styles.title}>Global & Portföy Haberleri</Text>
        <Text style={styles.subtitle}>Varlıklarınıza göre AI ile etiketlenmiş güncel piyasa akışı</Text>
      </View>

      {/* Segmented Control */}
      <View style={styles.segment}>
        <TouchableOpacity
          style={[styles.segBtn, onlyMine && styles.segBtnActive]}
          onPress={() => setOnlyMine(true)}
        >
          <Text style={[styles.segText, onlyMine && styles.segTextActive]}>Varlıklarımla İlgili</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.segBtn, !onlyMine && styles.segBtnActive]}
          onPress={() => setOnlyMine(false)}
        >
          <Text style={[styles.segText, !onlyMine && styles.segTextActive]}>Tüm Global Piyasalar</Text>
        </TouchableOpacity>
      </View>

      {/* Category Filter */}
      <View style={{ marginBottom: 10 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catBar}>
          <TouchableOpacity
            style={[styles.catPill, category === 'all' && styles.catPillActive]}
            onPress={() => setCategory('all')}
          >
            <Text style={[styles.catText, category === 'all' && styles.catTextActive]}>Tümü</Text>
          </TouchableOpacity>
          {CATEGORIES.slice(0, 6).map((c) => (
            <TouchableOpacity
              key={c.key}
              style={[styles.catPill, category === c.key && styles.catPillActive]}
              onPress={() => setCategory(c.key)}
            >
              <Text style={[styles.catText, category === c.key && styles.catTextActive]}>
                {c.shortLabel}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {loading && articles.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : (
        <FlatList
          data={articles}
          keyExtractor={(item) => item.id}
          renderItem={renderArticle}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 28 }}
          onEndReached={() => {
            if (!loadingMore && hasMore) {
              setLoadingMore(true);
              void loadNews(page + 1, false, false);
            }
          }}
          onEndReachedThreshold={0.35}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadNews(1, true, true);
              }}
              tintColor={theme.colors.primary}
            />
          }
          ListFooterComponent={
            loadingMore ? <ActivityIndicator style={{ marginVertical: 16 }} color={theme.colors.primary} /> : undefined
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="newspaper-outline" size={38} color={theme.colors.textMuted} />
              <Text style={styles.emptyTitle}>Bu filtrede haber bulunamadı</Text>
              <TouchableOpacity onPress={() => setOnlyMine(false)}>
                <Text style={styles.emptyAction}>Tüm global haberleri göster</Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  title: {
    color: theme.colors.text,
    fontSize: 23,
    fontWeight: '800',
  },
  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  segment: {
    flexDirection: 'row',
    marginHorizontal: 16,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    padding: 4,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 11,
    alignItems: 'center',
  },
  segBtnActive: {
    backgroundColor: theme.colors.accent,
  },
  segText: {
    color: theme.colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  segTextActive: {
    color: '#FFFFFF',
  },
  catBar: {
    paddingHorizontal: 16,
    gap: 8,
  },
  catPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  catPillActive: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: theme.colors.primary,
  },
  catText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  catTextActive: {
    color: theme.colors.primary,
  },
  card: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    padding: 15,
    marginBottom: 11,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  source: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '700',
  },
  dot: {
    color: theme.colors.textMuted,
  },
  time: {
    color: theme.colors.textMuted,
    fontSize: 11,
    flex: 1,
  },
  sentPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  sentText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  headline: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 21,
    marginBottom: 10,
  },
  aiBox: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: 'rgba(99, 102, 241, 0.12)',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.25)',
    marginBottom: 10,
  },
  aiText: {
    color: '#CBD5E1',
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
  chip: {
    backgroundColor: theme.colors.cardElevated,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  chipText: {
    color: theme.colors.textSecondary,
    fontSize: 10.5,
    fontWeight: '700',
  },
  openRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  openText: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 48,
    gap: 10,
  },
  emptyTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  emptyAction: {
    color: theme.colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
});
