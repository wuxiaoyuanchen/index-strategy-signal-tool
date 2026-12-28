import { calculateMACD, calculateRSI } from '../indicators';
import type { IConfigurableStrategy, StrategyParamSpec } from './types';
import { buildSignal, clamp, defineStrategy, fmt, seriesValue } from './utils';

export const MACD_RSI_KEY = 'MACD_RSI';

export const MACD_RSI_PARAM_SPECS: StrategyParamSpec[] = [
  { key: 'fast', label: 'MACD 快线周期', defaultValue: 12, min: 2, max: 60, integer: true },
  { key: 'slow', label: 'MACD 慢线周期', defaultValue: 26, min: 3, max: 120, integer: true },
  { key: 'signal', label: 'MACD 信号线周期', defaultValue: 9, min: 2, max: 60, integer: true },
  { key: 'rsiPeriod', label: 'RSI 周期', defaultValue: 14, min: 2, max: 60, integer: true },
  { key: 'overbought', label: 'RSI 超买阈值', defaultValue: 70, min: 50, max: 95, integer: true },
  { key: 'oversold', label: 'RSI 超卖阈值', defaultValue: 30, min: 5, max: 50, integer: true },
];

/**
 * MACD + RSI 组合策略
 * - MACD 金叉（DIF 上穿 DEA）且 RSI 未超买 → BUY
 * - MACD 死叉（DIF 下穿 DEA）且 RSI 未超卖 → SELL
 * - 其余情况 → HOLD
 */
export const macdRsiStrategy: IConfigurableStrategy = defineStrategy({
  key: MACD_RSI_KEY,
  name: 'MACD+RSI 组合策略',
  description: 'MACD 金叉配合 RSI 未超买时买入；MACD 死叉配合 RSI 未超卖时卖出。',
  requiredIndicators: ['MACD', 'RSI'],
  paramSpecs: MACD_RSI_PARAM_SPECS,
  evaluate({ kline, meta, params }) {
    if (kline.length < 2) return null;
    const slow = Math.max(params.slow, params.fast + 1);
    const overbought = Math.max(params.overbought, params.oversold + 5);

    const macd = calculateMACD(kline, params.fast, slow, params.signal);
    const rsi = calculateRSI(kline, params.rsiPeriod);

    const difCurr = seriesValue(macd.series?.dif, -1);
    const difPrev = seriesValue(macd.series?.dif, -2);
    const deaCurr = seriesValue(macd.series?.dea, -1);
    const deaPrev = seriesValue(macd.series?.dea, -2);
    const histCurr = seriesValue(macd.series?.hist, -1);
    const rsiCurr = seriesValue(rsi.values, -1);
    if (
      difCurr === null ||
      difPrev === null ||
      deaCurr === null ||
      deaPrev === null ||
      histCurr === null ||
      rsiCurr === null
    ) {
      return null;
    }

    const evidence = [
      `DIF=${fmt(difCurr, 3)}（前值 ${fmt(difPrev, 3)}），DEA=${fmt(deaCurr, 3)}（前值 ${fmt(deaPrev, 3)}）`,
      `MACD 柱=${fmt(histCurr, 3)}`,
      `RSI(${params.rsiPeriod})=${fmt(rsiCurr, 1)}，超买阈值 ${overbought}，超卖阈值 ${params.oversold}`,
    ];

    const goldenCross = difPrev <= deaPrev && difCurr > deaCurr;
    const deathCross = difPrev >= deaPrev && difCurr < deaCurr;

    if (goldenCross) {
      if (rsiCurr >= overbought) {
        return buildSignal({
          strategy: macdRsiStrategy,
          meta,
          kline,
          direction: 'HOLD',
          confidence: 40,
          reason: `MACD 金叉但 RSI=${fmt(rsiCurr, 1)} 已超买，暂不追多`,
          evidence,
          riskLevel: 'high',
          riskNotes: ['RSI 处于超买区，金叉信号可能面临回调'],
        });
      }
      const rsiBonus = rsiCurr >= 40 && rsiCurr <= 65 ? 10 : rsiCurr < 30 ? 5 : 0;
      const histBonus = histCurr > 0 ? 8 : 0;
      const confidence = clamp(66 + rsiBonus + histBonus, 60, 92);
      const riskLevel = rsiCurr < params.oversold ? 'high' : rsiCurr < 40 ? 'medium' : 'low';
      const riskNotes = ['MACD 与 RSI 属趋势类指标，横盘震荡中易出现假信号'];
      if (rsiCurr < params.oversold) {
        riskNotes.push(`RSI=${fmt(rsiCurr, 1)} 处于超卖区，虽未超买但反弹持续性需观察`);
      }
      return buildSignal({
        strategy: macdRsiStrategy,
        meta,
        kline,
        direction: 'BUY',
        confidence,
        reason: `MACD 金叉且 RSI=${fmt(rsiCurr, 1)} 未超买，多头信号成立`,
        evidence,
        riskLevel,
        riskNotes,
      });
    }

    if (deathCross) {
      if (rsiCurr <= params.oversold) {
        return buildSignal({
          strategy: macdRsiStrategy,
          meta,
          kline,
          direction: 'HOLD',
          confidence: 40,
          reason: `MACD 死叉但 RSI=${fmt(rsiCurr, 1)} 已超卖，暂不追空`,
          evidence,
          riskLevel: 'high',
          riskNotes: ['RSI 处于超卖区，死叉信号可能临近反弹'],
        });
      }
      const rsiBonus = rsiCurr >= 35 && rsiCurr <= 60 ? 10 : rsiCurr > 70 ? 5 : 0;
      const histBonus = histCurr < 0 ? 8 : 0;
      const confidence = clamp(66 + rsiBonus + histBonus, 60, 92);
      const riskLevel = rsiCurr > overbought ? 'high' : rsiCurr > 60 ? 'medium' : 'low';
      const riskNotes = ['MACD 与 RSI 属趋势类指标，横盘震荡中易出现假信号'];
      if (rsiCurr > overbought) {
        riskNotes.push(`RSI=${fmt(rsiCurr, 1)} 处于超买区，需防高位回落`);
      }
      return buildSignal({
        strategy: macdRsiStrategy,
        meta,
        kline,
        direction: 'SELL',
        confidence,
        reason: `MACD 死叉且 RSI=${fmt(rsiCurr, 1)} 未超卖，空头信号成立`,
        evidence,
        riskLevel,
        riskNotes,
      });
    }

    return buildSignal({
      strategy: macdRsiStrategy,
      meta,
      kline,
      direction: 'HOLD',
      confidence: 35,
      reason: 'MACD 未出现金叉/死叉，组合条件未触发',
      evidence,
      riskLevel: rsiCurr >= overbought || rsiCurr <= params.oversold ? 'medium' : 'low',
      riskNotes: ['等待 MACD 与 RSI 形成共振信号'],
    });
  },
});
