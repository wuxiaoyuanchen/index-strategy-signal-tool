import type { IStrategy } from '../types';
import type { StrategyRegistry } from './strategy-registry';
import { maCrossStrategy } from './ma-cross';
import { macdRsiStrategy } from './macd-rsi';
import { bollingerBreakoutStrategy } from './bollinger-breakout';

/** 内置策略清单（静态兜底，保证脚本/Node 环境也可用） */
export const builtinStrategies: IStrategy[] = [
  maCrossStrategy,
  macdRsiStrategy,
  bollingerBreakoutStrategy,
];

const NON_STRATEGY_FILES = new Set([
  'index.ts',
  'types.ts',
  'utils.ts',
  'strategy-registry.ts',
  'auto-load.ts',
  'context.ts',
]);

function isStrategyLike(value: unknown): value is IStrategy {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<IStrategy>;
  return typeof item.key === 'string' && item.key.length > 0 && typeof item.evaluate === 'function';
}

/**
 * 自动发现 src/strategies/ 下的策略文件（仅 Vite 环境生效）。
 * 新策略只需在 src/strategies/ 放置 .ts 文件并导出 IStrategy，即可被自动加载。
 * 在 tsx/Node 等无 import.meta.glob 的环境中返回空数组，回退到 builtinStrategies。
 */
function discoverStrategyFiles(): IStrategy[] {
  const meta = import.meta as unknown as {
    glob?: (pattern: string, options: { eager: boolean }) => Record<string, Record<string, unknown>>;
  };
  if (typeof meta.glob !== 'function') return [];

  const found: IStrategy[] = [];
  const modules = meta.glob('./*.ts', { eager: true });
  for (const [path, mod] of Object.entries(modules)) {
    const fileName = path.split('/').pop() ?? '';
    if (NON_STRATEGY_FILES.has(fileName)) continue;
    for (const exported of Object.values(mod ?? {})) {
      if (isStrategyLike(exported)) found.push(exported);
    }
  }
  return found;
}

/** 全部可自动加载的策略：静态清单优先，自动发现补充并去重 */
export function discoverStrategies(): IStrategy[] {
  const result: IStrategy[] = [...builtinStrategies];
  const seen = new Set(result.map((item) => item.key));
  for (const strategy of discoverStrategyFiles()) {
    if (seen.has(strategy.key)) continue;
    seen.add(strategy.key);
    result.push(strategy);
  }
  return result;
}

/** 将内置 + 自动发现的策略注册进目标注册表；已存在的 key 会被跳过 */
export function registerBuiltinStrategies(registry: StrategyRegistry): StrategyRegistry {
  for (const strategy of discoverStrategies()) {
    if (!registry.has(strategy.key)) registry.register(strategy);
  }
  return registry;
}
