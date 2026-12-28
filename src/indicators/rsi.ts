import type { IIndicator, IndicatorResult, KLine } from '../types';
import { lastPointValue, normalizeInt, resolveIntParam, toIndicatorPoints } from './utils';

export const DEFAULT_RSI_PERIOD = 14;

/**
 * 相对强弱指标 RSI(period)，Wilder 平滑口径，取值 [0, 100]
 * - 首 period 根涨跌幅的算术平均作为种子
 * - 之后 avgGain = (prevAvgGain * (period - 1) + gain) / period，avgLoss 同理
 * - 前 period 根为 null（需要 period 个涨跌幅）
 * - avgLoss = 0 且 avgGain > 0 → 100；两者均为 0 → 50
 */
export function calculateRSI(kline: KLine[], period: number = DEFAULT_RSI_PERIOD): IndicatorResult {
  const p = normalizeInt(period, DEFAULT_RSI_PERIOD);
  const values: Array<number | null> = new Array<number | null>(kline.length).fill(null);

  if (kline.length > p) {
    let gainSum = 0;
    let lossSum = 0;
    for (let i = 1; i <= p; i += 1) {
      const diff = kline[i].close - kline[i - 1].close;
      if (diff >= 0) gainSum += diff;
      else lossSum += -diff;
    }
    let avgGain = gainSum / p;
    let avgLoss = lossSum / p;

    const toRsi = (gain: number, loss: number): number => {
      if (loss === 0) return gain === 0 ? 50 : 100;
      const rs = gain / loss;
      return 100 - 100 / (1 + rs);
    };

    values[p] = toRsi(avgGain, avgLoss);
    for (let i = p + 1; i < kline.length; i += 1) {
      const diff = kline[i].close - kline[i - 1].close;
      const gain = diff > 0 ? diff : 0;
      const loss = diff < 0 ? -diff : 0;
      avgGain = (avgGain * (p - 1) + gain) / p;
      avgLoss = (avgLoss * (p - 1) + loss) / p;
      values[i] = toRsi(avgGain, avgLoss);
    }
  }

  const points = toIndicatorPoints(kline, values);
  const latest = lastPointValue(points);

  return {
    key: 'RSI',
    name: `RSI(${p})`,
    values: points,
    latest: { rsi: latest, value: latest },
    params: { period: p },
  };
}

export const rsiIndicator: IIndicator = {
  key: 'RSI',
  name: '相对强弱指标',
  defaultParams: { period: DEFAULT_RSI_PERIOD },
  calculate(kline, params) {
    return calculateRSI(kline, resolveIntParam(params, 'period', DEFAULT_RSI_PERIOD));
  },
};

