import type { IndexMeta, IndicatorResult, KLine, StrategyContext } from '../types';
import { getIndicator } from '../indicators';

/** 计算策略所需的指标并组装 StrategyContext（供引擎/UI 调用） */
export function buildStrategyContext(
  meta: IndexMeta,
  kline: KLine[],
  requiredIndicators: string[],
): StrategyContext {
  const indicators: Record<string, IndicatorResult> = {};
  for (const key of requiredIndicators) {
    const indicator = getIndicator(key);
    if (!indicator) continue;
    indicators[key] = indicator.calculate(kline, indicator.defaultParams);
  }
  return { meta, kline, indicators };
}
