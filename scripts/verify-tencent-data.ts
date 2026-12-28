/**
 * TencentDataSource 验收脚本（离线部分不依赖网络，使用可注入 fetch）：
 * - 腾讯 K 线数组 [date, open, close, high, low, volume] → KLine[]（close 在下标 2）
 * - 腾讯 qt 快照 → Quote
 * - A股/港股走 fqkline，美股走 usfqkline，日经走 /api/yahoo
 * - limit / startDate / endDate 过滤
 * - 请求失败 / 空响应 / 未知指数 → 自动降级到 MockDataSource，不抛异常
 * - VITE_DATA_SOURCE 模式切换
 *
 * 附加：`--live` 模式直接拉取真实接口（腾讯直连 + Yahoo 需 Vite proxy，可用 VITE_DEV_URL 指定）
 */
import {
  TencentDataSource,
  parseTencentKLine,
  parseTencentQuote,
  parseYahooChart,
} from '../src/data/TencentDataSource';
import { MockDataSource } from '../src/data/MockDataSource';
import { createDataSource, resolveDataSourceMode } from '../src/data';

const errors: string[] = [];
function check(cond: boolean, msg: string): void {
  if (!cond) errors.push(msg);
}

// ---------- 1. 腾讯 K 线映射（close 在下标 2） ----------
{
  const rows = parseTencentKLine([
    ['2025-01-02', '2972.11', '2962.75', '2976.00', '2950.00', '123456789'],
    ['2025-01-03', '2963.00', '2980.50', '2985.00', '2958.00', '223456789'],
  ]);
  check(rows.length === 2, `腾讯应解析出 2 根K线，实际 ${rows.length}`);
  check(rows[0].date === '2025-01-02', '腾讯日期映射错误');
  check(rows[0].open === 2972.11, '腾讯开盘映射错误');
  check(rows[0].close === 2962.75, `腾讯收盘应取下标 2，实际 ${rows[0].close}`);
  check(rows[0].high === 2976, `腾讯最高应取下标 3，实际 ${rows[0].high}`);
  check(rows[0].low === 2950, `腾讯最低应取下标 4，实际 ${rows[0].low}`);
  check(rows[0].volume === 123456789, '腾讯成交量应取下标 5');
  check(rows[0].amount === Math.round(123456789 * 2962.75), '腾讯成交额近似错误');
  check(rows[0].changePct === 0, '腾讯首根涨跌幅应为 0');
  check(rows[1].changePct === Number((((2980.5 - 2962.75) / 2962.75) * 100).toFixed(2)), '腾讯第二根涨跌幅计算错误');
  // 美股行带额外列，仍应正确解析
  const usRows = parseTencentKLine([
    ['2026-12-07', '7259.10', '7222.54', '7265.63', '7200.67', '3197399422.00', {}, '0.00', '23093345221372.00'],
  ]);
  check(usRows.length === 1 && usRows[0].close === 7222.54, '美股带附加列的行解析错误');
  check(parseTencentKLine(undefined).length === 0, '腾讯空数组应返回空数组');
  check(parseTencentKLine([]).length === 0, '腾讯空数组应返回空数组');
}

// ---------- 2. 腾讯 qt 快照映射 ----------
{
  const qt = [
    '1', '上证指数', '000001', '3616.00', '3624.26', '3620.39', '203760264',
    '0', '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00',
    '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00', '0', '',
    '20261222104930', '-8.26', '-0.23', '3627.82', '3613.75',
  ];
  const q = parseTencentQuote(qt);
  check(!!q, 'qt 快照应能解析');
  check(q?.price === 3616, 'qt[3] 最新价错误');
  check(q?.prevClose === 3624.26, 'qt[4] 昨收错误');
  check(q?.open === 3620.39, 'qt[5] 今开错误');
  check(q?.change === -8.26, 'qt[31] 涨跌额错误');
  check(q?.changePct === -0.23, 'qt[32] 涨跌幅错误');
  check(q?.high === 3627.82 && q?.low === 3613.75, 'qt[33]/qt[34] 高低错误');
  check(q?.timestamp === '2026-12-22T02:49:30.000Z', `qt 时间戳转换错误: ${q?.timestamp}`);
  check(parseTencentQuote([]) === null, '空 qt 应返回 null');
}

// ---------- 3. Yahoo 映射（日经 225） ----------
{
  const payload = {
    chart: {
      result: [
        {
          meta: { currency: 'JPY', exchangeTimezoneName: 'Asia/Tokyo' },
          timestamp: [1735828200, 1735914600, 1736173800],
          indicators: {
            quote: [
              {
                open: [39000.1, 39200.5, null],
                high: [39300.2, 39500.7, null],
                low: [38800.3, 39005.4, null],
                close: [39118.25, 39442.11, null],
                volume: [100000, 120000, null],
              },
            ],
          },
        },
      ],
    },
  };
  const rows = parseYahooChart(payload);
  check(rows.length === 2, `Yahoo 应解析出 2 根K线（跳过 null），实际 ${rows.length}`);
  check(/^\d{4}-\d{2}-\d{2}$/.test(rows[0].date), 'Yahoo 日期应为 YYYY-MM-DD');
  check(rows[0].close === 39118.25, 'Yahoo 收盘映射错误');
  check(rows[0].volume === 100000, 'Yahoo 成交量映射错误');
  check(rows[0].amount === Math.round(100000 * 39118.25), 'Yahoo 成交额近似错误');
  check(rows[1].changePct === Number((((39442.11 - 39118.25) / 39118.25) * 100).toFixed(2)), 'Yahoo 涨跌幅错误');
  check(parseYahooChart({ chart: { result: [] } }).length === 0, 'Yahoo 空 result 应返回空数组');
}

// ---------- 4. 路由 + 过滤 + 降级（mock fetch） ----------
function makeTencentFetch() {
  return async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.includes('/fqkline/get?param=sh000001,day')) {
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            sh000001: {
              day: [
                ['2025-01-02', '2972.11', '2962.75', '2976.00', '2950.00', '123456789'],
                ['2025-01-03', '2963.00', '2980.50', '2985.00', '2958.00', '223456789'],
                ['2025-01-06', '2980.50', '2990.00', '2995.00', '2975.00', '323456789'],
              ],
              qt: {
                sh000001: [
                  '1', '上证指数', '000001', '2990.00', '2980.50', '2980.50', '323456789',
                  '0', '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00',
                  '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00', '0', '',
                  '20250106150000', '9.50', '0.32', '2995.00', '2975.00',
                ],
              },
            },
          },
        }),
        { status: 200 },
      );
    }
    if (url.includes('/usfqkline/get?param=us.INX,day')) {
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            'us.INX': {
              day: [
                ['2025-01-02', '5900.00', '5918.00', '5930.00', '5880.00', '3000000000'],
                ['2025-01-03', '5920.00', '5942.00', '5950.00', '5905.00', '3200000000'],
              ],
              qt: {
                'us.INX': [
                  '200', '标普500', '.INX', '5942.00', '5918.00', '5920.00', '3200000000',
                  '0', '0', '5903.94', '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00',
                  '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00', '0', '',
                  '2025-01-03 16:00:00', '24.00', '0.41', '5950.00', '5905.00',
                ],
              },
            },
          },
        }),
        { status: 200 },
      );
    }
    if (url.includes('/api/yahoo/v8/finance/chart/')) {
      return new Response(
        JSON.stringify({
          chart: {
            result: [
              {
                meta: { currency: 'JPY', exchangeTimezoneName: 'Asia/Tokyo' },
                timestamp: [1735828200, 1735914600],
                indicators: {
                  quote: [
                    {
                      open: [39000, 39200],
                      high: [39300, 39500],
                      low: [38800, 39000],
                      close: [39118, 39442],
                      volume: [100000, 120000],
                    },
                  ],
                },
              },
            ],
          },
        }),
        { status: 200 },
      );
    }
    return new Response('not found', { status: 404 });
  };
}

async function main(): Promise<void> {
  const tencentFetch = makeTencentFetch() as unknown as typeof fetch;

  // A股走 fqkline
  {
    const ds = new TencentDataSource({ fetchImpl: tencentFetch });
    const list = await ds.listIndices();
    // listIndices = 指数目录(10) + 自选股（Node 无 localStorage 时使用默认自选股）
    const indexList = list.filter((item) => item.type !== 'stock');
    check(indexList.length === 10, `listIndices 应包含 10 个指数，实际 ${indexList.length}`);
    check(list.some((item) => item.type === 'stock'), 'listIndices 应包含自选股');
    const kline = await ds.getKLine('000001.SH', { limit: 250 });
    check(kline.length === 3, `A股应返回 3 根K线，实际 ${kline.length}`);
    check(kline[0].date === '2025-01-02' && kline[2].date === '2025-01-06', 'A股K线日期错误');
    check(kline[2].close === 2990, 'A股收盘价映射错误');
    check(!ds.degraded, 'A股成功时不应标记降级');

    const limited = await ds.getKLine('000001.SH', { limit: 2 });
    check(limited.length === 2 && limited[0].date === '2025-01-03', 'limit 应取最近 2 根');
    const ranged = await ds.getKLine('000001.SH', { startDate: '2025-01-03', endDate: '2025-01-03' });
    check(ranged.length === 1 && ranged[0].date === '2025-01-03', 'startDate/endDate 过滤错误');

    const quote = await ds.getLatestQuote('000001.SH');
    check(!!quote && quote.price === 2990 && quote.prevClose === 2980.5, 'A股最新行情应来自 qt 快照');
    check(quote?.changePct === 0.32, 'A股最新行情涨跌幅错误');
  }

  // 美股走 usfqkline
  {
    const ds = new TencentDataSource({ fetchImpl: tencentFetch });
    const kline = await ds.getKLine('SPX.US', { limit: 250 });
    check(kline.length === 2, `美股应返回 2 根K线，实际 ${kline.length}`);
    check(kline[1].close === 5942, '美股收盘价映射错误');
    const meta = await ds.getIndexMeta('SPX.US');
    check(meta?.name === '标普500', 'getIndexMeta 应返回指数元信息');
    check((await ds.getIndexMeta('UNKNOWN')) === null, '未知指数 getIndexMeta 应返回 null');
  }

  // 日经 225 走 Yahoo proxy
  {
    const ds = new TencentDataSource({ fetchImpl: tencentFetch });
    const kline = await ds.getKLine('N225.JP', { limit: 250 });
    check(kline.length === 2, `日经应返回 2 根K线，实际 ${kline.length}`);
    check(kline[0].close === 39118, '日经收盘价映射错误');
  }

  // 网络失败 → 自动降级到 MockDataSource，不抛异常
  {
    const failingFetch = (async () => {
      throw new Error('network down');
    }) as unknown as typeof fetch;
    const mock = new MockDataSource();
    const ds = new TencentDataSource({ fetchImpl: failingFetch, failureCooldownMs: 1000 });
    const kline = await ds.getKLine('000001.SH', { limit: 250 });
    const mockKline = await mock.getKLine('000001.SH', { limit: 250 });
    check(kline.length === 250, `网络失败应降级返回 250 根K线，实际 ${kline.length}`);
    check(JSON.stringify(kline) === JSON.stringify(mockKline), '降级数据应与 MockDataSource 一致');
    check(ds.degraded && ds.degradedCodesList.includes('000001.SH'), '网络失败应标记降级');
    const quote = await ds.getLatestQuote('000001.SH');
    check(!!quote && quote.price === kline[kline.length - 1].close, '降级后最新行情应可用');
  }

  // HTTP 500 / 空响应 → 降级
  {
    const emptyFetch = (async () =>
      new Response(JSON.stringify({ code: 0, data: { sh000300: { day: [] } } }), { status: 200 })) as unknown as typeof fetch;
    const ds = new TencentDataSource({ fetchImpl: emptyFetch });
    const kline = await ds.getKLine('000300.SH', { limit: 30 });
    check(kline.length === 30, '空响应应降级返回 30 根K线');
    check(ds.degraded, '空响应应标记降级');
  }

  // 环境变量切换
  {
    check(resolveDataSourceMode('mock') === 'mock', 'resolveDataSourceMode("mock") 应为 mock');
    check(resolveDataSourceMode('real') === 'real', 'resolveDataSourceMode("real") 应为 real');
    check(resolveDataSourceMode(undefined) === 'real', '默认模式应为 real');
    const mockDs = createDataSource('mock');
    check(mockDs.kind === 'mock' && mockDs.id === 'mock', 'createDataSource("mock") 应返回 MockDataSource');
    const realDs = createDataSource('real');
    check(realDs.kind === 'real' && realDs.id === 'tencent', 'createDataSource("real") 应返回 TencentDataSource');
  }

  // ---------- 5. 可选 live 模式 ----------
  if (process.argv.includes('--live')) {
    const liveBase = (process.env.VITE_DEV_URL ?? '').trim().replace(/\/$/, '');
    const liveFetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (liveBase && url.startsWith('/')) return fetch(`${liveBase}${url}`, init);
      return fetch(url, init);
    }) as typeof fetch;
    const ds = new TencentDataSource({ fetchImpl: liveFetch, timeoutMs: 15000 });
    for (const code of ['000001.SH', '399001.SZ', '399006.SZ', '000300.SH', 'HSI.HK', 'HSTECH.HK', 'SPX.US', 'IXIC.US', 'DJI.US', 'N225.JP']) {
      const kline = await ds.getKLine(code, { limit: 250 });
      const last = kline[kline.length - 1];
      console.log(
        `LIVE ${code.padEnd(10)} bars=${String(kline.length).padEnd(3)} last=${last?.date ?? '-'} close=${last?.close ?? '-'} degraded=${ds.degradedCodesList.includes(code)}`,
      );
      check(kline.length >= 200, `${code} live 模式应返回 ≥200 根K线，实际 ${kline.length}`);
    }
    const quote = await ds.getLatestQuote('000001.SH');
    console.log(`LIVE quote 000001.SH price=${quote?.price} changePct=${quote?.changePct} ts=${quote?.timestamp}`);
    check(!!quote && quote.price > 0, 'live 模式最新行情应可用');
  }

  if (errors.length > 0) {
    console.error('FAIL:\n' + errors.join('\n'));
    process.exit(1);
  }
  console.log('PASS: TencentDataSource 验收通过（腾讯 fqkline/usfqkline + Yahoo N225 映射 + 过滤 + 自动降级 + 数据源切换）');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
