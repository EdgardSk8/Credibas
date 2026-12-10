#!/usr/bin/env node
/**
 * Genera la imagen Open Graph de la portada (public/og/inicio.png, 1200×630).
 *
 * Composición centrada con la marca en primer plano: monograma grande,
 * wordmark y titular. Requiere public/brand/logo-mark.png
 * (lo produce scripts/generate-brand-assets.mjs a partir de LOGO.png).
 *
 * Uso: node scripts/generate-og-inicio.mjs
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const MARK = path.join(ROOT, 'public', 'brand', 'logo-mark.png');
const TARGET = path.join(ROOT, 'public', 'og', 'inicio.png');
const FONT = 'Segoe UI, Inter, Arial, sans-serif';
const INK = '#16211F';
const GOLD = '#8B6B1E';

function buildSvg(markDataUri) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="paper" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F7FAF4"/>
      <stop offset="58%" stop-color="#F0F5EA"/>
      <stop offset="100%" stop-color="#E9F0E2"/>
    </linearGradient>
    <radialGradient id="glow" cx="78%" cy="88%" r="62%">
      <stop offset="0%" stop-color="#D4AF37" stop-opacity="0.22"/>
      <stop offset="60%" stop-color="#D4AF37" stop-opacity="0.05"/>
      <stop offset="100%" stop-color="#D4AF37" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="edge" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${INK}" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="${INK}" stop-opacity="0.03"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#paper)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <rect x="22" y="22" width="1156" height="586" rx="28" fill="none" stroke="url(#edge)" stroke-width="2"/>
  <image href="${markDataUri}" x="380" y="36" width="440" height="272" preserveAspectRatio="xMidYMid meet"/>
  <text x="600" y="392" text-anchor="middle" font-family="${FONT}" font-size="108" font-weight="700" letter-spacing="-3" fill="${INK}">credibas<tspan fill="${GOLD}">.</tspan></text>
  <text x="600" y="464" text-anchor="middle" font-family="${FONT}" font-size="56" font-weight="700" letter-spacing="-0.5" fill="${INK}">Controla tus créditos,</text>
  <text x="600" y="524" text-anchor="middle" font-family="${FONT}" font-size="56" font-weight="700" letter-spacing="-0.5" fill="${GOLD}">domina tus finanzas.</text>
  <text x="600" y="582" text-anchor="middle" font-family="${FONT}" font-size="19" letter-spacing="5" fill="${INK}" fill-opacity="0.62">CREDIBAS.PAGES.DEV</text>
</svg>`;
}

/** Tinta oscura del monograma: conserva el alfa y sustituye el dorado. */
async function inkMark() {
  const { data, info } = await sharp(MARK).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const ink = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 4) {
    ink[i] = 0x16;
    ink[i + 1] = 0x21;
    ink[i + 2] = 0x1f;
    ink[i + 3] = data[i + 3];
  }
  return sharp(ink, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

const dataUri = `data:image/png;base64,${(await inkMark()).toString('base64')}`;
const png = await sharp(Buffer.from(buildSvg(dataUri)))
  .png({ compressionLevel: 9, adaptiveFiltering: true })
  .toBuffer();

await writeFile(TARGET, png);
const out = await sharp(png).metadata();
console.log(`✔ public/og/inicio.png · ${out.width}×${out.height} · ${(png.length / 1024).toFixed(1)} KB`);
