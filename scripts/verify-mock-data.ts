import { MockDataSource } from '../src/data/MockDataSource';

async function main(): Promise<void> {
  const ds = new MockDataSource();
  const indices = await ds.listIndices();
  const errors: string[] = [];

  if (indices.length < 8) {
    errors.push(`指数数量不足: ${indices.length} < 8`);
  }

  const markets = new Set(indices.map((i) => i.market));
  for (const required of ['CN', 'HK', 'US']) {
    if (!markets.has(required as never)) errors.push(`缺少市场: ${required}`);
  }

  let totalBars = 0;
  for (const meta of indices) {
    const kline = await ds.getKLine(meta.code, { limit: 250 });
    if (kline.length < 250) {
      errors.push(`${meta.code} 日K数量不足: ${kline.length} < 250`);
    }
    totalBars += kline.length;
    for (let i = 0; i < kline.length; i += 1) {
      const k = kline[i];
      if (!(k.high >= Math.max(k.open, k.close) && k.low <= Math.min(k.open, k.close))) {
        errors.push(`${meta.code} ${k.date} OHLC 关系非法`);
        break;
      }
      if (i > 0 && k.date <= kline[i - 1].date) {
        errors.push(`${meta.code} 日期非升序: ${kline[i - 1].date} -> ${k.date}`);
        break;
      }
    }
    const quote = await ds.getLatestQuote(meta.code);
    if (!quote || quote.price !== kline[kline.length - 1].close) {
      errors.push(`${meta.code} 最新行情与最后一根K线不一致`);
    }
    const last = kline[kline.length - 1];
    console.log(
      `${meta.market.padEnd(2)} ${meta.code.padEnd(12)} ${meta.name.padEnd(10)} bars=${kline.length} last=${last.date} close=${last.close}`,
    );
  }

  // 确定性检查：同一代码两次生成应完全一致
  const a = await new MockDataSource().getKLine('000001.SH', { limit: 250 });
  const b = await ds.getKLine('000001.SH', { limit: 250 });
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    errors.push('MockDataSource 输出不确定（两次结果不同）');
  }

  console.log(`\n指数数量: ${indices.length}, 市场: ${[...markets].join(',')}, K线总数(每指数250): ${totalBars}`);
  if (errors.length > 0) {
    console.error('FAIL:\n' + errors.join('\n'));
    process.exit(1);
  }
  console.log('PASS: MockDataSource 验收通过');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
