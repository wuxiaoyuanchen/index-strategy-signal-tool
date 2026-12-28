import type { KLine, IndexMeta } from './market';
import type { IndicatorResult } from './indicator';
import type { Signal } from './signal';

/** 策略运行时上下文：数据源与指标结果由引擎注入 */
export interface StrategyContext {
  meta: IndexMeta;
  kline: KLine[];
  /** key 为指标 key，如 'MA' / 'MACD' / 'RSI' */
  indicators: Record<string, IndicatorResult>;
}

/** 策略定义（可插拔插件） */
export interface IStrategy {
  /** 唯一 key */
  key: string;
  name: string;
  description: string;
  /** 所需指标 key 列表，由引擎预先计算 */
  requiredIndicators: string[];
  /** 是否启用 */
  enabled?: boolean;
  /** 评估给定标的，返回信号；无信号返回 null */
  evaluate(ctx: StrategyContext): Signal | null;
}
