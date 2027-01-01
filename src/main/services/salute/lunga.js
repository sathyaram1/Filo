// La lettura lunga del disco e Filo che resta attento (#4270): quando si legge, cosa si tiene da dire, una cosa al giorno
// quando l'utente c'è, e le risposte. Il disco lo legge disco.js, le parole stanno in trovati.js.
// Regole: patterns/il-modello-propone-e-il-codice-tocca-il-computer.md. Prove: tests/unit/saluteLunga.test.mjs.
'use strict';

const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const D = require('./disco');
const T = require('./trovati');
const File = require('./file');
const { mentreFermo } = require('../mentreFermo');
const { dentro } = require('../dentroCartella');
const { variabileDiProva } = require('../../variabiliDiProva');

const S = () => globalThis.SN_SALUTE;
const R = () => globalThis.SN_RIFLESSIONE;
const GIORNO = 24 * 60 * 60 * 1000;
const MINUTO = 60 * 1000;
const GB = 1024 ** 3;
// Dopo una settimana senza una notte buona va bene qualunque pausa in corrente: chi chiude il portatile ogni sera.
const ASPETTA_LA_NOTTE = 7 * GIORNO;
const FERMO_DA = 60 * GIORNO;
const CALO = 3 * GB;
const AGGIORNAMENTO_FERMO = 7 * GIORNO;
const TENTATIVI = 5;
const VOCI_MAX = 25;
const CPU_ALTRUI = 0.4;
const PRESENTE_S = 60;

const sha = (t) => crypto.createHash('sha1').update(t).digest('hex').slice(0, 12);
const esiste = (p) => fsp.lstat(p).then(() => true, () => false);
const no = (error) => ({ ok: false, error });

// Quanto lavora il processore per altri, dall'ultima volta che si è chiesto: di notte il computer può star compilando.
let misura = null;
function caricoAltrui() {
  const t = os.cpus().reduce((a, c) => { const x = Object.values(c.times).reduce((n, v) => n + v, 0); return { tutto: a.tutto + x, fa: a.fa + x - c.times.idle }; }, { tutto: 0, fa: 0 });
  const mio = process.cpuUsage();
  const ora = { ...t, mio: (mio.user + mio.system) / 1000, quando: Date.now() };
  const prima = misura;
  if (prima && ora.quando - prima.quando < 5000) return prima.esito;
  ora.esito = prima && ora.tutto > prima.tutto ? Math.max(0, (ora.fa - prima.fa - (ora.mio - prima.mio)) / (ora.tutto - prima.tutto)) : null;
  misura = ora;
  return ora.esito;
}

module.exports = function crea({ _dip, carica, salva, scrivi, impostazioni, guarda: leggiComputer, proponi, spegni, riaccendi, inLavoro }) {
  const diServe = {
    datiFilo: () => require('../datiFilo').cartella(),
    luoghi: (o) => D.luoghi({ casa: os.homedir(), escludi: [diServe.datiFilo()].filter(Boolean), ...o }),
    // Nelle prove dell'app il disco è quello di chi le lancia: si legge solo la cartella che la prova dà.
    radici: variabileDiProva('FILO_USER_DATA') ? () => [] : null,
    corrente: () => !globalThis.SN_SISTEMA_MAIN.sullaBatteria(),
    carico: caricoAltrui,
    stima: null,
    apri: (url) => require('electron').shell.openExternal(url),
    mostra: (p) => require('electron').shell.showItemInFolder(p),
    apriPagina: (ancora) => require('../../propostaEmail').apriPassword(null, ancora),
  };
  for (const [k, v] of Object.entries(diServe)) if (!(k in _dip)) _dip[k] = v;

  // ── Ciò che resta su disco ────────────────────────────────────────────────
  // Fuori dall'archivio di Filo: sono percorsi dell'utente, e non devono finire in un backup né in una segnalazione.
  const file = () => path.join(_dip.datiFilo(), 'salute-disco.json');
  let memoria = null;
  async function ricorda() {
    if (memoria) return memoria;
    let m = null;
    try { m = JSON.parse(await fsp.readFile(file(), 'utf8')); } catch (_) { /* la prima volta non c'è */ }
    memoria = { st: null, mappa: null, grossi: [], doppi: {}, giudicati: {}, ...(m && typeof m === 'object' ? m : {}) };
    return memoria;
  }
  const scriviMemoria = async () => { if (memoria) await require('../scritturaAtomica').scrivi(file(), JSON.stringify(memoria)); };
  // Spenta la funzione, o solo lo spazio: l'indice del disco se ne va, e resta ciò che si può ancora rimettere.
  async function dimentica(s, { tutto = false } = {}) {
    if (!s.disco.visto && !(tutto && s.visti)) return;
    memoria = null;
    const resta = (t) => t.custodia || t.stato === 'spento' || t.stato === 'lasciato' || (!tutto && T.ARGOMENTO[t.tipo] !== 'spazio');
    Object.assign(s, { disco: { visto: 0 }, base: null, calo: null, cerca: null, ...(tutto ? { visti: null } : {}), trovati: s.trovati.filter(resta) });
    await fsp.rm(file(), { force: true }).catch(() => {});
    await salva('*');
  }

  // ── Le cose da dire ───────────────────────────────────────────────────────
  const APERTI = ['attesa', 'detto'];
  const nomeDi = (t) => t.nome || (t.percorso ? path.basename(t.percorso) : T.ARGOMENTO[t.tipo]);
  const lasciata = (s, t) => s.daNonToccare.some((x) => x.chiave === t.chiave || (!x.chiave && S().combaciano(x.nome, [{ id: 't', nome: nomeDi(t) }]).length));
  function aggiungi(s, t) {
    if (lasciata(s, t)) return null;
    const gia = s.trovati.find((x) => x.chiave === t.chiave && APERTI.includes(x.stato));
    if (gia) { if (gia.stato === 'attesa') Object.assign(gia, t); return gia; }
    const nuovo = { id: crypto.randomUUID(), stato: 'attesa', ts: _dip.adesso(), ...t };
    s.trovati.push(nuovo);
    if (s.trovati.length > 300) s.trovati = [...s.trovati.filter((x) => APERTI.includes(x.stato) || x.stato === 'tolto'), ...s.trovati.filter((x) => !APERTI.includes(x.stato) && x.stato !== 'tolto').slice(-100)];
    return nuovo;
  }
  const supera = (s, quale) => { for (const t of s.trovati) if (APERTI.includes(t.stato) && quale(t)) { t.stato = 'superato'; _dip.cambiata(t.id); } };
  const conti = (g) => ({ peso: g.peso, totale: g.totale, insiemi: g.insiemi.length, copie: new Set(g.insiemi.map((x) => x.f.length)).size === 1 ? g.insiemi[0].f.length : 0 });
  // Le domande ancora aperte devono essere ancora vere: il file c'è, e di copie ce n'è più d'una.
  async function senzaFile(s) {
    const spariti = new Set();
    let meno = false;
    for (const t of s.trovati.filter((x) => APERTI.includes(x.stato))) {
      if (t.percorso && !await esiste(t.percorso)) spariti.add(t.id);
      if (t.tipo !== 'doppi') continue;
      const m = await ricorda();
      const g = m.doppi[t.chiave];
      const ora = g ? await D.ancora(g) : null;
      if (!ora) spariti.add(t.id);
      if (ora === g) continue;
      meno = true;
      if (!ora) { delete m.doppi[t.chiave]; continue; }
      m.doppi[t.chiave] = ora;
      Object.assign(t, conti(ora));
      _dip.cambiata(t.id);
    }
    supera(s, (t) => spariti.has(t.id));
    if (meno) await scriviMemoria();
  }
  // Un file buttato da un'altra pagina di Filo: la sua domanda si chiude subito, non al controllo dopo.
  async function buttato() { await senzaFile(await carica()); await salva('*'); }

  // Una cosa al giorno, quando c'è qualcuno che la legge; anche «Sistema tutto» conta. Chi era già stato chiesto non torna.
  async function parla(cfg, disco) {
    const s = await carica();
    const ora = _dip.adesso();
    const oggi = R().giornoDi(ora);
    if (s.parlato === oggi || !s.trovati.some((t) => t.stato === 'attesa')) return '';
    supera(s, (t) => t.stato === 'attesa' && s.daNonToccare.length > 0 && lasciata(s, t));
    await senzaFile(s);
    const t = T.prossimo(s.trovati.filter((x) => x.stato === 'attesa' && cfg[T.ARGOMENTO[x.tipo]]), { stretto: S().stretto(disco ? await disco() : null) });
    if (!t) { await salva(); return ''; }
    await di(t);
    return 'detto';
  }
  async function di(t) {
    const s = await carica();
    t.stato = 'detto';
    t.detto = _dip.adesso();
    s.parlato = R().giornoDi(t.detto);
    await salva(t.id);
    await scrivi(T.testo(t, { adesso: t.detto }), { id: t.id, tipo: 'trovato' }, { nome: T.CON_NOME.has(t.tipo) });
  }

  // ── Quando ────────────────────────────────────────────────────────────────
  let attivo = null; // { cosa, percento, ferma }
  const notte = (ts) => { const h = new Date(ts).getHours(); return h >= 22 || h < 7; };
  const daFare = (s, ora) => (!s.disco.fatta || s.disco.voluta ? 'lettura' : s.disco.cammino ? 'mappa' : s.cerca && !(s.cerca.dopo > ora) ? 'ricerca' : '');

  /** Il giro di chi è via: fa un pezzo di ciò che manca, e si ferma appena qualcuno torna. */
  async function lavora(cfg, fermoS) {
    const s = await carica();
    const ora = _dip.adesso();
    if (!cfg.spazio) { await dimentica(s); return ''; }
    if (!s.disco.visto) { s.disco.visto = ora; await salva(); }
    const cosa = daFare(s, ora);
    if (!cosa || attivo) return '';
    const tutte = await impostazioni();
    if (fermoS < R().normalizza(tutte.riflessione).pausaMin * 60) return '';
    if (cosa === 'lettura' && !s.disco.dal && !s.disco.voluta && !notte(ora) && ora - s.disco.visto < ASPETTA_LA_NOTTE) return '';
    if (!_dip.corrente()) return 'a batteria';
    // Senza una misura non si sa: il giro dopo, fra trenta secondi, ce l'ha.
    const occupato = () => { const c = _dip.carico(); return c === null || c > CPU_ALTRUI; };
    if (occupato()) return 'occupato';
    return esegui(cosa, { fermo: () => _dip.fermo(), basta: () => !_dip.corrente() || _dip.carico() > CPU_ALTRUI });
  }
  async function esegui(cosa, { fermo, basta = () => false, chiesto = false }) {
    const mio = attivo = { cosa, percento: 0, ferma: false, dopo: false };
    _dip.cambiata('disco');
    // Spegnerla, da qualunque pagina o a parole, ferma ciò che è partito: non aspetta il giro dopo.
    const spenta = async () => { const c = S().normalizza((await impostazioni()).salute); return !c.acceso || !c.spazio ? { tutto: !c.acceso } : null; };
    const guarda = setInterval(() => spenta().then((x) => { if (x) mio.ferma = true; }).catch(() => {}), 1000);
    try {
      return await mentreFermo((segnale) => FASI[cosa](segnale, { chiesto }), { fermo, basta: () => mio.ferma || basta() });
    } finally {
      clearInterval(guarda);
      attivo = null;
      const via = await spenta();
      if (via) await dimentica(await carica(), via);
      else if (mio.dopo && !mio.ferma) await riparti();
      _dip.cambiata('disco');
    }
  }
  // Chiesto dall'utente: va anche col computer in uso, e non si aspetta.
  const parti = (cosa, basta) => { esegui(cosa, { fermo: () => Infinity, basta, chiesto: true }).catch((e) => console.warn(`[Filo] salute, ${cosa} del disco:`, e?.message || e)); };
  // Ciò che l'utente ha chiesto mentre un altro giro era in corso.
  async function riparti() {
    const { disco } = await carica();
    if (disco.voluta && _dip.corrente()) parti('lettura', () => !_dip.corrente());
    else if (disco.cammino === 'chiesto') parti('mappa');
  }

  // ── La lettura ────────────────────────────────────────────────────────────
  async function cammino(segnale, { copie, chiesto }) {
    const s = await carica();
    const m = await ricorda();
    if (!m.st || m.st.fase === 'fatta' || m.st.copie !== copie || (chiesto && !m.st.chiesto)) m.st = D.nuovoStato({ copie, chiesto });
    const L = _dip.luoghi({ chiesto: m.st.chiesto });
    const disco = await _dip.disco();
    const usati = disco ? disco.totali - disco.liberi : 0;
    const avanza = setInterval(() => { const p = D.percento(m.st, usati); if (attivo && p !== attivo.percento) { attivo.percento = p; _dip.cambiata('disco'); } }, 1000);
    try {
      const o = { L, segnale, salva: scriviMemoria, ...(_dip.radici ? { radici: _dip.radici() } : {}) };
      if (m.st.fase === 'cammina' && !await D.cammina(m.st, o)) return null;
      if (m.st.fase === 'copie' && !await D.copie(m.st, o)) return null;
    } finally { clearInterval(avanza); await scriviMemoria(); }
    const st = m.st;
    const prima = m.mappa;
    Object.assign(m, { st: null, mappa: st.mappa, grossi: st.grossi });
    return { s, m, L, st, prima, liberi: disco ? disco.liberi : null, mancano: L.saltate.length > 0 };
  }
  const nuovaBase = (s, liberi) => { s.base = liberi == null ? s.base : { liberi, ts: _dip.adesso() }; s.calo = null; };

  async function lettura(segnale, { chiesto }) {
    const s0 = await carica();
    if (!s0.disco.dal) { s0.disco.dal = _dip.adesso(); await salva(); }
    const r = await cammino(segnale, { copie: true, chiesto });
    if (!r) return 'interrotta';
    const { s, m, L, st, liberi } = r;
    await racconta(r);
    m.doppi = {};
    for (const g of D.gruppi(st.insiemi)) {
      const chiave = `doppi:${sha(g.radici.join('\n'))}`;
      const t = aggiungi(s, { tipo: 'doppi', chiave, nome: `Copie in ${g.radici.map((p) => luogo(L, g, p) || 'la tua cartella personale').slice(0, 3).join(', ')}`, ...conti(g) });
      // Il messaggio già scritto dice le copie di adesso; una domanda lasciata che l'utente riammette ha ancora le sue.
      if (t) Object.assign(t, conti(g));
      m.doppi[chiave] = g;
    }
    await pesanti(s, m);
    s.disco = { visto: s.disco.visto, fatta: _dip.adesso(), dal: 0, mancano: r.mancano };
    nuovaBase(s, liberi);
    s.cerca = { dopo: 0, tentativi: 0 };
    await scriviMemoria();
    await salva('*');
    return (await ricerca(segnale)) || 'letto';
  }
  async function pesanti(s, m) {
    for (const g of m.grossi) {
      if (_dip.adesso() - Math.max(g.m, g.a) < FERMO_DA) continue;
      const ora = await D.pesaCartella(g.p);
      // Dove il sistema non segna le letture, la data d'uso resta quella in cui il file è arrivato: lì l'uso non si sa.
      if (ora) aggiungi(s, { tipo: g.k, chiave: `${g.k}:${g.p}`, percorso: g.p, peso: ora.peso, m: ora.m, usato: g.a - g.m > GIORNO ? g.a : 0, gestito: D.gestito(g.p) });
    }
  }
  // Solo i pesi: per dire chi è cresciuto, o per ripartire da ciò che c'è dopo una pulizia.
  async function mappa(segnale, { chiesto }) {
    const r = await cammino(segnale, { copie: false, chiesto });
    if (!r) return 'interrotta';
    const { s, m, liberi } = r;
    await racconta(r);
    s.disco.cammino = '';
    nuovaBase(s, liberi);
    await pesanti(s, m);
    s.cerca = s.cerca || { dopo: 0, tentativi: 0 };
    await scriviMemoria();
    await salva('*');
    return 'letto';
  }
  // Chi si è preso lo spazio dall'ultima volta, se c'è una domanda o un calo da spiegare: prima che i pesi nuovi
  // diventino quelli di partenza. Il calo è quello misurato; ciò che è cresciuto può essere di più, e si dice a parte.
  async function racconta({ s, m, L, prima, liberi }) {
    const perche = s.disco.cammino;
    const base = s.base;
    if (!['calo', 'chiesto'].includes(perche) || !prima || !base || liberi == null) return;
    const meno = base.liberi - liberi;
    if (meno < (perche === 'chiesto' ? GB : CALO)) {
      if (perche === 'chiesto') await scrivi(`Dal ${S().data(base.ts)}, l'ultima volta che ho misurato, lo spazio libero non è calato: ${S().peso(liberi)}.`, undefined);
      return;
    }
    // La cartella dell'utente, o quella che tiene tutti i programmi, non è un colpevole: quel pezzo resta da spiegare.
    const generica = (p) => dentro(p, L.casa) || L.programmi.some((b) => dentro(p, b));
    const voci = D.differenza(prima, m.mappa, { minimo: GB / 2 }).filter((x) => !generica(x.p)).slice(0, 12).map((x) => ({ percorso: x.p, peso: x.g, nome: D.zona(L, x.p) === 'programmi' ? nomeCache(x.p) || D.nomeProgramma(L, x.p) : '' }));
    supera(s, (t) => t.tipo === 'calo');
    const t = aggiungi(s, { tipo: 'calo', chiave: `calo:${base.ts}`, nome: 'spazio in meno', peso: meno, da: base.ts, voci });
    if (perche === 'chiesto' && t) await di(t);
  }
  function nomeCache(p) {
    const v = [['Chrome', /google[\\/ -]*chrome/i], ['Edge', /microsoft[\\/ -]*edge/i], ['Brave', /brave/i], ['Firefox', /firefox/i], ['Docker', /docker/i], ['Linux dentro Windows', /[\\/]LocalState([\\/]|$)/i]].find(([, re]) => re.test(p));
    return v ? v[0] : '';
  }

  // ── La ricerca libera ─────────────────────────────────────────────────────
  const utente = () => { try { return os.userInfo().username; } catch (_) { return ''; } };
  function spesa(s) {
    const mese = new Date(_dip.adesso()).toISOString().slice(0, 7);
    if (!s.spesa || s.spesa.mese !== mese) s.spesa = { mese, speso: 0 };
    return s.spesa;
  }
  // La stima si segna prima della chiamata: se Filo si chiude a metà, quella chiamata si è pagata lo stesso.
  async function chiedi(s, cfg, messages, segnale) {
    let costo = null;
    try { costo = await _dip.stima(globalThis.SN_FILO_CONTESTO.stimaToken(JSON.stringify(messages))); } catch (_) { /* senza listino vale il costo di un modello forte */ }
    if (!(costo > 0)) costo = R().COSTO_IGNOTO;
    const sp = spesa(s);
    if (!R().entroIlTetto(cfg, sp.speso, costo)) { s.cerca.tetto = true; return null; }
    sp.speso += costo;
    await salva();
    try {
      const r = await _dip.chiama({ messages, signal: segnale });
      if (r && r.usd > 0) sp.speso += r.usd - costo;
      return r;
    } catch (e) {
      if (!segnale.aborted && (require('../riflessione').CONFIG.has(e && e.code) || globalThis.SN_WALLET.isTettoRaggiunto(e))) sp.speso -= costo;
      throw e;
    }
  }
  async function ricerca(segnale) {
    const s = await carica();
    const m = await ricorda();
    const tutte = await impostazioni();
    const cfg = S().normalizza(tutte.salute);
    if (!s.cerca || segnale.aborted || !cfg.acceso || !cfg.spazio) return '';
    const fine = async (x) => { s.cerca = x; await scriviMemoria(); await salva('disco'); return ''; };
    if (!cfg.ricerca || !m.mappa || typeof _dip.chiama !== 'function' || globalThis.SN_LIVELLI_PRIVACY.regola(tutte).livello === 'sempre') return fine(null);
    const L = _dip.luoghi({});
    const programmi = await _dip.programmi().catch(() => []);
    const cache = await File.cartelleCache();
    const voci = D.vociProgrammi(m, L).filter((v) => !m.giudicati[v.p] && !cache.some((c) => dentro(c, v.p))).slice(0, VOCI_MAX)
      .map((v, i) => { const nome = D.nomeProgramma(L, v.p); return { id: `v${i + 1}`, p: v.p, nome, peso: v.d, file: v.n, tipi: v.t, m: v.m, installato: programmi.length ? S().combaciano(nome, programmi.map((x, n) => ({ id: String(n), nome: x.nome }))).length > 0 : null }; });
    if (!voci.length) return fine(null);
    s.cerca.tentativi = (s.cerca.tentativi || 0) + 1;
    s.cerca.tetto = false;
    const messages = T.messaggi(voci, { utente: utente(), adesso: _dip.adesso() });
    const giudizi = new Map();
    try {
      for (let giro = 1; giro <= T.GIRI; giro++) {
        const r = await chiedi(s, cfg, messages, segnale);
        if (!r) break;
        const letto = T.leggi(r.text, voci);
        for (const g of (letto && letto.voci) || []) giudizi.set(g.id, g);
        const guarda = letto && giro < T.GIRI ? letto.guarda.filter((id) => !giudizi.has(id)) : [];
        if (!guarda.length) break;
        messages.push({ role: 'assistant', content: r.text }, T.seguito(await Promise.all(guarda.map(async (id) => ({ id, ...await D.dentroLa(voci.find((v) => v.id === id).p) })))));
      }
    } catch (e) {
      if (segnale.aborted) { s.cerca.tentativi -= 1; await salva(); return ''; }
      console.warn('[Filo] salute, ricerca fermata:', e?.message || e);
    }
    for (const v of voci) { const g = giudizi.get(v.id); if (g) { m.giudicati[v.p] = g.giudizio; await accogli(s, L, v, g); } }
    // Al tetto si riprova da sé col mese nuovo; per un errore domani, e non all'infinito.
    const mancano = voci.some((v) => !giudizi.has(v.id));
    return fine(!mancano || (!s.cerca.tetto && s.cerca.tentativi >= TENTATIVI) ? null : { ...s.cerca, dopo: _dip.adesso() + GIORNO });
  }
  // Il giudizio è del modello; che si possa proporre di togliere lo decide il codice.
  async function accogli(s, L, v, g) {
    if (g.giudizio !== 'resto' && g.giudizio !== 'si_riscarica') return;
    const nome = g.programma || v.nome;
    const fermoDa = _dip.adesso() - v.m;
    if (!nome || S().protetto({ nome }) || S().protetto({ nome: v.nome })) return;
    if (g.giudizio === 'resto' && (v.installato || fermoDa < (v.installato === false ? 30 : 180) * GIORNO)) return;
    const ora = await D.pesaCartella(v.p);
    if (!ora) return;
    aggiungi(s, { tipo: 'resto', chiave: `resto:${v.p}`, nome, percorso: v.p, peso: ora.peso, m: ora.m, riscarica: g.giudizio === 'si_riscarica', solo: L.amministratore.some((b) => dentro(b, v.p)) });
  }
  const FASI = { lettura, mappa, ricerca };

  // ── Il controllo leggero ──────────────────────────────────────────────────
  /** Dopo una lettura veloce `l`: cosa è cambiato dall'ultima. Non costa niente. */
  async function leggero(l, cfg, { chiesto = false } = {}) {
    const s = await carica();
    const ora = _dip.adesso();
    const visti = s.visti || (s.visti = { avvii: null, programmi: {} });
    const accesi = new Set(l.avvii.map((v) => v.id));
    supera(s, (t) => (t.tipo === 'nuovo' || t.tipo === 'riacceso') && !accesi.has(t.avvio.id));
    await senzaFile(s);
    if (visti.avvii) {
      for (const v of l.avvii) {
        if (visti.avvii.includes(v.id) || !cfg.programmi || (v.mio && v.conosciuto === false) || v.ultimoUso || S().protetto(v) || s.riaccesi.includes(v.id)) continue;
        // Quello di tutti gli utenti lo cambia solo l'amministratore; uno avviato da un'attività pianificata nella pagina
        // di Windows non c'è, e se ne va col suo programma.
        aggiungi(s, { tipo: 'nuovo', chiave: `avvio:${v.id}`, nome: v.nome, avvio: v, maiAperto: v.ultimoUso === null, solo: v.mio ? '' : v.dove === 'pianificata' ? 'app' : 'avvio' });
      }
    }
    visti.avvii = [...new Set([...(visti.avvii || []), ...accesi])];
    programmi(s, l, cfg, ora);
    aggiornamenti(s, l, cfg, ora);
    if (cfg.password) await segreti(s, { chiesto });
    if (cfg.spazio) calo(s, l, ora);
    await salva('*');
  }
  function programmi(s, l, cfg, ora) {
    if (!(l.programmi || []).length) return;
    // Senza la versione nel nome: «Java 8 Update 391» che diventa 401 non è andato via e tornato.
    const chiave = (n) => S().piatto(n).replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
    const adesso = new Map(l.programmi.map((p) => [chiave(p.nome), p.nome]));
    const visti = s.visti.programmi;
    // Via davvero solo se manca per due controlli interi di fila: una parte che il sistema non ha saputo leggere non è una
    // disinstallazione di massa.
    if (!(l.mancano || []).some((x) => x === 'programmi' || x === 'negozio')) {
      for (const [k, v] of Object.entries(visti)) if (!adesso.has(k) && !v.via) { if (v.manca) v.via = v.manca; else v.manca = ora; }
    }
    for (const [k, nome] of adesso) {
      const v = visti[k];
      if (v && v.via && cfg.programmi) aggiungi(s, { tipo: 'tornato', chiave: `programma:${k}`, nome, da: v.via });
      visti[k] = { via: 0 };
    }
    supera(s, (t) => t.tipo === 'tornato' && !adesso.has(t.chiave.slice('programma:'.length)));
  }
  function aggiornamenti(s, l, cfg, ora) {
    const a = l.aggiornamenti;
    if (!a) return;
    const per = new Map();
    for (const f of a.falliti || []) if (f.kb && !f.riuscito) per.set(f.kb, [...(per.get(f.kb) || []), f]);
    // Windows ci riprova ogni pochi giorni: uno che non prova più da due settimane l'ha sostituito con uno nuovo.
    const fermi = [...per].map(([kb, l2]) => ({ kb, da: Math.min(...l2.map((x) => x.quando)), prova: Math.max(...l2.map((x) => x.quando)), codice: l2[0].codice })).filter((x) => ora - x.da > AGGIORNAMENTO_FERMO && ora - x.prova < 2 * AGGIORNAMENTO_FERMO);
    supera(s, (t) => t.tipo === 'aggiornamento' && !fermi.some((x) => t.chiave === `aggiornamento:${x.kb}`));
    if (fermi.length && cfg.aggiornamenti) aggiungi(s, { tipo: 'aggiornamento', chiave: `aggiornamento:${fermi[0].kb}`, nome: fermi[0].kb, da: fermi[0].da, codice: fermi[0].codice, spazio: S().fermiPerSpazio(l) });
  }
  async function segreti(s, { chiesto }) {
    const L = _dip.luoghi({ chiesto });
    const ci = await D.segretiIn(_dip.radici ? { ...L, esposti: L.esposti.filter((e) => _dip.radici().some((r) => dentro(r, e))) } : L);
    const dove = (p) => (D.sincronizzata(p) ? 'In una cartella che si sincronizza' : /[\\/](desktop|scrivania)[\\/]/i.test(p) ? 'Sulla scrivania' : /[\\/](downloads|scaricati)[\\/]/i.test(p) ? 'Negli scaricati' : 'Nei documenti');
    for (const { p, k } of ci) aggiungi(s, { tipo: 'segreto', chiave: `segreto:${p}`, percorso: p, k, dove: dove(p) });
  }
  // Un calo visto una volta può essere un aggiornamento a metà: si dice se c'è ancora il giorno dopo, o se il posto finisce.
  function calo(s, l, ora) {
    if (!l.disco || !s.disco.fatta) return;
    // Il confronto parte sempre dal giorno in cui si sono pesate le cartelle. Se si libera molto posto si ripesano: col
    // solo numero nuovo, il calo e i pesi partirebbero da due giorni diversi.
    if (!s.base || l.disco.liberi - s.base.liberi >= CALO) { s.calo = null; s.disco.cammino = s.disco.cammino || 'pesi'; return; }
    if (s.base.liberi - l.disco.liberi < CALO) { s.calo = null; return; }
    if (S().stretto(l.disco) || (s.calo && ora - s.calo > 20 * 60 * MINUTO)) s.disco.cammino = s.disco.cammino || 'calo';
    else if (!s.calo) s.calo = ora;
  }
  // Un avvio spento da Filo che riparte: o l'ha riacceso l'utente, o il programma. Si chiede una volta.
  function riacceso(s, v, da, cfg) {
    if (cfg.programmi) aggiungi(s, { tipo: 'riacceso', chiave: `avvio:${v.id}`, nome: v.nome, avvio: v, da });
  }

  // ── A richiesta ───────────────────────────────────────────────────────────
  // «Guarda adesso»: il piano, e anche ciò che il controllo leggero guarda da solo.
  async function guardaAdesso() {
    const l = await leggiComputer({ chiesto: true });
    const r = await proponi({ chiesto: true, lettura: l });
    await leggero(l, S().normalizza((await impostazioni()).salute), { chiesto: true });
    return { ...r, domande: (await inAttesa()).length };
  }
  // Chiesta dall'utente va anche col computer in uso. A batteria aspetta la corrente.
  async function comincia() {
    const s = await carica();
    const cfg = S().normalizza((await impostazioni()).salute);
    if (!cfg.acceso || !cfg.spazio) return no('la lettura del disco è spenta: si riaccende in Preferenze, «Salute del computer»');
    s.disco.visto = s.disco.visto || _dip.adesso();
    s.disco.voluta = true;
    if (attivo) attivo.dopo = true;
    await salva('disco');
    if (!_dip.corrente()) return { ok: true, aspetta: true };
    if (!attivo) parti('lettura', () => !_dip.corrente());
    return { ok: true };
  }
  async function ferma() {
    const s = await carica();
    s.disco.voluta = false;
    if (attivo) attivo.ferma = true;
    await salva('disco');
    return { ok: true };
  }
  /** «Chi si è preso lo spazio?»: parte subito, e la risposta arriva in un messaggio. */
  async function chiHaPreso() {
    const s = await carica();
    const m = await ricorda();
    if (!m.mappa || !s.base) return { esito: attivo ? 'prima lettura' : 'mai misurato' };
    // Chiesto a lettura in corso: la risposta la dà quella, prima di tenere i pesi nuovi, o il giro subito dopo.
    s.disco.cammino = 'chiesto';
    if (attivo) attivo.dopo = true;
    await salva();
    if (attivo) return { esito: 'occupato' };
    parti('mappa');
    return { esito: 'guarda', da: s.base.ts };
  }
  /** La prossima cosa trovata, subito: l'ha chiesto l'utente. Senza dire di cosa, prima ciò che occupa spazio. */
  async function dimmi({ argomento = '', tipo = '' } = {}) {
    const s = await carica();
    if (argomento === 'password') await segreti(s, { chiesto: true });
    await senzaFile(s);
    const stretto = S().stretto(await _dip.disco());
    const vale = (stato) => s.trovati.filter((x) => x.stato === stato && (!tipo || x.tipo === tipo));
    const scegli = (l) => (argomento || tipo ? null : T.prossimo(l, { argomento: 'spazio', stretto })) || T.prossimo(l, { argomento, stretto });
    const t = scegli(vale('attesa')) || scegli(vale('detto'));
    const altre = vale('attesa').filter((x) => x !== t && (!argomento || T.ARGOMENTO[x.tipo] === argomento)).length;
    await salva('*');
    if (t) di(t).catch((e) => console.warn('[Filo] salute, messaggio non scritto:', e?.message || e));
    return { trovata: !!t, altre, lettura: await stato() };
  }

  // ── Le risposte ───────────────────────────────────────────────────────────
  const trova = async (id) => (await carica()).trovati.find((t) => t.id === id) || null;
  const esportato = async (id) => { const t = await trova(id); return !!t && t.tipo === 'segreto' && t.k === 'esportato'; };
  /** L'ultima cosa detta che aspetta una risposta, per chi la dà scrivendo. */
  const ultima = async () => (await carica()).trovati.filter((t) => t.stato === 'detto').sort((a, b) => b.detto - a.detto)[0] || null;
  async function rispondi(id, risposta, { voce = '' } = {}) {
    const s = await carica();
    const t = await trova(id);
    const fa = t && Object.hasOwn(RISPOSTE, risposta) ? RISPOSTE[risposta] : null;
    if (!fa) return no('questa domanda non c\'è più');
    const offerta = T.pulsanti(t).some((b) => b.risposta === risposta) || (risposta === 'mai' || (risposta === 'tieni' && t.tipo === 'doppi' && APERTI.includes(t.stato)));
    if (!offerta) return no('questa domanda non c\'è più');
    if (risposta !== 'mai' && await scaduta(t)) return no('sono passati i giorni in cui lo tenevo da parte, e non c\'è più');
    const r = await fa(s, t, voce);
    await salva(t.id);
    return r;
  }
  const CAUSE = { in_uso: 'è aperto in un altro programma: chiudilo e riprova', aperto: 'il programma è aperto: chiudilo e riprova', permesso: 'il computer non me lo lascia toccare', cambiato: 'nel frattempo è cambiato, e lo lascio' };
  const guardaci = (argomento, si) => require('../../shim/storage').runNormale(() => globalThis.SN_STORAGE.updateSettings({ salute: { [argomento]: si } }));
  // Dopo i 30 giorni non c'è più niente da rimettere né da eliminare.
  const scaduta = async (t) => t.stato === 'tolto' && !(await File.custoditi(_dip.cartella())).some((c) => c.id === t.custodia);
  const RISPOSTE = {
    async togli(s, t) {
      if (inLavoro()) return no('sto ancora finendo un altro lavoro sul computer');
      const m = await ricorda();
      const g = m.doppi[t.chiave];
      if (t.tipo === 'doppi' && !g) { t.stato = 'superato'; return no(CAUSE.cambiato); }
      if (t.tipo === 'resto') {
        // Aperto, riscriverebbe i suoi file mentre se ne vanno.
        const mio = S().piatto(t.nome).split(' ')[0];
        if (mio.length > 2 && (await _dip.processi()).some((p) => S().piatto(File.nomeProcesso(p)).includes(mio))) return no(CAUSE.aperto);
      }
      const v = t.tipo === 'doppi' ? { tipo: 'doppi', insiemi: D.scelta(g) } : { tipo: t.tipo, percorso: t.percorso, nome: path.basename(t.percorso), programma: t.nome || '', peso: t.peso, m: t.m };
      const r = await _dip.togli(v, { dir: _dip.cartella(), processi: [], programmi: [], adesso: _dip.adesso() });
      if (!r.ok && (r.causa || 'cambiato') === 'cambiato') {
        // La domanda non è più vera: si chiude, o resta con le copie che ci sono ancora.
        if (t.tipo === 'doppi') await senzaFile(s); else t.stato = 'superato';
        return no(APERTI.includes(t.stato) ? 'una copia nel frattempo è cambiata: ora la domanda dice quelle che restano' : CAUSE.cambiato);
      }
      if (!r.ok) return no(CAUSE[r.causa] || CAUSE.permesso);
      Object.assign(t, { stato: 'tolto', custodia: r.custodia, tolti: r.peso, restate: r.lasciati || 0, scade: _dip.adesso() + S().GIORNI_CUSTODIA * GIORNO });
      pulito(s);
      return { ok: true };
    },
    async elimina(_s, t) {
      const r = await File.eliminaSubito(_dip.cartella(), t.custodia);
      if (!r.ok) return no(CAUSE[r.causa] || CAUSE.permesso);
      Object.assign(t, { stato: 'eliminato', tornate: r.tornati || 0, custodia: '' });
      return { ok: true };
    },
    async spegni(s, t) {
      const r = await spegni(t.avvio, s);
      if (!r.ok) return no(CAUSE[r.causa] || CAUSE.permesso);
      t.stato = 'spento';
      return { ok: true };
    },
    async annulla(s, t) {
      if (t.stato === 'spento') { if (s.spenti[t.avvio.id] && !await riaccendi(s.spenti[t.avvio.id])) return no(CAUSE.permesso); } else if (t.stato === 'tolto') {
        const r = await File.rimetti(_dip.cartella(), t.custodia);
        if (!r.ok) return no('non mi è riuscito rimetterlo: la cartella di prima non si lascia scrivere');
        if (r.percorso && t.percorso) t.percorso = r.percorso;
        t.custodia = '';
      } else {
        s.daNonToccare = s.daNonToccare.filter((x) => x.chiave !== t.chiave);
        if (t.mai) {
          await guardaci(t.mai, true);
          t.mai = '';
          // Spento lo spazio, l'indice del disco se n'era andato: della domanda non c'è più di che parlare.
          if (t.tipo === 'doppi' && !(await ricorda()).doppi[t.chiave]) { t.stato = 'superato'; return { ok: true, testo: 'Torno a guardarci. Le copie le cerco di nuovo alla prossima lettura del disco.' }; }
        }
      }
      t.stato = 'detto';
      return { ok: true };
    },
    async lascia(s, t) {
      t.stato = 'lasciato';
      if (!s.daNonToccare.some((x) => x.chiave === t.chiave)) s.daNonToccare.push({ nome: nomeDi(t), ts: _dip.adesso(), chiave: t.chiave });
      return { ok: true };
    },
    async mai(_s, t) {
      await guardaci(T.ARGOMENTO[t.tipo], false);
      if (APERTI.includes(t.stato)) Object.assign(t, { stato: 'lasciato', mai: T.ARGOMENTO[t.tipo] });
      return { ok: true };
    },
    async tieni(_s, t, voce) {
      const g = (await ricorda()).doppi[t.chiave];
      const n = Number(String(voce).slice(1));
      const una = g && String(voce)[0] === 'f' ? D.copieDi(g)[n] : null;
      const r = una ? una.f.r : g && g.radici[n];
      if (!r) return no('questa copia non c\'è più');
      if (una) una.s.tieni = una.f.p; else for (const x of g.insiemi) x.tieni = '';
      if (!una || g.insiemi.length === 1) g.tieni = r;
      await scriviMemoria();
      return { ok: true };
    },
    spazio: async (_s, t) => { const r = await proponi({ chiesto: true, richiesti: t.peso }); t.stato = 'fatto'; return { ok: true, testo: r.piano ? '' : r.testo || '' }; },
    aggiornamenti: async () => { await _dip.apri('ms-settings:windowsupdate'); return { ok: true }; },
    avvio: async () => { await _dip.apri('ms-settings:startupapps'); return { ok: true }; },
    app: async (_s, t) => { await _dip.apri('ms-settings:appsfeatures'); t.stato = 'fatto'; return { ok: true }; },
    password: async () => { _dip.apriPagina('accessi'); return { ok: true }; },
    importa: async (_s, t) => { _dip.apriPagina(`importa=${t.id}`); return { ok: true }; },
    async mostra(_s, t) {
      if (!await esiste(t.percorso)) return no('non c\'è più');
      _dip.mostra(t.percorso);
      return { ok: true };
    },
  };
  /** Dopo una pulizia i pesi di prima non valgono più: se no ciò che ricresce sembrerebbe lo stesso. */
  function pulito(s) { if (s.disco.fatta && !s.disco.cammino) s.disco.cammino = 'pesi'; }
  // Tolta dalle cose da non toccare, Filo può riparlarne.
  function riammessa(s, chiavi) { for (const t of s.trovati) if (chiavi.includes(t.chiave) && t.stato === 'lasciato') t.stato = 'attesa'; }

  // ── Cosa vedono le pagine ─────────────────────────────────────────────────
  const breve = (L, p) => (dentro(L.casa, p) && p !== L.casa ? path.relative(L.casa, p) : p);
  // La cartella di una copia come la riconosce l'utente: il nome, o la strada se un'altra si chiama uguale. '' è la sua
  // cartella personale, che porta il suo nome.
  function luogo(L, g, r) {
    const nome = (x) => path.basename(g.nomi[x]) || g.nomi[x];
    if (g.nomi[r] === L.casa) return '';
    return g.radici.some((x) => x !== r && nome(x) === nome(r)) ? breve(L, g.nomi[r]) : nome(r);
  }
  const corto = (n) => (n.length > 44 ? `${n.slice(0, 26)}…${n.slice(-16)}` : n);
  const SPARISCE = 'si sincronizza: se la tolgo sparisce anche dagli altri dispositivi';
  // Quale copia resta e dove stanno le altre, per il pulsante e per la conferma.
  function chiResta(L, g) {
    const copie = D.copieDi(g);
    const [una] = g.insiemi.length === 1 ? copie.filter((x) => x.resta) : [];
    const altre = g.radici.filter((r) => copie.some((x) => x.f.r === r && !x.resta)).map((r) => luogo(L, g, r) || 'la tua cartella personale');
    const via = `${g.radici.length > 1 && altre.length < 4 ? `, in ${altre.map((x) => `«${x}»`).join(' e ')},` : ''}`;
    const avviso = copie.some((x) => !x.resta && D.sincronizzata(x.f.p)) ? 'Una delle altre si sincronizza: sparisce anche dagli altri dispositivi.' : '';
    if (una && copie.filter((x) => path.dirname(x.f.p) === path.dirname(una.f.p)).length > 1) return { tieni: `solo «${corto(path.basename(una.f.p))}»`, resta: `«${path.basename(una.f.p)}»`, via, avviso };
    if (g.radici.length < 2) return { tieni: '', resta: '', via: '', avviso };
    const dove = luogo(L, g, g.tieni);
    const quella = dove ? `quella in «${dove}»` : 'quella nella tua cartella personale';
    return { tieni: `solo ${quella}`, resta: quella, via, avviso };
  }
  function righeCopie(L, g, aperta, r) {
    const giorno = (ts) => `dal ${new Date(ts).toLocaleDateString('it-IT')}`;
    const dice = (...x) => x.filter(Boolean).join(' · ');
    const copie = D.copieDi(g);
    if (g.radici.length > 1 && g.insiemi.length > 1) {
      return g.radici.map((p, i) => {
        const miei = copie.filter((x) => x.f.r === p);
        const resta = p === g.tieni;
        return r({
          id: `r${i}`, nome: g.nomi[p] === L.casa ? 'La tua cartella personale' : breve(L, g.nomi[p]), peso: miei.reduce((n, x) => n + x.s.d, 0), menu: aperta && !resta ? 'tieni' : '',
          motivo: dice(resta ? 'questa resta' : '', `${path.basename(miei[0].f.p)}${miei.length > 1 ? ` e altri ${miei.length - 1}` : ''}`, giorno(miei.reduce((m, x) => Math.min(m, x.f.m), Infinity)), !resta && D.sincronizzata(p) ? SPARISCE : ''),
        });
      });
    }
    const righe = copie.slice(0, 40).map(({ f, s, resta }, i) => r({
      id: `f${i}`, nome: path.basename(f.p), peso: s.d, menu: aperta && !resta ? 'tieni' : '',
      motivo: dice(resta ? 'questa resta' : '', path.dirname(f.p) === L.casa ? 'nella tua cartella personale' : `in ${breve(L, path.dirname(f.p))}`, giorno(f.m), !resta && D.sincronizzata(f.p) ? SPARISCE : ''),
    }));
    if (copie.length > 40) righe.push(r({ id: 'altri', menu: 'muta', nome: `e altri ${copie.length - 40}` }));
    return righe;
  }
  async function vista(id) {
    const trovata = await trova(id);
    if (!trovata) return null;
    const t = await scaduta(trovata) ? { ...trovata, stato: 'eliminato' } : trovata;
    const L = _dip.luoghi({ chiesto: true });
    const g = t.tipo === 'doppi' ? (await ricorda()).doppi[t.chiave] : null;
    const aperta = APERTI.includes(t.stato);
    const r = (x) => ({ tipo: t.tipo, peso: null, motivo: '', menu: '', ...x });
    const resta = g ? chiResta(L, g) : {};
    let righe = [];
    if (g) righe = righeCopie(L, g, aperta, r);
    else if (t.tipo === 'calo') {
      const ignoti = t.peso - t.voci.reduce((n, v) => n + v.peso, 0);
      righe = t.voci.map((v, i) => r({ id: `c${i}`, nome: v.nome || breve(L, v.percorso), motivo: v.nome ? breve(L, v.percorso) : '', peso: v.peso }));
      if (ignoti > GB / 2) righe.push(r({ id: 'ignoti', menu: 'muta', nome: 'Non so dire chi', peso: ignoti }));
    } else if (t.avvio) righe = [r({ id: 'v', tipo: 'avvio', nome: t.nome, motivo: t.avvio.editore ? `di ${t.avvio.editore}` : 'non dice chi l\'ha fatto' })];
    else if (t.percorso) righe = [r({ id: 'v', nome: path.basename(t.percorso), motivo: `in ${breve(L, path.dirname(t.percorso))}`, peso: t.peso == null ? null : t.peso })];
    else righe = [r({ id: 'v', tipo: 'avvio', nome: t.nome, motivo: t.codice ? `codice ${t.codice}` : '' })];
    return {
      id, tipo: 'trovato', stato: t.stato, testo: T.testo(t, { adesso: t.detto || _dip.adesso() }), righe, perche: T.PERCHE[t.tipo], nota: T.nota(t),
      pulsanti: T.pulsanti(t, resta), argomento: S().ARGOMENTI[T.ARGOMENTO[t.tipo]],
      resta: [resta.resta ? `Resta ${resta.resta}.` : '', resta.avviso].filter(Boolean).join(' '),
    };
  }
  async function dove(id, voce) {
    const t = await trova(id);
    if (!t) return '';
    if (t.tipo === 'calo') return (t.voci[Number(String(voce).slice(1))] || {}).percorso || '';
    if (t.tipo !== 'doppi') return t.percorso || '';
    const g = (await ricorda()).doppi[t.chiave];
    if (!g) return '';
    const n = Number(String(voce).slice(1));
    if (String(voce)[0] === 'r') return g.nomi[g.radici[n]] || '';
    const x = D.copieDi(g)[n];
    return x ? x.f.p : '';
  }
  /** A che punto è la lettura lunga. */
  async function stato() {
    const s = await carica();
    return {
      stato: attivo && attivo.cosa === 'lettura' ? 'lavora' : s.disco.dal ? 'a metà' : s.disco.fatta ? 'fatta' : 'mai',
      percento: attivo ? attivo.percento : 0, quando: s.disco.fatta || null, mancano: !!s.disco.mancano, tetto: !!(s.cerca && s.cerca.tetto),
      aspetta: !attivo && !!s.disco.voluta,
    };
  }
  async function inAttesa() {
    return Promise.all((await carica()).trovati.filter((t) => APERTI.includes(t.stato)).map((t) => vista(t.id)));
  }

  return {
    parla, lavora, leggero, guardaAdesso, esportato, riacceso, comincia, ferma, chiHaPreso, dimmi, rispondi, trova, ultima, vista, dove, stato, inAttesa, dimentica, pulito, riammessa, buttato, PRESENTE_S, _azzera() { memoria = null; attivo = null; },
  };
};
