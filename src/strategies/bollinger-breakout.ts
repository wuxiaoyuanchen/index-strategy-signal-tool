import { calculateBollinger } from '../indicators';
import type { IConfigurableStrategy, StrategyParamSpec } from './types';
import { buildSignal, clamp, defineStrategy, fmt, seriesValue } from './utils';

export const BOLLINGER_BREAKOUT_KEY = 'BOLLINGER_BREAKOUT';

export const BOLLINGER_BREAKOUT_PARAM_SPECS: StrategyParamSpec[] = [
  { key: 'period', label: '布林带周期', defaultValue: 20, min: 2, max: 120, integer: true },
  { key: 'multiplier', label: '标准差倍数', defaultValue: 2, min: 0.5, max: 5, step: 0.1 },
  { key: 'nearMiddlePct', label: '贴近中轨阈值(%)', defaultValue: 1.5, min: 0.1, max: 10, step: 0.1 },
];

/**
 * 布林带突破策略
 * - 收盘价突破上轨 → SELL（均值回归，超买）
 * - 收盘价跌破下轨 → BUY（均值回归，超卖）
 * - 收盘价贴近中轨 → HOLD（趋势不明）
 * - 其余位于轨道内 → HOLD
 */
export const bollingerBreakoutStrategy: IConfigurableStrategy = defineStrategy({
  key: BOLLINGER_BREAKOUT_KEY,
  name: '布林带突破策略',
  description: '价格突破上轨卖出、跌破下轨买入，贴近中轨或位于轨内时持有观望。',
  requiredIndicators: ['BOLL'],
  paramSpecs: BOLLINGER_BREAKOUT_PARAM_SPECS,
  evaluate({ kline, meta, params }) {
    if (kline.length < 2) return null;
    const boll = calculateBollinger(kline, params.period, params.multiplier);
    const upperCurr = seriesValue(boll.series?.upper, -1);
    const middleCurr = seriesValue(boll.series?.middle, -1);
    const lowerCurr = seriesValue(boll.series?.lower, -1);
    if (upperCurr === null || middleCurr === null || lowerCurr === null) {
      return null;
    }
    // 前一根可能尚未走出 period（为 null），此时按首次突破处理
    const upperPrev = seriesValue(boll.series?.upper, -2);
    const lowerPrev = seriesValue(boll.series?.lower, -2);

    const last = kline[kline.length - 1];
    const prev = kline[kline.length - 2];
    const close = last.close;
    const evidence = [
      `收盘价=${fmt(close)}，上轨=${fmt(upperCurr)}，中轨=${fmt(middleCurr)}，下轨=${fmt(lowerCurr)}`,
      `布林带参数 BOLL(${params.period},${params.multiplier})`,
    ];

    if (close > upperCurr) {
      const breachPct = ((close - upperCurr) / upperCurr) * 100;
      const fresh = upperPrev === null || prev.close <= upperPrev;
      const confidence = clamp(62 + breachPct * 12 + (fresh ? 8 : 0), 55, 95);
      const riskLevel = breachPct >= 3 ? 'high' : breachPct >= 1 ? 'medium' : 'low';
      const riskNotes = ['价格突破上轨属于均值回归信号，强趋势行情中可能持续沿上轨运行'];
      if (fresh) riskNotes.push('为首次突破上轨，信号相对有效');
      return buildSignal({
        strategy: bollingerBreakoutStrategy,
        meta,
        kline,
        direction: 'SELL',
        confidence,
        reason: `收盘价突破布林带上轨 ${fmt(breachPct)}%，短线超买`,
        evidence,
        riskLevel,
        riskNotes,
      });
    }

    if (close < lowerCurr) {
      const breachPct = ((lowerCurr - close) / lowerCurr) * 100;
      const fresh = lowerPrev === null || prev.close >= lowerPrev;
      const confidence = clamp(62 + breachPct * 12 + (fresh ? 8 : 0), 55, 95);
      const riskLevel = breachPct >= 3 ? 'high' : breachPct >= 1 ? 'medium' : 'low';
      const riskNotes = ['价格跌破下轨属于均值回归信号，强下跌趋势中可能持续沿下轨运行'];
      if (fresh) riskNotes.push('为首次跌破下轨，信号相对有效');
      return buildSignal({
        strategy: bollingerBreakoutStrategy,
        meta,
        kline,
        direction: 'BUY',
        confidence,
        reason: `收盘价跌破布林带下轨 ${fmt(breachPct)}%，短线超卖`,
        evidence,
        riskLevel,
        riskNotes,
      });
    }

    const midDistancePct = middleCurr === 0 ? 0 : Math.abs((close - middleCurr) / middleCurr) * 100;
    if (midDistancePct <= params.nearMiddlePct) {
      return buildSignal({
        strategy: bollingerBreakoutStrategy,
        meta,
        kline,
        direction: 'HOLD',
        confidence: 45,
        reason: `收盘价距中轨 ${fmt(midDistancePct)}%，贴近中轨，趋势不明`,
        evidence,
        riskLevel: 'low',
        riskNotes: ['价格位于布林带中轨附近，等待方向选择'],
      });
    }

    const bandPositionPct = ((close - lowerCurr) / (upperCurr - lowerCurr)) * 100;
    return buildSignal({
      strategy: bollingerBreakoutStrategy,
      meta,
      kline,
      direction: 'HOLD',
      confidence: 35,
      reason: `收盘价位于布林带内（带宽位置 ${fmt(bandPositionPct, 1)}%），未触发突破`,
      evidence: [...evidence, `带宽位置=${fmt(bandPositionPct, 1)}%`],
      riskLevel: 'medium',
      riskNotes: ['未触及上/下轨，暂无突破信号'],
    });
  },
});
