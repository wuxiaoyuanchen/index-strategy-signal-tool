import type { IndexMeta, KLine } from '../types';

/** 确定性 PRNG（mulberry32），保证同一指数每次生成的序列一致 */
function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function formatDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** 生成截止到 endDate 的最近 count 个交易日（跳过周末） */
function buildTradingDates(count: number, endDate: Date): string[] {
  const dates: string[] = [];
  const cursor = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  while (dates.length < count) {
    const day = cursor.getDay();
    if (day !== 0 && day !== 6) {
      dates.push(formatDate(cursor));
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return dates.reverse();
}

/** 指数波动率参数（日收益率标准差） */
function volatilityOf(meta: IndexMeta): number {
  if (meta.code === '399006.SZ' || meta.code === 'HSTECH.HK') return 0.019;
  if (meta.code === 'IXIC.US') return 0.014;
  if (meta.market === 'HK') return 0.015;
  if (meta.market === 'US') return 0.011;
  if (meta.market === 'JP') return 0.013;
  return 0.012;
}

export interface MockGenerateOptions {
  /** 生成 K 线根数，默认 320（≥250） */
  count?: number;
  /** 序列结束日期，默认 2026-12-19 */
  endDate?: Date;
  /** 用于复现的额外种子盐，默认 'v1' */
  salt?: string;
}

/**
 * 生成单个指数的模拟日 K 线（含趋势、波动聚集与成交量）。
 * 结果按日期升序，且严格满足 high >= max(open, close)、low <= min(open, close)。
 */
export function generateMockKLine(meta: IndexMeta, options: MockGenerateOptions = {}): KLine[] {
  const count = options.count ?? 320;
  const endDate = options.endDate ?? new Date(2026, 11, 19);
  const rand = mulberry32(hashSeed(`${meta.code}:${options.salt ?? 'v1'}`));
  const dates = buildTradingDates(count, endDate);
  const vol = volatilityOf(meta);

  // 起点在基准点位附近浮动，避免所有指数同一形态
  let price = meta.basePrice * (0.92 + rand() * 0.16);
  // 慢趋势项，模拟牛熊阶段切换
  let drift = (rand() - 0.5) * 0.0008;

  const result: KLine[] = [];
  for (let i = 0; i < count; i += 1) {
    // 每 ~45 个交易日切换一次趋势状态
    if (i % 45 === 0) {
      drift = (rand() - 0.5) * 0.0016;
    }
    const shock = (rand() + rand() + rand() - 1.5) / 1.5; // 近似正态
    const ret = drift + shock * vol;
    const prevClose = price;
    const open = prevClose * (1 + (rand() - 0.5) * vol * 0.6);
    const close = Math.max(prevClose * (1 + ret), meta.basePrice * 0.2);
    const upperWick = Math.max(open, close) * (rand() * vol * 0.8);
    const lowerWick = Math.min(open, close) * (rand() * vol * 0.8);
    const high = Math.max(open, close) + upperWick;
    const low = Math.min(open, close) - lowerWick;
    const baseVolume = meta.basePrice > 10000 ? 1.2e8 : 2.4e8;
    const volume = Math.round(baseVolume * (0.6 + rand() * 0.9) * (1 + Math.abs(ret) * 12));
    const amount = Math.round(volume * ((open + close) / 2) * 0.6);
    const changePct = Number((((close - prevClose) / prevClose) * 100).toFixed(2));

    result.push({
      date: dates[i],
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume,
      amount,
      changePct,
    });
    price = close;
  }
  return result;
}
