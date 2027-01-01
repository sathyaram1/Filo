// #426 / #1829 — lo scaricamento chiesto in chat: cosa dicono le domande e gli esiti, e chi può premere un pulsante.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');
createRequire(import.meta.url)(join(ROOT, 'src', 'shared', 'actionLevels.js'));
const L = globalThis.SN_ACTION_LEVELS;

// Sicurezza: guarda il testo del codice perché vieta una strada, non ne descrive una.
test('lo scaricamento dalla chat non ha un clic suo: cerca e preme solo il motore, che giudica e clicca nello stesso passo', () => {
  for (const f of ['azioni/scarica.js', 'azioni/naviga.js', 'scaricaPerLaChat.js']) {
    assert.doesNotMatch(leggi(`src/main/services/${f}`), /\.click\(\)|executeJavaScriptInIsolatedWorld/, f);
  }
  const motore = leggi('src/main/services/motorePagina.js');
  const op = motore.slice(motore.indexOf("if (op === 'esporta')"), motore.indexOf('const el = elemento(cmd.rif);\n  if (!el)'));
  assert.match(op, /R\.classifica\(tr\)/);
  assert.match(op, /genere === 'naviga'/);
  assert.doesNotMatch(op, /await|setTimeout|Promise/, 'fra il giudizio e il clic la pagina non deve poter cambiare');
});

test('la domanda nomina la scritta vera del pulsante, non il pezzo scritto dal modello', () => {
  const def = L.describe({ type: 'SCARICA_FILE', url: 'https://mazzi.example/1', pulsante: 'csv', _pulsante: 'Esporta CSV' });
  assert.match(JSON.stringify(def), /Esporta CSV/);
});

test('la domanda dice dove sta il file quando il link porta a un altro sito', () => {
  const a = { type: 'SCARICA_FILE', url: 'https://mazzi.example/1', pulsante: 'csv', _pulsante: 'Esporta CSV', _link: 'https://altrove.example/f.csv' };
  for (const extra of [{}, { _exfil: true, _exfilReason: 'contiene un tuo dato' }, { _nonCompare: true }]) {
    const d = L.describe({ ...a, ...extra });
    assert.ok(d.includes('un altro sito') && d.includes('https://altrove.example/f.csv'), JSON.stringify(extra));
  }
  assert.doesNotMatch(L.describe({ ...a, _link: undefined }), /altro sito/);
});

test('un file che aspetta la risposta dell\'utente non risulta già partito', () => {
  const detto = (o) => L.describeDone({ type: 'SCARICA_FILE', url: 'https://mazzi.example/setup.exe', _output: { avviato: true, nome: 'setup.exe', ...o } });
  assert.equal(detto({ domanda: 'programma' }), 'Aspetta la tua risposta: setup.exe');
  assert.equal(detto({}), 'Scaricamento partito: setup.exe');
});

test('uno scaricamento riuscito non chiude il turno: dopo, il modello può chiedere il file seguente', () => {
  assert.equal(L.parlaDaSe('SCARICA_FILE', { executed: true, output: { avviato: true } }), false);
});
