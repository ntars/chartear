import { useEffect, useRef } from "preact/hooks";
import {
  conflictPointIndices,
  createExplorer,
  type AudioEngine,
  type Explorer,
} from "@chartear/media";
import { point as narratePoint } from "@chartear/narrate";
import type { Settings } from "../settings";
import type { ChartState } from "../types";

interface ExplorePanelProps {
  chart: ChartState;
  settings: Settings;
  audio: AudioEngine;
  transcript: string;
  hoverIndex: number | null;
  pinnedIndex: number | null;
  /** 核验面板「在图上定位」：序号变化即定位并钉住该点（同一序号重复点击也会重触发）。 */
  locate?: { index: number; seq: number } | null;
  onSpeak: (text: string) => void;
  onStopSpeaking: () => void;
  onReplayOverview: () => void;
  onExportJson: () => void;
  onExportHtml: () => void;
  onHoverChange: (index: number | null) => void;
  onPinChange: (index: number | null) => void;
  onBoundaryText: () => void;
}

const TYPE_LABEL: Record<ChartState["ir"]["chartType"], string> = {
  bar: "柱状图",
  line: "折线图",
  pie: "饼图",
  unknown: "图表",
};

const COUNT_WORD: Record<ChartState["ir"]["chartType"], string> = {
  bar: "根",
  line: "个点",
  pie: "块",
  unknown: "个",
};

export function ExplorePanel(props: ExplorePanelProps) {
  const { chart, settings, audio, transcript, hoverIndex, pinnedIndex } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const explorerRef = useRef<Explorer | null>(null);
  const ir = chart.ir;
  const type = ir.chartType;
  const conflictPoints = conflictPointIndices(ir, ir.verification.conflicts);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = chart.bitmap.width;
    canvas.height = chart.bitmap.height;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(chart.bitmap, 0, 0);
    }
    const explorer = createExplorer(canvas, ir, {
      audio,
      dwellMs: settings.dwellMs,
      pitchMinMidi: settings.pitchMinMidi,
      pitchMaxMidi: settings.pitchMaxMidi,
      bitmap: chart.bitmap,
      conflicts: ir.verification.conflicts,
      callbacks: {
        onSpeak: (text) => props.onSpeak(text),
        onHover: (info) => props.onHoverChange(info.pointIndex),
        onPin: (info) => props.onPinChange(info ? info.pointIndex : null),
        onBoundary: () => props.onBoundaryText(),
      },
      describePoint: (seriesIndex, pointIndex) => narratePoint(ir, seriesIndex, pointIndex),
    });
    explorerRef.current = explorer;
    return () => {
      explorer.destroy();
      explorerRef.current = null;
    };
  }, [chart, ir, settings.dwellMs, settings.pitchMinMidi, settings.pitchMaxMidi, audio]);

  // 核验面板点「在图上定位」：把探索画布钉到该点并朗读（切页签由 app.tsx 负责）
  useEffect(() => {
    const target = props.locate;
    if (!target) return;
    const explorer = explorerRef.current;
    if (!explorer) return;
    explorer.pinPoint(target.index);
    document.getElementById("explore-canvas")?.focus();
  }, [props.locate]);

  const hint =
    type === "pie"
      ? `在扇形上滑动手指或鼠标：音高随占比变化，声像随扇形位置变化；停住 ${settings.dwellMs} 毫秒读出这一块；轻点钉住。键盘：方向键选块、空格朗读。`
      : type === "line"
        ? `在图上滑动手指或鼠标：音高随数值变化，滑过折点时连续滑音；停住 ${settings.dwellMs} 毫秒读出该点；轻点钉住。键盘：方向键选点、空格朗读。`
        : `在图上滑动手指或鼠标：音高随数值变化，声像随左右位置变化；停住 ${settings.dwellMs} 毫秒读出该根柱；轻点钉住。键盘：方向键选点、空格朗读。`;

  const current =
    pinnedIndex !== null
      ? `已钉住第 ${pinnedIndex + 1} ${COUNT_WORD[type]}${ir.series[0]?.points[pinnedIndex]?.label ? `（${ir.series[0]?.points[pinnedIndex]?.label}）` : ""}，再点一次取消`
      : hoverIndex !== null
        ? `第 ${hoverIndex + 1} ${COUNT_WORD[type]}`
        : "未选中";
  const activeIndex = pinnedIndex ?? hoverIndex;
  const activeHasConflict = activeIndex !== null && conflictPoints.includes(activeIndex);

  return (
    <section id="explore-panel" class="panel result" role="tabpanel" aria-labelledby="mode-explore">
      <h2 id="result-title">{TYPE_LABEL[type]}探索</h2>
      <p class="hint" id="explore-hint">
        {hint}
      </p>
      <div class="canvas-wrap">
        <canvas
          ref={canvasRef}
          id="explore-canvas"
          class="chart-canvas"
          tabIndex={0}
          role="application"
          aria-label={`${TYPE_LABEL[type]}探索区域：用方向键在${type === "pie" ? "块" : "点"}之间移动，空格钉住并朗读`}
          aria-describedby={
            conflictPoints.length > 0 ? "explore-hint explore-legend" : "explore-hint"
          }
        />
      </div>
      {conflictPoints.length > 0 && (
        <p class="overlay-legend" id="explore-legend">
          <span class="swatch conflict" aria-hidden="true" />
          红圈：核验有冲突的点（{conflictPoints.length} 个）
          <span class="swatch hover" aria-hidden="true" />
          蓝圈：当前指向
          <span class="swatch pinned" aria-hidden="true" />
          绿圈：已钉住
        </p>
      )}
      <div class="toolbar">
        <button type="button" class="action small" onClick={props.onReplayOverview}>
          重听概览
        </button>
        <button type="button" class="action small" onClick={props.onStopSpeaking}>
          停止朗读
        </button>
        <button type="button" class="action small" onClick={props.onExportJson}>
          导出 JSON
        </button>
        <button type="button" class="action small" onClick={props.onExportHtml}>
          导出 HTML 报告
        </button>
      </div>
      {/* 可见的文字记录；读屏播报由 app.tsx 顶部常驻 aria-live 状态区负责，避免重复朗读 */}
      <p class="transcript">{transcript || "（还没有播报）"}</p>
      <p class="meta-line">
        {chart.fromHistory || chart.timings.totalMs === 0
          ? "从本机历史记录打开"
          : `总耗时 ${chart.timings.totalMs} ms（几何 ${chart.timings.geoMs} ms · OCR ${chart.timings.ocrMs} ms · 融合核验 ${chart.timings.fuseMs} ms）`}
        {" · "}当前：{current}
        {activeHasConflict && <span class="note warn">（该点核验有冲突，图上红圈标出）</span>}
      </p>
      {chart.ocrError && (
        <p class="note warn">文字识别未完成：{chart.ocrError}（已降级为仅几何，数值可能缺失）</p>
      )}
    </section>
  );
}
