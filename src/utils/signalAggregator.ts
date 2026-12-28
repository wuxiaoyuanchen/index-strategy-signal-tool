import type {
  RiskLevel,
  Signal,
  SignalDirection,
  SignalStrength,
  StrategyEvaluation,
} from '../types';

export interface CompositeSignal {
  direction: SignalDirection;
  /** 综合置信度 0-100 */
  confidence: number;
  strength: SignalStrength;
  /** 综合评分 -100 ~ 100 */
  score: number;
  riskLevel: RiskLevel;
  riskNotes: string[];
  /** 参与汇总的信号数量 */
  total: number;
  buyCount: number;
  sellCount: number;
  holdCount: number;
  /** 主导信号（评分绝对值最大者），无评估时为 null */
  dominant: Signal | null;
  /** 综合理由（一句话） */
  summary: string;
}

const RISK_ORDER: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2 };

export function maxRiskLevel(levels: RiskLevel[]): RiskLevel {
  if (levels.length === 0) return 'medium';
  return levels.reduce<RiskLevel>(
    (acc, cur) => (RISK_ORDER[cur] > RISK_ORDER[acc] ? cur : acc),
    'low',
  );
}

function confidenceToStrength(confidence: number): SignalStrength {
  if (confidence >= 80) return 'strong';
  if (confidence >= 60) return 'medium';
  return 'weak';
}

/**
 * 将多个策略的评估结果汇总为综合信号：
 * - 评分 = 各策略 score（BUY 为 +confidence，SELL 为 -confidence，HOLD 为 0）之和 / 策略数
 * - 方向：评分 > 15 → BUY；评分 < -15 → SELL；否则 HOLD
 * - 置信度：|评分| 归一化到 0-100，并叠加方向一致度加成
 * - 风险等级：取各策略中最高风险
 */
export function aggregateSignals(evaluations: StrategyEvaluation[]): CompositeSignal {
  const total = evaluations.length;
  if (total === 0) {
    return {
      direction: 'HOLD',
      confidence: 0,
      strength: 'weak',
      score: 0,
      riskLevel: 'medium',
      riskNotes: ['当前没有启用的策略参与评估'],
      total: 0,
      buyCount: 0,
      sellCount: 0,
      holdCount: 0,
      dominant: null,
      summary: '暂无可用策略信号',
    };
  }

  let buyCount = 0;
  let sellCount = 0;
  let holdCount = 0;
  let scoreSum = 0;
  let dominant: StrategyEvaluation | null = null;
  const riskNotes: string[] = [];

  for (const evaluation of evaluations) {
    const { signal } = evaluation;
    if (signal.direction === 'BUY') buyCount += 1;
    else if (signal.direction === 'SELL') sellCount += 1;
    else holdCount += 1;

    scoreSum += evaluation.score;
    if (!dominant || Math.abs(evaluation.score) > Math.abs(dominant.score)) {
      dominant = evaluation;
    }
    for (const note of signal.riskNotes) {
      if (!riskNotes.includes(note)) riskNotes.push(note);
    }
  }

  const score = Math.round(scoreSum / total);
  let direction: SignalDirection = 'HOLD';
  if (score > 15) direction = 'BUY';
  else if (score < -15) direction = 'SELL';

  const agreement =
    direction === 'BUY'
      ? buyCount / total
      : direction === 'SELL'
        ? sellCount / total
        : holdCount / total;

  let confidence: number;
  if (direction === 'HOLD') {
    confidence = Math.round(Math.min(100, 30 + agreement * 30));
  } else {
    // 同向信号的平均置信度，按方向一致度打折（一致度越高越可信）
    const aligned = evaluations.filter((item) => item.signal.direction === direction);
    const alignedAvg =
      aligned.length > 0
        ? aligned.reduce((sum, item) => sum + item.signal.confidence, 0) / aligned.length
        : 0;
    confidence = Math.round(Math.min(100, alignedAvg * (0.6 + 0.4 * agreement)));
  }

  const riskLevel = maxRiskLevel(evaluations.map((item) => item.signal.riskLevel));
  const directionLabel = direction === 'BUY' ? '偏多' : direction === 'SELL' ? '偏空' : '观望';

  return {
    direction,
    confidence,
    strength: confidenceToStrength(confidence),
    score,
    riskLevel,
    riskNotes,
    total,
    buyCount,
    sellCount,
    holdCount,
    dominant: dominant?.signal ?? null,
    summary: `${buyCount} 买入 / ${sellCount} 卖出 / ${holdCount} 持有，综合${directionLabel}（评分 ${score > 0 ? '+' : ''}${score}）`,
  };
}
