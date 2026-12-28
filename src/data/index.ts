import type { IDataSource } from '../types';
import { MockDataSource } from './MockDataSource';
import { TencentDataSource } from './TencentDataSource';

export { MockDataSource } from './MockDataSource';
export {
  TencentDataSource,
  TENCENT_SYMBOLS,
  YAHOO_SYMBOLS,
  parseTencentKLine,
  parseTencentQuote,
  parseYahooChart,
  resolveTencentSymbol,
} from './TencentDataSource';
export type { TencentDataSourceOptions, TencentSymbolInfo } from './TencentDataSource';
export { INDEX_CATALOG, INDEX_CATALOG_MAP } from './indexCatalog';
export { generateMockKLine } from './mockGenerator';
export {
  parseStockCode,
  parseStockInput,
  stockMetaFromCode,
  stockMetaFromSymbol,
} from './stockSymbol';
export type { StockSymbolInfo, ParsedStockInput } from './stockSymbol';

/** 数据源模式：'mock' | 'real'（通过 VITE_DATA_SOURCE 配置，默认 real） */
export type DataSourceMode = 'mock' | 'real';

/** 读取 VITE_DATA_SOURCE（兼容 Vite 浏览器环境与 Node/tsx） */
export function resolveDataSourceMode(raw?: string): DataSourceMode {
  const envValue =
    raw ??
    (typeof import.meta !== 'undefined' && (import.meta as { env?: Record<string, string> }).env
      ? (import.meta as { env?: Record<string, string> }).env?.VITE_DATA_SOURCE
      : undefined);
  return String(envValue ?? '').toLowerCase() === 'mock' ? 'mock' : 'real';
}

/** 按模式创建数据源；real 模式内置 MockDataSource 自动降级（网络失败/空响应不抛异常） */
export function createDataSource(mode: DataSourceMode = resolveDataSourceMode()): IDataSource {
  const mock = new MockDataSource();
  if (mode === 'mock') return mock;
  return new TencentDataSource({ fallback: mock });
}

/** 当前默认数据源：腾讯 gtimg 真实行情（带 Mock 降级），VITE_DATA_SOURCE=mock 可切换纯模拟 */
export const dataSource: IDataSource = createDataSource();
