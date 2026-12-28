import { useState } from 'react';
import type { IndexMeta, Quote, SignalDirection } from '../types';
import { MARKET_LABELS } from '../utils/format';
import { directionStyle } from '../utils/signalStyle';
import RealtimeTicker from './RealtimeTicker';

interface WatchlistManagerProps {
  /** 当前自选股列表 */
  items: IndexMeta[];
  /** 添加回调：传入用户原始输入（如 600519 / AAPL / 600519 贵州茅台） */
  onAdd: (rawInput: string) => string | null;
  /** 删除回调 */
  onRemove?: (code: string) => void;
  activeCode?: string;
  onSelect?: (code: string) => void;
  quotes?: Record<string, Quote | undefined>;
  signalDirections?: Record<string, SignalDirection | undefined>;
  /** 是否由本组件渲染列表（默认 true；DashboardPage 由 IndexList 展示列表时传 false） */
  showList?: boolean;
}

/** 自选股管理：输入股票代码添加（自动识别 A股/美股），列表展示 + 删除 */
export default function WatchlistManager({
  items,
  onAdd,
  onRemove,
  activeCode,
  onSelect,
  quotes = {},
  signalDirections = {},
  showList = true,
}: WatchlistManagerProps) {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');

  const handleAdd = () => {
    const err = onAdd(input);
    if (err) {
      setError(err);
      return;
    }
    setInput('');
    setError('');
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60">
      <div className="border-b border-slate-800 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-200">自选股管理</h2>
          <span className="text-[11px] text-slate-500">{items.length} 只</span>
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              if (error) setError('');
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleAdd();
            }}
            placeholder="代码或代码+名称，如 600519 / AAPL"
            aria-label="添加股票代码"
            data-testid="watchlist-input"
            className="min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-1.5 text-xs text-slate-200 placeholder-slate-600 outline-none transition focus:border-sky-500/50 focus:ring-1 focus:ring-sky-500/30"
          />
          <button
            type="button"
            onClick={handleAdd}
            data-testid="watchlist-add"
            className="shrink-0 rounded-lg border border-sky-500/50 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-500/25"
          >
            添加
          </button>
        </div>
        {error && (
          <p className="mt-1.5 text-[11px] text-rose-400" data-testid="watchlist-error">
            {error}
          </p>
        )}
        <p className="mt-1.5 text-[10px] leading-relaxed text-slate-500">
          6 位数字自动识别 A股（6 开头 sh / 0·3 开头 sz），字母识别美股（us.）
        </p>
      </div>

      {showList && (
        <ul className="space-y-1 p-2">
          {items.length === 0 && (
            <li className="px-3 py-6 text-center text-xs text-slate-500">暂无自选股，输入代码添加</li>
          )}
          {items.map((item) => {
            const quote = quotes[item.code];
            const direction = signalDirections[item.code];
            const style = direction ? directionStyle(direction) : null;
            const active = item.code === activeCode;
            return (
              <li
                key={item.code}
                className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 ${
                  active
                    ? 'border-sky-500/50 bg-sky-500/10'
                    : 'border-transparent hover:border-slate-700 hover:bg-slate-800/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect?.(item.code)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      style ? style.dotClass : 'bg-slate-700'
                    }`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-slate-200">{item.name}</span>
                      <span className="shrink-0 rounded bg-slate-800 px-1 text-[10px] leading-4 text-slate-400">
                        {MARKET_LABELS[item.market]}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[11px] text-slate-500">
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
                </button>
                {onRemove && (
                  <button
                    type="button"
                    onClick={() => onRemove(item.code)}
                    aria-label={`删除 ${item.name}`}
                    title="删除"
                    data-testid={`watchlist-remove-${item.code}`}
                    className="shrink-0 rounded-md border border-slate-800 px-1.5 py-0.5 text-[11px] text-slate-500 transition-colors hover:border-rose-500/50 hover:text-rose-300"
                  >
                    删除
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
