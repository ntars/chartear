# 浏览器内性能打点（无头 Chromium，桌面机）

> 生成时间 2026-12-29T06:02:22.225Z · 由 `pnpm perf`（`scripts/perf.ts`）自动写入。
> 口径限制：**桌面机无头 Chromium，不是中端 Android 真机**；首句为「概览文本渲染到页面」的时刻，**不含系统 TTS 起播与音频输出起音**；探索为键盘路径「按键 → transcript 文本更新」，**不含 Web Audio 起音与振动**。手册 §4.2 指标 2/3/6 的真机实测仍属 1.0 后续。

## 环境

- 机器：Apple M5 Max · darwin 27.3.0 arm64
- 浏览器：无头 Chromium（playwright-core，viewport 1024×800，locale zh-CN）
- 页面：离线包单文件 `apps/web/dist-offline/chartear.html`（Tier 0，无 VLM；外网请求全部拦截）

## 首句文本就绪（点击示例图 → 概览区出现首句类型/极值文本）

| 示例图 | 耗时 (ms) |
| --- | --- |
| 柱状图 | 956.5 |
| 折线图 | 434.6 |
| 饼图 | 396.7 |

## 探索按键响应（画布聚焦后 ←/→ → transcript 文本更新，每类图 Direction 交替 12 次）

| 图型 | 次数 | 中位 (ms) | P90 (ms) | 最大 (ms) |
| --- | --- | --- | --- | --- |
| 柱状图 | 11 | 0.6 | 0.8 | 0.9 |
| 折线图 | 11 | 0.6 | 0.9 | 1.1 |
| 饼图 | 11 | 0.6 | 0.9 | 0.9 |
| 合计 | 33 | 0.6 | 0.9 | 1.1 |

## 对照目标与差距

- 手册 §4.2 指标 3：手指滑动响应 ≤ 150 ms、停 450 ms 播报当前点。本表为键盘路径的渲染响应中位与 P90，可作桌面机参考；真机触摸与音频起音未测。
- 手册 §4.2 指标 2：首句播报 ≤ 3 秒（中端 Android、有网/无网一致）。本表为桌面机「文本就绪」，未含 TTS 引擎起播，不能替代真机录屏打点。
- 每次分析的端到端耗时见 `docs/bench.md`（合成集）、`docs/bench-degraded.md`（降质集）、`docs/bench-perspective.md`（透视压力集）。

## 复现

```bash
pnpm package:offline   # 先产出 apps/web/dist-offline
pnpm perf              # 无头 Chromium 重跑并覆写本文件
```
