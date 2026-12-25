// #2272 — la stima accanto a «Immagini create in chat»: i token dell'immagine al prezzo delle immagini, la media
// dell'utente non vale per questa voce, e il listino legge anche i modelli che producono solo immagini.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
for (const m of ['constants', 'i18n', 'modelUsage', 'modelChainEditor', 'contenutoEsterno', 'preferences', 'wallet', 'immaginiModelli', 'stimaCosto']) {
  require(join(ROOT, 'src', 'shared', `${m}.js`));
}
const S = globalThis.SN_STIMA_COSTO;
const { ACTIONS: A } = globalThis.SN_CONST;

// Come li manda OpenRouter: dollari per token, l'uscita in immagini a parte.
const PITTORE = { id: 'prova/pittore', pricing: { prompt: '0.0000003', completion: '0.0000025', image_output: '0.00003' } };

test('un\'immagine creata costa circa 4 centesimi: i suoi token al prezzo delle immagini', () => {
  const l = S.listinoDaCatalogo([PITTORE]);
  assert.equal(l['prova/pittore'].immagineUscita, 0.00003);
  const t = S.tokenTipici(A.IMAGE_GEN, {});
  assert.equal(t.immagini, 1300);
  const usd = S.costoUsd(l['prova/pittore'], t);
  assert.ok(usd > 0.035 && usd < 0.045, `costo di un'immagine: ${usd}`);
});

test('la media dei token dell\'utente non sostituisce la stima di un\'immagine creata', () => {
  const registro = { [A.IMAGE_GEN]: { n: 500, prompt: 30, completion: 20, cached: 0 } };
  const t = S.tokenTipici(A.IMAGE_GEN, registro);
  assert.equal(t.fonte, 'prudente');
  assert.equal(t.immagini, 1300);
  // Per le altre voci la media dell'utente vale ancora.
  assert.equal(S.tokenTipici(A.FILO_CHAT, { [A.FILO_CHAT]: { n: 500, prompt: 30, completion: 20, cached: 0 } }).fonte, 'registro');
});

const FLUX = 'black-forest-labs/flux-3-1-image';
const REGISTRO = globalThis.SN_IMMAGINI_MODELLI.REGISTRO;
// Il catalogo dà ai produttori di immagini un prezzo a token che vale la variante più economica: non deve vincere lui.
const conPrezzi = () => ({ [FLUX]: { prompt: 0, completion: 0, immagineUscita: 0.0000027, immagini: { low_1k: 0.01125, low_2k: 0.03, high_1k: 0.0225 } } });

test('un modello che si paga a immagine: costo della sua qualità a 1K, attesa e conto al mese accanto all\'opzione (#3497)', () => {
  const ctx = { modo: 'dollari', listino: conPrezzi() };
  const veloce = S.valuta(A.IMAGE_GEN, 'flux-veloce', REGISTRO, ctx);
  assert.equal(veloce.usd, 0.01125);
  assert.equal(veloce.breve, '≈ 0,011 $ · 5-8 s');
  assert.match(veloce.testo, /Con 30 immagini, circa 0,34 \$ al mese\. Ognuna arriva in 5-8 s\./);
  assert.equal(veloce.attesa, '5-8 s');
  assert.equal(S.alMese(veloce, S.IMMAGINI_AL_MESE), 'circa 0,34 $ al mese');
  assert.equal(S.valuta(A.IMAGE_GEN, 'flux-alta', REGISTRO, ctx).usd, 0.0225);
  assert.match(S.confronto(A.IMAGE_GEN, { ref: 'flux-alta', registry: REGISTRO }, { ref: 'flux-veloce', registry: REGISTRO }, ctx), /^Costa di più .*circa 2 volte/);
});

test('con la chiave di Filo la stima è la stessa, in dollari, e un modello che Filo non paga lo dice; senza il prezzo per immagine non si usa quello a token (#3497)', () => {
  const s = S.valuta(A.IMAGE_GEN, 'flux-veloce', REGISTRO, { pagaFilo: true, listino: conPrezzi() });
  assert.equal(s.breve, '≈ 0,011 $ · 5-8 s');
  assert.equal(S.alMese(s, S.IMMAGINI_AL_MESE), 'circa 0,34 $ al mese');
  assert.equal(S.valuta(A.IMAGE_GEN, 'openai/gpt-image-2', REGISTRO, { pagaFilo: true, listino: conPrezzi() }).breve, 'solo con la tua chiave');
  const l = conPrezzi(); delete l[FLUX].immagini;
  const senza = S.valuta(A.IMAGE_GEN, 'flux-veloce', REGISTRO, { listino: l });
  assert.equal(senza.ok, false);
  assert.match(senza.testo, /prezzo per immagine/);
});

test('il prezzo per immagine si legge dal router per i soli modelli dei registri, una volta per listino (#3497)', async () => {
  const CM = require(join(ROOT, 'src', 'main', 'services', 'costoModelli.js'));
  const chieste = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    chieste.push(String(url));
    const dati = /\/images\/models\//.test(String(url))
      ? { endpoints: [{ pricing: [{ billable: 'output_image', unit: 'image', cost_usd: 0.011, variant: 'low_1k' }] }] } : { data: [PITTORE] };
    return { ok: true, status: 200, json: async () => dati };
  };
  try {
    const l = await CM.listino({ forza: true });
    await CM.conPrezziPerImmagine(l, [REGISTRO, { x: { provider: 'openrouter', model: 'altro/modello' } }, null]);
    await CM.conPrezziPerImmagine(l, [REGISTRO]);
    assert.equal(l[FLUX].immagini.low_1k, 0.011);
    const prezzi = chieste.filter((u) => /\/images\/models\//.test(u));
    assert.equal(prezzi.length, 2, prezzi.join('\n'));
    assert.ok(prezzi.includes(`https://openrouter.ai/api/v1/images/models/${FLUX}/endpoints`));
  } finally { globalThis.fetch = orig; }
});

test('senza un prezzo per le immagini i loro token valgono come l\'uscita di testo', () => {
  const l = S.listinoDaCatalogo([{ id: 'prova/vecchio', pricing: { prompt: '0.0000003', completion: '0.0000025' } }]);
  const usd = S.costoUsd(l['prova/vecchio'], S.tokenTipici(A.IMAGE_GEN, {}));
  assert.ok(Math.abs(usd - (400 * 0.0000003 + 1400 * 0.0000025)) < 1e-9, String(usd));
});

test('il listino legge anche la lista dei modelli che producono solo immagini', async () => {
  const CM = require(join(ROOT, 'src', 'main', 'services', 'costoModelli.js'));
  const chieste = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    chieste.push(String(url));
    const data = /output_modalities=image/.test(String(url)) ? [PITTORE] : [];
    return { ok: true, status: 200, json: async () => ({ data }) };
  };
  try {
    const l = await CM.listino({ forza: true });
    assert.ok(chieste.some((u) => /output_modalities=image\b/.test(u)), chieste.join('\n'));
    assert.equal(l['prova/pittore'].immagineUscita, 0.00003);
  } finally { globalThis.fetch = orig; }
});
