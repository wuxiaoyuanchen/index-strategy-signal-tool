import type { IIndicator } from '../types';
import { maIndicator } from './ma';
import { emaIndicator } from './ema';
import { macdIndicator } from './macd';
import { rsiIndicator } from './rsi';
import { bollingerIndicator } from './bollinger';
import { kdjIndicator } from './kdj';

export { calculateMA, DEFAULT_MA_PERIOD } from './ma';
export { calculateEMA, emaSeries, DEFAULT_EMA_PERIOD } from './ema';
export { calculateMACD, DEFAULT_MACD_PARAMS } from './macd';
export { calculateRSI, DEFAULT_RSI_PERIOD } from './rsi';
export {
  calculateBollinger,
  DEFAULT_BOLLINGER_PERIOD,
  DEFAULT_BOLLINGER_MULTIPLIER,
} from './bollinger';
export { calculateKDJ, DEFAULT_KDJ_PARAMS } from './kdj';
export { maIndicator, emaIndicator, macdIndicator, rsiIndicator, bollingerIndicator, kdjIndicator };

/** 指标插件注册表：后续步骤在此注册 MA / MACD / RSI 等指标实现 */
export const indicatorRegistry: IIndicator[] = [];

export function registerIndicator(indicator: IIndicator): void {
  const exists = indicatorRegistry.some((item) => item.key === indicator.key);
  if (exists) {
    throw new Error(`[indicators] 指标已注册: ${indicator.key}`);
  }
  indicatorRegistry.push(indicator);
}

export function getIndicator(key: string): IIndicator | undefined {
  return indicatorRegistry.find((item) => item.key === key);
}

// 内置指标注册：MA / EMA / MACD / RSI / BOLL / KDJ
[maIndicator, emaIndicator, macdIndicator, rsiIndicator, bollingerIndicator, kdjIndicator].forEach(
  registerIndicator,
);

