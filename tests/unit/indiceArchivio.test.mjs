// L'indice delle schede chiuse riparte da solo (#825.4): dopo un «troppe richieste» riprova con meno chiamate insieme,
// si rifà quando cambia il modello predefinito, parte anche se la configurazione arriva tardi, e davanti a un errore
// irrisolvibile si ferma e lo dice una volta. Il fornitore è finto, la coda è quella vera dell'app.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/codaAdattiva.js');
const { creaIndice, motivoFermo, tipoErrore } = require('../../src/main/services/indiceArchivio.js');

const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
async function finché(cond, ms = 5000) {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('tempo scaduto');
    await dorme(5);
  }
}

function banco({ schede = 300, modello = 'emb-1', risposta = null, attesa = null } = {}) {
  const voci = Array.from({ length: schede }, (_, i) => ({ id: `s${i}`, title: `Scheda ${i}`, snippet: `testo ${i}` }));
  const remoto = { modello };
  const chiamate = [];
  const avvisi = [];
  let inVolo = 0;
  const indice = creaIndice({
    lista: async () => voci.map((v) => ({ ...v })),
    aggiorna: async (id, patch) => { Object.assign(voci.find((v) => v.id === id), patch); },
    impostazioni: async () => ({ modello: remoto.modello }),
    tentativo: (s) => (s.modello ? { model: s.modello } : null),
    acceso: () => true,
    filtro: async () => null,
    restaQui: () => false,
    quantizza: (v) => v,
    coda: globalThis.SN_CODA_ADATTIVA,
    crediti: (e) => Number(e && e.status) === 402,
    avvisa: (motivo, err, m) => avvisi.push({ motivo, modello: m }),
    ripresaPrimaMs: 20,
    ripresaMaxMs: 80,
    ...(attesa ? { attesa } : {}),
    vettori: async (texts, settings) => {
      const n = chiamate.length;
      inVolo++;
      const c = { n, t: Date.now(), fine: Infinity, inVolo, modello: settings.modello };
      chiamate.push(c);
      try {
        await dorme(10);
        const errore = risposta && risposta(n);
        if (errore) throw errore;
        return { vectors: texts.map(() => [1, 2, 3]), model: settings.modello };
      } finally { inVolo--; c.fine = Date.now(); }
    },
  });
  const conVettore = (m) => voci.filter((v) => v.embedModel === m && Array.isArray(v.embedding)).length;
  return { voci, remoto, chiamate, avvisi, indice, conVettore };
}

const errore = (status, extra = {}) => Object.assign(new Error(`OpenRouter ${status}`), { status, ...extra });

test('300 schede e un «troppe richieste»: alla riprova tutte hanno il vettore, e dopo l\'errore le chiamate insieme sono meno', async () => {
  const b = banco({ risposta: (n) => (n === 0 ? errore(429, { retryAfterMs: 30 }) : null) });
  const t0 = Date.now();
  await b.indice.indicizza();
  await finché(() => b.conVettore('emb-1') === 300);
  assert.ok(Date.now() - t0 < 3000, `ci ha messo ${Date.now() - t0} ms`);
  // La prima ondata si riconosce da chi era in volo, non da una finestra di millisecondi: sotto carico la macchina
  // può fermare il processo fra una partenza e l'altra (#3017).
  const prima = b.chiamate.slice(0, 4);
  assert.ok(prima.every((c) => c.t <= b.chiamate[0].fine), `partenze: ${prima.map((c) => c.t - b.chiamate[0].t)}`);
  assert.equal(prima[3].inVolo, 4);
  // Le chiamate partite dopo l'errore: quante insieme, contando solo loro (le quattro di prima stanno finendo) e
  // nell'ordine di partenza, non per millisecondo. Senza il rallentamento le prime due partono insieme (#3017.1).
  const dopo = b.chiamate.slice(4);
  assert.ok(dopo.length >= 2);
  const insieme = (c, i) => dopo.filter((d, j) => j <= i && c.t < d.fine).length;
  assert.deepEqual([insieme(dopo[0], 0), insieme(dopo[1], 1)], [1, 1], `insieme: ${dopo.map(insieme)}`);
  assert.ok(Math.max(...dopo.map(insieme)) < 4, `insieme: ${dopo.map(insieme)}`);
  assert.deepEqual(b.avvisi, []);
});

test('il modello predefinito cambia nella configurazione remota: tutte le schede si rifanno col modello nuovo', async () => {
  const b = banco({ schede: 120 });
  await b.indice.indicizza();
  await finché(() => b.conVettore('emb-1') === 120);
  b.remoto.modello = 'emb-2';
  await b.indice.cambioConfigurazione(0);
  await finché(() => b.conVettore('emb-2') === 120);
  assert.ok(b.chiamate.some((c) => c.modello === 'emb-2'));
});

test('la configurazione dei modelli arriva dopo l\'avvio: l\'indice parte lo stesso', async () => {
  const b = banco({ schede: 60, modello: null });
  b.indice.programma(0);
  await dorme(40);
  assert.equal(b.chiamate.length, 0);
  b.remoto.modello = 'emb-1';
  await b.indice.cambioConfigurazione(0);
  await finché(() => b.conVettore('emb-1') === 60);
});

test('il server giù per un po\': l\'indice riprova con attese che crescono finché le schede hanno tutte il vettore', async () => {
  const b = banco({ schede: 100, attesa: () => 5, risposta: (n) => (n < 12 ? errore(503) : null) });
  b.indice.programma(0);
  await finché(() => b.conVettore('emb-1') === 100);
  assert.equal(b.indice.stato().ripreseFallite, 0);
  assert.deepEqual(b.avvisi, []);
});

test('crediti finiti: niente ciclo, un avviso solo; riparte quando la configurazione cambia', async () => {
  let crediti = false;
  const b = banco({ schede: 100, risposta: () => (crediti ? null : errore(402)) });
  await b.indice.indicizza();
  await dorme(150);
  const fatte = b.chiamate.length;
  assert.ok(fatte <= 4, `chiamate: ${fatte}`);
  b.indice.programma(0);
  await dorme(60);
  assert.equal(b.chiamate.length, fatte, 'fermo: non riprova da solo');
  assert.deepEqual(b.avvisi, [{ motivo: 'crediti', modello: 'emb-1' }]);
  crediti = true;
  await b.indice.cambioConfigurazione(0);
  await finché(() => b.conVettore('emb-1') === 100);
});

test('un modello che non esiste più: avviso col suo motivo, una volta', async () => {
  const b = banco({ schede: 10, risposta: () => errore(404, { message: 'No endpoints found for emb-x', code: 'MODEL_UNAVAILABLE' }) });
  await b.indice.indicizza();
  await b.indice.indicizza();
  assert.deepEqual(b.avvisi, [{ motivo: 'modello', modello: 'emb-1' }]);
});

// #1812.1: il router che non trova un servizio ammesso dall'account non dice che il modello è sparito.
test('il modello lo dice l\'etichetta del fornitore, non il testo: i servizi esclusi dalla privacy dell\'account non sono un modello sparito', async () => {
  const privacy = errore(404, { message: 'OpenRouter 404: No endpoints found matching your data policy (Free model publication)', code: 'DATA_POLICY' });
  assert.equal(motivoFermo(privacy), 'fornitori');
  assert.equal(motivoFermo(errore(404, { message: 'OpenRouter 404: No allowed providers are available', code: 'NO_PROVIDER_ALLOWED' })), 'fornitori');
  // Senza etichetta il testo non basta a dire «sparito».
  assert.equal(motivoFermo(errore(404, { message: 'OpenRouter 404: No endpoints available' })), 'rifiuto');
  assert.equal(motivoFermo(errore(400, { message: 'model emb-x does not exist' })), 'rifiuto');
  const b = banco({ schede: 10, risposta: () => privacy });
  await b.indice.indicizza();
  assert.deepEqual(b.avvisi, [{ motivo: 'fornitori', modello: 'emb-1' }]);
});

test('i motivi di un fermo: politica, limite di spesa, crediti; la rete e il server non fermano', () => {
  const crediti = (e) => Number(e && e.status) === 402;
  assert.equal(motivoFermo(Object.assign(errore(404), { code: 'NO_ALLOWED_HOST' })), 'politica');
  assert.equal(motivoFermo(Object.assign(new Error('limite'), { code: 'LIMIT_REACHED' })), 'limite');
  assert.equal(motivoFermo(errore(402), { crediti }), 'crediti');
  assert.equal(tipoErrore(Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })), 'passeggero');
  assert.equal(tipoErrore(errore(502)), 'passeggero');
  assert.equal(tipoErrore(errore(429)), 'lento');
  assert.equal(tipoErrore(errore(402), { crediti }), 'fatale');
});

test('riprovare o fermarsi lo decide la regola del cancello dei modelli: un codice che lì si riprova, l\'indice lo riprova', async () => {
  const gate = globalThis.SN_MODEL_GATE;
  const vera = gate.tipoErrore;
  gate.tipoErrore = (err) => (Number(err && err.status) === 418 ? 'passeggero' : vera(err));
  try {
    assert.equal(tipoErrore(errore(418)), 'passeggero');
    const b = banco({ schede: 60, attesa: () => 5, risposta: (n) => (n < 3 ? errore(418) : null) });
    b.indice.programma(0);
    await finché(() => b.conVettore('emb-1') === 60);
    assert.deepEqual(b.avvisi, []);
  } finally { gate.tipoErrore = vera; }
  assert.equal(tipoErrore(errore(418)), 'fatale');
});
