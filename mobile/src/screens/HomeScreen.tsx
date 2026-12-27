import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { AIBriefing, AssetsSummary, EnrichedAsset } from '../types';
import { theme } from '../theme/theme';
import { api } from '../services/api';
import { usePortfolio } from '../context/PortfolioContext';
import { useAuth } from '../context/AuthContext';
import { useResponsive } from '../hooks/useResponsive';
import { NetWorthCard } from '../components/NetWorthCard';
import { AIBriefingCard } from '../components/AIBriefingCard';
import { AddAssetModal } from '../components/AddAssetModal';
import { AssetDetailModal } from '../components/AssetDetailModal';
import { formatMoney, formatPercent, getCategoryInfo } from '../utils/format';

export const HomeScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { isDesktop, contentMaxWidth, horizontalPadding } = useResponsive();
  const {
    currency,
    setCurrency,
    privacyMode,
    togglePrivacyMode,
    liveQuotes,
    fxRates,
    wsConnected,
    lastSyncAt,
    portfolioVersion,
    notifyPortfolioChanged,
    triggeredAlert,
    dismissAlert,
  } = usePortfolio();

  const [summary, setSummary] = useState<AssetsSummary | null>(null);
  const [topAssets, setTopAssets] = useState<EnrichedAsset[]>([]);
  const [briefing, setBriefing] = useState<AIBriefing | null>(null);
  const [loadingBriefing, setLoadingBriefing] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<EnrichedAsset | null>(null);

  const loadHomeData = useCallback(
    async (forceRefresh = false) => {
      try {
        const [assetsRes, briefRes] = await Promise.all([
          api.getAssets({ currency, page: 1, limit: 25, sort: 'value_desc', refresh: forceRefresh }),
          api.getAIBriefing(currency, forceRefresh).catch(() => null),
        ]);
        setSummary(assetsRes.summary);
        setTopAssets(assetsRes.items);
        if (briefRes) setBriefing(briefRes);
      } catch (e) {
        console.warn('[HomeScreen] load error:', e);
      } finally {
        setLoadingBriefing(false);
        setRefreshing(false);
      }
    },
    [currency]
  );

  useEffect(() => {
    void loadHomeData(false);
  }, [loadHomeData, portfolioVersion]);

  const onRefresh = () => {
    setRefreshing(true);
    void loadHomeData(true);
  };

  const refreshBriefingOnly = async () => {
    setLoadingBriefing(true);
    try {
      const b = await api.getAIBriefing(currency, true);
      setBriefing(b);
    } finally {
      setLoadingBriefing(false);
    }
  };

  const gramGoldLive = liveQuotes.XAU_GRAM?.price;
  const movers = [...topAssets]
    .filter((a) => a.priceSource !== 'manual')
    .sort((a, b) => Math.abs(b.priceChangePercent24h) - Math.abs(a.priceChangePercent24h))
    .slice(0, 6);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            maxWidth: contentMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.primary}
          />
        }
      >
        {/* Top Brand Bar */}
        <View style={styles.brandRow}>
          <View style={styles.brandLeft}>
            <View style={styles.logoMark}>
              <Ionicons name="pulse" size={18} color="#062016" />
            </View>
            <View>
              <Text style={styles.brandTitle}>VarlıkPulse</Text>
              <Text style={styles.brandSub}>
                {user ? `Hoş geldin, ${user.name.split(' ')[0]}` : 'Akıllı Çoklu Varlık Yönetimi'}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.bellBtn}
            onPress={() => navigation.navigate('Araçlar')}
            activeOpacity={0.75}
          >
            <Ionicons name="notifications-outline" size={20} color={theme.colors.text} />
          </TouchableOpacity>
        </View>

        {/* Live Triggered Alert Banner */}
        {triggeredAlert && (
          <View style={styles.alertBanner}>
            <Ionicons name="alarm" size={18} color={theme.colors.gold} />
            <Text style={styles.alertBannerText} numberOfLines={2}>
              Fiyat Alarmı Tetiklendi: {triggeredAlert.assetName} ({triggeredAlert.symbol}) hedef seviyeye ulaştı!
            </Text>
            <TouchableOpacity onPress={dismissAlert}>
              <Ionicons name="close" size={18} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>
        )}

        {/* Live Market Ribbon (USD, EUR, Gram Altın) */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
          <View style={styles.tickerRibbon}>
            <View style={styles.tickerChip}>
              <Text style={styles.tickerLabel}>USD/TRY</Text>
              <Text style={styles.tickerVal}>{fxRates.USD_TRY.toFixed(2)} ₺</Text>
            </View>
            <View style={styles.tickerChip}>
              <Text style={styles.tickerLabel}>EUR/TRY</Text>
              <Text style={styles.tickerVal}>{fxRates.EUR_TRY.toFixed(2)} ₺</Text>
            </View>
            {gramGoldLive ? (
              <View style={styles.tickerChip}>
                <Text style={[styles.tickerLabel, { color: theme.colors.gold }]}>GRAM ALTIN</Text>
                <Text style={styles.tickerVal}>{gramGoldLive.toFixed(0)} ₺</Text>
              </View>
            ) : null}
            {liveQuotes.BTC ? (
              <View style={styles.tickerChip}>
                <Text style={[styles.tickerLabel, { color: '#F59E0B' }]}>BTC</Text>
                <Text style={styles.tickerVal}>${liveQuotes.BTC.price.toLocaleString('en-US', { maximumFractionDigits: 0 })}</Text>
              </View>
            ) : null}
          </View>
        </ScrollView>

        {/* Responsive Main Layout: 2-Column Executive Grid on Desktop, 1-Column on Mobile/Tablet */}
        <View style={isDesktop ? styles.desktopGrid : undefined}>
          <View style={isDesktop ? styles.desktopColLeft : undefined}>
            {/* Hero 1: Net Worth Summary Card */}
            <NetWorthCard
              summary={summary}
              currency={currency}
              onChangeCurrency={setCurrency}
              privacyMode={privacyMode}
              onTogglePrivacy={togglePrivacyMode}
              wsConnected={wsConnected}
              lastSyncAt={lastSyncAt}
              onPressAdd={() => setAddVisible(true)}
            />

            {/* Top Movers Today */}
            {movers.length > 0 && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Günün Hareketli Varlıkları</Text>
                  <TouchableOpacity onPress={() => navigation.navigate('Varlıklar')}>
                    <Text style={styles.sectionLink}>Tümü</Text>
                  </TouchableOpacity>
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.moversRow}>
                    {movers.map((asset) => {
                      const live = liveQuotes[asset.symbol.toUpperCase()];
                      const pct = live ? live.changePercent24h : asset.priceChangePercent24h;
                      const up = pct >= 0;
                      const cat = getCategoryInfo(asset.category);
                      return (
                        <TouchableOpacity
                          key={asset.id}
                          style={styles.moverCard}
                          onPress={() => setSelectedAsset(asset)}
                          activeOpacity={0.78}
                        >
                          <View style={styles.moverTop}>
                            <View style={[styles.moverIcon, { backgroundColor: `${cat.color}24` }]}>
                              <Ionicons
                                name={cat.icon as keyof typeof Ionicons.glyphMap}
                                size={15}
                                color={cat.color}
                              />
                            </View>
                            <Text
                              style={[
                                styles.moverPct,
                                { color: up ? theme.colors.primary : theme.colors.danger },
                              ]}
                            >
                              {formatPercent(pct)}
                            </Text>
                          </View>
                          <Text style={styles.moverSym}>{asset.symbol.replace('.IS', '')}</Text>
                          <Text style={styles.moverName} numberOfLines={1}>
                            {asset.name}
                          </Text>
                          <Text style={styles.moverVal}>
                            {formatMoney(asset.totalValueDisplay, currency, {
                              hide: privacyMode,
                              compact: true,
                            })}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>
            )}
          </View>

          <View style={isDesktop ? styles.desktopColRight : undefined}>
            {/* Hero 2: AI Daily Global News Briefing tailored to held assets */}
            <AIBriefingCard
              briefing={briefing}
              loading={loadingBriefing}
              onRefresh={refreshBriefingOnly}
              onPressSeeAllNews={() => navigation.navigate('Haber')}
            />

            {/* Quick Top Holdings Preview */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>En Büyük Pozisyonlarım</Text>
                <TouchableOpacity onPress={() => navigation.navigate('Analiz')}>
                  <Text style={styles.sectionLink}>Detaylı Analiz →</Text>
                </TouchableOpacity>
              </View>

              {topAssets.slice(0, 4).map((a) => {
                const cat = getCategoryInfo(a.category);
                return (
                  <TouchableOpacity
                    key={a.id}
                    style={styles.miniHolding}
                    onPress={() => setSelectedAsset(a)}
                    activeOpacity={0.75}
                  >
                    <View style={[styles.miniBarColor, { backgroundColor: cat.color }]} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.miniName} numberOfLines={1}>
                        {a.name}
                      </Text>
                      <Text style={styles.miniMeta} numberOfLines={1}>
                        {cat.label} • Ağırlık %{a.weightPercent.toFixed(1)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.miniVal}>
                        {formatMoney(a.totalValueDisplay, currency, { hide: privacyMode, decimals: 0 })}
                      </Text>
                      <Text
                        style={[
                          styles.miniPnl,
                          { color: a.profitLossPercent >= 0 ? theme.colors.primary : theme.colors.danger },
                        ]}
                      >
                        {formatPercent(a.profitLossPercent)}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>
      </ScrollView>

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
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingTop: 10,
    paddingBottom: 32,
  },
  desktopGrid: {
    flexDirection: 'row',
    gap: 20,
    alignItems: 'flex-start',
  },
  desktopColLeft: {
    flex: 1.05,
    minWidth: 0,
  },
  desktopColRight: {
    flex: 1,
    minWidth: 0,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  brandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoMark: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    color: theme.colors.text,
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  brandSub: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '500',
  },
  bellBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.goldSoft,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: 12,
    marginBottom: 12,
  },
  alertBannerText: {
    color: theme.colors.text,
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
  },
  tickerRibbon: {
    flexDirection: 'row',
    gap: 8,
  },
  tickerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.full,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  tickerLabel: {
    color: theme.colors.textMuted,
    fontSize: 10.5,
    fontWeight: '700',
  },
  tickerVal: {
    color: theme.colors.text,
    fontSize: 11.5,
    fontWeight: '800',
  },
  section: {
    marginBottom: 18,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  sectionLink: {
    color: theme.colors.primary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  moversRow: {
    flexDirection: 'row',
    gap: 10,
  },
  moverCard: {
    width: 132,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  moverTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  moverIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moverPct: {
    fontSize: 12,
    fontWeight: '800',
  },
  moverSym: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  moverName: {
    color: theme.colors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  moverVal: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 8,
  },
  miniHolding: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    padding: 13,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 10,
  },
  miniBarColor: {
    width: 4,
    height: 32,
    borderRadius: 2,
  },
  miniName: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  miniMeta: {
    color: theme.colors.textMuted,
    fontSize: 11.5,
    marginTop: 2,
  },
  miniVal: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  miniPnl: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 2,
  },
});
