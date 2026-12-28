import { useEffect, useRef, useState } from 'react';
import { changeToneClass, formatPct, formatPrice, formatSigned } from '../utils/format';

interface RealtimeTickerProps {
  price: number | null | undefined;
  changePct?: number | null;
  change?: number | null;
  /** 价格小数位，默认 2 */
  digits?: number;
  /** 是否显示涨跌额（如 +12.30），默认 false */
  showChange?: boolean;
  /** 是否垂直排列（价格在上、涨跌幅在下），默认 true */
  stacked?: boolean;
  /** 价格字号 class，默认 text-sm */
  priceClassName?: string;
  /** 涨跌幅字号 class，默认 text-[11px] */
  pctClassName?: string;
  /** 价格颜色是否跟随涨跌（默认 true；false 时用 priceClassName 自带颜色） */
  colorByChange?: boolean;
}

/**
 * 实时价格跳动展示：
 * - 价格变化时短暂闪烁（涨红 / 跌绿）
 * - 涨红跌绿配色沿用项目 text-up / text-down
 */
export default function RealtimeTicker({
  price,
  changePct,
  change,
  digits = 2,
  showChange = false,
  stacked = true,
  priceClassName = 'text-sm',
  pctClassName = 'text-[11px]',
  colorByChange = true,
}: RealtimeTickerProps) {
  const prevPriceRef = useRef<number | null>(null);
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);
  const [flashKey, setFlashKey] = useState(0);

  useEffect(() => {
    const prev = prevPriceRef.current;
    const cur = typeof price === 'number' && Number.isFinite(price) ? price : null;
    if (cur === null) return;
    if (prev !== null && cur !== prev) {
      setFlash(cur > prev ? 'up' : 'down');
      setFlashKey((k) => k + 1);
    }
    prevPriceRef.current = cur;
  }, [price]);

  useEffect(() => {
    if (!flash) return undefined;
    const timer = setTimeout(() => setFlash(null), 700);
    return () => clearTimeout(timer);
  }, [flash, flashKey]);

  const hasPrice = typeof price === 'number' && Number.isFinite(price);
  const tone = changeToneClass(changePct ?? change);
  const flashClass = flash ? (flash === 'up' ? 'price-flash-up' : 'price-flash-down') : '';

  const priceEl = (
    <span
      key={flashKey}
      data-testid="realtime-price"
      className={`inline-block rounded px-0.5 font-mono tabular-nums ${priceClassName} ${
        colorByChange ? tone : 'text-slate-100'
      } ${flashClass}`}
    >
      {hasPrice ? formatPrice(price, digits) : '--'}
    </span>
  );

  const pctEl = (
    <span
      data-testid="realtime-pct"
      className={`font-mono tabular-nums ${pctClassName} ${tone}`}
    >
      {changePct !== null && changePct !== undefined ? formatPct(changePct) : '--'}
    </span>
  );

  const changeEl =
    showChange && change !== null && change !== undefined ? (
      <span className={`font-mono tabular-nums ${pctClassName} ${tone}`}>
        {formatSigned(change)}
      </span>
    ) : null;

  if (stacked) {
    return (
      <span className="inline-flex flex-col items-end leading-tight">
        {priceEl}
        <span className="flex items-baseline gap-1">
          {changeEl}
          {pctEl}
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-baseline gap-2">
      {priceEl}
      {changeEl}
      {pctEl}
    </span>
  );
}
