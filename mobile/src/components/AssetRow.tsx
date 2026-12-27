import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CurrencyCode, EnrichedAsset, PriceQuote } from '../types';
import { theme } from '../theme/theme';
import { formatMoney, formatPercent, getCategoryInfo } from '../utils/format';

interface AssetRowProps {
  asset: EnrichedAsset;
  liveQuote?: PriceQuote;
  currency: CurrencyCode;
  privacyMode: boolean;
  onPress: (asset: EnrichedAsset) => void;
}

/**
 * Memoized virtualized list item for silky-smooth 60fps scrolling even with hundreds of assets.
 */
export const AssetRow: React.FC<AssetRowProps> = React.memo(
  ({ asset, liveQuote, currency, privacyMode, onPress }) => {
    const cat = getCategoryInfo(asset.category);
    const pct24h = liveQuote ? liveQuote.changePercent24h : asset.priceChangePercent24h;
    const isUp = pct24h >= 0;
    const isProfit = asset.profitLossDisplay >= 0;

    return (
      <TouchableOpacity
        style={styles.row}
        onPress={() => onPress(asset)}
        activeOpacity={0.75}
      >
        <View style={[styles.iconBox, { backgroundColor: `${cat.color}22`, borderColor: `${cat.color}44` }]}>
          <Ionicons name={cat.icon as keyof typeof Ionicons.glyphMap} size={20} color={cat.color} />
        </View>

        <View style={styles.midCol}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>
              {asset.name}
            </Text>
            {asset.priceSource !== 'manual' && (
              <View style={styles.liveTag}>
                <Text style={styles.liveTagText}>CANLI</Text>
              </View>
            )}
          </View>
          <Text style={styles.subText} numberOfLines={1}>
            {asset.symbol.replace('.IS', '')} • {asset.quantity.toLocaleString('tr-TR', { maximumFractionDigits: 4 })} adet
            {asset.locationOrMeta ? ` • ${asset.locationOrMeta}` : ''}
          </Text>
        </View>

        <View style={styles.rightCol}>
          <Text style={styles.totalValue}>
            {formatMoney(asset.totalValueDisplay, currency, { hide: privacyMode, decimals: 0 })}
          </Text>
          <View style={styles.badgeRow}>
            <Text
              style={[
                styles.pnlText,
                { color: isProfit ? theme.colors.primary : theme.colors.danger },
              ]}
            >
              K/Z {formatPercent(asset.profitLossPercent)}
            </Text>
            {asset.priceSource !== 'manual' && (
              <View
                style={[
                  styles.dayBadge,
                  { backgroundColor: isUp ? theme.colors.primarySoft : theme.colors.dangerSoft },
                ]}
              >
                <Text style={[styles.dayText, { color: isUp ? theme.colors.primary : theme.colors.danger }]}>
                  {formatPercent(pct24h)}
                </Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  }
);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    padding: 13,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  midCol: {
    flex: 1,
    marginRight: 8,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  name: {
    color: theme.colors.text,
    fontSize: 14.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  liveTag: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  liveTagText: {
    color: theme.colors.primary,
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  subText: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
    marginTop: 3,
  },
  rightCol: {
    alignItems: 'flex-end',
  },
  totalValue: {
    color: theme.colors.text,
    fontSize: 14.5,
    fontWeight: '800',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  pnlText: {
    fontSize: 11,
    fontWeight: '700',
  },
  dayBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
  },
  dayText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
});
