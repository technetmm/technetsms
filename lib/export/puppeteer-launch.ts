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

function ensureLambdaLibraryPath() {
  if (!process.env.VERCEL) return;

  const existing = process.env.LD_LIBRARY_PATH ?? "";
  const parts = existing
    .split(":")
    .map((part) => part.trim())
    .filter(Boolean);

  const required = [
    "/tmp/al2023/lib",
    "/tmp/aws/lib",
    "/var/task/lib",
    "/var/lang/lib",
    "/lib64",
    "/usr/lib64",
  ];

  for (const path of required) {
    if (!parts.includes(path)) parts.unshift(path);
  }

  process.env.LD_LIBRARY_PATH = parts.join(":");
}

export async function getPuppeteerLaunchOptions(): Promise<LaunchOptions> {
  if (process.env.VERCEL) {
    normalizeVercelLambdaRuntimeEnv();
    ensureLambdaLibraryPath();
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
