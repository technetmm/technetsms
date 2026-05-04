import type { LaunchOptions } from "puppeteer";
import puppeteer from "puppeteer";
import { existsSync } from "node:fs";

const BASE_ARGS = ["--allow-file-access-from-files", "--no-sandbox"];

export async function getPuppeteerLaunchOptions(): Promise<LaunchOptions> {
  if (process.env.VERCEL) {
    const chromiumModule = await import("@sparticuz/chromium");
    const chromium = chromiumModule.default ?? chromiumModule;
    return {
      headless: true,
      executablePath: await chromium.executablePath(),
      args: [...chromium.args, ...BASE_ARGS],
    };
  }

  const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;

  if (executablePath && existsSync(executablePath)) {
    return {
      headless: true,
      executablePath,
      args: BASE_ARGS,
    };
  }

  const managedExecutablePath = puppeteer.executablePath();
  if (managedExecutablePath && existsSync(managedExecutablePath)) {
    return {
      headless: true,
      executablePath: managedExecutablePath,
      args: BASE_ARGS,
    };
  }

  return {
    headless: true,
    args: BASE_ARGS,
  };
}
