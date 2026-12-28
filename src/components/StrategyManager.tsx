import type { IConfigurableStrategy, StrategyParamSpec, StrategyParams } from '../strategies';
import type { StrategyConfigMap } from '../utils/evaluate';
import { clampParamValue } from '../utils/evaluate';

interface StrategyManagerProps {
  strategies: IConfigurableStrategy[];
  configs: StrategyConfigMap;
  onToggle: (key: string, enabled: boolean) => void;
  onParamChange: (key: string, paramKey: string, value: number) => void;
  onReset: (key: string) => void;
  onResetAll: () => void;
}

function ParamControl({
  spec,
  value,
  onChange,
}: {
  spec: StrategyParamSpec;
  value: number;
  onChange: (value: number) => void;
}) {
  const step = spec.step ?? (spec.integer ? 1 : 0.1);
  return (
    <label className="flex min-w-[150px] flex-1 flex-col gap-1">
      <span className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
        <span className="truncate" title={spec.description ?? spec.label}>
          {spec.label}
        </span>
        <span className="font-mono text-[11px] text-sky-300">{value}</span>
      </span>
      <input
        type="range"
        min={spec.min ?? 0}
        max={spec.max ?? Math.max(10, spec.defaultValue * 3)}
        step={step}
        value={value}
        aria-label={`${spec.key} 参数`}
        data-param={spec.key}
        onChange={(event) => onChange(clampParamValue(spec, Number(event.target.value)))}
        className="h-1 w-full cursor-pointer appearance-none rounded-full bg-slate-700 accent-sky-400"
      />
    </label>
  );
}

export default function StrategyManager({
  strategies,
  configs,
  onToggle,
  onParamChange,
  onReset,
  onResetAll,
}: StrategyManagerProps) {
  const enabledCount = strategies.filter((s) => configs[s.key]?.enabled).length;

  return (
    <section
      data-testid="strategy-manager"
      className="rounded-2xl border border-slate-800 bg-slate-900/60"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-semibold text-slate-200">策略管理</h2>
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">
            已启用 {enabledCount} / {strategies.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onResetAll}
          className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-400 transition-colors hover:border-slate-600 hover:text-slate-200"
        >
          全部恢复默认
        </button>
      </header>

      <div className="grid gap-3 p-3 md:grid-cols-2 xl:grid-cols-3">
        {strategies.map((strategy) => {
          const config = configs[strategy.key];
          const enabled = config?.enabled ?? false;
          const params: StrategyParams = config?.params ?? strategy.defaultParams;
          const isDefault = strategy.paramSpecs.every(
            (spec) => params[spec.key] === spec.defaultValue,
          );

          return (
            <div
              key={strategy.key}
              data-strategy-config={strategy.key}
              className={`rounded-xl border p-3 transition-colors ${
                enabled
                  ? 'border-slate-700 bg-slate-950/50'
                  : 'border-slate-800/60 bg-slate-950/20 opacity-65'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate text-xs font-semibold text-slate-200">
                      {strategy.name}
                    </h3>
                    <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] text-slate-500">
                      {strategy.key}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-slate-500">
                    {strategy.description}
                  </p>
                </div>

                {/* 启用开关 */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={`${enabled ? '禁用' : '启用'} ${strategy.name}`}
                  data-toggle-strategy={strategy.key}
                  onClick={() => onToggle(strategy.key, !enabled)}
                  className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                    enabled ? 'bg-sky-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
                      enabled ? 'left-[18px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-2">
                {strategy.paramSpecs.map((spec) => (
                  <ParamControl
                    key={spec.key}
                    spec={spec}
                    value={params[spec.key] ?? spec.defaultValue}
                    onChange={(value) => onParamChange(strategy.key, spec.key, value)}
                  />
                ))}
              </div>

              <div className="mt-2.5 flex items-center justify-between border-t border-slate-800/60 pt-2">
                <span className="text-[10px] text-slate-500">
                  依赖指标：{strategy.requiredIndicators.join(' / ') || '—'}
                </span>
                <button
                  type="button"
                  disabled={isDefault}
                  onClick={() => onReset(strategy.key)}
                  className="text-[10px] text-slate-500 transition-colors hover:text-slate-300 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  恢复默认参数
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
