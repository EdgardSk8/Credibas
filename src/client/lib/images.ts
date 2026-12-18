const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_SIDE = 1600;
const QUALITY = 0.82;
const KEEP_BYTES = 300 * 1024;

type LoadedImage = ImageBitmap | HTMLImageElement;

async function loadImage(file: File): Promise<LoadedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // Algunos formatos o navegadores no lo soportan; se usa <img>.
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen'));
    };
    image.src = url;
  });
}

/**
 * Optimiza fotos antes de subirlas: reduce a 1600 px de lado máximo y
 * recomprime a JPEG. Si no es una imagen o no se puede procesar, devuelve el
 * archivo original para que el servidor aplique sus propias validaciones.
 */
export async function prepareUpload(file: File): Promise<File> {
  if (!IMAGE_TYPES.has(file.type)) return file;

  try {
    const image = await loadImage(file);
    const width = 'width' in image ? image.width : 0;
    const height = 'height' in image ? image.height : 0;
    const largest = Math.max(width, height);
    if (!largest) return file;
    if (file.size <= KEEP_BYTES && largest <= MAX_SIDE) return file;

    const scale = Math.min(1, MAX_SIDE / largest);
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const context = canvas.getContext('2d');
    if (!context) return file;

    // Fondo blanco: evita transparencias negras al convertir PNG/WEBP a JPEG.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, targetWidth, targetHeight);
    context.drawImage(image as CanvasImageSource, 0, 0, targetWidth, targetHeight);
    if ('close' in image && typeof image.close === 'function') image.close();

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', QUALITY);
    });
    if (!blob || blob.size >= file.size) return file;

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'documento';
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return file;
  }
}

const LOGO_MAX_SIDE = 512;
const LOGO_QUALITY_STEPS = [0.85, 0.78, 0.7, 0.62, 0.55];
const LOGO_TARGET_BYTES = 160 * 1024;
const LOGO_KEEP_BYTES = 120 * 1024;

async function encodeCanvas(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  let smallest: Blob | null = null;
  for (const quality of LOGO_QUALITY_STEPS) {
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, type, quality);
    });
    if (!blob) continue;
    if (blob.type !== type) return blob;
    if (!smallest || blob.size < smallest.size) smallest = blob;
    if (blob.size <= LOGO_TARGET_BYTES) return blob;
  }
  return smallest;
}

const REFERENCE_MAX_SIDE = 1600;
const REFERENCE_TARGET_BYTES = 400 * 1024;
const REFERENCE_QUALITIES = [0.82, 0.72, 0.62, 0.52, 0.42];
const REFERENCE_SCALES = [1, 0.75, 0.55];

/**
 * Comprime la imagen del comprobante de pago (JPEG, lado máximo 1600 px) y
 * reduce calidad/tamaño de forma adaptativa hasta quedar por debajo de ~400 KB.
 */
export async function prepareReferenceImage(file: File): Promise<File> {
  if (!IMAGE_TYPES.has(file.type)) return file;

  try {
    const image = await loadImage(file);
    const width = 'width' in image ? image.width : 0;
    const height = 'height' in image ? image.height : 0;
    const largest = Math.max(width, height);
    if (!largest) return file;

    let best: Blob | null = null;

    for (const scale of REFERENCE_SCALES) {
      const dimensionScale = Math.min(1, REFERENCE_MAX_SIDE / largest) * scale;
      const targetWidth = Math.max(1, Math.round(width * dimensionScale));
      const targetHeight = Math.max(1, Math.round(height * dimensionScale));

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const context = canvas.getContext('2d');
      if (!context) break;

      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, targetWidth, targetHeight);
      context.drawImage(image as CanvasImageSource, 0, 0, targetWidth, targetHeight);

      for (const quality of REFERENCE_QUALITIES) {
        const blob = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob(resolve, 'image/jpeg', quality);
        });
        if (!blob) continue;
        if (!best || blob.size < best.size) best = blob;
        if (blob.size <= REFERENCE_TARGET_BYTES) {
          if ('close' in image && typeof image.close === 'function') image.close();
          const baseName = file.name.replace(/\.[^.]+$/, '') || 'comprobante';
          return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
        }
      }
    }

    if ('close' in image && typeof image.close === 'function') image.close();
    if (!best) return file;
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'comprobante';
    return new File([best], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return file;
  }
}

/**
 * Comprime el logo del negocio antes de subirlo: lado máximo 512 px, WebP
 * (con JPEG de respaldo) y calidad adaptativa hasta ~160 KB. Conserva la
 * transparencia cuando el navegador soporta WebP.
 */
export async function prepareLogo(file: File): Promise<File> {
  if (!IMAGE_TYPES.has(file.type)) return file;

  try {
    const image = await loadImage(file);
    const width = 'width' in image ? image.width : 0;
    const height = 'height' in image ? image.height : 0;
    const largest = Math.max(width, height);
    if (!largest) return file;
    if (file.size <= LOGO_KEEP_BYTES && largest <= LOGO_MAX_SIDE) return file;

    const scale = Math.min(1, LOGO_MAX_SIDE / largest);
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const context = canvas.getContext('2d');
    if (!context) return file;

    context.drawImage(image as CanvasImageSource, 0, 0, targetWidth, targetHeight);
    if ('close' in image && typeof image.close === 'function') image.close();

    let blob = await encodeCanvas(canvas, 'image/webp');
    let extension = 'webp';

    if (!blob || blob.type !== 'image/webp') {
      // Rellena el fondo solo si hay que caer a JPEG.
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, targetWidth, targetHeight);
      context.globalCompositeOperation = 'source-over';
      blob = await encodeCanvas(canvas, 'image/jpeg');
      extension = 'jpg';
    }

    if (!blob || blob.size >= file.size) return file;
    return new File([blob], `logo.${extension}`, { type: blob.type, lastModified: Date.now() });
  } catch {
    return file;
  }
}
