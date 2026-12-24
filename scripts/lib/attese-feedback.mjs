// Le attese fra feedback scritte dagli strumenti dell'owner (#903): `--aspetta…` di owner-feedback.mjs, chi aspetta un
// feedback, e le attese spostate da un ritirato al suo sostituto (#3137). Le regole sono in src/shared/feedbackAttese.js.
// Prove: tests/unit/feedbackAttese.test.mjs, tests/unit/ritiroFeedback.test.mjs.

import { acquireBearer, FIRESTORE_BASE } from './firestore-auth.mjs';
import { fetchRitentato } from './rete.mjs';
import { risolviFeedback } from './pratica-locale.mjs';
import { firmaOra, patchFirmato } from './firma-ora.mjs';
import { atteseDaCampo, rigaAttesa, statiInRete } from './stati-attese.mjs';
import { getDoc, statoAttuale, toFsValue } from './feedback-doc.mjs';
import '../../src/shared/feedback.js';
import '../../src/shared/feedbackAttese.js';
import '../../src/shared/mittenti.js';
import '../../src/shared/manageReview.js';

const MR = () => globalThis.SN_MANAGE_REVIEW;

/**
 * Le attese (#903), stato invariato: `numeri` come li scrive l'owner («676,663.2»), '' per toglierle. Le regole sono
 * quelle di Gestione (SN_FB_ATTESE.valida): numeri inesistenti, sé stesso, giri e più di venti si rifiutano col motivo.
 * `aggiungi`: li unisce a quelle che ci sono. Senza, è l'elenco intero, e togliere un'attesa non fusa vuole `sostituisci`
 * (#1756: chi ne metteva una senza aver letto l'elenco cancellava le altre): il rifiuto porta `vive`.
 * @returns {Promise<{ ok: true, attese: Array<{id,num}>, prima, tolte, aggiunte, invariato?: true, dryRun?: true }
 *   | { ok: false, motivo: string, vive?: Array<{id,num,stato}> }>}
 */
export async function segnaAttese(id, numeri, opts = {}) {
  const letti = globalThis.SN_FB_ATTESE.leggiNumeri(numeri || '');
  if (!letti.ok) return letti;
  if (opts.aggiungi && !letti.numeri.length) return { ok: false, motivo: 'per aggiungere servono i numeri' };
  const richiesta = opts.aggiungi ? { aggiungi: letti.numeri } : { numeri: letti.numeri };
  return scriviAttese(id, () => richiesta, opts);
}

/**
 * Ogni scrittura delle attese da riga di comando passa di qui (SN_FB_ATTESE.scriviSullaLettura): `richiestaSu(prima)`
 * dice cosa fare sulle attese lette adesso ({ numeri } | { aggiungi, togli, sostituisci }), o chiude con { fine }.
 */
export async function scriviAttese(id, richiestaSu, opts = {}) {
  const ATT = globalThis.SN_FB_ATTESE;
  const bearer = opts.bearer || await acquireBearer();
  return ATT.scriviSullaLettura({
    leggi: async () => {
      // Anche lo stato: la risposta dice cosa succede dopo, non lo presume.
      const doc = await getDoc(id, bearer, ['seq', 'subSeq', 'status', 'localOnly', ATT.CAMPO]);
      if (opts.letture) opts.letture.aggiungi(1, 'segnalazioni riscritte');
      return doc && { doc, versione: doc.updateTime || '' };
    },
    calcola: async (letto) => {
      if (!letto) return { fine: { ok: false, motivo: `feedback ${id} inesistente` } };
      const f = letto.doc.fields || {};
      const prima = ATT.atteseDi({ [ATT.CAMPO]: atteseDaCampo(f[ATT.CAMPO]) });
      const richiesta = richiestaSu(prima);
      if (richiesta.fine) return richiesta;
      const { from, leggibile } = await statoAttuale(letto.doc);
      const pratica = { stato: leggibile ? from : '', locale: !!f.localOnly?.mapValue };
      const { numeri: daScrivere, tieni } = ATT.daScrivereSu(prima, richiesta);
      let attese = [];
      if (daScrivere.length || tieni.length) {
        const v = await ATT.valida({
          id,
          num: globalThis.SN_FEEDBACK.formatNum(Number(f.seq?.integerValue), Number(f.subSeq?.integerValue)),
          numeri: daScrivere,
          gia: prima,
          tieni,
          risolvi: async (n) => {
            const r = await risolviFeedback(n, { bearer, base: FIRESTORE_BASE });
            if (r.ok) return r.id;
            if (/^nessun feedback/.test(r.motivo)) return null;
            throw new Error(r.motivo);
          },
          leggiAttese: async (ids) => new Map(await Promise.all(ids.map(async (x) => {
            const d = await getDoc(x, bearer, [ATT.CAMPO]);
            return [x, ATT.atteseDi({ waitsFor: atteseDaCampo(d?.fields?.[ATT.CAMPO]) })];
          }))),
        });
        if (!v.ok) return { fine: v };
        attese = v.attese;
      }
      const tolte = prima.filter((w) => !attese.some((a) => a.id === w.id));
      const aggiunte = attese.filter((a) => !prima.some((w) => w.id === a.id));
      const esito = { ok: true, attese, prima, tolte, aggiunte, pratica };
      if (richiesta.aggiungi && !tolte.length && !aggiunte.length) return { fine: { ...esito, invariato: true, ...(opts.dryRun ? { dryRun: true } : {}) } };
      if (tolte.length && !opts.sostituisci && !richiesta.sostituisci) {
        const vive = (await statiInRete(tolte, { bearer })).filter((w) => w.stato !== ATT.STATO.FUSO);
        if (vive.length) return { fine: { ok: false, vive, motivo: `toglierebbe ${vive.length === 1 ? 'l’attesa' : 'le attese'} su ${vive.map(rigaAttesa).join(', ')}` } };
      }
      if (opts.dryRun) return { fine: { ...esito, dryRun: true } };
      return { scrivi: esito };
    },
    scrivi: async (esito, versione) => {
      const fields = esito.attese.length ? { [ATT.CAMPO]: toFsValue(esito.attese), updatedAt: firmaOra() } : { updatedAt: firmaOra() };
      const maschera = `updateMask.fieldPaths=${ATT.CAMPO}&updateMask.fieldPaths=updatedAt`;
      const res = await patchFirmato(`${FIRESTORE_BASE}/feedback/${encodeURIComponent(id)}?${maschera}&currentDocument.updateTime=${encodeURIComponent(versione)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
        body: JSON.stringify({ fields }),
      });
      if (res.ok) return esito;
      const testo = await res.text();
      if (ATT.conflittoDiScrittura(res.status, testo)) return { conflitto: true };
      return { ok: false, motivo: `scrittura fallita (${res.status}): ${testo.slice(0, 200)}` };
    },
  });
}

/** Il rifiuto di `--aspetta` che toglierebbe attese non fuse, con le due righe per proseguire. PURA. */
export function rifiutoSostituzione(rif, numeri, r) {
  const n = String(rif).replace(/^#+/, '');
  const valore = (Array.isArray(numeri) ? numeri : [numeri]).join(',');
  return [`RIFIUTATO: --aspetta sostituisce l’elenco intero, e ${r.motivo}: non ho toccato niente.`,
    `  per aggiungere senza togliere: npm run feedback -- ${n} --aspetta-anche ${valore}`,
    `  per sostituire davvero:        npm run feedback -- ${n} --aspetta ${valore} --sostituisci`].join('\n');
}

/** La risposta a `--aspetta`/`--aspetta-anche`/`--aspetta-niente`: l'elenco nuovo, cosa cambia, e cosa succede dopo per QUESTO stato. */
export function rispostaAttese(rif, r) {
  const ATT = globalThis.SN_FB_ATTESE;
  const tolte = (r.tolte || []).length ? ATT.testoAttese(r.tolte) : '';
  const una = (r.tolte || []).length === 1;
  const aggiunte = (r.aggiunte || []).length && (r.prima || []).length ? ATT.testoAttese(r.aggiunte) : '';
  const unaAggiunta = (r.aggiunte || []).length === 1;
  if (r.invariato) {
    return `${r.dryRun ? '[dry-run] ' : ''}${rif}: aspettava già ${ATT.testoAttese(r.attese)}: non ${r.dryRun ? 'scriverei' : 'ho scritto'} niente.`;
  }
  if (r.dryRun && aggiunte && !tolte) return `[dry-run] ${rif}: aggiungerei ${aggiunte}, e aspetterebbe ${ATT.testoAttese(r.attese)}, stato invariato`;
  if (r.dryRun) {
    const cosa = r.attese.length ? `scriverei «aspetta ${ATT.testoAttese(r.attese)}»` : (tolte ? 'toglierei le attese' : 'non c’è nessuna attesa da togliere');
    return `[dry-run] ${rif}: ${cosa}${r.attese.length && tolte ? ` e toglierei ${una ? "quella" : "quelle"} su ${tolte}, che c’${una ? "era" : "erano"} prima` : ''}${!r.attese.length && tolte ? ` (${tolte})` : ''}, stato invariato`;
  }
  // Fra due priorità 3 sugli stessi file l'attesa la scrive il server: tolta a mano, la coppia resta sciolta (#3719).
  const nonTorna = tolte ? ` Il server non ${una ? 'la rimetterà' : 'le rimetterà'}.` : '';
  if (!r.attese.length) return tolte ? `${rif}: non aspetta più niente (${una ? "tolta l’attesa" : "tolte le attese"} su ${tolte}).${nonTorna}` : `${rif}: non aspettava niente, e non aspetta niente.`;
  const s = (r.pratica && r.pratica.stato) || '';
  let dopo;
  if (!s) dopo = 'Nessuna routine lo prende finché non sono tutti fusi.';
  else if (['done', 'archived', 'attack_confirmed', 'spam_confirmed'].includes(s)) dopo = 'È chiuso: le attese contano solo se si riapre.';
  else if (MR().isRicevutiStatus(s)) dopo = 'È nei Ricevuti: in coda lo mette l’owner, e da lì nessuna routine lo prende finché non sono tutti fusi.';
  else if (r.pratica.locale) dopo = 'Ha il segno «solo in locale»: le routine non lo prendono comunque.';
  else if (s === 'working') dopo = 'Una routine ci sta lavorando adesso: le attese contano dal giro dopo, finché non sono tutti fusi.';
  else if (s === 'todo') dopo = 'Nessuna routine lo prende finché non sono tutti fusi; poi entra in coda da solo.';
  else dopo = 'Nessuna routine lo riprende finché non sono tutti fusi; poi il giro riparte da solo.';
  const novita = aggiunte ? ` ${unaAggiunta ? 'Aggiunta l’attesa' : 'Aggiunte le attese'} su ${aggiunte}.` : '';
  return `${rif}: aspetta ${ATT.testoAttese(r.attese)}.${novita}${tolte ? ` ${una ? "Tolta l’attesa" : "Tolte le attese"} su ${tolte}, che c’${una ? "era" : "erano"} prima.` : ''}${nonTorna} ${dopo}`;
}

// ── Chi aspetta un feedback, e le attese che passano al sostituto (#3137) ─────────────────────────────────────────

/** Le voci con cui un'attesa su { id, num } può essere scritta: i valori di `waitsFor` sono mappe { id, num }. PURA. */
export function vociDellAttesa({ id, num = '' }) {
  const voce = (n) => ({ mapValue: { fields: { id: { stringValue: String(id) }, num: { stringValue: n } } } });
  return [...new Set([String(num || ''), ''])].map(voce);
}

/**
 * I feedback che aspettano { id, num }: [{ id, num }]. Una ricerca sola sul campo delle attese, non una scansione.
 * Un guasto lancia: chi chiama non deve leggere «nessuno» quando non lo sa.
 */
export async function chiLoAspetta({ id, num = '' }, { bearer, fetchImpl = fetchRitentato } = {}) {
  const ATT = globalThis.SN_FB_ATTESE;
  const q = {
    structuredQuery: {
      from: [{ collectionId: 'feedback' }],
      where: { fieldFilter: { field: { fieldPath: ATT.CAMPO }, op: 'ARRAY_CONTAINS_ANY', value: { arrayValue: { values: vociDellAttesa({ id, num }) } } } },
      select: { fields: [{ fieldPath: 'seq' }, { fieldPath: 'subSeq' }] },
      limit: 500,
    },
  };
  const res = await fetchImpl(`${FIRESTORE_BASE}:runQuery`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` }, body: JSON.stringify(q),
  });
  if (!res.ok) throw new Error(`ricerca di chi aspetta ${num ? `#${num}` : id} fallita (${res.status})`);
  return (await res.json()).filter((x) => x && x.document).map((x) => {
    const f = x.document.fields || {};
    return { id: x.document.name.split('/').pop(), num: globalThis.SN_FEEDBACK.formatNum(Number(f.seq?.integerValue), Number(f.subSeq?.integerValue)) || '' };
  }).filter((d) => d.id !== String(id));
}

/**
 * Le attese su `vecchio` passano a `nuovo` ({ id, num }), su ciascuno dei `dipendenti`: chi aspettava il ritirato aspetta
 * il sostituto, con le regole di sempre (giri, tetto). Si ferma al primo che non riesce: quelli già spostati aspettano il
 * nuovo, che è giusto comunque, e un rilancio trova solo i restanti.
 * → { ok, spostati: [{ id, num, esito }], fallito?: { id, num, motivo } }
 */
export async function spostaAttese(dipendenti, vecchio, nuovo, { bearer, dryRun = false } = {}) {
  const spostati = [];
  for (const d of dipendenti) {
    // eslint-disable-next-line no-await-in-loop
    const esito = await scriviAttese(d.id, (prima) => (prima.some((w) => w.id === vecchio.id)
      ? { togli: [vecchio.id], aggiungi: [nuovo.num], sostituisci: true }
      : { fine: { ok: true, invariato: true, attese: prima } }), { bearer, dryRun });
    if (!esito || !esito.ok) return { ok: false, spostati, fallito: { ...d, motivo: (esito && esito.motivo) || 'senza motivo' } };
    spostati.push({ ...d, esito });
  }
  return { ok: true, spostati };
}
