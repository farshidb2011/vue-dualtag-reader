import type { DualTagDetection } from './dual-tag-processor';

export type DualTagImageSource =
  | File
  | Blob
  | HTMLImageElement
  | HTMLCanvasElement
  | ImageData
  | string;

export interface ImageScanResult {
  index?: number;
  source: DualTagImageSource;
  dualTags: DualTagDetection[];
  processingTime: number;
  error?: string;
}

async function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

function imageToCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error("Can't get 2D context for image canvas");
  }
  ctx.drawImage(img, 0, 0);
  return canvas;
}

export async function resolveImageSource(
  source: DualTagImageSource,
): Promise<HTMLCanvasElement | ImageData> {
  if (source instanceof ImageData) {
    return source;
  }

  if (source instanceof HTMLCanvasElement) {
    return source;
  }

  if (source instanceof HTMLImageElement) {
    if (!source.complete) {
      await source.decode();
    }
    return imageToCanvas(source);
  }

  if (typeof source === 'string') {
    const img = await loadImageFromUrl(source);
    return imageToCanvas(img);
  }

  if (source instanceof File || source instanceof Blob) {
    const url = URL.createObjectURL(source);
    try {
      const img = await loadImageFromUrl(url);
      return imageToCanvas(img);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  throw new Error('Unsupported image source type');
}
