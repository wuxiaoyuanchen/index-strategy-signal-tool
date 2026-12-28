import type { IDataSource, IndexMeta, KLine, KLineQueryOptions, Quote } from '../types';
import { INDEX_CATALOG, INDEX_CATALOG_MAP } from './indexCatalog';
import { MockDataSource } from './MockDataSource';
import { parseStockCode, stockMetaFromCode } from './stockSymbol';
import { loadWatchlist } from '../utils/watchlist';

/** 腾讯 gtimg 行情端点（浏览器可直连：Access-Control-Allow-Origin: *，无需 proxy） */
const TENCENT_BASE = 'https://web.ifzq.gtimg.cn/appstock/app';
const DEFAULT_FETCH_COUNT = 320;
const MAX_FETCH_COUNT = 2000;

/**
 * 腾讯 K 线行结构：[date, open, close, high, low, volume, ...]
 * ⚠️ close 在下标 2（不是 3），high/low 在 3/4 —— 已用东财同日数据交叉验证
 */
type TencentKLineRow = unknown[];

interface TencentIndexNode {
  day?: TencentKLineRow[];
  qfqday?: TencentKLineRow[];
  qt?: Record<string, unknown>;
}

interface TencentKLinePayload {
  code?: number | string;
  msg?: string;
  data?: Record<string, TencentIndexNode> | null;
}

/** Yahoo Finance v8 chart 接口返回的最小结构（日经 225 备选源，经 /api/yahoo proxy） */
interface YahooChartPayload {
  chart?: {
    result?: Array<{
      meta?: { currency?: string; exchangeTimezoneName?: string };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }> | null;
    error?: { code?: string; description?: string } | null;
  };
}

export interface TencentSymbolInfo {
  /** 腾讯符号，如 sh000001 / hkHSI / us.INX */
  symbol: string;
  /** fqkline：A股/港股；usfqkline：美股（fqkline 对美股只回 1 根，历史必须用 usfqkline） */
  endpoint: 'fqkline' | 'usfqkline';
}

/** 指数代码 → 腾讯符号映射（A股/港股用 fqkline，美股用 usfqkline） */
export const TENCENT_SYMBOLS: Record<string, TencentSymbolInfo> = {
  '000001.SH': { symbol: 'sh000001', endpoint: 'fqkline' },
  '399001.SZ': { symbol: 'sz399001', endpoint: 'fqkline' },
  '399006.SZ': { symbol: 'sz399006', endpoint: 'fqkline' },
  '000300.SH': { symbol: 'sh000300', endpoint: 'fqkline' },
  'HSI.HK': { symbol: 'hkHSI', endpoint: 'fqkline' },
  'HSTECH.HK': { symbol: 'hkHSTECH', endpoint: 'fqkline' },
  'SPX.US': { symbol: 'us.INX', endpoint: 'usfqkline' },
  'IXIC.US': { symbol: 'us.IXIC', endpoint: 'usfqkline' },
  'DJI.US': { symbol: 'us.DJI', endpoint: 'usfqkline' },
};

/**
 * 解析任意标的（指数 / 个股）的腾讯符号：
 * - 指数走 TENCENT_SYMBOLS
 * - 个股（sh600519 / sz000001 / us.AAPL）按 stockSymbol 规则推导端点
 */
export function resolveTencentSymbol(code: string): TencentSymbolInfo | null {
  const index = TENCENT_SYMBOLS[code];
  if (index) return index;
  const stock = parseStockCode(code);
  if (stock) return { symbol: stock.apiSymbol, endpoint: stock.endpoint };
  return null;
}

/** 腾讯不支持的指数（日经 225）→ Yahoo Finance 符号，走 Vite proxy /api/yahoo */
export const YAHOO_SYMBOLS: Record<string, string> = {
  'N225.JP': '^N225',
};

export interface TencentDataSourceOptions {
  /** 请求失败 / 空响应时的降级数据源，默认 new MockDataSource() */
  fallback?: IDataSource;
  /** 可注入 fetch（测试用），默认全局 fetch */
  fetchImpl?: typeof fetch;
  /** 单次请求超时（毫秒），默认 8000 */
  timeoutMs?: number;
  /** Yahoo 代理前缀（Vite dev/preview proxy），默认 '/api/yahoo' */
  yahooBase?: string;
  /** K 线缓存有效期（毫秒），默认 5 分钟 */
  cacheTtlMs?: number;
  /** 某指数请求失败后的冷却期（毫秒），默认 60 秒 */
  failureCooldownMs?: number;
}

interface RawQuote {
  price: number;
  prevClose: number;
  open: number;
  high: number;
  low: number;
  change: number;
  changePct: number;
  volume: number;
  timestamp: string;
}

interface FetchedResult {
  rows: KLine[];
  rawQuote: RawQuote | null;
}

function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function pctOf(close: number, prevClose: number): number {
  if (!prevClose) return 0;
  return round2(((close - prevClose) / prevClose) * 100);
}

/** 按交易所时区把 Unix 秒格式化为 YYYY-MM-DD（Yahoo 日期不能简单用 UTC 截断） */
function formatDateInTz(seconds: number, timeZone: string): string {
  const d = new Date(seconds * 1000);
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const y = get('year');
    const m = get('month');
    const day = get('day');
    if (y && m && day) return `${y}-${m}-${day}`;
  } catch {
    // 时区非法时退回 UTC
  }
  return d.toISOString().slice(0, 10);
}

/** 腾讯 qt 时间字段 → ISO 时间戳（A股/港股为 20261222104930 北京时间 UTC+8，美股为 2026-12-21 16:43:54） */
function toIsoTimestamp(raw: unknown): string {
  const s = String(raw ?? '').trim();
  const compact = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(s);
  const spaced = /^(\d{4})[-/](\d{2})[-/](\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(s);
  if (compact) {
    // 紧凑格式为北京时间（UTC+8）
    const d = new Date(`${compact[1]}-${compact[2]}-${compact[3]}T${compact[4]}:${compact[5]}:${compact[6]}+08:00`);
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }
  if (spaced) {
    const d = new Date(`${spaced[1]}-${spaced[2]}-${spaced[3]}T${spaced[4]}:${spaced[5]}:${spaced[6]}`);
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }
  return new Date().toISOString();
}

/**
 * 解析腾讯 K 线数组 → KLine[]。
 * 行顺序：[date, open, close, high, low, volume]（close 在下标 2）。
 * 腾讯不返回成交额与涨跌幅：amount 用 收盘价×成交量 近似，changePct 用前一根收盘价计算。
 */
export function parseTencentKLine(rows: TencentKLineRow[] | undefined): KLine[] {
  if (!Array.isArray(rows)) return [];
  const result: KLine[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const date = String(row[0] ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const open = num(row[1]);
    const close = num(row[2]); // ⚠️ close 在下标 2
    const high = num(row[3]);
    const low = num(row[4]);
    const volume = num(row[5]);
    if (close <= 0) continue;
    const prevClose = result.length > 0 ? result[result.length - 1].close : 0;
    result.push({
      date,
      open: round2(open),
      high: round2(Math.max(high, open, close)),
      low: round2(Math.min(low || open, open, close)),
      close: round2(close),
      volume,
      amount: Math.round(volume * close),
      changePct: pctOf(close, prevClose),
    });
  }
  return result;
}

/** 解析腾讯 qt 快照数组（qt[symbol]）→ RawQuote；字段：3 最新价 / 4 昨收 / 5 今开 / 6 成交量 / 31 涨跌额 / 32 涨跌幅 / 33 最高 / 34 最低 */
export function parseTencentQuote(arr: unknown[]): RawQuote | null {
  if (!Array.isArray(arr) || arr.length < 7) return null;
  const price = num(arr[3]);
  if (price <= 0) return null;
  const prevClose = num(arr[4]);
  const open = num(arr[5]) || price;
  const volume = num(arr[6]);
  const change = arr[31] !== undefined && arr[31] !== '' ? num(arr[31]) : round2(price - prevClose);
  const changePct = arr[32] !== undefined && arr[32] !== '' ? num(arr[32]) : pctOf(price, prevClose);
  const high = num(arr[33]) || Math.max(price, open);
  const low = num(arr[34]) || Math.min(price, open);
  return {
    price: round2(price),
    prevClose: round2(prevClose),
    open: round2(open),
    high: round2(high),
    low: round2(low),
    change: round2(change),
    changePct: round2(changePct),
    volume,
    timestamp: toIsoTimestamp(arr[30]),
  };
}

/** 解析 Yahoo Finance v8 chart 响应 → KLine[]（过滤 close 为 null 的行） */
export function parseYahooChart(payload: YahooChartPayload): KLine[] {
  const result = payload?.chart?.result?.[0];
  const timestamps = result?.timestamp;
  const quote = result?.indicators?.quote?.[0];
  if (!Array.isArray(timestamps) || !quote) return [];
  const tz = result?.meta?.exchangeTimezoneName ?? 'UTC';
  const rows: KLine[] = [];
  for (let i = 0; i < timestamps.length; i += 1) {
    const close = quote.close?.[i];
    const open = quote.open?.[i];
    if (close === null || close === undefined || open === null || open === undefined) continue;
    const c = num(close);
    const o = num(open);
    if (c <= 0) continue;
    const volume = num(quote.volume?.[i]);
    const prevClose = rows.length > 0 ? rows[rows.length - 1].close : 0;
    rows.push({
      date: formatDateInTz(timestamps[i], tz),
      open: round2(o),
      high: round2(Math.max(num(quote.high?.[i]), o, c)),
      low: round2(Math.min(num(quote.low?.[i]) || o, o, c)),
      close: round2(c),
      volume,
      amount: Math.round(volume * c),
      changePct: pctOf(c, prevClose),
    });
  }
  return rows;
}

/**
 * 真实数据源（腾讯 gtimg 为主）：
 * - A股 / 港股：腾讯 fqkline 端点（浏览器 CORS * 直连）
 * - 美股：腾讯 usfqkline 端点（fqkline 对美股只回 1 根，必须用 usfqkline）
 * - 日经 225：腾讯不支持，走 Yahoo Finance chart（经 Vite proxy /api/yahoo）
 * - 网络失败 / 空响应 / 未知指数：自动降级到 MockDataSource，不抛异常
 */
export class TencentDataSource implements IDataSource {
  readonly id = 'tencent';
  readonly name = '腾讯行情 (Tencent)';
  readonly kind = 'real' as const;

  private readonly catalog: IndexMeta[];
  private readonly fallback: IDataSource;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly yahooBase: string;
  private readonly cacheTtlMs: number;
  private readonly failureCooldownMs: number;
  private readonly cache = new Map<string, { fetchedAt: number; rows: KLine[]; rawQuote: RawQuote | null }>();
  private readonly inFlight = new Map<string, Promise<FetchedResult | null>>();
  private readonly cooldownUntil = new Map<string, number>();
  private readonly degradedCodes = new Set<string>();

  constructor(options: TencentDataSourceOptions = {}) {
    this.catalog = INDEX_CATALOG;
    this.fallback = options.fallback ?? new MockDataSource();
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.yahooBase = (options.yahooBase ?? '/api/yahoo').replace(/\/$/, '');
    this.cacheTtlMs = options.cacheTtlMs ?? 5 * 60 * 1000;
    this.failureCooldownMs = options.failureCooldownMs ?? 60 * 1000;
  }

  /** 最近是否有指数走了降级（便于 UI/调试展示） */
  get degraded(): boolean {
    return this.degradedCodes.size > 0;
  }

  /** 发生过降级的指数代码 */
  get degradedCodesList(): string[] {
    return [...this.degradedCodes];
  }

  async listIndices(): Promise<IndexMeta[]> {
    const indices = this.catalog.map((item) => ({ ...item }));
    const known = new Set(indices.map((item) => item.code));
    // 指数列表 + 用户自选股（localStorage: watchlist_stocks）
    const watchlist = loadWatchlist().filter((item) => !known.has(item.code));
    return [...indices, ...watchlist];
  }

  async getIndexMeta(code: string): Promise<IndexMeta | null> {
    const meta = INDEX_CATALOG_MAP[code];
    if (meta) return { ...meta };
    // 个股代码（sh600519 / sz000001 / us.AAPL）
    return stockMetaFromCode(code);
  }

  async getKLine(code: string, options: KLineQueryOptions = {}): Promise<KLine[]> {
    const meta = await this.getIndexMeta(code);
    if (!meta) {
      throw new Error(`[TencentDataSource] 未知指数代码: ${code}`);
    }
    const fetched = await this.fetchRealKLine(code, options);
    if (fetched && fetched.rows.length > 0) {
      this.degradedCodes.delete(code);
      return this.applyOptions(fetched.rows, options);
    }
    this.degradedCodes.add(code);
    return this.fallback.getKLine(code, options);
  }

  async getLatestQuote(code: string): Promise<Quote | null> {
    const meta = await this.getIndexMeta(code);
    if (!meta) return null;
    const fetched = await this.fetchRealKLine(code, { limit: 2 });
    if (fetched && fetched.rows.length > 0) {
      this.degradedCodes.delete(code);
      const rows = fetched.rows;
      const last = rows[rows.length - 1];
      const prevClose = rows.length > 1 ? rows[rows.length - 2].close : last.open;
      const raw = fetched.rawQuote;
      if (raw) {
        return {
          code,
          name: meta.name,
          price: raw.price,
          change: raw.change,
          changePct: raw.changePct,
          open: raw.open,
          high: raw.high,
          low: raw.low,
          prevClose: raw.prevClose,
          volume: raw.volume,
          timestamp: raw.timestamp,
        };
      }
      return {
        code,
        name: meta.name,
        price: last.close,
        change: round2(last.close - prevClose),
        changePct: pctOf(last.close, prevClose),
        open: last.open,
        high: last.high,
        low: last.low,
        prevClose,
        volume: last.volume,
        timestamp: new Date().toISOString(),
      };
    }
    this.degradedCodes.add(code);
    return this.fallback.getLatestQuote(code);
  }

  private cacheKey(code: string, options: KLineQueryOptions): string {
    return `${code}|${options.startDate ?? ''}|${options.endDate ?? ''}`;
  }

  /** 拉取真实 K 线；失败/不支持返回 null，由调用方降级 */
  private async fetchRealKLine(code: string, options: KLineQueryOptions): Promise<FetchedResult | null> {
    const now = Date.now();
    const cooldown = this.cooldownUntil.get(code);
    if (cooldown && now < cooldown) return null;

    const key = this.cacheKey(code, options);
    const cached = this.cache.get(key);
    if (cached && now - cached.fetchedAt < this.cacheTtlMs) {
      return { rows: cached.rows, rawQuote: cached.rawQuote };
    }

    // 并发请求（如 getKLine 与 getLatestQuote 同时发起）复用同一请求
    const pending = this.inFlight.get(key);
    if (pending) return pending;
    const task = this.doFetch(code, options, key);
    this.inFlight.set(key, task);
    try {
      return await task;
    } finally {
      this.inFlight.delete(key);
    }
  }

  private async doFetch(code: string, options: KLineQueryOptions, key: string): Promise<FetchedResult | null> {
    const now = Date.now();
    try {
      let rows: KLine[] = [];
      let rawQuote: RawQuote | null = null;
      if (resolveTencentSymbol(code)) {
        const res = await this.requestTencent(code, options);
        rows = res.rows;
        rawQuote = res.rawQuote;
      } else if (YAHOO_SYMBOLS[code]) {
        rows = await this.requestYahoo(code, options);
      } else {
        // 暂不支持真实行情的指数 → 直接降级
        return null;
      }
      if (rows.length === 0) {
        throw new Error('返回数据为空');
      }
      rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      this.cache.set(key, { fetchedAt: now, rows, rawQuote });
      return { rows, rawQuote };
    } catch (err) {
      this.cooldownUntil.set(code, now + this.failureCooldownMs);
      console.warn(
        `[TencentDataSource] ${code} 真实数据获取失败，已降级到 MockDataSource:`,
        err instanceof Error ? err.message : err,
      );
      return null;
    }
  }

  private async requestTencent(
    code: string,
    options: KLineQueryOptions,
  ): Promise<{ rows: KLine[]; rawQuote: RawQuote | null }> {
    const info = resolveTencentSymbol(code);
    if (!info) throw new Error(`未知腾讯符号: ${code}`);
    const count = this.computeCount(options);
    const start = options.startDate ?? '';
    const end = options.endDate ?? '';
    const buildUrl = (symbol: string) =>
      `${TENCENT_BASE}/${info.endpoint}/get?param=${symbol},day,${start},${end},${count},qfq`;
    const payload = await this.fetchJson<TencentKLinePayload>(buildUrl(info.symbol));
    if (payload.code !== undefined && String(payload.code) !== '0') {
      throw new Error(`腾讯接口返回 code=${payload.code} ${payload.msg ?? ''}`.trim());
    }
    const node = payload.data?.[info.symbol];
    if (!node) {
      throw new Error('腾讯接口返回缺少数据节点');
    }
    let rawRows = node.day ?? node.qfqday ?? [];
    let rows = parseTencentKLine(rawRows);
    const qtArr = node.qt?.[info.symbol];
    const rawQuote = Array.isArray(qtArr) ? parseTencentQuote(qtArr) : null;

    // 美股 usfqkline 对不带交易所后缀的符号（如 us.AAPL）只返回 2 根历史；
    // qt[2] 携带完整符号（如 AAPL.OQ），用它重查一次可获得完整日K
    if (info.endpoint === 'usfqkline' && rows.length < 60 && Array.isArray(qtArr)) {
      const fullTicker = String(qtArr[2] ?? '').trim();
      const baseTicker = info.symbol.replace(/^us\./i, '');
      if (fullTicker && fullTicker.toUpperCase() !== baseTicker.toUpperCase()) {
        const fullSymbol = `us.${fullTicker}`;
        try {
          const retryPayload = await this.fetchJson<TencentKLinePayload>(buildUrl(fullSymbol));
          const retryNode = retryPayload.data?.[fullSymbol];
          if (retryNode) {
            const retryRows = parseTencentKLine(retryNode.day ?? retryNode.qfqday ?? []);
            if (retryRows.length > rows.length) rows = retryRows;
          }
        } catch {
          // 补查失败时保留首次结果（不触发降级）
        }
      }
    }
    return { rows, rawQuote };
  }

  /** 请求根数：多取 1 根用于计算首根 changePct；美股 usfqkline 忽略 startDate，需按区间估算根数 */
  private computeCount(options: KLineQueryOptions): number {
    const limit = options.limit ?? 250;
    if (options.startDate) {
      const startMs = Date.parse(`${options.startDate}T00:00:00Z`);
      const endMs = options.endDate ? Date.parse(`${options.endDate}T00:00:00Z`) : Date.now();
      if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
        const spanDays = Math.ceil((endMs - startMs) / 86400000);
        const estimate = Math.ceil((spanDays * 5) / 7) + 10;
        return Math.min(MAX_FETCH_COUNT, Math.max(30, estimate));
      }
    }
    return Math.min(MAX_FETCH_COUNT, Math.max(limit + 1, DEFAULT_FETCH_COUNT));
  }

  private async requestYahoo(code: string, options: KLineQueryOptions): Promise<KLine[]> {
    const symbol = YAHOO_SYMBOLS[code];
    const limit = options.limit ?? 250;
    let rangeQuery = limit > 500 ? 'range=5y' : 'range=2y';
    if (options.startDate || options.endDate) {
      const p1 = options.startDate
        ? Math.floor(new Date(`${options.startDate}T00:00:00Z`).getTime() / 1000)
        : Math.floor((Date.now() - 900 * 24 * 3600 * 1000) / 1000);
      const p2 = options.endDate
        ? Math.floor(new Date(`${options.endDate}T23:59:59Z`).getTime() / 1000)
        : Math.floor(Date.now() / 1000) + 86400;
      rangeQuery = `period1=${p1}&period2=${p2}`;
    }
    const url =
      `${this.yahooBase}/v8/finance/chart/${encodeURIComponent(symbol)}` +
      `?interval=1d&${rangeQuery}`;
    const payload = await this.fetchJson<YahooChartPayload>(url);
    if (payload.chart?.error) {
      throw new Error(
        `Yahoo 接口错误: ${payload.chart.error.description ?? payload.chart.error.code ?? 'unknown'}`,
      );
    }
    return parseYahooChart(payload);
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(url, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  private applyOptions(rows: KLine[], options: KLineQueryOptions): KLine[] {
    let result = rows;
    if (options.startDate) {
      result = result.filter((row) => row.date >= options.startDate!);
    }
    if (options.endDate) {
      result = result.filter((row) => row.date <= options.endDate!);
    }
    const limit = options.limit ?? 250;
    if (limit > 0 && result.length > limit) {
      result = result.slice(result.length - limit);
    }
    return result.map((row) => ({ ...row }));
  }
}
