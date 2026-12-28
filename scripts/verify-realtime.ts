/**
 * 实时分时行情验收脚本（离线，注入 fetch 不依赖网络）：
 * - toQtSymbol：A股/港股/美股指数/美股个股（us.AAPL → usAAPL）/港股 5 位补零
 * - qt 响应 GBK 解码 + 字段解析（[3]最新 [4]昨收 [5]今开 [6]量 [31]涨跌额 [32]涨跌幅 [33]最高 [34]最低）
 * - mkline 解析（close 在下标 2，跨日只取最后一个交易日，prec 昨收）
 * - minute/query 解析（均价 = 累计 VWAP，不能用量额直接相除）
 * - RealtimeService：批量报价轮询、失败保留上次数据、visibilitychange 暂停/恢复、
 *   切换标的清理旧轮询、无符号标的不卡 loading
 * - buildMinuteChartOption：A股 241 槽位、visualMap pieces 有限边界（ECharts 5.6 SSR 不崩）
 */
import * as echarts from 'echarts';
import {
  RealtimeService,
  toQtSymbol,
  toMklineSymbol,
  parseQtResponse,
  parseQtFields,
  parseMklinePayload,
  parseMinuteQueryPayload,
  type MinuteSeries,
  type RealtimeQuote,
} from '../src/data/RealtimeService';
import { buildMinuteChartOption } from '../src/utils/minuteChartOptions';

const errors: string[] = [];
function check(cond: boolean, msg: string): void {
  if (!cond) errors.push(msg);
}

/** 中文 GBK 字节（仅本脚本用到的几个词） */
const GBK_NAMES: Record<string, number[]> = {
  上证指数: [0xc9, 0xcf, 0xd6, 0xa4, 0xd6, 0xb8, 0xca, 0xfd],
  苹果: [0xc6, 0xbb, 0xb9, 0xfb],
  腾讯控股: [0xcc, 0xda, 0xd1, 0xb6, 0xbf, 0xd8, 0xb9, 0xc9],
};

function gbkBytes(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    if (GBK_NAMES[ch]) out.push(...GBK_NAMES[ch]);
    else if (ch.charCodeAt(0) < 128) out.push(ch.charCodeAt(0));
    else out.push(0x3f);
  }
  return out;
}

function gbkBuffer(text: string): ArrayBuffer {
  const bytes = new Uint8Array(gbkBytes(text));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function qtLine(key: string, name: string, code: string, px: number, prev: number, open: number, vol: number, time: string, chg: number, pct: number, hi: number, lo: number): string {
  const f = new Array<string>(50).fill('0');
  f[0] = '1';
  f[1] = name;
  f[2] = code;
  f[3] = String(px);
  f[4] = String(prev);
  f[5] = String(open);
  f[6] = String(vol);
  f[30] = time;
  f[31] = String(chg);
  f[32] = String(pct);
  f[33] = String(hi);
  f[34] = String(lo);
  return `v_${key}="${f.join('~')}";`;
}

// ---------- 1. 符号映射 ----------
{
  const cases: Array<[string, string | null]> = [
    ['000001.SH', 'sh000001'],
    ['HSI.HK', 'hkHSI'],
    ['SPX.US', 'us.INX'],
    ['IXIC.US', 'us.IXIC'],
    ['DJI.US', 'us.DJI'],
    ['sh600519', 'sh600519'],
    ['sz000001', 'sz000001'],
    ['us.AAPL', 'usAAPL'],
    ['us.TSLA', 'usTSLA'],
    ['hk00700', 'hk00700'],
    ['hk700', 'hk00700'],
    ['00700.HK', 'hk00700'],
    ['N225.JP', null],
  ];
  for (const [code, expected] of cases) {
    const got = toQtSymbol(code);
    check(got === expected, `toQtSymbol(${code}) 应为 ${expected}，实际 ${got}`);
  }
  check(toMklineSymbol('sh600519') === 'sh600519', 'toMklineSymbol(sh600519) 应为 sh600519');
  check(toMklineSymbol('us.AAPL') === null, 'toMklineSymbol(us.AAPL) 应为 null（mkline 仅支持 A 股）');
  check(toMklineSymbol('HSI.HK') === null, 'toMklineSymbol(HSI.HK) 应为 null');
}

// ---------- 2. qt 响应解析（GBK） ----------
{
  const text =
    qtLine('sh000001', '上证指数', '000001', 3598.52, 3603.06, 3592.74, 90431177, '20261223095306', -4.54, -0.13, 3599.12, 3591.44) +
    '\n' +
    qtLine('usAAPL', '苹果', 'AAPL.OQ', 341.54, 342.01, 345.03, 32543793, '2026-12-22 16:00:01', -0.47, -0.14, 345.62, 340.72);
  const parsed = parseQtResponse(text);
  check(!!parsed['sh000001'], 'parseQtResponse 应按 key 匹配 sh000001');
  check(!!parsed['usAAPL'], 'parseQtResponse 应按 key 匹配 usAAPL');
  const cn = parseQtFields(parsed['sh000001']);
  check(!!cn, 'parseQtFields 应解析 sh000001');
  check(cn?.price === 3598.52, `qt[3] 最新价错误: ${cn?.price}`);
  check(cn?.prevClose === 3603.06, `qt[4] 昨收错误: ${cn?.prevClose}`);
  check(cn?.open === 3592.74, `qt[5] 今开错误: ${cn?.open}`);
  check(cn?.volume === 90431177, `qt[6] 成交量错误: ${cn?.volume}`);
  check(cn?.change === -4.54 && cn?.changePct === -0.13, 'qt[31]/qt[32] 涨跌额/涨跌幅错误');
  check(cn?.high === 3599.12 && cn?.low === 3591.44, 'qt[33]/qt[34] 最高/最低错误');
  check(cn?.isTrading === true, '今开>0 且 量>0 应判定为已开盘');
  check(cn?.timestamp === '2026-12-23T01:53:06.000Z', `A股时间戳转换错误: ${cn?.timestamp}`);
  const us = parseQtFields(parsed['usAAPL']);
  check(us?.isTrading === true, '美股有量有开盘应判定为已开盘');
  // 盘前：open=0 / volume=0 / high=0 / low=0
  const pre = parseQtFields(
    qtLine('sh000001', '上证指数', '000001', 3600, 3603.06, 0, 0, '20261223090000', -3.06, -0.08, 0, 0).split('"')[1].split('~'),
  );
  check(pre?.isTrading === false, 'open=0 && volume=0 应判定为非交易时段');
  check(pre?.open === 3600 && pre?.high === 3600 && pre?.low === 3600, '非交易时段 open/high/low 应回退为最新价');
}

// ---------- 3. mkline 解析 ----------
{
  const payload = {
    code: 0,
    data: {
      sh000001: {
        prec: '3603.06',
        m1: [
          ['202612221459', '3600', '3601.00', '3602', '3599', '1000', {}, '0.1'],
          ['202612221500', '3601', '3602.00', '3603', '3600', '1200', {}, '0.1'],
          ['202612230930', '3602', '3605.00', '3606', '3601', '2000', {}, '0.1'],
          ['202612230931', '3605', '3604.00', '3607', '3603', '3000', {}, '0.1'],
        ],
      },
    },
  };
  const series = parseMklinePayload(payload as never, '000001.SH', 'sh000001');
  check(!!series, 'parseMklinePayload 应解析成功');
  check(series?.points.length === 2, `应只取最后一个交易日 2 根，实际 ${series?.points.length}`);
  check(series?.points[0].time === '0930', '分时时间应为 HHmm');
  check(series?.points[0].price === 3605, `close 应取下标 2，实际 ${series?.points[0].price}`);
  check(series?.prevClose === 3603.06, `昨收应取 prec，实际 ${series?.prevClose}`);
  check(series?.points[0].volume === 2000, '成交量应取下标 5');
  check(series?.points[1].avg === 3604.4, `均价应为累计 VWAP 3604.4，实际 ${series?.points[1].avg}`);
  check(series?.date === '20261223', `日期应为 20261223，实际 ${series?.date}`);
  check(parseMklinePayload({ code: -1 } as never, 'x', 'x') === null, 'code=-1 应返回 null');
}

// ---------- 4. minute/query 解析（均价单位正确） ----------
{
  const payload = {
    code: 0,
    data: {
      hk00700: {
        data: {
          date: '20261223',
          data: [
            '0930 351.600 679503 238970406.340',
            '0931 350.400 957731 336598933.540',
          ],
        },
        qt: { hk00700: ['100', '腾讯控股', '00700', '350.4', '344.6'] },
      },
      sh000001: {
        data: {
          date: '20261223',
          data: [
            '0930 3592.74 3340518 3994495562.50',
            '0931 3595.48 14799003 21374444495.40',
          ],
        },
        qt: { sh000001: ['1', '上证指数', '000001', '3595.48', '3603.06'] },
      },
      'us.INX': {
        data: { date: '', data: ['1636 7318.07 2678926172'] },
        qt: { 'us.INX': ['200', '标普500', '.INX', '7318.07', '7349.16'] },
      },
    },
  };
  const hk = parseMinuteQueryPayload(payload as never, 'hk00700', 'hk00700');
  check(hk?.points.length === 2, '港股 minute 应有 2 个点');
  check(
    Math.abs((hk?.points[0].avg ?? 0) - 351.6) < 0.01,
    `港股首点均价应≈351.6（不能用量额/量=152700），实际 ${hk?.points[0].avg}`,
  );
  check(
    Math.abs((hk?.points[1].avg ?? 0) - (351.6 * 679503 + 350.4 * (957731 - 679503)) / 957731) < 0.05,
    `港股第二点均价应为累计 VWAP，实际 ${hk?.points[1].avg}`,
  );
  check(hk?.prevClose === 344.6, `港股昨收应取 qt[4]，实际 ${hk?.prevClose}`);
  const cnIdx = parseMinuteQueryPayload(payload as never, '000001.SH', 'sh000001');
  check(
    Math.abs((cnIdx?.points[0].avg ?? 0) - 3592.74) < 0.5,
    `A股指数首点均价应≈3592.74，实际 ${cnIdx?.points[0].avg}`,
  );
  const usIdx = parseMinuteQueryPayload(payload as never, 'SPX.US', 'us.INX');
  check(usIdx?.points.length === 1 && usIdx.points[0].price === 7318.07, '美股仅 1 个点也应解析');
  check(usIdx?.prevClose === 7349.16, '美股昨收应取 qt[4]');
}

// ---------- 5. RealtimeService 生命周期 ----------
async function testService(): Promise<void> {
  let qtCalls = 0;
  let minuteCalls = 0;
  let failQt = false;
  let qtBody = qtLine('sh000001', '上证指数', '000001', 3598.52, 3603.06, 3592.74, 90431177, '20261223095306', -4.54, -0.13, 3599.12, 3591.44);

  const mklineBody = {
    code: 0,
    data: {
      sh600519: {
        prec: '1530.00',
        m1: [['202612230930', '1527', '1527.00', '1528', '1526', '208', {}, '0.1']],
      },
    },
  };

  const fakeFetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith('https://qt.gtimg.cn/q=')) {
      qtCalls += 1;
      if (failQt) throw new Error('network down');
      return new Response(gbkBuffer(qtBody), { status: 200 });
    }
    if (url.includes('/kline/mkline')) {
      minuteCalls += 1;
      return new Response(JSON.stringify(mklineBody), { status: 200 });
    }
    if (url.includes('/minute/query')) {
      return new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 });
    }
    throw new Error(`unexpected url ${url}`);
  }) as typeof fetch;

  const listeners: Array<() => void> = [];
  let hidden = false;
  const visibilityTarget = {
    get hidden() {
      return hidden;
    },
    addEventListener: (_t: string, cb: () => void) => {
      listeners.push(cb);
    },
    removeEventListener: (_t: string, cb: () => void) => {
      const i = listeners.indexOf(cb);
      if (i >= 0) listeners.splice(i, 1);
    },
  };

  const svc = new RealtimeService({
    fetchImpl: fakeFetch,
    quoteIntervalMs: 20,
    minuteIntervalMs: 20,
    timeoutMs: 200,
    visibilityTarget: visibilityTarget as never,
    windowTarget: null,
  });

  const seen: Array<Record<string, RealtimeQuote>> = [];
  const unsubQ = svc.subscribeQuotes(['000001.SH', 'us.AAPL'], (q) => seen.push(q));
  svc.start();
  await new Promise((r) => setTimeout(r, 90));
  check(qtCalls >= 2, `5 秒轮询应以 quoteIntervalMs 递归触发，实际请求 ${qtCalls} 次`);
  check(seen.length >= 1 && seen[seen.length - 1]['000001.SH']?.price === 3598.52, '批量报价应回调 sh000001 最新价');
  check(seen[seen.length - 1]['us.AAPL'] === undefined, '无效符号静默丢弃，不应产生假报价');

  const beforeFail = seen.length;
  failQt = true;
  await new Promise((r) => setTimeout(r, 80));
  failQt = false;
  check(svc.consecutiveFailures > 0, '网络失败应累计失败次数（不抛异常）');
  check(
    seen.length >= beforeFail && svc.quotesSnapshot['000001.SH']?.price === 3598.52,
    '网络失败后应保留最近一次成功数据',
  );

  // visibilitychange 暂停 / 恢复补一次
  const callsBeforePause = qtCalls;
  hidden = true;
  listeners.forEach((cb) => cb());
  await new Promise((r) => setTimeout(r, 80));
  check(svc.isPaused === true, '页面不可见时应暂停');
  check(qtCalls === callsBeforePause, `暂停后不应继续请求，实际多出 ${qtCalls - callsBeforePause} 次`);
  hidden = false;
  listeners.forEach((cb) => cb());
  await new Promise((r) => setTimeout(r, 10));
  check(svc.isPaused === false, '页面恢复可见应恢复轮询');
  check(qtCalls > callsBeforePause, '恢复可见后应立即补一次请求');

  // 分时：订阅 → 回调；切换标的 → 旧回调不再触发
  const seriesA: Array<MinuteSeries | null> = [];
  const seriesB: Array<MinuteSeries | null> = [];
  const unsubM1 = svc.subscribeMinute('sh600519', (s) => seriesA.push(s));
  await new Promise((r) => setTimeout(r, 30));
  check(seriesA.length >= 1 && seriesA[0]?.points.length === 1, 'A股分时订阅应回调 mkline 数据');
  check(minuteCalls >= 1, 'mkline 应被调用');

  const unsubM2 = svc.subscribeMinute('us.AAPL', (s) => seriesB.push(s));
  const countA = seriesA.length;
  await new Promise((r) => setTimeout(r, 50));
  check(seriesA.length === countA, '切换标的旧订阅不应再收到回调');
  check(seriesB.length >= 1 && seriesB[0] === null, '无数据标的也应回调 null（结束 loading）');

  // 无符号标的（N225.JP）不应卡 loading
  const seriesC: Array<MinuteSeries | null> = [];
  svc.subscribeMinute('N225.JP', (s) => seriesC.push(s));
  await new Promise((r) => setTimeout(r, 20));
  check(seriesC.length >= 1 && seriesC[0] === null, '无腾讯符号的标的应立即回调 null');

  unsubM1();
  unsubM2();
  unsubQ();
  svc.destroy();
  check(!svc.isRunning, 'destroy 后应停止');
  check(listeners.length === 0, 'destroy 后应移除 visibilitychange 监听');

  // 竞态：旧轮询在切换后返回也不应覆盖新标的（由 gen 守卫）
  void qtBody;
}

// ---------- 6. 分时图配置 + ECharts SSR ----------
{
  const cnSeries: MinuteSeries = {
    code: '000001.SH',
    symbol: 'sh000001',
    source: 'mkline',
    date: '20261223',
    prevClose: 3603.06,
    points: [
      { time: '0930', price: 3592.74, avg: 3592.74, volume: 1000 },
      { time: '0931', price: 3600.0, avg: 3596.4, volume: 2000 },
      { time: '0932', price: 3608.0, avg: 3599.8, volume: 1500 },
      { time: '1301', price: 3601.0, avg: 3600.0, volume: 800 },
    ],
  };
  const opt = buildMinuteChartOption(cnSeries, 'CN') as any;
  check(!!opt, 'buildMinuteChartOption 应返回配置');
  const xData: string[] = opt.xAxis[0].data;
  check(xData.length === 241, `A股分时槽位应为 241 个，实际 ${xData.length}`);
  check(xData[0] === '0930' && xData[120] === '1130' && xData[121] === '1301' && xData[240] === '1500', 'A股时间轴应为 0930-1130 + 1301-1500');
  check(opt.xAxis[0].boundaryGap === false, '分时图 boundaryGap 应为 false');
  const pieces = opt.visualMap.pieces as Array<{ gte?: number; gt?: number; lte?: number }>;
  check(
    pieces.every((p) => Number.isFinite(p.lte) && Number.isFinite(p.gte ?? p.gt)),
    'visualMap pieces 必须为有限边界（无界区间在 ECharts 5.6 会崩溃）',
  );
  check(opt.yAxis[0].min < 3603.06 && opt.yAxis[0].max > 3603.06, 'Y 轴应以昨收为中轴');

  // 美股单点
  const usSeries: MinuteSeries = {
    code: 'SPX.US',
    symbol: 'us.INX',
    source: 'minute',
    date: '',
    prevClose: 7349.16,
    points: [{ time: '1636', price: 7318.07, avg: 7318.07, volume: 0 }],
  };
  const usOpt = buildMinuteChartOption(usSeries, 'US') as any;
  check(usOpt?.xAxis[0].data.length === 1, '美股分时按点数渲染');
  check(usOpt?.series[0].showSymbol === true, '单点时应显示点标记，否则折线不可见');

  // ECharts SSR 渲染：无异常 + 涨红跌绿均出现
  const chart = echarts.init(null as never, null as never, { renderer: 'svg', ssr: true, width: 900, height: 460 });
  try {
    chart.setOption(opt);
    const svg = chart.renderToSVGString();
    check(svg.length > 1000, '分时图应渲染出 SVG');
    check(/#ef4444/i.test(svg), '分时图应包含涨色 #ef4444');
    check(/#22c55e/i.test(svg), '分时图应包含跌色 #22c55e');
  } catch (e) {
    check(false, `分时图 ECharts 渲染抛异常: ${e instanceof Error ? e.message : String(e)}`);
  }
  chart.dispose();

  check(buildMinuteChartOption(null, 'CN') === null, '空数据应返回 null');
  check(buildMinuteChartOption({ ...cnSeries, points: [] }, 'CN') === null, '空点集应返回 null');
}

testService()
  .then(() => {
    if (errors.length > 0) {
      console.error('FAIL:\n' + errors.join('\n'));
      process.exit(1);
    }
    console.log('PASS: 实时分时行情验收通过（符号映射 / qt GBK解析 / mkline / minute/query / 轮询与可见性 / 分时图渲染）');
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
