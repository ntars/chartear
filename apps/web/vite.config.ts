import { readFileSync } from "node:fs";
import preact from "@preact/preset-vite";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { viteSingleFile } from "vite-plugin-singlefile";

const appVersion = (() => {
  try {
    const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8")) as {
      version?: unknown;
    };
    return typeof pkg.version === "string" ? pkg.version : "0.0.0";
  } catch {
    return "0.0.0";
  }
})();

/**
 * 部署基路径：单文件用相对路径；PWA 构建与预览默认 `/chartear/`（GitHub Pages 项目页）；
 * 根域名部署（EdgeOne Pages 等）用环境变量 `VITE_BASE=/`；开发服务器默认 `/`。
 */
function resolveBase(single: boolean, isBuildOrPreview: boolean): string {
  if (single) return "./";
  const raw = process.env.VITE_BASE ?? (isBuildOrPreview ? "/chartear/" : "/");
  if (raw === "./" || raw === "/") return raw;
  return `${raw.replace(/\/+$/, "")}/`;
}

export default defineConfig(({ command, mode, isPreview }) => {
  const single = mode === "single";
  const base = resolveBase(single, command === "build" || isPreview === true);

  return {
    base,
    define: { __APP_VERSION__: JSON.stringify(appVersion) },
    plugins: [
      preact(),
      ...(single
        ? [viteSingleFile({ outputFileName: "chartear.html", removeViteModuleLoader: true })]
        : [
            VitePWA({
              registerType: "autoUpdate",
              includeAssets: ["samples/*.svg"],
              // OCR 资源体积大（~14MB，中文用高精度语言包），不进预缓存；首次使用时按需加载并由浏览器 HTTP 缓存复用
              workbox: { globIgnores: ["ocr/**"] },
              manifest: {
                name: "听图 ChartEar",
                short_name: "听图",
                description: "图表的屏幕阅读器：可听、可摸、可问、可核验",
                lang: "zh-CN",
                start_url: base,
                display: "standalone",
                background_color: "#ffffff",
                theme_color: "#111827",
              },
            }),
          ]),
    ],
    build: {
      target: "es2022",
      outDir: single ? "dist-single" : "dist",
    },
  };
});
