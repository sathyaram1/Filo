// Le letture dell'owner per la scheda Contatori di Gestione (#1462, #3181, #4508): i documenti di un intervallo, a pagine e
// coi soli campi che si sommano, tenuti qualche minuto per la stessa richiesta. Alla pagina escono solo le somme di
// contatoriSomme.js, contatoriTempiSomme.js e contatoriGuardianoSomme.js.

'use strict';

const Somme = require('./contatoriSomme');
const TempiSomme = require('./contatoriTempiSomme');
const GuardianoSomme = require('./contatoriGuardianoSomme');

const ATTESA_RETE_MS = 20000;
// Mille documenti a pagina, e duecento pagine prima di dire che la lettura è parziale.
const PAGINA_LETTURA = 1000;
const TETTO_PAGINE = 200;
// Le ore nuove arrivano ogni ora: la stessa richiesta delle somme vale dieci minuti, «Rileggi» la rifà subito.
const LETTURA_VALE_MS = 10 * 60 * 1000;
// Un periodo ne fa quattro (ore e guardiano, suoi e del periodo prima): ce ne stanno tre, e i tempi.
const LETTURE_TENUTE = 14;

// C, M e G: i moduli condivisi delle ore, dei tempi e del guardiano.
function crea({ rest, fetchFn, adesso, log, C, M, G }) {
  const letture = new Map();
  const FONTE_ORE = { nome: 'somme', collezione: () => C.COLLEZIONE, campi: () => Somme.CAMPI_LETTI, da: (f) => Somme.documentoDa(f, C) };
  const FONTE_TEMPI = { nome: 'tempi', collezione: () => M.COLLEZIONE, campi: () => TempiSomme.CAMPI_LETTI, da: (f) => TempiSomme.documentoDa(f, M) };
  const FONTE_GUARDIANO = { nome: 'guardiano', collezione: () => G.COLLEZIONE, campi: () => GuardianoSomme.CAMPI_LETTI, da: (f) => GuardianoSomme.documentoDa(f, C, G) };

  async function documentiFra(idToken, dal, al, fonte) {
    const { FIRESTORE_BASE, API_KEY } = rest();
    if (!FIRESTORE_BASE || !API_KEY) throw new Error('server non configurato');
    const docs = [];
    let dopo = null;
    let letti = 0;
    for (let pagina = 0; pagina < TETTO_PAGINE; pagina++) {
      const structuredQuery = {
        from: [{ collectionId: fonte.collezione() }],
        where: { compositeFilter: { op: 'AND', filters: [
          { fieldFilter: { field: { fieldPath: 'giorno' }, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: dal } } },
          { fieldFilter: { field: { fieldPath: 'giorno' }, op: 'LESS_THAN_OR_EQUAL', value: { stringValue: al } } },
        ] } },
        select: { fields: fonte.campi().map((f) => ({ fieldPath: f })) },
        orderBy: [{ field: { fieldPath: 'giorno' }, direction: 'ASCENDING' }, { field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
        limit: PAGINA_LETTURA,
        ...(dopo ? { startAt: { values: [{ stringValue: dopo.giorno }, { referenceValue: dopo.nome }], before: false } } : {}),
      };
      const res = await fetchFn(`${FIRESTORE_BASE}:runQuery?key=${API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ structuredQuery }),
        signal: AbortSignal.timeout(ATTESA_RETE_MS),
      });
      if (!res.ok) {
        let det = '';
        try { const j = await res.json(); det = (Array.isArray(j) ? j[0] : j)?.error?.status || ''; } catch (_) {}
        throw new Error(`contatori ${res.status}${det ? ` ${det}` : ''}`);
      }
      const righe = ((await res.json()) || []).filter((r) => r && r.document);
      letti += righe.length;
      for (const r of righe) {
        const d = fonte.da(r.document.fields || {});
        if (d) docs.push(d);
      }
      // Quanti documenti ci sono è quante ore le copie erano aperte: resta qui, nel registro, e non va alla pagina.
      if (righe.length < PAGINA_LETTURA) { log(`${fonte.nome}: ${letti} documenti letti dal ${dal} al ${al}`); return { docs, completo: true }; }
      const ultimo = righe[righe.length - 1].document;
      dopo = { nome: ultimo.name, giorno: String(Somme.daFs(ultimo.fields && ultimo.fields.giorno) || '') };
    }
    log(`${fonte.nome}: ${letti} documenti letti dal ${dal} al ${al}, tetto raggiunto: lettura parziale`);
    return { docs, completo: false };
  }

  function lettura(idToken, dal, al, forza, fonte) {
    const chiave = `${fonte.nome}|${dal}|${al}`;
    const tenuta = letture.get(chiave);
    if (tenuta && !forza && (tenuta.promessa || adesso() - tenuta.at < LETTURA_VALE_MS)) return tenuta.promessa || Promise.resolve(tenuta);
    const voce = { at: 0, docs: [], completo: true };
    voce.promessa = documentiFra(idToken, dal, al, fonte).then((r) => {
      Object.assign(voce, r, { at: adesso() });
      delete voce.promessa;
      return voce;
    }, (e) => {
      if (letture.get(chiave) === voce) letture.delete(chiave);
      throw e;
    });
    letture.delete(chiave);
    letture.set(chiave, voce);
    while (letture.size > LETTURE_TENUTE) letture.delete(letture.keys().next().value);
    return voce.promessa;
  }

  async function somme({ idToken, dal, al, app = '', os = '', forza = false } = {}) {
    const storta = Somme.richiestaStorta({ dal, al, app, os }, C);
    if (storta) throw new Error(storta);
    if (!idToken) throw new Error('Sessione scaduta: rifai l’accesso.');
    const prima = Somme.periodoPrima(dal, al);
    // Il guardiano si legge a parte (#4508): un suo guasto lascia a schermo il resto della scheda.
    let guasto = '';
    const delGuardiano = (d, a) => (G ? lettura(idToken, d, a, forza === true, FONTE_GUARDIANO) : Promise.resolve({ docs: [], completo: true }))
      .catch((e) => { guasto = String((e && e.message) || e); return { docs: [], completo: true }; });
    const [l, lp, g, gp] = await Promise.all([
      lettura(idToken, dal, al, forza === true, FONTE_ORE), lettura(idToken, prima.dal, prima.al, forza === true, FONTE_ORE),
      delGuardiano(dal, al), delGuardiano(prima.dal, prima.al),
    ]);
    const filtri = { app: app || '', os: os || '' };
    const s = Somme.somma(l.docs, { dal, al, ...filtri, completo: [l, lp, g, gp].every((x) => x.completo), lettoAlle: l.at, C });
    return G ? GuardianoSomme.completa(s, { ore: l.docs, guardiano: g.docs, orePrima: lp.docs, guardianoPrima: gp.docs, prima, ...filtri, guasto, C, G }) : s;
  }

  // I tempi di risposta per elemento (#3181), coi filtri della scheda più la classe del PC e una versione di confronto.
  async function sommeTempi({ idToken, dal, al, app = '', os = '', confronto = '', classe = '', forza = false } = {}) {
    if (!M) throw new Error('tempi non caricati');
    const storta = TempiSomme.richiestaStorta({ dal, al, app, os, confronto, classe }, C, M);
    if (storta) throw new Error(storta);
    if (!idToken) throw new Error('Sessione scaduta: rifai l’accesso.');
    const l = await lettura(idToken, dal, al, forza === true, FONTE_TEMPI);
    return TempiSomme.somma(l.docs, { app, confronto, os, classe, completo: l.completo, lettoAlle: l.at, T: M });
  }

  return { somme, sommeTempi };
}

module.exports = { crea, ATTESA_RETE_MS, PAGINA_LETTURA, TETTO_PAGINE };
