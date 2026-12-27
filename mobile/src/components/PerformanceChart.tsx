import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { CurrencyCode, PerformancePoint } from '../types';
import { theme } from '../theme/theme';
import { formatMoney, formatPercent } from '../utils/format';

interface PerformanceChartProps {
  series: PerformancePoint[];
  currency: CurrencyCode;
  privacyMode: boolean;
  positive: boolean;
}

export const PerformanceChart: React.FC<PerformanceChartProps> = ({
  series,
  currency,
  privacyMode,
  positive,
}) => {
  const [width, setWidth] = useState(320);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const height = 195;
  const padX = 12;
  const padY = 18;

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 100) setWidth(w);
  };

  const chartColor = positive ? theme.colors.primary : theme.colors.danger;

  const geometry = useMemo(() => {
    if (!series || series.length < 2) return null;
    const values = series.map((p) => p.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || max * 0.05 || 1;

    const coords = series.map((p, idx) => {
      const x = padX + (idx / (series.length - 1)) * (width - padX * 2);
      const y = height - padY - ((p.value - min) / span) * (height - padY * 2);
      return { x, y, point: p };
    });

    let linePath = `M ${coords[0].x} ${coords[0].y}`;
    for (let i = 1; i < coords.length; i++) {
      const prev = coords[i - 1];
      const curr = coords[i];
      const cx = (prev.x + curr.x) / 2;
      linePath += ` C ${cx} ${prev.y}, ${cx} ${curr.y}, ${curr.x} ${curr.y}`;
    }

    const last = coords[coords.length - 1];
    const first = coords[0];
    const areaPath = `${linePath} L ${last.x} ${height - 4} L ${first.x} ${height - 4} Z`;

    return { coords, linePath, areaPath, min, max };
  }, [series, width]);

  const activePoint =
    selectedIdx != null && geometry?.coords[selectedIdx]
      ? geometry.coords[selectedIdx]
      : geometry?.coords[geometry.coords.length - 1];

  return (
    <View style={styles.container} onLayout={onLayout}>
      {/* Interactive Scrub Header */}
      {activePoint && (
        <View style={styles.tooltipBar}>
          <View>
            <Text style={styles.tooltipDate}>
              {selectedIdx != null ? activePoint.point.label : 'Güncel Değer'}
            </Text>
            <Text style={styles.tooltipValue}>
              {formatMoney(activePoint.point.value, currency, { hide: privacyMode, decimals: 0 })}
            </Text>
          </View>
          <View style={styles.tooltipRight}>
            <Text style={styles.tooltipSubLabel}>Getiri Oranı</Text>
            <Text
              style={[
                styles.tooltipReturn,
                { color: activePoint.point.returnPercent >= 0 ? theme.colors.primary : theme.colors.danger },
              ]}
            >
              {formatPercent(activePoint.point.returnPercent)}
            </Text>
          </View>
        </View>
      )}

      {geometry && (
        <View style={{ position: 'relative' }}>
          <Svg width={width} height={height}>
            <Defs>
              <SvgGradient id="perfGrad" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={chartColor} stopOpacity="0.34" />
                <Stop offset="100%" stopColor={chartColor} stopOpacity="0.0" />
              </SvgGradient>
            </Defs>

            {/* Horizontal subtle grid lines */}
            {[0.25, 0.5, 0.75].map((ratio) => (
              <Line
                key={ratio}
                x1={padX}
                y1={height * ratio}
                x2={width - padX}
                y2={height * ratio}
                stroke="rgba(255,255,255,0.05)"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
            ))}

            <Path d={geometry.areaPath} fill="url(#perfGrad)" />
            <Path d={geometry.linePath} fill="none" stroke={chartColor} strokeWidth="2.8" />

            {activePoint && (
              <>
                <Line
                  x1={activePoint.x}
                  y1={padY}
                  x2={activePoint.x}
                  y2={height - padY}
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <Circle cx={activePoint.x} cy={activePoint.y} r="7" fill={chartColor} opacity="0.28" />
                <Circle
                  cx={activePoint.x}
                  cy={activePoint.y}
                  r="4"
                  fill={chartColor}
                  stroke="#0A0D14"
                  strokeWidth="2"
                />
              </>
            )}
          </Svg>

          {/* Touch scrub hit zones across the chart */}
          <View style={styles.touchOverlay}>
            {geometry.coords.map((_, idx) => (
              <TouchableOpacity
                key={idx}
                style={{ flex: 1, height }}
                onPress={() => setSelectedIdx(idx === selectedIdx ? null : idx)}
                activeOpacity={1}
              />
            ))}
          </View>
        </View>
      )}

      {/* X-Axis Labels */}
      {series.length >= 4 && (
        <View style={styles.xAxis}>
          <Text style={styles.xLabel}>{series[0].label}</Text>
          <Text style={styles.xLabel}>{series[Math.floor(series.length / 3)].label}</Text>
          <Text style={styles.xLabel}>{series[Math.floor((series.length * 2) / 3)].label}</Text>
          <Text style={styles.xLabel}>{series[series.length - 1].label}</Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  tooltipBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 8,
  },
  tooltipDate: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  tooltipValue: {
    color: theme.colors.text,
    fontSize: 22,
    fontWeight: '800',
    marginTop: 2,
  },
  tooltipRight: {
    alignItems: 'flex-end',
  },
  tooltipSubLabel: {
    color: theme.colors.textMuted,
    fontSize: 11,
  },
  tooltipReturn: {
    fontSize: 14,
    fontWeight: '800',
    marginTop: 2,
  },
  touchOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  xAxis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginTop: 4,
  },
  xLabel: {
    color: theme.colors.textMuted,
    fontSize: 10.5,
    fontWeight: '600',
  },
});
