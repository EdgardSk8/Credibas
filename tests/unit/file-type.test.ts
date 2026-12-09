import { describe, expect, it } from 'vitest';
import { sniffFileType } from '../../src/worker/lib/file-type';

const bytes = (...values: number[]): Uint8Array => new Uint8Array([...values, ...new Array(16).fill(0)]).slice(0, 16);

describe('firmas de archivos', () => {
  it('detecta los formatos permitidos por su cabecera real', () => {
    expect(sniffFileType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniffFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
    expect(sniffFileType(bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31))).toBe('application/pdf');
    expect(
      sniffFileType(bytes(0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50)),
    ).toBe('image/webp');
    expect(sniffFileType(bytes(0x50, 0x4b, 0x03, 0x04))).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
  });

  it('rechaza contenido que no corresponde a un formato permitido', () => {
    expect(sniffFileType(new TextEncoder().encode('<html><script>alert(1)</script>'))).toBeNull();
    expect(sniffFileType(bytes(0x7b, 0x22, 0x61, 0x22, 0x3a))).toBeNull();
  });
});
