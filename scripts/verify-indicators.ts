import type { KLine } from '../src/types';
import {
  calculateMA,
  calculateEMA,
  emaSeries,
  calculateMACD,
  calculateRSI,
  calculateBollinger,
  calculateKDJ,
  getIndicator,
  indicatorRegistry,
  registerIndicator,
} from '../src/indicators';
import { MockDataSource } from '../src/data/MockDataSource';

function makeKLine(closes: number[], highs?: number[], lows?: number[]): KLine[] {
  return closes.map((close, i) => {
    const high = highs ? highs[i] : Math.max(close, closes[Math.max(0, i - 1)]) + 1;
    const low = lows ? lows[i] : Math.min(close, closes[Math.max(0, i - 1)]) - 1;
    return {
      date: `2025-01-${String(i + 1).padStart(2, '0')}`,
      open: close,
      high,
      low,
      close,
      volume: 1000,
      amount: 1000 * close,
      changePct: 0,
    };
  });
}

function near(a: number | null | undefined, b: number, eps = 1e-6): boolean {
  return typeof a === 'number' && Math.abs(a - b) <= eps;
}

const errors: string[] = [];
function check(cond: boolean, msg: string): void {
  if (!cond) errors.push(msg);
}

// ---------- MA 教科书公式 ----------
{
  const closes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const r = calculateMA(makeKLine(closes), 5);
  check(r.key === 'MA', 'MA key 应为 MA');
  check(r.name === 'MA(5)', `MA name 应为 MA(5)，实际 ${r.name}`);
  check(r.values?.length === closes.length, 'MA 输出长度应与 K 线等长');
  check(r.values?.[3].value === null, 'MA 前 4 根应为 null');
  check(near(r.values?.[4].value, 3), `MA[4] 应为 3，实际 ${r.values?.[4].value}`);
  check(near(r.values?.[9].value, 8), `MA[9] 应为 8，实际 ${r.values?.[9].value}`);
  check(near(r.latest.ma, 8), 'MA latest.ma 应为 8');
  check(r.params.period === 5, 'MA params.period 应为 5');
  // 默认周期 20
  const def = calculateMA(makeKLine(Array.from({ length: 30 }, (_, i) => i + 1)));
  check(def.params.period === 20, 'MA 默认周期应为 20');
  check(def.values?.[18].value === null && near(def.values?.[19].value, 10.5), 'MA 默认周期首值应为 10.5');
  // 数据不足
  const short = calculateMA(makeKLine([1, 2, 3]), 20);
  check(short.values?.length === 3 && short.values.every((p) => p.value === null), 'MA 数据不足应全为 null');
  check(short.latest.ma === null, 'MA 数据不足 latest 应为 null');
  // 空数组
  const empty = calculateMA([], 20);
  check(empty.values?.length === 0 && empty.latest.ma === null, 'MA 空输入应返回空序列不抛异常');
}

// ---------- EMA 教科书公式 ----------
{
  const closes = [10, 11, 12, 13, 14];
  const p = 3;
  const alpha = 2 / (p + 1);
  const expected: number[] = [10];
  for (let i = 1; i < closes.length; i += 1) {
    expected.push(alpha * closes[i] + (1 - alpha) * expected[i - 1]);
  }
  const r = calculateEMA(makeKLine(closes), p);
  check(r.values?.length === closes.length, 'EMA 输出长度应与 K 线等长');
  for (let i = 0; i < closes.length; i += 1) {
    check(near(r.values?.[i].value, expected[i]), `EMA[${i}] 应为 ${expected[i]}`);
  }
  check(near(r.latest.ema, expected[expected.length - 1]), 'EMA latest.ema 不一致');
  check(calculateEMA(makeKLine(closes)).params.period === 12, 'EMA 默认周期应为 12');
  check(emaSeries([], 5).length === 0, 'emaSeries 空输入应返回空数组');
  const short = calculateEMA(makeKLine([5]), 12);
  check(near(short.values?.[0].value, 5) && near(short.latest.ema, 5), 'EMA 数据不足时应返回部分结果');
  const empty = calculateEMA([], 12);
  check(empty.values?.length === 0 && empty.latest.ema === null, 'EMA 空输入应返回空序列');
}

// ---------- MACD ----------
{
  const closes = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 5) * 10 + i * 0.5);
  const kline = makeKLine(closes);
  const r = calculateMACD(kline);
  check(r.key === 'MACD', 'MACD key 应为 MACD');
  check(r.name === 'MACD(12,26,9)', `MACD name 应为 MACD(12,26,9)，实际 ${r.name}`);
  check(r.params.fast === 12 && r.params.slow === 26 && r.params.signal === 9, 'MACD 默认参数应为 12/26/9');
  for (const key of ['dif', 'dea', 'hist']) {
    check(r.series?.[key]?.length === kline.length, `MACD series.${key} 长度应等于 K 线长度`);
    check(typeof r.latest[key] === 'number', `MACD latest.${key} 应为数值`);
  }
  // 手算核对最后一根：DIF = EMA12 - EMA26，DEA = EMA(DIF, 9)，hist = (DIF - DEA) * 2
  const ema12 = emaSeries(closes, 12);
  const ema26 = emaSeries(closes, 26);
  const dif = closes.map((_, i) => ema12[i] - ema26[i]);
  const dea = emaSeries(dif, 9);
  const last = closes.length - 1;
  check(near(r.series?.dif[last].value, dif[last]), 'MACD DIF 手算不一致');
  check(near(r.series?.dea[last].value, dea[last]), 'MACD DEA 手算不一致');
  check(near(r.series?.hist[last].value, (dif[last] - dea[last]) * 2), 'MACD hist 手算不一致');
  // 边界
  const empty = calculateMACD([]);
  check(empty.series?.dif.length === 0 && empty.latest.dif === null, 'MACD 空输入应返回空序列');
  const short = calculateMACD(makeKLine([10, 11]));
  check(short.series?.dif.length === 2 && typeof short.latest.dif === 'number', 'MACD 数据不足应返回部分结果');
  // 自定义参数
  const custom = calculateMACD(kline, 5, 10, 3);
  check(custom.params.fast === 5 && custom.params.slow === 10 && custom.params.signal === 3, 'MACD 自定义参数未生效');
}

// ---------- RSI ----------
{
  // 单调上涨：RSI 应接近/等于 100
  const up = calculateRSI(makeKLine(Array.from({ length: 30 }, (_, i) => 10 + i)), 14);
  check(up.values?.[13].value === null, 'RSI 前 14 根应为 null');
  check(near(up.latest.rsi, 100), `单调上涨 RSI 应为 100，实际 ${up.latest.rsi}`);
  // 单调下跌：RSI 应等于 0
  const down = calculateRSI(makeKLine(Array.from({ length: 30 }, (_, i) => 100 - i)), 14);
  check(near(down.latest.rsi, 0), `单调下跌 RSI 应为 0，实际 ${down.latest.rsi}`);
  // 手算核对 Wilder 平滑
  const closes = [44, 44.15, 44.09, 44.25, 44.3, 44.36, 44.6, 44.5, 44.7, 44.8, 44.9, 45.0, 44.9, 45.1, 45.2, 45.3, 45.1, 45.0];
  const p = 14;
  const r = calculateRSI(makeKLine(closes), p);
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= p; i += 1) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gainSum += d;
    else lossSum -= d;
  }
  let avgGain = gainSum / p;
  let avgLoss = lossSum / p;
  for (let i = p + 1; i < closes.length; i += 1) {
    const d = closes[i] - closes[i - 1];
    avgGain = (avgGain * (p - 1) + Math.max(d, 0)) / p;
    avgLoss = (avgLoss * (p - 1) + Math.max(-d, 0)) / p;
  }
  const expected = 100 - 100 / (1 + avgGain / avgLoss);
  check(near(r.latest.rsi, expected, 1e-9), `RSI 手算不一致: 期望 ${expected}，实际 ${r.latest.rsi}`);
  // 范围 0-100
  const ds = new MockDataSource();
  void ds.getKLine('000001.SH', { limit: 250 }).then((kline) => {
    const real = calculateRSI(kline);
    const ok = (real.values ?? []).every((pt) => pt.value === null || (pt.value >= 0 && pt.value <= 100));
    check(ok, 'RSI 存在超出 [0,100] 的值');
    check(calculateRSI(kline).params.period === 14, 'RSI 默认周期应为 14');
    check(calculateRSI([]).values?.length === 0, 'RSI 空输入应返回空序列');
    check(calculateRSI(makeKLine([1, 2, 3])).latest.rsi === null, 'RSI 数据不足应返回 null');
    finish();
  });
}

// ---------- 布林带 ----------
{
  const closes = [2, 4, 4, 4, 5, 5, 7, 9];
  const r = calculateBollinger(makeKLine(closes), 8, 2);
  // 教科书示例：均值 5，总体标准差 2 → 上轨 9，下轨 1
  check(near(r.series?.middle[7].value, 5), `BOLL 中轨应为 5，实际 ${r.series?.middle[7].value}`);
  check(near(r.series?.upper[7].value, 9), `BOLL 上轨应为 9，实际 ${r.series?.upper[7].value}`);
  check(near(r.series?.lower[7].value, 1), `BOLL 下轨应为 1，实际 ${r.series?.lower[7].value}`);
  check(r.series?.upper[6].value === null, 'BOLL 前 period-1 根应为 null');
  check(r.params.period === 8 && r.params.multiplier === 2, 'BOLL 参数记录错误');
  const def = calculateBollinger(makeKLine(Array.from({ length: 30 }, (_, i) => 100 + i)));
  check(def.params.period === 20 && def.params.multiplier === 2, 'BOLL 默认参数应为 20/2');
  check(def.name === 'BOLL(20,2)', `BOLL name 应为 BOLL(20,2)，实际 ${def.name}`);
  check((def.series!.upper[29].value ?? 0) > (def.series!.middle[29].value ?? 0), 'BOLL 上轨应大于中轨');
  check((def.series!.middle[29].value ?? 0) > (def.series!.lower[29].value ?? 0), 'BOLL 中轨应大于下轨');
  const empty = calculateBollinger([]);
  check(empty.series?.upper.length === 0 && empty.latest.upper === null, 'BOLL 空输入应返回空序列');
  const short = calculateBollinger(makeKLine([1, 2, 3]), 20);
  check(short.series?.upper.every((p) => p.value === null) ?? false, 'BOLL 数据不足应全为 null');
}

// ---------- KDJ ----------
{
  // 手算核对：period=9, K/D 初值 50
  const closes = Array.from({ length: 15 }, (_, i) => 10 + i);
  const highs = closes.map((c) => c + 1);
  const lows = closes.map((c) => c - 1);
  const kline = makeKLine(closes, highs, lows);
  const r = calculateKDJ(kline);
  check(r.key === 'KDJ', 'KDJ key 应为 KDJ');
  check(r.params.period === 9 && r.params.kPeriod === 3 && r.params.dPeriod === 3, 'KDJ 默认参数应为 9/3/3');
  check(r.series?.k[7].value === null, 'KDJ 前 8 根应为 null');
  let prevK = 50;
  let prevD = 50;
  for (let i = 8; i < closes.length; i += 1) {
    const highest = Math.max(...highs.slice(i - 8, i + 1));
    const lowest = Math.min(...lows.slice(i - 8, i + 1));
    const rsv = ((closes[i] - lowest) / (highest - lowest)) * 100;
    prevK = (2 * prevK + rsv) / 3;
    prevD = (2 * prevD + prevK) / 3;
    const j = 3 * prevK - 2 * prevD;
    check(near(r.series?.k[i].value, prevK), `KDJ K[${i}] 手算不一致`);
    check(near(r.series?.d[i].value, prevD), `KDJ D[${i}] 手算不一致`);
    check(near(r.series?.j[i].value, j), `KDJ J[${i}] 手算不一致`);
  }
  check(near(r.latest.k, prevK) && near(r.latest.d, prevD), 'KDJ latest 不一致');
  // 高低相等（横盘）不产生 NaN
  const flat = makeKLine([10, 10, 10], [10, 10, 10], [10, 10, 10]);
  const fr = calculateKDJ(flat, 2);
  check(fr.series?.k.every((p) => p.value === null || Number.isFinite(p.value)) ?? false, 'KDJ 横盘应不产生 NaN');
  const empty = calculateKDJ([]);
  check(empty.series?.k.length === 0 && empty.latest.k === null, 'KDJ 空输入应返回空序列');
  const short = calculateKDJ(makeKLine([1, 2, 3]));
  check(short.series?.k.every((p) => p.value === null) ?? false, 'KDJ 数据不足应全为 null');
}

// ---------- 注册表 ----------
{
  const keys = ['MA', 'EMA', 'MACD', 'RSI', 'BOLL', 'KDJ'];
  check(indicatorRegistry.length === keys.length, `注册表应有 ${keys.length} 个指标，实际 ${indicatorRegistry.length}`);
  for (const key of keys) {
    const ind = getIndicator(key);
    check(!!ind, `未注册指标: ${key}`);
    if (ind) {
      const kline = makeKLine(Array.from({ length: 40 }, (_, i) => 100 + Math.sin(i / 3) * 5));
      const res = ind.calculate(kline, ind.defaultParams);
      check(res.key === key, `注册表 ${key}.calculate 返回 key 应为 ${key}`);
    }
  }
  // 重复注册应抛错
  let threw = false;
  try {
    const ma = getIndicator('MA');
    if (ma) registerIndicator(ma);
  } catch {
    threw = true;
  }
  check(threw, '重复注册同名指标应抛错');
  check(indicatorRegistry.length === keys.length, '重复注册失败后注册表长度不应变化');
}

function finish(): void {
  if (errors.length > 0) {
    console.error('FAIL:\n' + errors.join('\n'));
    process.exit(1);
  }
  console.log('PASS: 指标模块验收通过（MA / EMA / MACD / RSI / BOLL / KDJ + 注册表）');
  console.log(`已注册指标: ${indicatorRegistry.map((i) => i.key).join(', ')}`);
}

