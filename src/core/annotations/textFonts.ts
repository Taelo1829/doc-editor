const FONT_FAMILIES = {
  sans: ["Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique"],
  serif: ["Times-Roman", "Times-Bold", "Times-Italic", "Times-BoldItalic"],
  mono: ["Courier", "Courier-Bold", "Courier-Oblique", "Courier-BoldOblique"],
} as const;

export const TEXT_FONTS = Object.values(FONT_FAMILIES).flat();

export type TextFont = (typeof TEXT_FONTS)[number];
export const DEFAULT_TEXT_FONT: TextFont = "Helvetica";

export function closestTextFont(
  name: string,
  family: string,
  { bold, italic }: { bold?: boolean; italic?: boolean } = {},
): TextFont {
  const compactName = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const isBold = bold || /bold|black|heavy|demi/.test(compactName);
  const isItalic = italic || /italic|oblique/.test(compactName);
  const offset = (isBold ? 1 : 0) + (isItalic ? 2 : 0);
  const isMono = family === "monospace" || /courier|mono|consolas|typewriter/.test(compactName);
  const isSerif = family === "serif" || /times|georgia|garamond|palatino|cambria|baskerville/.test(compactName);
  const variants = isMono ? FONT_FAMILIES.mono : isSerif ? FONT_FAMILIES.serif : FONT_FAMILIES.sans;
  return variants[offset] ?? variants[0];
}
