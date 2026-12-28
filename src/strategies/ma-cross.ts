import { calculateMA } from '../indicators';
import type { IConfigurableStrategy, StrategyParamSpec } from './types';
import { buildSignal, clamp, defineStrategy, fmt, seriesValue } from './utils';

export const MA_CROSS_KEY = 'MA_CROSS';

export const MA_CROSS_PARAM_SPECS: StrategyParamSpec[] = [
  { key: 'shortPeriod', label: '短周期', defaultValue: 5, min: 1, max: 120, integer: true },
  { key: 'longPeriod', label: '长周期', defaultValue: 20, min: 2, max: 250, integer: true },
];

/**
 * 均线交叉策略
 * - 短周期 MA 上穿长周期 MA（金叉）→ BUY
 * - 短周期 MA 下穿长周期 MA（死叉）→ SELL
 * - 未交叉 → HOLD
 */
export const maCrossStrategy: IConfigurableStrategy = defineStrategy({
  key: MA_CROSS_KEY,
  name: '均线交叉策略',
  description: '短周期均线上穿长周期均线买入，下穿卖出；未交叉时持有观望。',
  requiredIndicators: ['MA'],
  paramSpecs: MA_CROSS_PARAM_SPECS,
  evaluate({ kline, meta, params }) {
    if (kline.length < 2) return null;
    const shortPeriod = params.shortPeriod;
    const longPeriod = Math.max(params.longPeriod, shortPeriod + 1);

    const shortMA = calculateMA(kline, shortPeriod);
    const longMA = calculateMA(kline, longPeriod);
    const shortCurr = seriesValue(shortMA.values, -1);
    const shortPrev = seriesValue(shortMA.values, -2);
    const longCurr = seriesValue(longMA.values, -1);
    const longPrev = seriesValue(longMA.values, -2);
    if (shortCurr === null || shortPrev === null || longCurr === null || longPrev === null) {
      return null;
    }

    const last = kline[kline.length - 1];
    const gapPct = longCurr === 0 ? 0 : ((shortCurr - longCurr) / Math.abs(longCurr)) * 100;
    const spreadPct = longPrev === 0 ? 0 : Math.abs((shortPrev - longPrev) / Math.abs(longPrev)) * 100;
    const shortRising = shortCurr > shortPrev;
    const longRising = longCurr > longPrev;
    const evidence = [
      `MA${shortPeriod}=${fmt(shortCurr)}（前值 ${fmt(shortPrev)}）`,
      `MA${longPeriod}=${fmt(longCurr)}（前值 ${fmt(longPrev)}）`,
      `收盘价=${fmt(last.close)}，均线差=${fmt(gapPct)}%`,
    ];

    const goldenCross = shortPrev <= longPrev && shortCurr > longCurr;
    const deathCross = shortPrev >= longPrev && shortCurr < longCurr;

    if (goldenCross) {
      const trendBonus = shortRising && longRising ? 10 : 0;
      const gapBonus = Math.abs(gapPct) >= 0.5 ? 10 : 0;
      const confidence = clamp(68 + trendBonus + gapBonus + Math.min(spreadPct, 10), 60, 95);
      const deviation = longCurr === 0 ? 0 : (last.close - longCurr) / Math.abs(longCurr);
      const riskLevel = deviation > 0.08 ? 'high' : deviation > 0.04 ? 'medium' : 'low';
      const riskNotes = ['均线交叉信号存在滞后性，建议结合成交量确认'];
      if (riskLevel !== 'low') {
        riskNotes.push(`收盘价高于长均线 ${fmt(deviation * 100)}%，短线追高需谨慎`);
      }
      return buildSignal({
        strategy: maCrossStrategy,
        meta,
        kline,
        direction: 'BUY',
        confidence,
        reason: `MA${shortPeriod} 上穿 MA${longPeriod}（金叉），短期动能转强`,
        evidence,
        riskLevel,
        riskNotes,
      });
    }

    if (deathCross) {
      const trendBonus = !shortRising && !longRising ? 10 : 0;
      const gapBonus = Math.abs(gapPct) >= 0.5 ? 10 : 0;
      const confidence = clamp(68 + trendBonus + gapBonus + Math.min(spreadPct, 10), 60, 95);
      const deviation = longCurr === 0 ? 0 : (last.close - longCurr) / Math.abs(longCurr);
      const riskLevel = deviation < -0.08 ? 'high' : deviation < -0.04 ? 'medium' : 'low';
      const riskNotes = ['均线交叉信号存在滞后性，卖出后需关注是否快速反抽'];
      if (riskLevel !== 'low') {
        riskNotes.push(`收盘价低于长均线 ${fmt(Math.abs(deviation) * 100)}%，下跌趋势需注意风险`);
      }
      return buildSignal({
        strategy: maCrossStrategy,
        meta,
        kline,
        direction: 'SELL',
        confidence,
        reason: `MA${shortPeriod} 下穿 MA${longPeriod}（死叉），短期动能转弱`,
        evidence,
        riskLevel,
        riskNotes,
      });
    }

    const above = shortCurr > longCurr;
    return buildSignal({
      strategy: maCrossStrategy,
      meta,
      kline,
      direction: 'HOLD',
      confidence: above ? 45 : 40,
      reason: above
        ? `MA${shortPeriod} 位于 MA${longPeriod} 上方但未出现新的金叉，维持持有`
        : `MA${shortPeriod} 位于 MA${longPeriod} 下方但未出现新的死叉，保持观望`,
      evidence,
      riskLevel: 'medium',
      riskNotes: ['均线未交叉，趋势信号不明确'],
    });
  },
});
