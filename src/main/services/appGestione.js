// Le app di Gestione scritte da un modello (#4302): chi sono, le loro versioni, i risultati già calcolati e i giudizi
// comprati. Il calcolo gira in recintoApp.js, la forma dei dati è di src/shared/appGestione.js. Qui il modello si chiama
// per scrivere o cambiare un'app e per giudicare un feedback, mai per aggiornare un'app. Prove: tests/unit/appGestioneMotore.test.mjs.
'use strict';

const crypto = require('node:crypto');
const { senzaCopia } = require('./copiaRighe');
const { fetta } = require('./righeSuDisco');

const A = () => globalThis.SN_APP_GESTIONE;
const INSIEME = 4;             // chiamate di giudizio in corso insieme
const SALVA_OGNI = 20;
const FALLITE_MAX = 5;         // di fila: dopo, non è un feedback storto ma il servizio
const TENTATIVI_MAX = 3;
const RICALCOLO_MS = 5000;     // durante la classificazione
const ANNULLI_MAX = 30;
const ERRORI_NOTI = ['TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'Error'];

const vuoto = () => ({ app: [] });
const chiaveDi = (giudizioId, feedbackId) => `${giudizioId}|${feedbackId}`;
const perGiudizio = (r) => ({ name: r.titolo, text: r.testo });

/**
 * `archivio` { leggi() → oggetto, scrivi(oggetto) }: app e versioni. `risultati` e `giudizi` sono copieRighe.
 * `esegui` è quello di recintoApp; `scrive` e `classifica` { chiama({messages, signal}) → {text, usd}, stima(token) → usd|null }.
 * `cambiata()` avvisa chi guarda. `spiega(errore)` → una frase per l'utente.
 */
function crea({
  archivio, risultati = senzaCopia(), giudizi = senzaCopia(), esegui, scrive, classifica, leggiJson = JSON.parse,
  cambiata = () => {}, spiega = (e) => String((e && e.message) || e), adesso = () => Date.now(), pausa = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  let stato = null;
  let lettura = null;
  // id app → { risultato, al, errore, sbaglio, su, di, versione, intero: il giudizio letto per tutti almeno una volta, lento: il giorno }
  const esiti = new Map();
  const voti = new Map();           // giudizio|feedback → { c, i, m }
  let speso = {};                   // giudizio → dollari
  let feed = null;                  // { righe: [rigaPerApp], al }
  let documenti = new Map();        // id → feedback: il gruppo di uno dipende anche dagli altri
  let sfondo = null;                // ciò che la pagina sa oltre ai feedback, per dividerli come le sue liste
  const inScrittura = new Map();    // id app → true: il modello la sta scrivendo
  const annulli = [];
  let giroIn = null;
  const daPreparare = [];
  let classe = null;                // il giro di classificazione in corso: { ferma: AbortController }
  let inciampo = '';
  const tentativi = new Map();      // giudizio|feedback → { n, frase }: quante volte non si è riusciti, e perché
  const provati = (giudizioId, feedbackId) => (tentativi.get(chiaveDi(giudizioId, feedbackId)) || { n: 0 }).n;

  function pronto() {
    if (stato) return Promise.resolve();
    if (!lettura) {
      lettura = (async () => {
        const [s, r, g] = await Promise.all([archivio.leggi(), risultati.leggi(), giudizi.leggi()]);
        for (const [id, v] of (r && r.righe) || []) esiti.set(id, v);
        if (!sfondo) sfondo = (r && r.testa && r.testa.sfondo) || null;
        for (const [k, v] of (g && g.righe) || []) voti.set(k, v);
        speso = { ...((g && g.testa && g.testa.speso) || {}) };
        // Da un'esportazione può tornare una voce a metà: una app senza versioni fermerebbe tutte le altre.
        stato = s && Array.isArray(s.app) ? { ...s, app: s.app.filter((a) => a && typeof a.id === 'string' && Array.isArray(a.versioni) && a.versioni[a.attiva]) } : vuoto();
      })().finally(() => { lettura = null; });
    }
    return lettura;
  }

  const trova = (id) => stato.app.find((a) => a.id === String(id));
  const vive = () => stato.app.filter((a) => !a.eliminata);
  const versioneDi = (a, n = a.attiva) => a.versioni[n] || null;
  const giudizioUsato = (a) => { const v = versioneDi(a, a.inArrivo != null ? a.inArrivo : a.attiva); return v && v.giudizio; };
  const salvaApp = () => archivio.scrivi(JSON.parse(JSON.stringify(stato)));
  // Ogni versione ha il suo nome: cambiata a parole l'app può contare un'altra cosa, e tornando indietro torna anche lui.
  const attiva = (a, n) => { a.attiva = n; a.nome = a.versioni[n].nome || a.nome; };
  const salvaEsiti = (ids) => risultati.salva({ testa: sfondo ? { sfondo } : {}, righe: esiti, cambiate: ids });
  const salvaVoti = (chiavi) => giudizi.salva({ testa: { speso }, righe: voti, cambiate: chiavi });

  // ── i conti ──
  const impronte = new WeakMap();
  const improntaDi = (r) => { let i = impronte.get(r); if (!i) { i = A().improntaFeedback(perGiudizio(r)); impronte.set(r, i); } return i; };
  const mancanti = (giudizio) => (feed ? feed.righe : []).filter((r) => {
    const v = voti.get(chiaveDi(giudizio.id, r.id));
    return !v || (!v.m && v.i !== improntaDi(r));
  });
  function categorie(giudizio) {
    const out = { '': A().NON_CLASSIFICATO };
    for (const r of feed.righe) { const v = voti.get(chiaveDi(giudizio.id, r.id)); if (v) out[r.id] = v.c; }
    return out;
  }
  const incerti = (g) => feed.righe.filter((r) => (voti.get(chiaveDi(g.id, r.id)) || {}).c === A().NON_CLASSIFICATO).length;
  async function prova(versione) {
    const grezzo = await esegui({ codice: versione.codice, righe: A().esempi(versione.giudizio), adesso: adesso() });
    return A().risultatoDa(grezzo, new Set(['a1', 'a2', 'a3']));
  }
  async function calcola(versione) {
    const grezzo = await esegui({
      codice: versione.codice, righe: feed.righe, categorie: versione.giudizio ? categorie(versione.giudizio) : null, adesso: adesso(),
    });
    return A().risultatoDa(grezzo, feed.ids);
  }
  // Ciò che di un errore sui dati veri arriva al modello: il messaggio può contenere il testo di un feedback, e resta qui.
  const sbaglioDi = (e) => {
    if (e && e.lento) return 'il calcolo non finisce entro il tempo massimo';
    const tipo = ERRORI_NOTI.includes(e && e.nome) ? e.nome : 'Error';
    return e && e.app ? `sui dati veri si ferma con ${tipo}${Number.isInteger(e.riga) ? ` alla riga ${e.riga}` : ''}` : String((e && e.message) || e);
  };

  const oggi = () => new Date(adesso()).toDateString();
  // Il giorno in cui questa versione non ha finito in tempo, o ''.
  const lentaDal = (a) => { const e = esiti.get(a.id); const v = versioneDi(a); return (e && v && e.versione === v.creata && e.lento) || ''; };
  /**
   * Rifà i conti delle app date (tutte, senza). Un'app che sbaglia tiene l'ultimo risultato buono con la sua data. Una che
   * non finisce in tempo terrebbe ferme le altre a ogni feedback: si riprova una volta al giorno, e dopo di loro.
   */
  async function ricalcola(soli = null) {
    if (!feed) return;
    let fatte = [];
    const consegna = () => { if (fatte.length) { salvaEsiti(fatte); cambiata(); } fatte = []; };
    const giro = vive().filter((a) => (soli ? soli.includes(a.id) : lentaDal(a) !== oggi()));
    for (const a of [...giro.filter((x) => !lentaDal(x)), ...giro.filter(lentaDal)]) {
      const v = versioneDi(a);
      if (!v) continue;
      if (lentaDal(a)) consegna();
      const g = v.giudizio;
      // I conti sono quelli delle righe che entrano adesso: mentre l'app calcola ne possono arrivare altre.
      const mancano = g ? mancanti(g).length : 0;
      const dati = { al: feed.al, versione: v.creata, ...(g ? { su: feed.righe.length - mancano, di: feed.righe.length, incerti: incerti(g) } : {}) };
      const intero = () => (g && (!mancano || (esiti.get(a.id) || {}).intero === g.id) ? { intero: g.id } : {});
      let dopo;
      try {
        // eslint-disable-next-line no-await-in-loop
        const risultato = await calcola(v);
        dopo = { risultato, ...dati, ...intero() };
      } catch (e) {
        const prima = esiti.get(a.id);
        dopo = {
          ...(prima && prima.versione === v.creata ? prima : { versione: v.creata, ...intero() }),
          errore: e.lento ? 'Il calcolo non finisce.' : 'Il calcolo si è fermato.', dettaglio: String(e.message || e), sbaglio: sbaglioDi(e), lento: e.lento ? oggi() : '',
        };
      }
      if (!trova(a.id)) continue;
      esiti.set(a.id, dopo);
      fatte.push(a.id);
    }
    consegna();
  }

  // ── i giudizi ──
  function daGiudicare() {
    const visti = new Map();
    for (const a of vive()) {
      const g = giudizioUsato(a);
      if (g && !a.ferma && !visti.has(g.id)) visti.set(g.id, g);
    }
    return [...visti.values()];
  }
  // Una classificazione finita: le app che la aspettavano passano alla versione nuova.
  async function arrivate() {
    let si = false;
    for (const a of vive()) {
      if (a.inArrivo == null) continue;
      const g = versioneDi(a, a.inArrivo).giudizio;
      if (g && mancanti(g).some((r) => provati(g.id, r.id) < TENTATIVI_MAX)) continue;
      attiva(a, a.inArrivo);
      delete a.inArrivo;
      si = true;
    }
    if (si) await salvaApp();
  }

  async function classificaTutto() {
    if (classe || !feed || !vive().some(giudizioUsato)) return;
    const io = { ferma: new AbortController() };
    classe = io;
    inciampo = '';
    try {
      for (let saltati = new Set(); ;) {
        const g = daGiudicare().find((x) => !saltati.has(x.id));
        if (!g) break;
        // eslint-disable-next-line no-await-in-loop
        const bene = await classificaUno(g, io);
        if (!bene) break;
        saltati = new Set([...saltati, g.id]);
      }
      await arrivate();
    } finally { classe = null; }
    await ricalcola();
  }
  async function classificaUno(g, io) {
    const attivo = () => !io.ferma.signal.aborted && daGiudicare().some((x) => x.id === g.id);
    const coda = mancanti(g).filter((r) => provati(g.id, r.id) < TENTATIVI_MAX)
      .sort((a, b) => (b.arrivato || 0) - (a.arrivato || 0));
    if (!coda.length) return true;
    let insieme = INSIEME;
    let fallite = 0;
    let daSalvare = [];
    let ultimo = adesso();
    const uno = async () => {
      const r = coda.shift();
      if (!r) return;
      const k = chiaveDi(g.id, r.id);
      try {
        const risposta = await classifica.chiama({ messages: A().messaggiGiudizio(g, perGiudizio(r), crypto.randomBytes(6).toString('hex')), signal: io.ferma.signal });
        fallite = 0;
        tentativi.delete(k);
        speso[g.id] = (speso[g.id] || 0) + (Number(risposta.usd) || 0);
        // Corretto a mano mentre la risposta era in viaggio: vince la mano.
        if (!(voti.get(k) || {}).m) { voti.set(k, { c: A().categoriaDa(risposta.text, g), i: improntaDi(r) }); daSalvare.push(k); }
      } catch (e) {
        if (io.ferma.signal.aborted) return;
        fallite += 1;
        const stato429 = Number(e && (e.status || e.httpStatus)) === 429;
        if (stato429 || fallite > 1) { insieme = 1; await pausa(stato429 ? 4000 : 1000); }
        if (stato429) { if (fallite < FALLITE_MAX) coda.unshift(r); } else tentativi.set(k, { n: provati(g.id, r.id) + 1, frase: spiega(e) });
        if (fallite >= FALLITE_MAX) inciampo = spiega(e);
      }
      if (daSalvare.length >= SALVA_OGNI) { salvaVoti(daSalvare); daSalvare = []; }
      cambiata({ avanza: true });
      if (adesso() - ultimo > RICALCOLO_MS) { ultimo = adesso(); ricalcola(vive().filter((a) => { const v = versioneDi(a); return v && v.giudizio && v.giudizio.id === g.id && !lentaDal(a); }).map((a) => a.id)).catch(() => {}); }
    };
    const corsia = async (n) => { while (coda.length && attivo() && !inciampo && (n < insieme)) { await uno(); } }; // eslint-disable-line no-await-in-loop
    await Promise.all(Array.from({ length: INSIEME }, (_, n) => corsia(n)));
    if (daSalvare.length) salvaVoti(daSalvare);
    return !inciampo && !io.ferma.signal.aborted;
  }
  let classifica0 = null;           // l'ultima partita, coi conti che rifà alla fine
  const avviaClassifica = () => { classifica0 = Promise.all([classifica0, classificaTutto().catch((e) => { inciampo = spiega(e); cambiata(); })]).then(() => {}); };

  async function stimaDi(giudizio) {
    const righe = mancanti(giudizio);
    if (!righe.length) return { n: 0, usd: 0 };
    let uno = null;
    try { uno = await classifica.stima(Math.round(A().tokenDaLeggere(righe.map(perGiudizio), giudizio) / righe.length)); } catch (_) { uno = null; }
    return { n: righe.length, usd: uno == null ? null : uno * righe.length };
  }

  // ── scrivere un'app ──
  async function domanda(richiesta, esistenti) {
    let errore = '';
    let prima = richiesta.prima || null;
    for (let volta = 0; ; volta += 1) {
      // eslint-disable-next-line no-await-in-loop
      const r = await scrive.chiama({ messages: A().messaggiApp({ ...richiesta, prima, errore: errore || richiesta.errore || '' }) });
      let app = null;
      try {
        app = A().appDa(leggiJson(r.text), { esistenti, nome: richiesta.prima && richiesta.prima.nome });
        if (app.gia) return app;
        // eslint-disable-next-line no-await-in-loop
        await prova(app);
      } catch (e) {
        // Una seconda volta sola, con ciò che non ha funzionato: poi decide l'owner.
        if (volta) throw Object.assign(new Error('Filo non è riuscito a scrivere un’app che funziona. Prova a dirlo in un altro modo.'), { gia: true });
        errore = String(e.message || e);
        if (app) prima = app;
        continue;
      }
      return app;
    }
  }
  const nuovoId = () => { let id; do { id = `g-${crypto.randomBytes(8).toString('hex').slice(0, 8)}`; } while (trova(id)); return id; };
  const ricorda = (voce) => { annulli.push(voce); if (annulli.length > ANNULLI_MAX) annulli.shift(); return voce.n; };
  let contaAnnulli = 0;
  const foto = (a) => ({ n: (contaAnnulli += 1), id: a.id, prima: JSON.parse(JSON.stringify(a)) });

  /** Una domanda in parole → { gia } | { id, annulla }. Lancia una frase per l'utente. */
  async function scriviNuova({ frase, nuova = false, native = [] }) {
    await pronto();
    const t = String(frase || '').trim();
    if (!t) throw new Error('Scrivi cosa vuoi sapere.');
    if (t.length > A().TETTI.frase) throw new Error(`La domanda è di ${t.length} caratteri: al massimo ${A().TETTI.frase}.`);
    const esistenti = [...native, ...vive().map((a) => ({ id: a.id, nome: a.nome, cosa: (versioneDi(a) || {}).capito }))];
    const app = await domanda({ frase: t, esistenti, nuova }, nuova ? [] : esistenti);
    if (app.gia) return { gia: app.gia, nome: (esistenti.find((e) => e.id === app.gia) || {}).nome || '' };
    const ora = adesso();
    const a = { id: nuovoId(), nome: app.nome, domanda: t, creata: ora, attiva: 0, versioni: [{ nome: app.nome, capito: app.capito, codice: app.codice, giudizio: app.giudizio, frase: t, creata: ora }] };
    stato.app.push(a);
    await salvaApp();
    const n = ricorda({ n: (contaAnnulli += 1), id: a.id, nata: true });
    await ricalcola([a.id]);
    cambiata();
    avviaClassifica();
    return { id: a.id, nome: a.nome, annulla: n };
  }

  async function aggiungiVersione(a, app, frase) {
    const annulla = ricorda(foto(a));
    const attuale = versioneDi(a);
    const v = { nome: app.nome, capito: app.capito, codice: app.codice, giudizio: app.giudizio, frase, creata: Math.max(adesso(), attuale.creata + 1) };
    // Dopo un «torna alla versione di prima» le più nuove non si riprendono: si riparte da quella che si vede.
    a.versioni = [...a.versioni.slice(0, a.attiva + 1), v];
    delete a.inArrivo;
    delete a.proposta;
    const stesso = !v.giudizio || (attuale.giudizio && attuale.giudizio.id === v.giudizio.id);
    const conto = stesso ? { n: 0 } : await stimaDi(v.giudizio);
    if (!conto.n) attiva(a, a.versioni.length - 1);
    else a.proposta = { versione: a.versioni.length - 1, n: conto.n, usd: conto.usd };
    await salvaApp();
    await ricalcola([a.id]);
    cambiata();
    avviaClassifica();
    return { id: a.id, nome: a.nome, annulla, ...(a.proposta ? { proposta: a.proposta } : {}) };
  }
  async function conScrittura(id, lavoro) {
    await pronto();
    const a = trova(id);
    if (!a || a.eliminata) throw new Error('Questa app non c’è più.');
    if (inScrittura.has(a.id)) throw new Error('Filo la sta già cambiando.');
    inScrittura.set(a.id, true);
    cambiata();
    try { return await lavoro(a); } finally { inScrittura.delete(a.id); cambiata(); }
  }
  const attualeDi = (a) => ({ ...versioneDi(a), nome: a.nome, suo: !!a.nomeSuo });
  const cambia = ({ id, frase }) => conScrittura(id, async (a) => {
    const t = String(frase || '').trim();
    if (!t) throw new Error('Scrivi cosa deve cambiare.');
    if (t.length > A().TETTI.frase) throw new Error(`La richiesta è di ${t.length} caratteri: al massimo ${A().TETTI.frase}.`);
    return aggiungiVersione(a, await domanda({ frase: t, prima: attualeDi(a) }, []), t);
  });
  const correggi = ({ id }) => conScrittura(id, async (a) => {
    const e = esiti.get(a.id);
    if (!e || !e.errore) return { id: a.id };
    const app = await domanda({ prima: attualeDi(a), errore: e.sbaglio || 'non finisce' }, []);
    return aggiungiVersione(a, { ...app, nome: a.nome }, (versioneDi(a) || {}).frase);
  });

  // ── le altre mosse: nessuna chiama il modello ──
  async function mossa(id, fa, { anche = false } = {}) {
    await pronto();
    const a = trova(id);
    if (!a || (a.eliminata && !anche)) throw new Error('Questa app non c’è più.');
    const f = foto(a);
    if (fa(a) === false) return { id: a.id, nome: a.nome, cambiato: false };
    const n = ricorda(f);
    await salvaApp();
    return { id: a.id, nome: a.nome, annulla: n, cambiato: true };
  }
  const poi = async (r) => { await ricalcola([r.id]); cambiata(); avviaClassifica(); return r; };
  const rinomina = ({ id, nome }) => mossa(id, (a) => {
    const n = String(nome || '').replace(/\s+/g, ' ').trim();
    if (!n || n === a.nome) return false;
    if (n.length > A().TETTI.nomeApp) throw new Error(`Il nome è di ${n.length} caratteri: al massimo ${A().TETTI.nomeApp}.`);
    a.nome = n;
    a.nomeSuo = true;
    for (const v of a.versioni) v.nome = n;
    return true;
  }).then((r) => { cambiata(); return r; });
  const versionePrima = ({ id }) => mossa(id, (a) => {
    if (a.proposta || a.inArrivo != null) { delete a.proposta; delete a.inArrivo; a.versioni = a.versioni.slice(0, a.attiva + 1); return true; }
    if (a.attiva < 1) return false;
    attiva(a, a.attiva - 1);
    return true;
  }).then(poi);
  const elimina = ({ id }) => mossa(id, (a) => { a.eliminata = adesso(); return true; }).then((r) => { cambiata(); return r; });
  const rimetti = ({ id }) => mossa(id, (a) => { if (!a.eliminata) return false; delete a.eliminata; return true; }, { anche: true }).then(poi);
  const ferma = ({ id, si = true }) => mossa(id, (a) => { if (!!a.ferma === !!si) return false; if (si) a.ferma = true; else delete a.ferma; return true; })
    .then((r) => { if (!si) { tentativi.clear(); avviaClassifica(); } cambiata(); return r; });
  const accetta = ({ id, si = true }) => mossa(id, (a) => {
    if (!a.proposta) return false;
    if (si) a.inArrivo = a.proposta.versione; else a.versioni = a.versioni.slice(0, a.attiva + 1);
    delete a.proposta;
    if (si) delete a.ferma;
    return true;
  }).then((r) => { cambiata(); avviaClassifica(); return r; });
  /** La categoria scelta a mano per un feedback: da qui in poi il modello non la tocca. */
  async function correggiCategoria({ id, feedbackId, categoria }) {
    await pronto();
    const a = trova(id);
    const g = a && (versioneDi(a) || {}).giudizio;
    const nome = g && (categoria === A().NON_CLASSIFICATO ? categoria : (g.categorie.find((c) => c.nome === categoria) || {}).nome);
    if (!nome || !feed || !feed.ids.has(String(feedbackId))) throw new Error('Questa categoria non c’è più.');
    const k = chiaveDi(g.id, feedbackId);
    const n = ricorda({ n: (contaAnnulli += 1), voto: k, prima: voti.get(k) || null });
    voti.set(k, { ...(voti.get(k) || {}), c: nome, m: 1 });
    salvaVoti([k]);
    await ricalcola();
    return { id: a.id, annulla: n };
  }
  /** Torna indietro di una mossa, l'ultima o quella data → { id, app, c'era } o null se non c'è niente. */
  async function annulla({ n = null } = {}) {
    await pronto();
    const i = n == null ? annulli.length - 1 : annulli.findIndex((x) => x.n === n);
    const v = annulli[i];
    if (!v) return null;
    annulli.splice(i, 1);
    if (v.voto) {
      if (v.prima) voti.set(v.voto, v.prima); else voti.delete(v.voto);
      salvaVoti([v.voto]);
      await ricalcola();
      return { voto: true };
    }
    const k = stato.app.findIndex((a) => a.id === v.id);
    if (k < 0) return null;
    if (v.nata) stato.app[k].eliminata = adesso(); else stato.app[k] = v.prima;
    await salvaApp();
    await poi({ id: v.id });
    const a = stato.app[k];
    return { id: a.id, nome: a.nome, via: !!a.eliminata };
  }

  // ── il giro ──
  /** I feedback di adesso: si rifanno i conti e si giudicano i nuovi. Chiamate ravvicinate ne fanno uno solo dopo. */
  function nutri(lista, { al = adesso() } = {}) {
    return inGiro(async () => {
      await pronto();
      documenti = new Map(lista.filter((fb) => fb && fb._id).map((fb) => [String(fb._id), fb]));
      await rifaiRighe(null, al);
    });
  }
  // Le righe dei feedback in mano. `nuovi`: gli id da rifare, null per tutti; degli altri si guarda il gruppo, che può
  // cambiare perché è cambiato un altro feedback. Torna falso se non è cambiata nessuna riga.
  async function rifaiRighe(nuovi, al) {
    const opts = { ...(sfondo || {}), trovaAtteso: (id) => documenti.get(String(id)) || null };
    opts.memo = globalThis.SN_MEMO_GESTIONE.creaMemo(opts);
    const prima = new Map(nuovi && feed ? feed.righe.map((r) => [r.id, r]) : []);
    let cambiate = !nuovi || prima.size !== documenti.size;
    const righe = [];
    const f = fetta();
    for (const [id, fb] of documenti) {
      const gruppo = A().gruppoDi(fb, opts, documenti);
      const era = nuovi && !nuovi.has(id) ? prima.get(id) : null;
      const r = !era ? A().rigaPerApp(fb, gruppo) : era.gruppo === gruppo ? era : { ...era, gruppo };
      if (r !== era) cambiate = true;
      righe.push(r);
      if (f.scaduta()) await f.pausa(); // eslint-disable-line no-await-in-loop
    }
    if (cambiate) feed = { righe, ids: new Set(righe.map((r) => r.id)), al };
    return cambiate;
  }
  /**
   * Ciò che la pagina usa per dividere le liste e che non è in un feedback: la versione di Filo, le richieste di fusione,
   * i lavori che restano locali. Resta coi risultati, così vale anche a pagina chiusa.
   */
  function ambiente(v) {
    return inGiro(async () => {
      await pronto();
      if (JSON.stringify(v) === JSON.stringify(sfondo)) return false;
      sfondo = v;
      salvaEsiti([]);
      return feed ? rifaiRighe(new Set(), feed.al) : false;
    });
  }
  /** I soli feedback cambiati, dentro quelli che ci sono già. */
  function aggiorna(cambiati, tolti = []) {
    if ((!feed && !giroIn) || (!cambiati.length && !tolti.length)) return Promise.resolve();
    return inGiro(async () => {
      if (!feed) return;
      for (const id of tolti) documenti.delete(String(id));
      const nuovi = new Set();
      for (const fb of cambiati) if (fb && fb._id) { nuovi.add(String(fb._id)); documenti.set(String(fb._id), fb); }
      await rifaiRighe(nuovi, adesso());
    });
  }
  // In fila, e i conti si rifanno una volta sola quando la fila è vuota. Chi torna falso non ha cambiato niente.
  function inGiro(prepara) {
    daPreparare.push(prepara);
    if (!giroIn) {
      const mio = (async () => {
        while (daPreparare.length) {
          let serve = false;
          while (daPreparare.length) if (await daPreparare.shift()() !== false) serve = true; // eslint-disable-line no-await-in-loop
          if (serve) await ricalcola(); // eslint-disable-line no-await-in-loop
        }
      })().finally(() => { giroIn = null; avviaClassifica(); });
      giroIn = mio;
    }
    return giroIn;
  }

  /** Tutto ciò che serve a disegnarle: niente codice, che alla pagina non serve. */
  async function elenco() {
    await pronto();
    const app = [];
    for (const a of stato.app) {
      const v = versioneDi(a) || {};
      const g = giudizioUsato(a);
      const e = esiti.get(a.id) || {};
      const fuori = g && feed ? mancanti(g) : [];
      const mancano = fuori.length;
      // A giro finito chi è rimasto fuori ci ha provato e non è riuscito: dirlo «in corso» lo lascerebbe lì per sempre.
      const guasto = inciampo || (classe ? '' : fuori.map((r) => (tentativi.get(chiaveDi(g.id, r.id)) || {}).frase).find(Boolean) || '');
      const suoi = e.versione === v.creata;
      app.push({
        id: a.id, nome: a.nome, domanda: a.domanda, creata: a.creata, capito: v.capito || '', versioni: a.attiva + 1,
        ...(a.eliminata ? { eliminata: a.eliminata } : {}),
        ...(inScrittura.has(a.id) ? { scrive: true } : {}),
        ...(a.proposta ? { proposta: { n: a.proposta.n, usd: a.proposta.usd } } : {}),
        ...(v.giudizio ? { giudizio: v.giudizio } : {}),
        risultato: suoi ? e.risultato || null : null, al: e.al || 0,
        ...(suoi && e.errore ? { errore: e.errore, dettaglio: e.dettaglio } : {}),
        ...(e.di != null ? { su: e.su, di: e.di, incerti: e.incerti || 0 } : {}),
        ...(suoi && v.giudizio && e.intero === v.giudizio.id ? { intero: true } : {}),
        // eslint-disable-next-line no-await-in-loop
        ...(g && mancano ? { avanza: { fatti: feed.righe.length - mancano, di: feed.righe.length, usd: (await stimaTotale(g, mancano)), ferma: !!a.ferma, nuova: a.inArrivo != null, errore: a.ferma ? '' : guasto } } : {}),
      });
    }
    return { app, al: feed ? feed.al : 0 };
  }
  // Il costo di tutto lo storico: ciò che si è già speso più ciò che manca. La stima si chiede una volta per giudizio.
  const stime = new Map();
  async function stimaTotale(g, mancano) {
    if (!stime.has(g.id)) { const s = await stimaDi(g); stime.set(g.id, s.n && s.usd != null ? s.usd / s.n : null); }
    const uno = stime.get(g.id);
    return uno == null ? null : (speso[g.id] || 0) + uno * mancano;
  }
  /** I feedback dietro una categoria scelta: { idFeedback: { c, m } } per quelli dati. */
  function categorieDi({ id, ids }) {
    const a = stato && trova(id);
    const g = a && (versioneDi(a) || {}).giudizio;
    const out = {};
    if (g) for (const x of Array.isArray(ids) ? ids : []) { const v = voti.get(chiaveDi(g.id, x)); if (v) out[x] = { c: v.c, ...(v.m ? { m: 1 } : {}) }; }
    return out;
  }

  return {
    pronto, elenco, scriviNuova, cambia, correggi, rinomina, versionePrima, elimina, rimetti, ferma, accetta, correggiCategoria, categorieDi, annulla,
    nutri, aggiorna, ambiente, ricalcola,
    nutrito: () => !!feed,
    nomi: async () => { await pronto(); return vive().map((a) => ({ id: a.id, nome: a.nome })); },
    /** Per l'esportazione: i giudizi con le correzioni a mano, che non si ricomprano. */
    async giudiziDaPortare() { await pronto(); return voti.size ? { speso, voti: [...voti] } : null; },
    async rimettiGiudizi(v) {
      if (!v) return;
      await pronto();
      for (const [k, x] of Array.isArray(v && v.voti) ? v.voti : []) if (typeof k === 'string' && x && typeof x.c === 'string' && !(voti.get(k) || {}).m) voti.set(k, { c: x.c, ...(x.i ? { i: String(x.i) } : {}), ...(x.m ? { m: 1 } : {}) });
      salvaVoti(null);
    },
    /** Dopo un'importazione: le app si rileggono da dove stanno. */
    rileggi() { stato = null; return pronto(); },
    /** Alla fine della sessione dell'owner: via i feedback e ciò che ne dice qualcosa. Le app restano. */
    dimentica() {
      if (classe) classe.ferma.abort();
      feed = null;
      documenti = new Map();
      sfondo = null;
      esiti.clear();
      risultati.togli();
    },
    fermo: async () => { do { await giroIn; await classifica0; } while (giroIn || classe); }, // eslint-disable-line no-await-in-loop
  };
}

// I modelli li dà chiamateModello, che carica questo file: letti quando servono, l'ordine di caricamento non conta.
const modelli = {};
const modello = (nome) => ({
  chiama: (x) => modelli[nome].chiama(x),
  stima: (x) => modelli[nome].stima(x),
});
// Il motore in uso: lo registra handlers/gestione/app.js, lo usano la chat e «Esporta dati».
let inUso = null;

module.exports = {
  CHIAVE_BACKUP: 'sn_gestione_giudizi',
  crea,
  imposta: (m) => { Object.assign(modelli, m); },
  deiModelli: () => ({ scrive: modello('scrive'), classifica: modello('classifica'), leggiJson: (t) => modelli.leggiJson(t) }),
  registra: (m) => { inUso = m; },
  attuale: () => inUso,
};
