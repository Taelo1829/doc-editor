import type { PDFPage } from "@cantoo/pdf-lib";
import { rotateSize, type Rotation, type Size } from "../core/geometry";
import { createId } from "../core/ids";
import type { ExportSession, PageSource, RenderRequest } from "../core/pages/PageSource";
import type { PendingImage } from "../core/store/uiState";
import { A4_SIZE } from "./BlankPageSource";

export class ImagePageSource implements PageSource {
  readonly key = createId("image");
  readonly intrinsicRotation: Rotation = 0;
  readonly openedWithPassword = null;
  readonly size: Size;
  private readonly fitted: Size;

  constructor(readonly originLabel: string, private readonly image: PendingImage) {
    this.size = rotateSize(A4_SIZE, image.width > image.height ? 90 : 0);
    const scale = Math.min(this.size.width / image.width, this.size.height / image.height);
    this.fitted = { width: image.width * scale, height: image.height * scale };
  }

  async renderTo(canvas: HTMLCanvasElement, request: RenderRequest): Promise<void> {
    const image = new Image();
    image.src = this.image.dataUrl;
    await image.decode();
    if (request.signal?.aborted) return;

    const shown = rotateSize(this.size, request.rotation);
    const scale = request.scale * request.pixelRatio;
    canvas.width = Math.ceil(shown.width * scale);
    canvas.height = Math.ceil(shown.height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D context is unavailable");

    const { width, height } = this.fitted;
    context.translate(canvas.width / 2, canvas.height / 2);
    context.scale(scale, scale);
    context.rotate(request.rotation * Math.PI / 180);
    context.drawImage(image, -width / 2, -height / 2, width, height);
  }

  async appendTo({ output }: ExportSession): Promise<PDFPage> {
    const { dataUrl, mimeType } = this.image;
    const image = await (mimeType === "image/png" ? output.embedPng(dataUrl) : output.embedJpg(dataUrl));
    const page = output.addPage([this.size.width, this.size.height]);
    const { width, height } = this.fitted;
    page.drawImage(image, {
      x: (this.size.width - width) / 2,
      y: (this.size.height - height) / 2,
      width,
      height,
    });
    return page;
  }
}
