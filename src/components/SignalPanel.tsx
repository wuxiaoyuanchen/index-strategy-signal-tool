import { useState } from 'react';
import type { IndexMeta, StrategyEvaluation } from '../types';
import type { CompositeSignal } from '../utils/signalAggregator';
import { directionStyle, riskStyle, STRENGTH_LABEL } from '../utils/signalStyle';
import { formatPrice } from '../utils/format';

interface SignalPanelProps {
  meta: IndexMeta | null;
  composite: CompositeSignal;
  evaluations: StrategyEvaluation[];
  /** 已启用的策略数量（用于「无信号」提示） */
  enabledStrategyCount: number;
}

function ConfidenceBar({ value, hex }: { value: number; hex: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
      <div
        className="h-full rounded-full transition-all duration-500"
        style={{ width: `${Math.max(0, Math.min(100, value))}%`, backgroundColor: hex }}
      />
    </div>
  );
}

function RiskBadge({ level }: { level: 'low' | 'medium' | 'high' }) {
  const style = riskStyle(level);
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${style.badgeClass}`}>
      <span className="flex items-end gap-[1px]" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={`w-[3px] rounded-sm ${i < style.bars ? style.barClass : 'bg-slate-700'}`}
            style={{ height: `${4 + i * 3}px` }}
          />
        ))}
      </span>
      {style.label}
    </span>
  );
}

export default function SignalPanel({
  meta,
  composite,
  evaluations,
  enabledStrategyCount,
}: SignalPanelProps) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const compStyle = directionStyle(composite.direction);
  const compRisk = riskStyle(composite.riskLevel);

  return (
    <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900/60 p-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-200">信号面板</h2>
        {meta && <span className="font-mono text-[11px] text-slate-500">{meta.code}</span>}
      </div>

      {/* 综合信号卡片 */}
      <div
        data-testid="composite-signal"
        data-direction={composite.direction}
        data-risk={composite.riskLevel}
        className={`relative overflow-hidden rounded-xl border bg-gradient-to-b ${compStyle.borderClass} ${compStyle.surfaceClass} p-3.5`}
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] uppercase tracking-wider text-slate-400">综合信号</span>
          <RiskBadge level={composite.riskLevel} />
        </div>

        <div className="mt-2 flex items-end justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              className={`flex h-11 w-11 items-center justify-center rounded-xl border text-lg font-bold ${compStyle.badgeClass}`}
            >
              {compStyle.short}
            </span>
            <div>
              <div className={`text-2xl font-bold leading-none ${compStyle.textClass}`}>
                {compStyle.label}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                强度 <span className="text-slate-200">{STRENGTH_LABEL[composite.strength]}</span>
                <span className="mx-1 text-slate-700">|</span>
                评分{' '}
                <span className="font-mono text-slate-200">
                  {composite.score > 0 ? '+' : ''}
                  {composite.score}
                </span>
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="font-mono text-2xl font-semibold leading-none text-white">
              {composite.confidence}
              <span className="text-xs font-normal text-slate-500">%</span>
            </div>
            <div className="mt-1 text-[10px] text-slate-500">置信度</div>
          </div>
        </div>

        <div className="mt-3">
          <ConfidenceBar value={composite.confidence} hex={compStyle.hex} />
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-slate-300">{composite.summary}</p>

        {/* 方向统计 */}
        <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
          {(
            [
              ['买入', composite.buyCount, 'text-emerald-300'],
              ['卖出', composite.sellCount, 'text-rose-300'],
              ['持有', composite.holdCount, 'text-slate-300'],
            ] as const
          ).map(([label, count, cls]) => (
            <div key={label} className="rounded-lg bg-slate-950/50 py-1.5">
              <div className={`font-mono text-base font-semibold ${cls}`}>{count}</div>
              <div className="text-[10px] text-slate-500">{label}</div>
            </div>
          ))}
        </div>

        {/* 综合风险提示 */}
        {composite.riskNotes.length > 0 && (
          <div className={`mt-3 rounded-lg border border-slate-800/80 bg-slate-950/40 p-2`}>
            <div className={`mb-1 text-[10px] font-medium ${compRisk.textClass}`}>风险提示</div>
            <ul className="space-y-0.5">
              {composite.riskNotes.slice(0, 3).map((note) => (
                <li key={note} className="flex gap-1.5 text-[11px] leading-snug text-slate-400">
                  <span className={`mt-1.5 h-1 w-1 shrink-0 rounded-full ${compRisk.barClass}`} />
                  {note}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* 各策略独立信号 */}
      <div className="flex items-center justify-between px-0.5">
        <h3 className="text-xs font-semibold text-slate-300">各策略信号</h3>
        <span className="text-[10px] text-slate-500">
          {evaluations.length} / {enabledStrategyCount} 已启用
        </span>
      </div>

      {evaluations.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-800 px-3 py-6 text-center text-xs text-slate-500">
          {enabledStrategyCount === 0
            ? '当前未启用任何策略，请在底部策略管理中开启'
            : '当前没有策略给出信号'}
        </div>
      )}

      <div className="space-y-2">
        {evaluations.map((evaluation) => {
          const { signal } = evaluation;
          const style = directionStyle(signal.direction);
          const expanded = expandedKey === signal.strategyKey;
          return (
            <article
              key={signal.strategyKey}
              data-testid="strategy-signal-card"
              data-strategy={signal.strategyKey}
              data-direction={signal.direction}
              data-risk={signal.riskLevel}
              className={`rounded-xl border bg-slate-950/40 transition-colors ${style.borderClass}`}
            >
              <button
                type="button"
                onClick={() => setExpandedKey(expanded ? null : signal.strategyKey)}
                aria-expanded={expanded}
                className="flex w-full items-start gap-2.5 p-3 text-left"
              >
                <span
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-sm font-bold ${style.badgeClass}`}
                >
                  {style.short}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-slate-200">
                      {signal.strategyName}
                    </span>
                    <span className={`shrink-0 font-mono text-xs font-semibold ${style.textClass}`}>
                      {signal.confidence}%
                    </span>
                  </span>
                  <span className="mt-1 block text-[11px] leading-snug text-slate-400">
                    {signal.reason}
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <RiskBadge level={signal.riskLevel} />
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                      强度 {STRENGTH_LABEL[signal.strength]}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      @{formatPrice(signal.price)}
                    </span>
                    <span className="ml-auto text-[10px] text-slate-500">
                      {expanded ? '收起 ▲' : '详情 ▼'}
                    </span>
                  </span>
                </span>
              </button>

              {expanded && (
                <div className="space-y-2 border-t border-slate-800/80 p-3 pt-2.5">
                  <div>
                    <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                      指标证据
                    </div>
                    <ul className="space-y-1">
                      {signal.evidence.map((line) => (
                        <li
                          key={line}
                          className="flex gap-1.5 font-mono text-[11px] leading-snug text-slate-300"
                        >
                          <span className="text-sky-500">▸</span>
                          {line}
                        </li>
                      ))}
                    </ul>
                  </div>
                  {signal.riskNotes.length > 0 && (
                    <div>
                      <div className={`mb-1 text-[10px] font-medium uppercase tracking-wider ${riskStyle(signal.riskLevel).textClass}`}>
                        风险提示
                      </div>
                      <ul className="space-y-1">
                        {signal.riskNotes.map((note) => (
                          <li key={note} className="text-[11px] leading-snug text-slate-400">
                            · {note}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-800/60 pt-2 text-[10px] text-slate-500">
                    <span>信号日期 {signal.date}</span>
                    <span>策略 {signal.strategyKey}</span>
                    <span>ID {signal.id}</span>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>

      <p className="mt-auto pt-1 text-[10px] leading-relaxed text-slate-600">
        以上信号由技术指标与规则策略自动生成，仅用于研究参考，不构成投资建议。
      </p>
    </aside>
  );
}
