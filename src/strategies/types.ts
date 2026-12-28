import type { IStrategy, IndexMeta, KLine, Signal, StrategyContext } from '../types';

/** 策略输入：直接传入 K 线数组，或由引擎注入完整上下文（含指数元信息） */
export type StrategyInput = KLine[] | StrategyContext;

/** 策略参数声明：用于默认值、边界约束与界面配置 */
export interface StrategyParamSpec {
  key: string;
  label: string;
  defaultValue: number;
  min?: number;
  max?: number;
  step?: number;
  /** 是否取整（周期类参数） */
  integer?: boolean;
  description?: string;
}

export type StrategyParams = Record<string, number>;

/** 参数解析后的执行上下文 */
export interface StrategyEvalContext {
  kline: KLine[];
  meta?: IndexMeta;
  params: StrategyParams;
}

/** 策略定义：由 defineStrategy 包装为可注册、可配置的策略对象 */
export interface StrategyDefinition {
  key: string;
  name: string;
  description: string;
  requiredIndicators: string[];
  paramSpecs: StrategyParamSpec[];
  enabled?: boolean;
  evaluate(ctx: StrategyEvalContext): Signal | null;
}

/**
 * 可插拔、参数可配置的策略。
 * 扩展自 s1 的 IStrategy：evaluate 同时支持 KLine[]（直接调用）与 StrategyContext（引擎注入）。
 */
export interface IConfigurableStrategy extends IStrategy {
  enabled: boolean;
  /** 默认参数（由 paramSpecs 派生） */
  defaultParams: StrategyParams;
  paramSpecs: StrategyParamSpec[];
  /** 当前生效参数（默认值 + 配置覆盖） */
  params: StrategyParams;
  evaluate(input: StrategyInput, params?: StrategyParams): Signal | null;
  /** 返回带新参数的策略副本，不修改原实例 */
  withParams(params?: StrategyParams): IConfigurableStrategy;
}
