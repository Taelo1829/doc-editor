import { PDFDocument, degrees, type PDFFont, type PDFPage } from "@cantoo/pdf-lib";
import { DEFAULT_TEXT_FONT, type TextFont } from "../../core/annotations/textFonts";
import {
  annotationsOnPage,
  effectiveRotation,
  type DocumentState,
  type PageEntry,
} from "../../core/document/DocumentState";
import { PageCoordinateMapper } from "../../core/coordinates/PageCoordinateMapper";
import { normalizeRotation } from "../../core/geometry";
import type { ExportSession, SourceFile } from "../../core/pages/PageSource";
import { writeAnnotation } from "./annotationWriters";
import { compressImages } from "./compressImages";

export interface ExportOptions {
  /** Password needed to open the saved file, or null to save it unprotected. */
  readonly password: string | null;
}

const UNPROTECTED: ExportOptions = { password: null };

class CachingExportSession implements ExportSession {
  private readonly sources = new Map<string, Promise<PDFDocument>>();

  constructor(readonly output: PDFDocument) {}

  loadSource(source: SourceFile): Promise<PDFDocument> {
    const cached = this.sources.get(source.id);
    if (cached) {
      return cached;
    }
    // An empty password also opens files that are encrypted only to restrict
    // permissions (no password needed to view), so pass one either way.
    const loading = PDFDocument.load(source.bytes, { password: source.password ?? "" });
    this.sources.set(source.id, loading);
    return loading;
  }
}

/** Builds a brand-new PDF from the edited document, with every annotation flattened in. */
export class PdfExporter {
  async export(document: DocumentState, options: ExportOptions = UNPROTECTED): Promise<Uint8Array> {
    const output = await this.build(document);
    this.applyProtection(output, options);
    return output.save();
  }

  async exportCompressed(document: DocumentState, options: ExportOptions = UNPROTECTED): Promise<{
    bytes: Uint8Array;
    imageBytesSaved: number;
  }> {
    const output = await this.build(document);
    await output.flush();
    const imageBytesSaved = await compressImages(output.context);
    this.applyProtection(output, options);
    const bytes = await output.save({ useObjectStreams: true });
    return { bytes, imageBytesSaved };
  }

  private async build(document: DocumentState): Promise<PDFDocument> {
    const output = await PDFDocument.create();
    const session = new CachingExportSession(output);
    const fonts = new Map<TextFont, Promise<PDFFont>>();
    const getFont = (name: TextFont = DEFAULT_TEXT_FONT) => {
      const cached = fonts.get(name);
      if (cached) return cached;
      const font = output.embedFont(name);
      fonts.set(name, font);
      return font;
    };

    for (const entry of document.pages) {
      const page = await this.appendPage(entry, session);
      await this.writeAnnotations(document, entry, page, { output, getFont });
    }

    output.setProducer("Doc Editor");
    output.setModificationDate(new Date());
    return output;
  }

  private applyProtection(output: PDFDocument, options: ExportOptions): void {
    if (options.password === null) {
      return;
    }
    output.encrypt({
      userPassword: options.password,
      ownerPassword: options.password,
      algorithm: "AES-256",
    });
  }

  private async appendPage(entry: PageEntry, session: ExportSession): Promise<PDFPage> {
    const page = await entry.source.appendTo(session);
    page.setRotation(degrees(effectiveRotation(entry)));
    return page;
  }

  private async writeAnnotations(
    document: DocumentState,
    entry: PageEntry,
    page: PDFPage,
    shared: { output: PDFDocument; getFont(name?: TextFont): Promise<PDFFont> },
  ): Promise<void> {
    const mapper = new PageCoordinateMapper(
      page.getCropBox(),
      normalizeRotation(page.getRotation().angle),
    );
    for (const annotation of annotationsOnPage(document, entry.id)) {
      await writeAnnotation(annotation, { ...shared, page, mapper });
    }
  }
}

export function editedFileName(originalName: string): string {
  const base = originalName.replace(/\.pdf$/i, "") || "document";
  return `${base}-edited.pdf`;
}
