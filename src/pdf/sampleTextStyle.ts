import type { PDFPageProxy } from "pdfjs-dist";
import { closestTextFont } from "../core/annotations/textFonts";
import { clamp, type Point, type Rotation } from "../core/geometry";
import type { SampledTextStyle } from "../core/pages/PageSource";
import { pdfjs } from "./pdfjs";

const COLOR_SAMPLE_SCALE = 3;
const COLOR_SAMPLE_RADIUS = 8;

export async function sampleTextStyle(
  page: PDFPageProxy,
  point: Point,
  rotation: Rotation,
): Promise<SampledTextStyle | null> {
  const viewport = page.getViewport({ scale: 1 / page.userUnit, rotation });
  if (point.x < 0 || point.y < 0 || point.x >= viewport.width || point.y >= viewport.height) return null;

  const { items, styles } = await page.getTextContent();
  const text = items.filter((item) => "str" in item && item.str.trim());
  let match: { fontName: string; fontSize: number; distance: number } | undefined;
  for (const item of text) {
    if (!("transform" in item)) continue;
    const style = styles[item.fontName];
    const [a = 0, b = 0, c = 0, d = 0, x = 0, y = 0] = pdfjs.Util.transform(viewport.transform, item.transform);
    const fontSize = Math.hypot(c, d);
    const angle = Math.atan2(b, a) + (style?.vertical ? Math.PI / 2 : 0);
    const dx = point.x - x;
    const dy = point.y - y;
    const along = dx * Math.cos(angle) + dy * Math.sin(angle);
    const across = -dx * Math.sin(angle) + dy * Math.cos(angle);
    const width = style?.vertical ? item.height : item.width;
    const top = -fontSize * clamp(style?.ascent || 0.8, 0.5, 1.2);
    const bottom = fontSize * clamp(Math.abs(style?.descent || 0.2), 0.1, 0.5);
    const distance = Math.hypot(along - clamp(along, 0, width), across - clamp(across, top, bottom));
    if (fontSize > 0 && distance <= 2 && (!match || distance < match.distance)) {
      match = { fontName: item.fontName, fontSize, distance };
    }
  }

  if (!match && text.length) return null;
  const color = await sampleColor(page, point, rotation, match ? COLOR_SAMPLE_RADIUS : 0);
  if (!color) return null;
  if (!match) return { color };

  // Rendering resolves the font objects referenced by getTextContent's internal font names.
  const info: { name?: string; bold?: boolean; italic?: boolean } | undefined = page.commonObjs.has(match.fontName)
    ? page.commonObjs.get(match.fontName)
    : undefined;
  return {
    color,
    font: closestTextFont(info?.name ?? "", styles[match.fontName]?.fontFamily ?? "", info),
    fontSize: Math.max(0.1, Math.round(match.fontSize * 10) / 10),
  };
}

async function sampleColor(page: PDFPageProxy, point: Point, rotation: Rotation, radius: number): Promise<string | null> {
  const canvas = document.createElement("canvas");
  const viewport = page.getViewport({ scale: COLOR_SAMPLE_SCALE / page.userUnit, rotation });
  const left = Math.max(0, Math.floor((point.x - radius) * COLOR_SAMPLE_SCALE));
  const top = Math.max(0, Math.floor((point.y - radius) * COLOR_SAMPLE_SCALE));
  canvas.width = Math.min(Math.ceil(viewport.width) - left, radius * 2 * COLOR_SAMPLE_SCALE + 1);
  canvas.height = Math.min(Math.ceil(viewport.height) - top, radius * 2 * COLOR_SAMPLE_SCALE + 1);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;

  await page.render({ canvasContext: context, viewport, transform: [1, 0, 0, 1, -left, -top] }).promise;
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const colors = new Map<number, number>();
  let background = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const color = ((pixels[i] ?? 0) << 16) | ((pixels[i + 1] ?? 0) << 8) | (pixels[i + 2] ?? 0);
    const count = (colors.get(color) ?? 0) + 1;
    colors.set(color, count);
    if (count > (colors.get(background) ?? 0)) background = color;
  }

  // The modal colour is usually paper. Antialiased pixels lie between it and the ink.
  let foreground = background;
  let greatestDistance = 0;
  for (const color of colors.keys()) {
    const distance = ((color >> 16) - (background >> 16)) ** 2 +
      (((color >> 8) & 255) - ((background >> 8) & 255)) ** 2 + ((color & 255) - (background & 255)) ** 2;
    if (distance > greatestDistance) {
      greatestDistance = distance;
      foreground = color;
    }
  }
  return radius && greatestDistance < 36 ? null : `#${foreground.toString(16).padStart(6, "0")}`;
}
