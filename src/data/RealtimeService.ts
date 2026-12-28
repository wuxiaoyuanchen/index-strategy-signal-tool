import type { Quote } from '../types';
import { TENCENT_SYMBOLS, resolveTencentSymbol } from './TencentDataSource';

/** 腾讯实时快照端点（CORS *，GBK 编码） */
const QT_BASE = 'https://qt.gtimg.cn/q=';
/** 腾讯分时端点（⚠️ 必须用 ifzq.gtimg.cn，web.ifzq 的 mkline 会 301 到无法解析的 web3） */
const IFZQ_BASE = 'https://ifzq.gtimg.cn/appstock/app';
const DEFAULT_QUOTE_INTERVAL_MS = 5000;
const DEFAULT_MINUTE_INTERVAL_MS = 20000;
const DEFAULT_TIMEOUT_MS = 8000;
const MAX_BATCH = 60;
const MAX_MINUTE_BARS = 300;

export interface RealtimeQuote extends Quote {
  /** 是否已开盘（今开 > 0 且 成交量 > 0）；盘前/休市时为 false */
  isTrading: boolean;
}

export interface MinutePoint {
  /** HHmm */
  time: string;
  price: number;
  /** 均价：累计成交额 / 累计成交量（缺失时用累计 VWAP 近似） */
  avg: number;
  /** 该分钟成交量（A股=手，港美股=股） */
  volume: number;
}

export interface MinuteSeries {
  code: string;
  symbol: string;
  source: 'mkline' | 'minute';
  /** YYYYMMDD，未知时为空串 */
  date: string;
  prevClose: number;
  points: MinutePoint[];
}

export type QuoteListener = (quotes: Record<string, RealtimeQuote>) => void;
export type MinuteListener = (series: MinuteSeries | null) => void;

export interface RealtimeServiceOptions {
  /** 可注入 fetch（测试用），默认全局 fetch */
  fetchImpl?: typeof fetch;
  /** 单次请求超时（毫秒），默认 8000 */
  timeoutMs?: number;
  /** 列表批量报价轮询间隔（毫秒），默认 5000 */
  quoteIntervalMs?: number;
  /** 分时轮询间隔（毫秒），默认 20000（建议 15–30 秒） */
  minuteIntervalMs?: number;
  /** 单次 qt 批量请求的符号数上限，默认 60 */
  maxBatch?: number;
  /** 可注入 document（测试用）；默认全局 document；传 null 关闭可见性监听 */
  visibilityTarget?: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'> | null;
  /** 可注入 window（测试用）；默认全局 window；传 null 关闭 pagehide/pageshow 监听 */
  windowTarget?: Pick<Window, 'addEventListener' | 'removeEventListener'> | null;
}

interface RawQtQuote {
  name: string;
  price: number;
  prevClose: number;
  open: number;
  high: number;
  low: number;
  change: number;
  changePct: number;
  volume: number;
  isTrading: boolean;
  timestamp: string;
}

function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function pctOf(price: number, prevClose: number): number {
  if (!prevClose) return 0;
  return round2(((price - prevClose) / prevClose) * 100);
}

/**
 * 业务代码 → qt 快照符号：
 * - 指数保持 TENCENT_SYMBOLS 原值（美股指数 us.INX 带点）
 * - 美股个股 us.AAPL → usAAPL（去点）
 * - 港股 hk00700（5 位补零）
 * - A股 sh600519 / sz000001 原样
 */
export function toQtSymbol(code: string): string | null {
  const index = TENCENT_SYMBOLS[code];
  if (index) return index.symbol;
  // 港股个股：hk700 / hk00700 / 00700.HK → hk00700（5 位补零）
  // 需先于 resolveTencentSymbol 判断：stockSymbol 的裸 ticker 规则会把 hk700 误判为美股 us.HK700
  const hk = /^(?:hk)?(\d{1,5})(?:\.hk)?$/i.exec(code.trim());
  if (hk) return `hk${hk[1].padStart(5, '0')}`;
  const info = resolveTencentSymbol(code);
  if (!info) return null;
  let symbol = info.symbol;
  if (/^us\.[A-Za-z]/.test(symbol)) symbol = `us${symbol.slice(3)}`;
  if (/^hk\d+$/i.test(symbol)) symbol = `hk${symbol.slice(2).padStart(5, '0')}`;
  return symbol;
}

/** 分时 K 线（mkline）符号：仅 A 股（sh/sz + 6 位数字） */
export function toMklineSymbol(code: string): string | null {
  const info = resolveTencentSymbol(code);
  if (!info) return null;
  return /^(sh|sz)\d{6}$/i.test(info.symbol) ? info.symbol : null;
}

/** 腾讯时间字段 → ISO 时间戳（A股 20261223093941 / 港股 2026/12/23 09:39:40 / 美股 2026-12-22 16:36:55） */
function toIsoTimestamp(raw: unknown): string {
  const s = String(raw ?? '').trim();
  const compact = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(s);
  if (compact) {
    const d = new Date(
      `${compact[1]}-${compact[2]}-${compact[3]}T${compact[4]}:${compact[5]}:${compact[6]}+08:00`,
    );
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }
  const spaced = /^(\d{4})[-/](\d{2})[-/](\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(s);
  if (spaced) {
    const d = new Date(
      `${spaced[1]}-${spaced[2]}-${spaced[3]}T${spaced[4]}:${spaced[5]}:${spaced[6]}`,
    );
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }
  return new Date().toISOString();
}

/** 解析 qt 返回文本（v_{symbol}="f0~f1~...";）→ symbol → 字段数组 */
export function parseQtResponse(text: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const seg of text.split(';')) {
    const s = seg.trim();
    if (!s) continue;
    const eq = s.indexOf('=');
    if (eq < 0) continue;
    const key = s.slice(0, eq).trim().replace(/^v_/, '');
    let val = s.slice(eq + 1).trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    if (!key || !val) continue;
    out[key] = val.split('~');
  }
  return out;
}

/** 解析单条 qt 快照数组（[1]名称 [3]最新价 [4]昨收 [5]今开 [6]量 [30]时间 [31]涨跌额 [32]涨跌幅 [33]最高 [34]最低） */
export function parseQtFields(fields: string[]): RawQtQuote | null {
  if (!Array.isArray(fields) || fields.length < 35) return null;
  const price = num(fields[3]);
  if (price <= 0) return null;
  const prevClose = num(fields[4]);
  const rawOpen = num(fields[5]);
  const volume = num(fields[6]);
  const rawHigh = num(fields[33]);
  const rawLow = num(fields[34]);
  const isTrading = rawOpen > 0 && volume > 0;
  const change = fields[31] !== undefined && fields[31] !== '' ? num(fields[31]) : round2(price - prevClose);
  const changePct =
    fields[32] !== undefined && fields[32] !== '' ? num(fields[32]) : pctOf(price, prevClose);
  return {
    name: String(fields[1] ?? '').trim(),
    price: round2(price),
    prevClose: round2(prevClose),
    open: round2(rawOpen > 0 ? rawOpen : price),
    high: round2(rawHigh > 0 ? rawHigh : price),
    low: round2(rawLow > 0 ? rawLow : price),
    change: round2(change),
    changePct: round2(changePct),
    volume,
    isTrading,
    timestamp: toIsoTimestamp(fields[30]),
  };
}

interface TencentMinuteNode {
  data?: { date?: string; data?: string[] };
  qt?: Record<string, string[]>;
  prec?: string;
  m1?: unknown[][];
}

interface TencentMinutePayload {
  code?: number | string;
  msg?: string;
  data?: Record<string, TencentMinuteNode> | null;
}

/** 解析 mkline 响应 → 当日分时（m1 300 根可能跨日，只取最后一根所在交易日） */
export function parseMklinePayload(
  payload: TencentMinutePayload,
  code: string,
  symbol: string,
): MinuteSeries | null {
  if (!payload || String(payload.code ?? '0') !== '0') return null;
  const node = payload.data?.[symbol];
  const rows = node?.m1;
  if (!Array.isArray(rows) || rows.length === 0) return null;

  const lastRow = rows[rows.length - 1];
  const lastTime = String(lastRow?.[0] ?? '');
  if (!/^\d{12}$/.test(lastTime)) return null;
  const day = lastTime.slice(0, 8);

  const prevCloseRaw = num(node?.prec);
  const points: MinutePoint[] = [];
  let cumVwapVolume = 0;
  let cumVwapAmount = 0;

  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const t = String(row[0] ?? '');
    if (!/^\d{12}$/.test(t) || t.slice(0, 8) !== day) continue;
    const price = num(row[2]); // ⚠️ close 在下标 2
    if (price <= 0) continue;
    const volume = num(row[5]);
    cumVwapVolume += volume;
    cumVwapAmount += volume * price;
    const avg = cumVwapVolume > 0 ? cumVwapAmount / cumVwapVolume : price;
    points.push({
      time: t.slice(8, 12),
      price: round2(price),
      avg: Number(avg.toFixed(3)),
      volume,
    });
  }
  if (points.length === 0) return null;

  let prevClose = prevCloseRaw;
  if (!(prevClose > 0)) {
    const qtArr = node?.qt?.[symbol];
    if (Array.isArray(qtArr)) prevClose = num(qtArr[4]);
  }
  if (!(prevClose > 0)) prevClose = points[0].price;

  return { code, symbol, source: 'mkline', date: day, prevClose: round2(prevClose), points };
}

/** 解析 minute/query 响应 → 当日分时折线（港美股 / A股备选）："HHmm 价格 累计量 [累计额]" */
export function parseMinuteQueryPayload(
  payload: TencentMinutePayload,
  code: string,
  symbol: string,
): MinuteSeries | null {
  if (!payload || String(payload.code ?? '0') !== '0') return null;
  const node = payload.data?.[symbol];
  const rows = node?.data?.data;
  if (!Array.isArray(rows) || rows.length === 0) return null;

  const date = String(node?.data?.date ?? '').replace(/[^0-9]/g, '');
  const points: MinutePoint[] = [];
  let prevCumVolume = 0;
  let cumVwapVolume = 0;
  let cumVwapAmount = 0;

  for (const line of rows) {
    const parts = String(line ?? '').trim().split(/\s+/);
    if (parts.length < 3) continue;
    const time = parts[0].padStart(4, '0');
    const price = num(parts[1]);
    if (!/^\d{4}$/.test(time) || price <= 0) continue;
    const cumVolume = num(parts[2]);
    const volume = Math.max(0, cumVolume - prevCumVolume);
    // 均价统一用累计 VWAP（价格×增量量）：累计额字段的计价单位随市场不同
    // （A股指数 / 港股指数 / 港股个股 / 美股各不相同），直接相除会得到数量级错误的均价
    cumVwapVolume += volume;
    cumVwapAmount += price * volume;
    const avg = cumVwapVolume > 0 ? cumVwapAmount / cumVwapVolume : price;
    prevCumVolume = cumVolume;
    points.push({
      time,
      price: round2(price),
      avg: Number(avg.toFixed(3)),
      volume,
    });
  }
  if (points.length === 0) return null;

  let prevClose = num(node?.qt?.[symbol]?.[4]);
  if (!(prevClose > 0)) prevClose = points[0].price;

  return {
    code,
    symbol,
    source: 'minute',
    date,
    prevClose: round2(prevClose),
    points,
  };
}

function decodeGbk(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('gbk').decode(buffer);
  } catch {
    return new TextDecoder('utf-8').decode(buffer);
  }
}

/**
 * 实时行情服务：
 * - 批量报价：qt.gtimg.cn 一次请求拿全部标的，默认 5 秒轮询
 * - 分时：A股走 mkline（m1，300 根），港股/美股走 minute/query；默认 20 秒轮询，仅当前选中标的
 * - 页面不可见（visibilitychange）时暂停，恢复后立即补一次
 * - 切换标的时中止旧请求并清理旧轮询
 * - 网络失败不抛异常，保留最近一次成功数据
 */
export class RealtimeService {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly quoteIntervalMs: number;
  private readonly minuteIntervalMs: number;
  private readonly maxBatch: number;
  private readonly visibilityTarget: RealtimeServiceOptions['visibilityTarget'];
  private readonly windowTarget: RealtimeServiceOptions['windowTarget'];

  private readonly quoteSubs = new Map<QuoteListener, string[]>();
  private lastQuotes: Record<string, RealtimeQuote> = {};
  private quoteTimer: ReturnType<typeof setTimeout> | null = null;
  private quoteInFlight: Promise<void> | null = null;
  private quoteFailures = 0;

  private minuteCode: string | null = null;
  private minuteListener: MinuteListener | null = null;
  private minuteTimer: ReturnType<typeof setTimeout> | null = null;
  private minuteController: AbortController | null = null;
  private minuteGen = 0;
  private lastMinute: MinuteSeries | null = null;

  private running = false;
  private paused = false;
  private readonly onVisibilityChange = () => {
    if (this.isHidden()) this.pause();
    else this.resume();
  };
  private readonly onPageHide = () => this.pause();
  private readonly onPageShow = () => this.resume();

  constructor(options: RealtimeServiceOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.quoteIntervalMs = options.quoteIntervalMs ?? DEFAULT_QUOTE_INTERVAL_MS;
    this.minuteIntervalMs = options.minuteIntervalMs ?? DEFAULT_MINUTE_INTERVAL_MS;
    this.maxBatch = Math.max(1, Math.min(MAX_BATCH, options.maxBatch ?? MAX_BATCH));
    this.visibilityTarget =
      options.visibilityTarget !== undefined
        ? options.visibilityTarget
        : typeof document !== 'undefined'
          ? document
          : null;
    this.windowTarget =
      options.windowTarget !== undefined
        ? options.windowTarget
        : typeof window !== 'undefined'
          ? window
          : null;
  }

  get isRunning(): boolean {
    return this.running;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** 最近一次成功获取的报价（含历史保留） */
  get quotesSnapshot(): Record<string, RealtimeQuote> {
    return this.lastQuotes;
  }

  /** 最近一次成功获取的分时 */
  get minuteSnapshot(): MinuteSeries | null {
    return this.lastMinute;
  }

  /** 连续失败次数（0 表示最近一轮成功） */
  get consecutiveFailures(): number {
    return this.quoteFailures;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.paused = this.isHidden();
    this.visibilityTarget?.addEventListener('visibilitychange', this.onVisibilityChange);
    this.windowTarget?.addEventListener('pagehide', this.onPageHide);
    this.windowTarget?.addEventListener('pageshow', this.onPageShow);
    if (this.paused) return;
    this.kickQuotes();
    this.kickMinute();
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.paused = false;
    this.visibilityTarget?.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.windowTarget?.removeEventListener('pagehide', this.onPageHide);
    this.windowTarget?.removeEventListener('pageshow', this.onPageShow);
    this.clearQuoteTimer();
    this.clearMinuteTimer();
    this.abortMinute();
  }

  destroy(): void {
    this.stop();
    this.quoteSubs.clear();
    this.minuteCode = null;
    this.minuteListener = null;
    this.minuteGen += 1;
  }

  pause(): void {
    if (!this.running || this.paused) return;
    this.paused = true;
    this.clearQuoteTimer();
    this.clearMinuteTimer();
    this.abortMinute();
  }

  resume(): void {
    if (!this.running || !this.paused) return;
    this.paused = false;
    this.kickQuotes();
    this.kickMinute();
  }

  /** 订阅一组标的的批量报价；返回取消订阅函数（无订阅者时自动停止报价轮询） */
  subscribeQuotes(codes: string[], listener: QuoteListener): () => void {
    this.quoteSubs.set(listener, [...codes]);
    if (this.running && !this.paused) {
      this.kickQuotes();
    }
    return () => {
      this.quoteSubs.delete(listener);
      if (this.quoteSubs.size === 0) this.clearQuoteTimer();
    };
  }

  /** 订阅当前选中标的的分时（切换时自动中止旧请求、清理旧轮询）；返回取消订阅函数 */
  subscribeMinute(code: string, listener: MinuteListener): () => void {
    this.minuteCode = code;
    this.minuteListener = listener;
    this.minuteGen += 1;
    this.lastMinute = null;
    this.clearMinuteTimer();
    this.abortMinute();
    if (this.running && !this.paused) this.kickMinute();
    return () => {
      if (this.minuteCode === code && this.minuteListener === listener) {
        this.minuteCode = null;
        this.minuteListener = null;
        this.minuteGen += 1;
        this.clearMinuteTimer();
        this.abortMinute();
      }
    };
  }

  /** 立即拉一次批量报价（并发安全：上一轮未结束则复用） */
  pollQuotesOnce(): Promise<void> {
    if (this.quoteInFlight) return this.quoteInFlight;
    const codes = this.watchedCodes();
    if (codes.length === 0) return Promise.resolve();
    const task = this.doPollQuotes(codes).finally(() => {
      this.quoteInFlight = null;
    });
    this.quoteInFlight = task;
    return task;
  }

  /** 立即拉一次当前选中标的的分时 */
  pollMinuteOnce(): Promise<void> {
    if (!this.minuteCode) return Promise.resolve();
    return this.doPollMinute(this.minuteCode, this.minuteGen);
  }

  private isHidden(): boolean {
    return Boolean(this.visibilityTarget?.hidden);
  }

  private watchedCodes(): string[] {
    const set = new Set<string>();
    for (const codes of this.quoteSubs.values()) {
      for (const code of codes) set.add(code);
    }
    return [...set];
  }

  private clearQuoteTimer(): void {
    if (this.quoteTimer) {
      clearTimeout(this.quoteTimer);
      this.quoteTimer = null;
    }
  }

  private clearMinuteTimer(): void {
    if (this.minuteTimer) {
      clearTimeout(this.minuteTimer);
      this.minuteTimer = null;
    }
  }

  private abortMinute(): void {
    if (this.minuteController) {
      this.minuteController.abort();
      this.minuteController = null;
    }
  }

  private kickQuotes(): void {
    if (!this.running || this.paused || this.quoteSubs.size === 0) return;
    this.clearQuoteTimer();
    this.quoteTimer = setTimeout(() => {
      this.quoteTimer = null;
      void this.runQuoteTick();
    }, 0);
  }

  private async runQuoteTick(): Promise<void> {
    if (!this.running || this.paused || this.quoteSubs.size === 0) return;
    await this.pollQuotesOnce();
    if (!this.running || this.paused || this.quoteSubs.size === 0) return;
    this.clearQuoteTimer();
    this.quoteTimer = setTimeout(() => {
      this.quoteTimer = null;
      void this.runQuoteTick();
    }, this.nextQuoteDelay());
  }

  private nextQuoteDelay(): number {
    if (this.quoteFailures <= 0) return this.quoteIntervalMs;
    // 失败退避：5s → 10s → 20s → 30s（上限 30s）
    return Math.min(30000, this.quoteIntervalMs * 2 ** Math.min(this.quoteFailures, 3));
  }

  private kickMinute(): void {
    if (!this.running || this.paused || !this.minuteCode) return;
    const gen = this.minuteGen;
    this.clearMinuteTimer();
    this.minuteTimer = setTimeout(() => {
      this.minuteTimer = null;
      void this.runMinuteTick(gen);
    }, 0);
  }

  private async runMinuteTick(gen: number): Promise<void> {
    if (!this.running || this.paused || gen !== this.minuteGen || !this.minuteCode) return;
    await this.doPollMinute(this.minuteCode, gen);
    if (!this.running || this.paused || gen !== this.minuteGen || !this.minuteCode) return;
    this.clearMinuteTimer();
    this.minuteTimer = setTimeout(() => {
      this.minuteTimer = null;
      void this.runMinuteTick(gen);
    }, this.minuteIntervalMs);
  }

  private async doPollQuotes(codes: string[]): Promise<void> {
    const symbolToCode = new Map<string, string>();
    for (const code of codes) {
      const symbol = toQtSymbol(code);
      if (symbol) symbolToCode.set(symbol, code);
    }
    const symbols = [...symbolToCode.keys()];
    if (symbols.length === 0) return;

    let succeeded = 0;
    let failed = 0;
    const next: Record<string, RealtimeQuote> = { ...this.lastQuotes };

    for (let i = 0; i < symbols.length; i += this.maxBatch) {
      const batch = symbols.slice(i, i + this.maxBatch);
      try {
        const url = `${QT_BASE}${batch.join(',')}`;
        const text = await this.fetchText(url);
        const parsed = parseQtResponse(text);
        for (const symbol of batch) {
          const fields = parsed[symbol];
          if (!fields) continue;
          const raw = parseQtFields(fields);
          if (!raw) continue;
          const code = symbolToCode.get(symbol)!;
          next[code] = {
            code,
            name: raw.name || code,
            price: raw.price,
            change: raw.change,
            changePct: raw.changePct,
            open: raw.open,
            high: raw.high,
            low: raw.low,
            prevClose: raw.prevClose,
            volume: raw.volume,
            timestamp: raw.timestamp,
            isTrading: raw.isTrading,
          };
        }
        succeeded += 1;
      } catch (err) {
        failed += 1;
        console.warn(
          `[RealtimeService] qt 批量报价失败（保留上次数据）:`,
          err instanceof Error ? err.message : err,
        );
      }
    }

    if (succeeded > 0) {
      this.quoteFailures = 0;
      this.lastQuotes = next;
      const snapshot = { ...next };
      for (const listener of this.quoteSubs.keys()) {
        try {
          listener(snapshot);
        } catch {
          // 单个订阅者异常不影响轮询
        }
      }
    } else if (failed > 0) {
      this.quoteFailures += 1;
    }
  }

  private async doPollMinute(code: string, gen: number): Promise<void> {
    const qtSymbol = toQtSymbol(code);
    if (!qtSymbol) {
      // 无腾讯符号（如日经 225 走 Yahoo）：结束 loading，不清空已有数据
      this.minuteListener?.(null);
      return;
    }
    const mklineSymbol = toMklineSymbol(code);
    this.abortMinute();
    const controller = new AbortController();
    this.minuteController = controller;

    let series: MinuteSeries | null = null;
    try {
      if (mklineSymbol) {
        series = await this.fetchMkline(code, mklineSymbol, controller.signal);
      }
      // 港股/美股仅支持 minute/query；A股 mkline 失败时也降级到 minute/query
      if (!series && !controller.signal.aborted) {
        series = await this.fetchMinuteQuery(code, qtSymbol, controller.signal);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        console.warn(
          `[RealtimeService] ${code} 分时获取失败（保留上次数据）:`,
          err instanceof Error ? err.message : err,
        );
      }
    } finally {
      if (this.minuteController === controller) this.minuteController = null;
    }

    if (controller.signal.aborted || gen !== this.minuteGen || code !== this.minuteCode) return;
    if (series) {
      this.lastMinute = series;
    }
    // 失败时回调 lastMinute（可能为 null）：不清空上次成功数据，同时让 UI 结束 loading
    this.minuteListener?.(this.lastMinute);
  }

  private async fetchMkline(
    code: string,
    symbol: string,
    signal: AbortSignal,
  ): Promise<MinuteSeries | null> {
    const url = `${IFZQ_BASE}/kline/mkline?param=${symbol},m1,,${MAX_MINUTE_BARS}`;
    const payload = await this.fetchJson<TencentMinutePayload>(url, signal);
    return parseMklinePayload(payload, code, symbol);
  }

  private async fetchMinuteQuery(
    code: string,
    symbol: string,
    signal: AbortSignal,
  ): Promise<MinuteSeries | null> {
    const url = `${IFZQ_BASE}/minute/query?code=${symbol}`;
    const payload = await this.fetchJson<TencentMinutePayload>(url, signal);
    return parseMinuteQueryPayload(payload, code, symbol);
  }

  private async fetchText(url: string, signal?: AbortSignal): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort);
    try {
      const res = await this.fetchImpl(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      return decodeGbk(buf);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  private async fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort);
    try {
      const res = await this.fetchImpl(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }
}
