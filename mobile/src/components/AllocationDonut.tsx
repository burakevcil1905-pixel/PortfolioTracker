import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { CategoryAllocation, CurrencyCode } from '../types';
import { theme } from '../theme/theme';
import { formatMoney, formatPercent } from '../utils/format';

interface AllocationDonutProps {
  allocations: CategoryAllocation[];
  currency: CurrencyCode;
  privacyMode: boolean;
  diversificationScore: number;
}

export const AllocationDonut: React.FC<AllocationDonutProps> = ({
  allocations,
  currency,
  privacyMode,
  diversificationScore,
}) => {
  const { width } = useWindowDimensions();
  const isCompact = width < 380;
  const size = isCompact ? 132 : 148;
  const strokeWidth = 18;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativePercent = 0;

  return (
    <View style={[styles.container, isCompact && { flexDirection: 'column', alignItems: 'center' }]}>
      <View style={styles.chartWrap}>
        <Svg width={size} height={size}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth={strokeWidth}
            fill="none"
          />
          {allocations.map((item) => {
            const pct = Math.max(0, item.weightPercent) / 100;
            const dashLength = pct * circumference;
            const gap = Math.max(0, circumference - dashLength);
            const rotation = -90 + cumulativePercent * 360;
            cumulativePercent += pct;

            return (
              <Circle
                key={item.category}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                stroke={item.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${Math.max(0, dashLength - 2)} ${gap + 2}`}
                strokeLinecap="butt"
                fill="none"
                rotation={rotation}
                origin={`${size / 2}, ${size / 2}`}
              />
            );
          })}
        </Svg>
        <View style={styles.centerLabel}>
          <Text style={styles.scoreNum}>{diversificationScore}</Text>
          <Text style={styles.scoreSub}>Çeşitlilik</Text>
        </View>
      </View>

      <View style={styles.legend}>
        {allocations.map((a) => (
          <View key={a.category} style={styles.legendRow}>
            <View style={[styles.dot, { backgroundColor: a.color }]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.legendName} numberOfLines={1}>
                {a.label}
              </Text>
              <Text style={styles.legendVal}>
                {formatMoney(a.value, currency, { hide: privacyMode, compact: true })}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.legendPct}>%{a.weightPercent.toFixed(1)}</Text>
              <Text
                style={[
                  styles.legendPnL,
                  { color: a.profitLossPercent >= 0 ? theme.colors.primary : theme.colors.danger },
                ]}
              >
                {formatPercent(a.profitLossPercent)}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  chartWrap: {
    width: 148,
    height: 148,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerLabel: {
    position: 'absolute',
    alignItems: 'center',
  },
  scoreNum: {
    color: theme.colors.text,
    fontSize: 24,
    fontWeight: '800',
  },
  scoreSub: {
    color: theme.colors.textMuted,
    fontSize: 10.5,
    fontWeight: '600',
  },
  legend: {
    flex: 1,
    gap: 9,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  legendName: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  legendVal: {
    color: theme.colors.textMuted,
    fontSize: 11,
  },
  legendPct: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  legendPnL: {
    fontSize: 10.5,
    fontWeight: '700',
  },
});
