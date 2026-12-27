import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Modal,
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
import { AssetCategory, PriceQuote, SearchSymbolResult, WatchlistItem } from '../types';
import { theme } from '../theme/theme';
import { api } from '../services/api';
import { usePortfolio } from '../context/PortfolioContext';
import { useResponsive } from '../hooks/useResponsive';
import { CATEGORIES, formatMoney, formatPercent, formatRelativeTime, getCategoryInfo } from '../utils/format';

const LIVE_CATEGORIES = CATEGORIES.filter((c) => !c.isManual);

interface WatchlistRowProps {
  item: WatchlistItem;
  liveQuote?: PriceQuote;
  onRemove: (id: string) => void;
}

const WatchlistRow: React.FC<WatchlistRowProps> = React.memo(({ item, liveQuote, onRemove }) => {
  const cat = getCategoryInfo(item.category);
  const price = liveQuote?.price ?? item.price;
  const pct = liveQuote?.changePercent24h ?? item.changePercent24h;
  const change24h = liveQuote?.change24h ?? item.change24h;
  const high24h = liveQuote?.high24h ?? item.high24h;
  const low24h = liveQuote?.low24h ?? item.low24h;
  const source = liveQuote?.source ?? item.source;
  const isUp = pct >= 0;

  // Subtle flash animation whenever a fresh WebSocket tick changes the price
  const prevPriceRef = useRef(price);
  const flashAnim = useRef(new Animated.Value(0)).current;
  const [flashDir, setFlashDir] = useState<'up' | 'down' | null>(null);

  useEffect(() => {
    if (prevPriceRef.current > 0 && Math.abs(price - prevPriceRef.current) > 1e-6) {
      setFlashDir(price > prevPriceRef.current ? 'up' : 'down');
      flashAnim.setValue(1);
      Animated.timing(flashAnim, {
        toValue: 0,
        duration: 850,
        useNativeDriver: false,
      }).start();
    }
    prevPriceRef.current = price;
  }, [price, flashAnim]);

  const flashBg = flashAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [
      theme.colors.card,
      flashDir === 'up' ? 'rgba(16, 185, 129, 0.22)' : 'rgba(244, 63, 94, 0.22)',
    ],
  });

  // Position within 24h High/Low range (0..100%)
  const hasRange = typeof high24h === 'number' && typeof low24h === 'number' && high24h > low24h;
  const rangePct = hasRange
    ? Math.max(0, Math.min(100, ((price - low24h!) / (high24h! - low24h!)) * 100))
    : null;

  const sourceLabel =
    source === 'binance'
      ? 'BINANCE'
      : source === 'yahoo'
      ? 'YAHOO'
      : source === 'computed'
      ? 'CANLI HESAPLAMA'
      : 'CANLI';

  return (
    <Animated.View style={[styles.card, { backgroundColor: flashBg }]}>
      <View style={styles.cardTop}>
        <View style={[styles.iconBox, { backgroundColor: `${cat.color}22`, borderColor: `${cat.color}44` }]}>
          <Ionicons name={cat.icon as keyof typeof Ionicons.glyphMap} size={19} color={cat.color} />
        </View>

        <View style={{ flex: 1, marginRight: 8 }}>
          <View style={styles.symRow}>
            <Text style={styles.symText}>{item.symbol.replace('.IS', '')}</Text>
            <View style={styles.srcPill}>
              <View style={styles.srcDot} />
              <Text style={styles.srcText}>{sourceLabel}</Text>
            </View>
          </View>
          <Text style={styles.nameText} numberOfLines={1}>
            {item.name}
            {item.exchange ? ` • ${item.exchange}` : ''}
          </Text>
        </View>

        <View style={{ alignItems: 'flex-end', marginRight: 10 }}>
          <Text style={styles.priceText}>
            {formatMoney(price, item.currency, { decimals: price >= 100 ? 2 : price >= 1 ? 2 : 4 })}
          </Text>
          <View style={styles.changeRow}>
            <View
              style={[
                styles.pctPill,
                { backgroundColor: isUp ? theme.colors.primarySoft : theme.colors.dangerSoft },
              ]}
            >
              <Ionicons
                name={isUp ? 'caret-up' : 'caret-down'}
                size={11}
                color={isUp ? theme.colors.primary : theme.colors.danger}
              />
              <Text style={[styles.pctText, { color: isUp ? theme.colors.primary : theme.colors.danger }]}>
                {formatPercent(pct)}
              </Text>
            </View>
            {Math.abs(change24h) > 0 && (
              <Text style={styles.absChange}>
                {change24h >= 0 ? '+' : ''}
                {change24h.toLocaleString('tr-TR', { maximumFractionDigits: 2 })}
              </Text>
            )}
          </View>
        </View>

        <TouchableOpacity
          style={styles.removeBtn}
          onPress={() => onRemove(item.id)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="close" size={16} color={theme.colors.textMuted} />
        </TouchableOpacity>
      </View>

      {/* 24h High / Low Range Indicator */}
      {hasRange && rangePct !== null && (
        <View style={styles.rangeWrap}>
          <Text style={styles.rangeBound}>
            24s D: {formatMoney(low24h!, item.currency, { decimals: low24h! >= 100 ? 1 : 2 })}
          </Text>
          <View style={styles.rangeTrack}>
            <View style={[styles.rangeFill, { width: `${rangePct}%`, backgroundColor: cat.color }]} />
            <View style={[styles.rangeKnob, { left: `${rangePct}%`, borderColor: cat.color }]} />
          </View>
          <Text style={styles.rangeBound}>
            Y: {formatMoney(high24h!, item.currency, { decimals: high24h! >= 100 ? 1 : 2 })}
          </Text>
        </View>
      )}
    </Animated.View>
  );
});

export const WatchlistScreen: React.FC = () => {
  const { liveQuotes, wsConnected, lastSyncAt } = usePortfolio();
  const { contentMaxWidth, horizontalPadding, isMobile } = useResponsive();

  const [category, setCategory] = useState<AssetCategory | 'all'>('all');
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Add-to-watchlist Modal state
  const [addOpen, setAddOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCat, setSearchCat] = useState<AssetCategory | undefined>(undefined);
  const [searchResults, setSearchResults] = useState<SearchSymbolResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [addingSym, setAddingSym] = useState<string | null>(null);

  const loadWatchlist = useCallback(
    async (forceRefresh = false) => {
      try {
        const res = await api.getWatchlist({ category, refresh: forceRefresh });
        setItems(res.items);
      } catch (e) {
        console.warn('[WatchlistScreen] load error:', e);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [category]
  );

  useEffect(() => {
    setLoading(true);
    void loadWatchlist(false);
  }, [loadWatchlist]);

  // Debounced live symbol search in Add modal
  useEffect(() => {
    if (!addOpen) return;
    const t = setTimeout(() => {
      setSearching(true);
      api
        .searchSymbols(searchQuery, searchCat)
        .then((res) => setSearchResults(res.results))
        .catch(() => setSearchResults([]))
        .finally(() => setSearching(false));
    }, 250);
    return () => clearTimeout(t);
  }, [searchQuery, searchCat, addOpen]);

  const handleAddSymbol = async (item: SearchSymbolResult) => {
    setAddingSym(item.symbol);
    try {
      await api.addToWatchlist({
        symbol: item.symbol,
        name: item.name,
        category: item.category,
        currency: item.currency,
        exchange: item.exchange,
      });
      await loadWatchlist(false);
    } finally {
      setAddingSym(null);
    }
  };

  const handleAddCustomQuery = async () => {
    const clean = searchQuery.trim().toUpperCase();
    if (!clean) return;
    await handleAddSymbol({
      symbol: clean,
      name: clean,
      category: searchCat || (clean.endsWith('.IS') ? 'stock' : 'stock'),
      currency: clean.endsWith('.IS') ? 'TRY' : 'USD',
      exchange: 'Özel',
    });
    setSearchQuery('');
  };

  const handleRemove = useCallback(async (id: string) => {
    setItems((prev) => prev.filter((x) => x.id !== id));
    try {
      await api.removeFromWatchlist(id);
    } catch {
      void loadWatchlist(false);
    }
  }, [loadWatchlist]);

  const watchedSymbolSet = new Set(items.map((i) => i.symbol.toUpperCase()));

  const renderItem = useCallback(
    ({ item }: { item: WatchlistItem }) => (
      <WatchlistRow
        item={item}
        liveQuote={liveQuotes[item.symbol.toUpperCase()]}
        onRemove={handleRemove}
      />
    ),
    [liveQuotes, handleRemove]
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={{ flex: 1, width: '100%', maxWidth: contentMaxWidth, alignSelf: 'center' }}>
      {/* Header */}
      <View style={[styles.header, { paddingHorizontal: horizontalPadding }]}>
        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>Canlı İzleme</Text>
            <View style={styles.livePill}>
              <View
                style={[
                  styles.liveDot,
                  { backgroundColor: wsConnected ? theme.colors.primary : theme.colors.gold },
                ]}
              />
              <Text style={styles.livePillText}>
                {wsConnected ? 'ANLIK' : 'SENKRON'}
              </Text>
            </View>
          </View>
          <Text style={styles.subtitle}>
            {items.length} varlık anlık izleniyor
            {lastSyncAt ? ` • Son akım: ${formatRelativeTime(lastSyncAt)}` : ''}
          </Text>
        </View>

        <TouchableOpacity style={styles.addHeaderBtn} onPress={() => setAddOpen(true)} activeOpacity={0.8}>
          <Ionicons name="add" size={19} color="#062016" />
          <Text style={styles.addHeaderText}>Takip Ekle</Text>
        </TouchableOpacity>
      </View>

      {/* Category Filter Bar */}
      <View style={{ marginBottom: 12 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterBar}>
          <TouchableOpacity
            style={[styles.filterPill, category === 'all' && styles.filterPillActive]}
            onPress={() => setCategory('all')}
          >
            <Text style={[styles.filterText, category === 'all' && styles.filterTextActive]}>Tümü</Text>
          </TouchableOpacity>
          {LIVE_CATEGORIES.map((c) => {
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

      {/* Virtualized Live Ticker List */}
      {loading && items.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 28 }}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
          removeClippedSubviews={Platform.OS !== 'web'}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadWatchlist(true);
              }}
              tintColor={theme.colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="pulse-outline" size={42} color={theme.colors.textMuted} />
              <Text style={styles.emptyTitle}>Takip listenizde bu kategoride varlık yok</Text>
              <TouchableOpacity style={styles.emptyBtn} onPress={() => setAddOpen(true)}>
                <Text style={styles.emptyBtnText}>+ Canlı Varlık Ekle</Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {/* Search & Add Ticker Modal */}
      <Modal visible={addOpen} animationType="slide" transparent onRequestClose={() => setAddOpen(false)}>
        <View style={[styles.modalOverlay, !isMobile && { justifyContent: 'center', padding: 20 }]}>
          <View
            style={[
              styles.modalSheet,
              !isMobile && { maxWidth: 520, width: '100%', alignSelf: 'center', borderRadius: 24 },
            ]}
          >
            <View style={styles.handle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Canlı Takibe Varlık Ekle</Text>
              <TouchableOpacity onPress={() => setAddOpen(false)} style={styles.closeBtn}>
                <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.searchWrap}>
              <Ionicons name="search" size={17} color={theme.colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="BIST (GARAN.IS), ABD (MSFT), Kripto (AVAX), Altın, Döviz..."
                placeholderTextColor={theme.colors.textMuted}
                autoFocus={false}
              />
              {searching && <ActivityIndicator size="small" color={theme.colors.primary} />}
            </View>

            {/* Quick Category Filter inside Modal */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 40, marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <TouchableOpacity
                  style={[styles.miniPill, !searchCat && styles.miniPillActive]}
                  onPress={() => setSearchCat(undefined)}
                >
                  <Text style={[styles.miniPillText, !searchCat && { color: theme.colors.primary }]}>Tümü</Text>
                </TouchableOpacity>
                {LIVE_CATEGORIES.map((c) => (
                  <TouchableOpacity
                    key={c.key}
                    style={[styles.miniPill, searchCat === c.key && styles.miniPillActive]}
                    onPress={() => setSearchCat(c.key)}
                  >
                    <Text style={[styles.miniPillText, searchCat === c.key && { color: theme.colors.primary }]}>
                      {c.shortLabel}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 380 }}>
              {searchResults.map((res) => {
                const alreadyAdded = watchedSymbolSet.has(res.symbol.toUpperCase());
                const cat = getCategoryInfo(res.category);
                const isBusy = addingSym === res.symbol;
                return (
                  <View key={res.symbol} style={styles.searchRow}>
                    <View style={[styles.searchIcon, { backgroundColor: `${cat.color}22` }]}>
                      <Ionicons name={cat.icon as keyof typeof Ionicons.glyphMap} size={16} color={cat.color} />
                    </View>
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <Text style={styles.searchSym}>
                        {res.symbol} <Text style={styles.searchExch}>• {res.exchange || cat.shortLabel}</Text>
                      </Text>
                      <Text style={styles.searchName} numberOfLines={1}>
                        {res.name}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.pickBtn,
                        alreadyAdded && styles.pickBtnDone,
                      ]}
                      disabled={alreadyAdded || isBusy}
                      onPress={() => void handleAddSymbol(res)}
                    >
                      {isBusy ? (
                        <ActivityIndicator size="small" color="#062016" />
                      ) : (
                        <Text style={[styles.pickBtnText, alreadyAdded && { color: theme.colors.primary }]}>
                          {alreadyAdded ? 'Takipte ✓' : '+ Ekle'}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                );
              })}

              {searchQuery.trim().length >= 2 && searchResults.length === 0 && !searching && (
                <TouchableOpacity style={styles.customAddBtn} onPress={() => void handleAddCustomQuery()}>
                  <Ionicons name="add-circle-outline" size={18} color={theme.colors.primary} />
                  <Text style={styles.customAddText}>
                    &quot;{searchQuery.trim().toUpperCase()}&quot; sembolünü doğrudan canlı takibe ekle
                  </Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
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
    gap: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: theme.colors.text,
    fontSize: 22,
    fontWeight: '800',
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.full,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  livePillText: {
    color: theme.colors.primary,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
  },
  addHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.full,
  },
  addHeaderText: {
    color: '#062016',
    fontSize: 12.5,
    fontWeight: '800',
  },
  filterBar: {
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
  card: {
    borderRadius: theme.radius.md,
    padding: 13,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  symRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  symText: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  srcPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  srcDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: theme.colors.primary,
  },
  srcText: {
    color: theme.colors.textMuted,
    fontSize: 8.5,
    fontWeight: '800',
  },
  nameText: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
  },
  priceText: {
    color: theme.colors.text,
    fontSize: 15.5,
    fontWeight: '800',
  },
  changeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  pctPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  pctText: {
    fontSize: 11,
    fontWeight: '800',
  },
  absChange: {
    color: theme.colors.textMuted,
    fontSize: 10.5,
    fontWeight: '600',
  },
  removeBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.05)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rangeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  rangeBound: {
    color: theme.colors.textMuted,
    fontSize: 10,
    fontWeight: '600',
  },
  rangeTrack: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.08)',
    position: 'relative',
    justifyContent: 'center',
  },
  rangeFill: {
    height: '100%',
    borderRadius: 2,
    opacity: 0.65,
  },
  rangeKnob: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.text,
    borderWidth: 1.5,
    marginLeft: -4,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 54,
    gap: 10,
  },
  emptyTitle: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  emptyBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: theme.radius.full,
  },
  emptyBtnText: {
    color: '#062016',
    fontWeight: '800',
    fontSize: 13,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: theme.colors.bgSecondary,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
    maxHeight: '85%',
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignSelf: 'center',
    marginBottom: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.cardElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 8,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    color: theme.colors.text,
    height: 44,
    fontSize: 13.5,
  },
  miniPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  miniPillActive: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: theme.colors.primary,
  },
  miniPillText: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '700',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 11,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  searchSym: {
    color: theme.colors.text,
    fontSize: 13.5,
    fontWeight: '800',
  },
  searchExch: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  searchName: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
  },
  pickBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  pickBtnDone: {
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
  },
  pickBtnText: {
    color: '#062016',
    fontSize: 12,
    fontWeight: '800',
  },
  customAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 14,
    borderRadius: 12,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    marginTop: 8,
  },
  customAddText: {
    color: theme.colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
});
