import type { ImageAnnotation } from "../../core/annotations/types";
import type { PageEntry } from "../../core/document/DocumentState";
import { rotateSize, type Rect, type Size } from "../../core/geometry";
import { createId } from "../../core/ids";
import type { PendingImage } from "../../core/store/uiState";
import { A4_SIZE, BlankPageSource } from "../../pdf/BlankPageSource";

interface Photo extends PendingImage {
  readonly name: string;
}

export function createPhotoPage(first: Photo, rest: readonly Photo[]): {
  page: PageEntry;
  annotations: ImageAnnotation[];
} {
  const photos = [first, ...rest];
  const isSingle = photos.length === 1;
  const size = rotateSize(A4_SIZE, isSingle && first.width > first.height ? 90 : 0);
  const source = new BlankPageSource(size, isSingle ? first.name : `${photos.length} photos`);
  const page: PageEntry = { id: createId("page"), source, userRotation: 0 };
  const columns = Math.ceil(Math.sqrt(photos.length));
  const rows = Math.ceil(photos.length / columns);
  const cell = { width: size.width / columns, height: size.height / rows };
  const inset = isSingle ? 0 : Math.min(12, cell.width / 8, cell.height / 8);

  const annotations = photos.map((photo, index): ImageAnnotation => {
    const row = Math.floor(index / columns);
    const photosInRow = Math.min(columns, photos.length - row * columns);
    const rowOffset = (columns - photosInRow) * cell.width / 2;
    const frame = {
      x: rowOffset + (index % columns) * cell.width + inset,
      y: row * cell.height + inset,
      width: cell.width - 2 * inset,
      height: cell.height - 2 * inset,
    };
    return {
      id: createId("img"),
      pageId: page.id,
      type: "image",
      dataUrl: photo.dataUrl,
      mimeType: photo.mimeType,
      rect: fitImage(photo, frame),
      rotation: 0,
    };
  });
  return { page, annotations };
}

function fitImage(image: Size, frame: Rect): Rect {
  const scale = Math.min(frame.width / image.width, frame.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return {
    x: frame.x + (frame.width - width) / 2,
    y: frame.y + (frame.height - height) / 2,
    width,
    height,
  };
}
