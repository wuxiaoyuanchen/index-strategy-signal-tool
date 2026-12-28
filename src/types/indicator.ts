/** 指标数值序列中的一个点，无值时 value 为 null（如均线前 N-1 根） */
export interface IndicatorPoint {
  date: string;
  value: number | null;
}

/** 指标计算结果 */
export interface IndicatorResult {
  /** 指标唯一键，如 'MA' | 'MACD' | 'RSI' */
  key: string;
  /** 展示名称，如 'MACD(12,26,9)' */
  name: string;
  /** 单线指标的序列；多线指标放 series 中，values 可省略 */
  values?: IndicatorPoint[];
  /** 多线指标，如 MACD 的 dif/dea/hist */
  series?: Record<string, IndicatorPoint[]>;
  /** 指标最新一根的标量快照，便于策略快速读取 */
  latest: Record<string, number | null>;
  /** 计算参数 */
  params: Record<string, number>;
}

/** 指标定义：输入 K 线，输出指标结果 */
export interface IIndicator {
  key: string;
  name: string;
  defaultParams: Record<string, number>;
  calculate(kline: KLine[], params?: Record<string, number>): IndicatorResult;
}

// 仅类型引用，避免循环依赖
import type { KLine } from './market';
