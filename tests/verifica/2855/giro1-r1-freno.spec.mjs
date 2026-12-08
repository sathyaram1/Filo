// #2855 giro 1: dentro una prova il canale non deve chiamare il server vero nemmeno quando il processo ha caricato il
// freno sulle letture (lo carica ogni strumento che legge Firestore), che avvolge il fetch di Node e gli cambia nome.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const RADICE = fileURLToPath(new URL('../../../', import.meta.url));
const modulo = (p) => pathToFileURL(join(RADICE, p)).href;

test('r1 una prova che ha caricato il freno sulle letture non manda la consegna col biglietto finto al server vero', () => {
  const fuori = cartellaTemporanea('verifica-2855-');
  const LOG = join(fuori, 'richieste.log');
  const GANCIO = join(fuori, 'gancio.mjs');
  // Il gancio sta al posto del fetch di Node (stesso nome) e registra ogni richiesta senza farla partire.
  writeFileSync(GANCIO, [
    "import { appendFileSync } from 'node:fs';",
    'globalThis.fetch = async function fetch(url) {',
    `  appendFileSync(${JSON.stringify(LOG)}, String(url) + '\\n');`,
    "  return new Response('{\"ok\":false,\"reason\":\"bad_ticket\"}', { status: 401, headers: { 'content-type': 'application/json' } });",
    '};',
  ].join('\n'), 'utf8');
  const codice = `import ${JSON.stringify(modulo('scripts/lib/freno-letture.mjs'))};
    const { deliver } = await import(${JSON.stringify(modulo('scripts/routine-channel.mjs'))});
    const r = await deliver('biglietto-finto', 'verdict', { id: 'ID1', critique: 'Provato tutto, funziona.' });
    process.stdout.write(JSON.stringify({ nome: globalThis.fetch.name, esito: r.outcome }));`;
  const env = { ...process.env, NODE_TEST_CONTEXT: 'child-v8', NODE_OPTIONS: `--import ${pathToFileURL(GANCIO).href}` };
  delete env.FILO_ROUTINE_API;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codice], { env, cwd: fuori, encoding: 'utf8', timeout: 60_000 });
  expect(r.status, r.stderr).toBe(0);
  const richieste = existsSync(LOG) ? readFileSync(LOG, 'utf8').split('\n').filter(Boolean) : [];
  expect(richieste.filter((u) => /cloudfunctions\.net/.test(u)), `uscita: ${r.stdout}`).toEqual([]);
});
