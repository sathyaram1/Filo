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
  rmSync(dir, { recursive: true, force: true });
});

test('dalla chat, muovere il video non chiede niente; lasciare un file nei Download costa come un\'azione', () => {
  const costo = (cosa) => globalThis.SN_ACTION_LEVELS.costoFor({ type: 'COMANDA_VIDEO', cosa, da: '1:00', a: '1:10', valore: '0,5' });
  for (const c of globalThis.SN_LETTORE_VIDEO.COMANDI) assert.equal(costo(c), /salva|fotogramma/.test(c) ? 1 : 0, c);
  assert.equal(costo('Salva pezzo'), 1, 'scritto diverso resta quel comando');
});
