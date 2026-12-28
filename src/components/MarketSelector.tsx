import { MARKET_FILTERS, type MarketFilter } from '../utils/format';

/** 顶部一级切换：指数 / 个股 */
export type SymbolMode = 'index' | 'stock';

interface MarketSelectorProps {
  value: MarketFilter;
  onChange: (market: MarketFilter) => void;
  /** 各市场可选指数数量（ALL 为总数） */
  counts?: Partial<Record<MarketFilter, number>>;
  /** 当前标的模式：index（默认）| stock */
  mode?: SymbolMode;
  onModeChange?: (mode: SymbolMode) => void;
  /** 个股（自选股）数量，用于 tab 徽标 */
  stockCount?: number;
}

const MODE_TABS: { key: SymbolMode; label: string }[] = [
  { key: 'index', label: '指数' },
  { key: 'stock', label: '个股' },
];

export default function MarketSelector({
  value,
  onChange,
  counts,
  mode = 'index',
  onModeChange,
  stockCount,
}: MarketSelectorProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* 指数 / 个股 一级切换 */}
      <div
        role="tablist"
        aria-label="标的类型切换"
        className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/70 p-1"
      >
        {MODE_TABS.map((item) => {
          const active = item.key === mode;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              data-mode={item.key}
              onClick={() => onModeChange?.(item.key)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                active
                  ? 'bg-indigo-500/25 text-indigo-200 shadow-inner ring-1 ring-indigo-500/40'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              <span>{item.label}</span>
              {item.key === 'stock' && stockCount !== undefined && (
                <span
                  className={`rounded px-1 text-[10px] leading-4 ${
                    active ? 'bg-indigo-500/20 text-indigo-300' : 'bg-slate-800 text-slate-500'
                  }`}
                >
                  {stockCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 市场筛选（仅指数模式显示；个股按市场过滤同样可用） */}
      <div
        role="tablist"
        aria-label="市场切换"
        className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/70 p-1"
      >
        {MARKET_FILTERS.map((item) => {
          const active = item.key === value;
          const count = counts?.[item.key];
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              data-market={item.key}
              onClick={() => onChange(item.key)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? 'bg-sky-500/20 text-sky-200 shadow-inner ring-1 ring-sky-500/40'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              <span>{item.label}</span>
              {count !== undefined && (
                <span
                  className={`rounded px-1 text-[10px] leading-4 ${
                    active ? 'bg-sky-500/20 text-sky-300' : 'bg-slate-800 text-slate-500'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
