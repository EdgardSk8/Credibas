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
