import { useMemo, useState } from 'react';
import type { IndexMeta, Quote, SignalDirection } from '../types';
import { currencySymbol, MARKET_LABELS } from '../utils/format';
import { directionStyle } from '../utils/signalStyle';
import RealtimeTicker from './RealtimeTicker';

interface IndexListProps {
  indices: IndexMeta[];
  activeCode: string;
  onSelect: (code: string) => void;
  /** code → 最新行情 */
  quotes: Record<string, Quote | undefined>;
  /** code → 综合信号方向（未评估时为 undefined） */
  signalDirections: Record<string, SignalDirection | undefined>;
  /** 当前选中的市场筛选（用于空态提示） */
  marketLabel?: string;
  /** 列表模式：index（默认，展示指数）| stock（展示自选股） */
  mode?: 'index' | 'stock';
  /** 个股模式下删除自选股的回调 */
  onRemove?: (code: string) => void;
}

export default function IndexList({
  indices,
  activeCode,
  onSelect,
  quotes,
  signalDirections,
  marketLabel,
  mode = 'index',
  onRemove,
}: IndexListProps) {
  const [keyword, setKeyword] = useState('');
  const isStock = mode === 'stock';

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return indices;
    return indices.filter(
      (item) =>
        item.name.toLowerCase().includes(kw) ||
        item.code.toLowerCase().includes(kw) ||
        item.shortName.toLowerCase().includes(kw),
    );
  }, [indices, keyword]);

  return (
    <aside className="flex min-h-0 flex-col rounded-2xl border border-slate-800 bg-slate-900/60">
      <div className="border-b border-slate-800 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-200">{isStock ? '自选股' : '指数列表'}</h2>
          <span className="text-[11px] text-slate-500">{indices.length} {isStock ? '只' : '个'}</span>
        </div>
        <div className="relative">
          <input
            type="text"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder={isStock ? '搜索自选股名称 / 代码' : '搜索名称 / 代码'}
            aria-label={isStock ? '搜索自选股' : '搜索指数'}
            className="w-full rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-1.5 text-xs text-slate-200 placeholder-slate-600 outline-none transition focus:border-sky-500/50 focus:ring-1 focus:ring-sky-500/30"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword('')}
              aria-label="清空搜索"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-500 hover:text-slate-300"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      <ul className="flex-1 space-y-1 overflow-y-auto p-2">
        {filtered.length === 0 && (
          <li className="px-3 py-8 text-center text-xs text-slate-500">
            {keyword
              ? `没有匹配的${isStock ? '自选股' : '指数'}`
              : isStock
                ? '暂无自选股，请在上方添加'
                : `${marketLabel ?? '当前市场'}暂无指数`}
          </li>
        )}
        {filtered.map((item) => {
          const quote = quotes[item.code];
          const direction = signalDirections[item.code];
          const style = direction ? directionStyle(direction) : null;
          const active = item.code === activeCode;
          return (
            <li key={item.code} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSelect(item.code)}
                data-index-code={item.code}
                data-signal={direction ?? 'NONE'}
                className={`group flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all ${
                  active
                    ? 'border-sky-500/50 bg-sky-500/10 shadow-[0_0_0_1px_rgba(56,189,248,0.15)]'
                    : 'border-transparent hover:border-slate-700 hover:bg-slate-800/60'
                }`}
              >
                <span
                  title={style ? `综合信号：${style.label}` : '暂未评估'}
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    style ? style.dotClass : 'bg-slate-700'
                  } ${style ? 'shadow-[0_0_8px_currentColor]' : ''}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`truncate text-sm font-medium ${
                        active ? 'text-white' : 'text-slate-200'
                      }`}
                    >
                      {item.name}
                    </span>
                    <span className="shrink-0 rounded bg-slate-800 px-1 text-[10px] leading-4 text-slate-400">
                      {MARKET_LABELS[item.market]}
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                    {item.code}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <RealtimeTicker
                    price={quote?.price}
                    changePct={quote?.changePct}
                    priceClassName="text-sm"
                  />
                </span>
                {style && (
                  <span
                    className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${style.badgeClass}`}
                  >
                    {style.short}
                  </span>
                )}
              </button>
              {isStock && onRemove && (
                <button
                  type="button"
                  onClick={() => onRemove(item.code)}
                  aria-label={`删除 ${item.name}`}
                  title="删除自选股"
                  data-testid={`watchlist-remove-${item.code}`}
                  className="shrink-0 rounded-md border border-slate-800 px-1.5 py-1 text-[11px] text-slate-500 transition-colors hover:border-rose-500/50 hover:text-rose-300"
                >
                  ✕
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <div className="border-t border-slate-800 px-3 py-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-400" /> 买入
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-400" /> 卖出
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-slate-400" /> 持有
          </span>
          {quotes[activeCode] && (
            <span className="ml-auto text-slate-600">
              {currencySymbol(indices.find((i) => i.code === activeCode)?.currency)}
            </span>
          )}
        </div>
      </div>
    </aside>
  );
}
