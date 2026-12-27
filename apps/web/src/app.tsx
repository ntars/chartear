import { CHART_IR_VERSION } from "@chartear/ir";

/**
 * 阶段 0 骨架界面。
 * 只立骨架与可访问性基线，不假装功能已可用：
 * W1 接入上传 → 几何/OCR → Chart-IR → 首句播报；W2 接入探索、核验与问答。
 */
export function App() {
  return (
    <main class="app" aria-labelledby="app-title">
      <header class="hero">
        <h1 id="app-title">
          听图 <span lang="en">ChartEar</span>
        </h1>
        <p class="tagline">图表的屏幕阅读器：可听、可摸、可问、可核验。</p>
        <p class="privacy">所有识别都在你的浏览器里完成；图片不上传、不保存、不用于训练。</p>
      </header>

      <section class="actions" aria-labelledby="actions-title">
        <h2 id="actions-title">开始</h2>
        <div class="action-grid">
          <button type="button" class="action" disabled aria-describedby="wip-note">
            拍照 / 上传图表
          </button>
          <button type="button" class="action" disabled aria-describedby="wip-note">
            听示例图
          </button>
          <button type="button" class="action" disabled aria-describedby="wip-note">
            最近记录
          </button>
        </div>
        <p id="wip-note" class="note" role="status">
          阶段 0 骨架：入口与无障碍基线已就位；W1 接入上传、几何、OCR 与首句播报。
        </p>
      </section>

      <footer class="meta">
        <span>v1.0.0-alpha.0</span>
        <span>Chart-IR v{CHART_IR_VERSION}</span>
        <span>MIT</span>
      </footer>
    </main>
  );
}
