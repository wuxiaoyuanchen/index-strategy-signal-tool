import type { IStrategy } from '../types';
import {
  StrategyRegistry,
  strategyRegistry,
  registerStrategy,
  getStrategy,
  scoreSignal,
} from './strategy-registry';
import { registerBuiltinStrategies, builtinStrategies } from './auto-load';

export type {
  IConfigurableStrategy,
  StrategyDefinition,
  StrategyEvalContext,
  StrategyInput,
  StrategyParamSpec,
  StrategyParams,
} from './types';
export {
  StrategyRegistry,
  strategyRegistry,
  registerStrategy,
  getStrategy,
  scoreSignal,
};
export {
  clamp,
  fmt,
  resolveParams,
  seriesValue,
  confidenceToStrength,
  directionToScore,
  buildSignal,
  defineStrategy,
} from './utils';
export type { SignalDraft } from './utils';
export { buildStrategyContext } from './context';
export { registerBuiltinStrategies, builtinStrategies };
export { maCrossStrategy, MA_CROSS_KEY, MA_CROSS_PARAM_SPECS } from './ma-cross';
export { macdRsiStrategy, MACD_RSI_KEY, MACD_RSI_PARAM_SPECS } from './macd-rsi';
export {
  bollingerBreakoutStrategy,
  BOLLINGER_BREAKOUT_KEY,
  BOLLINGER_BREAKOUT_PARAM_SPECS,
} from './bollinger-breakout';

// 内置策略自动加载进默认注册表
registerBuiltinStrategies(strategyRegistry);

export function listStrategies(): IStrategy[] {
  return strategyRegistry.list();
}
