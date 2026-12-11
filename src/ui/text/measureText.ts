import { DEFAULT_TEXT_FONT, type TextFont } from "../../core/annotations/textFonts";

export function textFontCss(font: TextFont = DEFAULT_TEXT_FONT) {
  return {
    fontFamily: font.startsWith("Times") ? "'Times New Roman', 'Liberation Serif', serif"
      : font.startsWith("Courier") ? "'Courier New', 'Liberation Mono', monospace"
        : "Helvetica, Arial, 'Liberation Sans', sans-serif",
    fontStyle: /Italic|Oblique/.test(font) ? "italic" as const : "normal" as const,
    fontWeight: font.includes("Bold") ? "bold" as const : "normal" as const,
  };
}

let measuringContext: CanvasRenderingContext2D | null = null;

function context(): CanvasRenderingContext2D | null {
  measuringContext ??= document.createElement("canvas").getContext("2d");
  return measuringContext;
}

/** Width of a single line of annotation text, in the same units as `fontSize`. */
export function measureTextWidth(text: string, fontSize: number, font?: TextFont): number {
  const ctx = context();
  if (!ctx) {
    return text.length * fontSize * 0.5;
  }
  const { fontStyle, fontWeight, fontFamily } = textFontCss(font);
  ctx.font = `${fontStyle} ${fontWeight} ${fontSize}px ${fontFamily}`;
  return ctx.measureText(text).width;
}
