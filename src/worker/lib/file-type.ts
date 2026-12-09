/**
 * Verificación de firmas de archivo (magic bytes). El `Content-Type` que envía
 * el navegador se puede falsear, así que antes de guardar en R2 comprobamos que
 * los primeros bytes correspondan al formato declarado.
 */
const SIGNATURES: Array<{ mime: string; matches: (header: Uint8Array) => boolean }> = [
  { mime: 'image/jpeg', matches: (h) => h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff },
  {
    mime: 'image/png',
    matches: (h) => h[0] === 0x89 && h[1] === 0x50 && h[2] === 0x4e && h[3] === 0x47 && h[4] === 0x0d && h[5] === 0x0a && h[6] === 0x1a && h[7] === 0x0a,
  },
  {
    mime: 'image/webp',
    matches: (h) =>
      h[0] === 0x52 && h[1] === 0x49 && h[2] === 0x46 && h[3] === 0x46 && h[8] === 0x57 && h[9] === 0x45 && h[10] === 0x42 && h[11] === 0x50,
  },
  {
    mime: 'application/pdf',
    matches: (h) => h[0] === 0x25 && h[1] === 0x50 && h[2] === 0x44 && h[3] === 0x46 && h[4] === 0x2d,
  },
  {
    mime: 'application/msword',
    matches: (h) => h[0] === 0xd0 && h[1] === 0xcf && h[2] === 0x11 && h[3] === 0xe0 && h[4] === 0xa1 && h[5] === 0xb1 && h[6] === 0x1a && h[7] === 0xe1,
  },
  {
    // DOCX es un contenedor ZIP; se acepta el mismo encabezado.
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    matches: (h) => h[0] === 0x50 && h[1] === 0x4b && (h[2] === 0x03 || h[2] === 0x05 || h[2] === 0x07) && (h[3] === 0x04 || h[3] === 0x06 || h[3] === 0x08),
  },
];

/** Devuelve el MIME detectado por firma o `null` si no coincide con ninguno permitido. */
export function sniffFileType(header: Uint8Array): string | null {
  for (const signature of SIGNATURES) {
    if (signature.matches(header)) return signature.mime;
  }
  return null;
}
