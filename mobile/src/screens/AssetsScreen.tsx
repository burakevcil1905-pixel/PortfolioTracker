import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AssetCategory, AssetsSummary, EnrichedAsset } from '../types';
import { theme } from '../theme/theme';
import { api } from '../services/api';
import { usePortfolio } from '../context/PortfolioContext';
import { useResponsive } from '../hooks/useResponsive';
import { CATEGORIES, formatMoney } from '../utils/format';
import { AssetRow } from '../components/AssetRow';
import { AddAssetModal } from '../components/AddAssetModal';
import { AssetDetailModal } from '../components/AssetDetailModal';

const PAGE_LIMIT = 10;

const SORT_OPTIONS = [
  { key: 'value_desc', label: 'En Değerli' },
  { key: 'pnl_desc', label: 'En Kârlı' },
  { key: 'change_desc', label: 'Günlük %' },
  { key: 'name_asc', label: 'A-Z' },
];

export const AssetsScreen: React.FC = () => {
  const { currency, privacyMode, liveQuotes, portfolioVersion, notifyPortfolioChanged } =
    usePortfolio();
  const { contentMaxWidth, horizontalPadding } = useResponsive();

  const [category, setCategory] = useState<AssetCategory | 'all'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sort, setSort] = useState('value_desc');

  const [items, setItems] = useState<EnrichedAsset[]>([]);
  const [summary, setSummary] = useState<AssetsSummary | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [totalFiltered, setTotalFiltered] = useState(0);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<EnrichedAsset | null>(null);

  // Debounce search input (300ms) to avoid hammering backend on every keystroke
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchPage = useCallback(
    async (targetPage: number, replace: boolean, forceRefresh = false) => {
      try {
        const res = await api.getAssets({
          currency,
          page: targetPage,
          limit: PAGE_LIMIT,
          category,
          search: debouncedSearch,
          sort,
          refresh: forceRefresh,
        });
        setSummary(res.summary);
        setHasMore(res.pagination.hasMore);
        setTotalFiltered(res.pagination.total);
        setPage(targetPage);
        setItems((prev) => (replace ? res.items : [...prev, ...res.items]));
      } catch (err) {
        console.warn('[AssetsScreen] fetch error:', err);
      } finally {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [currency, category, debouncedSearch, sort]
  );

  useEffect(() => {
    setLoading(true);
    void fetchPage(1, true, false);
  }, [fetchPage, portfolioVersion]);

  const handleLoadMore = () => {
    if (loading || loadingMore || !hasMore) return;
    setLoadingMore(true);
    void fetchPage(page + 1, false, false);
  };

  const handleRefresh = () => {
    setRefreshing(true);
    void fetchPage(1, true, true);
  };

  const renderItem = useCallback(
    ({ item }: { item: EnrichedAsset }) => (
      <AssetRow
        asset={item}
        liveQuote={liveQuotes[item.symbol.toUpperCase()]}
        currency={currency}
        privacyMode={privacyMode}
        onPress={setSelectedAsset}
      />
    ),
    [liveQuotes, currency, privacyMode]
  );

  const keyExtractor = useCallback((item: EnrichedAsset) => item.id, []);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={{ flex: 1, width: '100%', maxWidth: contentMaxWidth, alignSelf: 'center' }}>
      <View style={[styles.header, { paddingHorizontal: horizontalPadding }]}>
        <View>
          <Text style={styles.title}>Varlıklarım</Text>
          <Text style={styles.subtitle}>
            {totalFiltered} varlık • Toplam{' '}
            {formatMoney(summary?.totalValue ?? 0, currency, { hide: privacyMode, decimals: 0 })}
          </Text>
        </View>
        <TouchableOpacity style={styles.addSmallBtn} onPress={() => setAddVisible(true)}>
          <Ionicons name="add" size={20} color="#062016" />
          <Text style={styles.addSmallText}>Ekle</Text>
        </TouchableOpacity>
      </View>

      {/* Search Bar */}
      <View style={styles.searchWrap}>
        <Ionicons name="search" size={17} color={theme.colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          value={searchInput}
          onChangeText={setSearchInput}
          placeholder="Hisse, kripto, altın, ev, araç ara..."
          placeholderTextColor={theme.colors.textMuted}
        />
        {searchInput.length > 0 && (
          <TouchableOpacity onPress={() => setSearchInput('')}>
            <Ionicons name="close-circle" size={17} color={theme.colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {/* Category Filter Pills */}
      <View style={{ marginBottom: 10 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          <TouchableOpacity
            style={[styles.filterPill, category === 'all' && styles.filterPillActive]}
            onPress={() => setCategory('all')}
          >
            <Text style={[styles.filterText, category === 'all' && styles.filterTextActive]}>Tümü</Text>
          </TouchableOpacity>
          {CATEGORIES.map((c) => {
            const active = category === c.key;
            return (
              <TouchableOpacity
                key={c.key}
                style={[
                  styles.filterPill,
                  active && { backgroundColor: `${c.color}25`, borderColor: c.color },
                ]}
                onPress={() => setCategory(c.key)}
              >
                <Ionicons
                  name={c.icon as keyof typeof Ionicons.glyphMap}
                  size={13}
                  color={active ? c.color : theme.colors.textMuted}
                />
                <Text style={[styles.filterText, active && { color: theme.colors.text }]}>
                  {c.shortLabel}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Sort Bar */}
      <View style={styles.sortRow}>
        <Text style={styles.sortLabel}>Sırala:</Text>
        {SORT_OPTIONS.map((opt) => (
          <TouchableOpacity
            key={opt.key}
            style={[styles.sortChip, sort === opt.key && styles.sortChipActive]}
            onPress={() => setSort(opt.key)}
          >
            <Text style={[styles.sortText, sort === opt.key && styles.sortTextActive]}>
              {opt.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Virtualized Paginated List */}
      {loading && items.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          initialNumToRender={10}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews={Platform.OS !== 'web'}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.35}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={theme.colors.primary}
            />
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={{ paddingVertical: 16 }}>
                <ActivityIndicator color={theme.colors.primary} />
              </View>
            ) : hasMore ? (
              <TouchableOpacity style={styles.loadMoreBtn} onPress={handleLoadMore}>
                <Text style={styles.loadMoreText}>Daha Fazla Varlık Yükle</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.endText}>
                {items.length > 0 ? `Tüm ${totalFiltered} varlık listelendi • Canlı senkron` : ''}
              </Text>
            )
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="wallet-outline" size={40} color={theme.colors.textMuted} />
              <Text style={styles.emptyTitle}>Bu filtrede varlık bulunamadı</Text>
              <Text style={styles.emptySub}>Yeni bir hisse, kripto, altın, ev veya araç ekleyebilirsiniz.</Text>
            </View>
          }
        />
      )}

      <AddAssetModal
        visible={addVisible}
        onClose={() => setAddVisible(false)}
        onCreated={notifyPortfolioChanged}
      />

      <AssetDetailModal
        asset={selectedAsset}
        currency={currency}
        privacyMode={privacyMode}
        onClose={() => setSelectedAsset(null)}
        onUpdated={notifyPortfolioChanged}
      />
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  addSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: theme.radius.full,
  },
  addSmallText: {
    color: '#062016',
    fontSize: 13,
    fontWeight: '800',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    marginHorizontal: 16,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 8,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    color: theme.colors.text,
    height: 42,
    fontSize: 13.5,
  },
  filterRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  filterPillActive: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: theme.colors.primary,
  },
  filterText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  filterTextActive: {
    color: theme.colors.primary,
  },
  sortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 6,
    marginBottom: 10,
  },
  sortLabel: {
    color: theme.colors.textMuted,
    fontSize: 11.5,
    fontWeight: '600',
  },
  sortChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'transparent',
  },
  sortChipActive: {
    backgroundColor: theme.colors.cardElevated,
  },
  sortText: {
    color: theme.colors.textMuted,
    fontSize: 11.5,
    fontWeight: '600',
  },
  sortTextActive: {
    color: theme.colors.text,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 28,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreBtn: {
    alignItems: 'center',
    paddingVertical: 12,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginTop: 4,
  },
  loadMoreText: {
    color: theme.colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  endText: {
    textAlign: 'center',
    color: theme.colors.textMuted,
    fontSize: 11.5,
    paddingVertical: 14,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 50,
    gap: 8,
  },
  emptyTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  emptySub: {
    color: theme.colors.textMuted,
    fontSize: 12.5,
    textAlign: 'center',
  },
});
