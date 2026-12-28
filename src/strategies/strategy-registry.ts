import type { IStrategy, Signal, StrategyEvaluation } from '../types';
import type { IConfigurableStrategy, StrategyInput, StrategyParams } from './types';
import { directionToScore } from './utils';

function isValidStrategy(strategy: IStrategy): boolean {
  return (
    !!strategy &&
    typeof strategy.key === 'string' &&
    strategy.key.length > 0 &&
    typeof strategy.name === 'string' &&
    typeof strategy.evaluate === 'function'
  );
}

/** 计算单个策略的评分（-100 ~ 100），供多策略汇总使用 */
export function scoreSignal(signal: Signal): number {
  return directionToScore(signal.direction, signal.confidence);
}

/**
 * 策略注册表：支持注册 / 获取 / 列举 / 移除，以及批量评估。
 * 所有内置策略与外部插件策略都通过它统一管理。
 */
export class StrategyRegistry {
  private readonly strategies = new Map<string, IStrategy>();

  /** 已注册策略数量（兼容数组式读取） */
  get length(): number {
    return this.strategies.size;
  }

  /** 注册策略；key 为空或重复时抛错 */
  register(strategy: IStrategy): this {
    if (!isValidStrategy(strategy)) {
      throw new Error('[strategies] 无效的策略定义：缺少 key/name/evaluate');
    }
    if (this.strategies.has(strategy.key)) {
      throw new Error(`[strategies] 策略已注册: ${strategy.key}`);
    }
    this.strategies.set(strategy.key, strategy);
    return this;
  }

  registerMany(strategies: IStrategy[]): this {
    for (const strategy of strategies) this.register(strategy);
    return this;
  }

  get(key: string): IStrategy | undefined {
    return this.strategies.get(key);
  }

  has(key: string): boolean {
    return this.strategies.has(key);
  }

  /** 列举全部已注册策略（含已禁用的） */
  list(): IStrategy[] {
    return Array.from(this.strategies.values());
  }

  /** 列举启用中的策略 */
  listEnabled(): IStrategy[] {
    return this.list().filter((item) => item.enabled !== false);
  }

  keys(): string[] {
    return Array.from(this.strategies.keys());
  }

  unregister(key: string): boolean {
    return this.strategies.delete(key);
  }

  clear(): void {
    this.strategies.clear();
  }

  /** 使用指定策略评估单标的；策略未注册或返回 null 时返回 null */
  evaluate(key: string, input: StrategyInput, params?: StrategyParams): Signal | null {
    const strategy = this.strategies.get(key);
    if (!strategy) throw new Error(`[strategies] 未注册的策略: ${key}`);
    const configurable = strategy as IConfigurableStrategy;
    if (typeof configurable.withParams === 'function' && params) {
      return configurable.withParams(params).evaluate(input);
    }
    if (Array.isArray(input)) {
      return strategy.evaluate({ meta: undefined as never, kline: input, indicators: {} });
    }
    return strategy.evaluate(input);
  }

  /** 依次运行启用策略，返回全部有效信号的评估结果 */
  evaluateAll(
    input: StrategyInput,
    paramsByKey: Record<string, StrategyParams> = {},
  ): StrategyEvaluation[] {
    const evaluations: StrategyEvaluation[] = [];
    for (const strategy of this.listEnabled()) {
      const params = paramsByKey[strategy.key];
      const signal = this.evaluate(strategy.key, input, params);
      if (!signal) continue;
      const code = signal.code || (Array.isArray(input) ? '' : input.meta?.code ?? '');
      evaluations.push({
        strategyKey: strategy.key,
        code,
        signal,
        score: scoreSignal(signal),
      });
    }
    return evaluations;
  }

  [Symbol.iterator](): Iterator<IStrategy> {
    return this.strategies.values();
  }
}

/** 默认全局注册表 */
export const strategyRegistry = new StrategyRegistry();

/** 兼容 s1 的函数式入口 */
export function registerStrategy(strategy: IStrategy): void {
  strategyRegistry.register(strategy);
}

export function getStrategy(key: string): IStrategy | undefined {
  return strategyRegistry.get(key);
}
