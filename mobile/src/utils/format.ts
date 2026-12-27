import { AssetCategory, CurrencyCode } from '../types';

export const CURRENCY_SYMBOL: Record<CurrencyCode, string> = {
  TRY: '₺',
  USD: '$',
  EUR: '€',
};

export function formatMoney(
  value: number,
  currency: CurrencyCode = 'TRY',
  options: { compact?: boolean; hide?: boolean; decimals?: number } = {}
): string {
  if (options.hide) return '••••••';
  if (!Number.isFinite(value)) return `${CURRENCY_SYMBOL[currency]}0`;

  const sym = CURRENCY_SYMBOL[currency] || '₺';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';

  if (options.compact) {
    if (abs >= 1_000_000_000) return `${sign}${sym}${(abs / 1_000_000_000).toFixed(2)}Mr`;
    if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(2)}Mn`;
    if (abs >= 100_000) return `${sign}${sym}${(abs / 1_000).toFixed(1)}B`;
  }

  const decimals = options.decimals ?? (abs >= 1000 ? 0 : abs >= 1 ? 2 : 4);
  const formatted = abs.toLocaleString('tr-TR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return currency === 'TRY' ? `${sign}${formatted} ${sym}` : `${sign}${sym}${formatted}`;
}

export function formatPercent(value: number, showPlus = true): string {
  if (!Number.isFinite(value)) return '%0,00';
  const sign = value > 0 && showPlus ? '+' : value < 0 ? '-' : '';
  return `${sign}%${Math.abs(value).toFixed(2).replace('.', ',')}`;
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  if (Number.isNaN(diffMs) || diffMs < 0) return 'Az önce';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Az önce';
  if (mins < 60) return `${mins} dk önce`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} sa önce`;
  const days = Math.floor(hours / 24);
  return `${days} gün önce`;
}

export interface CategoryDisplayInfo {
  key: AssetCategory;
  label: string;
  shortLabel: string;
  icon: string;
  color: string;
  isManual: boolean;
}

export const CATEGORIES: CategoryDisplayInfo[] = [
  { key: 'stock', label: 'Hisse Senedi', shortLabel: 'Hisse', icon: 'trending-up', color: '#6366F1', isManual: false },
  { key: 'crypto', label: 'Kripto Para', shortLabel: 'Kripto', icon: 'logo-bitcoin', color: '#F59E0B', isManual: false },
  { key: 'gold_commodity', label: 'Altın & Emtia', shortLabel: 'Altın', icon: 'diamond', color: '#EAB308', isManual: false },
  { key: 'forex', label: 'Döviz', shortLabel: 'Döviz', icon: 'cash', color: '#10B981', isManual: false },
  { key: 'real_estate', label: 'Gayrimenkul', shortLabel: 'Ev/Arsa', icon: 'home', color: '#EC4899', isManual: true },
  { key: 'vehicle', label: 'Araç / Taşıt', shortLabel: 'Araç', icon: 'car-sport', color: '#3B82F6', isManual: true },
  { key: 'cash_other', label: 'Nakit & Diğer', shortLabel: 'Nakit', icon: 'wallet', color: '#8B5CF6', isManual: true },
];

export function getCategoryInfo(category: AssetCategory): CategoryDisplayInfo {
  return CATEGORIES.find((c) => c.key === category) || CATEGORIES[0];
}
