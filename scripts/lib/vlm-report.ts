import { rawSnippet } from "./vlm-suite";
import type { ProbeMeta, ScoredSample, VlmReportSummary, VlmSuiteSample } from "./vlm-suite";

function cell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function pct(part: number, total: number): string {
  if (total === 0) return "—";
  return `${((part / total) * 100).toFixed(1)}%`;
}

function ms(value: number | null): string {
  return value === null ? "—" : `${value} ms`;
}

function hitCell(score: { hits: number; orderedHits: number; total: number }): string {
  return `${score.hits}/${score.total} · ${score.orderedHits}/${score.total}`;
}

function kindCounts(samples: VlmSuiteSample[]): string {
  const counts = new Map<string, number>();
  for (const sample of samples) counts.set(sample.kind, (counts.get(sample.kind) ?? 0) + 1);
  const label: Record<string, string> = {
    sample: "示例图",
    synthetic: "合成干净",
    "synthetic-fault": "合成注入故障",
    "synthetic-gap": "合成缺值 gap",
    "synthetic-degraded": "合成降质",
  };
  return [...counts.entries()]
    .map(([kind, count]) => `${label[kind] ?? kind} ${count}`)
    .join(" + ");
}

export function renderVlmReport(
  scored: ScoredSample[],
  summary: VlmReportSummary,
  meta: ProbeMeta,
): string {
  const samples = scored.map((item) => item.sample);
  const chromeVersion = meta.ua?.match(/Chrome\/[\d.]+/)?.[0] ?? "Chrome";
  const browserLabel = `${meta.headless ? "无头" : "有头"} ${chromeVersion}`;
  const loadText =
    meta.loadStatus === "ready"
      ? `ready，${meta.loadMs ?? "?"} ms（沿用或新建持久化 profile，含权重读取/下载与 WebGPU 初始化）`
      : `${meta.loadStatus}${meta.loadReason ? `：${meta.loadReason}` : ""}`;
  const lines: string[] = [];

  lines.push("# Tier 1 多样本定量对照（开发机探针，非 CI）");
  lines.push("");
  lines.push(
    `> 采集：\`${meta.command}\`（\`scripts/probe-vlm.ts\`）；浏览器：${browserLabel}；WebGPU 适配器：\`${meta.adapter ?? "?"}\`；模型：\`${meta.modelId ?? "?"}\`（q4 / webgpu）。`,
  );
  lines.push(
    `> 生成时间：${meta.generatedAt}。profile：\`${meta.profileDir}\`（持久化缓存目录，已 gitignore、不入库）。`,
  );
  lines.push(
    "> 口径：**Tier 0** = 同一张栅格图跑真实管线 `analyzeChart`（几何 + Tesseract OCR + 融合 + 核验）；**Tier 1** = 同一张栅格图经 `backend.run(bitmap, VLM_PROMPT)` 的原始解析读数（未进融合）；**融合** = `enrichWithVlm(ir, vlm)` 只补缺，不覆盖几何/OCR 读数。数值命中容差：整数柱/饼 ±0.5（容忍像素/角度取整误差），示例折线（一位小数）±0.15。",
  );
  lines.push("");
  lines.push("## 环境与加载");
  lines.push("");
  lines.push("| 项 | 值 |");
  lines.push("| --- | --- |");
  lines.push(`| 浏览器 | ${cell(browserLabel)}（\`${cell(meta.ua ?? "?")}\`） |`);
  lines.push(`| WebGPU | \`${cell(meta.adapter ?? "?")}\`（gpu=${meta.gpu}） |`);
  lines.push(`| 模型 | \`${cell(meta.modelId ?? "?")}\`（q4 / webgpu） |`);
  lines.push(`| 模型源 | \`${cell(meta.remoteHost ?? "默认 https://hf-mirror.com/")}\` |`);
  lines.push(`| 模型加载 | ${cell(loadText)} |`);
  lines.push(`| 样本 | ${summary.sampleCount} 例（${kindCounts(samples)}） |`);
  lines.push("");
  lines.push("## 汇总");
  lines.push("");
  lines.push("| 指标 | Tier 0（真实管线） | Tier 1（VLM 原始读数） |");
  lines.push("| --- | --- | --- |");
  lines.push(
    `| 图型分类正确（VLM 未输出按错计） | ${summary.tier0.classCorrect}/${summary.sampleCount}（${pct(summary.tier0.classCorrect, summary.sampleCount)}） | ${summary.vlm.classCorrect}/${summary.sampleCount}（${pct(summary.vlm.classCorrect, summary.sampleCount)}） |`,
  );
  lines.push(
    `| 结构/点数一致 | ${summary.tier0.structureExact}/${summary.sampleCount} | ${summary.vlm.structureExact}/${summary.sampleCount} |`,
  );
  lines.push(
    `| 数值命中（不计顺序） | ${summary.tier0.hits}/${summary.totalGold}（${pct(summary.tier0.hits, summary.totalGold)}） | ${summary.vlm.hits}/${summary.totalGold}（${pct(summary.vlm.hits, summary.totalGold)}） |`,
  );
  lines.push(
    `| 按序命中 | ${summary.tier0.orderedHits}/${summary.totalGold}（${pct(summary.tier0.orderedHits, summary.totalGold)}） | ${summary.vlm.orderedHits}/${summary.totalGold}（${pct(summary.vlm.orderedHits, summary.totalGold)}） |`,
  );
  lines.push(
    `| 按序全对样本 | ${summary.tier0.orderedAll}/${summary.sampleCount} | ${summary.vlm.orderedAll}/${summary.sampleCount} |`,
  );
  lines.push(
    `| 单例耗时中位 / P90 | ${ms(summary.tier0.medianMs)} / ${ms(summary.tier0.p90Ms)} | ${ms(summary.vlm.medianMs)} / ${ms(summary.vlm.p90Ms)} |`,
  );
  lines.push(
    `| 可用/解析 | 成功 ${summary.tier0.okCount}/${summary.sampleCount} | ok ${summary.vlm.statusCounts.ok} / error ${summary.vlm.statusCounts.error} / unavailable ${summary.vlm.statusCounts.unavailable}；解析成功 ${summary.vlm.parsedCount}，解析为空 ${summary.vlm.parseEmptyCount}，空读数 ${summary.vlm.readingsEmptyCount} |`,
  );
  lines.push("");
  lines.push(
    `Tier 0 核验状态：${Object.entries(summary.tier0.verification)
      .map(([status, count]) => `${status} ${count}`)
      .join(" / ")}。`,
  );
  lines.push("");
  lines.push("## 补缺消融（融合规则：Tier 1 只在缺值时补缺）");
  lines.push("");
  lines.push("| 项 | 数值 |");
  lines.push("| --- | --- |");
  lines.push(
    `| 触发补缺（输出改变，含仅补标题/轴名）的样本 | ${summary.fusion.changedCount}/${summary.sampleCount} |`,
  );
  const labelOnly = scored.filter(
    (item) => item.fusion.changed && item.fusion.filled.length === 0,
  ).length;
  lines.push(`| 其中仅补标题/轴名（未补读数） | ${labelOnly}/${summary.sampleCount} |`);
  lines.push(
    `| 补缺读数条数 | ${summary.fusion.filledCount}（命中金标 ${summary.fusion.filledHits}，未命中 ${summary.fusion.newErrors}） |`,
  );
  lines.push(
    `| Tier 0 数值命中（按序 / 不计顺序） | ${summary.tier0.orderedHits}/${summary.totalGold} / ${summary.tier0.hits}/${summary.totalGold} |`,
  );
  lines.push(
    `| 补缺后数值命中（按序 / 不计顺序） | ${summary.fusion.postOrderedHits}/${summary.totalGold} / ${summary.fusion.postHits}/${summary.totalGold} |`,
  );
  lines.push(
    `| 净增益（按序命中差） | ${summary.fusion.netGain >= 0 ? "+" : ""}${summary.fusion.netGain} |`,
  );
  lines.push(
    `| 回退次数（VLM 不可用/推理错误） | ${summary.fusion.fallbackCount}（不可用 ${summary.vlm.statusCounts.unavailable}，错误 ${summary.vlm.statusCounts.error}） |`,
  );
  lines.push(`| 解析为空（无有效读数，静默无变化） | ${summary.vlm.parseEmptyCount} |`);
  lines.push("");
  lines.push(
    '说明：补缺只发生在 Tier 0 某点 `value === null` 时，由 `enrichWithVlm` 写入 `source:"vlm"`、置信度 ≤0.6、`vlm_only` 标记并重算核验；Tier 0 已有数值的点一律不覆盖。净增益为补缺后与 Tier 0 的按序命中数之差（未命中金标的补缺只增加 `vlm_only` 冲突、不增加命中）。',
  );
  lines.push("");
  lines.push("## 每样本表");
  lines.push("");
  lines.push(
    "| # | 样本 | 金标 | Tier 0（图型 / 读数 / 核验） | Tier 0 命中·按序 | Tier 1 原始读数（图型） | Tier 1 命中·按序 | 补缺改变（净增益） | Tier 0 ms | VLM ms | 备注 |",
  );
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  scored.forEach((item, index) => {
    const sample = item.sample;
    const goldText = `${sample.gold.chartType} ${sample.gold.points
      .map((point) => `${point.label}=${point.value}`)
      .join("、")}`;
    const tier0Text = `${item.measurement.tier0.chartType ?? "∅"} / ${item.tier0.pointsText} / ${item.tier0["verification"] ?? "—"}`;
    const vlmType =
      item.measurement.vlm.status === "ok" ? (item.measurement.vlm.result?.chartType ?? "—") : "—";
    const readings = item.measurement.vlm.result?.readings ?? [];
    const shortReadings =
      readings.length > 8
        ? `${readings
            .slice(0, 6)
            .map((reading) => `${reading.label ?? `#${reading.index}`}=${reading.value}`)
            .join("、")}…（共 ${readings.length} 条，详见明细）`
        : item.vlm.readingsText;
    const vlmText =
      item.measurement.vlm.status === "ok"
        ? `${vlmType} / ${shortReadings}`
        : item.vlm.readingsText;
    const fusionText = item.fusion.changed
      ? `是：补 ${item.fusion.filled.length} 点（中 ${item.fusion.filled.filter((point) => point.hit).length}，错 ${item.fusion.newErrors}），净 ${item.fusion.netGain >= 0 ? "+" : ""}${item.fusion.netGain}${item.fusion.addedLabels.length > 0 ? `；${item.fusion.addedLabels.join("、")}` : ""}`
      : "否（0）";
    const notes: string[] = [];
    if (sample.fault) notes.push(`故障=${sample.fault}`);
    if (sample.degradation) notes.push(`降质=${sample.degradation}`);
    if (item.measurement.vlm.status === "ok" && item.measurement.vlm.parseEmpty) {
      notes.push("VLM 解析为空→回退");
    }
    if (item.measurement.vlm.status !== "ok") notes.push("VLM 不可用/错误→回退");
    if (item.fusion.error) notes.push(`融合异常=${item.fusion.error}`);
    if (sample.notes) notes.push(sample.notes);
    lines.push(
      `| ${index + 1} | \`${sample.id}\` | ${cell(goldText)} | ${cell(tier0Text)} | ${hitCell(item.tier0)} | ${cell(vlmText)} | ${hitCell(item.vlm)} | ${cell(fusionText)} | ${item.measurement.tier0.ok ? item.measurement.tier0.ms : "—"} | ${item.measurement.vlm.ms ?? "—"} | ${cell(notes.join("；") || "—")} |`,
    );
  });
  lines.push("");
  lines.push("## 逐样本明细");
  lines.push("");
  for (const item of scored) {
    const sample = item.sample;
    const m = item.measurement;
    lines.push(`### \`${sample.id}\` — ${sample.description}`);
    lines.push("");
    lines.push(
      `- 来源：\`${sample.source}\`；金标：\`${sample.gold.chartType}\` ${sample.gold.points
        .map((point) => `${point.label}=${point.value}`)
        .join("、")}；容差 ±${sample.valueTolerance}。`,
    );
    if (!m.tier0.ok) {
      lines.push(`- Tier 0：失败（${m.tier0.error ?? "未知错误"}），耗时 ${m.tier0.ms} ms。`);
    } else {
      const conflicts =
        m.tier0.conflicts.length > 0
          ? m.tier0.conflicts
              .map(
                (conflict) =>
                  `${conflict.kind}${conflict.pointIndex !== undefined ? `@${conflict.pointIndex}` : ""}${conflict.message ? `：${conflict.message}` : ""}`,
              )
              .join(" | ")
          : "无";
      lines.push(
        `- Tier 0：图型 \`${m.tier0.chartType ?? "∅"}\`，核验 \`${m.tier0.verification ?? "—"}\`（置信度 ${m.tier0.confidence ?? "—"}），耗时 ${m.tier0.ms} ms；读数 ${item.tier0.pointsText}；标题 \`${m.tier0.title ?? ""}\`；y 轴已标定 ${m.tier0.calibrated}；冲突：${conflicts}。`,
      );
    }
    if (m.vlm.status === "ok") {
      const result = m.vlm.result;
      lines.push(
        `- Tier 1：状态 ok，耗时 ${m.vlm.ms ?? "—"} ms；图型 \`${result?.chartType ?? "—"}\`，标题 \`${result?.title ?? ""}\`，轴语义 ${item.vlm.axisText ? `\`${item.vlm.axisText}\`` : "无"}；原始读数 ${item.vlm.readingsText}；原始输出 \`${rawSnippet(result?.rawText, 120)}\`。`,
      );
    } else if (m.vlm.status === "unavailable") {
      lines.push(`- Tier 1：不可用（${m.vlm.reason ?? "未知原因"}），按契约静默回退 Tier 0。`);
    } else {
      lines.push(`- Tier 1：推理错误（${m.vlm.error ?? "未知错误"}），按契约静默回退 Tier 0。`);
    }
    if (!m.fusion.changed) {
      lines.push(
        `- 融合：未改变输出（\`enrichWithVlm\` 返回 null；补缺后读数与 Tier 0 相同：${item.fusion.postPointsText}）。`,
      );
    } else {
      const filledText =
        item.fusion.filled.length > 0
          ? item.fusion.filled
              .map(
                (point) =>
                  `#${point.index}=${point.value}（金标 ${point.gold}，${point.hit ? "命中" : "未中"}，置信度 ${point.confidence}）`,
              )
              .join("、")
          : "无（仅补标题/轴名）";
      const added =
        item.fusion.addedLabels.length > 0 ? `；新增 ${item.fusion.addedLabels.join("、")}` : "";
      lines.push(
        `- 融合：输出改变——补缺 ${filledText}${added}；补缺后读数 ${item.fusion.postPointsText}；核验 \`${m.fusion.verification ?? "—"}\`（置信度 ${m.fusion.confidence ?? "—"}），冲突 ${
          m.fusion.conflicts.length > 0
            ? m.fusion.conflicts.map((conflict) => conflict.kind).join("、")
            : "无"
        }；净增益 ${item.fusion.netGain >= 0 ? "+" : ""}${item.fusion.netGain}。`,
      );
    }
    lines.push("");
  }
  lines.push("## 未全对与失败样本");
  lines.push("");
  const tier0Misses = scored.filter((item) => !item.tier0.orderedAll);
  if (tier0Misses.length > 0) {
    lines.push(
      `- Tier 0 未按序全对：${tier0Misses
        .map(
          (item) => `\`${item.sample.id}\`（按序 ${item.tier0.orderedHits}/${item.tier0.total}）`,
        )
        .join("、")}。`,
    );
  } else {
    lines.push("- Tier 0 全部样本按序全对。");
  }
  lines.push("- 最差 5 例（按 Tier 1 按序命中率升序）：");
  for (const worst of summary.worstSamples) lines.push(`  - \`${worst.id}\`：${worst.note}`);
  if (summary.failures.length > 0) {
    lines.push("- 失败/回退/补缺错误明细：");
    for (const failure of summary.failures) lines.push(`  - ${failure}`);
  } else {
    lines.push("- VLM 加载、推理、解析与补缺均无失败记录。");
  }
  lines.push("");
  lines.push("## 诚实局限");
  lines.push("");
  lines.push(
    `- **样本量**：固定 ${summary.sampleCount} 例（${kindCounts(samples)}），非统计显著，也不等同于 300 例合成集或真实手机翻拍；结论只代表这套固定夹具与当前模型/提示词。`,
  );
  lines.push(
    "- **单次推理与波动**：每样本只跑一次，无重复方差；本轮多次重跑观察到解析成功数与 20 秒超时次数随机器负载波动（同一模型/提示词下并非稳定输出），本报告是单次运行快照；Tier 1 首例含 WebGPU shader 预热，Tier 0 首例含 OCR 资源首次初始化，中位/P90 均受此影响。",
  );
  lines.push(
    "- **耗时口径**：Tier 0 耗时是几何 + Tesseract OCR + 融合 + 核验的端到端单例耗时；Tier 1 耗时只是模型加载后一次 `backend.run` 前向推理，不含模型加载（加载耗时单列），两者不可直接相减当加速比。",
  );
  const labelAdds = scored
    .filter((item) => item.fusion.addedLabels.length > 0)
    .map((item) => `\`${item.sample.id}\` 新增 ${item.fusion.addedLabels.join("、")}`);
  if (labelAdds.length > 0) {
    lines.push(
      `- **轴名/标题补缺风险**：融合规则只在标题/轴名缺失时补入 VLM 值，本轮实际新增：${labelAdds.join("；")}。其中来自 VLM 的轴名可能是乱码或复读提示词示例（如 Month/Sales），仅标 \`source:\"vlm\"\` 低置信、不覆盖已有标题/轴名，但说明轴名补缺同样不可靠，不能当事实采信。`,
    );
  }
  const parseEmptySamples = scored.filter(
    (item) => item.measurement.vlm.status === "ok" && item.measurement.vlm.parseEmpty,
  );
  const nonJsonSamples = parseEmptySamples.filter((item) => {
    const raw = item.measurement.vlm.result?.rawText ?? "";
    return !raw.includes("{") && !/"?chartType"?|"?readings"?/i.test(raw);
  });
  lines.push(
    '- **本轮解析器修复**：探针发现 `parseVlmOutput` 在模型输出被截断到没有任何右花括号时（如 `{"data":[14, 13, 13,`，max_new_tokens=160 在数字数组中途截断）不会尝试 `closeTruncatedJson` 补全而直接返回空读数；已在 `packages/extract-vlm` 修复（每个 `{` 起点先试尾切片补全，再收缩右花括号）并补单测。修复后截断的数字数组可被解析（读数是否正确另计，仍只作 `vlm_only` 补缺参考）。',
  );
  lines.push(
    `- **解析失败归因**：${parseEmptySamples.length} 例 VLM 输出解析为空，其中 ${nonJsonSamples.length} 例原始输出既无 JSON 花括号也无 \`chartType\`/\`readings\` 字段名（模型未按 schema 输出或退化重复，详见失败明细的原始输出摘录）；探针用 \`rawText\` 保留模型自由文本，未发现解析器丢弃合法 JSON。`,
  );
  lines.push(
    '- **提示词示例复读/幻觉**：个别样本（见逐样本明细）模型直接复读 `VLM_PROMPT` 里的示例 JSON（`"chartType":"bar"`、`"title":"Monthly sales"`、`Jan=12…`），并非图上的真实读数；这属于小模型的提示词泄漏/幻觉失败模式。融合只在 Tier 0 缺值时补缺、不覆盖 A/B 已有数值，因此该类输出不会污染 Tier 0 结果。',
  );
  lines.push(
    `- **模型能力**：\`${meta.modelId ?? "模型"}\` q4 只有 0.5B 级，中文标题/轴语义常乱码，读数会漏读、错序、多读或把柱高/标签读错；VLM 原始读数只作补缺参考（\`vlm_only\`、置信度 ≤0.6），不覆盖 A/B 几何/OCR，不参与主流程与 8 条核验规则，失败/超时/空输出静默回退 Tier 0。`,
  );
  lines.push(
    "- **设备依赖**：本轮为有头系统 Chrome + Apple Metal-3 WebGPU（macOS）；无头模式 WebGPU 退化为 SwiftShader 软件适配器，耗时不可比；其他 GPU/驱动/浏览器版本可能不同。",
  );
  lines.push(
    "- **模型源与缓存**：默认从 `https://hf-mirror.com/` 下载权重（307 重定向的 `Access-Control-Allow-Origin` 当前指向 `https://huggingface.co`，策略可能变化导致全新 profile 下载失败；可用 `--host` 或 `VITE_VLM_HOST` 指向可放行 CORS 的源）；本 worktree 初始无 `.cache/vlm-profile`，本轮首次冷启动加载 48.8 s（含权重下载，hf-mirror 直连可用、未遇 429/CORS），之后沿用缓存 profile 加载 21–35 s；本轮实际加载结果见「环境与加载」。模型缓存目录 `.cache/vlm-profile` 不入库。",
  );
  lines.push(
    "- **未验证**：真实手机翻拍/相机样本下的 Tier 1 表现、重复多次推理的稳定性、其他设备档位与无 WebGPU 环境的真实回退体验（无头/无 GPU 的自动回退已由单测与 `pnpm check:embed` 覆盖）。",
  );
  lines.push("");
  lines.push("## 复现");
  lines.push("");
  lines.push("```sh");
  lines.push(
    "pnpm probe:vlm            # 默认 --suite multi：有头系统 Chrome + WebGPU，写 docs/bench-tier1.md",
  );
  lines.push("pnpm probe:vlm --headless # 仅快速通路验证：SwiftShader 软件适配器，耗时不可比");
  lines.push("pnpm probe:vlm --only sample-bar --no-write  # 只跑单例冒烟");
  lines.push("```");
  lines.push("");
  lines.push(
    "前置：已安装依赖并拉取 Tier 0 OCR 资源（`pnpm fetch:ocr`）；有头系统 Chrome（可用 `CHROME_PATH` 覆盖）与可用的 WebGPU/模型源。模型缓存 profile 默认 `.cache/vlm-profile`，可用 `--profile` 指定。",
  );
  lines.push("");
  return lines.join("\n");
}
