// Le bozze di una domanda per l'owner (#2124): la schermata che chi chiede ha sul suo disco sale cifrata nel deposito degli
// allegati, e nell'opzione resta il link. La forma la controlla src/shared/domande.js; regole: tests/unit/bozzeDomanda.test.mjs.

import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import '../../src/shared/feedbackAttese.js';
import '../../src/shared/domande.js';
import { caricaSchermata, moduloAllegati } from './prova-allegata.mjs';

const daCaricare = (o) => !!o && typeof o.bozza === 'string' && !globalThis.SN_DOMANDE.bozzaCaricata(o.bozza);

/** Le domande di una consegna, con chi le porta: la sua, o quelle dei rilievi col «?». PURA. */
function domandeDi(data) {
  const d = data && typeof data === 'object' ? data : {};
  return [d.domanda, ...(Array.isArray(d.findings) ? d.findings.map((f) => f && f.domanda) : [])]
    .filter((q) => q && typeof q === 'object' && Array.isArray(q.opzioni));
}

/**
 * I dati di una consegna con le bozze caricate: { ok: true, data } (gli stessi se non ce ne sono) | { ok: false, errore }.
 * Prima si guardano tutti i file, poi si carica: una bozza che manca ferma tutto, o l'owner sceglierebbe senza vederla.
 */
export async function conBozzeCaricate(data, { carica = caricaSchermata } = {}) {
  const percorsi = [...new Set(domandeDi(data).flatMap((q) => q.opzioni.filter(daCaricare).map((o) => o.bozza)))];
  if (!percorsi.length) return { ok: true, data };
  const fermo = (perche) => ({ ok: false, errore: `${perche} Non ho consegnato niente.` });
  const tetto = moduloAllegati().TETTO_ALLEGATO;
  const mb = (b) => (b / 1024 / 1024).toFixed(1);
  const guasti = [];
  for (const p of percorsi) {
    try {
      const s = statSync(resolve(p));
      if (!s.isFile() || !s.size) guasti.push(`${p} non è una schermata`);
      else if (s.size > tetto) guasti.push(`${p} è di ${mb(s.size)} MB, il deposito ne prende al più ${mb(tetto)}`);
    } catch (e) { guasti.push(`${p} non si legge (${e.code || e.message})`); }
  }
  if (guasti.length) return fermo(`Le bozze della domanda: ${guasti.join('; ')}. Rifai la schermata con npm run test:shoot.`);
  const link = new Map();
  for (const p of percorsi) {
    try { link.set(p, await carica(readFileSync(resolve(p)), p)); } catch (e) {
      return fermo(`La bozza ${p} non è salita nel deposito: ${String((e && e.message) || e).slice(0, 200)}. Rilancia lo stesso comando.`);
    }
  }
  const nuova = (q) => (q && typeof q === 'object' && Array.isArray(q.opzioni)
    ? Object.assign({}, q, { opzioni: q.opzioni.map((o) => (daCaricare(o) ? Object.assign({}, o, { bozza: link.get(o.bozza) }) : o)) }) : q);
  const out = Object.assign({}, data);
  if (data.domanda) out.domanda = nuova(data.domanda);
  if (Array.isArray(data.findings)) out.findings = data.findings.map((f) => (f && f.domanda ? Object.assign({}, f, { domanda: nuova(f.domanda) }) : f));
  return { ok: true, data: out };
}
