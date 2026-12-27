import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AssetCategory, CurrencyCode, SearchSymbolResult } from '../types';
import { theme } from '../theme/theme';
import { CATEGORIES, getCategoryInfo } from '../utils/format';
import { api } from '../services/api';
import { useResponsive } from '../hooks/useResponsive';

interface AddAssetModalProps {
  visible: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export const AddAssetModal: React.FC<AddAssetModalProps> = ({ visible, onClose, onCreated }) => {
  const { isMobile } = useResponsive();
  const [category, setCategory] = useState<AssetCategory>('stock');
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<SearchSymbolResult[]>([]);
  const [searching, setSearching] = useState(false);

  const [symbol, setSymbol] = useState('');
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [avgCost, setAvgCost] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('TRY');
  const [locationOrMeta, setLocationOrMeta] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const catInfo = getCategoryInfo(category);
  const isManual = catInfo.isManual;

  useEffect(() => {
    if (!visible) return;
    if (isManual) {
      setSuggestions([]);
      setCurrency('TRY');
      return;
    }
    const timer = setTimeout(() => {
      setSearching(true);
      api
        .searchSymbols(searchQuery, category)
        .then((res) => setSuggestions(res.results))
        .catch(() => setSuggestions([]))
        .finally(() => setSearching(false));
    }, 260);
    return () => clearTimeout(timer);
  }, [searchQuery, category, visible, isManual]);

  const handleSelectSuggestion = (item: SearchSymbolResult) => {
    setSymbol(item.symbol);
    setName(item.name);
    setCurrency(item.currency);
    setLocationOrMeta(item.exchange || '');
    setSearchQuery('');
  };

  const resetForm = () => {
    setSymbol('');
    setName('');
    setQuantity('1');
    setAvgCost('');
    setManualPrice('');
    setLocationOrMeta('');
    setNotes('');
    setSearchQuery('');
    setError(null);
  };

  const handleSubmit = async () => {
    setError(null);
    if (!name.trim()) {
      setError('Lütfen varlık adını girin veya listeden seçin.');
      return;
    }
    const qtyNum = Number(quantity.replace(',', '.'));
    const costNum = Number((avgCost || '0').replace(',', '.'));
    const manualNum = manualPrice ? Number(manualPrice.replace(',', '.')) : undefined;

    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setError('Geçerli bir miktar girin.');
      return;
    }
    if (isManual && (manualNum === undefined || !Number.isFinite(manualNum))) {
      setError('Taşınmaz/Araç/Nakit için güncel tahmini değer girin.');
      return;
    }

    setSaving(true);
    try {
      await api.createAsset({
        symbol: symbol.trim() || undefined,
        name: name.trim(),
        category,
        quantity: qtyNum,
        avgCost: Number.isFinite(costNum) ? costNum : 0,
        currency,
        manualPrice: manualNum,
        locationOrMeta: locationOrMeta.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      resetForm();
      onCreated();
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Varlık eklenemedi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.overlay, !isMobile && { justifyContent: 'center', padding: 20 }]}
      >
        <View
          style={[
            styles.sheet,
            !isMobile && { maxWidth: 540, width: '100%', alignSelf: 'center', borderRadius: 24 },
          ]}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>Yeni Varlık Ekle</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
            {/* Category Selector */}
            <Text style={styles.label}>Varlık Türü</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
              <View style={styles.catRow}>
                {CATEGORIES.map((c) => {
                  const active = c.key === category;
                  return (
                    <TouchableOpacity
                      key={c.key}
                      style={[
                        styles.catChip,
                        active && { backgroundColor: `${c.color}25`, borderColor: c.color },
                      ]}
                      onPress={() => {
                        setCategory(c.key);
                        setSymbol('');
                        setName('');
                        setError(null);
                      }}
                    >
                      <Ionicons
                        name={c.icon as keyof typeof Ionicons.glyphMap}
                        size={15}
                        color={active ? c.color : theme.colors.textSecondary}
                      />
                      <Text style={[styles.catText, active && { color: theme.colors.text }]}>
                        {c.shortLabel}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>

            {/* Live Market Search for tradable assets */}
            {!isManual && (
              <View style={{ marginBottom: 14 }}>
                <Text style={styles.label}>Canlı Piyasa Sembolü Ara (BIST, NASDAQ, Kripto, Altın, Döviz)</Text>
                <View style={styles.searchBox}>
                  <Ionicons name="search" size={16} color={theme.colors.textMuted} />
                  <TextInput
                    style={styles.searchInput}
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder="Örn: AAPL, THYAO, BTC, Gram Altın, USD..."
                    placeholderTextColor={theme.colors.textMuted}
                  />
                  {searching && <ActivityIndicator size="small" color={theme.colors.primary} />}
                </View>

                {suggestions.length > 0 && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                    <View style={styles.suggRow}>
                      {suggestions.slice(0, 8).map((s) => (
                        <TouchableOpacity
                          key={s.symbol}
                          style={[
                            styles.suggChip,
                            symbol === s.symbol && styles.suggChipActive,
                          ]}
                          onPress={() => handleSelectSuggestion(s)}
                        >
                          <Text style={styles.suggSym}>{s.symbol.replace('.IS', '')}</Text>
                          <Text style={styles.suggName} numberOfLines={1}>
                            {s.name}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </ScrollView>
                )}
              </View>
            )}

            {/* Form Fields */}
            <View style={styles.row2}>
              {!isManual && (
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Sembol</Text>
                  <TextInput
                    style={styles.input}
                    value={symbol}
                    onChangeText={setSymbol}
                    placeholder="Örn: NVDA / BTC"
                    placeholderTextColor={theme.colors.textMuted}
                    autoCapitalize="characters"
                  />
                </View>
              )}
              <View style={{ flex: 1.7 }}>
                <Text style={styles.label}>
                  {category === 'real_estate'
                    ? 'Taşınmaz Adı'
                    : category === 'vehicle'
                    ? 'Araç Marka / Model'
                    : 'Varlık Adı'}
                </Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder={
                    category === 'real_estate'
                      ? 'Örn: Beşiktaş 2+1 Daire'
                      : category === 'vehicle'
                      ? 'Örn: Tesla Model Y'
                      : 'Örn: Apple Inc.'
                  }
                  placeholderTextColor={theme.colors.textMuted}
                />
              </View>
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Miktar / Adet</Text>
                <TextInput
                  style={styles.input}
                  value={quantity}
                  onChangeText={setQuantity}
                  keyboardType="decimal-pad"
                  placeholder="1"
                  placeholderTextColor={theme.colors.textMuted}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Alış Maliyeti (Birim)</Text>
                <TextInput
                  style={styles.input}
                  value={avgCost}
                  onChangeText={setAvgCost}
                  keyboardType="decimal-pad"
                  placeholder="Örn: 2500"
                  placeholderTextColor={theme.colors.textMuted}
                />
              </View>
            </View>

            {isManual && (
              <View style={{ marginBottom: 12 }}>
                <Text style={styles.label}>Güncel Tahmini Piyasa Değeri (Birim)</Text>
                <TextInput
                  style={styles.input}
                  value={manualPrice}
                  onChangeText={setManualPrice}
                  keyboardType="decimal-pad"
                  placeholder="Örn: 8500000"
                  placeholderTextColor={theme.colors.textMuted}
                />
              </View>
            )}

            <Text style={styles.label}>Para Birimi</Text>
            <View style={styles.currRow}>
              {(['TRY', 'USD', 'EUR'] as CurrencyCode[]).map((c) => (
                <TouchableOpacity
                  key={c}
                  style={[styles.currBtn, currency === c && styles.currBtnActive]}
                  onPress={() => setCurrency(c)}
                >
                  <Text style={[styles.currText, currency === c && styles.currTextActive]}>{c}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>
              {category === 'real_estate'
                ? 'Konum & m² Bilgisi'
                : category === 'vehicle'
                ? 'Model Yılı & Kilometre'
                : 'Borsa / Saklama Yeri (Opsiyonel)'}
            </Text>
            <TextInput
              style={styles.input}
              value={locationOrMeta}
              onChangeText={setLocationOrMeta}
              placeholder={
                category === 'real_estate'
                  ? 'İstanbul / Beşiktaş • 110 m²'
                  : category === 'vehicle'
                  ? '2024 Model • 12.000 km'
                  : 'Örn: NASDAQ, Binance, Midas'
              }
              placeholderTextColor={theme.colors.textMuted}
            />

            <Text style={styles.label}>Notlar (Opsiyonel)</Text>
            <TextInput
              style={[styles.input, { height: 64, textAlignVertical: 'top' }]}
              value={notes}
              onChangeText={setNotes}
              multiline
              placeholder="Kira geliri, uzun vadeli hedef veya hatırlatma..."
              placeholderTextColor={theme.colors.textMuted}
            />

            {error && <Text style={styles.errorText}>{error}</Text>}

            <TouchableOpacity
              style={[styles.submitBtn, saving && { opacity: 0.65 }]}
              onPress={handleSubmit}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#062016" />
              ) : (
                <Text style={styles.submitText}>Portföye Ekle</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: theme.colors.bgSecondary,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    maxHeight: '90%',
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignSelf: 'center',
    marginBottom: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  title: {
    color: theme.colors.text,
    fontSize: 19,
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
  label: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 6,
  },
  catRow: {
    flexDirection: 'row',
    gap: 8,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  catText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: theme.colors.text,
    height: 44,
    fontSize: 13.5,
  },
  suggRow: {
    flexDirection: 'row',
    gap: 8,
  },
  suggChip: {
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
    maxWidth: 150,
  },
  suggChipActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySoft,
  },
  suggSym: {
    color: theme.colors.text,
    fontSize: 12.5,
    fontWeight: '800',
  },
  suggName: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  row2: {
    flexDirection: 'row',
    gap: 10,
  },
  input: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    color: theme.colors.text,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    marginBottom: 8,
  },
  currRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  currBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
  },
  currBtnActive: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: theme.colors.primary,
  },
  currText: {
    color: theme.colors.textSecondary,
    fontWeight: '700',
    fontSize: 13,
  },
  currTextActive: {
    color: theme.colors.primary,
  },
  errorText: {
    color: theme.colors.danger,
    fontSize: 12.5,
    fontWeight: '600',
    marginVertical: 8,
  },
  submitBtn: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 10,
  },
  submitText: {
    color: '#062016',
    fontSize: 15,
    fontWeight: '800',
  },
});
