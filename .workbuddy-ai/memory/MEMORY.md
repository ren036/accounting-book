# 记账本 — 长期项目笔记

## 配色体系（2026-09-22 起）

主题色从墨绿换成了开屏 logo 的墨黑 `#111827`，并确立了「品牌色 / 语义色」分离的约定：

- **品牌色 `ink`**：`#111827`（取自 `public/icon.svg`，也是 PWA `theme_color`）。
  用于按钮、图标、导航高亮、分类选中、区块小标题、链接等**品牌与交互**元素。
  它是 `virtualColor`，亮色取 `inkLight[7]`、深色取 `inkDark[5]`（浅色），
  因为纯黑在深色背景上不可辨。配 `autoContrast: true`。
- **收支金额的配色规则**（2026-09-29 用户口述定稿，**别再自己发挥**）：
  1. **支出 = 正文色（黑）**：`--book-text`，不要给支出上任何颜色。
  2. **收入 = 绿色**：`teal.7`（首页余额卡底部那行小字沿用原来的 `teal.8`）。
  3. **结余 / 余额类 = 红绿**：非负绿、为负红，统一走 `ui/display.tsx` 的
     `balanceColor(balance)`，别在页面里散写三元表达式。
  - 覆盖范围：账单列表（`TransactionRow`）、账单详情大字（`TransactionDetailPage`）、
    统计页与月度账单页的汇总指标、首页余额卡底部那一行。列表里靠 `+/-` 号 + 颜色区分收支。
  - 字重：列表金额 `fw={500}`（用户明确要求「不加粗」）、详情页大字 `fw={600}`、
    汇总指标 `fw={700}`。
  - 演进过程：用户先嫌「一条条红字丑」（→ 支出转黑），再追问「统计里的支出颜色没改」
    （→ 汇总指标也转黑），最后明确「收入要绿」。**支出黑 / 收入绿是终态**，
    别再把收入一起去色。
- **其他红绿**：预算超支红、未超支绿；可支配余额为负红；删除类操作红。这些是「好/坏」语义，保留。
- **尚未统一**：`SavingsPage` 的储蓄流水（`deposit` 绿 / `withdrawal` 红）与
  `teal.6`/`red.5` 柱状图图例仍按「存入 / 取出」分类上色。要动它得连同图表一起改，
  否则页面内部会自相矛盾。
- **`teal` 色阶 = 标准绿**（2026-09-29 用户嫌原来的灰绿「太深」后整阶换掉）：
  `teal.7` = `#16a34a` 是**所有绿色文字**的统一取值；`teal.6` = `#1cae59` 供进度条 /
  图表填充；`teal.8` = `#12813c` 供 `--mantine-color-success`。
  改绿色文字时**只改 `theme.ts` 这一处色阶**，页面里一律写 `teal.7`，别散写十六进制。
  首页余额卡底部那行原来用 `teal.8`（更暗），已统一成 `teal.7`。
- 注：`red` 仍是 Mantine 默认色阶（`red.6` = `#fa5252`，很艳），
  跟新的标准绿 `#16a34a` 饱和度接近了，两者现在比较协调。
  用户若还嫌红，下一个杠杆是把 `red` 也往 `#e5484d` 这类方向调。
- **应用级令牌**（`src/styles.css`）：`--book-ink`（随方案切换的墨黑）、
  `--book-bg` / `--book-surface` / `--book-border` 等中性色。
  这些中性色已去绿，是中性冷灰系，改配色时不要往回加绿色倾向。
- **分类图标（`CategoryEmoji` / `getCategoryVisual`）只有两档配色**：
  - 「未选中」= 浅色底 `visual.background` + 彩色图标 `visual.color`
  - 「选中」= 实色底 `visual.color` + 白图标（`color="white"`）
  - 记账页 `CategoryPicker` 两档都用；**账单列表 `TransactionRow` 用「未选中」那档**
    （2026-09-29 用户要求，之前误用了选中档）。以后新增列表/卡片要放分类图标时，
    默认也走「未选中」档，别再用实色圆底。
  - 「未选中」的底色**必须走 `getCategoryTileBackground(visual, colorScheme)`**，
    不要直接用 `visual.background`：`background` 是写死的浅色（`#fff2e8` 之类），
    深色模式下会变成刺眼的小亮块（用户提过）。helper 在深色模式返回
    `${visual.color}38`（22% 半透明主色），叠在深色卡片上就是暗色底。
    取方案用 `useComputedColorScheme('light')`，两个组件都这么拿。

### 改动配色时的注意点

- `SegmentedControl` 的 `defaultProps` **不要**设 `color`。它内部用 `getContrastColor()`
  算标签色，解析不了 `virtualColor`，深色模式会变成浅底白字。用 Mantine 默认指示块。
- `Switch` 滑块颜色靠 `styles.css` 里深色模式的 `--switch-thumb-bg: #111827` 反转，
  别删；Mantine 默认白色滑块在浅色轨道上看不出对比。
- `--mantine-color-success` 由 Mantine 指向 `teal-8`，所以 `teal` 色阶必须保留。
- 开屏骨架（`index.html` 的 `.app-boot` 与 `App.tsx` 的 `OpeningPage` 共用该类名）
  深色模式下 logo 是浅底深字，改配色时三处（`index.html`、`SettingsPage` 切方案处、
  `vite.config.ts`）的 theme-color / 底色要保持一致。

## 技术栈与约定

- React 19 + TypeScript + Mantine 9.6 + Dexie(IndexedDB) + Vite，PWA 离线应用，纯本地不上传。
- 构建：`npm run build`（`tsc && vite build`）；测试：`npm run test`（vitest，`src/tests` 目前为空）。
- 代码风格：组件普遍写成单行紧凑 JSX，注释用中文。
- 用户重视隐私与性能，也介意代码冗余——改完顺手清掉变成死代码的旧令牌/旧引用。
- **用户自己有一个常驻的 dev server 跑在 5173**（我临时起的会落到 5174）。
  所以「改了没生效 / 白屏」这类问题**要打 5173 才复现得了**，打自己的 5174 永远是好的。
  往**已有模块**里新增具名导出后（HMR 只更新调用点、import 留在旧缓存），
  记得提醒用户刷新页面；实在不行让他重启 dev server（光刷新浏览器没用）。
  详见 `headless-ui-verify` skill 的「用户报页面白屏」一节。
- 路由 `/entry` 是记账页；`EntryPage` 是**静态导入**的（只有 Settings/Stats/Search 是 lazy），
  所以它不会因为重建 dist 后 chunk hash 变化而 404。
