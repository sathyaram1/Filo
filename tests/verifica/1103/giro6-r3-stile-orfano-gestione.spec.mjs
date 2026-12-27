// r3 del giro 6 (#1103): regole di stile di Gestione che nessun elemento usa, e che la sentinella non vede.
import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src');

test('r3 — le classi di Gestione che nessuno mette non restano nel foglio', () => {
  const html = readFileSync(join(SRC, 'pages', 'manage', 'manage.html'), 'utf8');
  const stile = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const codice = html.replace(/<style[\s\S]*?<\/style>/g, '') + readdirSync(SRC, { recursive: true }).map(String)
    .filter((f) => f.endsWith('.js') && !f.includes('vendor')).map((f) => readFileSync(join(SRC, f), 'utf8').replace(/^\s*\/\/.*$/gm, '')).join('\n');
  const c = (testo, nome) => new RegExp(`(^|[^\\w-])${nome}([^\\w-]|$)`, 'm').test(testo);
  const orfane = ['mg-coming', 'mg-coming-icon', 'mg-judge-note', 'mg-side--hidden', 'mg-actions', 'mg-auto-intro']
    .filter((n) => c(stile, n) && !c(codice, n));
  expect(orfane).toEqual([]);
});
