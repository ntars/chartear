# Tier 1 真实 WebGPU 复测（开发机探针，非 CI）

> 采集：`pnpm probe:vlm`（`scripts/probe-vlm.ts`）；浏览器：有头 Chrome/159.0.0.0；WebGPU 适配器：`apple/metal-3`；模型：`HuggingFaceTB/SmolVLM-500M-Instruct`（q4 / webgpu）。
> 生成时间：2026-12-29T07:32:22.535Z。profile 为持久化缓存目录（`.cache/vlm-profile`，不入库）。

## 结果

| 项 | 数值 |
| --- | --- |
| 加载耗时 | 14151 ms（本次沿用已有缓存的 profile，含缓存读取与 WebGPU 初始化） |
| 单次推理耗时 | 7268 ms（新提示词，上限 20000 ms 超时） |
| 解析结果（readings） | 2020=20、2021=26、2022=32、2023=38 |
| 数值命中金标 | 4/5（金标 2020=20、2021=26、2022=32、2023=45、2024=38） |
| 按序一致 | 3/5 |
| 标题 | `2020-2024 (12)` |
| 轴语义 | `{"x":"12","y":"12"}` |

## 口径与局限

- 单张示例柱状图、单次推理，非多样本定量评测；输出只代表该模型在当前提示词下的原始能力。
- VLM 只作 Tier 1 补缺参考，不参与主流程与 8 条核验规则；读数有错序/漏读/标题与轴语义乱码，不能单独采信。
- 模型源默认 `https://hf-mirror.com/`：本轮另用全新 profile 冷启动实测加载成功（18979 ms 含权重下载，未遇此前 429/CORS）；但镜像的 307 重定向当前只带 `Access-Control-Allow-Origin: https://huggingface.co`，策略可能变化，部署方可设 `VITE_VLM_HOST` 指向可放行 CORS 的源。
- 有头 Chrome 打开桌面窗口并占用 GPU；无头模式适配器为 SwiftShader 软件实现，与硬件耗时不可比。
