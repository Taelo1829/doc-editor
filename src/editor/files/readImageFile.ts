import type { ImageMimeType } from "../../core/annotations/types";
import type { PendingImage } from "../../core/store/uiState";

const PDF_READY_TYPES: ReadonlySet<string> = new Set<ImageMimeType>(["image/png", "image/jpeg"]);

/**
 * Reads an image file for use in the editor. PDFs can only embed PNG and JPEG,
 * so other formats (WebP, GIF, SVG…) are converted to PNG first.
 */
export async function readImageFile(file: File, { normalizeJpeg = false } = {}): Promise<PendingImage> {
  if (!file.type.startsWith("image/")) {
    throw new Error(`${file.name} isn't an image.`);
  }
  const dataUrl = await readAsDataUrl(file);
  const element = await loadImage(dataUrl, file.name);
  const size = { width: element.naturalWidth, height: element.naturalHeight };
  if (!size.width || !size.height) throw new Error(`Couldn't read the dimensions of ${file.name}.`);

  // JPEG orientation metadata is applied by the browser but ignored by PDF readers.
  if (PDF_READY_TYPES.has(file.type) && !(normalizeJpeg && file.type === "image/jpeg")) {
    return { dataUrl, mimeType: file.type as ImageMimeType, ...size };
  }
  return { dataUrl: convertToPng(element, file.name), mimeType: "image/png", ...size };
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error(`Couldn't read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function loadImage(source: string, fileName: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Couldn't load ${fileName} as an image.`));
    image.src = source;
  });
}

function convertToPng(image: HTMLImageElement, fileName: string): string {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error(`Couldn't convert ${fileName} to PNG.`);
  context.drawImage(image, 0, 0);
  const dataUrl = canvas.toDataURL("image/png");
  if (dataUrl === "data:,") throw new Error(`Couldn't convert ${fileName} to PNG.`);
  return dataUrl;
}
