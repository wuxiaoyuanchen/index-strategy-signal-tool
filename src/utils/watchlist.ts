import type { IndexMeta } from '../types';
import { parseStockInput, stockMetaFromCode } from '../data/stockSymbol';

/** 自选股 localStorage 持久化 key */
export const WATCHLIST_STORAGE_KEY = 'watchlist_stocks';

interface StoredWatchItem {
  code: string;
  name?: string;
}

/** 预置默认热门个股（首次使用或存储为空时生效） */
export const DEFAULT_WATCHLIST: { code: string; name: string }[] = [
  { code: 'sh600519', name: '贵州茅台' },
  { code: 'sz000001', name: '平安银行' },
  { code: 'us.AAPL', name: '苹果' },
  { code: 'us.TSLA', name: '特斯拉' },
  { code: 'us.NVDA', name: '英伟达' },
  { code: 'sz002594', name: '比亚迪' },
];

function getStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

/** 把存储项规整为 IndexMeta（始终从 code 重新推导 apiSymbol / market / type） */
export function normalizeWatchItem(item: StoredWatchItem): IndexMeta | null {
  if (!item || typeof item.code !== 'string') return null;
  return stockMetaFromCode(item.code, item.name);
}

/** 默认自选股列表（IndexMeta 形式） */
export function defaultWatchlist(): IndexMeta[] {
  return DEFAULT_WATCHLIST.map((item) => stockMetaFromCode(item.code, item.name)).filter(
    (item): item is IndexMeta => item !== null,
  );
}

/** 读取自选股：无存储时返回默认列表；存储为非法 JSON 时回退默认 */
export function loadWatchlist(): IndexMeta[] {
  const storage = getStorage();
  if (!storage) return defaultWatchlist();
  let raw: string | null = null;
  try {
    raw = storage.getItem(WATCHLIST_STORAGE_KEY);
  } catch {
    return defaultWatchlist();
  }
  if (raw === null) return defaultWatchlist();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return defaultWatchlist();
    const list = parsed
      .map((item) => normalizeWatchItem(item as StoredWatchItem))
      .filter((item): item is IndexMeta => item !== null);
    return list;
  } catch {
    return defaultWatchlist();
  }
}

/** 写入自选股（仅持久化 code + name） */
export function saveWatchlist(list: IndexMeta[]): void {
  const storage = getStorage();
  if (!storage) return;
  const payload: StoredWatchItem[] = list.map((item) => ({ code: item.code, name: item.name }));
  try {
    storage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // 存储不可用（隐私模式/配额满）时忽略，不影响当前会话
  }
}

export interface AddWatchResult {
  list: IndexMeta[];
  added?: IndexMeta;
  error?: string;
}

/** 解析用户输入并加入自选股（自动识别 A股/美股、去重） */
export function addToWatchlist(list: IndexMeta[], rawInput: string): AddWatchResult {
  const parsed = parseStockInput(rawInput);
  if (!parsed) {
    return { list, error: `无法识别的股票代码：${rawInput.trim() || '（空）'}（示例：600519 / AAPL）` };
  }
  const { info, name } = parsed;
  const exists = list.find((item) => item.code === info.code);
  if (exists) {
    return { list, error: `${exists.name}（${exists.code}）已在自选股中` };
  }
  const meta: IndexMeta = {
    code: info.code,
    name: name || (info.market === 'CN' ? info.ticker : info.ticker.toUpperCase()),
    shortName: info.ticker.toUpperCase(),
    market: info.market,
    currency: info.currency,
    basePrice: 20,
    description: info.market === 'CN' ? 'A股个股' : '美股个股',
    type: 'stock',
    apiSymbol: info.apiSymbol,
  };
  return { list: [...list, meta], added: meta };
}

/** 从自选股移除 */
export function removeFromWatchlist(list: IndexMeta[], code: string): IndexMeta[] {
  return list.filter((item) => item.code !== code);
}
