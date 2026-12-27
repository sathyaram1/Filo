// #3498 — le foto dell'utente guardate da un modello: quante, quali e quando senza chiedere lo garantisce il codice,
// qualunque cosa scriva il modello. Dischi e cartelle veri; il modello, il riduttore e Electron sono finti.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { writeFileSync, mkdirSync, utimesSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const userData = cartellaTemporanea('filo-foto-dati-');
const foto = cartellaTemporanea('filo-foto-');
const altrove = cartellaTemporanea('filo-foto-fuori-');
process.env.FILO_USER_DATA = userData;
process.env.FILO_IMMAGINI_DIR = foto;
after(() => { for (const d of [userData, foto, altrove]) togliCartella(d); });

const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app: { getPath: () => userData, isPackaged: false, on() {}, whenReady: () => new Promise(() => {}) }, session: {}, ipcMain: { on() {}, handle() {} }, BrowserWindow: { getAllWindows: () => [] } };
  if (/immagineRidotta$/.test(request)) {
    return { siLegge: (f) => /\.jpg$/.test(f), conRiduttore: (lavoro) => lavoro(async ({ file }, { lato }) => ({ dato: `data:image/jpeg;base64,${Buffer.from(`${file}|${lato}`).toString('base64')}` })) };
  }
  return caricaOriginale.call(this, request, parent, isMain);
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'main', 'services', 'loader.js'));
const Foto = require(join(ROOT, 'src', 'main', 'services', 'fotoDelPc.js'));
const { prepara } = require(join(ROOT, 'src', 'main', 'services', 'azioni', 'immagini.js'));
const S = globalThis.SN_SFONDO_HOME;
const AL = globalThis.SN_ACTION_LEVELS;

const guarda = async (quante, trova) => {
  const gruppi = [];
  const gate = { text: async ({ messages }) => {
    const n = JSON.stringify(messages).match(/data:image\/jpeg/g).length;
    gruppi.push(n);
    return JSON.stringify({ trovate: trova(gruppi.length, n) });
  } };
  const voci = Array.from({ length: quante }, (_, k) => ({ file: `/foto/${k}.jpg` }));
  const trovate = [];
  const r = await Foto.guarda(voci, { cosa: 'il gatto', gate, trovata: async (v) => { trovate.push(v.file); return true; } });
  return { r, gruppi, trovate };
};

test('il modello non guarda mai più foto del tetto, a gruppi, e smette appena ne ha trovate abbastanza', async () => {
  const tutte = await guarda(S.FOTO_AL_MASSIMO + 80, () => []);
  assert.equal(tutte.r.guardate, S.FOTO_AL_MASSIMO);
  assert.ok(Math.max(...tutte.gruppi) <= S.FOTO_A_GRUPPO);

  // Numeri inventati o ripetuti nella risposta non diventano foto.
  const presto = await guarda(200, (_g, n) => [1, 2, 2, 0, n + 5, 3]);
  assert.equal(presto.trovate.length, S.FOTO_BASTANO);
  assert.deepEqual(presto.trovate.slice(0, 3), ['/foto/0.jpg', '/foto/1.jpg', '/foto/2.jpg']);
  assert.ok(presto.r.guardate < 50, `ne ha guardate ${presto.r.guardate}`);
});

test('le candidate: prima quelle col nome giusto, e una data chiesta esclude le altre senza mandarle a nessuno', async () => {
  mkdirSync(join(foto, 'Micio'), { recursive: true });
  const crea = (nome, giorno) => { const f = join(foto, nome); writeFileSync(f, 'x'); utimesSync(f, new Date(giorno), new Date(giorno)); return f; };
  crea('IMG_1.jpg', '2026-08-10');
  crea('IMG_2.jpg', '2026-08-12');
  const micio = crea(join('Micio', 'IMG_0.jpg'), '2026-08-01');
  crea('Gattò di patate.jpg', '2025-08-01');
  const tutte = await Foto.candidate({ parole: ['micio', 'gatto'] });
  assert.deepEqual(tutte.voci.map((v) => v.nominata), [true, true, false, false]);
  const estate = await Foto.candidate({ parole: ['micio', 'gatto'], dal: '2026-08-01', al: '2026-08-31' });
  assert.equal(estate.voci.length, 3);
  assert.equal(estate.voci[0].file, micio);
});

// Il livello con cui parte la ricerca, dopo il giro che fa il main; la conferma di livello 2 è il riquadro col numero.
async function livello(azione, { autonomia = 'default', privacy, richiesta = String(Math.random()) } = {}) {
  globalThis.SN_STORAGE.getSettings = async () => ({ autonomia: { livello: autonomia }, ...(privacy ? { privacy: { livello: privacy } } : {}) });
  const a = { type: 'CERCA_FOTO', cosa: 'il mio gatto', ...azione };
  assert.equal(await prepara.CERCA_FOTO(a, { sender: null, richiesta }), null);
  const SU = globalThis.SN_AUTONOMIA;
  return { livello: AL.levelFor ? AL.levelFor(a, { autonomia }) : null, daSola: a._daSola, testo: AL.describe(a), a, SU };
}

test('guardare le foto chiede a Conservativo e Normale, non in Automatico; fuori dalle cartelle dell\'utente e oltre il tetto chiede sempre', async () => {
  for (const [nome, azione, opzioni, atteso] of [
    ['conservativo', {}, { autonomia: 'conservativo' }, false],
    ['normale', {}, { autonomia: 'default' }, false],
    ['il modello si dà il permesso da solo', { _daSola: true, _perimetro: 'tutto' }, { autonomia: 'default' }, false],
    ['automatico', {}, { autonomia: 'automatico' }, true],
    ['automatico, in una cartella fuori da quella personale', { cartella: altrove }, { autonomia: 'automatico' }, false],
    ['automatico, il seguito oltre il tetto', { da: 2 }, { autonomia: 'automatico' }, false],
  ]) {
    writeFileSync(join(altrove, 'x.jpg'), 'x');
    const r = await livello(azione, opzioni);
    assert.equal(r.daSola, atteso, nome);
    assert.match(r.testo, /\d/, `${nome}: il riquadro dice quante foto`);
  }
});
