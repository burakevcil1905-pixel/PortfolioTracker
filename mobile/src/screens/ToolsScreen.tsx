import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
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
import { ActiveSession, PriceAlert, TelemetryStats, WealthGoal } from '../types';
import { theme } from '../theme/theme';
import { api } from '../services/api';
import { usePortfolio } from '../context/PortfolioContext';
import { useAuth } from '../context/AuthContext';
import { useResponsive } from '../hooks/useResponsive';
import { formatMoney, formatRelativeTime } from '../utils/format';

export const ToolsScreen: React.FC = () => {
  const { currency, privacyMode, fxRates, liveQuotes, wsConnected } = usePortfolio();
  const { user, auditLogs, logout, logoutAll, refreshProfile, applySession } = useAuth();
  const { contentMaxWidth, horizontalPadding, isMobile } = useResponsive();

  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [goals, setGoals] = useState<WealthGoal[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetryStats | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Active Devices / Sessions Modal state (replaces accidental logout on "Tüm Cihazlar")
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [sessionMsg, setSessionMsg] = useState<string | null>(null);

  // Change password state
  const [showPwdForm, setShowPwdForm] = useState(false);
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdMsg, setPwdMsg] = useState<{ text: string; isErr?: boolean } | null>(null);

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
      void refreshProfile();
    } catch (e) {
      console.warn('[ToolsScreen] error:', e);
    } finally {
      setRefreshing(false);
    }
  }, [currency, refreshProfile]);

  const openSessionsModal = async () => {
    setSessionsOpen(true);
    setSessionMsg(null);
    setLoadingSessions(true);
    try {
      const res = await api.getSessions();
      setSessions(res.items);
    } catch {
      setSessions([]);
    } finally {
      setLoadingSessions(false);
    }
  };

  const handleRevokeOneSession = async (id: string) => {
    await api.revokeSession(id).catch(() => {});
    setSessions((prev) => prev.filter((s) => s.id !== id));
    setSessionMsg('Seçilen cihazın oturumu sonlandırıldı.');
    void refreshProfile();
  };

  const handleLogoutOthersOnly = async () => {
    try {
      const res = await api.logoutOthers();
      setSessions((prev) => prev.filter((s) => s.isCurrent));
      setSessionMsg(
        res.revokedCount > 0
          ? `${res.revokedCount} diğer cihazın oturumu kapatıldı. Bu cihazdaki oturumunuz açık kaldı.`
          : 'Kapatılacak başka aktif cihaz bulunmuyor. Yalnızca bu cihaz aktif.'
      );
      void refreshProfile();
    } catch {
      setSessionMsg('İşlem tamamlanamadı.');
    }
  };

  const handleChangePassword = async () => {
    setPwdMsg(null);
    if (!curPwd || !newPwd) return;
    try {
      const newSession = await api.changePassword(curPwd, newPwd);
      await applySession(newSession);
      setCurPwd('');
      setNewPwd('');
      setShowPwdForm(false);
      setPwdMsg({ text: 'Şifreniz güncellendi ve diğer cihaz oturumları kapatıldı.' });
      void refreshProfile();
    } catch (e: unknown) {
      setPwdMsg({ text: e instanceof Error ? e.message : 'Şifre değiştirilemedi.', isErr: true });
    }
  };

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
              void loadTools();
            }}
            tintColor={theme.colors.primary}
          />
        }
      >
        <Text style={styles.title}>Araçlar & Güvenlik</Text>
        <Text style={styles.subtitle}>Hesap güvenliği, fiyat alarmları, hedefler ve canlı telemetri</Text>

        {/* 0. Account Profile & Cyber Security Card */}
        {user && (
          <View style={styles.card}>
            <View style={styles.profileRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {user.name
                    .split(' ')
                    .map((w) => w[0])
                    .join('')
                    .toUpperCase()
                    .slice(0, 2)}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.profileName}>{user.name}</Text>
                <Text style={styles.profileEmail}>{user.email}</Text>
              </View>
              <View style={styles.secBadge}>
                <Ionicons name="shield-checkmark" size={13} color={theme.colors.primary} />
                <Text style={styles.secBadgeText}>İZOLASYON AKTİF</Text>
              </View>
            </View>

            <View style={styles.secActionsRow}>
              {user.authProvider === 'local' && (
                <TouchableOpacity
                  style={styles.secOutlineBtn}
                  onPress={() => setShowPwdForm((v) => !v)}
                >
                  <Ionicons name="key-outline" size={15} color={theme.colors.text} />
                  <Text style={styles.secOutlineText}>Şifre Değiştir</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.secOutlineBtn}
                onPress={() => void openSessionsModal()}
              >
                <Ionicons name="phone-portrait-outline" size={15} color={theme.colors.gold} />
                <Text style={[styles.secOutlineText, { color: theme.colors.gold }]}>
                  Tüm Cihazlar
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.logoutBtn}
                onPress={() => void logout()}
              >
                <Ionicons name="log-out-outline" size={15} color={theme.colors.danger} />
                <Text style={styles.logoutText}>Çıkış</Text>
              </TouchableOpacity>
            </View>

            {showPwdForm && (
              <View style={{ marginTop: 10, gap: 8 }}>
                <TextInput
                  style={styles.input}
                  value={curPwd}
                  onChangeText={setCurPwd}
                  placeholder="Mevcut şifre"
                  placeholderTextColor={theme.colors.textMuted}
                  secureTextEntry
                />
                <TextInput
                  style={styles.input}
                  value={newPwd}
                  onChangeText={setNewPwd}
                  placeholder="Yeni şifre (8+ karakter, büyük/küçük harf, rakam)"
                  placeholderTextColor={theme.colors.textMuted}
                  secureTextEntry
                />
                <TouchableOpacity style={styles.saveKeyBtn} onPress={() => void handleChangePassword()}>
                  <Text style={[styles.saveKeyText, { textAlign: 'center' }]}>Şifreyi Güncelle</Text>
                </TouchableOpacity>
              </View>
            )}
            {pwdMsg && (
              <Text
                style={[
                  styles.savedMsg,
                  pwdMsg.isErr && { color: theme.colors.danger },
                ]}
              >
                {pwdMsg.text}
              </Text>
            )}

            {auditLogs.length > 0 && (
              <View style={styles.auditBox}>
                <Text style={styles.auditTitle}>Son Güvenlik Kayıtlarınız</Text>
                {auditLogs.slice(0, 3).map((log) => (
                  <View key={log.id} style={styles.auditRow}>
                    <Text style={styles.auditEvent}>{log.event.replace(/_/g, ' ')}</Text>
                    <Text style={styles.auditMeta}>
                      IP: {log.ipMasked} • {formatRelativeTime(log.createdAt)}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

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

      {/* Active Devices & Sessions Management Modal */}
      <Modal
        visible={sessionsOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSessionsOpen(false)}
      >
        <View style={[styles.modalOverlay, !isMobile && { justifyContent: 'center', padding: 20 }]}>
          <View
            style={[
              styles.modalSheet,
              !isMobile && { maxWidth: 500, width: '100%', alignSelf: 'center', borderRadius: 24 },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Aktif Cihazlarım & Oturumlar</Text>
              <TouchableOpacity onPress={() => setSessionsOpen(false)} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSub}>
              Hesabınıza bağlı tüm cihazları görebilir, bu cihazdan çıkış yapmadan diğer cihazları güvenle kapatabilirsiniz.
            </Text>

            {sessionMsg && <Text style={styles.sessionToast}>{sessionMsg}</Text>}

            {loadingSessions ? (
              <View style={{ paddingVertical: 30, alignItems: 'center' }}>
                <ActivityIndicator color={theme.colors.primary} />
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 280 }} showsVerticalScrollIndicator={false}>
                <View style={{ gap: 8 }}>
                  {sessions.map((s) => (
                    <View key={s.id} style={styles.sessionRow}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Ionicons name="hardware-chip-outline" size={15} color={theme.colors.textSecondary} />
                          <Text style={styles.itemTitle} numberOfLines={1}>
                            {s.device}
                          </Text>
                          {s.isCurrent && (
                            <View style={styles.thisDevicePill}>
                              <Text style={styles.thisDeviceText}>BU CİHAZ</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.itemSub}>
                          IP: {s.ipMasked} • {formatRelativeTime(s.createdAt)}
                        </Text>
                      </View>
                      {!s.isCurrent && (
                        <TouchableOpacity
                          style={styles.revokeOneBtn}
                          onPress={() => void handleRevokeOneSession(s.id)}
                        >
                          <Text style={styles.revokeOneText}>Kapat</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ))}
                  {sessions.length === 0 && (
                    <Text style={[styles.itemSub, { textAlign: 'center', paddingVertical: 16 }]}>
                      Aktif cihaz bilgisi bulunamadı.
                    </Text>
                  )}
                </View>
              </ScrollView>
            )}

            <View style={{ gap: 8, marginTop: 16 }}>
              <TouchableOpacity
                style={styles.logoutOthersBtn}
                onPress={() => void handleLogoutOthersOnly()}
              >
                <Ionicons name="shield-checkmark-outline" size={17} color="#062016" />
                <Text style={styles.logoutOthersText}>Diğer Tüm Cihazları Kapat (Bunu Açık Tut)</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.logoutAllDangerBtn}
                onPress={() => {
                  setSessionsOpen(false);
                  void logoutAll();
                }}
              >
                <Text style={styles.logoutAllDangerText}>Bu Cihaz Dahil Tüm Oturumlardan Çıkış Yap</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginBottom: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: theme.colors.primary,
    fontSize: 16,
    fontWeight: '800',
  },
  profileName: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  profileEmail: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
  },
  secBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.primarySoft,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 8,
  },
  secBadgeText: {
    color: theme.colors.primary,
    fontSize: 9,
    fontWeight: '800',
  },
  secActionsRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  secOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.bgSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
  },
  secOutlineText: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(244,63,94,0.35)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  logoutText: {
    color: theme.colors.danger,
    fontSize: 12,
    fontWeight: '800',
  },
  auditBox: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    gap: 6,
  },
  auditTitle: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  auditRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  auditEvent: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  auditMeta: {
    color: theme.colors.textMuted,
    fontSize: 10.5,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: theme.colors.bgSecondary,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  modalTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '800',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.cardElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSub: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  sessionToast: {
    color: theme.colors.primary,
    backgroundColor: theme.colors.primarySoft,
    padding: 9,
    borderRadius: 10,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 10,
  },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 10,
  },
  thisDevicePill: {
    backgroundColor: theme.colors.primarySoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  thisDeviceText: {
    color: theme.colors.primary,
    fontSize: 9,
    fontWeight: '800',
  },
  revokeOneBtn: {
    backgroundColor: theme.colors.dangerSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  revokeOneText: {
    color: theme.colors.danger,
    fontSize: 11.5,
    fontWeight: '700',
  },
  logoutOthersBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: theme.colors.primary,
    borderRadius: 12,
    paddingVertical: 12,
  },
  logoutOthersText: {
    color: '#062016',
    fontSize: 13,
    fontWeight: '800',
  },
  logoutAllDangerBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: theme.colors.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(244,63,94,0.3)',
  },
  logoutAllDangerText: {
    color: theme.colors.danger,
    fontSize: 12,
    fontWeight: '700',
  },
});
