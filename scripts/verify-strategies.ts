import type { KLine, StrategyContext, IndexMeta } from '../src/types';
import {
  StrategyRegistry,
  strategyRegistry,
  registerStrategy,
  getStrategy,
  scoreSignal,
  maCrossStrategy,
  macdRsiStrategy,
  bollingerBreakoutStrategy,
  MA_CROSS_KEY,
  MACD_RSI_KEY,
  BOLLINGER_BREAKOUT_KEY,
  MA_CROSS_PARAM_SPECS,
  MACD_RSI_PARAM_SPECS,
  BOLLINGER_BREAKOUT_PARAM_SPECS,
  defineStrategy,
  buildStrategyContext,
  listStrategies,
  builtinStrategies,
} from '../src/strategies';
import { MockDataSource } from '../src/data/MockDataSource';

function makeKLine(closes: number[]): KLine[] {
  return closes.map((close, i) => ({
    date: `2025-${String(Math.floor(i / 28) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
    open: close,
    high: close + 1,
    low: close - 1,
    close,
    volume: 1000,
    amount: 1000 * close,
    changePct: 0,
  }));
}

const errors: string[] = [];
function check(cond: boolean, msg: string): void {
  if (!cond) errors.push(msg);
}

const META: IndexMeta = {
  code: 'TEST.SH',
  name: '测试指数',
  shortName: 'TEST',
  market: 'CN',
  currency: 'CNY',
  basePrice: 100,
};

// ---------- 1. 注册表 ----------
{
  const registry = new StrategyRegistry();
  check(registry.length === 0, '新建注册表应为空');
  check(registry.list().length === 0, '新建注册表 list 应为空');

  registry.register(maCrossStrategy);
  check(registry.has(MA_CROSS_KEY), '注册后 has 应返回 true');
  check(registry.get(MA_CROSS_KEY) === maCrossStrategy, 'get 应返回已注册策略');
  check(registry.list().length === 1, 'list 长度应为 1');
  check(registry.keys().join(',') === MA_CROSS_KEY, 'keys 应包含 MA_CROSS');

  let threw = false;
  try {
    registry.register(maCrossStrategy);
  } catch {
    threw = true;
  }
  check(threw, '重复注册相同 key 应抛错');
  check(registry.length === 1, '重复注册失败后注册表长度不应变化');

  registry.registerMany([macdRsiStrategy, bollingerBreakoutStrategy]);
  check(registry.list().length === 3, 'registerMany 后应有 3 个策略');
  check(
    registry.list().map((s) => s.key).join(',') === `${MA_CROSS_KEY},${MACD_RSI_KEY},${BOLLINGER_BREAKOUT_KEY}`,
    'list 应按注册顺序返回 3 个内置策略',
  );

  check(registry.unregister(MACD_RSI_KEY) === true, 'unregister 应返回 true');
  check(registry.get(MACD_RSI_KEY) === undefined, 'unregister 后 get 应返回 undefined');
  check(registry.unregister(MACD_RSI_KEY) === false, '重复 unregister 应返回 false');

  let invalidThrew = false;
  try {
    registry.register({ key: '', name: 'bad', description: '', requiredIndicators: [], evaluate: () => null });
  } catch {
    invalidThrew = true;
  }
  check(invalidThrew, '空 key 策略应抛错');

  // 默认全局注册表应自动加载 3 个内置策略
  check(strategyRegistry.length === 3, `全局注册表应自动加载 3 个策略，实际 ${strategyRegistry.length}`);
  for (const key of [MA_CROSS_KEY, MACD_RSI_KEY, BOLLINGER_BREAKOUT_KEY]) {
    check(!!getStrategy(key), `全局注册表缺少策略: ${key}`);
  }
  check(listStrategies().length === 3, 'listStrategies 应返回 3 个策略');
  check(builtinStrategies.length === 3, 'builtinStrategies 应包含 3 个策略');

  // 函数式注册：新 key 可注册，重复 key 抛错
  const customKey = 'CUSTOM_TEST';
  const custom = defineStrategy({
    key: customKey,
    name: '自定义测试策略',
    description: '测试手动注册',
    requiredIndicators: [],
    paramSpecs: [{ key: 'threshold', label: '阈值', defaultValue: 5, min: 1 }],
    evaluate: () => null,
  });
  registerStrategy(custom);
  check(getStrategy(customKey)?.key === customKey, 'registerStrategy 应能手动注册外部策略');
  let customDupThrew = false;
  try {
    registerStrategy(custom);
  } catch {
    customDupThrew = true;
  }
  check(customDupThrew, 'registerStrategy 重复 key 应抛错');
  strategyRegistry.unregister(customKey);
  check(!strategyRegistry.has(customKey), '测试后应清理自定义策略');
}

// ---------- 2. 策略元信息与参数配置 ----------
{
  const all = [maCrossStrategy, macdRsiStrategy, bollingerBreakoutStrategy];
  for (const s of all) {
    check(typeof s.key === 'string' && s.key.length > 0, '策略 key 应非空');
    check(typeof s.name === 'string' && s.name.length > 0, '策略 name 应非空');
    check(typeof s.description === 'string' && s.description.length > 0, '策略 description 应非空');
    check(Array.isArray(s.requiredIndicators) && s.requiredIndicators.length > 0, '策略应声明 requiredIndicators');
    check(s.enabled === true, '策略默认应启用');
    check(typeof s.evaluate === 'function', '策略应实现 evaluate');
    check(Object.keys(s.defaultParams).length === s.paramSpecs.length, 'defaultParams 应覆盖全部参数声明');
    for (const spec of s.paramSpecs) {
      check(s.params[spec.key] === spec.defaultValue, `策略 ${s.key} 默认参数 ${spec.key} 应为 ${spec.defaultValue}`);
    }
  }
  check(MA_CROSS_PARAM_SPECS.length === 2, 'MA 交叉应有 2 个参数');
  check(MACD_RSI_PARAM_SPECS.length === 6, 'MACD+RSI 应有 6 个参数');
  check(BOLLINGER_BREAKOUT_PARAM_SPECS.length === 3, '布林带应有 3 个参数');

  // withParams 不修改原实例，非法值回退/夹紧
  const custom = maCrossStrategy.withParams({ shortPeriod: 3, longPeriod: 10 });
  check(custom.params.shortPeriod === 3 && custom.params.longPeriod === 10, 'withParams 应生效');
  check(maCrossStrategy.params.shortPeriod === 5 && maCrossStrategy.params.longPeriod === 20, 'withParams 不应修改原策略');
  const clamped = maCrossStrategy.withParams({ shortPeriod: 0, longPeriod: Number.NaN });
  check(clamped.params.shortPeriod === 1, '低于 min 的参数应夹紧到 min');
  check(clamped.params.longPeriod === 20, 'NaN 参数应回退默认值');

  // evaluate 第二参覆盖参数
  const kline = makeKLine(Array.from({ length: 30 }, (_, i) => 100 + Math.sin(i / 4) * 5));
  const a = maCrossStrategy.evaluate(kline, { shortPeriod: 5, longPeriod: 20 });
  const b = maCrossStrategy.evaluate(kline, { shortPeriod: 5, longPeriod: 20 });
  check(JSON.stringify(a) === JSON.stringify(b), '同输入同参数 evaluate 应确定性一致');
}

// ---------- 3. MA 交叉策略 ----------
{
  // 先跌后涨 → 末根 MA5 上穿 MA20（金叉）
  const downThenUp = [
    ...Array.from({ length: 20 }, (_, i) => 100 - i * 0.5),
    91, 93, 96, 100, 105,
  ];
  const golden = maCrossStrategy.evaluate(makeKLine(downThenUp));
  check(!!golden, 'MA 金叉应输出信号');
  if (golden) {
    check(golden.direction === 'BUY', `MA 金叉 direction 应为 BUY，实际 ${golden.direction}`);
    check(golden.strategyKey === MA_CROSS_KEY, 'MA 金叉 strategyKey 错误');
    check(golden.confidence >= 60 && golden.confidence <= 95, `MA 金叉 confidence 应在 [60,95]，实际 ${golden.confidence}`);
    check(['low', 'medium', 'high'].includes(golden.riskLevel), 'MA 金叉 riskLevel 非法');
    check(golden.evidence.length >= 2, 'MA 金叉应含指标证据');
    check(golden.reason.includes('金叉'), 'MA 金叉 reason 应说明金叉');
    check(golden.price === 105 && golden.date === makeKLine(downThenUp)[24].date, 'MA 金叉 price/date 应取末根');
    check(golden.id.includes(MA_CROSS_KEY) && golden.id.includes('BUY'), 'Signal.id 应含策略 key 与方向');
    check(['strong', 'medium', 'weak'].includes(golden.strength), 'Signal.strength 非法');
  }

  // 先涨后跌 → 末根 MA5 下穿 MA20（死叉）
  const upThenDown = [
    ...Array.from({ length: 20 }, (_, i) => 100 + i * 0.5),
    109, 107, 104, 100, 95,
  ];
  const death = maCrossStrategy.evaluate(makeKLine(upThenDown));
  check(!!death && death.direction === 'SELL', `MA 死叉应输出 SELL，实际 ${death?.direction}`);
  if (death) {
    check(death.reason.includes('死叉'), 'MA 死叉 reason 应说明死叉');
    check(death.confidence >= 60, 'MA 死叉 confidence 应 >= 60');
  }

  // 单边上涨但末根未交叉 → HOLD
  const monotonicUp = Array.from({ length: 40 }, (_, i) => 100 + i);
  const hold = maCrossStrategy.evaluate(makeKLine(monotonicUp));
  check(!!hold && hold.direction === 'HOLD', `MA 未交叉应输出 HOLD，实际 ${hold?.direction}`);
  if (hold) {
    check(hold.riskLevel === 'medium', 'MA 未交叉 riskLevel 应为 medium');
  }

  // 自定义参数：短 3 长 10 可产出有效信号（横盘后跳涨 → MA3 上穿 MA10）
  const flatThenSpike = makeKLine([...Array.from({ length: 20 }, () => 100), 110]);
  const customEval = maCrossStrategy.withParams({ shortPeriod: 3, longPeriod: 10 }).evaluate(flatThenSpike);
  check(!!customEval && customEval.direction === 'BUY', 'MA 自定义参数应能产出 BUY');

  // 数据不足 → null
  check(maCrossStrategy.evaluate(makeKLine([100, 101])) === null, 'MA 数据不足应返回 null');
  check(maCrossStrategy.evaluate([]) === null, 'MA 空 K 线应返回 null');
}

// ---------- 4. MACD + RSI 组合策略 ----------
{
  // 构造下跌后强劲反弹：MACD 金叉且 RSI 未超买
  const closes: number[] = [];
  for (let i = 0; i < 40; i += 1) closes.push(120 - i * 0.4);
  for (let i = 0; i < 6; i += 1) closes.push(104 + i * 0.8);
  const kline = makeKLine(closes);
  const rsiCheck = macdRsiStrategy.evaluate(kline);
  check(!!rsiCheck, 'MACD+RSI 应输出信号');
  if (rsiCheck) {
    check(
      ['BUY', 'SELL', 'HOLD'].includes(rsiCheck.direction),
      `MACD+RSI direction 非法: ${rsiCheck.direction}`,
    );
    check(rsiCheck.strategyKey === MACD_RSI_KEY, 'MACD+RSI strategyKey 错误');
    check(rsiCheck.evidence.some((e) => e.includes('DIF')), 'MACD+RSI evidence 应含 DIF');
    check(rsiCheck.evidence.some((e) => e.includes('RSI')), 'MACD+RSI evidence 应含 RSI');
    check(rsiCheck.confidence >= 35 && rsiCheck.confidence <= 92, `MACD+RSI confidence 越界: ${rsiCheck.confidence}`);
    check(['low', 'medium', 'high'].includes(rsiCheck.riskLevel), 'MACD+RSI riskLevel 非法');
    check(rsiCheck.riskNotes.length >= 1, 'MACD+RSI 应含风险提示');
  }

  // 精细构造金叉：下跌段后温和反弹，验证 BUY 且 RSI 未超买
  const baseWave = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 5) * 3);
  const goldenCloses = [...baseWave, 104, 105, 106, 107].slice(0, 31);
  const g = macdRsiStrategy.evaluate(makeKLine(goldenCloses));
  check(!!g, 'MACD+RSI 金叉构造应输出信号');
  if (g) {
    check(g.direction === 'BUY', `MACD+RSI 金叉应输出 BUY，实际 ${g.direction}`);
    check(g.evidence.length === 3, 'MACD+RSI evidence 应为 3 条');
  }

  // 死叉且 RSI 未超卖 → SELL
  const deathCloses = [...baseWave, 104, 105, 106, 107].slice(0, 47);
  const d = macdRsiStrategy.evaluate(makeKLine(deathCloses));
  check(!!d && d.direction === 'SELL', `MACD+RSI 死叉应输出 SELL，实际 ${d?.direction}`);

  // 超买时金叉不追多 → HOLD (high risk)
  const overboughtCloses = [...baseWave, 104, 105, 106, 107].slice(0, 61);
  const ob = macdRsiStrategy.evaluate(makeKLine(overboughtCloses));
  check(!!ob && ob.direction === 'HOLD', `MACD+RSI 超买金叉应 HOLD，实际 ${ob?.direction}`);
  if (ob) {
    check(ob.riskLevel === 'high', `超买 HOLD 的 riskLevel 应为 high，实际 ${ob.riskLevel}`);
  }

  // 自定义参数：超买阈值提高后，超买金叉转为 BUY
  const obCustom = macdRsiStrategy.withParams({ overbought: 95 }).evaluate(makeKLine(overboughtCloses));
  check(!!obCustom && obCustom.direction === 'BUY', '提高超买阈值后金叉应转为 BUY');

  // 数据不足 → null
  check(macdRsiStrategy.evaluate(makeKLine([100, 101])) === null, 'MACD+RSI 数据不足应返回 null');
  check(macdRsiStrategy.evaluate([]) === null, 'MACD+RSI 空 K 线应返回 null');
}

// ---------- 5. 布林带突破策略 ----------
{
  // 突破上轨 → SELL
  const breakUpper = [...Array.from({ length: 20 }, () => 100), 110];
  const upperSignal = bollingerBreakoutStrategy.evaluate(makeKLine(breakUpper));
  check(!!upperSignal, '布林带上轨突破应输出信号');
  if (upperSignal) {
    check(upperSignal.direction === 'SELL', `突破上轨 direction 应为 SELL，实际 ${upperSignal.direction}`);
    check(upperSignal.reason.includes('上轨'), '突破上轨 reason 应说明上轨');
    check(upperSignal.confidence >= 55 && upperSignal.confidence <= 95, '突破上轨 confidence 越界');
    check(upperSignal.riskLevel === 'high', '大幅突破上轨 riskLevel 应为 high');
  }

  // 跌破下轨 → BUY
  const breakLower = [...Array.from({ length: 20 }, () => 100), 90];
  const lowerSignal = bollingerBreakoutStrategy.evaluate(makeKLine(breakLower));
  check(!!lowerSignal && lowerSignal.direction === 'BUY', `跌破下轨 direction 应为 BUY，实际 ${lowerSignal?.direction}`);
  if (lowerSignal) {
    check(lowerSignal.reason.includes('下轨'), '跌破下轨 reason 应说明下轨');
  }

  // 贴近中轨 → HOLD (low risk)
  const nearMiddle = Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? 99.5 : 100.5));
  const midSignal = bollingerBreakoutStrategy.evaluate(makeKLine(nearMiddle));
  check(!!midSignal && midSignal.direction === 'HOLD', `贴近中轨 direction 应为 HOLD，实际 ${midSignal?.direction}`);
  if (midSignal) {
    check(midSignal.reason.includes('中轨'), '贴近中轨 reason 应说明中轨');
    check(midSignal.riskLevel === 'low', '贴近中轨 riskLevel 应为 low');
  }

  // 轨内未突破 → HOLD (medium risk)
  const insideBand = [...Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? 95 : 105)), 103];
  const insideSignal = bollingerBreakoutStrategy.evaluate(makeKLine(insideBand));
  check(!!insideSignal && insideSignal.direction === 'HOLD', `轨内未突破 direction 应为 HOLD，实际 ${insideSignal?.direction}`);
  if (insideSignal) {
    check(insideSignal.riskLevel === 'medium', '轨内未突破 riskLevel 应为 medium');
  }

  // 自定义参数：multiplier 放大到 5 后，原先突破上轨的信号回到轨内 → HOLD
  const customUpper = bollingerBreakoutStrategy.withParams({ multiplier: 5 }).evaluate(makeKLine(breakUpper));
  check(!!customUpper && customUpper.direction === 'HOLD', `布林带自定义参数应转为 HOLD，实际 ${customUpper?.direction}`);

  // 数据不足 → null
  check(bollingerBreakoutStrategy.evaluate(makeKLine([100, 101])) === null, '布林带数据不足应返回 null');
  check(bollingerBreakoutStrategy.evaluate([]) === null, '布林带空 K 线应返回 null');
}

// ---------- 6. StrategyContext 输入与 buildStrategyContext ----------
{
  const kline = makeKLine([...Array.from({ length: 20 }, () => 100), 110]);
  const ctx: StrategyContext = buildStrategyContext(META, kline, bollingerBreakoutStrategy.requiredIndicators);
  check(ctx.meta.code === META.code, 'buildStrategyContext 应注入 meta');
  check(ctx.kline.length === kline.length, 'buildStrategyContext 应注入 kline');
  check(!!ctx.indicators.BOLL && ctx.indicators.BOLL.key === 'BOLL', 'buildStrategyContext 应计算所需指标 BOLL');

  const fromArray = bollingerBreakoutStrategy.evaluate(kline);
  const fromContext = bollingerBreakoutStrategy.evaluate(ctx);
  check(!!fromArray && !!fromContext, '数组与上下文输入均应输出信号');
  if (fromArray && fromContext) {
    check(fromContext.code === META.code && fromContext.name === META.name, '上下文输入应带出标的代码/名称');
    check(fromContext.direction === fromArray.direction, '两种输入方向应一致');
    check(fromContext.price === fromArray.price, '两种输入价格应一致');
  }
  check(fromArray?.code === '' && fromArray?.name === '', '数组输入 code/name 应为空串');
}

// ---------- 7. evaluate / evaluateAll 与真实 Mock 数据 ----------
{
  const ds = new MockDataSource();
  const indices = await ds.listIndices();
  const kline = await ds.getKLine(indices[0].code, { limit: 250 });
  const meta = await ds.getIndexMeta(indices[0].code);
  check(!!meta, 'Mock 指数 meta 应存在');

  const evals = strategyRegistry.evaluateAll({ meta: meta!, kline, indicators: {} });
  check(evals.length === 3, `evaluateAll 应对 3 个策略各产出一条评估，实际 ${evals.length}`);
  for (const ev of evals) {
    check(['BUY', 'SELL', 'HOLD'].includes(ev.signal.direction), `evaluateAll 信号方向非法: ${ev.signal.direction}`);
    check(ev.signal.code === meta!.code, 'evaluateAll 信号应带标的代码');
    check(ev.signal.strategyKey === ev.strategyKey, 'evaluateAll strategyKey 应一致');
    check(ev.score >= -100 && ev.score <= 100, 'evaluateAll score 应在 [-100,100]');
    check(ev.score === scoreSignal(ev.signal), 'score 应等于 scoreSignal(signal)');
    console.log(
      `[${ev.signal.strategyKey}] ${ev.signal.direction} conf=${ev.signal.confidence} risk=${ev.signal.riskLevel} score=${ev.score} | ${ev.signal.reason}`,
    );
  }

  // 单策略 evaluate 入口 + 参数覆盖
  const single = strategyRegistry.evaluate(MA_CROSS_KEY, kline, { shortPeriod: 5, longPeriod: 20 });
  check(!!single && single.strategyKey === MA_CROSS_KEY, 'registry.evaluate 应返回对应策略信号');
  let unknownThrew = false;
  try {
    strategyRegistry.evaluate('NOT_EXISTS', kline);
  } catch {
    unknownThrew = true;
  }
  check(unknownThrew, 'evaluate 未注册策略应抛错');

  // 禁用策略不参与 evaluateAll
  const disabled = defineStrategy({
    key: 'DISABLED_TEST',
    name: '禁用策略',
    description: '测试禁用',
    requiredIndicators: [],
    paramSpecs: [],
    enabled: false,
    evaluate: () => null,
  });
  strategyRegistry.register(disabled);
  check(strategyRegistry.list().length === 4 && strategyRegistry.listEnabled().length === 3, 'listEnabled 应过滤禁用策略');
  check(strategyRegistry.evaluateAll({ meta: meta!, kline, indicators: {} }).length === 3, '禁用策略不应进入 evaluateAll');
  strategyRegistry.unregister('DISABLED_TEST');
}

// ---------- 8. 全部 Mock 指数回归：策略不抛错且信号结构合法 ----------
{
  const ds = new MockDataSource();
  const indices = await ds.listIndices();
  let total = 0;
  for (const meta of indices) {
    const kline = await ds.getKLine(meta.code, { limit: 250 });
    for (const strategy of strategyRegistry.list()) {
      const signal = strategy.evaluate({ meta, kline, indicators: {} });
      total += 1;
      if (!signal) {
        errors.push(`${meta.code} ${strategy.key} 未输出信号`);
        continue;
      }
      if (!(signal.id && signal.code === meta.code && signal.date === kline[kline.length - 1].date)) {
        errors.push(`${meta.code} ${strategy.key} 信号基础字段不完整`);
      }
      if (!['BUY', 'SELL', 'HOLD'].includes(signal.direction)) {
        errors.push(`${meta.code} ${strategy.key} direction 非法`);
      }
      if (!(signal.confidence >= 0 && signal.confidence <= 100)) {
        errors.push(`${meta.code} ${strategy.key} confidence 越界`);
      }
      if (!['low', 'medium', 'high'].includes(signal.riskLevel)) {
        errors.push(`${meta.code} ${strategy.key} riskLevel 非法`);
      }
      if (!signal.reason || signal.evidence.length === 0 || signal.riskNotes.length === 0) {
        errors.push(`${meta.code} ${strategy.key} 缺少 reason/evidence/riskNotes`);
      }
    }
  }
  console.log(`\nMock 回归：${indices.length} 个指数 × 3 策略 = ${total} 条信号均通过结构校验`);
}

if (errors.length > 0) {
  console.error('FAIL:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('PASS: 策略引擎验收通过（StrategyRegistry + MA_CROSS / MACD_RSI / BOLLINGER_BREAKOUT）');
console.log(`已注册策略: ${strategyRegistry.keys().join(', ')}`);
