// Prove del giro 1 sulla consegna dall'esito ignoto (#2810): non aprono Filo, usano lo strumento della consegna con un
// canale finto. r1: un esito ignoto non si dimentica quando una risposta dopo è un no o un collegamento mai partito.
// r2: l'attesa sta dentro i due minuti di una chiamata in primo piano anche quando il canale risponde lento.

import { test, expect } from '@playwright/test';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const canale = () => import(pathToFileURL(resolve(ROOT, 'scripts', 'routine-channel.mjs')).href);

const PAGINA = { status: 504, body: '<html><body>upstream request timeout</body></html>' };
const GIA_SUPERATA = { status: 401, body: { ok: false, reason: 'illegal_transition', detail: 'la verifica è già superata e il lavoro aspetta il controllo di sicurezza' } };
const mai = (codice) => Object.assign(new TypeError('fetch failed'), { cause: { code: codice } });

function fintoCanale(risposte, { durataMs = 0, orologio = null } = {}) {
  let n = 0;
  return async () => {
    const r = risposte[Math.min(n++, risposte.length - 1)];
    if (orologio) orologio.ms += durataMs;
    if (r instanceof Error) throw r;
    return { status: r.status, text: async () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body)) };
  };
}

test.beforeAll(() => { process.env.NODE_TEST_CONTEXT = process.env.NODE_TEST_CONTEXT || 'verifica-2810'; });

test('r1 una critica forse registrata (pagina al posto della risposta) e poi il no «già superata»: resta esito ignoto, non «rifiutata»', async () => {
  const ch = await canale();
  const r = await ch.deliver('biglietto', 'verdict', { critique: 'Provato: regge.', sha: '' }, {
    fetchImpl: fintoCanale([PAGINA, PAGINA, PAGINA, GIA_SUPERATA]), sleep: async () => {}, atteseConsegna: [0, 0, 0],
  });
  expect(r.outcome === 'ok' || r.esitoIgnoto === true, `esito: ${JSON.stringify(r)}`).toBe(true);
  expect(ch.testoConsegnaSospesa(r) || '').not.toBe('');
});

test('r1 una consegna forse arrivata (collegamento interrotto) e poi un collegamento mai partito: resta esito ignoto, non «NON registrata»', async () => {
  const ch = await canale();
  for (const seguito of [mai('ECONNREFUSED'), mai('EAI_AGAIN')]) {
    const r = await ch.deliver('biglietto', 'verdict', { critique: 'Provato: regge.', sha: '' }, {
      fetchImpl: fintoCanale([mai('ECONNRESET'), seguito]), sleep: async () => {}, atteseConsegna: [0, 0, 0],
    });
    expect(r.esitoIgnoto, `dopo ${seguito.cause.code}: ${JSON.stringify(r)}`).toBe(true);
  }
});

test('r2 il canale che risponde con una pagina dopo 25 s a ogni richiesta: la consegna finisce con la sua istruzione entro i due minuti', async () => {
  const ch = await canale();
  const orologio = { ms: Date.parse('2026-12-02T12:00:00Z') };
  const partenza = orologio.ms;
  const vero = Date.now;
  Date.now = () => orologio.ms;
  let r;
  try {
    r = await ch.deliver('biglietto', 'verdict', { critique: 'Provato: regge.', sha: '' }, {
      fetchImpl: fintoCanale([PAGINA], { durataMs: 25000, orologio }),
      sleep: async (ms) => { orologio.ms += ms; },
    });
  } finally { Date.now = vero; }
  const durataS = (orologio.ms - partenza) / 1000;
  expect(r.esitoIgnoto).toBe(true);
  // Due minuti meno il margine della spedizione del ramo e dell'avvio dello strumento.
  expect(durataS, `la consegna dura ${durataS} s`).toBeLessThanOrEqual(110);
});
