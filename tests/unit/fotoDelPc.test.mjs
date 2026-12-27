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
// Su Windows le cartelle temporanee stanno in quella dell'utente: la sua casa, qui, è un'altra.
process.env.HOME = process.env.USERPROFILE = userData;
after(() => { for (const d of [userData, foto, altrove]) togliCartella(d); });

const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app: { getPath: () => userData, isPackaged: false, on() {}, whenReady: () => new Promise(() => {}) }, session: {}, ipcMain: { on() {}, handle() {} }, BrowserWindow: { getAllWindows: () => [] } };
  if (/immagineRidotta$/.test(request)) {
    const jpeg = (testo) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(testo)]).toString('base64');
    return { siLegge: (f) => /\.jpg$/.test(f), conRiduttore: (lavoro) => lavoro(async ({ file }, { lato }) => ({ dato: `data:image/jpeg;base64,${jpeg(`${file}|${lato}`)}` })) };
  }
  return caricaOriginale.call(this, request, parent, isMain);
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'main', 'services', 'loader.js'));
const Foto = require(join(ROOT, 'src', 'main', 'services', 'fotoDelPc.js'));
const Indice = require(join(ROOT, 'src', 'main', 'services', 'documentiIndice.js'));
const Carosello = require(join(ROOT, 'src', 'main', 'services', 'caroselloSfondo.js'));
const azioni = require(join(ROOT, 'src', 'main', 'services', 'azioni', 'immagini.js'));
const { prepara } = azioni;
const { Gate } = require(join(ROOT, 'src', 'main', 'services', 'impostazioniEffettive.js'));
const { decisioneAutonomia } = require(join(ROOT, 'src', 'main', 'services', 'autonomiaFonti.js'));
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

test('trovata la foto giusta, le altre dell\'utente non partono per riempire le alternative', async () => {
  const cerca = async (nominate, dove) => {
    const gate = { text: async ({ messages }) => { gruppi.push(JSON.stringify(messages).match(/data:image\/jpeg/g).length); return JSON.stringify({ trovate: gruppi.length === dove ? [1] : [] }); } };
    const gruppi = [];
    const voci = Array.from({ length: 300 }, (_, k) => ({ file: `/foto/${k}.jpg`, nominata: k < nominate }));
    return Foto.guarda(voci, { cosa: 'il gatto', gate, trovata: async () => true });
  };
  assert.equal((await cerca(1, 1)).guardate, S.FOTO_A_GRUPPO, 'la foto col nome giusto basta');
  assert.equal((await cerca(0, 1)).guardate, S.FOTO_A_GRUPPO * 4, 'fra le altre, un giro ancora per le alternative');
  assert.equal((await cerca(0, 0)).guardate, 300, 'finché non la trova va avanti');
});

// La risposta che l'app dà all'azione così come la scrive il modello: 'si' parte da sola, il resto è il riquadro.
async function parte(azione, livello, { privacy = null, richiesta = String(Math.random()) } = {}) {
  const impostazioni = { autonomia: { livello }, ...(privacy ? { security: { privacy } } : {}) };
  globalThis.SN_STORAGE.getSettings = async () => impostazioni;
  const a = { type: 'CERCA_FOTO', cosa: 'il mio gatto', ...azione };
  assert.equal(await prepara.CERCA_FOTO(a, { sender: null, richiesta }), null);
  const ing = AL.ingressi(a, { richiesta: 'la foto del mio gatto', impostazioni });
  return { a, risposta: decisioneAutonomia(ing, { impostazioni, dentroPerimetro: ing.dentroPerimetro }).risposta, testo: AL.describe(a) };
}

test('in Automatico chi ha scelto «chiedi sempre», o è in incognito, riceve comunque la domanda', async () => {
  const { runIncognito } = require(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
  assert.equal((await parte({}, 'automatico', { privacy: { livello: 'delicate' } })).risposta, 'si');
  assert.notEqual((await parte({}, 'automatico', { privacy: { livello: 'sempre' } })).risposta, 'si');
  assert.notEqual((await runIncognito(() => parte({}, 'automatico'))).risposta, 'si', 'in incognito vale «sempre» di serie');
  assert.equal((await runIncognito(() => parte({}, 'automatico', { privacy: { incognito: 'anticipo' } }))).risposta, 'si');
});

test('il tetto vale per la richiesta intera: rifare la ricerca con altre parole non guarda altre 300 foto senza chiedere', async () => {
  mkdirSync(join(foto, 'Archivio'), { recursive: true });
  for (const [anno, quante] of [[2020, 200], [2021, 240]]) {
    for (let k = 0; k < quante; k++) { const f = join(foto, 'Archivio', `${anno}-${k}.jpg`); writeFileSync(f, 'x'); utimesSync(f, new Date(anno, 5, 1), new Date(anno, 5, 1)); }
  }
  let viste = 0;
  Gate.text = async ({ messages }) => { viste += JSON.stringify(messages).match(/data:image\/jpeg/g).length; return '{"trovate":[]}'; };
  const richiesta = 'la foto del tramonto';
  const cerca = async (anno, chi = richiesta) => {
    const p = await parte({ dal: `${anno}-01-01`, al: `${anno}-12-31` }, 'automatico', { richiesta: chi });
    return { ...p, vai: () => azioni.CERCA_FOTO(p.a) };
  };
  const prima = await cerca(2020);
  assert.equal(prima.risposta, 'si');
  await prima.vai();
  const seconda = await cerca(2021);
  assert.equal(seconda.risposta, 'si');
  const esito = await seconda.vai();
  assert.equal(viste, S.FOTO_AL_MASSIMO, 'da solo guarda quante ne restano al tetto, non altre 300');
  assert.deepEqual([esito.output.foto.guardate, esito.output.foto.resto], [100, 140]);
  assert.notEqual((await cerca(2021)).risposta, 'si', 'raggiunto il tetto chiede');
  assert.equal((await cerca(2021, 'un\'altra richiesta')).risposta, 'si');
});

test('il carosello da una cartella prende anche le foto nelle sottocartelle per anno', async () => {
  const viaggi = join(altrove, 'Viaggi');
  for (const anno of ['2023', '2024']) { mkdirSync(join(viaggi, anno), { recursive: true }); writeFileSync(join(viaggi, anno, 'mare.jpg'), 'x'); }
  const r = await Carosello.dallaCartella(viaggi);
  assert.deepEqual(r.voci.map((v) => v.file), [join(viaggi, '2023', 'mare.jpg'), join(viaggi, '2024', 'mare.jpg')]);
  assert.equal(r.saltate, '');
});

test('le foto saltate si dicono anche quando altre si sono guardate, nella ricerca e nel carosello da una cartella', async () => {
  const elenca = Indice.elenca;
  Indice.elenca = async () => ({ trovati: new Map([[join(foto, 'a.jpg'), { m: 1 }], [join(foto, 'b.jpg'), { m: 1, nuvola: true }], [join(foto, 'c.jpg'), { m: 1, nuvola: true }]]), negate: [join(foto, 'Privata')], pieno: false });
  try {
    Gate.text = async () => '{"trovate":[]}';
    const { a } = await parte({}, 'automatico');
    const cercata = (await azioni.CERCA_FOTO(a)).output.foto;
    const giro = await Carosello.dallaCartella(foto);
    assert.equal(cercata.guardate, 1);
    for (const frase of [cercata.saltate, giro.saltate]) {
      assert.match(frase, /2 stanno solo nel cloud/);
      assert.match(frase, /non mi lascia leggere «Privata»/);
    }
  } finally { Indice.elenca = elenca; }
});

test('guardare le foto chiede a Conservativo e Normale, non in Automatico; in una cartella non sua e oltre il tetto chiede sempre', async () => {
  writeFileSync(join(altrove, 'x.jpg'), 'x');
  for (const [nome, azione, livello, daSola] of [
    ['conservativo', {}, 'conservativo', false],
    ['normale', {}, 'default', false],
    ['normale, il modello si dà il permesso da solo', { _daSola: true, _perimetro: 'tutto' }, 'default', false],
    ['automatico', {}, 'automatico', true],
    ['automatico, in una cartella fuori da quella personale', { cartella: altrove }, 'automatico', false],
    ['automatico, il seguito oltre il tetto', { da: S.FOTO_AL_MASSIMO }, 'automatico', false],
  ]) {
    const r = await parte(azione, livello);
    assert.equal(r.risposta === 'si', daSola, `${nome}: ${r.risposta}`);
    assert.match(r.testo, /rimpicciolit/, `${nome}: il riquadro dice cosa parte`);
  }
});
