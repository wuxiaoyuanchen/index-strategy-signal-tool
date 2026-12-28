/** 支持的市场区域 */
export type Market = 'CN' | 'HK' | 'US' | 'JP';

/** 标的类型：指数 / 个股 */
export type SymbolType = 'index' | 'stock';

/** 指数/个股元信息（IndexMeta 为历史命名，现同时承载个股） */
export interface IndexMeta {
  /** 唯一代码，如 000001.SH / HSI.HK / SPX.US / sh600519 / us.AAPL */
  code: string;
  /** 中文名称，如 上证指数 */
  name: string;
  /** 英文/拼音简称 */
  shortName: string;
  market: Market;
  currency: 'CNY' | 'HKD' | 'USD' | 'JPY';
  /** 基准点位（模拟数据生成的起点参考） */
  basePrice: number;
  /** 每手/每点乘数等展示用说明，可空 */
  description?: string;
  /** 标的类型，默认 'index'（向后兼容，指数目录无需显式声明） */
  type?: SymbolType;
  /** 数据源符号，如 sh600519 / us.AAPL（个股必填，指数可选） */
  apiSymbol?: string;
}

/** 单根 K 线（日线，前复权语义） */
export interface KLine {
  /** 交易日，ISO 日期 YYYY-MM-DD */
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  /** 成交量（手/股，模拟值） */
  volume: number;
  /** 成交额（货币单位，模拟值） */
  amount: number;
  /** 涨跌幅百分比，相对前收 */
  changePct: number;
}

/** K 线查询参数 */
export interface KLineQueryOptions {
  /** 返回最近 N 根，默认 250 */
  limit?: number;
  /** 起始日期 YYYY-MM-DD（含） */
  startDate?: string;
  /** 结束日期 YYYY-MM-DD（含） */
  endDate?: string;
}

/** 实时/最新行情快照 */
export interface Quote {
  code: string;
  name: string;
  price: number;
  change: number;
  changePct: number;
  open: number;
  high: number;
  low: number;
  prevClose: number;
  volume: number;
  /** ISO 时间戳 */
  timestamp: string;
}
