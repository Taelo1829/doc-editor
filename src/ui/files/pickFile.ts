/** Opens the browser's file chooser. Resolves with the chosen file, or null if cancelled. */
export async function pickFile(accept: string): Promise<File | null> {
  const [file] = await chooseFiles(accept, false);
  return file ?? null;
}

export function pickFiles(accept: string): Promise<File[]> {
  return chooseFiles(accept, true);
}

function chooseFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    input.addEventListener("change", () => resolve(Array.from(input.files ?? [])), { once: true });
    input.addEventListener("cancel", () => resolve([]), { once: true });
    input.click();
  });
}

export const PDF_ACCEPT = "application/pdf,.pdf";
export const IMAGE_ACCEPT = "image/*";
