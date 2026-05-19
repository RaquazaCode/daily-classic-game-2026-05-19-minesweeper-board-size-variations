import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const distDir = path.join(root, 'dist');

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

for (const entry of ['index.html', 'src']) {
  const source = path.join(root, entry);
  if (!existsSync(source)) {
    throw new Error(`missing build input: ${entry}`);
  }
  cpSync(source, path.join(distDir, entry), { recursive: true });
}

console.log(`built static site into ${distDir}`);
