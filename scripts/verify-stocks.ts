/**
 * 个股扩展验收脚本（离线，不依赖网络；`--live` 走真实腾讯接口）：
 * - 个股符号解析：A股 sh600519 / sz000001 / sz300750，美股 us.AAPL / us.TSLA
 * - 自选股 localStorage 持久化（watchlist_stocks）：默认列表 / 添加 / 去重 / 删除
 * - TencentDataSource：listIndices = 指数 + 自选股；getIndexMeta / getKLine / getLatestQuote 支持个股
 * - MockDataSource 个股降级可用；策略评估对个股 K 线同样适用
 */
import { TencentDataSource } from '../src/data/TencentDataSource';
import { MockDataSource } from '../src/data/MockDataSource';
import { parseStockCode, parseStockInput } from '../src/data/stockSymbol';
import { INDEX_CATALOG } from '../src/data/indexCatalog';
import {
  addToWatchlist,
  DEFAULT_WATCHLIST,
  defaultWatchlist,
  loadWatchlist,
  normalizeWatchItem,
  removeFromWatchlist,
  saveWatchlist,
  WATCHLIST_STORAGE_KEY,
} from '../src/utils/watchlist';
import { createDefaultStrategyConfigs, evaluateStrategies } from '../src/utils/evaluate';

const errors: string[] = [];
function check(cond: boolean, msg: string): void {
  if (!cond) errors.push(msg);
}

// ---------- 1. 个股符号映射 ----------
{
  const cases: Array<[string, string, string, 'fqkline' | 'usfqkline', 'CN' | 'US']> = [
    ['600519', 'sh600519', 'sh600519', 'fqkline', 'CN'],
    ['000001', 'sz000001', 'sz000001', 'fqkline', 'CN'],
    ['300750', 'sz300750', 'sz300750', 'fqkline', 'CN'],
    ['002594', 'sz002594', 'sz002594', 'fqkline', 'CN'],
    ['sh600519', 'sh600519', 'sh600519', 'fqkline', 'CN'],
    ['sz000001', 'sz000001', 'sz000001', 'fqkline', 'CN'],
    ['600519.SH', 'sh600519', 'sh600519', 'fqkline', 'CN'],
    ['000001.SZ', 'sz000001', 'sz000001', 'fqkline', 'CN'],
    ['AAPL', 'us.AAPL', 'us.AAPL', 'usfqkline', 'US'],
    ['aapl', 'us.AAPL', 'us.AAPL', 'usfqkline', 'US'],
    ['TSLA', 'us.TSLA', 'us.TSLA', 'usfqkline', 'US'],
    ['NVDA', 'us.NVDA', 'us.NVDA', 'usfqkline', 'US'],
    ['us.AAPL', 'us.AAPL', 'us.AAPL', 'usfqkline', 'US'],
    ['AAPL.US', 'us.AAPL', 'us.AAPL', 'usfqkline', 'US'],
  ];
  for (const [input, code, apiSymbol, endpoint, market] of cases) {
    const info = parseStockCode(input);
    check(!!info, `parseStockCode(${input}) 不应为 null`);
    check(info?.code === code, `parseStockCode(${input}).code 应为 ${code}，实际 ${info?.code}`);
    check(info?.apiSymbol === apiSymbol, `parseStockCode(${input}).apiSymbol 应为 ${apiSymbol}`);
    check(info?.endpoint === endpoint, `parseStockCode(${input}).endpoint 应为 ${endpoint}`);
    check(info?.market === market, `parseStockCode(${input}).market 应为 ${market}`);
  }
  check(parseStockCode('') === null, '空字符串应返回 null');
  check(parseStockCode('12345') === null, '5 位数字应返回 null');
  check(parseStockCode('512345') === null, '非 0/3/6 开头的 6 位数字应返回 null');
  check(parseStockCode('!!!') === null, '非法字符应返回 null');
  // 指数代码不得被误判为个股
  check(parseStockCode('000001.SH') === null, '指数代码 000001.SH 不应被识别为个股');
  check(parseStockCode('N225.JP') === null, '指数代码 N225.JP 不应被识别为个股');
  check(parseStockCode('UNKNOWN') === null, '过长 ticker 应返回 null');

  const parsed = parseStockInput('600519 贵州茅台');
  check(parsed?.info.code === 'sh600519' && parsed?.name === '贵州茅台', 'parseStockInput 应解析「代码 + 名称」');
  const parsed2 = parseStockInput('贵州茅台 600519');
  check(parsed2?.info.code === 'sh600519' && parsed2?.name === '贵州茅台', 'parseStockInput 应支持「名称 + 代码」');
  check(parseStockInput('AAPL Apple')?.name === 'Apple', 'parseStockInput 应解析美股名称');
  check(parseStockInput('   ') === null, '空白输入应返回 null');
}

// ---------- 2. 自选股 localStorage 持久化 ----------
{
  // 默认列表
  const defaults = defaultWatchlist();
  check(defaults.length === DEFAULT_WATCHLIST.length, '默认自选股数量应与 DEFAULT_WATCHLIST 一致');
  check(defaults.every((item) => item.type === 'stock'), '默认自选股 type 应为 stock');
  const defaultCodes = defaults.map((item) => item.code);
  for (const expected of ['sh600519', 'sz000001', 'us.AAPL', 'us.TSLA', 'us.NVDA', 'sz002594']) {
    check(defaultCodes.includes(expected), `默认自选股应包含 ${expected}`);
  }
  check(defaults.find((item) => item.code === 'sh600519')?.name === '贵州茅台', '默认自选股名称应为贵州茅台');
  check(defaults.find((item) => item.code === 'us.NVDA')?.market === 'US', '英伟达市场应为 US');

  // 无 localStorage 环境（Node）→ 回退默认列表
  check(loadWatchlist().length === DEFAULT_WATCHLIST.length, '无存储时应返回默认自选股');

  // 注入假 localStorage，验证保存/读取/添加/去重/删除
  const store = new Map<string, string>();
  const fakeStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  (globalThis as unknown as { localStorage: unknown }).localStorage = fakeStorage;

  check(loadWatchlist().length === DEFAULT_WATCHLIST.length, '首次访问应返回默认自选股');

  let list = loadWatchlist();
  const added = addToWatchlist(list, '600036 招商银行');
  check(added.added?.code === 'sh600036', '添加 600036 应识别为 sh600036');
  check(added.added?.name === '招商银行', '添加时应保留用户输入的名称');
  list = added.list;
  saveWatchlist(list);
  check(store.has(WATCHLIST_STORAGE_KEY), `保存应写入 localStorage key ${WATCHLIST_STORAGE_KEY}`);
  check(loadWatchlist().some((item) => item.code === 'sh600036'), '刷新后应读回新增自选股');

  // 去重
  const dup = addToWatchlist(list, 'sh600036');
  check(!!dup.error && dup.list.length === list.length, '重复添加应返回错误且不改变列表');

  // 非法输入
  const bad = addToWatchlist(list, 'not-a-code!!');
  check(!!bad.error && bad.list.length === list.length, '非法代码应返回错误');

  // 删除
  const removed = removeFromWatchlist(list, 'sh600036');
  check(!removed.some((item) => item.code === 'sh600036'), '删除后列表不应包含该代码');
  saveWatchlist(removed);
  check(!loadWatchlist().some((item) => item.code === 'sh600036'), '刷新后删除应生效');

  // 损坏 JSON 回退默认
  store.set(WATCHLIST_STORAGE_KEY, '{bad json');
  check(loadWatchlist().length === DEFAULT_WATCHLIST.length, '损坏 JSON 应回退默认自选股');
  // 空数组持久化应保留空列表（用户删光所有自选股）
  store.set(WATCHLIST_STORAGE_KEY, '[]');
  check(loadWatchlist().length === 0, '空数组存储应返回空列表');
  // 存储项缺少 type/apiSymbol 时，normalize 应重新推导
  const normalized = normalizeWatchItem({ code: 'sh600519', name: '茅台' });
  check(normalized?.type === 'stock' && normalized?.apiSymbol === 'sh600519', 'normalizeWatchItem 应补全 type/apiSymbol');

  delete (globalThis as unknown as { localStorage?: unknown }).localStorage;
}

// ---------- 3. TencentDataSource 个股支持（mock fetch） ----------
function makeStockFetch() {
  return async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.includes('/fqkline/get?param=sh600519,day')) {
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            sh600519: {
              qfqday: [
                ['2025-01-02', '1500.00', '1510.00', '1520.00', '1490.00', '2000000'],
                ['2025-01-03', '1510.00', '1530.00', '1540.00', '1505.00', '2500000'],
              ],
              qt: {
                sh600519: [
                  '1', '贵州茅台', '600519', '1530.00', '1510.00', '1510.00', '2500000',
                  '0', '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00',
                  '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00', '0', '0.00', '0', '',
                  '20250103150000', '20.00', '1.32', '1540.00', '1505.00',
                ],
              },
            },
          },
        }),
        { status: 200 },
      );
    }
    if (url.includes('/usfqkline/get?param=us.AAPL,day')) {
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            'us.AAPL': {
              day: [
                ['2025-01-02', '240.00', '242.00', '245.00', '239.00', '50000000'],
                ['2025-01-03', '242.00', '245.50', '247.00', '241.00', '55000000'],
              ],
            },
          },
        }),
        { status: 200 },
      );
    }
    return new Response('not found', { status: 404 });
  };
}

async function main(): Promise<void> {
  const fetchImpl = makeStockFetch() as unknown as typeof fetch;

  // listIndices = 指数 + 自选股
  {
    const ds = new TencentDataSource({ fetchImpl });
    const list = await ds.listIndices();
    const indexList = list.filter((item) => item.type !== 'stock');
    const stockList = list.filter((item) => item.type === 'stock');
    check(indexList.length === INDEX_CATALOG.length, `指数数量应为 ${INDEX_CATALOG.length}，实际 ${indexList.length}`);
    check(stockList.length === DEFAULT_WATCHLIST.length, 'listIndices 应附带默认自选股');
    check(stockList.some((item) => item.code === 'sh600519'), 'listIndices 应包含 sh600519');
    check(stockList.every((item) => item.apiSymbol === item.code), '个股 apiSymbol 应等于 code');
  }

  // getIndexMeta / getKLine / getLatestQuote 个股
  {
    const ds = new TencentDataSource({ fetchImpl });
    const meta = await ds.getIndexMeta('sh600519');
    check(meta?.type === 'stock' && meta?.market === 'CN', 'getIndexMeta(sh600519) 应返回个股元信息');
    const usMeta = await ds.getIndexMeta('us.AAPL');
    check(usMeta?.type === 'stock' && usMeta?.market === 'US' && usMeta?.currency === 'USD', 'getIndexMeta(us.AAPL) 应返回美股元信息');
    check((await ds.getIndexMeta('000001.SH'))?.type !== 'stock', '指数 getIndexMeta 不应被识别为个股');

    const cnKline = await ds.getKLine('sh600519', { limit: 250 });
    check(cnKline.length === 2 && cnKline[0].close === 1510, `A股个股 K 线应走 fqkline，实际 ${cnKline.length} 根`);
    check(cnKline[1].changePct === Number((((1530 - 1510) / 1510) * 100).toFixed(2)), 'A股个股涨跌幅计算错误');
    const cnQuote = await ds.getLatestQuote('sh600519');
    check(cnQuote?.price === 1530 && cnQuote?.changePct === 1.32, 'A股个股最新行情应来自 qt 快照');

    const usKline = await ds.getKLine('us.AAPL', { limit: 250 });
    check(usKline.length === 2 && usKline[1].close === 245.5, `美股个股 K 线应走 usfqkline，实际 ${usKline.length} 根`);
    const usQuote = await ds.getLatestQuote('us.AAPL');
    check(usQuote?.price === 245.5, '美股个股最新行情应由 K 线推导');
    check(!ds.degraded, '个股成功时不应标记降级');
  }

  // 个股网络失败 → Mock 降级可用
  {
    const failingFetch = (async () => {
      throw new Error('network down');
    }) as unknown as typeof fetch;
    const ds = new TencentDataSource({ fetchImpl: failingFetch, failureCooldownMs: 1000 });
    const kline = await ds.getKLine('sh600519', { limit: 120 });
    check(kline.length === 120, `个股降级应返回 120 根 Mock K 线，实际 ${kline.length}`);
    check(ds.degraded && ds.degradedCodesList.includes('sh600519'), '个股降级应被标记');
    const quote = await ds.getLatestQuote('sh600519');
    check(!!quote && quote.price === kline[kline.length - 1].close, '个股降级后最新行情应可用');
  }

  // MockDataSource 个股 + 策略评估
  {
    const mock = new MockDataSource();
    const meta = await mock.getIndexMeta('sh600519');
    check(!!meta, 'MockDataSource.getIndexMeta 应支持个股');
    const kline = await mock.getKLine('sh600519', { limit: 250 });
    check(kline.length === 250, `MockDataSource 个股应返回 250 根K线，实际 ${kline.length}`);
    const evaluations = evaluateStrategies(meta!, kline, createDefaultStrategyConfigs());
    check(evaluations.length === 3, `个股应产出 3 个策略信号，实际 ${evaluations.length}`);
    check(evaluations.every((ev) => ev.code === 'sh600519'), '个股策略评估 code 应为个股代码');
  }

  // ---------- 4. 可选 live 模式：真实腾讯接口 ----------
  if (process.argv.includes('--live')) {
    const liveBase = (process.env.VITE_DEV_URL ?? '').trim().replace(/\/$/, '');
    const liveFetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (liveBase && url.startsWith('/')) return fetch(`${liveBase}${url}`, init);
      return fetch(url, init);
    }) as typeof fetch;
    const ds = new TencentDataSource({ fetchImpl: liveFetch, timeoutMs: 15000 });
    for (const code of ['sh600519', 'sz000001', 'sz002594', 'us.AAPL', 'us.TSLA', 'us.NVDA']) {
      const kline = await ds.getKLine(code, { limit: 250 });
      const quote = await ds.getLatestQuote(code);
      const last = kline[kline.length - 1];
      console.log(
        `LIVE ${code.padEnd(10)} bars=${String(kline.length).padEnd(3)} last=${last?.date ?? '-'} close=${last?.close ?? '-'} quote=${quote?.price ?? '-'} chg=${quote?.changePct ?? '-'} degraded=${ds.degradedCodesList.includes(code)}`,
      );
      check(kline.length >= 120, `${code} live 应返回 ≥120 根K线，实际 ${kline.length}`);
      check(!ds.degradedCodesList.includes(code), `${code} live 不应降级`);
      check(!!quote && quote.price > 0, `${code} live 最新行情应可用`);
    }
  }

  if (errors.length > 0) {
    console.error('FAIL:\n' + errors.join('\n'));
    process.exit(1);
  }
  console.log('PASS: 个股扩展验收通过（符号映射 / 自选股持久化 / 腾讯个股K线与行情 / Mock降级 / 策略评估）');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
