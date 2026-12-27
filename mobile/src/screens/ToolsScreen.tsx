import React, { useCallback, useEffect, useState } from 'react';
import {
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
import { PriceAlert, TelemetryStats, WealthGoal } from '../types';
import { theme } from '../theme/theme';
import { api } from '../services/api';
import { usePortfolio } from '../context/PortfolioContext';
import { formatMoney } from '../utils/format';

export const ToolsScreen: React.FC = () => {
  const { currency, privacyMode, fxRates, liveQuotes, wsConnected } = usePortfolio();

  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [goals, setGoals] = useState<WealthGoal[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetryStats | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Quick Converter State
  const [convAmount, setConvAmount] = useState('1000');

  // New Alert Form
  const [alertSymbol, setAlertSymbol] = useState('BTC');
  const [alertPrice, setAlertPrice] = useState('');
  const [alertCond, setAlertCond] = useState<'above' | 'below'>('above');

  // New Goal Form
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');

  // Optional Gemini API Key
  const [geminiKey, setGeminiKey] = useState('');
  const [keySavedMsg, setKeySavedMsg] = useState<string | null>(null);

  const loadTools = useCallback(async () => {
    try {
      const [al, gl, tel, set] = await Promise.all([
        api.getAlerts(),
        api.getGoals(currency),
        api.getTelemetry(),
        api.getSettings(),
      ]);
      setAlerts(al.items);
      setGoals(gl.items);
      setTelemetry(tel);
      setGeminiConfigured(set.geminiApiKeyConfigured);
    } catch (e) {
      console.warn('[ToolsScreen] error:', e);
    } finally {
      setRefreshing(false);
    }
  }, [currency]);

  useEffect(() => {
    void loadTools();
  }, [loadTools]);

  const handleAddAlert = async () => {
    const num = Number(alertPrice.replace(',', '.'));
    if (!alertSymbol.trim() || !Number.isFinite(num) || num <= 0) return;
    await api.createAlert({
      symbol: alertSymbol.trim().toUpperCase(),
      assetName: alertSymbol.trim().toUpperCase(),
      condition: alertCond,
      targetPrice: num,
      currency: alertSymbol.toUpperCase().includes('XAU_') || alertSymbol.toUpperCase().endsWith('.IS') ? 'TRY' : 'USD',
    });
    setAlertPrice('');
    void loadTools();
  };

  const handleAddGoal = async () => {
    const targetNum = Number(goalTarget.replace(',', '.'));
    if (!goalTitle.trim() || !Number.isFinite(targetNum) || targetNum <= 0) return;
    await api.createGoal({
      title: goalTitle.trim(),
      targetAmount: targetNum,
      currentAmount: 0,
      currency,
      deadline: '2029-12-31',
      category: 'Birikim',
      linkedToPortfolio: true,
    });
    setGoalTitle('');
    setGoalTarget('');
    void loadTools();
  };

  const handleSaveGeminiKey = async () => {
    await api.updateSettings({ geminiApiKey: geminiKey });
    setGeminiConfigured(geminiKey.trim().length > 5);
    setGeminiKey('');
    setKeySavedMsg('Gemini API anahtarı kaydedildi. Ana sayfada AI Brifingi yenileyebilirsiniz.');
    setTimeout(() => setKeySavedMsg(null), 4000);
  };

  const amtNum = Number(convAmount.replace(',', '.')) || 0;
  const gramGoldTry = liveQuotes.XAU_GRAM?.price || 3400;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadTools();
            }}
            tintColor={theme.colors.primary}
          />
        }
      >
        <Text style={styles.title}>Araçlar & Kontrol</Text>
        <Text style={styles.subtitle}>Fiyat alarmları, finansal hedefler, döviz çevirici ve canlı sistem metrikleri</Text>

        {/* 1. Live FX & Gold Quick Converter */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Ionicons name="swap-horizontal" size={18} color={theme.colors.gold} />
            <Text style={styles.cardTitle}>Anlık Döviz & Altın Çevirici</Text>
          </View>
          <View style={styles.convInputRow}>
            <Text style={styles.convPrefix}>USD ($)</Text>
            <TextInput
              style={styles.convInput}
              value={convAmount}
              onChangeText={setConvAmount}
              keyboardType="decimal-pad"
              placeholder="1000"
              placeholderTextColor={theme.colors.textMuted}
            />
          </View>
          <View style={styles.convGrid}>
            <View style={styles.convBox}>
              <Text style={styles.convLabel}>Türk Lirası</Text>
              <Text style={styles.convVal}>
                {(amtNum * fxRates.USD_TRY).toLocaleString('tr-TR', { maximumFractionDigits: 0 })} ₺
              </Text>
            </View>
            <View style={styles.convBox}>
              <Text style={styles.convLabel}>Euro</Text>
              <Text style={styles.convVal}>
                €{((amtNum * fxRates.USD_TRY) / fxRates.EUR_TRY).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}
              </Text>
            </View>
            <View style={styles.convBox}>
              <Text style={styles.convLabel}>Gram Altın</Text>
              <Text style={styles.convVal}>
                {((amtNum * fxRates.USD_TRY) / gramGoldTry).toFixed(2)} gr
              </Text>
            </View>
          </View>
        </View>

        {/* 2. Live Price Alerts */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Ionicons name="notifications" size={18} color={theme.colors.primary} />
            <Text style={styles.cardTitle}>Canlı Fiyat Alarmları</Text>
          </View>

          <View style={styles.formRow}>
            <TextInput
              style={[styles.input, { flex: 1, minWidth: 0 }]}
              value={alertSymbol}
              onChangeText={setAlertSymbol}
              placeholder="BTC / XAU_GRAM"
              placeholderTextColor={theme.colors.textMuted}
              autoCapitalize="characters"
            />
            <TouchableOpacity
              style={styles.condBtn}
              onPress={() => setAlertCond((c) => (c === 'above' ? 'below' : 'above'))}
            >
              <Text style={styles.condText}>{alertCond === 'above' ? '≥ Üstü' : '≤ Altı'}</Text>
            </TouchableOpacity>
          </View>
          <View style={[styles.formRow, { marginTop: 8 }]}>
            <TextInput
              style={[styles.input, { flex: 1, minWidth: 0 }]}
              value={alertPrice}
              onChangeText={setAlertPrice}
              placeholder="Hedef fiyat (Örn: 105000)"
              placeholderTextColor={theme.colors.textMuted}
              keyboardType="decimal-pad"
            />
            <TouchableOpacity style={styles.addBtn} onPress={handleAddAlert}>
              <Ionicons name="add" size={20} color="#062016" />
            </TouchableOpacity>
          </View>

          <View style={{ gap: 8, marginTop: 10 }}>
            {alerts.map((al) => (
              <View key={al.id} style={styles.listItem}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemTitle}>
                    {al.symbol} {al.condition === 'above' ? '≥' : '≤'}{' '}
                    {formatMoney(al.targetPrice, al.currency)}
                  </Text>
                  <Text style={styles.itemSub}>
                    {al.triggered ? '✅ Tetiklendi!' : '🟢 Canlı izleniyor'}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => api.deleteAlert(al.id).then(() => void loadTools())}
                >
                  <Ionicons name="trash-outline" size={17} color={theme.colors.textMuted} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </View>

        {/* 3. Wealth Goals */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Ionicons name="flag" size={18} color="#EC4899" />
            <Text style={styles.cardTitle}>Finansal Hedeflerim</Text>
          </View>

          <View style={styles.formRow}>
            <TextInput
              style={[styles.input, { flex: 1.4 }]}
              value={goalTitle}
              onChangeText={setGoalTitle}
              placeholder="Hedef adı (Örn: Yeni Ev)"
              placeholderTextColor={theme.colors.textMuted}
            />
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={goalTarget}
              onChangeText={setGoalTarget}
              placeholder={`Tutar (${currency})`}
              placeholderTextColor={theme.colors.textMuted}
              keyboardType="decimal-pad"
            />
            <TouchableOpacity style={styles.addBtn} onPress={handleAddGoal}>
              <Ionicons name="add" size={20} color="#062016" />
            </TouchableOpacity>
          </View>

          <View style={{ gap: 12, marginTop: 12 }}>
            {goals.map((g) => (
              <View key={g.id} style={styles.goalItem}>
                <View style={styles.goalTop}>
                  <Text style={styles.itemTitle}>{g.title}</Text>
                  <TouchableOpacity
                    onPress={() => api.deleteGoal(g.id).then(() => void loadTools())}
                  >
                    <Ionicons name="close-circle-outline" size={17} color={theme.colors.textMuted} />
                  </TouchableOpacity>
                </View>
                <View style={styles.goalMetaRow}>
                  <Text style={styles.itemSub}>
                    {formatMoney(g.currentAmount, g.currency, { hide: privacyMode, compact: true })} /{' '}
                    {formatMoney(g.targetAmount, g.currency, { hide: privacyMode, compact: true })}
                  </Text>
                  <Text style={styles.goalPct}>%{g.progressPercent}</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.min(100, g.progressPercent)}%` }]} />
                </View>
              </View>
            ))}
          </View>
        </View>

        {/* 4. AI Engine Configuration (Optional Gemini API Key) */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Ionicons name="sparkles" size={18} color="#A78BFA" />
            <Text style={styles.cardTitle}>AI Haber Özetleyici Motoru</Text>
          </View>
          <Text style={styles.itemSub}>
            Durum:{' '}
            <Text style={{ color: geminiConfigured ? theme.colors.primary : theme.colors.gold, fontWeight: '700' }}>
              {geminiConfigured ? 'Google Gemini API Aktif' : 'Dahili Akıllı NLP Motoru Aktif'}
            </Text>
          </Text>
          <View style={[styles.formRow, { marginTop: 10 }]}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={geminiKey}
              onChangeText={setGeminiKey}
              placeholder="Opsiyonel: Gemini API Key yapıştır..."
              placeholderTextColor={theme.colors.textMuted}
              secureTextEntry
            />
            <TouchableOpacity style={styles.saveKeyBtn} onPress={handleSaveGeminiKey}>
              <Text style={styles.saveKeyText}>Kaydet</Text>
            </TouchableOpacity>
          </View>
          {keySavedMsg && <Text style={styles.savedMsg}>{keySavedMsg}</Text>}
        </View>

        {/* 5. Live Performance Telemetry (Batching + SWR Cache + WebSocket Delta Metrics) */}
        {telemetry && (
          <View style={styles.card}>
            <View style={styles.cardHead}>
              <Ionicons name="speedometer" size={18} color={theme.colors.info} />
              <Text style={styles.cardTitle}>Gerçek Zamanlı Performans Telemetrisi</Text>
            </View>
            <View style={styles.telGrid}>
              <View style={styles.telBox}>
                <Text style={styles.telLabel}>SWR Cache İsabet</Text>
                <Text style={[styles.telVal, { color: theme.colors.primary }]}>%{telemetry.cacheHitRate}</Text>
              </View>
              <View style={styles.telBox}>
                <Text style={styles.telLabel}>Ort. Batch Gecikme</Text>
                <Text style={styles.telVal}>{telemetry.avgBatchLatencyMs} ms</Text>
              </View>
              <View style={styles.telBox}>
                <Text style={styles.telLabel}>WebSocket Durum</Text>
                <Text style={[styles.telVal, { color: wsConnected ? theme.colors.primary : theme.colors.gold }]}>
                  {wsConnected ? 'Canlı Delta' : 'Bağlanıyor'}
                </Text>
              </View>
              <View style={styles.telBox}>
                <Text style={styles.telLabel}>Önbellekli Sembol</Text>
                <Text style={styles.telVal}>{telemetry.cachedSymbolsCount} adet</Text>
              </View>
            </View>
          </View>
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
    paddingBottom: 34,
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
  card: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.lg,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  cardTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  convInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.bgSecondary,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  convPrefix: {
    color: theme.colors.primary,
    fontWeight: '800',
    fontSize: 13,
    marginRight: 10,
  },
  convInput: {
    flex: 1,
    color: theme.colors.text,
    height: 42,
    fontSize: 15,
    fontWeight: '700',
  },
  convGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  convBox: {
    flex: 1,
    backgroundColor: theme.colors.bgSecondary,
    borderRadius: 10,
    padding: 10,
  },
  convLabel: {
    color: theme.colors.textMuted,
    fontSize: 10.5,
  },
  convVal: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '800',
    marginTop: 3,
  },
  formRow: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  input: {
    backgroundColor: theme.colors.bgSecondary,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    color: theme.colors.text,
    paddingHorizontal: 10,
    height: 40,
    fontSize: 12.5,
    minWidth: 0,
  },
  condBtn: {
    backgroundColor: theme.colors.cardElevated,
    borderRadius: 10,
    paddingHorizontal: 9,
    height: 40,
    justifyContent: 'center',
  },
  condText: {
    color: theme.colors.text,
    fontSize: 11.5,
    fontWeight: '700',
  },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.bgSecondary,
    borderRadius: 10,
    padding: 11,
  },
  itemTitle: {
    color: theme.colors.text,
    fontSize: 13.5,
    fontWeight: '700',
  },
  itemSub: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
  },
  goalItem: {
    backgroundColor: theme.colors.bgSecondary,
    borderRadius: 12,
    padding: 12,
  },
  goalTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  goalMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
    marginBottom: 8,
  },
  goalPct: {
    color: theme.colors.primary,
    fontSize: 12.5,
    fontWeight: '800',
  },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: theme.colors.primary,
    borderRadius: 4,
  },
  saveKeyBtn: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 10,
    justifyContent: 'center',
  },
  saveKeyText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12.5,
  },
  savedMsg: {
    color: theme.colors.primary,
    fontSize: 11.5,
    marginTop: 8,
  },
  telGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  telBox: {
    width: '48%',
    backgroundColor: theme.colors.bgSecondary,
    borderRadius: 10,
    padding: 11,
  },
  telLabel: {
    color: theme.colors.textMuted,
    fontSize: 11,
  },
  telVal: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 3,
  },
});
