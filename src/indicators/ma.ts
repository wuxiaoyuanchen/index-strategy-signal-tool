import type { IIndicator, IndicatorResult, KLine } from '../types';
import { lastPointValue, normalizeInt, resolveIntParam, toIndicatorPoints } from './utils';

export const DEFAULT_MA_PERIOD = 20;

/**
 * 简单移动平均 MA(period)
 * - 收盘价滑动窗口算术平均，前 period-1 根为 null
 * - 数据不足 period 根时全部为 null，不抛异常
 */
export function calculateMA(kline: KLine[], period: number = DEFAULT_MA_PERIOD): IndicatorResult {
  const p = normalizeInt(period, DEFAULT_MA_PERIOD);
  const values: Array<number | null> = new Array<number | null>(kline.length).fill(null);

  let sum = 0;
  for (let i = 0; i < kline.length; i += 1) {
    sum += kline[i].close;
    if (i >= p) sum -= kline[i - p].close;
    if (i >= p - 1) values[i] = sum / p;
  }

  const points = toIndicatorPoints(kline, values);
  const latest = lastPointValue(points);

  return {
    key: 'MA',
    name: `MA(${p})`,
    values: points,
    latest: { ma: latest, value: latest },
    params: { period: p },
  };
}

export const maIndicator: IIndicator = {
  key: 'MA',
  name: '简单移动平均',
  defaultParams: { period: DEFAULT_MA_PERIOD },
  calculate(kline, params) {
    return calculateMA(kline, resolveIntParam(params, 'period', DEFAULT_MA_PERIOD));
  },
};

