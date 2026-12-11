import { decodePDFRawStream, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, type PDFContext } from "@cantoo/pdf-lib";

const LONG_EDGE = 1600;
const JPEG_QUALITY = 0.72;
const MIN_SAVINGS = 256;
const MAX_RAW_PIXELS = 24_000_000;
const IMAGE = PDFName.of("Image");
const DCT = PDFName.of("DCTDecode");
const FLATE = PDFName.of("FlateDecode");
const RGB = PDFName.of("DeviceRGB");
const GRAY = PDFName.of("DeviceGray");
const SKIPPED_KEYS = ["ImageMask", "Mask", "SMask", "SMaskInData", "Matte", "Decode", "Alternates", "F"].map(PDFName.of);

/** Recompresses compatible image streams in place. Page content and image references stay intact. */
export async function compressImages(context: PDFContext): Promise<number> {
  const images: [PDFRef, PDFRawStream][] = [];
  const masks = new Set<PDFRef>();
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.dict.lookup(PDFName.of("Subtype")) !== IMAGE) continue;
    images.push([ref, object]);
    for (const key of ["Mask", "SMask"]) {
      const mask = object.dict.get(PDFName.of(key));
      if (mask instanceof PDFRef) masks.add(mask);
    }
  }

  let bytesSaved = 0;
  for (const [ref, image] of images) {
    if (masks.has(ref) || image.getContentsSize() <= MIN_SAVINGS || SKIPPED_KEYS.some((key) => image.dict.has(key))) continue;
    try {
      const candidate = await recompressImage(image);
      if (!candidate) continue;
      const savings = image.getContentsSize() - candidate.bytes.length;
      if (savings < MIN_SAVINGS) continue;
      const dict = image.dict.clone(context);
      dict.set(PDFName.of("Width"), PDFNumber.of(candidate.width));
      dict.set(PDFName.of("Height"), PDFNumber.of(candidate.height));
      dict.set(PDFName.of("ColorSpace"), RGB);
      dict.set(PDFName.of("Filter"), DCT);
      dict.delete(PDFName.of("DecodeParms"));
      context.assign(ref, PDFRawStream.of(dict, candidate.bytes));
      bytesSaved += savings;
    } catch {
      // Keep the original if a stream can't be decoded or the browser can't encode it.
    }
  }
  return bytesSaved;
}

async function recompressImage(image: PDFRawStream) {
  const { dict } = image;
  const width = numberIn(dict, "Width");
  const height = numberIn(dict, "Height");
  const space = dict.lookup(PDFName.of("ColorSpace"));
  const filter = dict.lookup(PDFName.of("Filter"));
  const params = dict.lookup(PDFName.of("DecodeParms"));
  if (!Number.isSafeInteger(width) || width <= 0 || !Number.isSafeInteger(height) || height <= 0 ||
      numberIn(dict, "BitsPerComponent") !== 8 || (space !== RGB && space !== GRAY)) return null;

  const scale = Math.min(1, LONG_EDGE / Math.max(width, height));
  const dest = { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
  let source: Blob | ImageData;
  if (filter === DCT && !params) {
    source = new Blob([new Uint8Array(image.getContents())], { type: "image/jpeg" });
  } else if ((filter === FLATE || (!filter && !params)) && width * height <= MAX_RAW_PIXELS) {
    const channels = space === RGB ? 3 : 1;
    const pixels = readPixels(image, width, height, channels, params);
    if (!pixels) return null;
    source = new ImageData(width, height);
    for (let i = 0, j = 0; i < source.data.length; i += 4, j += channels) {
      source.data[i] = pixels[j]!;
      source.data[i + 1] = pixels[j + (channels === 3 ? 1 : 0)]!;
      source.data[i + 2] = pixels[j + channels - 1]!;
      source.data[i + 3] = 255;
    }
  } else {
    return null;
  }

  const bitmap = await createImageBitmap(source, {
    imageOrientation: "none", colorSpaceConversion: "none", resizeQuality: "high",
    resizeWidth: dest.width, resizeHeight: dest.height,
  });
  const canvas = document.createElement("canvas");
  canvas.width = dest.width;
  canvas.height = dest.height;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, dest.width, dest.height);
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    return jpeg?.type === "image/jpeg" ? { ...dest, bytes: new Uint8Array(await jpeg.arrayBuffer()) } : null;
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

function readPixels(image: PDFRawStream, width: number, height: number, channels: number, params: unknown) {
  if (params && !(params instanceof PDFDict)) return null;
  const predictor = params instanceof PDFDict ? numberIn(params, "Predictor", 1) : 1;
  if (predictor !== 1 && params instanceof PDFDict && (
    numberIn(params, "Colors", 1) !== channels || numberIn(params, "Columns", 1) !== width ||
    numberIn(params, "BitsPerComponent", 8) !== 8
  )) return null;

  const rowBytes = width * channels;
  const pngPredictor = predictor >= 10 && predictor <= 15;
  if (predictor !== 1 && predictor !== 2 && !pngPredictor) return null;
  const expectedLength = height * (rowBytes + (pngPredictor ? 1 : 0));
  const bytes = decodePDFRawStream(image).getBytes(expectedLength + 1);
  if (bytes.length !== expectedLength) return null;
  if (predictor === 1) return bytes;
  if (predictor === 2) {
    for (let row = 0; row < bytes.length; row += rowBytes) {
      for (let i = row + channels; i < row + rowBytes; i++) bytes[i] = bytes[i]! + bytes[i - channels]!;
    }
    return bytes;
  }

  const pixels = new Uint8Array(height * rowBytes);
  let offset = 0;
  for (let row = 0; row < height; row++) {
    const filter = bytes[offset++]!;
    if (filter > 4) return null;
    for (let column = 0; column < rowBytes; column++) {
      const i = row * rowBytes + column;
      const left = column < channels ? 0 : pixels[i - channels]!;
      const above = row === 0 ? 0 : pixels[i - rowBytes]!;
      const upperLeft = row === 0 || column < channels ? 0 : pixels[i - rowBytes - channels]!;
      let add = 0;
      if (filter === 1) add = left;
      if (filter === 2) add = above;
      if (filter === 3) add = (left + above) >>> 1;
      if (filter === 4) add = paeth(left, above, upperLeft);
      pixels[i] = bytes[offset++]! + add;
    }
  }
  return pixels;
}

function paeth(left: number, above: number, upperLeft: number): number {
  const leftDistance = Math.abs(above - upperLeft);
  const aboveDistance = Math.abs(left - upperLeft);
  const diagonalDistance = Math.abs(left + above - 2 * upperLeft);
  if (leftDistance <= aboveDistance && leftDistance <= diagonalDistance) return left;
  return aboveDistance <= diagonalDistance ? above : upperLeft;
}

function numberIn(dict: PDFDict, key: string, fallback = 0): number {
  const value = dict.lookup(PDFName.of(key));
  return value instanceof PDFNumber ? value.asNumber() : fallback;
}
