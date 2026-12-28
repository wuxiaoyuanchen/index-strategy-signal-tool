import type { IndexMeta, KLine, KLineQueryOptions, Quote } from './market';

/** 数据源抽象：MockDataSource 与未来的真实数据源均实现该接口 */
export interface IDataSource {
  /** 数据源唯一标识 */
  readonly id: string;
  readonly name: string;
  readonly kind: 'mock' | 'real';
  /** 列出可提供的指数 */
  listIndices(): Promise<IndexMeta[]>;
  /** 获取单个指数元信息 */
  getIndexMeta(code: string): Promise<IndexMeta | null>;
  /** 获取日 K 线，默认最近 250 根，按日期升序 */
  getKLine(code: string, options?: KLineQueryOptions): Promise<KLine[]>;
  /** 获取最新行情快照 */
  getLatestQuote(code: string): Promise<Quote | null>;
}
