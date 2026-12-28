import type { IndexMeta, KLine, StrategyEvaluation } from '../types';
import {
  strategyRegistry,
  scoreSignal,
  type IConfigurableStrategy,
  type StrategyParamSpec,
  type StrategyParams,
} from '../strategies';

/** UI 侧单个策略的启用状态与参数覆盖 */
export interface StrategyUIConfig {
  enabled: boolean;
  params: StrategyParams;
}

export type StrategyConfigMap = Record<string, StrategyUIConfig>;

/** 基于注册表策略声明生成默认 UI 配置（全部启用，参数取默认值） */
export function createDefaultStrategyConfigs(): StrategyConfigMap {
  const configs: StrategyConfigMap = {};
  for (const strategy of strategyRegistry.list()) {
    const configurable = strategy as IConfigurableStrategy;
    configs[strategy.key] = {
      enabled: strategy.enabled !== false,
      params: { ...(configurable.defaultParams ?? {}) },
    };
  }
  return configs;
}

/** 按参数声明夹紧并取整（与策略引擎 resolveParams 保持一致的边界语义） */
export function clampParamValue(spec: StrategyParamSpec, raw: number): number {
  let value = Number.isFinite(raw) ? raw : spec.defaultValue;
  if (spec.integer) value = Math.round(value);
  if (spec.min !== undefined) value = Math.max(spec.min, value);
  if (spec.max !== undefined) value = Math.min(spec.max, value);
  return value;
}

/**
 * 以 UI 配置（启用状态 + 参数覆盖）评估单个指数的全部启用策略。
 * 不修改全局注册表状态：参数通过 withParams 生成策略副本。
 */
export function evaluateStrategies(
  meta: IndexMeta,
  kline: KLine[],
  configs: StrategyConfigMap,
): StrategyEvaluation[] {
  const evaluations: StrategyEvaluation[] = [];
  if (kline.length === 0) return evaluations;

  for (const strategy of strategyRegistry.list()) {
    const config = configs[strategy.key];
    if (!config || !config.enabled) continue;
    const configurable = strategy as IConfigurableStrategy;
    const instance =
      typeof configurable.withParams === 'function' ? configurable.withParams(config.params) : strategy;
    const signal = instance.evaluate({ meta, kline, indicators: {} });
    if (!signal) continue;
    evaluations.push({
      strategyKey: strategy.key,
      code: meta.code,
      signal,
      score: scoreSignal(signal),
    });
  }
  return evaluations;
}
