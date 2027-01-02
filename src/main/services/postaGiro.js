// Il giro della posta in sottofondo (#535): si accorge delle mail nuove dalla scheda Gmail, le legge nella copia invisibile
// (postaCopia.js), dà ogni mail a un compito col perimetro fisso di src/shared/postaCompito.js e scrive la memoria.
// Cosa ne vede l'utente è in postaAvvisi.js. Regole: patterns/la-posta-letta-in-sottofondo-propone-e-non-fa.md.

'use strict';

const Archivio = require('./postaArchivio');
const Copia = require('./postaCopia');
const Gmail = require('./postaGmail');
const Schede = require('./schedeAperte');
const { variabileDiProva } = require('../variabiliDiProva');

const C = () => globalThis.SN_POSTA_COMPITO;
const M = () => globalThis.SN_POSTA_MEMORIA;
const N = () => globalThis.SN_POSTA_NOTIFICHE;
const Coda = () => globalThis.SN_POSTA_CODA;
const Tools = () => globalThis.SN_ACTION_TOOLS;

const GIORNO = 86400e3;
const MINUTO = 60e3;
const PRIMI_GIORNI = 7;
const GIORNI_MAX = 60;
const LOTTO = 200;
const GIRI_MODELLO = 8;
const ATTESE = { crediti: 180, config: 60, rete: 5 };

// `chiama` lo dà chiamateModello.js; il resto lo sostituiscono le prove.
const _dip = {
  chiama: null,
  esegui: (action, opzioni) => require('./autonomiaFonti').executeFiloAction(action, opzioni),
  adesso: () => Date.now(),
  copia: Copia,
  attendi: undefined,
};
function imposta(d) { Object.assign(_dip, d || {}); }

const breve = (s, n = 300) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const id = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

// ── Se si può ───────────────────────────────────────────────────────────────
async function config() {
  const s = await require('./impostazioniEffettive').getEffectiveSettings();
  const p = s.posta || {};
  return { settings: s, acceso: p.sottofondo !== false, parallelo: p.parallelo };
}
async function siPuo() {
  if (typeof _dip.chiama !== 'function' || !(await Schede.abilitata())) return null;
  const c = await config();
  const K = globalThis.SN_CONST;
  return c.acceso && !K.whyCannotServe(c.settings, [K.funzioneDelModello(c.settings, K.ACTIONS.POSTA_GIRO)]) ? c : null;
}

// ── Un compito per mail ─────────────────────────────────────────────────────
function traduci(e) {
  if (e && (e.ferma || e.troppe)) return e;
  const W = globalThis.SN_WALLET;
  const code = e && e.code;
  const status = Number(e && e.status) || 0;
  const detto = String((e && e.message) || '');
  // Ciò che non dipende dalla mail ferma il giro: con la mail dopo il servizio risponderebbe uguale.
  const tetto = W.tettoDetto(e);
  if (tetto) return Copia.fermo(tetto, ATTESE.crediti);
  if (W.keyRefusalOf(e)) return Copia.fermo('il servizio AI non accetta la tua chiave: controllala nella pagina Uso', ATTESE.config);
  const rifiuto = globalThis.SN_CHAT_ERRORS.rifiutoDelFornitore(status, detto);
  if (rifiuto === 'CREDITO_FORNITORE') return Copia.fermo('chi fa girare il modello della posta ha finito il credito: aspetta, o cambialo in Preferenze, Modelli', ATTESE.crediti);
  // Questi errori portano già la frase per l'utente: il limite mensile, la chiave che manca, il modello che manca.
  if (require('./riflessione').CONFIG.has(code)) return Copia.fermo(breve(detto, 290).replace(/\.$/, ''), ATTESE.config);
  if (status === 404 || rifiuto === 'PARAMETRO_RIFIUTATO' || /not a valid model/i.test(detto)) return Copia.fermo('il modello scelto per la posta non si può usare: cambialo in Preferenze, Modelli', ATTESE.config);
  if (status === 429 || code === 429) return Object.assign(new Error('troppe richieste insieme'), { troppe: true });
  if (status === 408 || status >= 500) return Object.assign(Copia.fermo('il servizio AI in questo momento non risponde', ATTESE.rete), { servizio: true });
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|fetch failed|ERR_INTERNET|ERR_NAME/i.test(detto)) return Copia.fermo('manca la rete', ATTESE.rete);
  return e instanceof Error && e.umano ? e : Object.assign(new Error('Filo non è riuscito a capirla'), { causa: e });
}

// La mail come la vedrebbe la chat: così le porte (segreti che escono) la trattano allo stesso modo.
const comeLetta = (m, oggetto) => ({ type: 'POSTA_LEGGI', _executed: true, _output: { ok: true, vista: 'conversazione', oggetto, messaggi: [m] } });

async function strumentoDi(t, stato) {
  const [a] = Tools().toolCallsToActions([t]);
  if (!a) return 'Errore: strumento sconosciuto.';
  if (a._argsError) return `Errore: ${a._argsError}.`;
  const comune = { via: 'posta', origine: 'automazione', ricorrente: true, contesto: stato.contesto, parole: '' };
  if (C().LETTURE.includes(a.type)) {
    const res = await _dip.esegui(a, comune);
    if (!res || res.needsConfirm || res.no) return 'Da qui non si può leggere: vai avanti senza.';
    const fatta = { ...a, _output: res.output, _executed: !!res.executed };
    stato.contesto.push(fatta);
    return require('./osservazioniPerModello').observationsForPrompt([fatta]) || 'Niente trovato.';
  }
  if (!C().PROPONIBILI.includes(a.type)) return 'Da qui questa cosa non si può fare né proporre.';
  const { azione, errore } = Tools().allaLettera(a);
  if (errore) return `Errore: ${errore}.`;
  delete azione._callId;
  // «La mail aperta» qui non c'è: quando l'utente dirà sì, la discussione si ritrova dal suo oggetto.
  if (azione.type === 'POSTA_BOZZA' && azione.rispondi) azione.rispondi = stato.oggetto || stato.mail.indirizzo;
  // `soloConferma`: si guardano le porte e si costruisce la domanda, ma a nessun livello di autonomia si esegue.
  const res = await _dip.esegui({ ...azione }, { ...comune, soloConferma: true });
  if (res && (res.no || (res.output && res.output.blocked))) {
    stato.fermata = true;
    return 'Fermata: farebbe uscire un codice, una password o altro che non deve uscire. Non proporla in un\'altra forma; l\'utente lo saprà.';
  }
  if (res && (res.error || (res.output && res.output.error))) return `Errore: ${breve(res.error || res.output.error)}.`;
  stato.proposte.push({ id: id('p'), testo: C().testoProposta(azione), azione, stato: 'attesa', ...(res && res.needsConfirm === 3 ? { digita: true } : {}), ...(res && res.conto ? { conto: res.conto } : {}) });
  return 'Proposta all\'utente: decide lui.';
}

function argomenti(t) {
  if (t.arguments && typeof t.arguments === 'object') return t.arguments;
  try { const o = JSON.parse(t.arguments || '{}'); return o && typeof o === 'object' ? o : null; } catch (_) { return null; }
}

// Il modello ha l'ordine di non ricopiare i codici; qui è garantito, perché la memoria finisce nella chat e nel backup.
// I valori sono quelli che le porte riconoscono nella mail: nel riassunto un codice perde la frase che lo diceva segreto.
function copri(t, segreti) {
  const G = globalThis.SN_GUARDIANO_STATICO;
  let out = String(t || '');
  for (const { valore } of [...segreti, ...G.segretiNelTesto(out)]) {
    const forma = [...String(valore).replace(/[\s.-]/g, '')].map((c) => c.replace(/[\\^$*+?()[\]{}|/]/g, '\\$&')).join('[\\s.-]*');
    if (forma) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${forma}(?![\\p{L}\\p{N}])`, 'giu'), '•••');
  }
  return G.controlla(out).blocca ? 'Contiene un codice o una password: qui non li tengo.' : out;
}

// Una mail, un compito. Torna la voce da registrare; se il modello non la scrive, è una mail non letta.
async function compito(m, oggetto) {
  const stato = { mail: m, oggetto, contesto: [comeLetta(m, oggetto)], proposte: [], voce: null, avviso: null, fermata: false };
  const tools = C().strumenti();
  const messages = C().messaggi(m, { oggetto, adesso: new Date(_dip.adesso()).toLocaleString('it-IT', { dateStyle: 'full', timeStyle: 'short' }) });
  let sollecitato = false;
  for (let n = 0; n < GIRI_MODELLO; n++) {
    const r = await _dip.chiama({ messages, tools });
    const toolCalls = (r.toolCalls || []).map((c, i) => ({ ...c, id: c.id || `p${n}_${i}` }));
    if (!toolCalls.length) {
      if (stato.voce || sollecitato) break;
      sollecitato = true;
      messages.push(Tools().assistantMessage({ text: r.text || '…', toolCalls: [], reasoningDetails: r.reasoningDetails }), { role: 'user', content: C().SOLLECITO });
      continue;
    }
    messages.push(Tools().assistantMessage({ text: r.text, toolCalls, reasoningDetails: r.reasoningDetails }));
    let serveAltro = false;
    for (const t of toolCalls) {
      let risposta = 'Fatto.';
      if (t.name === 'posta_letta' || t.name === 'avvisa') {
        const a = argomenti(t);
        if (!a || !breve(t.name === 'avvisa' ? a.cosa : a.riassunto)) risposta = 'Errore: argomenti mancanti o non leggibili.';
        else if (t.name === 'avvisa') stato.avviso = a;
        else stato.voce = a;
      } else risposta = await strumentoDi(t, stato);
      if (risposta.startsWith('Errore') || C().LETTURE.includes((Tools().toolCallsToActions([t])[0] || {}).type)) serveAltro = true;
      messages.push(Tools().toolMessage(t.id, risposta));
    }
    if (stato.voce && !serveAltro) break;
  }
  if (!stato.voce) throw Object.assign(new Error('Filo non è riuscito a riassumerla'), { umano: true });
  return stato;
}

function senzaSegreti(v, segreti) {
  return { ...v, oggetto: copri(v.oggetto, segreti), riassunto: copri(v.riassunto, segreti), fatti: v.fatti.map((f) => ({ ...f, testo: copri(f.testo, segreti) })) };
}

// Dalla risposta del compito all'avviso che si vede, o null. Il guardiano fisso guarda tutto il testo prima.
async function avvisoDa(stato, voce, classi) {
  const chi = M().chi(voce);
  let dato = stato.avviso;
  if (stato.fermata) {
    stato.proposte = [];
    dato = {
      cosa: `Una mail di ${chi} chiede di mandare fuori un codice, una password o altri dati riservati. Non l'ho fatto.`,
      serve: 'Se non te l\'aspettavi è probabilmente una truffa: non rispondere e non mandare niente.', classe: 'sicurezza',
    };
  } else if (!dato && stato.proposte.length) dato = { cosa: voce.riassunto || `C'è una mail di ${chi}`, serve: '', classe: 'altro' };
  const p = dato && N().proposta(voce, dato);
  if (!p || N().zitta(classi, p.classe)) return null;
  let segreti = [];
  try { segreti = await require('./porteUscita').segretiCustoditi(); } catch (_) {}
  const g = N().controlla(p, { segreti, proposte: stato.proposte.map((x) => x.testo) });
  if (g.blocca) {
    stato.proposte = [];
    return { cosa: `C'è una mail di ${chi} da guardare. L'avviso l'ho fermato: ${g.motivo}.`, serve: '', classe: p.classe, stato: 'attesa' };
  }
  return { cosa: p.cosa, serve: p.serve, classe: p.classe, stato: 'attesa' };
}

// Gli avvisi rimasti lì, o con la data passata, escono dalla home e contano come ignorati. Un passaggio alla volta:
// contarne uno due volte zittirebbe un tipo di avviso per errore.
let scadendo = null;
function scadi() {
  scadendo = scadendo || (async () => {
    const ora = _dip.adesso();
    for (const r of (await Archivio.voci()).filter((v) => N().scaduto(v, ora))) await segnaAvviso(r, 'scaduto', 'ignorata');
  })().finally(() => { scadendo = null; });
  return scadendo;
}
// Ogni avviso conta una volta: aperto o eseguito vale seguito anche se poi l'utente lo chiude.
async function segnaAvviso(r, stato, esito) {
  const conta = esito && !r.avviso.seguito;
  await Archivio.aggiorna(r.id, { avviso: { ...r.avviso, stato, ...(esito === 'seguita' ? { seguito: true } : {}) } });
  if (conta) await Archivio.cambiaStato((s) => ({ classi: N().registra(s.classi, r.avviso.classe, esito) }));
  if (esito !== 'ignorata') return;
  // Le domande rimaste lì: «Annulla» fa in tempo a riaverle prima che i contatori le dicano senza risposta.
  for (const p of r.proposte || []) {
    if (p.stato === 'attesa' && p.conto) require('./handlersComuni').contaSe('confermaChiesta', p.id, p.conto.tipo, p.conto.info, p.conto.seguito);
  }
}

async function leggiUna(m, oggetto, { vecchia = false } = {}) {
  const mail = { id: Archivio.idMail({ codice: m.id, indirizzo: m.indirizzo || m.mittente, data: m.data, oggetto }), da: { indirizzo: m.indirizzo, nome: m.mittente }, data: M().dataGmail(m.data, _dip.adesso()), oggetto };
  if (await Archivio.conosce(mail.id)) return;
  const stato = await compito(m, oggetto);
  const segreti = globalThis.SN_GUARDIANO_STATICO.segretiNelTesto(`${oggetto || ''}\n${m.testo || ''}`);
  const voce = senzaSegreti(M().voce(mail, stato.voce, _dip.adesso()), segreti);
  if (stato.avviso) stato.avviso = { ...stato.avviso, cosa: copri(stato.avviso.cosa, segreti), serve: copri(stato.avviso.serve, segreti) };
  // Una mail vecchia riletta a richiesta si ricorda, ma non se ne avvisa più.
  const avviso = vecchia ? null : await avvisoDa(stato, voce, (await Archivio.stato()).classi);
  await Archivio.registra({ ...voce, ...(avviso ? { avviso, proposte: stato.proposte } : {}) });
  if (avviso) await Archivio.cambiaStato((s) => ({ classi: N().registra(s.classi, avviso.classe, 'mostrata') }));
}

// ── La coda ─────────────────────────────────────────────────────────────────
let coda = null;
let casella = null;
const testi = new Map();
const scritte = new Set();
let annuncio = null;

function annuncia() {
  if (annuncio) return;
  annuncio = setTimeout(() => { annuncio = null; Archivio.annuncia(); }, 250);
  annuncio.unref?.();
}

async function esegui(voce) {
  try {
    // Spenta a metà del giro: le mail in fila si lasciano, e niente contatore fermo.
    if (!(await siPuo())) { setImmediate(spegni); throw Copia.fermo('la lettura è spenta', 1); }
    let conv = testi.get(voce.id);
    if (!conv) {
      // Gli errori della copia sono già frasi per l'utente.
      conv = await _dip.copia.leggi(casella, voce.riga, voce.query).catch((e) => { throw Object.assign(e, { umano: true }); });
      testi.set(voce.id, conv);
    }
    let parziale = false;
    for (const m of conv.messaggi) {
      if (conv.account && m.indirizzo === conv.account) continue;
      const quando = Date.parse(M().dataGmail(m.data, _dip.adesso()));
      // Di una discussione lunga i messaggi di prima degli ultimi giorni restano fra le più vecchie, da leggere a richiesta.
      if (voce.dal && quando < voce.dal) { parziale = true; continue; }
      await leggiUna(m, conv.oggetto, { vecchia: voce.vecchia });
    }
    await Archivio.segnaVista(voce.id, { parziale });
    testi.delete(voce.id);
  } catch (e) {
    const t = traduci(e);
    if (t !== e) console.warn('[Filo] posta, mail non letta:', e?.message || e);
    if (t.ferma) await Archivio.cambiaStato(() => ({ riprovaDopo: _dip.adesso() + (t.riprovaMin || 60) * MINUTO }));
    throw t;
  }
}

function aggiornata(s) {
  for (const x of s.nonLette) {
    if (scritte.has(x.id)) continue;
    scritte.add(x.id);
    testi.delete(x.id);
    Archivio.segnaNonLetta(x.id, x.mail.riga, x.errore).catch(() => {});
  }
  // La copia tiene un Gmail intero in memoria: a giro finito si chiude.
  if (s.finito) _dip.copia.chiudi();
  annuncia();
}

function codaViva(parallelo) {
  const s = coda && coda.stato();
  if (!coda || (s.finito && !s.fermata)) {
    scritte.clear();
    coda = Coda().crea({ esegui, parallelo, aggiornato: aggiornata, ...(_dip.attendi ? { attendi: _dip.attendi } : {}) });
  }
  return coda;
}

// ── I giri ──────────────────────────────────────────────────────────────────
const aData = (t) => { const d = new Date(t); return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`; };
let guasto = '';
let cercando = null;

function inFila(fn) {
  const p = (cercando || Promise.resolve()).then(fn);
  const mia = p.catch(() => {}).then(() => { if (cercando === mia) cercando = null; annuncia(); });
  cercando = mia;
  annuncia();
  return p;
}

async function metti({ query, dal = 0, vecchie = false }, cfg) {
  const e = await _dip.copia.elenca(casella, { query, max: LOTTO });
  const nuove = [];
  for (const riga of e.righe) {
    const idR = Archivio.idRiga(riga.firma);
    if (!(await Archivio.rigaConosciuta(idR, { vecchie }))) nuove.push({ id: idR, riga, query, dal, vecchia: vecchie });
  }
  const date = e.righe.map((r) => Date.parse(M().dataGmail(r.data, _dip.adesso()))).filter(Number.isFinite);
  if (nuove.length) codaViva(cfg.parallelo).aggiungi(nuove);
  else if (!coda || coda.stato().finito) _dip.copia.chiudi();
  return { ...e, quante: nuove.length, piuVecchia: date.length ? Math.min(...date) : 0 };
}

async function fermata(e) {
  const t = traduci(e);
  guasto = t.ferma ? t.message : 'non sono riuscito ad aprire la posta';
  if (t !== e) console.warn('[Filo] giro della posta:', e?.message || e);
  await Archivio.cambiaStato(() => ({ riprovaDopo: _dip.adesso() + (t.riprovaMin || 15) * MINUTO }));
  _dip.copia.chiudi();
}

// Le mail arrivate dall'ultimo giro; la prima volta gli ultimi sette giorni.
function giro() {
  return inFila(async () => {
    const cfg = await siPuo();
    if (!cfg || !casella) return null;
    const ora = _dip.adesso();
    const st = await Archivio.stato();
    if (st.riprovaDopo > ora) return null;
    await scadi();
    const giorni = st.ultimoGiro ? Math.min(GIORNI_MAX, Math.max(PRIMI_GIORNI, Math.ceil((ora - st.ultimoGiro) / GIORNO) + 1)) : PRIMI_GIORNI;
    try {
      if (coda && coda.stato().fermata) coda.riparti();
      const e = await metti({ query: `in:inbox newer_than:${giorni}d`, dal: st.primaVolta || ora - PRIMI_GIORNI * GIORNO }, cfg);
      guasto = '';
      await Archivio.cambiaStato((s) => ({
        ultimoGiro: ora, riprovaDopo: 0, primaVolta: s.primaVolta || ora - PRIMI_GIORNI * GIORNO,
        // Più mail del lotto: quelle rimaste fuori si leggono con «le più vecchie».
        ...(!s.vecchieFino || !e.intero ? { vecchieFino: aData((e.intero ? ora - PRIMI_GIORNI * GIORNO : e.piuVecchia || ora) + GIORNO), vecchieFinite: false } : {}),
      }));
      return e.quante;
    } catch (err) { await fermata(err); return null; }
  });
}

// Un lotto delle mail più vecchie, a richiesta. Risponde subito: { ok } o { ok: false, error }.
async function vecchie() {
  if (!(await Schede.abilitata())) return { ok: false, error: Schede.SPENTA };
  if (!(await siPuo())) return { ok: false, error: (await config()).acceso ? 'nessun modello può leggere la posta: scegline uno in Preferenze, Modelli' : 'la lettura della posta in sottofondo è spenta: si riaccende in Preferenze, Memoria della posta' };
  if (!(await trovaCasella())) return { ok: false, error: 'non so ancora qual è la tua casella: apri Gmail in una scheda ed entra' };
  const st = await Archivio.stato();
  if (st.vecchieFinite) return { ok: true, finite: true };
  inFila(async () => {
    const cfg = await siPuo();
    if (!cfg) return;
    try {
      const s = await Archivio.stato();
      const fino = s.vecchieFino || aData(_dip.adesso() + GIORNO);
      const e = await metti({ query: `in:inbox before:${fino}`, vecchie: true }, cfg);
      const dopo = e.piuVecchia ? aData(e.piuVecchia + GIORNO) : fino;
      // Un giorno solo con più mail di un lotto non deve ripetersi per sempre.
      await Archivio.cambiaStato(() => ({ vecchieFino: dopo === fino ? aData(Date.parse(fino) - GIORNO) : dopo, vecchieFinite: e.intero, riprovaDopo: 0 }));
      guasto = '';
    } catch (err) { await fermata(err); }
  }).catch(() => {});
  return { ok: true };
}

async function riprova(quale) {
  const cfg = await siPuo();
  if (!cfg || !(await trovaCasella())) return { ok: false, error: 'per rileggerla serve Gmail aperto e la lettura in sottofondo accesa' };
  const chi = quale ? [await Archivio.prendi(quale)] : await Archivio.nonLette();
  const voci = chi.filter((r) => r && r.nonLetta && r.riga);
  await Archivio.cambiaStato(() => ({ riprovaDopo: 0 }));
  guasto = '';
  for (const r of voci) {
    await Archivio.dimenticaNonLetta(r.id);
    scritte.delete(r.id);
    const c = codaViva(cfg.parallelo);
    const da = (r.riga.indirizzi || [])[0];
    if (!c.riprova(r.id)) c.aggiungi([{ id: r.id, riga: r.riga, query: da ? `in:inbox from:${da}` : 'in:inbox' }]);
  }
  if (coda && coda.stato().fermata) coda.riparti();
  else if (!voci.length) giro();
  return { ok: true };
}

// ── Accorgersi delle mail nuove ─────────────────────────────────────────────
function schedaGmail() {
  const { BrowserWindow } = require('electron');
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || win._filoIncognito) continue;
    const tab = Gmail.schedaGmail(win);
    const wc = tab && tab.view && tab.view.webContents;
    if (wc && !wc.isDestroyed() && !wc.isLoading()) return { tab, wc, davanti: win._filoTabs.activeId === tab.id };
  }
  return null;
}
async function trovaCasella() {
  const s = schedaGmail();
  if (s) {
    casella = { url: s.tab.url.replace(/#.*$/, ''), sessione: s.wc.session };
    if (((await Archivio.stato()).casella || {}).url !== casella.url) await Archivio.cambiaStato(() => ({ casella: { url: casella.url } }));
  } else if (!casella) {
    const { casella: nota } = await Archivio.stato();
    if (nota && Gmail.eGmail(nota.url)) casella = { url: nota.url };
  }
  return casella;
}

let contate = null;
// La scheda si guarda soltanto: il titolo dice quante non lette, le righe si leggono se l'utente ha l'elenco davanti.
async function ceDiNuovo({ tab, wc, davanti }) {
  const m = String(tab.title || wc.getTitle()).match(/^[^-]*\((\d[\d.,]*)\)/);
  const n = m ? Number(m[1].replace(/[.,]/g, '')) : null;
  const prima = contate;
  if (n !== null) contate = n;
  if (prima !== null && n !== null && n > prima) return true;
  if (!davanti) return false;
  const st = await Gmail.stato(wc).catch(() => null);
  if (!st || st.vista !== 'elenco' || st.cartella !== 'arrivo') return false;
  const righe = (await Schede.chiama(wc, 'posta.righe', [50]).catch(() => null)) || [];
  const dal = _dip.adesso() - PRIMI_GIORNI * GIORNO;
  for (const r of righe) {
    if (r.nuovo && Date.parse(M().dataGmail(r.data, _dip.adesso())) >= dal && !(await Archivio.rigaConosciuta(Archivio.idRiga(r.firma)))) return true;
  }
  return false;
}

let primo = true;
let guardando = false;
async function controlla() {
  if (guardando || cercando) return;
  guardando = true;
  try {
    if (!(await siPuo())) return;
    const ora = _dip.adesso();
    const { riprovaDopo = 0, ultimoGiro = 0 } = await Archivio.stato();
    if (riprovaDopo > ora) return;
    const s = schedaGmail();
    if (!(await trovaCasella())) return;
    // L'avvio, una fermata scaduta, una mail nuova; con la scheda ferma su altro, un'occhiata ogni tanto.
    const da = primo || riprovaDopo || (s && ((await ceDiNuovo(s)) || ora - ultimoGiro > 15 * MINUTO));
    if (!da) return;
    primo = false;
    await giro();
  } finally { guardando = false; }
}

let timer = null;
function avvia({ attesaMs = 20e3, passoMs = 15e3 } = {}) {
  // Nelle prove parte quando lo dice la prova: se no ogni spec che apre un Gmail finto avrebbe un giro in mezzo.
  if (timer || variabileDiProva('FILO_USER_DATA')) return;
  const guarda = () => { controlla().catch((e) => console.warn('[Filo] posta:', e?.message || e)); };
  setTimeout(guarda, attesaMs).unref?.();
  timer = setInterval(guarda, passoMs);
  timer.unref?.();
}

function spegni() {
  if (coda) coda.spegni();
  coda = null;
  testi.clear();
  guasto = '';
  _dip.copia.chiudi();
  annuncia();
}

const stato = () => ({ coda: coda ? coda.stato() : null, cercando: !!cercando, guasto });

async function inBreve() {
  const voci = await Archivio.voci();
  const prima = voci.map((v) => v.data).filter((d) => /^\d{4}-\d{2}-\d{2}/.test(String(d))).sort()[0];
  return { lette: voci.length, dal: prima ? prima.slice(0, 10).split('-').reverse().join('/') : '' };
}

module.exports = { scadi, segnaAvviso, imposta, avvia, controlla, giro, vecchie, riprova, spegni, stato, inBreve, casellaUrl: async () => ((await trovaCasella()) || {}).url || `${Gmail.origine().origin}/mail/u/0/`, finito: async () => { while (cercando) await cercando; if (coda) await coda.finito(); return stato(); }, _dip };
globalThis.SN_POSTA_GIRO_MAIN = module.exports;
