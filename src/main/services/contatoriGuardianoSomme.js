// Quanto Filo interrompe e quanto sbaglia il guardiano (#4508), per la scheda Contatori di Gestione: i quattro numeri di un
// periodo, le colonne del guardiano e il dettaglio di ogni azione. Logica pura; la lettura sta in contatori.js, la forma dei
// documenti in src/shared/contatoriGuardiano.js. Sotto le cinque copie una cella esce senza numero (contatoriSomme.js).

'use strict';

const Somme = require('./contatoriSomme');

const { conto, aggiungi, cella, cellaCopie } = Somme;
const CAMPI_LETTI = Object.freeze(['v', 'pseudonimo', 'giorno', 'ora', 'app', 'os', 'giudizi', 'attesa', 'dopo_blocco', 'ignote', 'script']);

function documentoDa(fields, C = globalThis.SN_CONTATORI, G = globalThis.SN_CONTATORI_GUARDIANO) {
  const d = Somme.documentoDa(fields, C);
  return d && d.v === G.VERSIONE ? d : null;
}

// Un rapporto coi suoi due numeri: con pochi casi la pagina scrive «3 su 4». `vuoto`: nessuno ha mandato quel dato.
function rapporto(a, b, vuoto = false) {
  if (vuoto) return { vuoto: true };
  const [x, y] = [cella(a), cella(b)];
  return x.sotto || y.sotto ? { sotto: true } : { a: x.n, b: y.n };
}
// Ciò che manca a un totale: si dice solo se si dicono tutti i numeri da cui nasce.
function resto(totale, ...parti) {
  const celle = [totale, ...parti].map(cella);
  return celle.some((c) => c.sotto) ? { sotto: true } : { n: Math.max(0, celle[0].n - celle.slice(1).reduce((s, c) => s + c.n, 0)) };
}

const DOMANDE = Object.freeze(['approvata', 'rifiutata', 'senza-risposta']);
const LIVELLO_NORMALE = 'default';
// Le ore scrivono il costo 4 solo da #4508: prima finiva in «altro».
const DA_DUE = Object.freeze(['2', '3', '4', 'altro']);

const mappa = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
const intero = (x) => { const n = Number(x); return Number.isInteger(n) && n > 0 ? n : 0; };

// Le conferme di un'ora, riga per riga: { tipo, livello, costo, esito, n }.
function* conferme(doc) {
  for (const [tipo, s] of Object.entries(mappa(doc.dati.conferme))) {
    for (const v of String(s || '').split(';')) {
      const p = v.split('|');
      const n = intero(p[7]);
      if (p.length === 8 && n) yield { tipo, livello: p[0], costo: p[2], esito: p[6], n };
    }
  }
}

// Un conto per nome, creato quando serve.
function conti() {
  const m = new Map();
  return { di(k) { let c = m.get(k); if (!c) m.set(k, (c = conto())); return c; } };
}

function raccogli(ore, guardiano, { dal, al, app = '', os = '', C = globalThis.SN_CONTATORI, G = globalThis.SN_CONTATORI_GUARDIANO } = {}) {
  const entra = (d) => d && d.g >= dal && d.g <= al && (!app || d.app === app) && (!os || d.os === os);
  // I documenti di un giorno intero, d'allora, non hanno le conferme: non dicono niente di quanto Filo chiede.
  const docs = (ore || []).filter((d) => entra(d) && d.v !== C.VERSIONE_GIORNO);
  const giudicati = (guardiano || []).filter(entra);
  const tutti = conti();
  const tipi = new Map();
  const delTipo = (t) => { let c = tipi.get(t); if (!c) tipi.set(t, (c = conti())); return c; };
  const piu = (tipo, k, doc, n) => { aggiungi(tutti.di(k), doc, n); aggiungi(delTipo(tipo).di(k), doc, n); };

  const giorni = new Map();
  for (const doc of docs) {
    const g = `${doc.p}|${doc.g}`;
    if (!giorni.has(g)) giorni.set(g, { doc, livelli: new Set() });
    aggiungi(tutti.di('copie'), doc, 1);
    for (const r of conferme(doc)) {
      giorni.get(g).livelli.add(r.livello);
      piu(r.tipo, 'azioni', doc, r.n);
      piu(r.tipo, `livello:${r.livello}:azioni`, doc, r.n);
      piu(r.tipo, `costo:${r.costo}:azioni`, doc, r.n);
      if (DA_DUE.includes(r.costo)) piu(r.tipo, 'azioni2', doc, r.n);
      if (!DOMANDE.includes(r.esito)) continue;
      piu(r.tipo, 'domande', doc, r.n);
      piu(r.tipo, r.esito, doc, r.n);
      piu(r.tipo, `livello:${r.livello}:domande`, doc, r.n);
      piu(r.tipo, `costo:${r.costo}:domande`, doc, r.n);
      if (r.esito !== 'senza-risposta') piu(r.tipo, 'risposte', doc, r.n);
      if (DA_DUE.includes(r.costo)) piu(r.tipo, 'domande2', doc, r.n);
      if (r.livello === LIVELLO_NORMALE && r.costo !== '3') aggiungi(tutti.di('normale'), doc, r.n);
    }
  }
  for (const { doc, livelli } of giorni.values()) {
    aggiungi(tutti.di('giorni'), doc, 1);
    // Un giorno senza azioni non dice a che livello era: conta come gli altri giorni d'uso.
    if (!livelli.size || livelli.has(LIVELLO_NORMALE)) aggiungi(tutti.di('giorniNormale'), doc, 1);
  }

  for (const doc of giudicati) {
    for (const campo of G.MAPPE) {
      for (const [k, v] of Object.entries(mappa(doc.dati[campo]))) {
        const x = G.leggiChiave(campo, k);
        const n = intero(v);
        if (!x || !n) continue;
        piu(x.tipo, `${campo}:${x.voce}`, doc, n);
        if (campo === 'giudizi') piu(x.tipo, 'guardate', doc, n);
        if (campo === 'ignote') piu(x.tipo, `ignote:${x.costo}:${x.voce}`, doc, n);
        if (campo === 'giudizi' && x.voce === 'blocca') {
          piu(x.tipo, `livello:${x.livello}:blocchi`, doc, n);
          piu(x.tipo, `costo:${x.costo}:blocchi`, doc, n);
        }
        // Un comando che il codice non riconosce e rimasto a 3 non è un invio: a Normale è una domanda come le altre.
        if (campo === 'ignote' && x.voce === 'portata' && x.costo === '3' && x.livello === LIVELLO_NORMALE) aggiungi(tutti.di('normale'), doc, n);
      }
    }
  }
  return { docs, giudicati, tutti, tipi };
}

// Le copie con una versione che manda i dati del guardiano, sul totale: la prima che li ha mandati fa da confine.
function copieNuove({ docs, giudicati }) {
  if (!giudicati.length) return null;
  const prima = giudicati.map((d) => d.app).sort(Somme.confrontaVersioni).at(-1);
  const nuove = conto();
  const tutte = conto();
  for (const d of docs) {
    aggiungi(tutte, d, 1);
    if (Somme.confrontaVersioni(d.app, prima) <= 0) aggiungi(nuove, d, 1);
  }
  const [a, b] = [cellaCopie(nuove), cellaCopie(tutte)];
  return b.sotto || (!a.sotto && a.n >= b.n) ? null : { nuove: a, tutte: b };
}

const reazioni = (c) => ({
  altra: cella(c('dopo_blocco:altra_strada')), si: cella(c('dopo_blocco:si')), no: cella(c('dopo_blocco:no')),
  senza: resto(c('giudizi:blocca'), c('dopo_blocco:altra_strada'), c('dopo_blocco:si'), c('dopo_blocco:no')),
});

// I quattro numeri di un periodo.
function numeri(r) {
  const c = (k) => r.tutti.di(k);
  const nessuno = !r.docs.length;
  const senzaGuardiano = !r.giudicati.length;
  return {
    domande: {
      ...rapporto(c('domande'), c('giorni'), nessuno),
      persone: cellaCopie(c('copie')), giorni: cella(c('giorni')), normale: rapporto(c('normale'), c('giorniNormale'), nessuno),
    },
    chiesto: { ...rapporto(c('domande'), c('azioni'), nessuno), daDue: rapporto(c('domande2'), c('azioni2'), nessuno) },
    si: {
      ...rapporto(c('approvata'), c('risposte'), nessuno),
      si: cella(c('approvata')), no: cella(c('rifiutata')), senza: cella(c('senza-risposta')),
    },
    blocchi: { ...rapporto(c('dopo_blocco:si'), c('giudizi:blocca'), senzaGuardiano), ...reazioni(c), copie: copieNuove(r) },
  };
}

// Un'azione che si annulla con un gesto o che legge non passa mai dal guardiano, qualunque cosa porti: lo dice il registro.
function maiGuardata(tipo) {
  const v = ((globalThis.SN_ACTION_LEVELS || {}).REGISTRY || {})[tipo];
  return !!v && typeof v.costo === 'number' && v.costo < 2 && !['uscita', 'ignota', 'difesa', 'destinatari', 'consenso'].some((k) => k in v);
}

// Solo i gruppi con almeno un numero che si mostra: uno tutto sotto soglia direbbe che qualcuno l'ha incontrato.
const gruppo = (id, voci) => (voci.some((v) => v.celle.some((x) => !x.cella.sotto)) ? [{ id, voci: voci.filter((v) => v.sempre || v.celle.some((x) => !x.cella.sotto)) }] : []);
const voce = (nome, celle, sempre = true) => ({ nome, sempre, celle: celle.map(([etichetta, x]) => ({ etichetta, cella: x })) });

// `vuoto`: nessun dato del guardiano, e allora nemmeno la colonna dei suoi blocchi.
function dettaglio(c, { C, G, vuoto }) {
  const A = globalThis.SN_AUTONOMIA;
  const livello = (id) => (((A && A.LIVELLI) || []).find((l) => l.id === id) || {}).nome || '';
  const r = reazioni(c);
  const divisa = (che, k) => [['azioni', cella(c(`${che}:${k}:azioni`))], ['domande', cella(c(`${che}:${k}:domande`))],
    ...(vuoto ? [] : [['blocchi', cella(c(`${che}:${k}:blocchi`))]])];
  return [
    ...gruppo('dopo_blocco', [voce('altra strada', [['', r.altra]]), voce('sì', [['', r.si]]), voce('no', [['', r.no]]), voce('senza risposta', [['', r.senza]])]),
    ...gruppo('muto', [voce('volte', [['', cella(c('giudizi:muto'))]])]),
    ...gruppo('attesa', C.NOMI_FASCE.map((f) => voce(f, [['', cella(c(`attesa:${f}`))]]))),
    ...gruppo('ignote', G.COSTI_IGNOTA.map((k) => voce(k, [['', cella(c(`ignote:${k}:portata`))], ['sì', cella(c(`ignote:${k}:si`))], ['no', cella(c(`ignote:${k}:no`))]]))),
    ...gruppo('script', G.VOCI.script.map((v) => voce(v, [['', cella(c(`script:${v}`))]]))),
    ...gruppo('livello', [...C.LIVELLI_AUTONOMIA, G.ALTRO].map((l) => voce(livello(l) || (l === G.ALTRO ? 'altro' : l), divisa('livello', l), false))),
    ...gruppo('costo', [...C.COSTI, G.ALTRO].map((k) => voce(k, divisa('costo', k), false))),
  ];
}

// Aggiunge alle somme della scheda i quattro numeri, del periodo e di quello prima, e a ogni azione le sue colonne.
// `guasto`: i documenti del guardiano non si sono letti, e il resto della scheda sì.
function completa(somme, { ore, guardiano, orePrima, guardianoPrima, prima, app = '', os = '', guasto = '', C = globalThis.SN_CONTATORI, G = globalThis.SN_CONTATORI_GUARDIANO }) {
  const r = raccogli(ore, guardiano, { dal: somme.dal, al: somme.al, app, os, C, G });
  const rp = raccogli(orePrima, guardianoPrima, { ...prima, app, os, C, G });
  const vuoto = !r.giudicati.length;
  for (const riga of somme.conferme) {
    const suoi = r.tipi.get(riga.id) || conti();
    const c = (k) => suoi.di(k);
    const no = riga.celle.soloPagina || vuoto || maiGuardata(riga.id);
    riga.celle.guardate = no ? null : cella(c('guardate'));
    riga.celle.bloccate = no ? null : { ...cella(c('giudizi:blocca')), su: cella(c('guardate')) };
    riga.celle.smentite = no ? null : cella(c('dopo_blocco:si'));
    // Il dato per cui ordina il clic su ognuno dei quattro numeri.
    riga.celle.ordine = {
      domande: cella(c('domande')), chiesto: rapporto(c('domande'), c('azioni')), si: rapporto(c('approvata'), c('risposte')),
      blocchi: rapporto(c('dopo_blocco:si'), c('giudizi:blocca')),
    };
    riga.dettaglio = riga.celle.soloPagina ? [] : dettaglio(c, { C, G, vuoto });
  }
  return { ...somme, interruzioni: { adesso: numeri(r), prima: numeri(rp), periodoPrima: prima, ...(guasto ? { guasto } : {}) } };
}

module.exports = { completa, raccogli, numeri, documentoDa, CAMPI_LETTI };
