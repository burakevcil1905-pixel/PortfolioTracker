import React, { useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { AIBriefing } from '../types';
import { theme } from '../theme/theme';
import { formatRelativeTime } from '../utils/format';
import { SkeletonBox } from './SkeletonBox';

interface AIBriefingCardProps {
  briefing: AIBriefing | null;
  loading: boolean;
  onRefresh: () => void;
  onPressSeeAllNews: () => void;
}

export const AIBriefingCard: React.FC<AIBriefingCardProps> = ({
  briefing,
  loading,
  onRefresh,
  onPressSeeAllNews,
}) => {
  const [expanded, setExpanded] = useState(true);

  if (loading && !briefing) {
    return (
      <View style={styles.skeletonCard}>
        <SkeletonBox width="55%" height={18} style={{ marginBottom: 12 }} />
        <SkeletonBox width="95%" height={20} style={{ marginBottom: 8 }} />
        <SkeletonBox width="100%" height={48} style={{ marginBottom: 12 }} />
        <SkeletonBox width="100%" height={68} />
      </View>
    );
  }

  if (!briefing) return null;

  const moodColors: Record<AIBriefing['marketMood'], { bg: string; text: string }> = {
    bullish: { bg: theme.colors.primarySoft, text: theme.colors.primary },
    bearish: { bg: theme.colors.dangerSoft, text: theme.colors.danger },
    mixed: { bg: theme.colors.goldSoft, text: theme.colors.gold },
    calm: { bg: theme.colors.accentSoft, text: '#A5B4FC' },
  };
  const moodStyle = moodColors[briefing.marketMood] || moodColors.calm;

  return (
    <LinearGradient
      colors={['rgba(79, 70, 229, 0.24)', 'rgba(139, 92, 246, 0.10)', '#131A29']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.titleWrap}>
          <View style={styles.sparkleBadge}>
            <Ionicons name="sparkles" size={14} color="#C4B5FD" />
          </View>
          <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
            <Text style={styles.eyebrow} numberOfLines={1} ellipsizeMode="tail">
              AI PORTFÖY BRİFİNGİ • {briefing.engine === 'gemini' ? 'GEMINI AI' : 'AKILLI ANALİZ'}
            </Text>
            <Text style={styles.subMeta} numberOfLines={1}>
              {briefing.watchedHoldingsCount} varlık • {briefing.articlesAnalyzed} güncel global haber
            </Text>
          </View>
        </View>

        <TouchableOpacity onPress={onRefresh} style={styles.refreshBtn} activeOpacity={0.7}>
          <Ionicons name="refresh" size={16} color="#C4B5FD" />
        </TouchableOpacity>
      </View>

      {/* Mood + Timestamp Row */}
      <View style={styles.moodRow}>
        <View style={[styles.moodPill, { backgroundColor: moodStyle.bg }]}>
          <View style={[styles.moodDot, { backgroundColor: moodStyle.text }]} />
          <Text style={[styles.moodText, { color: moodStyle.text }]}>{briefing.moodLabel}</Text>
        </View>
        <Text style={styles.timeText}>{formatRelativeTime(briefing.generatedAt)}</Text>
      </View>

      {/* Headline & Executive Summary */}
      <Text style={styles.headline}>{briefing.headline}</Text>
      <Text style={styles.summary}>{briefing.executiveSummary}</Text>

      {/* Expandable Takeaways tailored to held assets */}
      <TouchableOpacity
        style={styles.expandToggle}
        onPress={() => setExpanded((e) => !e)}
        activeOpacity={0.7}
      >
        <Text style={styles.expandLabel}>
          Varlıklarınıza Özel Öne Çıkanlar ({briefing.keyTakeaways.length})
        </Text>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={theme.colors.textSecondary}
        />
      </TouchableOpacity>

      {expanded && (
        <View style={styles.takeawaysList}>
          {briefing.keyTakeaways.map((item, idx) => {
            const dotColor =
              item.sentiment === 'positive'
                ? theme.colors.primary
                : item.sentiment === 'negative'
                ? theme.colors.danger
                : theme.colors.gold;

            return (
              <View key={idx} style={styles.takeawayItem}>
                <View style={styles.takeawayHeader}>
                  <View style={[styles.sentimentBar, { backgroundColor: dotColor }]} />
                  <Text style={styles.takeawayTitle}>{item.title}</Text>
                </View>
                <Text style={styles.takeawayDetail}>{item.detail}</Text>
                {item.affectedSymbols.length > 0 && (
                  <View style={styles.chipsRow}>
                    {item.affectedSymbols.map((sym) => (
                      <View key={sym} style={styles.symbolChip}>
                        <Text style={styles.symbolChipText}>{sym.replace('.IS', '')}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}

      {/* Top Live Sources Footer */}
      {briefing.topArticles.length > 0 && (
        <View style={styles.sourcesBox}>
          <Text style={styles.sourcesLabel}>Kaynak Haberler:</Text>
          {briefing.topArticles.slice(0, 2).map((art) => (
            <TouchableOpacity
              key={art.id}
              style={styles.sourceRow}
              onPress={() => Linking.openURL(art.url).catch(() => {})}
              activeOpacity={0.7}
            >
              <Ionicons name="newspaper-outline" size={13} color={theme.colors.textMuted} />
              <Text style={styles.sourceTitle} numberOfLines={1}>
                {art.source}: {art.title}
              </Text>
              <Ionicons name="open-outline" size={12} color={theme.colors.textMuted} />
            </TouchableOpacity>
          ))}
        </View>
      )}

      <TouchableOpacity style={styles.seeAllBtn} onPress={onPressSeeAllNews} activeOpacity={0.75}>
        <Text style={styles.seeAllText}>Tüm Global & Portföy Haberlerini İncele</Text>
        <Ionicons name="arrow-forward" size={15} color="#A5B4FC" />
      </TouchableOpacity>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  skeletonCard: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.lg,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  card: {
    borderRadius: theme.radius.lg,
    padding: 18,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.35)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  sparkleBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(139, 92, 246, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    color: '#C4B5FD',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  subMeta: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  refreshBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  moodPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: theme.radius.full,
    gap: 6,
  },
  moodDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  moodText: {
    fontSize: 11,
    fontWeight: '700',
  },
  timeText: {
    color: theme.colors.textMuted,
    fontSize: 11,
  },
  headline: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '800',
    lineHeight: 23,
    marginBottom: 8,
  },
  summary: {
    color: '#CBD5E1',
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 12,
  },
  expandToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  expandLabel: {
    color: theme.colors.text,
    fontSize: 12.5,
    fontWeight: '700',
  },
  takeawaysList: {
    gap: 10,
    marginTop: 6,
  },
  takeawayItem: {
    backgroundColor: 'rgba(10, 13, 20, 0.55)',
    borderRadius: theme.radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  takeawayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 5,
  },
  sentimentBar: {
    width: 4,
    height: 14,
    borderRadius: 2,
  },
  takeawayTitle: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  takeawayDetail: {
    color: theme.colors.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  symbolChip: {
    backgroundColor: 'rgba(99, 102, 241, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(129, 140, 248, 0.3)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  symbolChipText: {
    color: '#C7D2FE',
    fontSize: 10.5,
    fontWeight: '700',
  },
  sourcesBox: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
    gap: 6,
  },
  sourcesLabel: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sourceTitle: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
    flex: 1,
  },
  seeAllBtn: {
    marginTop: 14,
    paddingVertical: 10,
    borderRadius: theme.radius.sm,
    backgroundColor: 'rgba(99, 102, 241, 0.18)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  seeAllText: {
    color: '#C7D2FE',
    fontSize: 12.5,
    fontWeight: '700',
  },
});
