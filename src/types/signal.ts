export type SignalDirection = 'BUY' | 'SELL' | 'HOLD';

export type SignalStrength = 'weak' | 'medium' | 'strong';

export type RiskLevel = 'low' | 'medium' | 'high';

/** 策略给出的单条信号 */
export interface Signal {
  /** 唯一 ID */
  id: string;
  /** 标的代码 */
  code: string;
  /** 标的名称 */
  name: string;
  /** 触发该信号的策略 key */
  strategyKey: string;
  /** 策略展示名 */
  strategyName: string;
  direction: SignalDirection;
  strength: SignalStrength;
  /** 0-100 置信度 */
  confidence: number;
  /** 信号产生时对应 K 线日期 */
  date: string;
  /** 触发时收盘价 */
  price: number;
  /** 一句话理由 */
  reason: string;
  /** 命中的指标/规则明细 */
  evidence: string[];
  /** 风险提示 */
  riskLevel: RiskLevel;
  riskNotes: string[];
  /** 参考价位，可选 */
  targetPrice?: number;
  stopLoss?: number;
}

/** 单个策略对单标的的评估输出 */
export interface StrategyEvaluation {
  strategyKey: string;
  code: string;
  signal: Signal;
  /** 策略内部打分，-100 ~ 100 */
  score: number;
}
