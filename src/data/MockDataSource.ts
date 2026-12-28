import type { IDataSource, IndexMeta, KLine, KLineQueryOptions, Quote } from '../types';
import { INDEX_CATALOG, INDEX_CATALOG_MAP } from './indexCatalog';
import { generateMockKLine } from './mockGenerator';
import { stockMetaFromCode } from './stockSymbol';

const DEFAULT_KLINE_COUNT = 320;

/**
 * 模拟数据源：按指数代码确定性生成多市场日 K 线。
 * 后续接入真实数据源时，只需实现 IDataSource 并在 data/index.ts 切换导出。
 */
export class MockDataSource implements IDataSource {
  readonly id = 'mock';
  readonly name = '模拟数据源 (Mock)';
  readonly kind = 'mock' as const;

  private readonly catalog: IndexMeta[];
  private readonly cache = new Map<string, KLine[]>();

  constructor(catalog: IndexMeta[] = INDEX_CATALOG) {
    this.catalog = catalog;
  }

  async listIndices(): Promise<IndexMeta[]> {
    return this.catalog.map((item) => ({ ...item }));
  }

  async getIndexMeta(code: string): Promise<IndexMeta | null> {
    const meta = INDEX_CATALOG_MAP[code];
    if (meta) return { ...meta };
    // 个股代码（sh600519 / sz000001 / us.AAPL）：Mock 降级时同样可生成确定性 K 线
    return stockMetaFromCode(code);
  }

  async getKLine(code: string, options: KLineQueryOptions = {}): Promise<KLine[]> {
    const meta = await this.getIndexMeta(code);
    if (!meta) {
      throw new Error(`[MockDataSource] 未知指数代码: ${code}`);
    }
    let full = this.cache.get(code);
    if (!full) {
      full = generateMockKLine(meta, { count: DEFAULT_KLINE_COUNT });
      this.cache.set(code, full);
    }
    let rows = full;
    if (options.startDate) {
      rows = rows.filter((row) => row.date >= options.startDate!);
    }
    if (options.endDate) {
      rows = rows.filter((row) => row.date <= options.endDate!);
    }
    const limit = options.limit ?? 250;
    if (limit > 0 && rows.length > limit) {
      rows = rows.slice(rows.length - limit);
    }
    return rows.map((row) => ({ ...row }));
  }

  async getLatestQuote(code: string): Promise<Quote | null> {
    const meta = await this.getIndexMeta(code);
    if (!meta) return null;
    const kline = await this.getKLine(code, { limit: 2 });
    if (kline.length === 0) return null;
    const last = kline[kline.length - 1];
    const prevClose = kline.length > 1 ? kline[kline.length - 2].close : last.open;
    return {
      code,
      name: meta.name,
      price: last.close,
      change: Number((last.close - prevClose).toFixed(2)),
      changePct: Number((((last.close - prevClose) / prevClose) * 100).toFixed(2)),
      open: last.open,
      high: last.high,
      low: last.low,
      prevClose,
      volume: last.volume,
      timestamp: new Date().toISOString(),
    };
  }
}
