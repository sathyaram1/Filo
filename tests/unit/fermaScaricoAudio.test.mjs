// #3784 — L'audio da trascrivere si scarica da un sito che può tacere o gocciolare per sempre: lo Stop della chat chiude
// l'azione a ogni passo, e senza Stop la chiudono l'inattività e il tempo totale. Rete, modello e finestra sono finti.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const TMP = cartellaTemporanea('filo-ferma-audio-');
const metti = (id, exports) => { const p = require.resolve(id); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

let finestre = [];
class FinestraFinta {
  constructor() {
    this.chiusa = false;
    this.webContents = {
      once() {},
      executeJavaScript: async (codice) => {
        if (codice.includes('T.decodifica')) return { secondi: 40, pezzi: 2, inizi: [0, 30] };
        return codice.includes('wavDelPezzo(window') ? 'AAAA' : 0;
      },
    };
    finestre.push(this);
  }

  async loadURL() {}

  destroy() { this.chiusa = true; }
}
metti('electron', { app: { getPath: () => TMP }, BrowserWindow: FinestraFinta, session: { fromPartition: () => ({ protocol: { handle() {} } }) } });

let modello = async () => ({ text: 'ciao', costEur: 0 });
metti('../../src/main/services/chiamateModello.js', {
  controllaTrascrizione: async () => ({ model: 'm', provider: 'p' }),
  handleAIRequest: (r) => modello(r),
});

require('../../src/shared/messages.js');
require('../../src/shared/constants.js');
require('../../src/shared/dictationSegmenter.js');
require('../../src/shared/trascriviMedia.js');
const M = require('../../src/main/services/trascriviMedia.js');
const P = require('../../src/main/services/perContoDellaScheda.js');
const { inattivitaMs, totaleMs } = M._dip;

const URL_AUDIO = 'https://radio.example/puntata.mp3';
const pezzoDiAudio = new Uint8Array(1000);

// Un sito che manda un pezzo ogni `ogni` ms, `quanti` volte; dopo l'ultimo tace, o chiude se `chiude`. Mai senza fine: chi
// non sa fermarsi darebbe un processo appeso al posto di un rosso.
function corpo({ ogni = 10, quanti = 700, chiude = false } = {}) {
  let timer;
  let mandati = 0;
  const stato = { annullato: false };
  stato.corpo = new ReadableStream({
    start(c) {
      const passo = () => {
        if (mandati < quanti) { c.enqueue(pezzoDiAudio); mandati++; timer = setTimeout(passo, ogni); } else if (chiude) c.close();
      };
      passo();
    },
    cancel() { stato.annullato = true; clearTimeout(timer); },
  });
  return stato;
}
const audio = (stato) => new Response(stato.corpo, { status: 200, headers: { 'content-type': 'audio/mpeg' } });
const chiedi = (signal = null) => M.perLaChat({ url: URL_AUDIO, signal });

// Lo Stop a richiesta avviata: l'azione deve chiudersi subito dopo, non alla fine di uno scarico che non finisce.
async function fermaDopo(ms, azione) {
  const ac = new AbortController();
  let premuto = 0;
  setTimeout(() => { premuto = Date.now(); ac.abort(); }, ms);
  const esito = await azione(ac.signal);
  assert.ok(premuto, 'l\'azione non è finita prima dello Stop');
  assert.ok(Date.now() - premuto < 1000, `finita ${Date.now() - premuto} ms dopo lo Stop`);
  return esito;
}

beforeEach(() => {
  finestre = [];
  modello = async () => ({ text: 'ciao', costEur: 0 });
  Object.assign(M._dip, { inattivitaMs, totaleMs });
  M._ricordate.clear();
  M._aMeta.clear();
});

test('le attese vere: mezzo minuto di silenzio, tre ore in tutto', () => {
  assert.equal(inattivitaMs, 30000);
  assert.equal(totaleMs, 3 * 3600 * 1000);
});

test('il sito non risponde: lo Stop chiude l\'azione e la richiesta', { timeout: 8000 }, async () => {
  let segnale = null;
  M._dip.scarica = (_u, o) => { segnale = o.signal; return new Promise(() => {}); };
  const r = await fermaDopo(60, chiedi);
  assert.equal(r.executed, false);
  assert.equal(r.output.errore, 'ABORTED');
  assert.equal(r.output.frase, 'Trascrizione fermata.');
  assert.equal(segnale.aborted, true, 'anche la richiesta di rete si ferma');
});

test('il sito tace dopo l\'inizio, o gocciola: lo Stop chiude l\'azione e il corpo', { timeout: 8000 }, async () => {
  for (const opzioni of [{ quanti: 1 }, { ogni: 15 }]) {
    const s = corpo(opzioni);
    M._dip.scarica = async () => audio(s);
    const r = await fermaDopo(80, chiedi);
    assert.equal(r.output.errore, 'ABORTED');
    await new Promise((ok) => setImmediate(ok));
    assert.equal(s.annullato, true, 'il sito non resta collegato');
  }
});

test('una pagina che tace mentre se ne cerca l\'audio si ferma', { timeout: 8000 }, async () => {
  M._dip.scarica = async () => new Response(corpo({ quanti: 1 }).corpo, { status: 200, headers: { 'content-type': 'text/html' } });
  const r = await fermaDopo(60, chiedi);
  assert.equal(r.output.errore, 'ABORTED');
});

test('senza Stop, un sito che tace e uno che gocciola finiscono col loro perché', { timeout: 8000 }, async () => {
  Object.assign(M._dip, { inattivitaMs: 80, totaleMs: 5000 });
  M._dip.scarica = async () => audio(corpo({ quanti: 1 }));
  const muto = await chiedi();
  assert.equal(muto.output.errore, 'scaricamento');
  assert.match(muto.output.frase, /ha smesso di mandare il file/);

  Object.assign(M._dip, { inattivitaMs: 2000, totaleMs: 200 });
  M._dip.scarica = async () => audio(corpo({ ogni: 15 }));
  const goccia = await chiedi();
  assert.equal(goccia.output.errore, 'scaricamento');
  assert.match(goccia.output.frase, /troppo piano/);
});

test('un sito lento che finisce si trascrive: l\'inattività riparte a ogni pezzo', { timeout: 8000 }, async () => {
  Object.assign(M._dip, { inattivitaMs: 300, totaleMs: 5000 });
  M._dip.scarica = async () => audio(corpo({ ogni: 60, quanti: 10, chiude: true }));
  const r = await chiedi();
  assert.equal(r.executed, true, JSON.stringify(r.output));
  assert.match(r.output.trascrizione, /ciao/);
});

test('lo Stop mentre il modello trascrive chiude l\'azione e la finestra che decodifica', { timeout: 8000 }, async () => {
  M._dip.scarica = async () => audio(corpo({ quanti: 1, chiude: true }));
  modello = () => new Promise(() => {});
  const r = await fermaDopo(80, chiedi);
  assert.equal(r.output.errore, 'ABORTED');
  await new Promise((ok) => setImmediate(ok));
  assert.equal(finestre.length, 1);
  assert.equal(finestre[0].chiusa, true);
});

test('fermata a metà: il testo già scritto torna col suo minuto, e la ripresa manda solo ciò che manca', { timeout: 8000 }, async () => {
  M._dip.scarica = async () => audio(corpo({ quanti: 1, chiude: true }));
  let chiamate = 0;
  modello = () => (++chiamate === 1 ? Promise.resolve({ text: 'il primo mezzo minuto' }) : new Promise(() => {}));
  const r = await fermaDopo(150, chiedi);
  assert.match(r.output.trascrizione, /il primo mezzo minuto/);
  assert.equal(r.output.fermata, '0:30');
  assert.equal(r.output.durata, '0:40');
  assert.equal(chiamate, 2);

  modello = async () => { chiamate++; return { text: 'e il resto' }; };
  const fine = await chiedi();
  assert.equal(fine.executed, true, JSON.stringify(fine.output));
  assert.match(fine.output.trascrizione, /il primo mezzo minuto[\s\S]*e il resto/);
  assert.equal(chiamate, 3);
});

test('un\'azione già fermata non chiede niente al sito', async () => {
  let richieste = 0;
  M._dip.scarica = async () => { richieste++; return audio(corpo({ quanti: 1, chiude: true })); };
  const r = await chiedi(AbortSignal.abort());
  assert.equal(r.output.errore, 'ABORTED');
  assert.equal(richieste, 0);
});

test('l\'audio preso dalla scheda si ferma allo stesso modo, senza lasciare file', { timeout: 8000 }, async () => {
  for (const richiesta of [() => new Promise(() => {}), async () => ({ risposta: audio(corpo({ quanti: 1 })) })]) {
    P._dip.richiesta = richiesta;
    const ses = { resolveProxy: async () => 'DIRECT', resolveHost: async () => ({ endpoints: [{ address: '93.184.216.34' }] }), getUserAgent: () => 'Mozilla/5.0' };
    const wc = { session: ses, isDestroyed: () => false, getURL: () => 'https://radio.example/' };
    M._media.set('prova', { sender: { wc, url: 'https://radio.example/' }, url: URL_AUDIO, politiche: [], scade: Date.now() + 60000 });
    const e = await fermaDopo(80, (signal) => M.inStreaming({ payload: { mediaId: 'prova' }, signal }).catch((x) => x));
    assert.equal(e.code, 'ABORTED', e.message);
  }
  await new Promise((ok) => setTimeout(ok, 50));
  assert.deepEqual(readdirSync(TMP).filter((f) => f.startsWith('filo-media-')), []);
});
