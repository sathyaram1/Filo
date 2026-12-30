// #3491 — ciò che Filo ricorda di un video: in incognito niente, mai il nome in chiaro, e cancellata la visita se ne va.
// E dalla chat, muovere il video parte da sé, scrivere un file no se nel compito c'è testo di altri.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const dir = cartellaTemporanea('filo-lettore-');
mkdirSync(dir, { recursive: true });
process.env.FILO_USER_DATA = dir;
require(join(ROOT, 'src', 'shared', 'lettoreVideo.js'));
require(join(ROOT, 'src', 'shared', 'actionLevels.js'));
const Lettore = require(join(ROOT, 'src', 'main', 'services', 'lettoreVideo.js'));

const file = join(dir, 'video-visti.json');
const letto = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).video : []);

test('il punto di un video si ricorda senza il suo nome, in incognito mai, e cancellare la visita lo toglie', () => {
  const visto = { id: 'f:aaa', url: 'file:///home/anna/visita-medica.mp4', incognito: false };
  Lettore.salva(visto, { t: 2412, durata: 7200, velocita: 0.5, pezzo: { da: 723, a: 734 }, titolo: 'testo della pagina' });
  Lettore.salva({ id: 'f:bbb', url: 'file:///home/anna/segreto.mp4', incognito: true }, { t: 90 });
  Lettore.scrivi();
  assert.deepEqual(letto().map((v) => [v.id, v.stato]), [['f:aaa', { t: 2412, durata: 7200, velocita: 0.5, pezzo: { da: 723, a: 734 } }]]);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /visita-medica|segreto|testo della pagina/);
  Lettore.dimentica({ indirizzi: ['file:///home/anna/altro.mp4'] });
  assert.equal(letto().length, 1);
  Lettore.dimentica({ indirizzi: [visto.url] });
  assert.deepEqual(letto(), []);
  togliCartella(dir);
});

test('dalla chat, muovere il video non chiede niente; lasciare un file nei Download costa come un\'azione', () => {
  const costo = (cosa) => globalThis.SN_ACTION_LEVELS.costoFor({ type: 'COMANDA_VIDEO', cosa, da: '1:00', a: '1:10', valore: '0,5' });
  for (const c of globalThis.SN_LETTORE_VIDEO.COMANDI) assert.equal(costo(c), /salva|fotogramma|condividi/.test(c) ? 1 : 0, c);
  assert.equal(costo('Salva pezzo'), 1, 'scritto diverso resta quel comando');
});

test('la chat sa com’è girato il video, chiede lo stato che vuole, e il minuto cliccato ritrova quel video', () => {
  const L = globalThis.SN_LETTORE_VIDEO;
  const detto = L.contesto({ nome: 'festa.mp4', percorso: '/casa/festa.mp4' }, { t: 65, durata: 600, specchio: true, ruota: 90 });
  assert.match(detto, /Si vede allo specchio e ruotato di 90°/);
  assert.deepEqual(L.delContesto(detto), { dove: '/casa/festa.mp4', durata: 600 });
  assert.equal(L.delContesto('Percorso sul computer: /casa/altro.mp4'), null);
  // Ripetuto non torna indietro: chi non sa com'era prima ottiene lo stesso ciò che ha chiesto.
  for (const [chiesto, valore] of [[{ cosa: 'specchia', valore: 'sì' }, true], [{ cosa: 'specchia', valore: 'no' }, false], [{ cosa: 'specchia' }, true], [{ cosa: 'ruota', valore: '180' }, 180]]) {
    assert.equal(L.comando(chiesto).comando.valore, valore, JSON.stringify(chiesto));
  }
});

test('la riga in chat dice dov’è il file, non «salvato» mentre si prepara o si chiede ancora dove metterlo', () => {
  for (const m of ['capabilities', 'constants', 'esitoAzione', 'righeAttivita']) require(join(ROOT, 'src', 'shared', `${m}.js`));
  const riga = (cosa, uscita) => globalThis.SN_RIGHE_ATTIVITA.riga({ type: 'COMANDA_VIDEO', cosa, _executed: true, _output: { ok: true, cosa, uscita } }).text;
  for (const u of ['preparo', 'chiede']) assert.doesNotMatch(riga('salva_copia', u), /salvata/i, u);
  assert.doesNotMatch(riga('salva_pezzo', 'preparo'), /salvato/i);
  assert.match(riga('salva_pezzo', 'salvato'), /salvato nei Download/);
  for (const u of ['appunti', 'cartella']) assert.doesNotMatch(riga('condividi', u), /condiviso|condividere/i, u);
});
