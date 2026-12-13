// Verifica #2983.1 giro 1: una lettura dal PC dell'owner (domande, biglietto, compiti) conia un token solo, dal
// conio vero col refresh token. Processo a sé con la rete finta: il token vive nel modulo, e il server vero non si tocca.

import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const url = (p) => pathToFileURL(resolve(ROOT, p)).href;

const FIGLIO = `
const conii = [];
const chiamate = [];
globalThis.fetch = async (u, init) => {
  const dove = String(u);
  if (dove.includes('securetoken')) {
    conii.push(dove);
    return new Response(JSON.stringify({ id_token: 'tok-' + conii.length }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  chiamate.push([dove.split('/').pop(), init.headers.Authorization]);
  return new Response(JSON.stringify({ result: { ok: true } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
const D = await import(${JSON.stringify(url('scripts/domanda.mjs'))});
const C = await import(${JSON.stringify(url('scripts/compito.mjs'))});
const B = await import(${JSON.stringify(url('scripts/lib/biglietto-locale.mjs'))});
const f = (...a) => globalThis.fetch(...a);
await D.chiamaOwner({ op: 'elenco', senzaTestiNonFidati: true }, { fetchImpl: f });
await B.chiamaGrezzo('sporca', {}, { fetchImpl: f });
await D.chiamaOwner({ op: 'mostra', id: 'D-1' }, { fetchImpl: f });
await C.chiamaOwner({ op: 'elenco' }, { fetchImpl: f });
process.stdout.write(JSON.stringify({ conii: conii.length, chiamate }));
`;

test('elenco, sporco, mostra e compiti nello stesso comando: un conio solo, e lo stesso token su ogni chiamata', () => {
  const env = Object.assign({}, process.env, { FILO_ADMIN_REFRESH_TOKEN: 'refresh-finto-2983' });
  delete env.NODE_TEST_CONTEXT;
  const out = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', FIGLIO], { cwd: ROOT, env, encoding: 'utf8' }));
  expect(out.chiamate.map((c) => c[1])).toEqual(['Bearer tok-1', 'Bearer tok-1', 'Bearer tok-1', 'Bearer tok-1']);
  expect(out.chiamate.map((c) => c[0])).toEqual(['ownerDomande', 'localTicket', 'ownerDomande', 'ownerCompiti']);
  expect(out.conii).toBe(1);
});
