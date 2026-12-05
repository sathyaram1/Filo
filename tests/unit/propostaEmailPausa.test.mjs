// La proposta dell'email si sceglie solo ferma da mezzo secondo, con ogni strada (#1536): dentro la pausa Freccia giù
// resta della pagina e Invio non sceglie; un tasto tenuto premuto non evidenzia; la proposta che si sposta riarma la
// pausa; il clic e il menu aspettano anche loro. Al momento della scelta il campo si riguarda (#1124.3).
// Electron finto (come in archivedTabsStore.test.mjs): finestra, viste, scheda e frame registrano quello che ricevono.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';

const require = createRequire(import.meta.url);
const EMAIL = 'chi-usa-filo@example.com';

function emettitore() {
  const h = new Map();
  return {
    on(n, f) { (h.get(n) || h.set(n, []).get(n)).push(f); return this; },
    once(n, f) { return this.on(n, f); },
    emit(n, ...a) { for (const f of h.get(n) || []) f(...a); },
  };
}

class WebContentsView {
  constructor() {
    const wc = Object.assign(emettitore(), {
      isDestroyed: () => false,
      setWindowOpenHandler() {},
      loadURL() { setImmediate(() => wc.emit('did-finish-load')); },
      // La pagina della proposta disegna lo stato e ne dà subito la misura.
      send(canale, s) {
        if (canale === 'proposta-email:stato') setImmediate(() => wc.emit('ipc-message', {}, 'proposta-email:misura', { giro: s.giro, w: 300, h: 44 }));
      },
    });
    this.webContents = wc;
    this.b = { x: 0, y: 0, width: 0, height: 0 };
  }
  setBackgroundColor() {}
  setVisible(v) { this.visibile = v; }
  setBounds(b) { this.b = b; }
  getBounds() { return this.b; }
}

const menu = { voci: null };
const finti = {
  electron: {
    BrowserWindow: { getAllWindows: () => [], fromWebContents: () => null },
    webContents: { getFocusedWebContents: () => null },
    WebContentsView,
  },
  './shortcuts': { collegaScorciatoie() {} },
  './services/contatoriHomePagina': { misura() {} },
  './auth/google-auth': { isSignedIn: () => true, getProfile: () => ({ email: EMAIL }) },
  './popup-menu': { showPopupMenu(_w, voci) { menu.voci = voci; }, quandoChiuso() {} },
};
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (Object.hasOwn(finti, request)) return finti[request];
  return caricaOriginale.call(this, request, parent, isMain);
};
const { PropostaEmail, _test } = require('../../src/main/propostaEmail.js');

// Un campo che la scheda disegna col suo bordo, o (visibile = false) tutto di un colore. Il campo sta a tre px dai
// bordi della cattura, come la chiede il main.
function immagine(r, visibile) {
  const dati = Buffer.alloc(r.width * r.height * 4, 255);
  const m = 3;
  const riga = (y) => { for (let x = m; x < r.width - m; x++) dati.fill(0, (y * r.width + x) * 4, (y * r.width + x) * 4 + 3); };
  if (visibile) { riga(m); riga(r.height - 1 - m); }
  return { isEmpty: () => false, getSize: () => ({ width: r.width, height: r.height }), toBitmap: () => dati, resize() { return this; } };
}

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const giri = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

let n = 0;
// Una proposta a schermo riguarda il campo finché c'è: a fine prova va chiusa, se no il processo non esce.
const aperte = [];
afterEach(() => { while (aperte.length) aperte.pop().fine(); });
async function scena() {
  const figli = [];
  const win = Object.assign(emettitore(), {
    isDestroyed: () => false,
    contentView: { children: figli, addChildView(v) { const i = figli.indexOf(v); if (i >= 0) figli.splice(i, 1); figli.push(v); }, removeChildView() {} },
  });
  const inviati = [];
  const frame = { processId: 1, routingId: 1, origin: 'https://sito.test', detached: false, parent: null, isDestroyed: () => false, send: (_c, m) => inviati.push(m) };
  const scheda = Object.assign(emettitore(), {
    visibile: true,
    isDestroyed: () => false,
    getZoomFactor: () => 1,
    capturePage: async (r) => immagine(r, scheda.visibile),
  });
  const p = new PropostaEmail(win, { area: () => ({ x: 0, y: 88, width: 1000, height: 700 }) });
  const campo = 'a'.repeat(32);
  const metti = async (x, y) => {
    p.campo(scheda, frame, { campo, istanza: 'i', n: ++n, motivo: 'focus', x, y, w: 300, h: 32, ancora: '', valore: '', digitato: false }, { email: EMAIL, tema: null });
    await giri();
  };
  const tasto = (key, extra = {}) => {
    const preso = p.tasto(scheda, { type: 'keyDown', key, ...extra });
    p.tasto(scheda, { type: 'keyUp', key });
    return preso;
  };
  aperte.push(p);
  await metti(40, 40);
  return { p, scheda, inviati, metti, tasto, campo };
}

const riempimenti = (inviati) => inviati.filter((m) => m.email === EMAIL);

test('appena comparsa, Freccia giù e Invio vanno alla pagina e non scelgono; ferma da mezzo secondo sì', async () => {
  const { p, inviati, tasto } = await scena();
  assert.equal(p.mostrata, true);
  assert.equal(tasto('ArrowDown'), false, 'Freccia giù dentro la pausa resta della pagina');
  assert.equal(p.c.evidenziata, false);
  assert.equal(tasto('Enter'), false);
  await pausa(100);
  await giri();
  assert.deepEqual(riempimenti(inviati), []);

  await pausa(_test.ARMA_MS + 100);
  assert.equal(tasto('ArrowDown'), true);
  assert.equal(p.c.evidenziata, true);
  assert.equal(tasto('Enter'), true);
  await giri();
  assert.equal(riempimenti(inviati).length, 1);
});

test('una Freccia giù tenuta premuta non evidenzia', async () => {
  const { p, inviati, tasto } = await scena();
  await pausa(_test.ARMA_MS + 100);
  assert.equal(tasto('ArrowDown', { isAutoRepeat: true }), false);
  assert.equal(p.c.evidenziata, false);
  assert.equal(tasto('Enter'), false);
  await giri();
  assert.deepEqual(riempimenti(inviati), []);
});

test('evidenziata, poi spostata di più di 4 px: Invio non sceglie e la pausa riparte', async () => {
  const { p, inviati, tasto, metti } = await scena();
  await pausa(_test.ARMA_MS + 100);
  assert.equal(tasto('ArrowDown'), true);
  await metti(40, 60);
  assert.equal(p.mostrata, true);
  assert.equal(p.c.evidenziata, false);
  assert.equal(tasto('Enter'), false);
  assert.equal(tasto('ArrowDown'), false, 'spostata, la pausa riparte');
  await giri();
  assert.deepEqual(riempimenti(inviati), []);
});

test('il clic e il menu dentro la pausa non scelgono, e il menu offre solo di spegnerla', async () => {
  const { p, inviati } = await scena();
  p.vista.webContents.emit('ipc-message', {}, 'proposta-email:scegli', { giro: p.giro });
  p._menu({ giro: p.giro, x: 5, y: 5 });
  assert.deepEqual(menu.voci.filter((v) => v.action).map((v) => v.action), ['proposta-email:spegni']);
  await giri();
  assert.deepEqual(riempimenti(inviati), []);

  await pausa(_test.ARMA_MS + 100);
  p._menu({ giro: p.giro, x: 5, y: 5 });
  assert.deepEqual(menu.voci.filter((v) => v.action).map((v) => v.action), ['proposta-email:inserisci', 'proposta-email:spegni']);
  p.vista.webContents.emit('ipc-message', {}, 'proposta-email:scegli', { giro: p.giro });
  await giri();
  assert.equal(riempimenti(inviati).length, 1);
});

test('un campo che la scheda non disegna non riceve la proposta, e nascosto dopo la comparsa non si riempie', async () => {
  const a = await scena();
  a.scheda.visibile = false;
  await a.metti(40, 300);
  assert.equal(a.p.mostrata, false);
  // Il campo che compare con una dissolvenza, senza spostarsi, la riceve al controllo dopo.
  a.scheda.visibile = true;
  await pausa(800);
  await giri();
  assert.equal(a.p.mostrata, true);

  const { p, scheda, inviati } = await scena();
  assert.equal(p.mostrata, true);
  await pausa(_test.ARMA_MS + 100);
  scheda.visibile = false;
  p.vista.webContents.emit('ipc-message', {}, 'proposta-email:scegli', { giro: p.giro });
  await giri();
  assert.deepEqual(riempimenti(inviati), []);
  assert.equal(p.mostrata, false);
});
