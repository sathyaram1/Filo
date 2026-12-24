// #2407 — sospendere una scheda ferma la pagina: chi perderebbe qualcosa dice di no, ognuno col suo motivo. Le regole sul
// testo e sui siti sempre aperti sono quelle vere; la scheda con del testo in un modulo vero sta in home-app-batteria.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
require(join(SRC, 'shared', 'tabTriage.js'));
const { RiordinoSchede } = require(join(SRC, 'main', 'tabs', 'riordino.js'));
const { SospensioneSchede } = require(join(SRC, 'main', 'tabs', 'sospensione.js'));

const URL_SCHEDA = 'https://www.giochi.it/partita';
const webContents = (usati = []) => ({
  isDestroyed: () => false, getURL: () => URL_SCHEDA, getZoomLevel: () => 0,
  _filoSegni: { origine: 'https://www.giochi.it', usati: new Set(usati), negati: new Set() },
});
function gestore(altro = {}, { sempre = [], usati = [] } = {}) {
  const tab = { id: 'a', url: URL_SCHEDA, title: 'Gioco', view: { webContents: webContents(usati) }, ...altro };
  const g = Object.create(RiordinoSchede.prototype);
  for (const m of ['motivoSospensione', 'sospendiScheda']) g[m] = SospensioneSchede.prototype[m];
  return Object.assign(g, { tab, tabs: [tab, { id: 'b' }], activeId: 'b', _sempreAperte: sempre, rifatte: [], _recreateView(t) { this.rifatte.push(t.id); } });
}

const NO = [
  ['gia-sospesa', { _rinviata: true }],
  ['non-sospendibile', { isInternal: true }],
  ['non-sospendibile', { url: 'filo://newtab/' }],
  ['caricamento', { loading: true }],
  ['suona', { audible: true }],
  ['suona', { _mediaInCorso: true }],
  ['testo', { formDirty: true }],
  ['testo', { _bozza: { sito: 'https://www.giochi.it', url: 'https://www.giochi.it/scrivi' } }],
  ['serve-accesa', { osservata: true }],
  ['serve-accesa', { osservataChat: true }],
  ['serve-accesa', {}, { sempre: ['giochi.it'] }],
  ['in-uso', {}, { usati: ['audio'] }],
  ['in-uso', {}, { usati: ['video'] }],
  ['in-uso', {}, { usati: ['schermo'] }],
];

test('una scheda dietro, ferma e senza niente da perdere si sospende', () => {
  for (const usati of [[], ['notifiche']]) {
    const g = gestore({}, { usati });
    assert.equal(g.motivoSospensione(g.tab), null);
    assert.deepEqual(g.sospendiScheda('a'), { ok: true, titolo: 'Gioco', url: URL_SCHEDA });
    assert.deepEqual(g.rifatte, ['a']);
  }
});

for (const [motivo, scheda, opzioni] of NO) {
  test(`non si sospende: ${motivo} ${JSON.stringify({ ...scheda, ...opzioni })}`, () => {
    const g = gestore(scheda, opzioni);
    assert.equal(g.motivoSospensione(g.tab), motivo);
    assert.deepEqual(g.sospendiScheda('a'), { ok: false, errore: motivo });
    assert.deepEqual(g.rifatte, [], 'la pagina non si tocca');
  });
}

test('quella davanti e quella che non c\'è più', () => {
  const g = gestore();
  g.activeId = 'a';
  assert.deepEqual(g.sospendiScheda('a'), { ok: false, errore: 'davanti' });
  assert.deepEqual(g.sospendiScheda('sparita'), { ok: false, errore: 'chiusa' });
});
