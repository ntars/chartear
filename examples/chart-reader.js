/**
 * <chart-reader>：把听图 ChartEar 的离线单文件包（chartear.html）封装成可嵌入的 Web Component。
 *
 * 用法（与 chartear.html 同目录托管）：
 *   <script type="module" src="./chart-reader.js"></script>
 *   <chart-reader src="./chartear.html" height="600" title="听图 ChartEar 图表阅读器"></chart-reader>
 *
 * 属性：
 *   src     离线包入口，默认 "./chartear.html"
 *   height  嵌入高度（px），默认 640；也接受外部 CSS 覆盖（内联高度仅在属性变化时写入）
 *   title   iframe 的可访问名称，默认 "听图 ChartEar 图表阅读器"
 *
 * 事件（bubbles + composed，从元素冒泡）：
 *   chartear-ready    iframe 加载完成（detail: { src }）
 *   chartear-result   iframe 内分析完成（detail: { type, chartType, pointCount, summary, verification }）
 *   chartear-error    iframe 内分析失败（detail: { type, message }）
 *
 * Shadow DOM 内只有一个 iframe；分析结果经 iframe 内 postMessage（targetOrigin "*"）回传，父页面无需与离线包同源。
 */
const DEFAULT_HEIGHT = 640;
const DEFAULT_TITLE = "听图 ChartEar 图表阅读器";
const SRC_DEFAULT = "./chartear.html";

class ChartReader extends HTMLElement {
  static observedAttributes = ["src", "title", "height"];

  #iframe;
  #onMessage = (event) => {
    const iframe = this.#iframe;
    if (!iframe || event.source !== iframe.contentWindow) return;
    const data = event.data;
    if (!data || typeof data !== "object" || typeof data.type !== "string") return;
    if (!data.type.startsWith("chartear:")) return;
    const name = `chartear-${data.type.slice("chartear:".length)}`;
    const detail = data.type === "chartear:ready" ? { ...data, src: this.src } : data;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  };
  #onLoad = () => {
    this.#onMessage({ source: this.#iframe?.contentWindow, data: { type: "chartear:ready" } });
  };

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = [
      ":host { display: block; width: 100%; }",
      "iframe { display: block; width: 100%; height: 100%; border: 0; border-radius: inherit; }",
    ].join("\n");
    this.#iframe = document.createElement("iframe");
    this.#iframe.setAttribute("allow", "microphone");
    this.#iframe.setAttribute("referrerpolicy", "no-referrer");
    this.#iframe.addEventListener("load", this.#onLoad);
    root.append(style, this.#iframe);
  }

  connectedCallback() {
    window.addEventListener("message", this.#onMessage);
    this.#sync();
  }

  disconnectedCallback() {
    window.removeEventListener("message", this.#onMessage);
  }

  attributeChangedCallback() {
    this.#sync();
  }

  get src() {
    return this.getAttribute("src")?.trim() || SRC_DEFAULT;
  }

  get height() {
    const raw = Number(this.getAttribute("height"));
    return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_HEIGHT;
  }

  get title() {
    return this.getAttribute("title")?.trim() || DEFAULT_TITLE;
  }

  #sync() {
    if (!this.#iframe) return;
    const height = this.height;
    if (this.style.height !== `${height}px`) this.style.height = `${height}px`;
    this.#iframe.title = this.title;
    const src = this.src;
    if (this.#iframe.getAttribute("src") !== src) this.#iframe.setAttribute("src", src);
  }
}

if (!customElements.get("chart-reader")) {
  customElements.define("chart-reader", ChartReader);
}

export { ChartReader };
