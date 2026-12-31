// I compiti ricorrenti (#3452): dove si tengono, il giro sul web col suo tetto, le novità nella riga del mattino. Cosa vale
// lo decide src/shared/compitiRicorrenti.js; il profilo dei bonus sta in profiloBonus.js e da qui non finisce nel filo.
// Regole: patterns/i-compiti-ricorrenti-tornano-solo-col-nuovo.md.

'use strict';

const Bonus = require('./profiloBonus');
const Disco = require('../shim/storage');

const C = () => globalThis.SN_COMPITI_RICORRENTI;
const R = () => globalThis.SN_RIFLESSIONE;
const Tools = () => globalThis.SN_ACTION_TOOLS;
const Storage = () => globalThis.SN_STORAGE;
const Riflessione = () => require('./riflessione');

const CHIAVE = globalThis.SN_CONST.STORAGE_KEYS.FILO_RICORRENTI;
const COSTO_IGNOTO = 0.05;
const RICERCHE_A_GIRO = 3;
const CONTATTO = { classe: 5, campo: 'web', chiave: 'web:ricerca', motivo: 'ho cercato sul web per un tuo compito ricorrente' };

// `chiama` e `stima` li dà chiamateModello.js, `annuncia` l'handler; il resto lo sostituiscono le prove.
const _dip = {
  chiama: null,
  stima: async () => null,
  annuncia: () => {},
  esegui: (action, opzioni) => require('./autonomiaFonti').executeFiloAction(action, opzioni),
  adesso: () => Date.now(),
  // Quanto si aspetta un altro cambio ai dati dei bonus prima di rifare il confronto.
  attesaConfrontoMs: 1200,
  // Dopo quanto si riprova un confronto non riuscito.
  riprovaConfrontoMs: [3000, 20_000, 90_000],
};
function imposta(d) { Object.assign(_dip, d || {}); }

const id = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const oggi = () => R().giornoDi(_dip.adesso());
const breve = (s, n = 300) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const conta = (x) => { try { globalThis.SN_CONTATORI_MAIN?.attivita('compiti', x); } catch (_) {} };

// ── Il magazzino ────────────────────────────────────────────────────────────
const bonusNuovo = () => ({ id: C().BONUS, tipo: C().BONUS, titolo: 'Bonus che ti spettano', testo: C().TESTO_BONUS, cadenza: C().DI_SERIE, creato: new Date(_dip.adesso()).toISOString(), stato: 'spento' });
// Tutti, anche quelli eliminati da poco; il cerca bonus c'è sempre. In incognito si guarda quello normale: è dell'utente.
async function tutti() {
  const s = await Storage().getRaw(CHIAVE, null);
  const compiti = s && Array.isArray(s.compiti) ? s.compiti : [];
  return compiti.some((c) => c.id === C().BONUS) ? compiti : [...compiti, bonusNuovo()];
}
let coda = Promise.resolve();
function cambia(fn) {
  const p = coda.then(async () => {
    const limite = new Date(_dip.adesso() - C().CESTINO_MS).toISOString();
    const prima = await tutti();
    const dopo = (fn(prima) || prima).filter((c) => !c.tolto || c.tipo === C().BONUS || c.tolto > limite);
    await Storage().setRaw(CHIAVE, { compiti: dopo });
    return dopo;
  });
  coda = p.then(() => {}, () => {});
  return p.then((x) => { avvisa(); return x; });
}
const avvisa = () => { try { _dip.annuncia(); } catch (_) {} };
async function cambiaUno(quale, fn) {
  let nuovo = null;
  await cambia((l) => l.map((c) => (c.id === quale ? (nuovo = fn(c)) : c)));
  return nuovo;
}
const uno = async (quale) => (await tutti()).find((c) => c.id === quale) || null;
const no = (error) => ({ ok: false, error });
const NON_C_E = 'questo compito non c\'è più';
const chiusoInIncognito = () => (Disco.inIncognito() ? no('in incognito i compiti ricorrenti non si toccano') : null);

// Come verrebbe un compito nuovo, o quello che c'è (`base`) coi campi cambiati. → { compito } o { errore, id? }. Lo chiede anche
// la chat prima di domandare un sì all'utente: ciò che qui non passa non si propone.
async function proposta(campi, base = null) {
  const { compito, errore } = C().compitoDa(campi, base);
  if (errore) return { errore };
  // Del cerca bonus si sceglie ogni quanto; dove e cosa cerca lo dicono le sue regole e i dati dell'utente.
  if (base && base.tipo === C().BONUS && (compito.titolo !== base.titolo || compito.testo !== base.testo)) {
    return { errore: 'del cerca bonus si cambia solo ogni quanto gira: cerca sempre tutti i bonus, e quali spettano lo dicono i dati che l\'utente dà nella pagina Ricorrenti' };
  }
  const gemello = (await tutti()).find((c) => !c.tolto && !(base && c.id === base.id) && c.titolo.toLowerCase() === compito.titolo.toLowerCase());
  return gemello ? { errore: `c'è già un compito «${gemello.titolo}»: si può modificare`, id: gemello.id } : { compito };
}

async function crea(proposto) {
  const fermo = chiusoInIncognito();
  if (fermo) return fermo;
  const { compito, errore, id: gemello } = await proposta(proposto);
  if (errore) return { ...no(errore), ...(gemello ? { id: gemello } : {}) };
  const nuovo = { id: id('c'), tipo: 'utente', ...compito, creato: new Date(_dip.adesso()).toISOString(), stato: 'attivo', risultati: [] };
  await cambia((l) => [...l, nuovo]);
  conta({ cosa: 'acceso', tipo: 'utente' });
  return { ok: true, compito: nuovo };
}

const uguali = (a, b) => ['titolo', 'testo', 'cadenza'].every((k) => a[k] === b[k]);
// Il testo di prima resta per «Annulla modifica»; il già detto resta: una modifica non lo fa ripetere.
async function modifica(quale, campi) {
  const fermo = chiusoInIncognito();
  if (fermo) return fermo;
  const base = await uno(quale);
  if (!base || base.tolto) return no(NON_C_E);
  const { compito, errore } = await proposta(campi, base);
  if (errore) return no(errore);
  if (uguali(base, compito)) return { ok: true, compito: base, invariato: true };
  const { titolo, testo, cadenza } = base;
  return { ok: true, compito: await cambiaUno(quale, (c) => ({ ...c, ...compito, prima: { titolo, testo, cadenza } })) };
}
async function annullaModifica(quale) {
  const c = await uno(quale);
  if (!c || !c.prima) return no('non c\'è una modifica da annullare');
  return { ok: true, compito: await cambiaUno(quale, ({ prima, ...x }) => ({ ...x, ...prima })) };
}

async function stato(quale, cosa) {
  const fermo = chiusoInIncognito();
  if (fermo) return fermo;
  const c = await uno(quale);
  if (!c) return no(NON_C_E);
  const bonus = c.tipo === C().BONUS;
  if (cosa === 'elimina') {
    ferma(quale);
    if (bonus) await cancellaDatiBonus();
    return { ok: true, compito: await cambiaUno(quale, (x) => ({ ...x, tolto: new Date(_dip.adesso()).toISOString() })) };
  }
  if (cosa === 'rimetti') return { ok: true, compito: await cambiaUno(quale, ({ tolto: _t, ...x }) => x) };
  if (c.tolto || (bonus && c.stato === 'spento')) return no(c.tolto ? NON_C_E : 'il cerca bonus si accende dalla sua conversazione, nella pagina Ricorrenti');
  if (cosa === 'sospendi') { ferma(quale); return { ok: true, compito: await cambiaUno(quale, (x) => ({ ...x, stato: 'sospeso' })) }; }
  if (cosa === 'riprendi') return { ok: true, compito: await cambiaUno(quale, (x) => ({ ...x, stato: 'attivo' })) };
  return no('richiesta sconosciuta');
}

// ── I risultati ─────────────────────────────────────────────────────────────
// Le voci di un compito escono anche dalle righe della home: quello che si toglie non resta scritto altrove.
async function togliDalleRighe(quale) {
  const eventi = await require('./ilFilo').accaduti({ tipi: [globalThis.SN_FILO_EVENTI.TIPI.RIFLESSIONE] }, { incognito: false });
  const giorni = new Set(eventi.filter((e) => e.voci.some(quale)).map((e) => e.giorno));
  for (const g of giorni) await Riflessione().cambiaRiga(g, null, (r) => (r.voci.some(quale) ? { ...r, voci: r.voci.filter((v) => !quale(v)) } : r));
  if (giorni.size) Riflessione().righeCambiate();
}
async function risultato(quale, ris, cosa) {
  const c = await uno(quale);
  if (!c) return no(NON_C_E);
  if (cosa === 'aperto') { conta({ cosa: 'aperto', tipo: c.tipo }); return { ok: true }; }
  const fermo = chiusoInIncognito();
  if (fermo) return fermo;
  const segna = (r) => { if (r.id !== ris) return r; const { tolto: _t, ...x } = r; return cosa === 'togli' ? { ...x, tolto: true } : x; };
  if (c.tipo === C().BONUS) { Bonus.cambia((s) => ({ risultati: s.risultati.map(segna) })); avvisa(); }
  else await cambiaUno(quale, (x) => ({ ...x, risultati: (x.risultati || []).map(segna) }));
  if (cosa === 'togli') await togliDalleRighe((v) => v.risultato === ris);
  return { ok: true };
}

// Il profilo e tutto ciò che ne deriva: file, bonus trovati, conti dell'ultimo giro, righe della home. Torna spento.
async function cancellaDatiBonus() {
  ferma(C().BONUS);
  // Una risposta della chat di avvio ancora in arrivo riscriverebbe i dati appena cancellati.
  for (const a of avvii) a.abort();
  Bonus.cancella();
  const c = await uno(C().BONUS);
  await cambia((l) => l.map((x) => (x.id === C().BONUS ? { ...bonusNuovo(), cadenza: c.cadenza, ...(c.tolto ? { tolto: c.tolto } : {}) } : x)));
  await togliDalleRighe((v) => v.compito === C().BONUS);
  return { ok: true };
}

// ── Il giro ─────────────────────────────────────────────────────────────────
class Interrotto extends Error {}
const inCorso = new Map();
const ferma = (quale) => {
  const g = inCorso.get(quale) || (quale === C().BONUS ? confronto : null);
  if (g) g.stop.abort();
  return !!g;
};

const imbusta = (testo) => globalThis.SN_ESTERNO.imbusta({ tipo: 'TESTO_SALVATO', testo, conIntestazione: true, max: Infinity });

// Una chiamata al modello dentro il tetto del giro: la spesa stimata si guarda prima. null = il tetto non la lascia partire.
async function chiedi(giro, { messages, tools }) {
  if (giro.segnale.aborted) throw new Interrotto();
  const riservata = giro.compito.tipo === C().BONUS;
  let costo = null;
  try { costo = await _dip.stima(globalThis.SN_FILO_CONTESTO.stimaToken(JSON.stringify({ messages, tools })), { riservata }); } catch (_) {}
  if (!(costo > 0)) costo = COSTO_IGNOTO;
  if (!C().entroIlTetto(giro.speso, costo)) return null;
  let r;
  try { r = await _dip.chiama({ messages, tools, signal: giro.segnale, riservata }); } catch (e) {
    if (giro.segnale.aborted) throw new Interrotto();
    throw e;
  }
  // Pagata: da qui un guasto è un tentativo consumato.
  if (!giro.pagato) { giro.pagato = true; await giro.tenta(); }
  giro.speso += r.usd > 0 ? r.usd : costo;
  return r;
}

const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return ''; } };
const paroleDi = (compito) => `${compito.titolo}\n${compito.testo}`;
// Gli indirizzi che il giro ha davanti: quelli scritti nel compito, poi quelli dei risultati e delle pagine lette.
function provenienzaDi(compito) {
  const PageRead = require('./pageRead');
  const c = PageRead.contestoChat();
  PageRead.annotaLink(c, paroleDi(compito));
  return c;
}
// Cerca e legge con le azioni di Filo, dalla loro porta: qualunque cosa chiederebbe una conferma qui non si fa.
async function webDi(nome, args, giro) {
  const action = nome === 'cerca' ? { type: 'CERCA_WEB', query: String(args.query || '') } : { type: 'LEGGI_PAGINA', url: String(args.url || ''), da: Number(args.da) || 0 };
  giro.passo(nome === 'cerca' ? 'Cerca sul web' : `Legge ${host(action.url) || 'una pagina'}`);
  const res = await _dip.esegui(action, {
    via: 'riflessione', origine: 'automazione', ricorrente: true, fontiLette: [CONTATTO], contesto: giro.eseguite, parole: paroleDi(giro.compito),
    provenienza: giro.provenienza, segnale: giro.segnale,
  });
  const out = res && res.output;
  if (res && res.muto) {
    giro.saltate.add(action.url);
    return 'Pagina saltata: il controllo automatico sugli indirizzi non risponde. Continua con le altre.';
  }
  if (!res || res.needsConfirm) return 'Non si può fare senza la persona, e adesso non c\'è: prova un\'altra strada.';
  if (out && out.provider === 'tavily') giro.speso += globalThis.SN_WEB_SEARCH.USD_PER_CREDITO_TAVILY;
  if (nome === 'leggi' && out && out.ok) for (const u of [action.url, out.url]) { const k = C().chiaveUrl(u); if (k) giro.lette.add(k); }
  giro.eseguite.push({ ...action, _output: out, _executed: !!res.executed });
  require('./pageRead').annotaAzione(giro.provenienza, giro.eseguite[giro.eseguite.length - 1]);
  return require('./osservazioniPerModello').observationsForPrompt(giro.eseguite.slice(-1)) || `Non riuscito: ${breve(res.error || (out && (out.reason || out.error)) || 'niente trovato')}`;
}

// Il giro col modello: ogni strumento risponde, e una novità valida si salva subito. → 'fatto' | 'tetto' | 'giri'.
async function cercaENota(giro, messages, tools, nota) {
  for (let n = 0; n < C().GIRI; n++) {
    const r = await chiedi(giro, { messages, tools });
    if (!r) return 'tetto';
    const toolCalls = (r.toolCalls || []).map((c, i) => ({ ...c, id: c.id || `r${n}_${i}` }));
    if (!toolCalls.length) return 'fatto';
    messages.push(Tools().assistantMessage({ text: r.text, toolCalls, reasoningDetails: r.reasoningDetails }));
    for (const t of toolCalls) {
      if (giro.segnale.aborted) throw new Interrotto();
      const args = argomenti(t);
      const risposta = !args ? 'Errore: argomenti non leggibili.' : t.name === 'cerca' || t.name === 'leggi' ? await webDi(t.name, args, giro) : await nota(t.name, args);
      messages.push(Tools().toolMessage(t.id, risposta));
    }
  }
  return 'giri';
}
function argomenti(t) {
  if (t.arguments && typeof t.arguments === 'object') return t.arguments;
  try { const o = JSON.parse(t.arguments || '{}'); return o && typeof o === 'object' ? o : null; } catch (_) { return null; }
}

async function giroUtente(giro) {
  const c = giro.compito;
  const gia = [...(c.risultati || [])];
  const detto = { lette: giro.lette, gia, prima: gia.length, avvisate: new Set() };
  const esito = await cercaENota(giro, C().messaggi(c, { gia, oggi: oggi(), busta: imbusta }), C().strumenti(c), async (nome, args) => {
    if (nome !== 'novita') return 'Errore: strumento sconosciuto.';
    const { novita, errore } = C().novitaDa(args, detto);
    if (errore) return `Errore: ${errore}.`;
    const r = { id: id('n'), ...novita, trovato: new Date(_dip.adesso()).toISOString() };
    gia.push(r);
    // Il compito tolto a metà giro non riceve più niente.
    const vivo = await cambiaUno(c.id, (x) => ({ ...x, risultati: [...(x.risultati || []), r] }));
    if (!vivo || vivo.tolto) throw new Interrotto();
    giro.nuovi += 1;
    await giro.mostra([{ id: `v${r.id}`, k: 'trovato', argomento: `compito:${c.id}`, titolo: c.titolo, compito: c.id, risultato: r.id, testo: r.titolo, fonte: r.fonte, perche: r.perche, ...(r.data ? { data: r.data } : {}) }]);
    return `Segnata: è la ${gia.length}.`;
  });
  return esito;
}

// Il cerca bonus: prima la ricerca, che della persona sa solo dove vive; poi il confronto, senza strumenti web, coi dati e i
// requisiti. Così il profilo non arriva mai dove una pagina potrebbe farlo uscire.
async function giroBonus(giro) {
  const chiusi = Bonus.illeggibile();
  if (chiusi) throw Object.assign(new Error(chiusi), { code: 'DATI_ILLEGGIBILI' });
  const s = Bonus.leggi();
  const gia = [...s.risultati];
  const detto = { lette: giro.lette, gia, prima: gia.length, avvisate: new Set(), profilo: s.profilo, oggi: oggi() };
  let esito = await cercaENota(giro, C().messaggi(giro.compito, { gia, oggi: oggi(), profilo: s.profilo, busta: imbusta }), C().strumenti(giro.compito), async (nome, args) => {
    if (nome !== 'bonus') return 'Errore: strumento sconosciuto.';
    const { bonus, su, errore } = C().bonusDa(args, detto);
    if (errore) return `Errore: ${errore}.`;
    const trovato = { ...bonus, trovato: new Date(_dip.adesso()).toISOString() };
    if (su) {
      const n = gia.indexOf(su);
      const r = gia[n] = C().bonusAggiornato(su, trovato);
      // L'utente può averlo tolto mentre il giro cercava: vale quello che c'è adesso.
      Bonus.cambia((x) => ({ risultati: x.risultati.map((y) => (y.id === r.id ? C().bonusAggiornato(y, trovato) : y)) }));
      return `Aggiornato: resta il ${n + 1}.`;
    }
    const r = { id: id('b'), ...trovato };
    gia.push(r);
    Bonus.cambia((x) => ({ risultati: [...x.risultati, r] }));
    return `Segnato: è il ${gia.length}.`;
  });
  // Riletta la pagina senza niente di cambiato, il bonus vale ancora oggi: la scheda dice quando.
  Bonus.cambia((x) => ({ risultati: x.risultati.map((r) => (giro.lette.has(C().chiaveUrl(r.fonte)) ? { ...r, letto: oggi() } : r)) }));
  giro.passo('Confronta i requisiti');
  if (!(await confronta(giro))) esito = 'tetto';
  const nuovi = Bonus.leggi().risultati.filter(daDire);
  giro.nuovi = nuovi.length;
  if (nuovi.length) {
    segnaDetti();
    // Nel filo, che è in chiaro, va solo quanti sono: quali, lo dice la pagina Ricorrenti dal file cifrato.
    await giro.mostra([{ id: id('v'), k: 'trovato', argomento: `compito:${C().BONUS}`, titolo: giro.compito.titolo, compito: C().BONUS, quanti: nuovi.length, testo: nuovi.length === 1 ? 'Un bonus da guardare' : `${nuovi.length} bonus da guardare` }]);
  }
  return esito;
}
const aperto = (r) => !r.tolto && Bonus.certezzaDi(r, undefined, oggi()).esito !== 'scaduto';
const daDire = (r) => aperto(r) && !r.detto && Bonus.certezzaDi(r).esito !== 'no';
const segnaDetti = () => Bonus.cambia((x) => ({ risultati: x.risultati.map((r) => (daDire(r) ? { ...r, detto: true } : r)) }));
const A_LOTTO = 12;
const nonGiudicati = ({ profilo, versione, risultati }) => (Object.keys(profilo).length ? risultati.filter((r) => aperto(r) && r.versione !== versione) : []);
// Giudica i bonus nuovi e quelli giudicati con dati che l'utente ha poi cambiato. false se il tetto l'ha fermata a metà.
async function confronta(giro) {
  const { profilo, versione } = Bonus.leggi();
  const daGiudicare = nonGiudicati(Bonus.leggi());
  const dati = C().CAMPI_PROFILO.filter((x) => profilo[x.id]).map((x) => `- ${x.id}: ${profilo[x.id]}`).join('\n');
  for (let i = 0; i < daGiudicare.length; i += A_LOTTO) {
    const lotto = daGiudicare.slice(i, i + A_LOTTO);
    const elenco = lotto.map((b, n) => `Bonus ${n}: ${b.titolo} (${b.ente})\n${b.requisiti.map((q, j) => `  ${j}. ${q}`).join('\n')}`).join('\n\n');
    const messages = [{ role: 'system', content: C().REGOLE_CONFRONTO }, { role: 'user', content: `# Cosa ha detto la persona\n\n${dati}\n\n# I bonus\n\n${imbusta(elenco)}\n\nChiama «valuta» per ognuno.` }];
    const r = await chiedi(giro, { messages, tools: [C().STRUMENTO_VALUTA] });
    if (!r) return false;
    if (giro.segnale.aborted) throw new Interrotto();
    const giudizi = new Map((r.toolCalls || []).filter((t) => t.name === 'valuta').map(argomenti).filter(Boolean).map((a) => [Number(a.bonus), a.requisiti]));
    // Uno saltato resta senza giudizio: vale «potrebbe», e si richiede al giro dopo.
    Bonus.cambia((s) => (s.versione !== versione ? {} : {
      risultati: s.risultati.map((x) => { const v = giudizi.get(lotto.findIndex((b) => b.id === x.id)); return Array.isArray(v) ? { ...x, verdetti: Bonus.conProve(v, profilo), versione } : x; }),
    }));
  }
  return true;
}
// Cambiato un dato, i giudizi si rifanno subito: il confronto non cerca sul web, e aspettare il giro dopo lascerebbe per una
// settimana «manca da verificare» su una cosa già detta. Se il giro è in corso, dopo.
let confronto = null;
let confrontoFallito = '';
let dopoIlGiro = false;
function riconfronta(attesa = _dip.attesaConfrontoMs) {
  if (inCorso.has(C().BONUS)) { dopoIlGiro = true; return; }
  if (confronto) confronto.stop.abort();
  confrontoFallito = '';
  if (typeof _dip.chiama !== 'function' || !nonGiudicati(Bonus.leggi()).length) return;
  const mio = confronto = { stop: new AbortController(), passo: 'Confronta i requisiti' };
  const giro = { compito: { tipo: C().BONUS }, segnale: mio.stop.signal, speso: 0, pagato: true };
  let timer = null;
  const fra = (ms, tentativo) => { timer = setTimeout(() => { timer = null; lavora(tentativo); }, ms); timer.unref?.(); };
  const finisci = () => { if (confronto === mio) confronto = null; if (mio.parte) avvisa(); };
  // Fermato mentre aspetta di riprovare, finisce adesso e non alla scadenza dell'attesa.
  mio.stop.signal.addEventListener('abort', () => { if (timer) { clearTimeout(timer); timer = null; finisci(); } }, { once: true });
  const lavora = async (tentativo) => {
    // Un dato tolto e rimesso subito non lascia niente da rifare.
    if (!mio.stop.signal.aborted && nonGiudicati(Bonus.leggi()).length) {
      mio.parte = true;
      mio.passo = 'Confronta i requisiti';
      avvisa();
      try { await confronta(giro); segnaDetti(); } catch (e) {
        const p = perche(e, giro.compito);
        // La rete caduta un momento torna da sola; limite e modello no, e lo si dice subito.
        const riprova = p.esito === 'errore' ? _dip.riprovaConfrontoMs[tentativo] : null;
        if (riprova != null && !mio.stop.signal.aborted) {
          mio.passo = 'Confronto non riuscito: riprovo fra poco';
          avvisa();
          fra(riprova, tentativo + 1);
          return;
        }
        if (p.esito !== 'interrotto' && p.esito !== 'errore') confrontoFallito = p.error;
      }
    }
    finisci();
  };
  fra(attesa, 0);
}
// Bonus che aspettano un confronto coi dati di adesso, senza niente al lavoro: la pagina lo dice invece di lasciar leggere
// «manca da verificare» su una cosa già detta, e lo si può rifare. Viene dai dati, quindi si legge anche dopo un riavvio.
function daConfrontare(d) {
  if (inCorso.has(C().BONUS) || confronto || !nonGiudicati(d).length) return '';
  return `Non ho ancora confrontato tutti i bonus coi dati di adesso${confrontoFallito ? `. ${confrontoFallito}` : ''}`.replace(/\.?$/, '.');
}
function confrontaAdesso() {
  const fermo = chiusoInIncognito();
  if (fermo) return fermo;
  riconfronta(0);
  return { ok: true };
}

// Un giro intero. `chiesto`: l'ha lanciato l'utente. `giorno`: la giornata della riga in cui scrivere. Non lancia: → { esito, nuovi,
// usd, error? } con esito 'fatto' | 'tetto' | 'giri' | 'interrotto' | 'crediti' | 'config' | 'errore'.
function corri(quale, { segnale = null, chiesto = false, giorno = null } = {}) {
  if (inCorso.has(quale)) return inCorso.get(quale).promessa;
  if (quale === C().BONUS && confronto) confronto.stop.abort();
  const stop = new AbortController();
  if (segnale) { if (segnale.aborted) stop.abort(); else segnale.addEventListener('abort', () => stop.abort(), { once: true }); }
  const g = { stop, passo: 'Comincia' };
  inCorso.set(quale, g);
  g.promessa = (async () => {
    const compito = await uno(quale);
    if (!compito || compito.tolto) return { esito: 'interrotto', nuovi: 0, usd: 0 };
    const dove = giorno || oggi();
    const da = new Date(_dip.adesso()).toISOString();
    const partito = Date.now();
    const giro = {
      compito, segnale: stop.signal, speso: 0, nuovi: 0, pagato: false, eseguite: [], lette: new Set(), saltate: new Set(), provenienza: provenienzaDi(compito),
      passo: (t) => { g.passo = t; avvisa(); },
      tenta: () => cambiaUno(quale, (x) => ({ ...x, tentativi: { giorno: oggi(), n: C().tentati(x, oggi()) + 1 } })),
      mostra: async (voci) => { await Riflessione().aggiungiVoci(dove, da, voci.map((v) => ({ ...v, ...(chiesto ? { chiesto: true } : {}) }))); conta({ cosa: 'mostrati', tipo: compito.tipo, quanti: voci[0].quanti || voci.length }); },
    };
    avvisa();
    let esito;
    let error = '';
    try { esito = await (compito.tipo === C().BONUS ? giroBonus : giroUtente)(giro); } catch (e) {
      ({ esito, error } = perche(e, compito));
    }
    const corso = ['fatto', 'tetto', 'giri'].includes(esito);
    if (corso) conta({ cosa: 'giro', tipo: compito.tipo });
    const ultimo = { ts: new Date(_dip.adesso()).toISOString(), esito, nuovi: giro.nuovi, usd: giro.speso, ms: Date.now() - partito, ...(giro.saltate.size ? { saltate: giro.saltate.size } : {}), ...(error ? { error } : {}) };
    // Senza aver chiamato il modello e fermato dall'utente non è un giro: resta l'ultimo vero.
    if (corso || esito !== 'interrotto') {
      // Il cerca bonus cancellato durante il giro è tornato spento: non gli si riscrive niente addosso.
      await cambiaUno(quale, (x) => (x.stato === 'spento' ? x : { ...(corso ? C().conMedia(x, giro.speso) : x), ultimo, ...(corso ? { corsa: oggi() } : {}) }));
    }
    return { esito, nuovi: giro.nuovi, usd: giro.speso, ...(error ? { error } : {}) };
  })().finally(() => {
    inCorso.delete(quale);
    if (quale === C().BONUS && dopoIlGiro) { dopoIlGiro = false; riconfronta(); }
    avvisa();
  });
  return g.promessa;
}
// Un 402 con la chiave dell'utente è il credito del suo conto, non il limite della settimana.
const tettoDetto = (e) => (!globalThis.SN_WALLET.isTettoRaggiunto(e) ? '' : e.keySource === 'own' ? 'la tua chiave OpenRouter non ha più credito' : 'hai raggiunto il limite di questa settimana');
function perche(e, compito) {
  if (e instanceof Interrotto) return { esito: 'interrotto', error: '' };
  const tetto = tettoDetto(e);
  if (tetto) return { esito: 'crediti', error: `${tetto.charAt(0).toUpperCase()}${tetto.slice(1)}` };
  if (e && e.code === 'DATI_ILLEGGIBILI') return { esito: 'errore', error: 'Non sono riuscito a leggere i dati che mi hai dato' };
  const config = Riflessione().CONFIG.has(e && e.code);
  // Il messaggio di un errore di rete può ripetere la richiesta: del cerca bonus si scrive solo il codice.
  console.warn(`[Filo] compito ricorrente:`, compito.tipo === C().BONUS ? (e && (e.code || e.name)) : (e?.message || e));
  return { esito: config ? 'config' : 'errore', error: config ? breve(e.message, 400) : 'Il giro non è riuscito' };
}

// I compiti di stanotte, uno per volta. → null se sono finiti, o il motivo per cui ci si ferma.
async function notte({ segnale, giorno }) {
  let guasto = null;
  for (const c of C().daFare(await tutti(), oggi())) {
    if (segnale.aborted) return 'interrotta';
    const r = await corri(c.id, { segnale, giorno });
    if (r.esito === 'interrotto' && segnale.aborted) return 'interrotta';
    if (r.esito === 'crediti') return 'crediti';
    if (r.esito === 'config' || r.esito === 'errore') guasto = guasto === 'errore' ? guasto : r.esito;
  }
  return guasto;
}
const daFareOggi = async () => C().daFare(await tutti(), oggi()).length;

async function lancia(quale) {
  const fermo = chiusoInIncognito();
  if (fermo) return fermo;
  const c = await uno(quale);
  if (!c || c.tolto) return no(NON_C_E);
  if (c.stato === 'spento') return no('prima si accende: dalla conversazione del cerca bonus, nella pagina Ricorrenti');
  const chiusi = c.tipo === C().BONUS && Bonus.illeggibile();
  if (chiusi) return no(chiusi);
  if (typeof _dip.chiama !== 'function') return no('Filo sta ancora partendo: riprova fra un attimo');
  corri(quale, { chiesto: true }).catch((e) => console.warn('[Filo] compito ricorrente:', e?.message || e));
  return { ok: true };
}

// ── A parole ────────────────────────────────────────────────────────────────
const inCredito = (e) => tettoDetto(e) || (Riflessione().CONFIG.has(e && e.code) ? breve(e.message, 400) : 'non sono riuscito a scriverlo: riprova');
// Il compito lo scrive il modello dalle parole dell'utente; con `quale` corregge quello che c'è.
async function scrivi({ detto, quale = null }) {
  const fermo = chiusoInIncognito();
  if (fermo) return fermo;
  const parole = String(detto || '').trim();
  if (!parole) return no('scrivi cosa vuoi che Filo tenga d\'occhio');
  if (parole.length > C().MISURE.testo) return no(`al più ${C().MISURE.testo} caratteri: questi sono ${parole.length}`);
  const base = quale ? await uno(quale) : null;
  if (quale && (!base || base.tolto)) return no(NON_C_E);
  const adesso = base ? `# Il compito adesso\n\nTitolo: ${base.titolo}\nCadenza: ${base.cadenza}\n\n${base.testo}\n\n# Cosa cambiare\n\n` : '';
  const messages = [{ role: 'system', content: C().REGOLE_SCRITTURA }, { role: 'user', content: `${adesso}${parole}` }];
  let proposto = null;
  for (let n = 0; n < 2 && !proposto; n++) {
    let r;
    try { r = await _dip.chiama({ messages, tools: C().STRUMENTI_SCRITTURA }); } catch (e) { return no(inCredito(e)); }
    // Chiedeva i bonus che gli spettano: qui non si salva niente, e la pagina porta le sue parole nella chat del cerca bonus.
    if ((r.toolCalls || []).some((x) => x.name === 'cerca_bonus')) {
      if ((await uno(C().BONUS)).tolto) await stato(C().BONUS, 'rimetti');
      return { ok: true, bonus: true };
    }
    const t = (r.toolCalls || []).find((x) => x.name === 'compito');
    const { compito, errore } = t && argomenti(t) ? C().compitoDa(argomenti(t), base) : { errore: 'chiama lo strumento «compito»' };
    if (compito) { proposto = compito; break; }
    messages.push({ role: 'user', content: `Non va: ${errore}. Riprova.` });
  }
  if (!proposto) return no('non ho capito cosa tenere d\'occhio: dillo con altre parole');
  if (!quale) return crea(proposto);
  const r = await modifica(quale, proposto);
  return r.invariato ? no('il compito è già così, non è cambiato niente: dillo con altre parole') : r;
}

// ── La chat di avvio dei bonus ──────────────────────────────────────────────
// La trascrizione la tiene la pagina e viaggia intera: qui non resta, e non entra nel filo né nelle chat.
const avvii = new Set();
async function avvioBonus(turni) {
  const stop = new AbortController();
  const prima = Bonus.leggi().versione;
  avvii.add(stop);
  try { return await rispondiInAvvio(turni, stop.signal); } finally {
    avvii.delete(stop);
    if (!stop.signal.aborted && Bonus.leggi().versione !== prima) riconfronta();
  }
}
async function rispondiInAvvio(turni, segnale) {
  const cancellati = no('hai cancellato i dati mentre rispondevo');
  const fermo = chiusoInIncognito();
  if (fermo) return fermo;
  const detti = (Array.isArray(turni) ? turni : []).filter((t) => t && (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string' && t.content.trim()).map(({ role, content }) => ({ role, content }));
  if (!detti.length || detti[detti.length - 1].role !== 'user') return no('scrivi qualcosa');
  if (detti[detti.length - 1].content.length > C().MISURE.testo) return no(`al più ${C().MISURE.testo} caratteri per messaggio`);
  const chiusi = Bonus.illeggibile();
  if (chiusi) return no(chiusi);
  const { profilo } = Bonus.leggi();
  const segnati = Object.entries(profilo).map(([k, v]) => `- ${k}: ${v}`).join('\n');
  const messages = [{ role: 'system', content: C().REGOLE_AVVIO }, { role: 'assistant', content: C().AVVIO.join('\n\n') }, ...detti.slice(0, -1),
    { role: 'user', content: `${segnati ? `[Già segnato:\n${segnati}]\n\n` : ''}${detti[detti.length - 1].content}` }];
  try {
    for (let n = 0; n < 4; n++) {
      const r = await _dip.chiama({ messages, tools: [C().STRUMENTO_PROFILO], riservata: true, signal: segnale });
      if (segnale.aborted) return cancellati;
      const toolCalls = (r.toolCalls || []).map((c, i) => ({ ...c, id: c.id || `p${n}_${i}` }));
      if (!toolCalls.length) return r.text.trim() ? { ok: true, testo: r.text.trim() } : no('non ho capito: riprova');
      messages.push(Tools().assistantMessage({ text: r.text, toolCalls, reasoningDetails: r.reasoningDetails }));
      for (const t of toolCalls) {
        const args = t.name === 'profilo' ? argomenti(t) : null;
        const { errori } = args ? Bonus.impostaCampi(args) : { errori: ['strumento o argomenti sconosciuti'] };
        messages.push(Tools().toolMessage(t.id, errori.length ? `Errore: ${errori.join('; ')}.` : 'Segnato.'));
      }
      avvisa();
      // Con la risposta già scritta accanto ai dati non serve un'altra chiamata.
      if (r.text && r.text.trim()) return { ok: true, testo: r.text.trim() };
    }
  } catch (e) { return segnale.aborted ? cancellati : no(inCredito(e)); }
  return { ok: true, testo: 'Segnato. Quando vuoi, premi «Comincia a cercare».' };
}
function campoBonus(campo, valore) {
  const fermo = chiusoInIncognito();
  if (fermo) return fermo;
  const { errori } = Bonus.impostaCampi({ [String(campo)]: String(valore || '') });
  riconfronta();
  avvisa();
  return errori.length ? no(errori[0]) : { ok: true };
}
// Il sì dell'utente: accende la ricorrenza e parte subito, così il primo risultato non aspetta la notte.
async function cominciaBonus() {
  const fermo = chiusoInIncognito();
  if (fermo) return fermo;
  const chiusi = Bonus.illeggibile();
  if (chiusi) return no(chiusi);
  const c = await uno(C().BONUS);
  await cambiaUno(C().BONUS, ({ tolto: _t, ...x }) => ({ ...x, stato: 'attivo' }));
  if (c.stato === 'spento') conta({ cosa: 'acceso', tipo: C().BONUS });
  return lancia(C().BONUS);
}

// ── Quello che vede la pagina ───────────────────────────────────────────────
async function spesa() {
  const S = globalThis.SN_STIMA_COSTO;
  const ricerche = await conTavily() ? RICERCHE_A_GIRO * globalThis.SN_WEB_SEARCH.USD_PER_CREDITO_TAVILY : 0;
  const passo = async (riservata) => { try { return (await _dip.stima(undefined, { riservata })) || 0; } catch (_) { return 0; } };
  const passi = { utente: await passo(false), [C().BONUS]: await passo(true) };
  return {
    una: (usd) => (usd > 0 ? S.quanto(usd) : '—'),
    // Il costo al mese di ogni cadenza: la media di quel compito, o la stima dal listino; un trattino se il prezzo non si sa.
    cadenze: (c) => {
      const usd = C().costoGiro(c, passi[c.tipo] ? passi[c.tipo] + ricerche / C().PASSI : 0);
      return Object.entries(C().CADENZE).map(([k, v]) => ({ id: k, nome: v.nome, costo: (usd && S.alMese({ ok: true, usd }, v.alMese)) || '—' }));
    },
  };
}
async function conTavily() {
  try { return !!(await require('./impostazioniEffettive').getEffectiveSettings()).apiKeys?.tavily; } catch (_) { return false; }
}
// I compiti li fa partire la riflessione: spenta, partono solo a mano, e chi li racconta non promette altro.
const acceso = async () => R().normalizza((await Storage().getSettings()).riflessione).acceso;
async function perPagina() {
  const s = await spesa();
  const daSolo = await acceso();
  const vista = (c) => {
    const bonus = c.tipo === C().BONUS;
    const g = inCorso.get(c.id) || (bonus && confronto && confronto.parte ? confronto : null);
    const { risultati: _r, prima, mediaUsd: _m, mediaN: _n, tentativi: _t, ...x } = c;
    const d = bonus ? Bonus.leggi() : null;
    return {
      ...x, annullabile: !!prima, prossima: daSolo ? C().prossima(c, oggi()) : null, inCorso: g ? g.passo : null, cadenze: s.cadenze(c),
      // La giornata di Filo comincia dopo mezzanotte: col giorno del calendario un giro delle due sarebbe «domani».
      ultimo: c.ultimo ? { ...c.ultimo, giorno: R().giornoDi(Date.parse(c.ultimo.ts)), costo: s.una(c.ultimo.usd) } : null,
      risultati: bonus
        ? d.risultati.filter((r) => !r.tolto).map(({ verdetti: _v, versione: _w, detto: _d, ...r }) => { const z = Bonus.certezzaDi({ ...r, verdetti: _v }, d, oggi()); return { ...r, certezza: z.esito, frase: C().fraseCertezza(z, d.profilo) }; })
        : C().visibili(c),
      ...(bonus ? { profilo: d.profilo, custodito: Bonus.custodito(), illeggibile: Bonus.illeggibile(), daConfrontare: daConfrontare(d) } : {}),
    };
  };
  const elenco = await tutti();
  return {
    ok: true, oggi: oggi(), riflessione: daSolo, compiti: elenco.filter((c) => !c.tolto).map(vista), nuovo: s.cadenze({ tipo: 'utente' }),
    eliminati: elenco.filter((c) => c.tolto).map((c) => ({ id: c.id, titolo: c.titolo, tolto: c.tolto })),
  };
}

module.exports = {
  imposta, tutti, uno, proposta, uguali, chiusoInIncognito, acceso, crea, modifica, annullaModifica, stato, risultato, scrivi, lancia, ferma, corri, notte, daFareOggi, avvioBonus, campoBonus, cominciaBonus, confrontaAdesso, cancellaDatiBonus,
  perPagina, spesa, togliDalleRighe, CHIAVE, _dip,
};
globalThis.SN_COMPITI_RICORRENTI_MAIN = module.exports;
