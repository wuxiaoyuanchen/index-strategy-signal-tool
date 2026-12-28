import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IndexMeta, KLine, Quote, SignalDirection, StrategyEvaluation } from '../types';
import { dataSource } from '../data';
import { strategyRegistry, type IConfigurableStrategy } from '../strategies';
import MarketSelector, { type SymbolMode } from '../components/MarketSelector';
import IndexList from '../components/IndexList';
import ChartPanel from '../components/ChartPanel';
import SignalPanel from '../components/SignalPanel';
import StrategyManager from '../components/StrategyManager';
import WatchlistManager from '../components/WatchlistManager';
import { MARKET_LABELS, type MarketFilter } from '../utils/format';
import type { OverlayKey } from '../utils/chartOptions';
import {
  addToWatchlist,
  loadWatchlist,
  removeFromWatchlist,
  saveWatchlist,
} from '../utils/watchlist';
import {
  createDefaultStrategyConfigs,
  evaluateStrategies,
  type StrategyConfigMap,
} from '../utils/evaluate';
import { aggregateSignals, type CompositeSignal } from '../utils/signalAggregator';
import {
  RealtimeService,
  type MinuteSeries,
  type RealtimeQuote,
} from '../data/RealtimeService';

const KLINE_LIMIT = 250;
const DEFAULT_OVERLAYS: OverlayKey[] = ['MA'];

const EMPTY_COMPOSITE: CompositeSignal = aggregateSignals([]);

export default function DashboardPage() {
  const [indices, setIndices] = useState<IndexMeta[]>([]);
  const [watchlist, setWatchlist] = useState<IndexMeta[]>(() => loadWatchlist());
  const [mode, setMode] = useState<SymbolMode>('index');
  const [market, setMarket] = useState<MarketFilter>('ALL');
  const [activeCode, setActiveCode] = useState('');
  const [klines, setKlines] = useState<Record<string, KLine[]>>({});
  const [quotes, setQuotes] = useState<Record<string, Quote | undefined>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [overlays, setOverlays] = useState<OverlayKey[]>(DEFAULT_OVERLAYS);
  const [configs, setConfigs] = useState<StrategyConfigMap>(() => createDefaultStrategyConfigs());
  const [realtimeQuotes, setRealtimeQuotes] = useState<Record<string, RealtimeQuote>>({});
  const [minuteSeries, setMinuteSeries] = useState<MinuteSeries | null>(null);
  const [minuteLoading, setMinuteLoading] = useState(false);
  const [minuteHint, setMinuteHint] = useState<string | undefined>(undefined);
  const requestedRef = useRef<Set<string>>(new Set());
  const realtimeRef = useRef<RealtimeService | null>(null);
  if (realtimeRef.current === null) realtimeRef.current = new RealtimeService();

  const strategies = useMemo(() => strategyRegistry.list() as IConfigurableStrategy[], []);

  /** 拉取指定代码的行情与 K 线（已请求过的跳过），结果合并进 quotes / klines */
  const requestCodes = useCallback(async (codes: string[]) => {
    const pending = codes.filter((code) => !requestedRef.current.has(code));
    if (pending.length === 0) return;
    pending.forEach((code) => requestedRef.current.add(code));
    try {
      const [quoteList, klineList] = await Promise.all([
        Promise.all(pending.map((code) => dataSource.getLatestQuote(code))),
        Promise.all(pending.map((code) => dataSource.getKLine(code, { limit: KLINE_LIMIT }))),
      ]);
      setQuotes((prev) => {
        const next = { ...prev };
        pending.forEach((code, i) => {
          next[code] = quoteList[i] ?? undefined;
        });
        return next;
      });
      setKlines((prev) => {
        const next = { ...prev };
        pending.forEach((code, i) => {
          next[code] = klineList[i] ?? [];
        });
        return next;
      });
    } catch (err: unknown) {
      pending.forEach((code) => requestedRef.current.delete(code));
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  // 1. 加载指数目录 + 指数与自选股的行情与 K 线（用于左侧列表信号色标）
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const list = await dataSource.listIndices();
        if (cancelled) return;
        // listIndices 同时返回指数与自选股，指数模式只取指数
        const indexList = list.filter((item) => item.type !== 'stock');
        setIndices(indexList);
        const codes = [
          ...indexList.map((item) => item.code),
          ...loadWatchlist().map((item) => item.code),
        ];
        await requestCodes(codes);
        if (cancelled) return;
        setActiveCode((prev) => prev || indexList[0]?.code || '');
      } catch (err: unknown) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [requestCodes]);

  // 2. 自选股变化（新增/删除）时按需拉取其行情与 K 线
  useEffect(() => {
    if (watchlist.length === 0) return;
    requestCodes(watchlist.map((item) => item.code));
  }, [watchlist, requestCodes]);

  // 2.1 实时行情服务生命周期：挂载启动（含 visibilitychange 暂停/恢复），卸载清理全部轮询
  useEffect(() => {
    const service = realtimeRef.current!;
    service.start();
    return () => {
      service.stop();
    };
  }, []);

  // 2.2 列表批量报价轮询（5 秒）：覆盖指数目录 + 自选股全部标的
  const allCodes = useMemo(
    () => [...indices, ...watchlist].map((item) => item.code),
    [indices, watchlist],
  );
  const allCodesKey = allCodes.join(',');
  useEffect(() => {
    const service = realtimeRef.current!;
    if (allCodes.length === 0) return undefined;
    return service.subscribeQuotes(allCodes, (snapshot) => {
      setRealtimeQuotes(snapshot);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allCodesKey]);

  // 2.3 当前选中标的的分时轮询（切换时中止旧请求、清理旧轮询）
  useEffect(() => {
    const service = realtimeRef.current!;
    if (!activeCode) return undefined;
    setMinuteSeries(null);
    setMinuteHint(undefined);
    setMinuteLoading(true);
    return service.subscribeMinute(activeCode, (series) => {
      setMinuteLoading(false);
      if (series) {
        setMinuteSeries(series);
        setMinuteHint(
          series.source === 'minute'
            ? '分时折线（minute/query）'
            : undefined,
        );
      } else {
        setMinuteHint('分时数据获取失败，已保留上次数据');
      }
    });
  }, [activeCode]);

  const allMetas = useMemo(() => [...indices, ...watchlist], [indices, watchlist]);

  // 3. 按当前策略配置评估全部标的（配置变化时实时重算）
  const evaluationsByCode = useMemo<Record<string, StrategyEvaluation[]>>(() => {
    const result: Record<string, StrategyEvaluation[]> = {};
    for (const meta of allMetas) {
      const kline = klines[meta.code] ?? [];
      result[meta.code] = evaluateStrategies(meta, kline, configs);
    }
    return result;
  }, [allMetas, klines, configs]);

  const signalDirections = useMemo<Record<string, SignalDirection | undefined>>(() => {
    const result: Record<string, SignalDirection | undefined> = {};
    for (const meta of allMetas) {
      const evaluations = evaluationsByCode[meta.code];
      if (!evaluations || evaluations.length === 0) continue;
      result[meta.code] = aggregateSignals(evaluations).direction;
    }
    return result;
  }, [allMetas, evaluationsByCode]);

  /** 当前模式的候选池：指数模式 → 指数目录；个股模式 → 自选股 */
  const activePool = mode === 'index' ? indices : watchlist;

  const filteredIndices = useMemo(
    () => (market === 'ALL' ? activePool : activePool.filter((item) => item.market === market)),
    [activePool, market],
  );

  const marketCounts = useMemo(() => {
    const counts: Partial<Record<MarketFilter, number>> = { ALL: activePool.length };
    for (const meta of activePool) {
      counts[meta.market] = (counts[meta.market] ?? 0) + 1;
    }
    return counts;
  }, [activePool]);

  // 切换模式/市场后，若当前选中标的不在新列表内，自动选第一个
  useEffect(() => {
    if (filteredIndices.length === 0) return;
    if (!filteredIndices.some((item) => item.code === activeCode)) {
      setActiveCode(filteredIndices[0].code);
    }
  }, [filteredIndices, activeCode]);

  const activeMeta = useMemo(
    () => allMetas.find((item) => item.code === activeCode) ?? null,
    [allMetas, activeCode],
  );

  // 列表行情：实时快照优先，未到达时回退日K快照 quote
  const displayQuotes = useMemo<Record<string, Quote | undefined>>(() => {
    const merged: Record<string, Quote | undefined> = { ...quotes };
    for (const [code, rt] of Object.entries(realtimeQuotes)) {
      merged[code] = rt;
    }
    return merged;
  }, [quotes, realtimeQuotes]);
  const activeKline = klines[activeCode] ?? [];
  const activeEvaluations = evaluationsByCode[activeCode] ?? [];
  const activeComposite = useMemo(
    () => (activeEvaluations.length > 0 ? aggregateSignals(activeEvaluations) : EMPTY_COMPOSITE),
    [activeEvaluations],
  );

  const enabledStrategyCount = useMemo(
    () => strategies.filter((item) => configs[item.key]?.enabled).length,
    [strategies, configs],
  );

  const handleToggleOverlay = useCallback((key: OverlayKey) => {
    setOverlays((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  }, []);

  const handleToggleStrategy = useCallback((key: string, enabled: boolean) => {
    setConfigs((prev) => ({
      ...prev,
      [key]: {
        enabled,
        params: prev[key]?.params ?? {},
      },
    }));
  }, []);

  const handleParamChange = useCallback((key: string, paramKey: string, value: number) => {
    setConfigs((prev) => ({
      ...prev,
      [key]: {
        enabled: prev[key]?.enabled ?? true,
        params: { ...(prev[key]?.params ?? {}), [paramKey]: value },
      },
    }));
  }, []);

  const handleResetStrategy = useCallback(
    (key: string) => {
      const strategy = strategies.find((item) => item.key === key);
      if (!strategy) return;
      setConfigs((prev) => ({
        ...prev,
        [key]: { enabled: prev[key]?.enabled ?? true, params: { ...strategy.defaultParams } },
      }));
    },
    [strategies],
  );

  const handleResetAll = useCallback(() => {
    setConfigs(createDefaultStrategyConfigs());
  }, []);

  // 添加自选股：返回错误文案（null 表示成功），成功时持久化并选中
  const handleAddStock = useCallback(
    (rawInput: string): string | null => {
      const result = addToWatchlist(watchlist, rawInput);
      if (result.error || !result.added) return result.error ?? '添加失败';
      setWatchlist(result.list);
      saveWatchlist(result.list);
      setActiveCode(result.added.code);
      return null;
    },
    [watchlist],
  );

  const handleRemoveStock = useCallback((code: string) => {
    setWatchlist((prev) => {
      const next = removeFromWatchlist(prev, code);
      saveWatchlist(next);
      return next;
    });
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-ink text-slate-100">
      {/* 顶部导航 */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[1800px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 text-sm font-black text-white shadow-lg shadow-sky-500/20">
              指
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-white">指数策略信号工具</h1>
              <p className="text-[10px] text-slate-500">多市场 · 指数/个股 · 技术指标 · 可插拔策略</p>
            </div>
          </div>

          <div className="mx-auto">
            <MarketSelector
              value={market}
              onChange={setMarket}
              counts={marketCounts}
              mode={mode}
              onModeChange={setMode}
              stockCount={watchlist.length}
            />
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <span className="hidden items-center gap-1.5 rounded-full border border-slate-800 px-2.5 py-1 sm:inline-flex">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              {dataSource.name}
            </span>
            <span className="hidden rounded-full border border-slate-800 px-2.5 py-1 md:inline-flex">
              策略 {enabledStrategyCount}/{strategies.length} 启用
            </span>
          </div>
        </div>
      </header>

      {error && (
        <div className="mx-auto mt-3 w-full max-w-[1800px] px-4">
          <div className="rounded-lg border border-rose-800 bg-rose-950/40 px-4 py-2 text-sm text-rose-300">
            数据加载失败：{error}
          </div>
        </div>
      )}

      {/* 主体：左列表 + 中图表 + 右信号 */}
      <main className="mx-auto grid w-full max-w-[1800px] flex-1 gap-3 p-3 lg:grid-cols-[270px_minmax(0,1fr)_340px]">
        <div className="flex min-h-[300px] flex-col gap-2 lg:h-[calc(100vh-230px)] lg:min-h-0">
          {mode === 'stock' && (
            <WatchlistManager
              items={watchlist}
              onAdd={handleAddStock}
              onRemove={handleRemoveStock}
              showList={false}
              quotes={displayQuotes}
            />
          )}
          <div className="flex min-h-0 flex-1 flex-col">
            <IndexList
              indices={filteredIndices}
              activeCode={activeCode}
              onSelect={setActiveCode}
              quotes={displayQuotes}
              signalDirections={signalDirections}
              marketLabel={MARKET_LABELS[market]}
              mode={mode}
              onRemove={mode === 'stock' ? handleRemoveStock : undefined}
            />
          </div>
        </div>

        <div className="flex min-h-[520px] flex-col lg:h-[calc(100vh-230px)] lg:min-h-0">
          <ChartPanel
            meta={activeMeta}
            kline={activeKline}
            quote={quotes[activeCode] ?? null}
            loading={loading}
            activeOverlays={overlays}
            onToggleOverlay={handleToggleOverlay}
            minuteSeries={minuteSeries}
            minuteLoading={minuteLoading}
            minuteHint={minuteHint}
            realtimeQuote={realtimeQuotes[activeCode] ?? null}
          />
        </div>

        <div className="flex min-h-[300px] flex-col lg:h-[calc(100vh-230px)] lg:min-h-0">
          <SignalPanel
            meta={activeMeta}
            composite={activeComposite}
            evaluations={activeEvaluations}
            enabledStrategyCount={enabledStrategyCount}
          />
        </div>
      </main>

      {/* 底部策略管理 */}
      <footer className="mx-auto w-full max-w-[1800px] px-3 pb-4">
        <StrategyManager
          strategies={strategies}
          configs={configs}
          onToggle={handleToggleStrategy}
          onParamChange={handleParamChange}
          onReset={handleResetStrategy}
          onResetAll={handleResetAll}
        />
      </footer>
    </div>
  );
}
