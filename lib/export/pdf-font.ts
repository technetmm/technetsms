import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);

let cachedFontPath: string | null | undefined;
const localeFontCache = new Map<string, string | null>();
const fontDataUriCache = new Map<string, string>();

function resolveDefaultPdfFontPath() {
  if (cachedFontPath !== undefined) {
    return cachedFontPath;
  }

  const customEnglishCandidates = [
    path.join(process.cwd(), "assets", "fonts", "Geist.ttf"),
    path.join(process.cwd(), "public", "fonts", "Geist.ttf"),
  ];
  for (const fontPath of customEnglishCandidates) {
    if (existsSync(fontPath)) {
      cachedFontPath = fontPath;
      return cachedFontPath;
    }
  }

  try {
    const nextPackageJson = require.resolve("next/package.json");
    const resolved = path.join(
      path.dirname(nextPackageJson),
      "dist",
      "compiled",
      "@vercel",
      "og",
      "Geist-Regular.ttf",
    );
    if (existsSync(resolved)) {
      cachedFontPath = resolved;
      return cachedFontPath;
    }
  } catch {
    // Fallback below.
  }

  const fallback = path.join(
    process.cwd(),
    "node_modules",
    "next",
    "dist",
    "compiled",
    "@vercel",
    "og",
    "Geist-Regular.ttf",
  );

  cachedFontPath = existsSync(fallback) ? fallback : null;
  return cachedFontPath;
}

function resolveMyanmarPdfFontPath() {
  const candidates = [
    path.join(process.cwd(), "public", "fonts", "NotoSansMyanmar.ttf"),
  ];
  for (const fontPath of candidates) {
    if (existsSync(fontPath)) {
      return fontPath;
    }
  }
  return null;
}

export function getPdfFontPath(locale?: string) {
  const normalizedLocale = (locale || "en").toLowerCase();
  const isMyanmarLocale = normalizedLocale.startsWith("my");
  if (!isMyanmarLocale) {
    return resolveDefaultPdfFontPath();
  }

  const cached = localeFontCache.get("my");
  if (cached !== undefined) {
    return cached ?? resolveDefaultPdfFontPath();
  }

  const myanmarFont = resolveMyanmarPdfFontPath();
  localeFontCache.set("my", myanmarFont);
  return myanmarFont ?? resolveDefaultPdfFontPath();
}

export function getPdfFontDataUri(locale?: string) {
  const fontPath = getPdfFontPath(locale);
  if (!fontPath) return null;

  const cached = fontDataUriCache.get(fontPath);
  if (cached) return cached;

  const fontBuffer = readFileSync(fontPath);
  const dataUri = `data:font/ttf;base64,${fontBuffer.toString("base64")}`;
  fontDataUriCache.set(fontPath, dataUri);
  return dataUri;
}
