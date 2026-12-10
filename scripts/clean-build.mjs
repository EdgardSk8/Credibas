import { readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.cwd();

async function removeSourceMaps(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }

  await Promise.all(
    entries.map(async (entry) => {
      const fullPath = join(directory, entry.name);
      if (entry.isDirectory()) {
        await removeSourceMaps(fullPath);
        return;
      }
      if (entry.isFile() && entry.name.endsWith('.map')) {
        await rm(fullPath, { force: true });
      }
    }),
  );
}

await removeSourceMaps(join(root, 'dist', 'client'));
await rm(join(root, 'dist', 'credibas', '.dev.vars'), { force: true });
await rm(join(root, 'dist', 'client', '.dev.vars'), { force: true });

/*
 * Cloudflare Pages no tiene `not_found_handling`: el rewrite es lo que sostiene
 * las rutas del SPA al recargar. El Worker sí lo tiene y su validador rechaza
 * `_redirects`, así que solo se genera en el build de Pages (CF_PAGES=1).
 */
if (process.env.CF_PAGES) {
  await writeFile(join(root, 'dist', 'client', '_redirects'), '/* /index.html 200\n');
}
