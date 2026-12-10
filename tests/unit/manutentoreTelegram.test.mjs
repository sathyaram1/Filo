// La chat Telegram nello strumento del manutentore (#3117): cosa arriva al server da `scrivi-owner`, `telegram-fatto`
// e `telegram`, i rifiuti prima del server, la lettura del registro. Niente rete: fetch è finto nel processo figlio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import '../helpers/senzaSessione.mjs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as T from '../../scripts/lib/manutentore-telegram.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODULO = pathToFileURL(join(REPO, 'scripts', 'manutentore.mjs')).href;

function lancia(argv, risposte = {}, input = '') {
  const root = cartellaTemporanea('filo-manutentore-telegram-');
  const codice = `
    const M = await import(${JSON.stringify(MODULO)});
    const R = ${JSON.stringify(risposte)};
    globalThis.fetch = async (_u, init) => { const b = JSON.parse(init.body); console.log('INVIATO ' + JSON.stringify({ op: b.op, dati: b.dati })); return { status: 200, ok: true, text: async () => JSON.stringify(R[b.op] || { ok: true }) }; };
    process.exitCode = await M.main(${JSON.stringify(argv)}, { env: { FILO_MANUTENTORE_KEY: 'k' }, root: ${JSON.stringify(root)} });`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codice], { input, encoding: 'utf8', cwd: root });
  const inviati = r.stdout.split('\n').filter((l) => l.startsWith('INVIATO ')).map((l) => JSON.parse(l.slice(8)));
  return { status: r.status, out: r.stdout + r.stderr, inviati };
}

test('scrivi-owner manda il testo da stdin con le voci a scelta chiusa, l’evento e la risposta', () => {
  const r = lancia(['scrivi-owner', '-', '--opzioni', 'Sì|No| Domani ', '--evento', '2026-12-10T12:00:00+01:00', '--risponde', 'u-77'],
    { 'telegram.scrivi': { ok: true, mandato: true, id: 'x1', latenzaMs: 42000, mandatiOggi: 3, tetto: 20 } }, 'Il #3043 è fermo su di te.\n');
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.inviati, [{ op: 'telegram.scrivi', dati: { testo: 'Il #3043 è fermo su di te.', opzioni: ['Sì', 'No', 'Domani'], evento: '2026-12-10T11:00:00.000Z', risponde: 'u-77' } }]);
  assert.match(r.out, /Mandato all'owner in 42 s dall'evento; oggi 3 di 20\. Id x1\./);
  const raccolto = lancia(['scrivi-owner', '-'], { 'telegram.scrivi': { ok: true, raccolto: true, id: 'x2', detail: 'tetto di 20 messaggi al giorno raggiunto' } }, 'ciao');
  assert.match(raccolto.out, /Raccolto \(tetto di 20 messaggi al giorno raggiunto\): id x2\./);
});

test('scrivi-owner rifiuta prima del server: testo vuoto, evento storto, opzione sconosciuta', () => {
  for (const [argv, input] of [
    [['scrivi-owner', '-'], '   '],
    [['scrivi-owner'], 'ciao'],
    [['scrivi-owner', '-', '--evento', 'ieri'], 'ciao'],
    [['scrivi-owner', '-', '--risponde', 'u 1'], 'ciao'],
    [['scrivi-owner', '-', '--opzioni', '|'], 'ciao'],
    [['scrivi-owner', '-', '--urgente'], 'ciao'],
  ]) {
    const r = lancia(argv, {}, input);
    assert.notEqual(r.status, 0, argv.join(' '));
    assert.deepEqual(r.inviati, [], argv.join(' '));
  }
});

test('il rifiuto del server si legge col motivo', () => {
  const r = lancia(['scrivi-owner', '-'], { 'telegram.scrivi': { ok: false, reason: 'segreto', detail: 'testo: contiene un token GitHub; verso Telegram non parte (#3117)' } }, 'token=ghp_x');
  assert.equal(r.status, 4);
  assert.match(r.out, /token GitHub; verso Telegram non parte/);
});

test('telegram-fatto lega cosa hai fatto al messaggio dell’owner', () => {
  const r = lancia(['telegram-fatto', 'u-77', '-'], {}, 'Messo il #812 a 2.');
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.inviati, [{ op: 'telegram.fatto', dati: { entrata: 'u-77', testo: 'Messo il #812 a 2.' } }]);
  assert.deepEqual(lancia(['telegram-fatto', 'u-77'], {}, 'x').inviati, []);
  assert.deepEqual(lancia(['telegram-fatto', 'u-77', '-'], {}, '').inviati, []);
});

test('telegram legge stato e registro, dal più nuovo, con latenze e legami', () => {
  const registro = [
    { id: 'x9', tipo: 'uscita', esito: 'mandato', testo: 'Fatto: #812 a 2.', atMs: Date.parse('2026-12-10T13:05:00Z'), latenzaMs: 3000, risponde: 'u-77' },
    { id: 'a1', tipo: 'azione', op: 'priorita', numero: '812', entrata: 'u-77', auto: true, atMs: Date.parse('2026-12-10T13:04:00Z') },
    { id: 'u-77', tipo: 'entrata', testo: 'Metti il #812 a 2', atMs: Date.parse('2026-12-10T13:00:00Z'), latenzaMs: 1200 },
  ];
  const r = lancia(['telegram'], { telegram: { ok: true, collegato: true, bot: 'FiloManBot', tettoGiorno: 20, mandatiOggi: 1, raccolti: 0, scartati: 2, aperta: { id: 'u-77' }, registro } });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.inviati, [{ op: 'telegram', dati: {} }]);
  assert.match(r.out, /Telegram collegato \(@FiloManBot\): oggi 1 di 20 messaggi; raccolti per domani 0; scartati 2\./);
  assert.match(r.out, /Aperto: u-77/);
  assert.match(r.out, /2026-12-10 13:05 → owner x9 \(mandato, latenza 3 s, risponde a u-77\): Fatto: #812 a 2\./);
  assert.match(r.out, /13:04 · azione a1 \(per u-77, priorita #812\)/);
  assert.match(r.out, /13:00 ← owner u-77 \(latenza 1 s\): Metti il #812 a 2/);
  assert.match(T.righeTelegram({ collegato: false }).join('\n'), /non collegato/);
});

test('il ruolo racconta la chat e la fiducia come l’ha decisa l’owner', () => {
  const ruolo = readFileSync(join(REPO, 'routines', 'roles', 'manutentore.md'), 'utf8');
  const sezione = ruolo.slice(ruolo.indexOf('## La chat su Telegram')).replace(/\s+/g, ' ');
  assert.ok(ruolo.includes('## La chat su Telegram'));
  assert.match(sezione, /origine «telegram»/);
  assert.match(sezione, /aspetti e chiedi conferma/);
  assert.match(sezione, /vale come parola dell'owner per ciò che sai già fare/);
  assert.match(sezione, /I gesti di fiducia restano in Filo/);
  assert.match(sezione, /npm run manutentore -- scrivi-owner/);
});
