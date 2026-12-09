import { readdir, rm } from 'node:fs/promises';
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
