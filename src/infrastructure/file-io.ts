export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () =>
      reject(new Error('Não foi possível ler os dados do arquivo.'));
    reader.readAsDataURL(blob);
  });
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.style.position = 'fixed';
  helper.style.opacity = '0';
  document.body.appendChild(helper);
  helper.select();
  const copied = document.execCommand('copy');
  helper.remove();
  if (!copied) throw new Error('Clipboard copy failed');
}

export async function loadSamplePhotoFile(
  url: string,
  fileName: string,
): Promise<File> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('Sample photo unavailable');
  }
  const blob = await response.blob();
  const type = blob.type || 'image/webp';
  return new File([blob], fileName, { type });
}

export async function downscaleImageFile(
  file: File,
  maxEdge: number,
  maxBytes?: number,
): Promise<Blob | File> {
  if (maxBytes && file.size > maxBytes) {
    throw new RangeError('Use uma foto de até 20 MB.');
  }
  if (typeof createImageBitmap !== 'function') return file;
  const bitmap = await createImageBitmap(file);
  try {
    const largest = Math.max(bitmap.width, bitmap.height);
    if (largest <= maxEdge) return file;
    const scale = maxEdge / largest;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob ? resolve(blob) : reject(new Error('Falha ao preparar imagem')),
        'image/png',
      ),
    );
  } finally {
    bitmap.close();
  }
}
