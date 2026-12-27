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

export default defineConfig(({ command, mode }) => {
  const single = mode === "single";

  return {
    base: single ? "./" : command === "build" ? "/chartear/" : "/",
    define: { __APP_VERSION__: JSON.stringify(appVersion) },
    plugins: [
      preact(),
      ...(single
        ? [viteSingleFile({ outputFileName: "chartear.html", removeViteModuleLoader: true })]
        : [
            VitePWA({
              registerType: "autoUpdate",
              includeAssets: ["samples/*.svg"],
              // OCR 资源体积大（~8.6MB），不进预缓存；首次使用时按需加载并由浏览器 HTTP 缓存复用
              workbox: { globIgnores: ["ocr/**"] },
              manifest: {
                name: "听图 ChartEar",
                short_name: "听图",
                description: "图表的屏幕阅读器：可听、可摸、可问、可核验",
                lang: "zh-CN",
                start_url: "/chartear/",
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
