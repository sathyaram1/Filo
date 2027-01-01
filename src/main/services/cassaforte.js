// Password, indirizzi e carte dell'utente (#1762), cifrati col portachiavi del sistema in cassaforte.bin. Senza portachiavi
// non si scrive niente. Nessun handler, strumento o prompt dell'agente può leggere da qui: chi può sta nella sentinella
// tests/unit/cassaforteConfine.test.mjs. Regole: patterns/i-segreti-salvati-escono-solo-nel-campo-scelto.md

const crypto = require('node:crypto');
const path = require('node:path');
const Disco = require('./scritturaAtomica');
const guasti = require('../auth/guastiAccesso');
require('../../shared/campoAccesso.js');
require('../../shared/campoCredenziali.js');
require('../../shared/csvPassword.js');

const K = globalThis.SN_CAMPO_CREDENZIALI;
const CSV = globalThis.SN_CSV_PASSWORD;

const TIPI = ['accessi', 'indirizzi', 'carte'];
const CESTINO_MS = 30 * 24 * 3600 * 1000;
// Un dato vero ci sta con un margine enorme; oltre si rifiuta col numero, senza tagliare.
const LUNGO_MAX = 10000;
const VOCI_MAX = 50000;
const DA_PARTE = 'illeggibile-';
const CAMPI = {
  accessi: ['origine', 'utente', 'password', 'note'],
  indirizzi: K.INDIRIZZO,
  carte: ['nome', 'numero', 'mese', 'anno', 'note'],
};

const testo = (v) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const vuoto = () => ({ v: 1, accessi: [], indirizzi: [], carte: [], mai: [], cestino: [] });
const piatto = (v) => testo(v).trim().toLowerCase().replace(/\s+/g, ' ');

function portachiaviDiSistema() {
  const { safeStorage } = require('electron');
  return {
    disponibile: () => require('./segretiLetti').portachiaviVero(safeStorage),
    cifra: (s) => safeStorage.encryptString(s),
    decifra: (b) => safeStorage.decryptString(b),
  };
}

function percheNonSiSalva() {
  let consiglio = '';
  try {
    const { safeStorage } = require('electron');
    const backend = process.platform === 'linux' ? safeStorage.getSelectedStorageBackend() : '';
    consiglio = require('../portachiavi').consiglioPortachiavi({ platform: process.platform, backend, perChe: 'Per salvarle' });
  } catch (_) {}
  return `Questo computer non ha un portachiavi con cui cifrarle, e in chiaro Filo non le scrive.${consiglio ? ` ${consiglio}` : ''}`;
}

// Un accesso, un indirizzo o una carta come si conserva; un testo che dice cosa manca se non sta in piedi.
function componi(tipo, dati) {
  const out = {};
  for (const k of CAMPI[tipo]) {
    const v = testo(dati && dati[k]);
    if (v.length > LUNGO_MAX) return { no: `Un campo ha ${v.length} caratteri, il massimo è ${LUNGO_MAX}.` };
    out[k] = k === 'password' ? v : v.trim();
  }
  if (tipo === 'accessi') {
    out.origine = CSV.origineDi(out.origine);
    if (!out.origine) return { no: 'Scrivi l’indirizzo del sito, per esempio esempio.it.' };
    if (!out.password) return { no: 'Manca la password.' };
  } else if (tipo === 'indirizzi') {
    if (!CAMPI.indirizzi.some((k) => out[k])) return { no: 'Scrivi almeno una parte dell’indirizzo.' };
  } else {
    out.numero = K.cifre(out.numero);
    if (!K.cartaVera(out.numero)) return { no: 'Il numero della carta non torna: ricontrollalo.' };
    const s = K.leggiScadenza(`${out.mese}/${out.anno}`);
    if (!s) return { no: 'La scadenza va scritta con mese e anno.' };
    out.mese = s.mese; out.anno = s.anno;
  }
  return { dati: out };
}

const stessoAccesso = (a, b) => a.origine === b.origine && piatto(a.utente) === piatto(b.utente);
// Lo stesso posto e la stessa persona, anche se uno dei due ha qualche campo in più: si completa, non si raddoppia.
function stessoIndirizzo(a, b) {
  const pari = (k) => !a[k] || !b[k] || piatto(a[k]) === piatto(b[k]);
  return ['nome', 'cognome', 'via', 'citta', 'cap', 'paese', 'azienda', 'via2'].every(pari) && !!(a.via && b.via) && !!(piatto(a.via) === piatto(b.via));
}
const stessaCarta = (a, b) => a.numero === b.numero;
const UGUALI = { accessi: stessoAccesso, indirizzi: stessoIndirizzo, carte: stessaCarta };

function crea({ file, cifratura, ora = () => Date.now(), nuovoId = () => crypto.randomUUID() }) {
  let dati = null;
  let guasto = '';
  const sentinelle = new Set();

  const decifraDati = (raw) => {
    try {
      const j = JSON.parse(cifratura.decifra(raw));
      return j && Array.isArray(j.accessi) ? { ...vuoto(), ...j } : null;
    } catch (_) { return null; }
  };

  // Le copie messe da parte quando il portachiavi era un altro: tornata la chiave, le loro voci tornano senza coprire quelle di adesso.
  function riunisci() {
    for (const f of guasti.daParte(file(), DA_PARTE)) {
      let vecchi = null;
      try { vecchi = decifraDati(Disco.leggiSync(f)); } catch (_) { vecchi = null; }
      if (!vecchi) continue;
      for (const t of TIPI) for (const v of vecchi[t]) if (!dati[t].some((x) => x.id === v.id || UGUALI[t](x, v))) dati[t].push(v);
      for (const o of vecchi.mai) if (!dati.mai.includes(o)) dati.mai.push(o);
      for (const c of vecchi.cestino) if (!dati.cestino.some((x) => x.voce.id === c.voce.id)) dati.cestino.push(c);
      if (scrivi()) { try { require('node:fs').rmSync(f, { force: true }); } catch (_) {} }
    }
  }

  function leggi() {
    if (dati) return dati;
    if (!cifratura.disponibile()) return vuoto();
    let raw = null;
    try { Disco.togliTemporaneiUnaVolta(file()); raw = Disco.leggiSync(file()); guasto = ''; } catch (e) {
      guasto = 'disco';
      console.warn('[Filo] cassaforte non letta dal disco', e?.code || '');
      return vuoto();
    }
    dati = raw && raw.length ? decifraDati(raw) : vuoto();
    if (!dati) {
      // Se non si riesce a metterla da parte la prossima scrittura la coprirebbe: allora non si scrive.
      if (!guasti.metteDaParte(file(), DA_PARTE + guasti.timbro())) { guasto = 'disco'; return vuoto(); }
      dati = vuoto();
    }
    riunisci();
    const limite = ora() - CESTINO_MS;
    if (dati.cestino.some((c) => !(c.tolto >= limite))) { dati.cestino = dati.cestino.filter((c) => c.tolto >= limite); scrivi(); }
    return dati;
  }

  function scrivi() {
    try {
      Disco.scriviSync(file(), cifratura.cifra(JSON.stringify(dati)), { mode: 0o600 });
      return true;
    } catch (e) {
      console.warn('[Filo] cassaforte non salvata', e?.code || '');
      return false;
    }
  }

  const RIFIUTO = {
    portachiavi: () => percheNonSiSalva(),
    disco: () => 'Non riesco a scrivere sul disco adesso. Riprova fra poco.',
  };
  const rifiuta = (code) => ({ ok: false, code, error: RIFIUTO[code]() });

  // Ogni modifica passa di qui: se il disco non la prende, in memoria torna tutto com'era.
  function cambia(fn) {
    if (!cifratura.disponibile()) return rifiuta('portachiavi');
    leggi();
    if (guasto) return rifiuta(guasto);
    const prima = JSON.stringify(dati);
    const r = fn(dati);
    if (!r || r.ok === false || r.fermo) return r;
    if (!scrivi()) { dati = JSON.parse(prima); return rifiuta('disco'); }
    for (const s of sentinelle) { try { s(); } catch (_) {} }
    return r;
  }

  const cestina = (d, tipo, voce) => { d.cestino.unshift({ tipo, voce, tolto: ora() }); };
  // La password di prima si ritrova fra le cancellate: chi l'ha cambiata per sbaglio non resta fuori.
  const cestinaIlSegreto = (d, tipo, c, nuova) => {
    if (tipo === 'accessi' && nuova.password !== undefined && nuova.password !== c.password) cestina(d, tipo, { ...c, id: nuovoId() });
  };

  // Le password diverse che avevano gli altri browser stanno accanto alla voce (`altre`: { id, password, da, quando });
  // scritta una di quelle, non è più un'altra. `da` sulla voce: da dove viene quella in uso, '' se è di Filo.
  const riscritta = (c, nuova) => {
    const v = { ...c, ...nuova, modificato: ora() };
    if (v.password === c.password) return v;
    delete v.da;
    if (v.altre) v.altre = v.altre.filter((a) => a.password !== v.password);
    if (v.altre && !v.altre.length) delete v.altre;
    return v;
  };

  // Una voce nuova o cambiata. `aggiorna:false` non tocca quella che c'è già con un altro valore (l'importazione).
  function metti(d, tipo, nuova, { id = '', aggiorna = true } = {}) {
    const lista = d[tipo];
    if (id) {
      const i = lista.findIndex((x) => x.id === id);
      if (i < 0) return { ok: false, code: 'assente', error: 'Questa voce non c’è più.' };
      const doppia = lista.find((x) => x.id !== id && UGUALI[tipo](x, nuova));
      if (doppia && tipo !== 'indirizzi') return { ok: false, code: 'doppia', error: tipo === 'accessi' ? 'Per questo sito c’è già lo stesso nome utente.' : 'Questa carta c’è già.' };
      if (Object.entries(nuova).every(([k, v]) => lista[i][k] === v)) return { ok: true, id, esito: 'uguale', fermo: true };
      cestinaIlSegreto(d, tipo, lista[i], nuova);
      lista[i] = riscritta(lista[i], nuova);
      return { ok: true, id, esito: 'aggiornata' };
    }
    let i = lista.findIndex((x) => UGUALI[tipo](x, nuova));
    // Salvata una volta senza nome utente, e adesso si sa di chi è: è la stessa.
    if (i < 0 && tipo === 'accessi' && nuova.utente) i = lista.findIndex((x) => x.origine === nuova.origine && !x.utente && x.password === nuova.password);
    // «Conferma che sei tu» chiede solo la password: se è già di qualcuno su questo sito, non è una voce nuova.
    if (i < 0 && tipo === 'accessi' && !nuova.utente) i = lista.findIndex((x) => x.origine === nuova.origine && x.password === nuova.password);
    if (i >= 0) {
      const c = lista[i];
      const pieni = Object.fromEntries(Object.entries(nuova).filter(([k, v]) => v !== '' && !(k === 'note' && c.note)));
      if (Object.entries(pieni).every(([k, v]) => c[k] === v)) return { ok: true, id: c.id, esito: 'uguale', fermo: true };
      const segreto = tipo === 'accessi' && pieni.password !== undefined && pieni.password !== c.password;
      if (segreto && !aggiorna) return { ok: true, id: c.id, esito: 'diversa', fermo: true };
      cestinaIlSegreto(d, tipo, c, pieni);
      lista[i] = riscritta(c, pieni);
      return { ok: true, id: c.id, esito: 'aggiornata' };
    }
    if (lista.length >= VOCI_MAX) return { ok: false, code: 'piena', error: `Filo ne tiene al massimo ${VOCI_MAX}.` };
    const voce = { id: nuovoId(), ...nuova, creato: ora(), modificato: ora(), usato: 0 };
    lista.push(voce);
    return { ok: true, id: voce.id, esito: 'nuova' };
  }

  function salva(tipo, v, opzioni) {
    if (!TIPI.includes(tipo)) return { ok: false, code: 'tipo' };
    const c = componi(tipo, v);
    if (c.no) return { ok: false, code: 'dati', error: c.no };
    return cambia((d) => metti(d, tipo, c.dati, opzioni));
  }

  // Cosa succederebbe salvando: 'nuova', 'aggiornata', 'uguale' o '' se non si può. Non scrive niente.
  function confronta(tipo, v) {
    const c = componi(tipo, v);
    if (c.no) return '';
    const copia = JSON.parse(JSON.stringify(leggi()));
    const r = metti(copia, tipo, c.dati);
    return r.ok ? r.esito : '';
  }

  const trova = (tipo, id) => (TIPI.includes(tipo) && leggi()[tipo].find((x) => x.id === id)) || null;
  const recenti = (l) => [...l].sort((a, b) => (b.usato || b.modificato || 0) - (a.usato || a.modificato || 0));

  function importa(voci, { aggiorna = false, prova = false } = {}) {
    const conta = { nuove: 0, uguali: 0, diverse: 0 };
    const giro = (d) => {
      for (const v of voci) {
        const c = componi('accessi', v);
        if (c.no) { conta.scartate = (conta.scartate || 0) + 1; continue; }
        const r = metti(d, 'accessi', c.dati, { aggiorna });
        if (r.esito === 'nuova') conta.nuove++;
        // Una voce che dal file prende solo una nota o il nome utente che mancava ha già la sua password.
        else if (r.esito === 'uguale' || (!aggiorna && r.esito === 'aggiornata')) conta.uguali++;
        else if (r.ok) conta.diverse++;
        else return r;
      }
      return { ok: true, ...conta };
    };
    if (prova) {
      if (!cifratura.disponibile()) return rifiuta('portachiavi');
      return giro(JSON.parse(JSON.stringify(leggi())));
    }
    return cambia(giro);
  }

  // Le password portate da un altro browser (#4261): si aggiunge e basta. Dove Filo ne ha una diversa resta la sua, e
  // ogni altra si conserva accanto. `giro` serve a tornare indietro: { id, prima, dopo } di ogni voce toccata.
  function porta(voci, { da = '' } = {}) {
    return cambia((d) => {
      const r = { ok: true, nuove: [], uguali: [], diverse: [], scartate: 0, giro: [] };
      const prima = new Map(d.accessi.map((x) => [x.id, x]));
      const toccate = new Set();
      for (const v of voci) {
        const c = componi('accessi', v);
        if (c.no) { r.scartate++; continue; }
        const e = metti(d, 'accessi', c.dati, { aggiorna: false });
        if (!e.ok) return e;
        if (e.esito === 'diversa') {
          const i = d.accessi.findIndex((x) => x.id === e.id);
          const altre = d.accessi[i].altre || [];
          if (!altre.some((a) => a.password === c.dati.password)) {
            d.accessi[i] = { ...d.accessi[i], altre: [...altre, { id: nuovoId(), password: c.dati.password, da: testo(da), quando: ora() }] };
            toccate.add(e.id);
          }
        } else if (e.esito !== 'uguale') toccate.add(e.id);
        const dove = e.esito === 'nuova' ? r.nuove : e.esito === 'diversa' ? r.diverse : r.uguali;
        if (!dove.includes(e.id)) dove.push(e.id);
      }
      const adesso = new Map(d.accessi.map((x) => [x.id, x]));
      for (const id of toccate) r.giro.push({ id, prima: prima.get(id) || null, dopo: JSON.stringify({ ...adesso.get(id), usato: 0 }) });
      if (!r.giro.length) r.fermo = true;
      return r;
    });
  }

  // Le voci di quel giro come prima, tolte davvero. Una che l'utente ha cambiato nel frattempo resta, contata.
  function annullaPorta(giro) {
    return cambia((d) => {
      const r = { ok: true, tolte: 0, tenute: 0 };
      for (const g of giro) {
        const i = d.accessi.findIndex((x) => x.id === g.id);
        if (i < 0) { if (!g.prima) d.cestino = d.cestino.filter((c) => c.voce.id !== g.id); continue; }
        if (JSON.stringify({ ...d.accessi[i], usato: 0 }) !== g.dopo) { r.tenute++; continue; }
        if (g.prima) d.accessi[i] = { ...g.prima, usato: d.accessi[i].usato };
        else { d.accessi.splice(i, 1); r.tolte++; }
      }
      return r;
    });
  }

  // `fn(voce, posto)` rende la voce cambiata; `posto` è quello dell'altra password, -1 se non c'è.
  const conAltra = (id, quale, fn) => cambia((d) => {
    const i = d.accessi.findIndex((x) => x.id === id);
    if (i < 0) return { ok: false, code: 'assente', error: 'Questa voce non c’è più.' };
    const r = fn(d.accessi[i], (d.accessi[i].altre || []).findIndex((a) => a.id === quale));
    if (!r) return { ok: false, code: 'assente', error: 'Quella password non c’è più.' };
    const { voce, ...esito } = r;
    d.accessi[i] = voce;
    return { ok: true, ...esito };
  });

  // Si scambiano: la password di prima resta accanto, allo stesso posto, e rifarlo riporta tutto com'era. `scambi` dice
  // alla pagina che il segreto è un altro anche quando vengono tutti e due dallo stesso browser.
  const usaAltra = (id, quale) => conAltra(id, quale, (v, j) => {
    if (j < 0) return null;
    const a = v.altre[j];
    return { voce: { ...v, password: a.password, da: a.da, modificato: ora(), altre: v.altre.with(j, { ...a, password: v.password, da: testo(v.da), scambi: (a.scambi || 0) + 1 }) } };
  });

  const togliAltra = (id, quale) => conAltra(id, quale, (v, j) => (j < 0 ? null : { voce: { ...v, altre: v.altre.toSpliced(j, 1) }, tolta: v.altre[j], posto: j }));
  const rimettiAltra = (id, altra, posto) => conAltra(id, altra.id, (v, j) => ({ voce: j >= 0 ? v : { ...v, altre: (v.altre || []).toSpliced(posto, 0, altra) } }));

  return {
    leggi,
    trova,
    salva,
    confronta,
    importa,
    porta,
    annullaPorta,
    usaAltra,
    togliAltra,
    rimettiAltra,
    stato() {
      const si = cifratura.disponibile();
      if (si) leggi();
      const perse = si && !guasto ? guasti.daParte(file(), DA_PARTE).length > 0 : false;
      return { disponibile: si && !guasto, perche: !si ? percheNonSiSalva() : guasto ? RIFIUTO[guasto]() : '', perse };
    },
    accessiPer: (origine) => recenti(leggi().accessi.filter((x) => x.origine === origine)),
    lista: (tipo) => recenti(leggi()[tipo] || []),
    escluso: (origine) => leggi().mai.includes(origine),
    escludi: (origine) => cambia((d) => {
      const o = CSV.origineDi(origine);
      if (!o) return { ok: false, code: 'dati' };
      if (!d.mai.includes(o)) d.mai.push(o);
      return { ok: true };
    }),
    riammetti: (origine) => cambia((d) => { d.mai = d.mai.filter((x) => x !== origine); return { ok: true }; }),
    togli: (tipo, id) => cambia((d) => {
      const i = TIPI.includes(tipo) ? d[tipo].findIndex((x) => x.id === id) : -1;
      if (i < 0) return { ok: false, code: 'assente', error: 'Questa voce non c’è più.' };
      cestina(d, tipo, d[tipo].splice(i, 1)[0]);
      return { ok: true };
    }),
    ripristina: (id) => cambia((d) => {
      const i = d.cestino.findIndex((c) => c.voce.id === id);
      if (i < 0) return { ok: false, code: 'assente', error: 'Questa voce non c’è più.' };
      const { tipo, voce } = d.cestino.splice(i, 1)[0];
      const j = d[tipo].findIndex((x) => UGUALI[tipo](x, voce));
      // Al suo posto ce n'è già una: si scambiano, e nessuna delle due si perde.
      if (j >= 0 && tipo !== 'indirizzi') cestina(d, tipo, d[tipo].splice(j, 1)[0]);
      d[tipo].push(voce);
      return { ok: true };
    }),
    elimina: (id) => cambia((d) => { d.cestino = id ? d.cestino.filter((c) => c.voce.id !== id) : []; return { ok: true }; }),
    usata: (tipo, id) => cambia((d) => {
      const v = TIPI.includes(tipo) && d[tipo].find((x) => x.id === id);
      if (!v) return { ok: false };
      v.usato = ora();
      return { ok: true };
    }),
    quandoCambia: (fn) => { sentinelle.add(fn); return () => sentinelle.delete(fn); },
    // Per l'oscuramento dei messaggi verso i modelli (segretiCustoditi.js), mai per un prompt.
    segreti: () => {
      const d = leggi();
      const cestino = (t) => d.cestino.filter((c) => c.tipo === t).map((c) => c.voce);
      return [
        ...[...d.accessi, ...cestino('accessi')].flatMap((x) => [x.password, ...(x.altre || []).map((a) => a.password)]).filter(riconoscibile).map((valore) => ({ valore, password: true })),
        ...[...d.carte, ...cestino('carte')].map((x) => x.numero),
      ];
    },
  };
}

// Una password corta o fatta di una parola sola è anche una parola qualunque: oscurarla ovunque fermerebbe testi innocenti.
function riconoscibile(p) {
  if (p.length < 8) return false;
  return [/\p{Ll}/u, /\p{Lu}/u, /\d/, /[^\p{L}\d]/u].filter((r) => r.test(p)).length >= 2;
}

let unica = null;
function cassaforte() {
  if (!unica) {
    const { app } = require('electron');
    unica = crea({
      file: () => path.join(app.getPath('userData'), 'cassaforte.bin'),
      cifratura: { disponibile: () => portachiaviDiSistema().disponibile(), cifra: (s) => portachiaviDiSistema().cifra(s), decifra: (b) => portachiaviDiSistema().decifra(b) },
    });
  }
  return unica;
}

// Per segretiCustoditi.js, che chiama ogni modulo con una funzione senza argomenti. Fuori da Electron non c'è niente.
function segreti() {
  try { return cassaforte().segreti(); } catch (_) { return []; }
}

module.exports = { cassaforte, segreti, crea, componi, riconoscibile, TIPI, CESTINO_MS };
