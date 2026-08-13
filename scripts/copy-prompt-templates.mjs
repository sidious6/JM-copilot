#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'apps', 'api', 'src', 'prompts', 'templates');
const dest = path.join(root, 'apps', 'api', 'dist', 'prompts', 'templates');

if (!fs.existsSync(src)) {
  console.error(`[copy-prompt-templates] missing ${src}`);
  process.exit(1);
}

fs.mkdirSync(dest, { recursive: true });
for (const name of fs.readdirSync(src)) {
  fs.copyFileSync(path.join(src, name), path.join(dest, name));
}
