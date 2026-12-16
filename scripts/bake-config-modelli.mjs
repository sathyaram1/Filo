// Fotografa nel pacchetto config/models letto da anonimo, per il primo avvio senza rete (#3305); mai config/secrets.
// Se il documento non si legge o è senza modelli la pubblicazione si ferma (lo chiama bake-default-config.mjs).
// Quando una copia vale lo dice src/shared/configModelli.js; prove: tests/unit/bakeConfigModelli.test.mjs.

import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
require('../src/shared/configModelli.js');
require('../src/shared/firestoreValori.js');
const { firebaseApiKey, firebaseProjectId } = require('../src/main/auth/config.js');
const CM = globalThis.SN_CONFIG_MODELLI;
const FV = globalThis.SN_FIRESTORE_VALORI;

const __dirname = dirname(fileURLToPath(import.meta.url));
export const OUT_CONFIG_MODELLI = resolve(__dirname, '..', 'src', 'main', 'config', 'config-modelli.generated.json');
export const URL_CONFIG_MODELLI = `${FV.base(firebaseProjectId)}/config/models?key=${firebaseApiKey}`;
export const ATTESE_MODELLI_S = [5, 15, 30];
const TETTO_MS = 20_000;

const dormiVero = (ms) => new Promise((r) => setTimeout(r, ms));

async function unaLettura(fetchImpl, url, tettoMs) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), tettoMs);
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal });
    if (res.status === 404) return { definitivo: true, errore: 'il documento config/models non esiste' };
    if (!res.ok) return { errore: `risposta ${res.status} (${CM.motivoDaRisposta(res.status)})` };
    return { doc: FsDoc.fsDocToObject(await res.json()) };
  } catch (e) {
    return { errore: `lettura fallita (${CM.motivoDaErrore(e)}: ${String((e && e.message) || e).slice(0, 200)})` };
  } finally {
    clearTimeout(t);
  }
}

/** Legge config/models senza token, ritentando i guasti di rete. Torna { doc } o { errore }. */
export async function leggiConfigModelli({ fetchImpl = fetch, url = URL_CONFIG_MODELLI, attese = ATTESE_MODELLI_S, dormi = dormiVero, tettoMs = TETTO_MS } = {}) {
  let ultimo = null;
  for (let i = 0; i <= attese.length; i += 1) {
    ultimo = await unaLettura(fetchImpl, url, tettoMs);
    if (ultimo.doc || ultimo.definitivo) return ultimo;
    if (i < attese.length) await dormi(attese[i] * 1000);
  }
  return ultimo;
}

/** Fotografa e scrive la copia; { ok: true } o { ok: false, motivo } da mettere nel guasto della pubblicazione. */
export async function fotografaConfigModelli({ out = OUT_CONFIG_MODELLI, ...opzioni } = {}) {
  const letto = await leggiConfigModelli(opzioni);
  if (!letto.doc) return { ok: false, motivo: letto.errore || 'lettura fallita' };
  if (!CM.copiaValida(letto.doc)) return { ok: false, motivo: 'il documento config/models non ha catene e registro dei modelli' };
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ v: 1, fotografataIl: new Date().toISOString(), doc: letto.doc }) + '\n', 'utf8');
  return { ok: true, out, modelli: Object.keys(letto.doc.modelRegistry).length };
}
