# 指数策略信号工具 (index-strategy-signal-tool)

多市场指数策略信号工具：React + TypeScript + Vite + TailwindCSS + ECharts（Recharts 保留依赖）。

## 快速开始

```bash
npm install
npm run dev        # 开发预览 http://localhost:5173
npm run typecheck  # tsc --noEmit
npm run build      # 类型检查 + 生产构建（dist/）
npm run test:data  # MockDataSource 验收脚本（8+ 指数，每指数 ≥250 根日K）
npm run test:indicators  # 指标模块验收脚本（MA/EMA/MACD/RSI/BOLL/KDJ）
npm run test:strategies  # 策略引擎验收脚本（StrategyRegistry + 3 个内置策略）
npm run test:ui    # UI 逻辑验收脚本（市场筛选 / 信号聚合 / 策略配置 / ECharts 指标叠加）
npm run test:real  # RealDataSource 验收脚本（东财/Yahoo 映射 + 过滤 + 自动降级 + 数据源切换）
```

### 数据源切换

- 默认使用真实数据源（`VITE_DATA_SOURCE=real`）：A股走东方财富日K接口，美股/港股/日经走 Yahoo Finance，均经 Vite dev/preview proxy 转发。
- 使用 Mock：`VITE_DATA_SOURCE=mock npm run dev`（Windows: `set VITE_DATA_SOURCE=mock && npm run dev`）。
- 真实请求失败或指数不支持（如恒生科技）时自动降级到 `MockDataSource`，界面不崩溃。
- live 实测（需先启动 dev server）：`npx tsx scripts/verify-real-data.ts --live`（可用 `VITE_DEV_URL` 指定地址）。

## 目录结构

```
src/
  types/        全局类型：KLine / IndexMeta / Quote / IndicatorResult / IIndicator / Signal / IStrategy / IDataSource
  data/         数据源抽象层：IDataSource + MockDataSource + RealDataSource（东财/Yahoo）+ FallbackDataSource + 指数目录 + 确定性 K 线生成器
  indicators/   技术指标：MA / EMA / MACD / RSI / BOLL / KDJ + 指标注册表
  strategies/   策略引擎：StrategyRegistry + 可插拔策略（MA_CROSS / MACD_RSI / BOLLINGER_BREAKOUT）
  components/   UI 组件：MarketSelector / IndexList / ChartPanel / SignalPanel / StrategyManager / useEChart
  pages/        DashboardPage：顶部市场切换 + 左侧指数列表 + 中部 ECharts K线图 + 右侧信号面板 + 底部策略管理
  utils/        UI 工具层：format（格式化）/ signalAggregator（综合信号汇总）/ evaluate（策略配置评估）/ chartOptions（ECharts 配置）/ signalStyle（方向与风险配色）
```

## 界面说明

- **顶部 MarketSelector**：全部 / A股 / 港股 / 美股 / 日本 切换，切换后左侧指数列表按市场过滤，并带各市场指数数量。
- **左侧 IndexList**：展示指数名称、代码、最新价、涨跌幅与综合信号状态色标（买入绿 / 卖出红 / 持有灰），支持名称/代码搜索。
- **中部 ChartPanel**：ECharts 蜡烛图 + 成交量副图；可叠加 MA / BOLL（主图）与 MACD / RSI / KDJ（副图）。
- **右侧 SignalPanel**：当前指数综合信号（方向 + 风险等级 + 置信度 + 方向统计 + 风险提示）与各策略独立信号卡片，点击卡片可展开指标证据与风险提示。
- **底部 StrategyManager**：启用/禁用策略、滑块调整策略参数、单个或全部恢复默认；参数变化后信号实时重算。

## 数据源接入约定

- 所有消费方只依赖 `src/types/dataSource.ts` 的 `IDataSource`。
- 默认实例在 `src/data/index.ts` 导出为 `dataSource`，由 `VITE_DATA_SOURCE`（`mock` | `real`，默认 `real`）控制；`createDataSource(mode)` 可按模式创建实例。
- `RealDataSource`：A股对接东方财富 `push2his.eastmoney.com`（经 `/api/eastmoney`、`/api/em-alt*` proxy），美股/港股/日经对接 Yahoo Finance（经 `/api/yahoo` proxy）；请求失败自动降级到 `MockDataSource`。
- `MockDataSource` 覆盖 10 个指数：上证指数、深证成指、创业板指、沪深300、恒生指数、恒生科技指数、标普500、纳斯达克综合、道琼斯工业、日经225。每个指数默认生成 320 根日K（`getKLine` 默认返回最近 250 根），按代码确定性生成（mulberry32），可复现。
