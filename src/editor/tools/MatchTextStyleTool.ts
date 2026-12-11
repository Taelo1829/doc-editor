import { DEFAULT_TEXT_FONT } from "../../core/annotations/textFonts";
import { effectiveRotation } from "../../core/document/DocumentState";
import type { EditorStore } from "../../core/store/EditorStore";
import { BaseTool, type PagePointer } from "./Tool";

export class MatchTextStyleTool extends BaseTool {
  readonly id = "matchTextStyle";
  readonly label = "Match text style";
  readonly shortcut = "M";
  readonly hint = "Click existing PDF text to match its style.";
  private request = 0;

  override pointerDown(pointer: PagePointer, store: EditorStore): void {
    void this.match(pointer, store, ++this.request);
  }

  private async match(pointer: PagePointer, store: EditorStore, request: number): Promise<void> {
    const { document } = store.getSnapshot();
    const page = document.pages.find(({ id }) => id === pointer.pageId);
    if (!page) return;
    const rotation = effectiveRotation(page);
    const current = () => {
      const snapshot = store.getSnapshot();
      return request === this.request && snapshot.ui.activeTool === this.id && snapshot.document.pages.includes(page);
    };

    try {
      const annotation = document.annotations.find(({ id }) => id === pointer.hitAnnotationId);
      const style = annotation?.type === "text"
        ? { color: annotation.color, font: annotation.font ?? DEFAULT_TEXT_FONT, fontSize: annotation.fontSize }
        : await page.source.sampleTextStyle?.(pointer.point, rotation);
      if (!current()) return;
      if (!style) {
        store.showNotice("Click directly on text in the PDF to match its style.");
        return;
      }
      store.updateSettings({ textColor: style.color, ...(style.font && { textFont: style.font }),
        ...(style.fontSize !== undefined && { fontSize: style.fontSize }) });
      store.selectTool("text");
      store.showNotice(style.font
        ? `${style.font}, ${style.fontSize} pt. Click where you want to type.`
        : "Colour sampled. Click where you want to type.");
    } catch (error) {
      if (!current()) return;
      console.error(error);
      store.showNotice("Couldn't sample text style on this page.");
    }
  }
}
