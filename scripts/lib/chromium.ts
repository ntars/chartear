import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

/** 定位可用的 Chromium/Chrome：CHROME_PATH → playwright 缓存 → 系统安装路径。 */
export function findChromium(): string | undefined {
  const fromEnv = process.env.CHROME_PATH;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const candidates: string[] = [];
  try {
    candidates.push(chromium.executablePath());
  } catch {
    // 未安装对应版本的浏览器时忽略
  }
  const caches = [
    join(homedir(), "Library/Caches/ms-playwright"),
    join(homedir(), ".cache/ms-playwright"),
  ];
  for (const base of caches) {
    if (!existsSync(base)) continue;
    const dirs = readdirSync(base)
      .filter((name) => name.startsWith("chromium"))
      .sort()
      .reverse();
    for (const dir of dirs) {
      const sub = join(base, dir);
      if (dir.startsWith("chromium_headless_shell")) {
        candidates.push(
          join(sub, "chrome-headless-shell-mac-arm64/chrome-headless-shell"),
          join(sub, "chrome-headless-shell-mac-x64/chrome-headless-shell"),
          join(sub, "chrome-headless-shell-linux64/chrome-headless-shell"),
          join(sub, "chrome-headless-shell-linux/chrome-headless-shell"),
        );
      } else {
        candidates.push(
          join(
            sub,
            "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
          ),
          join(sub, "chrome-mac/Chromium.app/Contents/MacOS/Chromium"),
          join(sub, "chrome-linux64/chrome"),
          join(sub, "chrome-linux/chrome"),
        );
      }
    }
  }
  candidates.push(
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  );
  return candidates.find((candidate) => existsSync(candidate));
}
