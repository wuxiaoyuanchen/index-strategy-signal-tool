import type {
  IndicatorPoint,
  IndexMeta,
  KLine,
  RiskLevel,
  Signal,
  SignalDirection,
  SignalStrength,
  StrategyContext,
} from '../types';
import type {
  IConfigurableStrategy,
  StrategyDefinition,
  StrategyInput,
  StrategyParamSpec,
  StrategyParams,
} from './types';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function fmt(value: number, digits = 2): string {
  return value.toFixed(digits);
}

/** 按参数声明解析参数：非法值回退默认值，并按 min/max/integer 约束 */
export function resolveParams(
  specs: StrategyParamSpec[],
  base?: StrategyParams,
  overrides?: StrategyParams,
): StrategyParams {
  const resolved: StrategyParams = {};
  for (const spec of specs) {
    const raw = overrides?.[spec.key] ?? base?.[spec.key] ?? spec.defaultValue;
    let value = typeof raw === 'number' && Number.isFinite(raw) ? raw : spec.defaultValue;
    if (spec.integer) value = Math.round(value);
    if (spec.min !== undefined) value = Math.max(spec.min, value);
    if (spec.max !== undefined) value = Math.min(spec.max, value);
    resolved[spec.key] = value;
  }
  return resolved;
}

export function resolveInput(input: StrategyInput): { kline: KLine[]; meta?: IndexMeta } {
  if (Array.isArray(input)) return { kline: input };
  const ctx = input as StrategyContext;
  return { kline: ctx.kline ?? [], meta: ctx.meta };
}

/** 取指标序列中指定下标（负数从末尾计）的有效数值，无值/非有限数返回 null */
export function seriesValue(points: IndicatorPoint[] | undefined, index: number): number | null {
  if (!points || points.length === 0) return null;
  const i = index < 0 ? points.length + index : index;
  if (i < 0 || i >= points.length) return null;
  const value = points[i].value;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function confidenceToStrength(confidence: number): SignalStrength {
  if (confidence >= 80) return 'strong';
  if (confidence >= 60) return 'medium';
  return 'weak';
}

export function directionToScore(direction: SignalDirection, confidence: number): number {
  if (direction === 'BUY') return confidence;
  if (direction === 'SELL') return -confidence;
  return 0;
}

export interface SignalDraft {
  strategy: Pick<IConfigurableStrategy, 'key' | 'name'>;
  meta?: IndexMeta;
  kline: KLine[];
  direction: SignalDirection;
  confidence: number;
  reason: string;
  evidence: string[];
  riskLevel: RiskLevel;
  riskNotes: string[];
}

/** 将策略判断组装为标准 Signal（id 确定性生成，便于去重与测试） */
export function buildSignal(draft: SignalDraft): Signal {
  const last = draft.kline[draft.kline.length - 1];
  const confidence = Math.round(clamp(draft.confidence, 0, 100));
  const code = draft.meta?.code ?? '';
  const name = draft.meta?.name ?? '';
  return {
    id: `${draft.strategy.key}:${code || 'KLINE'}:${last.date}:${draft.direction}`,
    code,
    name,
    strategyKey: draft.strategy.key,
    strategyName: draft.strategy.name,
    direction: draft.direction,
    strength: confidenceToStrength(confidence),
    confidence,
    date: last.date,
    price: last.close,
    reason: draft.reason,
    evidence: draft.evidence,
    riskLevel: draft.riskLevel,
    riskNotes: draft.riskNotes,
  };
}

/** 将策略定义包装为可注册、可配置的策略对象（自动处理参数解析与 withParams） */
export function defineStrategy(def: StrategyDefinition): IConfigurableStrategy {
  const defaultParams = resolveParams(def.paramSpecs);

  const build = (baseParams: StrategyParams): IConfigurableStrategy => ({
    key: def.key,
    name: def.name,
    description: def.description,
    requiredIndicators: [...def.requiredIndicators],
    enabled: def.enabled ?? true,
    defaultParams: { ...defaultParams },
    paramSpecs: def.paramSpecs.map((spec) => ({ ...spec })),
    params: { ...baseParams },
    evaluate(input: StrategyInput, overrides?: StrategyParams): Signal | null {
      const { kline, meta } = resolveInput(input);
      const params = resolveParams(def.paramSpecs, baseParams, overrides);
      return def.evaluate({ kline, meta, params });
    },
    withParams(overrides?: StrategyParams): IConfigurableStrategy {
      return build(resolveParams(def.paramSpecs, baseParams, overrides));
    },
  });

  return build(defaultParams);
}
