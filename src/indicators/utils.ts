import type { IndicatorPoint, KLine } from '../types';

/** 将数值序列映射为 IndicatorPoint[]，null 表示该根 K 线尚无有效值 */
export function toIndicatorPoints(
  kline: KLine[],
  values: Array<number | null>,
): IndicatorPoint[] {
  return kline.map((bar, index) => ({
    date: bar.date,
    value: values[index] ?? null,
  }));
}

/** 取序列最后一个点的值，空序列返回 null */
export function lastPointValue(points: IndicatorPoint[] | undefined): number | null {
  if (!points || points.length === 0) return null;
  return points[points.length - 1].value;
}

/** 归一化整数参数：非法（非数字/NaN/小于 min）时回退默认值 */
export function normalizeInt(value: number | undefined, fallback: number, min = 1): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const intValue = Math.floor(value);
  return intValue >= min ? intValue : fallback;
}

/** 归一化正数参数：非法（非数字/NaN/小于等于 0）时回退默认值 */
export function normalizePositive(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return fallback;
  return value;
}

/** 从 params 对象中读取整数参数，缺失或非法时回退默认值 */
export function resolveIntParam(
  params: Record<string, number> | undefined,
  key: string,
  fallback: number,
  min = 1,
): number {
  return normalizeInt(params?.[key], fallback, min);
}

/** 从 params 对象中读取正数参数，缺失或非法时回退默认值 */
export function resolvePositiveParam(
  params: Record<string, number> | undefined,
  key: string,
  fallback: number,
): number {
  return normalizePositive(params?.[key], fallback);
}

