// La scheda osservata (#2876): quando nella scheda compare testo nuovo, Filo fa partire da solo un turno della chat con
// quel testo, marcato come scritto da altri, nella conversazione della scheda. Stato solo in memoria: al riavvio è spento.
// Cosa è nuovo lo decide src/shared/osservaScheda.js; prove: tests/osserva-scheda.spec.mjs.

'use strict';

const { BrowserWindow } = require('electron');

const O = () => globalThis.SN_OSSERVA;
const OC = () => globalThis.SN_OSSERVA_CHAT;
// #2984 — le app di messaggi, chat per chat.
const Chat = require('./osservaChat');
// Quanto spesso si chiede alla scheda se è cambiata: un numero dal mondo isolato, non una lettura.
const GIRO_MS = 1000;
// La seconda lettura che lascia indietro orologi e contatori.
const STABILE_MS = 800;
const ORA_MS = 3600_000;
// Mondo isolato proprio: la pagina non vede il contatore e non lo tocca.
const MONDO = Chat.MONDO;
const CONTA_JS = `(() => {
  let s = window.__filoOsserva;
  if (!s) {
    s = window.__filoOsserva = { n: 0 };
    try { new MutationObserver((l) => { s.n += l.length; }).observe(document, { subtree: true, childList: true, characterData: true }); } catch (_) {}
  }
  return s.n;
})()`;

const osservate = new Map();
// Le conversazioni delle schede osservate, anche spente: un loro turno non accende né spegne niente.
const chatDiOsservatore = new Set();

function trova(id) {
  for (const win of BrowserWindow.getAllWindows()) {
    const tm = win && !win.isDestroyed() ? win._filoTabs : null;
    const tab = tm && tm.tabs.find((t) => t.id === id);
    if (tab) return { win, tm, tab };
  }
  return null;
}

function wcDi(tab) {
  try { const wc = tab && tab.view && tab.view.webContents; return wc && !wc.isDestroyed() ? wc : null; } catch (_) { return null; }
}

async function opzioni() {
  let s = null;
  try { s = await globalThis.SN_STORAGE.getSettings(); } catch (_) {}
  const C = globalThis.SN_CONST;
  return C && typeof C.opzioniOsserva === 'function' ? C.opzioniOsserva(s && s.osserva) : { attesaMs: 1500, turniOra: 60 };
}

function annuncia(chat) {
  try { require('./broadcast').broadcastToTabs({ type: globalThis.SN_MSG.MSG.OSSERVA_AGGIORNATA, chat }, { soloNormali: true }); } catch (_) {}
}

async function chatPronta(st) {
  if (st.chatAperta) return;
  const Chats = globalThis.SN_FILO_CHATS;
  await Chats.open({ id: st.chat });
  await Chats.setUserTriage(st.chat, { title: O().titolo(st.sito) });
  st.chatAperta = true;
}

// Una riga dell'osservatore nella sua conversazione: perché un messaggio non ha avuto seguito, o perché si è spento.
async function riga(st, testo) {
  try {
    await chatPronta(st);
    await globalThis.SN_FILO_CHATS.append(st.chat, { role: 'filo', text: testo, osservata: st.sito });
    st.righe += 1;
    annuncia(st.chat);
  } catch (e) { console.warn('[Osserva] riga non scritta:', e?.message || e); }
}

// Prima di leggere si contano i cambi: quello che arriva da qui in poi il giro dopo lo vede ancora come nuovo.
async function leggi(st) {
  const t = trova(st.id);
  const wc = t && wcDi(t.tab);
  if (!wc) return null;
  st.nLetto = await contatore(st);
  // Un'app di messaggi riconosciuta si legge per messaggi della chat aperta (chi: testo); finché non si riconosce, la
  // pagina intera. Riconosciuta e muta per un momento (la pagina che ricarica): niente lettura.
  const s = await Chat.scatto(wc);
  if (s) {
    st.scatto = s;
    if (!st.app) { Chat.avvia(st, s); segnaScheda(st); }
    return s.messaggi.map(OC().riga);
  }
  if (st.app) return null;
  try {
    const r = await require('./pageRead').testoDellaScheda(wc);
    return r && r.ok ? O().righe(r.testo) : null;
  } catch (_) { return null; }
}

async function contatore(st) {
  const t = trova(st.id);
  const wc = t && wcDi(t.tab);
  if (!wc) return null;
  // Una pagina che sta caricando può non rispondere: il giro dopo riprova.
  let timer = null;
  const tace = new Promise((ok) => { timer = setTimeout(() => ok(NaN), 3000); });
  try { return Number(await Promise.race([wc.executeJavaScriptInIsolatedWorld(MONDO, [{ code: CONTA_JS }]), tace])); } catch (_) { return NaN; } finally { clearTimeout(timer); }
}

// Il segno sulla linguetta: il sito e, in un'app di messaggi, quali chat.
function segnaScheda(st) {
  const t = trova(st.id);
  if (!t) return;
  t.tab.osservata = st.sito;
  const chat = Chat.descrizione(st);
  if (chat) t.tab.osservataChat = chat; else delete t.tab.osservataChat;
  try { t.tm._broadcast(); } catch (_) {}
}

// `scelta` (#2984): in un'app di messaggi quali chat, { tutte } o { chat: [nomi] }; senza, la chat aperta. Su una scheda
// già osservata cambia le chat e basta.
async function accendi(id, { chiesto = 'menu', scelta = null } = {}) {
  const t = trova(id);
  if (!t) return { ok: false, motivo: 'La scheda non c\'è più.' };
  const no = O().nonOsservabile({ url: t.tab.url, incognito: !!t.tm.incognito, interna: !!t.tab.isInternal });
  if (no) return { ok: false, motivo: no };
  const gia = osservate.get(t.tab.id);
  if (gia && !scelta) return { ok: true, gia: true, sito: gia.sito, ...(gia.app ? { chatOsservate: Chat.descrizione(gia) } : {}) };
  if (gia) {
    Chat.cambiaScelta(gia, scelta);
    // Tolta l'ultima chat scelta non resta niente da osservare.
    if (gia.app && !gia.app.scelta.tutte && !gia.app.scelta.chat.length) return { ...(await spegni(id)), spenta: true };
    segnaScheda(gia);
    return { ok: true, cambiata: true, sito: gia.sito, ...(gia.app ? { chatOsservate: Chat.descrizione(gia) } : {}) };
  }
  const sito = O().host(t.tab.url) || String(t.tab.url);
  const st = {
    id: t.tab.id, sito, chat: require('node:crypto').randomUUID(), chatAperta: false, chiesto,
    viste: null, ultima: null, n: null, nLetto: null, seguito: false, primo: 0, ultimo: 0, occupata: false, turni: [], aperte: [],
    righe: 0, misure: [], timer: null, app: null, scatto: null, sceltaChiesta: null, ultimoTasto: 0, tasti: null,
  };
  if (scelta) Chat.cambiaScelta(st, scelta);
  osservate.set(st.id, st);
  chatDiOsservatore.add(st.chat);
  t.tab.osservata = sito;
  const wc = wcDi(t.tab);
  // In secondo piano la pagina non deve dormire: i messaggi arrivano anche con la scheda dietro.
  try { wc?.setBackgroundThrottling(false); } catch (_) {}
  try {
    st.tasti = () => { st.ultimoTasto = Date.now(); };
    wc?.on('before-input-event', st.tasti);
  } catch (_) {}
  try { t.tm._broadcast(); } catch (_) {}
  // La lettura di adesso fa da base: quello che c'è già non si esegue.
  st.occupata = true;
  try {
    const base = await leggi(st);
    st.n = st.nLetto;
    if (base) { st.viste = O().segna(null, base); st.ultima = base; }
  } finally { st.occupata = false; }
  if (!osservate.has(st.id)) return { ok: false, motivo: 'La scheda si è chiusa.' };
  st.timer = setInterval(() => { giro(st).catch((e) => console.warn('[Osserva]', e?.message || e)); }, GIRO_MS);
  st.timer.unref?.();
  return { ok: true, sito, chat: st.chat, ...(st.app ? { chatOsservate: Chat.descrizione(st) } : {}) };
}

async function spegni(id, { motivo = '' } = {}) {
  const st = osservate.get(id);
  if (!st) return { ok: true, gia: true };
  osservate.delete(st.id);
  clearInterval(st.timer);
  const t = trova(st.id);
  if (t) {
    delete t.tab.osservata;
    delete t.tab.osservataChat;
    const wc = wcDi(t.tab);
    try { wc?.setBackgroundThrottling(true); } catch (_) {}
    try { if (st.tasti) wc?.removeListener('before-input-event', st.tasti); } catch (_) {}
    try { t.tm._broadcast(); } catch (_) {}
  }
  if (st.turni.length || st.righe) await riga(st, motivo ? `Ho smesso di osservare ${st.sito}: ${motivo}` : `Ho smesso di osservare ${st.sito}.`);
  return { ok: true, sito: st.sito };
}

function schedaChiusa(id) {
  if (osservate.has(id)) spegni(id, { motivo: 'la scheda è stata chiusa.' }).catch(() => {});
}

// Un giro alla volta per scheda: il turno compreso, così due turni della stessa scheda non si sovrappongono.
async function giro(st) {
  if (st.occupata || osservate.get(st.id) !== st) return;
  st.occupata = true;
  try { await giroOra(st); } finally { st.occupata = false; }
}

async function giroOra(st) {
  const t = trova(st.id);
  if (!t) { await spegni(st.id, { motivo: 'la scheda è stata chiusa.' }); return; }
  const sito = O().host(t.tab.url);
  if (sito && sito !== st.sito) { await spegni(st.id, { motivo: `la scheda è passata a ${sito}.` }); return; }
  const n = await contatore(st);
  const ora = Date.now();
  if (n !== st.n) {
    st.n = n;
    st.ultimo = ora;
    if (!st.primo) st.primo = ora;
  }
  if (!st.primo) return;
  // I messaggi ravvicinati fanno un turno solo: si legge dopo un attimo di silenzio, o comunque dopo un tetto, così
  // una pagina che cambia sempre si legge lo stesso (e lì orologi e contatori non fanno righe stabili).
  const { attesaMs } = await opzioni();
  if (ora - st.ultimo < attesaMs && ora - st.primo < Math.max(4 * attesaMs, 5000)) return;
  const testoPrima = st.ultima;
  const rileggi = await leggiEFai(st);
  if (osservate.get(st.id) !== st) return;
  const conto = O().contoDopoLaLettura({
    primaDiLeggere: st.nLetto, dopo: await contatore(st), seguito: st.seguito, stessoTesto: O().stessoTesto(testoPrima, st.ultima),
  });
  st.n = conto.n;
  st.seguito = conto.seguito;
  st.primo = rileggi ? Date.now() : 0;
  st.ultimo = st.primo;
}

// true = c'è da rileggere: dopo un turno, o con righe arrivate mentre Filo guardava. In un'app di messaggi, dopo la chat
// aperta tocca alle altre chat ammesse, dall'elenco (#2984).
async function leggiEFai(st) {
  const arrivo = st.primo;
  const r = await dallaPagina(st, arrivo);
  if (!st.app || !st.scatto || osservate.get(st.id) !== st) return r;
  return (await dalleAltreChat(st, arrivo)) || r;
}

// Un'altra chat aperta (a mano, o per la prima volta) è la base nuova della conversazione aperta, senza turno.
function nuovaBase(st, righe) {
  if (!st.app || !Chat.cambioDiChat(st, st.scatto)) return false;
  st.viste = O().segna(null, righe);
  st.ultima = righe;
  segnaScheda(st);
  return true;
}

async function dallaPagina(st, arrivo) {
  const prima = await leggi(st);
  if (!prima) return false;
  if (nuovaBase(st, prima)) return false;
  const ultima = st.ultima || prima;
  st.ultima = prima;
  if (!st.viste) { st.viste = O().segna(null, prima); return false; }
  const candidate = O().senzaScorrevoli(st.app ? OC().inCoda(st.viste, prima) : O().nuove(st.viste, prima), ultima, prima);
  if (!candidate.length) { st.viste = O().segna(st.viste, prima); return false; }
  await new Promise((ok) => setTimeout(ok, STABILE_MS));
  const dopo = (await leggi(st)) || prima;
  if (nuovaBase(st, dopo)) return false;
  st.ultima = dopo;
  const esito = O().dopoLaRilettura(st.viste, prima, dopo, candidate);
  const { nuove } = esito;
  st.viste = esito.viste;
  if (osservate.get(st.id) !== st) return false;
  if (!nuove.length) return esito.rileggi;
  // Una chat aperta che l'utente non ha scelto si segue (per non prenderne i messaggi per nuovi), ma non fa turni.
  if (st.app && !OC().ammessa(st.app.scelta, st.app.aperta)) return false;
  if (O().troppe(nuove)) {
    st.viste = O().segna(st.viste, dopo);
    await riga(st, `La pagina di ${st.sito} è cambiata quasi tutta (${nuove.length} righe nuove insieme): la prendo come nuovo punto di partenza, senza fare niente.`);
    return false;
  }
  if (!(await sottoIlTetto(st))) return false;
  let dove = '';
  if (st.app) {
    const chiDi = new Map(st.scatto.messaggi.map((m) => [OC().riga(m), m.mio ? 'Tu' : m.chi]));
    dove = OC().provenienza({ chat: st.app.aperta, da: nuove.map((x) => chiDi.get(x) || '') });
  }
  await turno(st, nuove.join('\n'), arrivo, dove);
  return true;
}

async function dalleAltreChat(st, arrivo) {
  const t = trova(st.id);
  const wc = t && wcDi(t.tab);
  if (!wc) return false;
  const disturba = () => {
    try { return t.tm.inVista(st.id) && t.win.isFocused() && Date.now() - st.ultimoTasto < Chat.TASTI_MS; } catch (_) { return false; }
  };
  const { messaggi, rinviati } = await Chat.dallElenco(st, wc, st.scatto, { disturba });
  let fatto = false;
  for (const m of messaggi) {
    if (osservate.get(st.id) !== st || !(await sottoIlTetto(st))) return false;
    await turno(st, m.righe.join('\n'), arrivo, OC().provenienza({ chat: m.chat, da: m.da }));
    fatto = true;
  }
  return fatto || rinviati;
}

// Il tetto dei turni in un'ora vale per tutta la scheda, qualunque chat li porti: oltre, l'osservazione si spegne.
async function sottoIlTetto(st) {
  const { turniOra } = await opzioni();
  const ora = Date.now();
  st.turni = st.turni.filter((x) => ora - x < ORA_MS);
  if (st.turni.length >= turniOra) {
    const perche = `in un'ora ha già risposto ${turniOra} volte, il tetto scelto in Preferenze.`;
    await spegni(st.id, { motivo: perche });
    try {
      require('./avvisoFinestra').avvisoNellaFinestra(`Filo ha smesso di osservare ${st.sito}: ${perche} Riaccendila dal tasto destro sulla scheda.`,
        { chiave: `osserva:${st.id}`, durataSec: 15, tipo: 'osserva_tetto' });
    } catch (_) {}
    return false;
  }
  st.turni.push(ora);
  return true;
}

async function turno(st, testo, arrivo, dove = '') {
  const t = trova(st.id);
  if (!t) return;
  await chatPronta(st);
  // Le schede le apre la finestra dei turni senza mittente: lì si guarda cosa ha aperto il turno.
  const tm = require('./handlersComuni').winOf(null)?._filoTabs || t.tm;
  const primaIds = new Set(tm.tabs.map((x) => x.id));
  const inizio = Date.now();
  let r = null;
  let errore = '';
  try {
    r = await require('./turnoChat').handleFiloChat({
      // Senza mittente: è il main che chiede, non una pagina (le azioni si aprono nella finestra principale).
      userMessage: testo, osservata: st.sito, osservataDove: dove, chatId: st.chat, threadHistory: [], sender: null,
    });
  } catch (e) { errore = String((e && e.message) || e || ''); console.warn('[Osserva] turno non riuscito:', errore); }
  const fine = Date.now();
  st.misure.push({ arrivo, inizio, fine, azioni: r && Array.isArray(r.actions) ? r.actions.map((a) => a && a.type) : [] });
  if (st.misure.length > 50) st.misure.shift();
  if (errore) await riga(st, 'Non sono riuscito a dare seguito a questo messaggio. Continuo a osservare: il prossimo che arriva lo provo di nuovo.');
  else if (r && !String(r.text || '').trim() && !(Array.isArray(r.actions) && r.actions.length)) await riga(st, 'Non ho fatto niente: il modello non ha risposto.');
  // Due audio insieme no: le schede aperte dalle richieste di prima si mettono in pausa quando un turno ne apre una.
  const nuoveIds = tm.tabs.map((x) => x.id).filter((id) => !primaIds.has(id));
  if (nuoveIds.length) {
    for (const id of st.aperte) if (!nuoveIds.includes(id) && tm.tabs.some((x) => x.id === id)) { try { await tm.pausaAudio(id); } catch (_) {} }
    st.aperte = nuoveIds;
  }
  annuncia(st.chat);
}

// Un turno che non ha scritto l'utente, nella conversazione di una scheda osservata: dopo un riavvio la si riconosce dai
// messaggi che ha in archivio. Quello che l'utente scrive lì è suo: può dire «smetti» mentre Filo lavora.
async function daOsservatore({ chatId = null, turnoDellUtente = false } = {}) {
  if (turnoDellUtente === true || !chatId) return false;
  if (chatDiOsservatore.has(String(chatId))) return true;
  const chat = await globalThis.SN_FILO_CHATS.get(String(chatId)).catch(() => null);
  return !!chat && Array.isArray(chat.messages) && chat.messages.some((m) => m && m.osservata);
}

// Le impostazioni che l'azione scriverebbe toccano i freni dell'osservazione? Una preferenza, l'annullo di un cambio,
// il ripristino di serie: le tre strade della chat che scrivono `osserva`.
async function frenaLOsservazione(action, type) {
  if (type === 'IMPOSTA_PREFERENZA') {
    const s = globalThis.SN_PREF.setterDellaChiave(action.chiave ?? action.key ?? action.nome ?? action.name ?? action.preferenza);
    return !!s && O().toccaIFreni(s.scrive);
  }
  if (type === 'ANNULLA_CAMBIO') {
    const b = await require('./registroCambi').livelloDi(require('./porteUscita').idDelCambio(action));
    return !!b && O().toccaIFreni(b.chiavi);
  }
  if (type === 'PULSANTE_PREFERENZE' && globalThis.SN_PULSANTI_PREFERENZE?.pulsanteDi(action) === 'ripristina_tutto') {
    const C = globalThis.SN_CONST;
    const ora = await opzioni();
    const serie = C.opzioniOsserva(undefined);
    return ora.attesaMs !== serie.attesaMs || ora.turniOra !== serie.turniOra;
  }
  return false;
}

// Il no a un turno nato dall'osservatore che accende, spegne o frena l'osservazione; '' = passa.
async function negatoAllOsservatore(action, { chatId = null, turnoDellUtente = false } = {}) {
  const type = String((action && action.type) || '').toUpperCase();
  if (!['OSSERVA_SCHEDA', 'IMPOSTA_PREFERENZA', 'ANNULLA_CAMBIO', 'PULSANTE_PREFERENZE'].includes(type)) return '';
  if (!(await daOsservatore({ chatId, turnoDellUtente }))) return '';
  if (type === 'OSSERVA_SCHEDA') return 'un messaggio arrivato in una scheda osservata non accende né spegne l\'osservazione: lo fa solo l\'utente';
  if (globalThis.SN_PULSANTI_PREFERENZE?.pulsanteDi(action) === 'porta_password') return 'un messaggio arrivato in una scheda osservata non fa portare qui le password: lo chiede solo l\'utente';
  try {
    if (!(await frenaLOsservazione(action, type))) return '';
  } catch (_) { /* non si sa giudicare: vale come un freno toccato */ }
  return 'un messaggio arrivato in una scheda osservata non cambia i freni dell\'osservazione (attesa e turni in un\'ora): lo fa solo l\'utente';
}

function stato() {
  return [...osservate.values()].map((s) => ({
    id: s.id, sito: s.sito, chat: s.chat, turni: s.turni.length, misure: s.misure.slice(),
    ...(s.app ? { app: s.app.nome, aperta: s.app.aperta, scelta: { ...s.app.scelta, chat: s.app.scelta.chat.slice() } } : {}),
  }));
}

// Per il tasto destro sulla linguetta (#2984): l'app di messaggi nella scheda, le chat che si vedono e quelle osservate.
// null = non è un'app di messaggi che Filo riconosce.
async function infoChat(id) {
  const t = trova(id);
  const wc = t && wcDi(t.tab);
  if (!wc || O().nonOsservabile({ url: t.tab.url, incognito: !!t.tm.incognito, interna: !!t.tab.isInternal })) return null;
  const st = osservate.get(id);
  const s = (st && st.scatto) || await Chat.scatto(wc);
  if (!s) return null;
  return {
    app: s.app, aperta: s.aperta, chat: s.elenco.map((r) => r.nome).slice(0, 40),
    scelta: st && st.app ? { ...st.app.scelta, chat: st.app.scelta.chat.slice() } : null,
    descrizione: st ? Chat.descrizione(st) : '',
  };
}

const api = { accendi, spegni, schedaChiusa, daOsservatore, negatoAllOsservatore, stato, infoChat, GIRO_MS, STABILE_MS };
globalThis.SN_OSSERVA_MAIN = api;
module.exports = api;
