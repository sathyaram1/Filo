// #4296 — due cose della riapertura che solo Windows fa vedere: il clic sull'icona di Filo mentre si installa, e la
// finestra massimizzata ridotta a icona. Electron e la finestra sono finti.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dati = cartellaTemporanea('filo-riapertura-');
const electron = { app: { getPath: () => dati, getVersion: () => '0.2.233' }, screen: { getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }] } };
const origLoad = Module._load;
Module._load = function (request, ...resto) { return request === 'electron' ? electron : origLoad.call(this, request, ...resto); };
const Riapertura = require(join(ROOT, 'src', 'main', 'riaperturaDopoAggiornamento.js'));

const MIN = 60 * 1000;
const ORA = Date.now();

test('il clic sull\'icona aspetta per tutta l\'installazione, e apre Filo quando non c\'è più niente da aspettare', () => {
  for (const [cosa, aspetta, { dopo = MIN, versione = '0.2.234', accesoDa = 24 * 60, ...clic }] of [
    ['appena chiuso', true, { dopo: 0 }],
    ['installazione lenta', true, { dopo: 9 * MIN }],
    ['chiusura e installazione al limite', true, { dopo: 12 * MIN }],
    ['installazione finita: questa è la versione nuova', false, { versione: '0.2.233' }],
    ['troppo tardi: nessuno installa più', false, { dopo: 13 * MIN }],
    ['computer riacceso a metà dell\'installazione', false, { dopo: 5 * MIN, accesoDa: 1 }],
    ['lo apre l\'installatore', false, { argv: ['Filo.exe', '--updated'] }],
    ['fuori da Windows', false, { piattaforma: 'linux' }],
  ]) {
    assert.ok(Riapertura.scrivi({ versione, ora: ORA, finestra: {} }));
    const esito = Riapertura.clicDuranteInstallazione({ piattaforma: 'win32', argv: ['Filo.exe'], ora: ORA + dopo, accesoDaMs: accesoDa * MIN, ...clic });
    assert.equal(esito, aspetta, cosa);
    // Il segno resta a chi riapre Filo, e dice che l'utente lo sta aspettando.
    assert.equal(Riapertura._leggiFile()?.richiesta, aspetta || undefined, cosa);
  }
});

// Come risponde Windows: ridotta a icona, la finestra dice di non essere massimizzata.
function finestra() {
  const w = new EventEmitter();
  const s = { massimizzata: false, icona: false, visibile: false };
  const riduci = () => { s.icona = true; w.emit('minimize'); };
  return Object.assign(w, {
    isDestroyed: () => false, isFocused: () => false, isVisible: () => s.visibile, setBounds() {},
    getNormalBounds: () => ({ x: 10, y: 10, width: 1000, height: 700 }),
    isMinimized: () => s.icona, isMaximized: () => s.massimizzata && !s.icona,
    showInactive() { s.visibile = true; },
    maximize() { s.massimizzata = true; w.emit('maximize'); },
    unmaximize() { s.massimizzata = false; w.emit('unmaximize'); },
    // `minimize` lo chiama Filo, `riduci` è l'utente.
    minimize: riduci, riduci,
  });
}

test('massimizzata e ridotta a icona si riapre così, anche dopo due aggiornamenti di fila', () => {
  const prima = finestra();
  Riapertura.segui(prima);
  prima.maximize();
  prima.minimize();
  const f = Riapertura.fotografa(prima);
  assert.deepEqual([f.massimizzata, f.icona], [true, true]);

  const dopo = finestra();
  Riapertura.segui(dopo);
  Riapertura.mostra(dopo, { finestra: f });
  const ancora = Riapertura.fotografa(dopo);
  assert.deepEqual([ancora.massimizzata, ancora.icona], [true, true]);

  const piccola = finestra();
  Riapertura.segui(piccola);
  piccola.maximize();
  piccola.unmaximize();
  piccola.minimize();
  assert.equal(Riapertura.fotografa(piccola).massimizzata, false, 'tornata piccola prima di ridurla');
});
