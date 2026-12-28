import type { IIndicator, IndicatorResult, KLine } from '../types';
import { emaSeries } from './ema';
import { lastPointValue, normalizeInt, resolveIntParam, toIndicatorPoints } from './utils';

export const DEFAULT_MACD_PARAMS = { fast: 12, slow: 26, signal: 9 };

/**
 * MACD(fast, slow, signal)
 * - DIF = EMA(fast) - EMA(slow)
 * - DEA = EMA(DIF, signal)
 * - MACD 柱 = (DIF - DEA) * 2（国内行情软件常用口径）
 * - 以首根收盘价为 EMA 种子，三条序列与 K 线等长
 */
export function calculateMACD(
  kline: KLine[],
  fast: number = DEFAULT_MACD_PARAMS.fast,
  slow: number = DEFAULT_MACD_PARAMS.slow,
  signal: number = DEFAULT_MACD_PARAMS.signal,
): IndicatorResult {
  const fastP = normalizeInt(fast, DEFAULT_MACD_PARAMS.fast);
  const slowP = normalizeInt(slow, DEFAULT_MACD_PARAMS.slow);
  const signalP = normalizeInt(signal, DEFAULT_MACD_PARAMS.signal);

  const closes = kline.map((bar) => bar.close);
  const emaFast = emaSeries(closes, fastP);
  const emaSlow = emaSeries(closes, slowP);
  const dif = closes.map((_, i) => emaFast[i] - emaSlow[i]);
  const dea = emaSeries(dif, signalP);
  const hist = dif.map((value, i) => (value - dea[i]) * 2);

  const difPoints = toIndicatorPoints(kline, dif);
  const deaPoints = toIndicatorPoints(kline, dea);
  const histPoints = toIndicatorPoints(kline, hist);

  return {
    key: 'MACD',
    name: `MACD(${fastP},${slowP},${signalP})`,
    series: {
      dif: difPoints,
      dea: deaPoints,
      hist: histPoints,
    },
    latest: {
      dif: lastPointValue(difPoints),
      dea: lastPointValue(deaPoints),
      hist: lastPointValue(histPoints),
    },
    params: { fast: fastP, slow: slowP, signal: signalP },
  };
}

export const macdIndicator: IIndicator = {
  key: 'MACD',
  name: '指数平滑异同移动平均线',
  defaultParams: { ...DEFAULT_MACD_PARAMS },
  calculate(kline, params) {
    return calculateMACD(
      kline,
      resolveIntParam(params, 'fast', DEFAULT_MACD_PARAMS.fast),
      resolveIntParam(params, 'slow', DEFAULT_MACD_PARAMS.slow),
      resolveIntParam(params, 'signal', DEFAULT_MACD_PARAMS.signal),
    );
  },
};

