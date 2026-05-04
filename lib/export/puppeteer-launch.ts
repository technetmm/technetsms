import type { LaunchOptions } from "puppeteer";
import puppeteer from "puppeteer";
import { existsSync } from "node:fs";

const BASE_ARGS = ["--allow-file-access-from-files", "--no-sandbox"];

function normalizeVercelLambdaRuntimeEnv() {
  if (!process.env.VERCEL) return;
  if (process.env.AWS_EXECUTION_ENV || process.env.AWS_LAMBDA_JS_RUNTIME) return;

  const nodeMajor = Number(process.versions.node.split(".")[0] ?? "0");
  if (nodeMajor >= 20) {
    // Ensure @sparticuz/chromium unpacks AL2023 libs on Vercel Node 20/22.
    process.env.AWS_EXECUTION_ENV = `AWS_Lambda_nodejs${nodeMajor}.x`;
    process.env.AWS_LAMBDA_JS_RUNTIME = `nodejs${nodeMajor}.x`;
  } else if (nodeMajor >= 18) {
    process.env.AWS_EXECUTION_ENV = "AWS_Lambda_nodejs18.x";
    process.env.AWS_LAMBDA_JS_RUNTIME = "nodejs18.x";
  }
}

export async function getPuppeteerLaunchOptions(): Promise<LaunchOptions> {
  if (process.env.VERCEL) {
    normalizeVercelLambdaRuntimeEnv();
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
