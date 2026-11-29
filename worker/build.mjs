// Готує public/: лише сторінка мініапки й картинки. Тексти сюди не потрапляють.
import { rmSync, mkdirSync, cpSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = fileURLToPath(new URL('./public', import.meta.url));
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'anim'), { recursive: true });
cpSync(join(root, 'index.html'), join(out, 'index.html'));
for (const f of readdirSync(join(root, 'anim'))) if (f.endsWith('.webp')) cpSync(join(root, 'anim', f), join(out, 'anim', f));
console.log('public/ готово');
