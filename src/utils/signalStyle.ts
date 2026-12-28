import type { RiskLevel, SignalDirection, SignalStrength } from '../types';

export interface SignalDirectionStyle {
  label: string;
  short: string;
  /** 圆点/状态色（买入绿 / 卖出红 / 持有灰） */
  dotClass: string;
  badgeClass: string;
  textClass: string;
  borderClass: string;
  ringClass: string;
  /** 卡片底色 */
  surfaceClass: string;
  /** ECharts / 进度条用十六进制色 */
  hex: string;
}

export const DIRECTION_STYLE: Record<SignalDirection, SignalDirectionStyle> = {
  BUY: {
    label: '买入',
    short: '买',
    dotClass: 'bg-emerald-400',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    textClass: 'text-emerald-300',
    borderClass: 'border-emerald-500/30',
    ringClass: 'ring-emerald-500/30',
    surfaceClass: 'from-emerald-500/10 to-transparent',
    hex: '#34d399',
  },
  SELL: {
    label: '卖出',
    short: '卖',
    dotClass: 'bg-rose-400',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    textClass: 'text-rose-300',
    borderClass: 'border-rose-500/30',
    ringClass: 'ring-rose-500/30',
    surfaceClass: 'from-rose-500/10 to-transparent',
    hex: '#fb7185',
  },
  HOLD: {
    label: '持有',
    short: '持',
    dotClass: 'bg-slate-400',
    badgeClass: 'bg-slate-500/15 text-slate-300 border-slate-500/40',
    textClass: 'text-slate-300',
    borderClass: 'border-slate-600/40',
    ringClass: 'ring-slate-500/30',
    surfaceClass: 'from-slate-500/10 to-transparent',
    hex: '#94a3b8',
  },
};

export interface RiskStyle {
  label: string;
  badgeClass: string;
  textClass: string;
  barClass: string;
  hex: string;
  bars: number;
}

export const RISK_STYLE: Record<RiskLevel, RiskStyle> = {
  low: {
    label: '低风险',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
    textClass: 'text-sky-300',
    barClass: 'bg-sky-400',
    hex: '#38bdf8',
    bars: 1,
  },
  medium: {
    label: '中风险',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    textClass: 'text-amber-300',
    barClass: 'bg-amber-400',
    hex: '#fbbf24',
    bars: 2,
  },
  high: {
    label: '高风险',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    textClass: 'text-rose-300',
    barClass: 'bg-rose-400',
    hex: '#fb7185',
    bars: 3,
  },
};

export const STRENGTH_LABEL: Record<SignalStrength, string> = {
  weak: '弱',
  medium: '中',
  strong: '强',
};

export function directionStyle(direction: SignalDirection): SignalDirectionStyle {
  return DIRECTION_STYLE[direction] ?? DIRECTION_STYLE.HOLD;
}

export function riskStyle(level: RiskLevel): RiskStyle {
  return RISK_STYLE[level] ?? RISK_STYLE.medium;
}
