import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { PortfolioAnalytics, TimeRange } from '../types';
import { theme } from '../theme/theme';
import { api } from '../services/api';
import { usePortfolio } from '../context/PortfolioContext';
import { useResponsive } from '../hooks/useResponsive';
import { formatMoney, formatPercent, getCategoryInfo } from '../utils/format';
import { PerformanceChart } from '../components/PerformanceChart';
import { AllocationDonut } from '../components/AllocationDonut';

const RANGES: Array<{ key: TimeRange; label: string }> = [
  { key: '1D', label: 'Günlük' },
  { key: '1W', label: 'Haftalık' },
  { key: '1M', label: 'Aylık' },
  { key: '1Y', label: 'Yıllık' },
  { key: 'ALL', label: 'Tümü' },
];

export const PerformanceScreen: React.FC = () => {
  const { currency, privacyMode, portfolioVersion } = usePortfolio();
  const { isDesktop, contentMaxWidth, horizontalPadding } = useResponsive();
  const [range, setRange] = useState<TimeRange>('1M');
  const [data, setData] = useState<PortfolioAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadAnalytics = useCallback(async () => {
    try {
      const res = await api.getAnalytics(range, currency);
      setData(res);
    } catch (e) {
      console.warn('[PerformanceScreen] error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [range, currency]);

  useEffect(() => {
    setLoading(true);
    void loadAnalytics();
  }, [loadAnalytics, portfolioVersion]);

  const periodPos = (data?.periodChange ?? 0) >= 0;
  const totalPos = (data?.totalProfitLoss ?? 0) >= 0;
  const maxAbsPnL = Math.max(...(data?.assetPnL.map((a) => Math.abs(a.profitLoss)) || [1]), 1);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={{ flex: 1 }}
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
            onRefresh={() => {
              setRefreshing(true);
              void loadAnalytics();
            }}
            tintColor={theme.colors.primary}
          />
        }
      >
        <Text style={styles.title}>Performans & Getiri</Text>
        <Text style={styles.subtitle}>Günlük, aylık ve yıllık getiri eğrisi ile kâr/zarar analizi</Text>

        {/* Period Switcher */}
        <View style={styles.rangeBar}>
          {RANGES.map((r) => {
            const active = range === r.key;
            return (
              <TouchableOpacity
                key={r.key}
                style={[styles.rangeBtn, active && styles.rangeBtnActive]}
                onPress={() => setRange(r.key)}
              >
                <Text style={[styles.rangeText, active && styles.rangeTextActive]}>{r.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Chart Card */}
        <View style={styles.card}>
          {loading && !data ? (
            <View style={{ height: 220, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator color={theme.colors.primary} />
            </View>
          ) : data ? (
            <>
              <View style={styles.periodHeader}>
                <View style={[styles.badge, { backgroundColor: periodPos ? theme.colors.primarySoft : theme.colors.dangerSoft }]}>
                  <Ionicons
                    name={periodPos ? 'trending-up' : 'trending-down'}
                    size={14}
                    color={periodPos ? theme.colors.primary : theme.colors.danger}
                  />
                  <Text
                    style={[
                      styles.badgeText,
                      { color: periodPos ? theme.colors.primary : theme.colors.danger },
                    ]}
                  >
                    {RANGES.find((r) => r.key === range)?.label}: {formatPercent(data.periodChangePercent)} (
                    {formatMoney(data.periodChange, currency, { hide: privacyMode, compact: true })})
                  </Text>
                </View>
              </View>

              <PerformanceChart
                series={data.series}
                currency={currency}
                privacyMode={privacyMode}
                positive={periodPos}
              />
            </>
          ) : null}
        </View>

        {/* Key KPI Cards */}
        {data && (
          <>
            <View style={styles.kpiRow}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>Toplam Maliyet</Text>
                <Text style={styles.kpiVal}>
                  {formatMoney(data.totalCost, currency, { hide: privacyMode, compact: true })}
                </Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>Net Kâr / Zarar</Text>
                <Text
                  style={[
                    styles.kpiVal,
                    { color: totalPos ? theme.colors.primary : theme.colors.danger },
                  ]}
                >
                  {formatMoney(data.totalProfitLoss, currency, { hide: privacyMode, compact: true })}
                </Text>
                <Text
                  style={[
                    styles.kpiSub,
                    { color: totalPos ? theme.colors.primary : theme.colors.danger },
                  ]}
                >
                  {formatPercent(data.totalProfitLossPercent)}
                </Text>
              </View>
            </View>

            {/* Best & Worst Performers */}
            {data.bestPerformer && data.worstPerformer && (
              <View style={styles.kpiRow}>
                <View style={[styles.spotCard, { borderColor: 'rgba(16,185,129,0.28)' }]}>
                  <Text style={[styles.spotTag, { color: theme.colors.primary }]}>EN YÜKSEK GETİRİ</Text>
                  <Text style={styles.spotName} numberOfLines={1}>
                    {data.bestPerformer.name}
                  </Text>
                  <Text style={[styles.spotPct, { color: theme.colors.primary }]}>
                    {formatPercent(data.bestPerformer.profitLossPercent)}
                  </Text>
                </View>
                <View style={[styles.spotCard, { borderColor: 'rgba(244,63,94,0.28)' }]}>
                  <Text style={[styles.spotTag, { color: theme.colors.danger }]}>EN DÜŞÜK GETİRİ</Text>
                  <Text style={styles.spotName} numberOfLines={1}>
                    {data.worstPerformer.name}
                  </Text>
                  <Text
                    style={[
                      styles.spotPct,
                      {
                        color:
                          data.worstPerformer.profitLossPercent >= 0
                            ? theme.colors.primary
                            : theme.colors.danger,
                      },
                    ]}
                  >
                    {formatPercent(data.worstPerformer.profitLossPercent)}
                  </Text>
                </View>
              </View>
            )}

            {/* Category Distribution Donut & Per-Asset PnL (2-col on Desktop) */}
            <View style={isDesktop ? { flexDirection: 'row', gap: 16, alignItems: 'flex-start' } : undefined}>
              <View style={[styles.card, isDesktop && { flex: 1 }]}>
                <Text style={styles.cardTitle}>Varlık Sınıfı Dağılımı</Text>
                <AllocationDonut
                  allocations={data.allocations}
                  currency={currency}
                  privacyMode={privacyMode}
                  diversificationScore={data.diversificationScore}
                />
              </View>

              <View style={[styles.card, isDesktop && { flex: 1 }]}>
                <Text style={styles.cardTitle}>Varlık Bazlı Kâr / Zarar Analizi</Text>
                <View style={{ gap: 12 }}>
                  {data.assetPnL.map((item) => {
                    const pos = item.profitLoss >= 0;
                    const barPct = Math.max(6, (Math.abs(item.profitLoss) / maxAbsPnL) * 100);
                    const cat = getCategoryInfo(item.category);
                    return (
                      <View key={item.id}>
                        <View style={styles.barHeader}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
                            <View style={[styles.miniDot, { backgroundColor: cat.color }]} />
                            <Text style={styles.barName} numberOfLines={1}>
                              {item.name}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.barVal,
                              { color: pos ? theme.colors.primary : theme.colors.danger },
                            ]}
                          >
                            {formatMoney(item.profitLoss, currency, { hide: privacyMode, compact: true })} (
                            {formatPercent(item.profitLossPercent)})
                          </Text>
                        </View>
                        <View style={styles.barTrack}>
                          <View
                            style={[
                              styles.barFill,
                              {
                                width: `${barPct}%`,
                                backgroundColor: pos ? theme.colors.primary : theme.colors.danger,
                              },
                            ]}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 32,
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
    marginBottom: 14,
  },
  rangeBar: {
    flexDirection: 'row',
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    padding: 4,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  rangeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 11,
    alignItems: 'center',
  },
  rangeBtnActive: {
    backgroundColor: theme.colors.primary,
  },
  rangeText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  rangeTextActive: {
    color: '#062016',
    fontWeight: '800',
  },
  card: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.lg,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cardTitle: {
    color: theme.colors.text,
    fontSize: 15.5,
    fontWeight: '800',
    marginBottom: 14,
  },
  periodHeader: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.full,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  kpiLabel: {
    color: theme.colors.textMuted,
    fontSize: 11.5,
    fontWeight: '600',
  },
  kpiVal: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 5,
  },
  kpiSub: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  spotCard: {
    flex: 1,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    padding: 13,
    borderWidth: 1,
  },
  spotTag: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  spotName: {
    color: theme.colors.text,
    fontSize: 13.5,
    fontWeight: '700',
    marginTop: 4,
  },
  spotPct: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  barHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
    gap: 8,
  },
  miniDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  barName: {
    color: theme.colors.text,
    fontSize: 12.5,
    fontWeight: '700',
    flex: 1,
  },
  barVal: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  barTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.06)',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 4,
  },
});
