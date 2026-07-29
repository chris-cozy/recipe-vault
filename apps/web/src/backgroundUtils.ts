import type { ThemeMode } from "./formUtils";

export interface AccentPalette {
  accent: string;
  accentStrong: string;
  accentSoft: string;
  accentRgb: string;
  accentContrast: string;
}

export interface StoredBackground {
  blob: Blob;
  fileName: string;
}

const backgroundDatabaseName = "recipe-vault-appearance";
const backgroundStoreName = "backgrounds";
const customBackgroundKey = "active-custom-background";
const fallbackHue = 28;

export function accentPaletteForHue(hue: number, theme: ThemeMode): AccentPalette {
  const normalizedHue = ((Math.round(hue) % 360) + 360) % 360;
  const lightness = theme === "dark" ? 68 : 42;
  const strongLightness = theme === "dark" ? 58 : 34;
  const [red, green, blue] = hslToRgb(normalizedHue, theme === "dark" ? 78 : 72, lightness);

  return {
    accent: `hsl(${normalizedHue} 78% ${lightness}%)`,
    accentStrong: `hsl(${normalizedHue} 76% ${strongLightness}%)`,
    accentSoft: `hsl(${normalizedHue} 74% ${theme === "dark" ? 68 : 42}% / ${theme === "dark" ? "0.18" : "0.14"})`,
    accentRgb: `${red} ${green} ${blue}`,
    accentContrast: relativeLuminance(red, green, blue) > 0.52 ? "#10181d" : "#ffffff"
  };
}

export async function analyzeBackgroundAccent(imageUrl: string, theme: ThemeMode): Promise<AccentPalette> {
  if (typeof document === "undefined" || typeof Image === "undefined") {
    return accentPaletteForHue(fallbackHue, theme);
  }

  try {
    const image = await loadImage(imageUrl);
    const canvas = document.createElement("canvas");
    canvas.width = 48;
    canvas.height = 48;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return accentPaletteForHue(fallbackHue, theme);

    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const hueScores = new Array<number>(24).fill(0);

    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 3] < 180) continue;
      const [hue, saturation, lightness] = rgbToHsl(data[index], data[index + 1], data[index + 2]);
      if (lightness < 0.055 || lightness > 0.94) continue;
      const tonalWeight = 1 - Math.abs(lightness - 0.5);
      const score = 0.22 + saturation * 1.8 + tonalWeight * 0.5;
      hueScores[Math.floor(hue / 15) % hueScores.length] += score;
    }

    const dominantIndex = hueScores.reduce((best, score, index) => (score > hueScores[best] ? index : best), 0);
    const dominantHue = dominantIndex * 15 + 7.5;
    return accentPaletteForHue(dominantHue + 180, theme);
  } catch {
    return accentPaletteForHue(fallbackHue, theme);
  }
}

export function applyAccentPalette(palette: AccentPalette, root: HTMLElement = document.documentElement) {
  root.style.setProperty("--accent", palette.accent);
  root.style.setProperty("--accent-strong", palette.accentStrong);
  root.style.setProperty("--accent-soft", palette.accentSoft);
  root.style.setProperty("--accent-rgb", palette.accentRgb);
  root.style.setProperty("--accent-contrast", palette.accentContrast);
}

export async function readStoredBackground(): Promise<StoredBackground | null> {
  if (typeof indexedDB === "undefined") return null;
  const database = await openBackgroundDatabase();
  return new Promise<StoredBackground | null>((resolve, reject) => {
    const request = database.transaction(backgroundStoreName, "readonly").objectStore(backgroundStoreName).get(customBackgroundKey);
    request.onsuccess = () => {
      const result = request.result as StoredBackground | undefined;
      resolve(result?.blob instanceof Blob ? result : null);
    };
    request.onerror = () => reject(request.error);
  }).finally(() => database.close());
}

export async function writeStoredBackground(file: File): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const database = await openBackgroundDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = database
      .transaction(backgroundStoreName, "readwrite")
      .objectStore(backgroundStoreName)
      .put({ blob: file, fileName: file.name }, customBackgroundKey);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  }).finally(() => database.close());
}

export async function clearStoredBackground(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const database = await openBackgroundDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = database.transaction(backgroundStoreName, "readwrite").objectStore(backgroundStoreName).delete(customBackgroundKey);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  }).finally(() => database.close());
}

function openBackgroundDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(backgroundDatabaseName, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(backgroundStoreName)) {
        request.result.createObjectStore(backgroundStoreName);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Unable to analyze the selected background."));
    image.src = url;
  });
}

function rgbToHsl(red: number, green: number, blue: number): [number, number, number] {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const maximum = Math.max(r, g, b);
  const minimum = Math.min(r, g, b);
  const lightness = (maximum + minimum) / 2;
  const delta = maximum - minimum;
  if (delta === 0) return [0, 0, lightness];

  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue = maximum === r ? ((g - b) / delta) % 6 : maximum === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  hue = Math.round(hue * 60);
  if (hue < 0) hue += 360;
  return [hue, saturation, lightness];
}

function hslToRgb(hue: number, saturationPercent: number, lightnessPercent: number): [number, number, number] {
  const saturation = saturationPercent / 100;
  const lightness = lightnessPercent / 100;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const hueSegment = hue / 60;
  const secondary = chroma * (1 - Math.abs((hueSegment % 2) - 1));
  const [r1, g1, b1] =
    hueSegment < 1
      ? [chroma, secondary, 0]
      : hueSegment < 2
        ? [secondary, chroma, 0]
        : hueSegment < 3
          ? [0, chroma, secondary]
          : hueSegment < 4
            ? [0, secondary, chroma]
            : hueSegment < 5
              ? [secondary, 0, chroma]
              : [chroma, 0, secondary];
  const match = lightness - chroma / 2;
  return [Math.round((r1 + match) * 255), Math.round((g1 + match) * 255), Math.round((b1 + match) * 255)];
}

function relativeLuminance(red: number, green: number, blue: number): number {
  const [r, g, b] = [red, green, blue].map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
