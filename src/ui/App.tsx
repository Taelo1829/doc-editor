import { useEffect, useState, type DragEvent } from "react";
import { hasDocument } from "../core/document/DocumentState";
import { Icon } from "./components/Icon";
import { DialogHost } from "./dialogs/DialogHost";
import { useEditorServices, useEditorState } from "./EditorContext";
import { IMAGE_ACCEPT, PDF_ACCEPT, pickFile, pickFiles } from "./files/pickFile";
import { DocumentViewer } from "./pages/DocumentViewer";
import { PropertiesPanel } from "./properties/PropertiesPanel";
import { PageSidebar } from "./sidebar/PageSidebar";
import { TopBar } from "./toolbar/TopBar";
import { useKeyboardShortcuts } from "./useKeyboardShortcuts";

export function App() {
  const { store, actions } = useEditorServices();
  const { document, hasUnsavedChanges } = useEditorState();
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const isOpen = hasDocument(document);

  useKeyboardShortcuts(store, actions);
  useWarnBeforeLeaving(hasUnsavedChanges);

  const handleDrop = async (event: DragEvent) => {
    event.preventDefault();
    setIsDraggingFile(false);
    if (!isFileDrag(event)) {
      return; // e.g. a page thumbnail being reordered
    }
    await actions.importFiles(Array.from(event.dataTransfer.files));
  };

  const handleDragOver = (event: DragEvent) => {
    if (isFileDrag(event)) {
      event.preventDefault();
      setIsDraggingFile(true);
    }
  };

  return (
    <div
      className="app"
      onDragOver={handleDragOver}
      onDragLeave={(event) => event.currentTarget === event.target && setIsDraggingFile(false)}
      onDrop={handleDrop}
    >
      <TopBar />
      {isOpen ? (
        <div className="workspace">
          <PageSidebar />
          <DocumentViewer />
          <PropertiesPanel />
        </div>
      ) : (
        <EmptyState />
      )}
      {isDraggingFile && (
        <div className="drop-overlay">
          <p>{isOpen ? "Drop PDFs or images to add pages" : "Drop PDFs or images to open"}</p>
        </div>
      )}
      <Notice />
      <DialogHost />
    </div>
  );
}

function isFileDrag(event: DragEvent): boolean {
  return event.dataTransfer.types.includes("Files");
}

function EmptyState() {
  const { actions } = useEditorServices();
  const openPdf = async () => {
    const file = await pickFile(PDF_ACCEPT);
    if (file) {
      await actions.openPdf(file);
    }
  };
  const openImages = async () => actions.importFiles(await pickFiles(IMAGE_ACCEPT));
  return (
    <div className="empty-state">
      <div className="empty-card">
        <div className="empty-sheet" aria-hidden="true">
          <span />
          <span />
          <span className="empty-mark" />
          <span />
        </div>
        <h1>Edit or create a PDF</h1>
        <p>
          Open a PDF to edit it or combine images into a new PDF.
          Everything stays on your computer.
        </p>
        <div className="empty-actions">
          <button type="button" className="button button-primary button-large" onClick={openPdf}>
            <Icon name="open" /> Open a PDF
          </button>
          <button type="button" className="button button-large" onClick={openImages}>
            <Icon name="image" /> Open images
          </button>
        </div>
        <p className="muted small">or drop PDFs or images anywhere</p>
      </div>
    </div>
  );
}

const NOTICE_DURATION_MS = 4000;

function Notice() {
  const { store } = useEditorServices();
  const { ui } = useEditorState();

  useEffect(() => {
    if (!ui.notice) {
      return;
    }
    const timer = setTimeout(() => store.dismissNotice(), NOTICE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [ui.notice, store]);

  if (!ui.notice) {
    return null;
  }
  return (
    <div className="notice" role="status">
      <span>{ui.notice}</span>
      <button type="button" className="icon-button" onClick={() => store.dismissNotice()} aria-label="Dismiss">
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}

function useWarnBeforeLeaving(hasUnsavedChanges: boolean): void {
  useEffect(() => {
    if (!hasUnsavedChanges) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedChanges]);
}
