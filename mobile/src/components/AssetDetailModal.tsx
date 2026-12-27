import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CurrencyCode, EnrichedAsset } from '../types';
import { theme } from '../theme/theme';
import { formatMoney, formatPercent, getCategoryInfo } from '../utils/format';
import { api } from '../services/api';
import { useResponsive } from '../hooks/useResponsive';

interface AssetDetailModalProps {
  asset: EnrichedAsset | null;
  currency: CurrencyCode;
  privacyMode: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

export const AssetDetailModal: React.FC<AssetDetailModalProps> = ({
  asset,
  currency,
  privacyMode,
  onClose,
  onUpdated,
}) => {
  const { isMobile } = useResponsive();
  const [quantity, setQuantity] = useState('');
  const [avgCost, setAvgCost] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!asset) return;
    setQuantity(String(asset.quantity));
    setAvgCost(String(asset.avgCost));
    setManualPrice(asset.manualPrice != null ? String(asset.manualPrice) : '');
    setNotes(asset.notes || '');
  }, [asset]);

  if (!asset) return null;

  const cat = getCategoryInfo(asset.category);
  const isManual = cat.isManual;
  const isProfit = asset.profitLossDisplay >= 0;

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.updateAsset(asset.id, {
        quantity: Number(quantity.replace(',', '.')),
        avgCost: Number(avgCost.replace(',', '.')),
        manualPrice: isManual && manualPrice ? Number(manualPrice.replace(',', '.')) : undefined,
        notes,
      });
      onUpdated();
      onClose();
    } catch {
      // handled silently
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const confirmDelete = async () => {
      await api.deleteAsset(asset.id);
      onUpdated();
      onClose();
    };

    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(`${asset.name} portföyden silinsin mi?`)) {
        await confirmDelete();
      }
      return;
    }

    Alert.alert('Varlığı Sil', `${asset.name} portföyden kaldırılsın mı?`, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Sil', style: 'destructive', onPress: () => void confirmDelete() },
    ]);
  };

  return (
    <Modal visible={Boolean(asset)} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.overlay, !isMobile && { justifyContent: 'center', padding: 20 }]}>
        <View
          style={[
            styles.sheet,
            !isMobile && { maxWidth: 520, width: '100%', alignSelf: 'center', borderRadius: 24 },
          ]}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <View style={[styles.iconBox, { backgroundColor: `${cat.color}24` }]}>
                <Ionicons name={cat.icon as keyof typeof Ionicons.glyphMap} size={20} color={cat.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title} numberOfLines={1}>
                  {asset.name}
                </Text>
                <Text style={styles.sub}>
                  {asset.symbol} • {cat.label}
                  {asset.locationOrMeta ? ` • ${asset.locationOrMeta}` : ''}
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Summary Grid */}
            <View style={styles.kpiGrid}>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiLabel}>Toplam Değer</Text>
                <Text style={styles.kpiVal}>
                  {formatMoney(asset.totalValueDisplay, currency, { hide: privacyMode, decimals: 0 })}
                </Text>
              </View>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiLabel}>Birim Fiyat ({asset.currency})</Text>
                <Text style={styles.kpiVal}>
                  {formatMoney(asset.currentPrice, asset.currency, { hide: privacyMode })}
                </Text>
              </View>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiLabel}>Net Kâr / Zarar</Text>
                <Text style={[styles.kpiVal, { color: isProfit ? theme.colors.primary : theme.colors.danger }]}>
                  {formatPercent(asset.profitLossPercent)}
                </Text>
              </View>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiLabel}>Portföy Ağırlığı</Text>
                <Text style={styles.kpiVal}>%{asset.weightPercent.toFixed(1)}</Text>
              </View>
            </View>

            {/* Quick Edit Form */}
            <Text style={styles.sectionTitle}>Pozisyonu Güncelle</Text>
            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Miktar</Text>
                <TextInput
                  style={styles.input}
                  value={quantity}
                  onChangeText={setQuantity}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Alış Maliyeti ({asset.currency})</Text>
                <TextInput
                  style={styles.input}
                  value={avgCost}
                  onChangeText={setAvgCost}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>

            {isManual && (
              <View>
                <Text style={styles.label}>Güncel Değerleme ({asset.currency})</Text>
                <TextInput
                  style={styles.input}
                  value={manualPrice}
                  onChangeText={setManualPrice}
                  keyboardType="decimal-pad"
                />
              </View>
            )}

            <Text style={styles.label}>Notlar</Text>
            <TextInput
              style={[styles.input, { height: 64, textAlignVertical: 'top' }]}
              value={notes}
              onChangeText={setNotes}
              multiline
            />

            <View style={styles.actionsRow}>
              <TouchableOpacity style={styles.deleteBtn} onPress={handleDelete}>
                <Ionicons name="trash-outline" size={18} color={theme.colors.danger} />
                <Text style={styles.deleteText}>Sil</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleSave} disabled={saving}>
                {saving ? (
                  <ActivityIndicator color="#062016" />
                ) : (
                  <Text style={styles.saveText}>Değişiklikleri Kaydet</Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: theme.colors.bgSecondary,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 26,
    maxHeight: '88%',
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    marginRight: 8,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '800',
  },
  sub: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.cardElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  kpiBox: {
    width: '48%',
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  kpiLabel: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  kpiVal: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 4,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 6,
  },
  row2: {
    flexDirection: 'row',
    gap: 10,
  },
  label: {
    color: theme.colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '600',
    marginBottom: 5,
    marginTop: 6,
  },
  input: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    color: theme.colors.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(244, 63, 94, 0.3)',
  },
  deleteText: {
    color: theme.colors.danger,
    fontWeight: '700',
    fontSize: 14,
  },
  saveBtn: {
    flex: 1,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
  },
  saveText: {
    color: '#062016',
    fontWeight: '800',
    fontSize: 14.5,
  },
});
