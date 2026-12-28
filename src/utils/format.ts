import type { Market } from '../types';

export type MarketFilter = Market | 'ALL';

export const MARKET_FILTERS: { key: MarketFilter; label: string }[] = [
  { key: 'ALL', label: '全部' },
  { key: 'CN', label: 'A股' },
  { key: 'HK', label: '港股' },
  { key: 'US', label: '美股' },
  { key: 'JP', label: '日本' },
];

export const MARKET_LABELS: Record<MarketFilter, string> = {
  ALL: '全部市场',
  CN: 'A股',
  HK: '港股',
  US: '美股',
  JP: '日本',
};

export const CURRENCY_SYMBOLS: Record<string, string> = {
  CNY: '¥',
  HKD: 'HK$',
  USD: '$',
  JPY: '¥',
};

export function formatPrice(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatSigned(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--';
  const sign = value > 0 ? '+' : '';
  return `${sign}${formatPrice(value, digits)}`;
}

export function formatPct(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(digits)}%`;
}

export function formatVolume(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--';
  const abs = Math.abs(value);
  if (abs >= 1e8) return `${(value / 1e8).toFixed(2)}亿`;
  if (abs >= 1e4) return `${(value / 1e4).toFixed(2)}万`;
  return value.toFixed(0);
}

export function currencySymbol(currency: string | undefined): string {
  return (currency && CURRENCY_SYMBOLS[currency]) || '';
}

export function changeToneClass(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value === 0) {
    return 'text-slate-400';
  }
  // 沿用项目既有 up/down 配色（红涨绿跌）
  return value > 0 ? 'text-up' : 'text-down';
}
