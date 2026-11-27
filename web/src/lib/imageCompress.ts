export interface CompressedImageAttachment {
  mimeType: string;
  dataBase64: string;
  name: string;
}

const PASS_THROUGH_MAX_BYTES = 450 * 1024;
const MAX_LONG_EDGE_PX = 1600;
const JPEG_QUALITY = 0.84;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function stripDataUrlPrefix(dataUrl: string): string {
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}

/**
 * Compresses large mobile screenshots/photos (3–10 MB on iPhone) down to crisp <=1600px JPEG
 * (~120–260 KB each) so multi-image prompts never hit 413/403 tunnel/WAF body limits while
 * keeping UI text and code razor-sharp for multimodal models.
 */
export async function compressImageFile(file: File): Promise<CompressedImageAttachment> {
  const originalName = file.name || 'image.png';
  const originalMime = file.type || 'image/png';

  // Small images & animated GIFs pass through untouched
  if (file.size <= PASS_THROUGH_MAX_BYTES || originalMime === 'image/gif') {
    const dataUrl = await readFileAsDataUrl(file);
    return {
      mimeType: originalMime,
      dataBase64: stripDataUrlPrefix(dataUrl),
      name: originalName,
    };
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await loadImageElement(objectUrl);
      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      if (!srcW || !srcH) {
        throw new Error('Invalid image dimensions');
      }

      const scale = Math.min(1, MAX_LONG_EDGE_PX / Math.max(srcW, srcH));
      const dstW = Math.max(1, Math.round(srcW * scale));
      const dstH = Math.max(1, Math.round(srcH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = dstW;
      canvas.height = dstH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2D canvas unavailable');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, dstW, dstH);

      const compressedDataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
      const compressedBase64 = stripDataUrlPrefix(compressedDataUrl);
      const approxCompressedBytes = Math.floor((compressedBase64.length * 3) / 4);

      if (approxCompressedBytes > 0 && approxCompressedBytes < file.size) {
        const nextName = originalName.replace(/\.(png|heic|heif|webp|bmp)$/i, '.jpg');
        return {
          mimeType: 'image/jpeg',
          dataBase64: compressedBase64,
          name: nextName,
        };
      }
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    // Fall back to raw FileReader below
  }

  const fallbackUrl = await readFileAsDataUrl(file);
  return {
    mimeType: originalMime,
    dataBase64: stripDataUrlPrefix(fallbackUrl),
    name: originalName,
  };
}
