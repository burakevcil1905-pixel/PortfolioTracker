import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { AssetsSummary, CurrencyCode } from '../types';
import { theme } from '../theme/theme';
import { formatMoney, formatPercent, formatRelativeTime } from '../utils/format';

interface NetWorthCardProps {
  summary: AssetsSummary | null;
  currency: CurrencyCode;
  onChangeCurrency: (c: CurrencyCode) => void;
  privacyMode: boolean;
  onTogglePrivacy: () => void;
  wsConnected: boolean;
  lastSyncAt: string | null;
  onPressAdd: () => void;
}

const CURRENCIES: CurrencyCode[] = ['TRY', 'USD', 'EUR'];

export const NetWorthCard: React.FC<NetWorthCardProps> = ({
  summary,
  currency,
  onChangeCurrency,
  privacyMode,
  onTogglePrivacy,
  wsConnected,
  lastSyncAt,
  onPressAdd,
}) => {
  const dailyPos = (summary?.dailyChange ?? 0) >= 0;
  const totalPos = (summary?.totalProfitLoss ?? 0) >= 0;

  return (
    <LinearGradient
      colors={['#162238', '#111827', '#0D1321']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
    >
      {/* Top Row: Live badge + Currency Switcher + Eye */}
      <View style={styles.topRow}>
        <View style={styles.liveBadge}>
          <View style={[styles.liveDot, { backgroundColor: wsConnected ? theme.colors.primary : theme.colors.gold }]} />
          <Text style={styles.liveText}>
            {wsConnected ? 'CANLI AKIM' : 'SENKRON'}
            {lastSyncAt ? ` • ${formatRelativeTime(lastSyncAt)}` : ''}
          </Text>
        </View>

        <View style={styles.controlsRow}>
          <View style={styles.currencyGroup}>
            {CURRENCIES.map((c) => {
              const active = c === currency;
              return (
                <TouchableOpacity
                  key={c}
                  onPress={() => onChangeCurrency(c)}
                  style={[styles.currencyPill, active && styles.currencyPillActive]}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.currencyText, active && styles.currencyTextActive]}>{c}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity onPress={onTogglePrivacy} style={styles.iconBtn} activeOpacity={0.75}>
            <Ionicons
              name={privacyMode ? 'eye-off-outline' : 'eye-outline'}
              size={18}
              color={theme.colors.textSecondary}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Net Worth Value */}
      <Text style={styles.label}>Toplam Net Varlık ({summary?.assetCount ?? 0} Varlık)</Text>
      <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
        {formatMoney(summary?.totalValue ?? 0, currency, { hide: privacyMode, decimals: 0 })}
      </Text>

      {/* Bottom Metrics Row */}
      <View style={styles.metricsRow}>
        <View style={styles.metricBlock}>
          <Text style={styles.metricLabel}>Günlük Değişim</Text>
          <View style={styles.metricValueRow}>
            <View style={[styles.pill, { backgroundColor: dailyPos ? theme.colors.primarySoft : theme.colors.dangerSoft }]}>
              <Ionicons
                name={dailyPos ? 'caret-up' : 'caret-down'}
                size={12}
                color={dailyPos ? theme.colors.primary : theme.colors.danger}
              />
              <Text style={[styles.pillText, { color: dailyPos ? theme.colors.primary : theme.colors.danger }]}>
                {formatPercent(summary?.dailyChangePercent ?? 0)}
              </Text>
            </View>
            <Text style={styles.metricSub}>
              {formatMoney(summary?.dailyChange ?? 0, currency, { hide: privacyMode, compact: true })}
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.metricBlock}>
          <Text style={styles.metricLabel}>Toplam Kâr / Zarar</Text>
          <View style={styles.metricValueRow}>
            <View style={[styles.pill, { backgroundColor: totalPos ? theme.colors.primarySoft : theme.colors.dangerSoft }]}>
              <Text style={[styles.pillText, { color: totalPos ? theme.colors.primary : theme.colors.danger }]}>
                {formatPercent(summary?.totalProfitLossPercent ?? 0)}
              </Text>
            </View>
            <Text style={styles.metricSub}>
              {formatMoney(summary?.totalProfitLoss ?? 0, currency, { hide: privacyMode, compact: true })}
            </Text>
          </View>
        </View>
      </View>

      {/* Quick Action Bar */}
      <TouchableOpacity style={styles.addBtn} onPress={onPressAdd} activeOpacity={0.85}>
        <Ionicons name="add-circle" size={18} color="#062016" />
        <Text style={styles.addBtnText}>Yeni Varlık Ekle (Hisse, Kripto, Altın, Ev, Araç...)</Text>
      </TouchableOpacity>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: theme.radius.lg,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    marginBottom: 16,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: theme.radius.full,
    gap: 6,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  liveText: {
    color: theme.colors.textSecondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  currencyGroup: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderRadius: theme.radius.full,
    padding: 2,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  currencyPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.full,
  },
  currencyPillActive: {
    backgroundColor: theme.colors.primary,
  },
  currencyText: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  currencyTextActive: {
    color: '#062016',
  },
  iconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  amount: {
    color: theme.colors.text,
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.8,
    marginTop: 4,
    marginBottom: 16,
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderRadius: theme.radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  metricBlock: {
    flex: 1,
  },
  divider: {
    width: 1,
    height: 32,
    backgroundColor: theme.colors.border,
    marginHorizontal: 12,
  },
  metricLabel: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 5,
  },
  metricValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 2,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  metricSub: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  addBtn: {
    marginTop: 14,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    paddingVertical: 11,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  addBtnText: {
    color: '#062016',
    fontSize: 13,
    fontWeight: '800',
  },
});
