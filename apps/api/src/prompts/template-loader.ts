import { readFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const TEMPLATES_DIR = join(__dirname, 'templates');

const isDev = process.env.NODE_ENV !== 'production';
const cache = new Map<string, string>();

export function loadTemplate(name: string): string {
  const cached = cache.get(name);
  if (cached) return cached;

  const filePath = join(TEMPLATES_DIR, `${name}.txt`);
  try {
    const content = readFileSync(filePath, 'utf-8');
    cache.set(name, content);
    return content;
  } catch (err) {
    console.error(`[template-loader] failed to load template "${name}": ${filePath}`, err);
    return '';
  }
}

export function renderTemplate(
  template: string,
  vars: Record<string, string>,
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    if (key in vars) return vars[key];
    if (isDev) {
      console.warn(`[template-loader] unresolved variable: ${match}`);
    }
    return match;
  });
}
