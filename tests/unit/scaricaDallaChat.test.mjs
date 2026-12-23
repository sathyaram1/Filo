// #426 / #1829 — lo scaricamento chiesto in chat: i conti che il modello sente vengono da un posto solo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');

test('i secondi d\'attesa che il modello sente sono quelli che il gestore aspetta davvero', () => {
  const dl = leggi('src/main/services/scaricaPerLaChat.js');
  assert.doesNotMatch(dl, /entro \d+ secondi/, 'un numero di secondi scritto a mano nella frase');
  assert.match(dl, /entro \$\{o\.secondi\} secondi/);
  assert.match(dl, /causa: 'nessuna_risposta', secondi: Math\.round\(attesa \/ 1000\)/);
});

test('lo scaricamento dalla chat non ha un clic suo: cerca e preme solo il motore, che giudica e clicca nello stesso passo', () => {
  const naviga = leggi('src/main/services/azioni/naviga.js');
  assert.doesNotMatch(naviga, /\.click\(\)|executeJavaScriptInIsolatedWorld/);
  const motore = leggi('src/main/services/motorePagina.js');
  const op = motore.slice(motore.indexOf("if (op === 'esporta')"), motore.indexOf('const el = elemento(cmd.rif);\n  if (!el)'));
  assert.match(op, /R\.classifica\(tr\)/);
  assert.match(op, /genere === 'naviga'/);
  assert.doesNotMatch(op, /await|setTimeout|Promise/, 'fra il giudizio e il clic la pagina non deve poter cambiare');
});

test('la domanda nomina la scritta vera del pulsante, non il pezzo scritto dal modello', () => {
  createRequire(import.meta.url)(join(ROOT, 'src', 'shared', 'actionLevels.js'));
  const def = globalThis.SN_ACTION_LEVELS.describe({ type: 'SCARICA_FILE', url: 'https://mazzi.example/1', pulsante: 'csv', _pulsante: 'Esporta CSV' });
  assert.match(JSON.stringify(def), /Esporta CSV/);
});

test('uno scaricamento riuscito non chiude il turno: dopo, il modello può chiedere il file seguente', () => {
  createRequire(import.meta.url)(join(ROOT, 'src', 'shared', 'actionLevels.js'));
  const L = globalThis.SN_ACTION_LEVELS;
  assert.equal(L.parlaDaSe('SCARICA_FILE', { executed: true, output: { avviato: true } }), false);
});
