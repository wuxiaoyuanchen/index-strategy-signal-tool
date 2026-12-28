import type { IIndicator, IndicatorResult, KLine } from '../types';
import { lastPointValue, normalizeInt, resolveIntParam, toIndicatorPoints } from './utils';

export const DEFAULT_EMA_PERIOD = 12;

/**
 * 对数值序列做 EMA（指数移动平均）：EMA[0] = values[0]，
 * 之后 EMA[i] = alpha * values[i] + (1 - alpha) * EMA[i-1]，alpha = 2 / (period + 1)。
 * 空序列返回空数组。供 EMA / MACD 复用。
 */
export function emaSeries(values: number[], period: number): number[] {
  const alpha = 2 / (period + 1);
  const out: number[] = new Array<number>(values.length);
  let prev = 0;
  for (let i = 0; i < values.length; i += 1) {
    prev = i === 0 ? values[i] : alpha * values[i] + (1 - alpha) * prev;
    out[i] = prev;
  }
  return out;
}

/**
 * 指数移动平均 EMA(period)
 * - 以首根收盘价作为种子（通达信口径），输出与 K 线等长、无前导 null
 * - 数据不足 period 根时仍返回已计算的部分结果，不抛异常
 */
export function calculateEMA(kline: KLine[], period: number = DEFAULT_EMA_PERIOD): IndicatorResult {
  const p = normalizeInt(period, DEFAULT_EMA_PERIOD);
  const values = emaSeries(
    kline.map((bar) => bar.close),
    p,
  );

  const points = toIndicatorPoints(kline, values);
  const latest = lastPointValue(points);

  return {
    key: 'EMA',
    name: `EMA(${p})`,
    values: points,
    latest: { ema: latest, value: latest },
    params: { period: p },
  };
}

export const emaIndicator: IIndicator = {
  key: 'EMA',
  name: '指数移动平均',
  defaultParams: { period: DEFAULT_EMA_PERIOD },
  calculate(kline, params) {
    return calculateEMA(kline, resolveIntParam(params, 'period', DEFAULT_EMA_PERIOD));
  },
};

