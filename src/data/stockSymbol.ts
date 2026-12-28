import type { IndexMeta, Market } from '../types';

/** 个股符号解析结果（code 即 apiSymbol，如 sh600519 / sz000001 / us.AAPL） */
export interface StockSymbolInfo {
  code: string;
  apiSymbol: string;
  market: Market;
  currency: 'CNY' | 'USD';
  /** 腾讯端点：A股 fqkline / 美股 usfqkline */
  endpoint: 'fqkline' | 'usfqkline';
  /** 纯代码（A股 6 位数字，美股 ticker） */
  ticker: string;
}

export interface ParsedStockInput {
  info: StockSymbolInfo;
  /** 用户输入中附带的名称（如「600519 贵州茅台」中的 贵州茅台），可空 */
  name?: string;
}

function cnPrefixFor(code6: string): 'sh' | 'sz' | null {
  if (code6.startsWith('6')) return 'sh';
  if (code6.startsWith('0') || code6.startsWith('3')) return 'sz';
  return null;
}

function makeCnInfo(prefix: 'sh' | 'sz', code6: string): StockSymbolInfo {
  const apiSymbol = `${prefix}${code6}`;
  return {
    code: apiSymbol,
    apiSymbol,
    market: 'CN',
    currency: 'CNY',
    endpoint: 'fqkline',
    ticker: code6,
  };
}

function makeUsInfo(tickerRaw: string): StockSymbolInfo | null {
  const ticker = tickerRaw.toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,9}$/.test(ticker)) return null;
  const apiSymbol = `us.${ticker}`;
  return {
    code: apiSymbol,
    apiSymbol,
    market: 'US',
    currency: 'USD',
    endpoint: 'usfqkline',
    ticker,
  };
}

/**
 * 解析单个股票代码 token：
 * - A股：6 位数字，6 开头 → sh（如 600519 → sh600519），0/3 开头 → sz（如 000001 → sz000001）
 *   也接受显式前缀/后缀：sh600519 / sz000001 / 600519.SH / 000001.SZ（前缀需与代码首位一致）
 * - 美股：字母 ticker → us.+ticker（如 AAPL → us.AAPL），也接受 us.AAPL / AAPL.US
 * - 指数代码（000001.SH / N225.JP 等）不会被误判为个股，返回 null
 */
export function parseStockCode(raw: string): StockSymbolInfo | null {
  const token = raw.trim();
  if (!token) return null;

  // A股 6 位数字（可带 sh/sz 前后缀）
  const cn = /^(?:(sh|sz)[.:]?)?(\d{6})(?:\.(sh|sz))?$/i.exec(token);
  if (cn) {
    const code6 = cn[2];
    const auto = cnPrefixFor(code6);
    if (!auto) return null;
    const explicit = (cn[1] || cn[3] || '').toLowerCase() as '' | 'sh' | 'sz';
    // 显式前缀/后缀必须与代码首位推导出的交易所一致（避免 000001.SH 这类指数代码被误判）
    if (explicit && explicit !== auto) return null;
    return makeCnInfo(auto, code6);
  }

  // 美股：us.AAPL / US:AAPL
  const usPrefixed = /^us[.:]([A-Za-z][A-Za-z0-9.-]{0,9})$/i.exec(token);
  if (usPrefixed) return makeUsInfo(usPrefixed[1]);

  // 美股：AAPL.US
  const usSuffixed = /^([A-Za-z][A-Za-z0-9.-]{0,9})\.US$/i.exec(token);
  if (usSuffixed) return makeUsInfo(usSuffixed[1]);

  // 美股：裸 ticker（AAPL / TSLA），不允许带点，避免 N225.JP 这类指数代码被误判
  if (/^[A-Za-z][A-Za-z0-9]{0,5}$/.test(token)) return makeUsInfo(token);

  return null;
}

/** 解析用户输入（支持「代码」或「代码 + 名称」，如 600519 / AAPL / 600519 贵州茅台 / 贵州茅台 600519） */
export function parseStockInput(raw: string): ParsedStockInput | null {
  const text = raw.trim();
  if (!text) return null;
  const tokens = text.split(/\s+/);
  for (let i = 0; i < tokens.length; i += 1) {
    const info = parseStockCode(tokens[i]);
    if (!info) continue;
    const name = tokens.filter((_, idx) => idx !== i).join(' ').trim();
    return { info, name: name || undefined };
  }
  return null;
}

/** 由 apiSymbol（如 sh600519 / us.AAPL）构造个股元信息；非法代码返回 null */
export function stockMetaFromCode(code: string, name?: string): IndexMeta | null {
  const info = parseStockCode(code);
  if (!info) return null;
  return stockMetaFromSymbol(info, name);
}

/** 由解析结果构造 IndexMeta（type='stock'，basePrice 用于 Mock 降级时的确定性起点） */
export function stockMetaFromSymbol(info: StockSymbolInfo, name?: string): IndexMeta {
  const fallbackName = info.market === 'CN' ? info.ticker : info.ticker.toUpperCase();
  let hash = 0;
  for (let i = 0; i < info.code.length; i += 1) {
    hash = (hash * 31 + info.code.charCodeAt(i)) >>> 0;
  }
  return {
    code: info.code,
    name: name?.trim() || fallbackName,
    shortName: info.ticker.toUpperCase(),
    market: info.market,
    currency: info.currency,
    basePrice: 20 + (hash % 280),
    description: info.market === 'CN' ? 'A股个股' : '美股个股',
    type: 'stock',
    apiSymbol: info.apiSymbol,
  };
}
