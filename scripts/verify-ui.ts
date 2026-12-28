/**
 * UI 层纯逻辑验收脚本（不依赖 DOM / 浏览器）：
 * - 市场筛选与格式化工具
 * - 信号聚合（综合信号方向/置信度/风险等级）
 * - 策略 UI 配置：默认配置、启用/禁用、参数夹紧与实时重算
 * - 图表配置生成（K 线 + 成交量 + MA/BOLL/MACD/RSI/KDJ 叠加）
 */
import { MockDataSource } from '../src/data/MockDataSource';
import { INDEX_CATALOG } from '../src/data/indexCatalog';
import {
  strategyRegistry,
  type IConfigurableStrategy,
} from '../src/strategies';
import type { StrategyEvaluation } from '../src/types';
import {
  MARKET_FILTERS,
  formatPct,
  formatPrice,
  formatSigned,
  formatVolume,
  changeToneClass,
} from '../src/utils/format';
import {
  aggregateSignals,
  maxRiskLevel,
} from '../src/utils/signalAggregator';
import {
  clampParamValue,
  createDefaultStrategyConfigs,
  evaluateStrategies,
} from '../src/utils/evaluate';
import {
  buildChartOption,
  buildOverlayData,
  OVERLAY_OPTIONS,
  type OverlayKey,
} from '../src/utils/chartOptions';
import { DIRECTION_STYLE, RISK_STYLE } from '../src/utils/signalStyle';

const errors: string[] = [];
function check(cond: boolean, msg: string): void {
  if (!cond) errors.push(msg);
}

// ---------- 1. 市场筛选器与格式化 ----------
{
  check(MARKET_FILTERS.length === 5, '市场筛选器应包含 5 项（全部/A股/港股/美股/日本）');
  check(
    MARKET_FILTERS.map((m) => m.key).join(',') === 'ALL,CN,HK,US,JP',
    '市场筛选器 key 顺序应为 ALL,CN,HK,US,JP',
  );
  for (const market of ['CN', 'HK', 'US', 'JP'] as const) {
    const list = INDEX_CATALOG.filter((item) => item.market === market);
    check(list.length > 0, `市场 ${market} 应有指数`);
  }
  check(INDEX_CATALOG.length === 10, '指数目录应为 10 个指数');
  const allCount = INDEX_CATALOG.length;
  const cnCount = INDEX_CATALOG.filter((i) => i.market === 'CN').length;
  check(cnCount === 4, `A股应有 4 个指数，实际 ${cnCount}`);
  check(
    INDEX_CATALOG.filter((i) => i.market === 'HK').length === 2 &&
      INDEX_CATALOG.filter((i) => i.market === 'US').length === 3 &&
      INDEX_CATALOG.filter((i) => i.market === 'JP').length === 1,
    '港股/美股/日本指数数量应为 2/3/1',
  );
  check(allCount === 10, 'ALL 市场指数总数应为 10');

  check(formatPrice(3050.123) === '3,050.12', 'formatPrice 应千分位两位小数');
  check(formatSigned(12.3) === '+12.30' && formatSigned(-12.3) === '-12.30', 'formatSigned 符号错误');
  check(formatPct(1.5) === '+1.50%' && formatPct(-0.5) === '-0.50%', 'formatPct 错误');
  check(formatVolume(123456789) === '1.23亿', 'formatVolume 亿级格式错误');
  check(formatVolume(12345) === '1.23万', 'formatVolume 万级格式错误');
  check(formatPrice(null) === '--' && formatPct(undefined) === '--', '空值应显示 --');
  check(changeToneClass(1) === 'text-up' && changeToneClass(-1) === 'text-down', '涨跌配色应红涨绿跌');
  check(changeToneClass(0) === 'text-slate-400', '平盘应为中性色');
}

// ---------- 2. 信号样式（方向色 / 风险等级色） ----------
{
  check(DIRECTION_STYLE.BUY.dotClass.includes('emerald'), 'BUY 状态色应为绿色');
  check(DIRECTION_STYLE.SELL.dotClass.includes('rose'), 'SELL 状态色应为红色');
  check(DIRECTION_STYLE.HOLD.dotClass.includes('slate'), 'HOLD 状态色应为灰色');
  check(RISK_STYLE.low.bars === 1 && RISK_STYLE.medium.bars === 2 && RISK_STYLE.high.bars === 3, '风险等级应可视化 1/2/3 格');
  check(
    new Set([RISK_STYLE.low.badgeClass, RISK_STYLE.medium.badgeClass, RISK_STYLE.high.badgeClass]).size === 3,
    '三档风险样式应互不相同',
  );
}

// ---------- 3. 信号聚合算法 ----------
{
  const empty = aggregateSignals([]);
  check(empty.direction === 'HOLD' && empty.confidence === 0 && empty.total === 0, '空评估应回退 HOLD/0');
  check(empty.riskNotes.length === 1, '空评估应有提示');

  const mk = (direction: 'BUY' | 'SELL' | 'HOLD', confidence: number, risk: 'low' | 'medium' | 'high', key: string): StrategyEvaluation => ({
    strategyKey: key,
    code: 'TEST',
    score: direction === 'BUY' ? confidence : direction === 'SELL' ? -confidence : 0,
    signal: {
      id: `${key}:TEST:2025-01-01:${direction}`,
      code: 'TEST',
      name: '测试',
      strategyKey: key,
      strategyName: key,
      direction,
      strength: confidence >= 80 ? 'strong' : confidence >= 60 ? 'medium' : 'weak',
      confidence,
      date: '2025-01-01',
      price: 100,
      reason: 'r',
      evidence: ['e'],
      riskLevel: risk,
      riskNotes: [`note-${key}`],
    },
  });

  // 两买一卖 → BUY
  const bullish = aggregateSignals([
    mk('BUY', 80, 'low', 'A'),
    mk('BUY', 70, 'medium', 'B'),
    mk('SELL', 60, 'low', 'C'),
  ]);
  check(bullish.direction === 'BUY', `2买1卖应聚合为 BUY，实际 ${bullish.direction}`);
  check(bullish.buyCount === 2 && bullish.sellCount === 1 && bullish.holdCount === 0, '方向计数错误');
  check(bullish.score === Math.round((80 + 70 - 60) / 3), '综合评分应为平均分');
  check(bullish.confidence > 0 && bullish.confidence <= 100, '置信度应在 0-100');
  check(bullish.riskLevel === 'medium', '风险等级应取最高（medium）');
  check(bullish.riskNotes.length === 3, '风险提示应合并去重');
  check(bullish.dominant?.strategyKey === 'A', '主导信号应为评分绝对值最大者');

  // 全 HOLD → HOLD
  const neutral = aggregateSignals([mk('HOLD', 45, 'low', 'A'), mk('HOLD', 40, 'low', 'B')]);
  check(neutral.direction === 'HOLD', '全 HOLD 应聚合为 HOLD');
  check(neutral.score === 0, '全 HOLD 评分应为 0');

  // 两卖一买 → SELL
  const bearish = aggregateSignals([
    mk('SELL', 85, 'high', 'A'),
    mk('SELL', 70, 'medium', 'B'),
    mk('BUY', 60, 'low', 'C'),
  ]);
  check(bearish.direction === 'SELL', '2卖1买应聚合为 SELL');
  check(bearish.riskLevel === 'high', '含高风险策略时综合风险应为 high');

  check(maxRiskLevel(['low', 'medium', 'low']) === 'medium', 'maxRiskLevel 取最高');
  check(maxRiskLevel([]) === 'medium', 'maxRiskLevel 空数组应回退 medium');
}

// ---------- 4. 策略 UI 配置：默认 / 禁用 / 参数夹紧 / 实时重算 ----------
{
  const strategies = strategyRegistry.list() as IConfigurableStrategy[];
  check(strategies.length === 3, '应加载 3 个策略供 UI 配置');

  const defaults = createDefaultStrategyConfigs();
  check(Object.keys(defaults).length === 3, '默认配置应覆盖 3 个策略');
  for (const s of strategies) {
    check(defaults[s.key]?.enabled === true, `策略 ${s.key} 默认应启用`);
    check(
      JSON.stringify(defaults[s.key]?.params) === JSON.stringify(s.defaultParams),
      `策略 ${s.key} 默认参数应与 defaultParams 一致`,
    );
  }

  const ds = new MockDataSource();
  const meta = (await ds.listIndices())[0];
  const kline = await ds.getKLine(meta.code, { limit: 250 });

  const evalsAll = evaluateStrategies(meta, kline, defaults);
  check(evalsAll.length === 3, `默认配置应评估 3 个策略，实际 ${evalsAll.length}`);
  for (const ev of evalsAll) {
    check(ev.code === meta.code, '评估结果 code 应为当前指数');
    check(['BUY', 'SELL', 'HOLD'].includes(ev.signal.direction), '信号方向非法');
    check(ev.signal.riskLevel === 'low' || ev.signal.riskLevel === 'medium' || ev.signal.riskLevel === 'high', '风险等级非法');
  }

  // 禁用全部 → 空结果
  const disabledAll = Object.fromEntries(
    Object.entries(defaults).map(([key, cfg]) => [key, { ...cfg, enabled: false }]),
  );
  check(evaluateStrategies(meta, kline, disabledAll).length === 0, '禁用全部策略后应无评估结果');

  // 只启用一个策略 → 仅返回该策略
  const onlyMa = Object.fromEntries(
    Object.entries(defaults).map(([key, cfg]) => [key, { ...cfg, enabled: key === 'MA_CROSS' }]),
  );
  const evalsOnly = evaluateStrategies(meta, kline, onlyMa);
  check(evalsOnly.length === 1 && evalsOnly[0].strategyKey === 'MA_CROSS', '仅启用 MA_CROSS 时应只返回该策略');

  // 参数变化实时影响结果（自定义 MA 参数后信号可能不同）
  const maStrategy = strategies.find((s) => s.key === 'MA_CROSS')!;
  const spec = maStrategy.paramSpecs.find((p) => p.key === 'shortPeriod')!;
  check(clampParamValue(spec, 0) === spec.min, '参数低于 min 应被夹紧');
  check(clampParamValue(spec, 9999) === spec.max, '参数高于 max 应被夹紧');
  check(clampParamValue(spec, 5.7) === 6, 'integer 参数应取整');

  const customConfig = {
    ...defaults,
    MA_CROSS: { enabled: true, params: { shortPeriod: 3, longPeriod: 10 } },
  };
  const evalsCustom = evaluateStrategies(meta, kline, customConfig);
  const maCustom = evalsCustom.find((e) => e.strategyKey === 'MA_CROSS');
  check(!!maCustom, '自定义参数后 MA_CROSS 仍应输出信号');
  check(
    maCustom?.signal.evidence.some((line) => line.includes('MA3')) === true,
    '自定义参数应体现在信号 evidence 中（MA3）',
  );
}

// ---------- 5. 图表配置：K 线 + 指标叠加 ----------
{
  const ds = new MockDataSource();
  const meta = (await ds.listIndices())[0];
  const kline = await ds.getKLine(meta.code, { limit: 120 });
  check(kline.length === 120, '图表测试 K 线应为 120 根');

  check(OVERLAY_OPTIONS.length === 5, '应支持 5 种指标叠加（MA/BOLL/MACD/RSI/KDJ）');
  check(
    OVERLAY_OPTIONS.filter((o) => o.pane === 'main').map((o) => o.key).join(',') === 'MA,BOLL',
    '主图叠加应为 MA/BOLL',
  );
  check(
    OVERLAY_OPTIONS.filter((o) => o.pane === 'sub').map((o) => o.key).join(',') === 'MACD,RSI,KDJ',
    '副图叠加应为 MACD/RSI/KDJ',
  );

  // 逐个叠加验证
  for (const key of ['MA', 'BOLL', 'MACD', 'RSI', 'KDJ'] as OverlayKey[]) {
    const overlay = buildOverlayData(kline, [key]);
    check(!!overlay[key], `buildOverlayData 应生成 ${key} 数据`);
    const option = buildChartOption(kline, overlay, [key]);
    const series = (option.series ?? []) as Array<{ name?: string; type?: string }>;
    check(series.some((s) => s.type === 'candlestick'), `${key}: 配置应包含蜡烛图`);
    check(series.some((s) => s.type === 'bar' && s.name === '成交量'), `${key}: 配置应包含成交量`);
    check(series.some((s) => s.type === 'line'), `${key}: 配置应包含指标折线`);
    const grids = option.grid as unknown[];
    const expectedGrids = key === 'MA' || key === 'BOLL' ? 2 : 3;
    check(Array.isArray(grids) && grids.length === expectedGrids, `${key}: 网格数量应为 ${expectedGrids}，实际 ${Array.isArray(grids) ? grids.length : 'N/A'}`);
  }

  // MA 三条线
  {
    const overlay = buildOverlayData(kline, ['MA']);
    check(overlay.MA?.ma5.length === 120 && overlay.MA?.ma20.length === 120 && overlay.MA?.ma60.length === 120, 'MA 序列长度应与 K 线一致');
    const option = buildChartOption(kline, overlay, ['MA']);
    const series = (option.series ?? []) as Array<{ name?: string }>;
    for (const name of ['MA5', 'MA20', 'MA60']) {
      check(series.some((s) => s.name === name), `MA 叠加应包含 ${name}`);
    }
  }

  // 多副图叠加：MACD + RSI + KDJ → 5 个网格
  {
    const overlays: OverlayKey[] = ['MA', 'BOLL', 'MACD', 'RSI', 'KDJ'];
    const overlay = buildOverlayData(kline, overlays);
    const option = buildChartOption(kline, overlay, overlays);
    const grids = option.grid as unknown[];
    check(grids.length === 5, `全部叠加应有 5 个网格（主图+量+3副图），实际 ${grids.length}`);
    const series = (option.series ?? []) as Array<{ name?: string }>;
    for (const name of ['K线', '成交量', 'MA5', 'BOLL 上轨', 'MACD 柱', 'DIF', 'DEA', 'RSI', 'K', 'D', 'J']) {
      check(series.some((s) => s.name === name), `全部叠加应包含系列 ${name}`);
    }
  }

  // 无叠加：仅主图 + 成交量
  {
    const overlay = buildOverlayData(kline, []);
    const option = buildChartOption(kline, overlay, []);
    const grids = option.grid as unknown[];
    check(grids.length === 2, '无叠加时应只有 2 个网格（主图+成交量）');
    const series = (option.series ?? []) as Array<{ name?: string }>;
    check(series.length === 2, '无叠加时 series 应只有 K 线和成交量');
  }

  // 空 K 线不抛错
  {
    const option = buildChartOption([], {}, []);
    check(Array.isArray(option.series), '空 K 线应能生成空配置而不抛错');
  }
}

// ---------- 6. 全指数端到端：每个指数都有综合信号与策略卡片 ----------
{
  const ds = new MockDataSource();
  const indices = await ds.listIndices();
  const configs = createDefaultStrategyConfigs();
  let buy = 0;
  let sell = 0;
  let hold = 0;
  for (const meta of indices) {
    const kline = await ds.getKLine(meta.code, { limit: 250 });
    const quote = await ds.getLatestQuote(meta.code);
    check(!!quote && quote.price > 0, `${meta.code} 应有最新行情`);
    const evaluations = evaluateStrategies(meta, kline, configs);
    check(evaluations.length === 3, `${meta.code} 应产出 3 个策略信号`);
    const composite = aggregateSignals(evaluations);
    check(composite.total === 3, `${meta.code} 综合信号应统计 3 个策略`);
    check(['BUY', 'SELL', 'HOLD'].includes(composite.direction), `${meta.code} 综合方向非法`);
    check(composite.confidence >= 0 && composite.confidence <= 100, `${meta.code} 综合置信度越界`);
    if (composite.direction === 'BUY') buy += 1;
    else if (composite.direction === 'SELL') sell += 1;
    else hold += 1;
    console.log(
      `${meta.code.padEnd(10)} ${meta.name.padEnd(10)} 综合=${composite.direction} conf=${composite.confidence} risk=${composite.riskLevel} | ${composite.summary}`,
    );
  }
  console.log(`\n市场综合信号分布：BUY ${buy} / SELL ${sell} / HOLD ${hold}（共 ${indices.length} 个指数）`);
}

if (errors.length > 0) {
  console.error('FAIL:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('PASS: UI 逻辑验收通过（市场筛选 / 信号聚合 / 策略配置 / ECharts 指标叠加）');
