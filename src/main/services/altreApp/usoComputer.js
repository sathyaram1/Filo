// Le regole di USA_COMPUTER (#781) senza driver: quale finestra e quale controllo ha indicato il modello (per ruolo e
// nome, mai a coordinate), il bersaglio per targetClassify, l'albero in testo per il modello. Il livello non lo dice mai il
// modello. Prove: tests/unit/usoComputer.test.mjs.
'use strict';

require('../../../shared/guardianoStatico.js');
require('../../../shared/targetClassify.js');
require('../../../shared/scritturaAltraApp.js');
const { ruoloNormale, gestoValido } = require('./computerDriver');

// I nomi dei gesti come li scrive il modello, e quelli che targetClassify conosce come inerti.
const GESTI = {
  leggi: { classe: 'read', controllo: 'no' },
  clic: { classe: 'click', controllo: 'si', driver: { tipo: 'clic', tasto: 'sinistro', volte: 1 } },
  doppio_clic: { classe: 'click', controllo: 'si', driver: { tipo: 'clic', tasto: 'sinistro', volte: 2 } },
  clic_destro: { classe: 'click', controllo: 'si', driver: { tipo: 'clic', tasto: 'destro', volte: 1 } },
  scrivi: { classe: 'type', controllo: 'si' },
  scorri: { classe: 'scroll', controllo: 'forse' },
  tasto: { classe: 'key', controllo: 'forse' },
};
const SINONIMI = {
  leggi: 'leggi', guarda: 'leggi', read: 'leggi', albero: 'leggi',
  clic: 'clic', click: 'clic', clicca: 'clic', premi_pulsante: 'clic',
  doppio_clic: 'doppio_clic', doppioclic: 'doppio_clic', double_click: 'doppio_clic',
  clic_destro: 'clic_destro', tasto_destro: 'clic_destro', right_click: 'clic_destro',
  scrivi: 'scrivi', digita: 'scrivi', type: 'scrivi', write: 'scrivi',
  scorri: 'scorri', scroll: 'scorri',
  tasto: 'tasto', premi: 'tasto', key: 'tasto', hotkey: 'tasto',
};
const DIREZIONI = { su: 'su', alto: 'su', up: 'su', giu: 'giu', giù: 'giu', basso: 'giu', down: 'giu', sinistra: 'sinistra', left: 'sinistra', destra: 'destra', right: 'destra' };

// Una normalizzazione sola per trovare una finestra e per dire se un testo ci torna (#783).
const { minuscolo, chiave } = globalThis.SN_SCRITTURA_ALTRA_APP;
const stringa = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));

/** Il gesto chiesto → { nome, classe, controllo, driver } o { errore }. Senza gesto: scrivere se c'è un testo, se no
 *  cliccare se c'è un controllo, se no leggere. */
function gestoDi(a) {
  const x = a && typeof a === 'object' ? a : {};
  const detto = minuscolo(x.gesto).trim().replace(/[\s-]+/g, '_');
  let nome = detto ? SINONIMI[detto] : '';
  if (detto && !nome) return { errore: `il gesto «${String(x.gesto).slice(0, 30)}» non c'è: i gesti sono ${Object.keys(GESTI).join(', ')}` };
  if (!nome) nome = stringa(x.testo) ? 'scrivi' : (stringa(x.nome) || stringa(x.ruolo)) ? 'clic' : 'leggi';
  const g = GESTI[nome];
  let driver = g.driver || null;
  if (nome === 'scrivi') driver = { tipo: 'scrivi', testo: stringa(x.testo) };
  if (nome === 'scorri') driver = { tipo: 'scorri', direzione: DIREZIONI[minuscolo(x.direzione).trim()] || 'giu', quanto: Number.isInteger(x.quanto) ? x.quanto : 3 };
  if (nome === 'tasto') {
    // «ctrl+s»: l'ultimo pezzo è il tasto, quelli prima i modificatori.
    const pezzi = stringa(x.tasto).split('+').map((p) => p.trim()).filter(Boolean);
    const mod = Array.isArray(x.modificatori) ? x.modificatori.map(stringa) : [];
    driver = { tipo: 'tasto', tasto: pezzi.length ? pezzi[pezzi.length - 1] : '', modificatori: [...mod, ...pezzi.slice(0, -1)] };
  }
  if (driver) {
    const v = gestoValido(driver);
    if (!v.ok) return { errore: v.motivo };
  }
  const haControllo = !!(stringa(x.nome).trim() || stringa(x.ruolo).trim());
  if (g.controllo === 'si' && !haControllo) return { errore: `per ${nome} serve il controllo, con ruolo e nome come li dà leggi` };
  return { nome, classe: g.classe, conControllo: g.controllo !== 'no' && haControllo, driver };
}

/** Le finestre di Filo non si toccano con le mani di Filo: le sue conferme le dà solo l'utente. */
function diFilo(f, pidFilo) {
  return (pidFilo != null && f.pid === pidFilo) || chiave(f.applicazione) === 'filo';
}

/** La finestra dal nome detto dal modello (titolo, applicazione o id) → { finestra } | { ambigue } | { nessuna } | { filo }. */
function trovaFinestra(finestre, detto, { pidFilo = null } = {}) {
  const tutte = Array.isArray(finestre) ? finestre : [];
  const d = chiave(detto);
  if (!d) return { nessuna: true };
  const per = (fn) => tutte.filter(fn);
  const gruppi = [
    per((f) => f.id === String(detto).trim()),
    per((f) => chiave(f.titolo) === d),
    per((f) => chiave(f.applicazione) === d),
    per((f) => chiave(`${f.applicazione} ${f.titolo}`).includes(d) || chiave(f.titolo).includes(d)),
  ];
  for (const g of gruppi) {
    if (!g.length) continue;
    if (g.some((f) => diFilo(f, pidFilo))) return { filo: true };
    const visibili = g.filter((f) => f.visibile !== false && !f.ridotta);
    const scelte = visibili.length ? visibili : g;
    if (scelte.length === 1) return { finestra: scelte[0] };
    return { ambigue: scelte };
  }
  return { nessuna: true };
}

function ruoloVoluto(r) {
  const k = minuscolo(r).trim();
  if (!k) return '';
  const n = ruoloNormale(k);
  return n !== 'altro' ? n : k.replace(/\s+/g, '-');
}

/** Il controllo per ruolo e nome (e `numero` fra gli uguali, da 1) → { nodo } | { assente } | { ambigui: n }. */
function risolviControllo(nodi, { ruolo, nome, numero } = {}) {
  const r = ruoloVoluto(ruolo);
  const n = chiave(nome);
  const candidati = (Array.isArray(nodi) ? nodi : []).filter((x) => x && x.id
    && (!r || x.ruolo === r)
    && (n ? chiave(x.nome) === n : !!r));
  if (!candidati.length) return { assente: true };
  if (Number.isInteger(numero) && numero >= 1) return numero <= candidati.length ? { nodo: candidati[numero - 1] } : { assente: true };
  return candidati.length === 1 ? { nodo: candidati[0] } : { ambigui: candidati.length };
}

/** Il testo del dialogo che contiene il nodo: un «OK» dentro «Eliminare 340 messaggi?» eredita da lì (§ 4.3). */
function testoDelDialogo(nodi, nodo) {
  const perId = new Map((Array.isArray(nodi) ? nodi : []).filter((x) => x && x.id).map((x) => [x.id, x]));
  let dialogo = null;
  for (let p = nodo, giri = 0; p && giri < 100; p = perId.get(p.genitore), giri++) {
    if (p !== nodo && p.ruolo === 'dialogo') { dialogo = p; break; }
  }
  if (!dialogo) return '';
  const dentro = (x) => {
    for (let p = perId.get(x.genitore), giri = 0; p && giri < 100; p = perId.get(p.genitore), giri++) if (p.id === dialogo.id) return true;
    return false;
  };
  const testi = [dialogo.nome];
  for (const x of perId.values()) if (x.ruolo === 'testo' && !x.isPassword && dentro(x)) testi.push(x.nome, x.valore);
  return testi.filter((t) => typeof t === 'string' && t.trim()).join(' ').slice(0, 2000);
}

const ruoloPerClassificatore = (n) => String((n && n.ruoloOriginale) || '').replace(/^ax/i, '');

const eBrowser = (finestra) => globalThis.SN_TARGET_CLASSIFY.eBrowser(finestra && finestra.applicazione);
const COME_INDIRIZZO = /^(?:[a-z][a-z0-9+.-]*:\S|localhost(?:[:/]|$)|(?:[^\s/:]+\.)+[^\s/:.]{2,}(?:[/:?#]|$))/i;

/** L'indirizzo aperto in un browser, letto dalla sua barra: il campo fuori dal documento il cui valore è un indirizzo
 *  (i nomi del campo cambiano con la lingua). '' se non c'è: allora targetClassify guarda il titolo. */
function indirizzoAperto(finestra, nodi) {
  const tutti = (Array.isArray(nodi) ? nodi : []).filter(Boolean);
  if (!tutti.length || !eBrowser(finestra)) return '';
  const perId = new Map(tutti.filter((x) => x.id).map((x) => [x.id, x]));
  const nellaPagina = (x) => {
    for (let p = perId.get(x.genitore), giri = 0; p && giri < 100; p = perId.get(p.genitore), giri++) if (p.ruolo === 'documento') return true;
    return false;
  };
  for (const x of tutti) {
    const valore = String(x.valore || '').trim();
    if ((x.ruolo === 'campo' || x.ruolo === 'tendina') && !x.isPassword && COME_INDIRIZZO.test(valore) && !nellaPagina(x)) return valore;
  }
  return '';
}

/** Quello che targetClassify legge: la finestra (e, in un browser, dove si trova), e il controllo se c'è. */
function bersaglio(finestra, nodo, nodi) {
  const url = indirizzoAperto(finestra, nodi);
  const base = { app: finestra.applicazione || '', window: finestra.titolo || '', resolvedBy: 'tree', ...(url ? { url } : {}) };
  if (!nodo) return { ...base, role: 'window', name: finestra.titolo || '', isPassword: false };
  return {
    ...base,
    role: ruoloPerClassificatore(nodo),
    name: nodo.nome || '',
    value: nodo.valore || '',
    isPassword: nodo.isPassword === true,
    dialogText: testoDelDialogo(nodi, nodo),
  };
}

const PESO = { 1: 1, 2: 2, 3: 3, floor: 4 };
const piuAlto = (a, b) => (PESO[b.level] > PESO[a.level] ? b : a);

/** Il livello del gesto sul bersaglio. Per una scrittura conta anche il testo: un numero di carta è pavimento ovunque, e
 *  un a capo fuori da un documento è un Invio, che in una chat o in un modulo invia. */
function classifica(b, gesto, nodo = null) {
  const C = globalThis.SN_TARGET_CLASSIFY;
  let d = C.classifyDetail(b, gesto.classe);
  if (gesto.nome === 'scrivi' && gesto.driver) {
    d = piuAlto(d, C.classifyDetail({ ...b, value: gesto.driver.testo }, gesto.classe));
    if (/[\r\n]/.test(gesto.driver.testo) && !(nodo && nodo.ruolo === 'documento')) d = piuAlto(d, { level: 3, reason: 'a-capo' });
  }
  return { livello: d.level, motivo: d.reason };
}

/** Chi è un controllo da una lettura all'altra: i gettoni del driver valgono una lettura sola, quindi contano ruolo, nome,
 *  i contenitori (senza la finestra, il cui titolo cambia da solo) e il posto fra gli uguali. */
function impronta(nodi, nodo) {
  if (!nodo) return null;
  const tutti = (Array.isArray(nodi) ? nodi : []).filter((x) => x && x.id);
  const perId = new Map(tutti.map((x) => [x.id, x]));
  const contenitori = [];
  for (let p = perId.get(nodo.genitore), giri = 0; p && p.genitore && giri < 100; p = perId.get(p.genitore), giri++) {
    contenitori.push(`${p.ruolo}:${chiave(p.nome)}`);
  }
  const uguali = tutti.filter((x) => x.ruolo === nodo.ruolo && chiave(x.nome) === chiave(nodo.nome));
  return [nodo.ruolo, chiave(nodo.nome), contenitori.join('/'), uguali.indexOf(nodo) + 1].join('|');
}

/** Il controllo che riceve la tastiera, se l'albero lo dice: il più interno fra quelli col fuoco. */
function fuocoDi(nodi) {
  const col = (Array.isArray(nodi) ? nodi : []).filter((x) => x && x.id && x.stato && x.stato.fuoco === true);
  return col.length ? col[col.length - 1] : null;
}

// Un tasto senza Ctrl, Alt o Cmd va al controllo col fuoco: Invio e spazio lo premono, il resto ci scrive (§ 4.3, § 4.4).
const TASTI_INVIO = new Set(['invio', 'enter', 'return', 'numpadenter', 'kp_enter']);
const TASTI_PREMI = new Set([...TASTI_INVIO, 'spazio', 'space', 'spacebar']);
const TASTI_CANCELLA = new Set(['canc', 'delete', 'del', 'cancella', 'backspace']);
const MOD = { ctrl: 'ctrl', control: 'ctrl', cmd: 'cmd', command: 'cmd', meta: 'cmd', win: 'cmd', super: 'cmd', alt: 'alt', option: 'alt', shift: 'shift', maiusc: 'shift' };

/** Il livello di un tasto: sul controllo col fuoco (o su quello indicato), e alcune combinazioni valgono per sé. */
function classificaTasto(finestra, gesto, fuoco, nodi) {
  const C = globalThis.SN_TARGET_CLASSIFY;
  const tasto = minuscolo(gesto.driver.tasto).replace(/\s+/g, '');
  const mod = new Set((gesto.driver.modificatori || []).map((m) => MOD[minuscolo(m).trim()] || minuscolo(m).trim()));
  const comando = mod.has('ctrl') || mod.has('cmd') || mod.has('alt');
  const suFuoco = fuoco ? bersaglio(finestra, fuoco, nodi) : null;
  const di = (d) => ({ livello: d.level, motivo: d.reason });
  // Il pavimento del contesto vale per qualunque tasto: password, terminali, impostazioni del sistema.
  for (const b of [suFuoco, bersaglio(finestra, null, nodi)]) {
    const d = b && C.classifyDetail(b, 'focus');
    if (d && d.level === 'floor') return di(d);
  }
  const incolla = (comando && tasto === 'v') || (mod.has('shift') && (tasto === 'insert' || tasto === 'ins'));
  if (incolla) return { livello: 3, motivo: 'tasto:incolla' };
  if (comando && TASTI_PREMI.has(tasto)) return { livello: 3, motivo: 'tasto:uscita' };
  if ((comando || mod.has('shift')) && TASTI_CANCELLA.has(tasto) && tasto !== 'backspace') return { livello: 3, motivo: 'tasto:distruttivi' };
  if (comando) return di(C.classifyDetail(bersaglio(finestra, null, nodi), 'key'));
  if (!suFuoco) return { livello: 3, motivo: 'fuoco-ignoto' };
  if (TASTI_INVIO.has(tasto) && fuoco.ruolo !== 'pulsante') {
    // Invio fuori da un pulsante preme il predefinito del dialogo (vale quanto il dialogo) e in un campo invia.
    let d = C.classifyDetail(suFuoco, 'click');
    if (suFuoco.dialogText) d = piuAlto(d, C.classifyDetail({ ...suFuoco, role: 'button', name: '' }, 'click'));
    if (fuoco.ruolo === 'campo') d = piuAlto(d, { level: 3, reason: 'tasto:uscita' });
    return di(d);
  }
  if (TASTI_PREMI.has(tasto)) return di(C.classifyDetail(suFuoco, 'click'));
  if (TASTI_CANCELLA.has(tasto) && fuoco.ruolo !== 'campo') return { livello: 3, motivo: 'tasto:distruttivi' };
  return di(C.classifyDetail(suFuoco, 'key'));
}

/** Cosa un tasto mette nel campo: { incolla } per Ctrl+V e Maiusc+Ins, { carattere } per un tasto che scrive, {} se no. */
function scritturaDelTasto(gesto) {
  if (!gesto || gesto.nome !== 'tasto' || !gesto.driver) return {};
  const grezzo = String(gesto.driver.tasto || '');
  const tasto = minuscolo(grezzo).replace(/\s+/g, '');
  const mod = new Set((gesto.driver.modificatori || []).map((m) => MOD[minuscolo(m).trim()] || minuscolo(m).trim()));
  const comando = mod.has('ctrl') || mod.has('cmd') || mod.has('alt');
  if ((comando && tasto === 'v') || (mod.has('shift') && (tasto === 'insert' || tasto === 'ins'))) return { incolla: true };
  if (comando) return {};
  if (['spazio', 'space', 'spacebar'].includes(tasto)) return { carattere: ' ' };
  return [...grezzo].length === 1 ? { carattere: grezzo } : {};
}

/** Quello che il gesto porta al campo (#783): il testo di una scrittura, gli appunti di un incolla, il carattere di un tasto.
 *  `appunti` li legge il main solo per un incolla. */
function testoDelGesto(gesto, appunti) {
  if (!gesto || gesto.errore) return '';
  if (gesto.nome === 'scrivi') return String((gesto.driver && gesto.driver.testo) || '');
  const t = scritturaDelTasto(gesto);
  if (t.incolla) return String(appunti() || '');
  return t.carattere || '';
}
const scrive = (gesto) => gesto.nome === 'scrivi' || !!(scritturaDelTasto(gesto).incolla || scritturaDelTasto(gesto).carattere);

/** Il livello di un gesto che porta fuori cose lette o sapute (`_exfil` e `_exfilDa`, dalla porta delle uscite):
 *  «conferma», salvo quando il testo torna nell'applicazione da cui viene (#783, § 8). Il pavimento resta pavimento. */
function conUscita(c, action, gesto, finestra) {
  if (c.livello === 'floor' || !scrive(gesto) || !action || !action._exfil) return c;
  const S = globalThis.SN_SCRITTURA_ALTRA_APP;
  const fuori = S ? S.fuoriDallApp(action._exfilDa, { applicazione: finestra.applicazione, finestra: finestra.titolo }) : [{}];
  if (!fuori.length) return c;
  return { livello: 3, motivo: 'exfil', da: S ? S.frase(fuori) : '' };
}

// A chi va un gesto che invia (#2187): i campi dei destinatari della finestra, con dentro le loro voci. Una scrittura non
// invia, salvo quando va a capo.
const INVIA = /(^|:)uscita$|^a-capo$/;
function destinatariDi(nodi, motivo) {
  if (!INVIA.test(String(motivo || ''))) return null;
  const tutti = (Array.isArray(nodi) ? nodi : []).filter((x) => x && x.id);
  const D = globalThis.SN_DESTINATARI;
  const campi = tutti.filter((x) => x.ruolo !== 'pulsante' && D.genereCampo(x.nome));
  const letti = campi.map((x) => ({ nomi: x.nome, testo: x.valore }));
  const perId = new Map(campi.map((x) => [x.id, x]));
  for (const x of tutti) if (perId.has(x.genitore)) letti.push({ nomi: perId.get(x.genitore).nome, testo: x.nome });
  return D.daCampi(letti);
}

// Cosa il pavimento ha incontrato, a parole per l'utente.
const PAVIMENTI = {
  password: 'un campo password o un gestore di password',
  terminale: 'un terminale, dove ogni tasto è un comando',
  accesso: 'la schermata di accesso del sistema',
  elevazione: 'una richiesta di permessi da amministratore',
  impostazioni: 'le impostazioni del sistema',
  pagamento: 'dati di pagamento',
  captcha: 'una verifica anti-robot',
  account: 'l\'eliminazione di un account',
  cestino: 'lo svuotamento definitivo di un cestino',
  accessi: 'la revoca di un accesso',
};
function frasePavimento(motivo) {
  const k = String(motivo || '').replace(/^pavimento:/, '');
  return PAVIMENTI[k] || 'una cosa che Filo non fa mai al posto tuo';
}

/** Quello che il popup ha mostrato vale all'atto solo se è ancora lì, uguale e non più rischioso (§ 4.5). */
function stessoBersaglio(mostrato, attuale) {
  if (!mostrato || !attuale) return { ok: false, perche: 'cambiato' };
  if (mostrato.idFinestra !== attuale.idFinestra || (mostrato.chi || null) !== (attuale.chi || null)
    || (mostrato.chiFuoco || null) !== (attuale.chiFuoco || null)
    || chiave(mostrato.ruolo) !== chiave(attuale.ruolo) || chiave(mostrato.nome) !== chiave(attuale.nome)
    // Un incolla vale per gli appunti che il riquadro ha mostrato (#783).
    || (mostrato.appunti ?? null) !== (attuale.appunti ?? null)
    || !globalThis.SN_DESTINATARI.uguali(mostrato.destinatari, attuale.destinatari)) {
    return { ok: false, perche: 'cambiato' };
  }
  if ((PESO[attuale.livello] || 4) > (PESO[mostrato.livello] || 4)) return { ok: false, perche: 'salito' };
  return { ok: true };
}

// L'albero per il modello: una riga per controllo, rientrata come nella finestra. I gruppi senza nome non dicono niente.
const MUTI = new Set(['gruppo', 'altro', 'barra-scorrimento']);
const TETTO_ALBERO = 40000;
function alberoInTesto(nodi, { tetto = TETTO_ALBERO } = {}) {
  const tutti = (Array.isArray(nodi) ? nodi : []).filter((x) => x && x.id);
  const conti = new Map();
  for (const x of tutti) { const k = `${x.ruolo}|${chiave(x.nome)}`; conti.set(k, (conti.get(k) || 0) + 1); }
  const visti = new Map();
  const righe = [];
  let usati = 0;
  let mostrati = 0;
  const utili = tutti.filter((x) => !(MUTI.has(x.ruolo) && !String(x.nome || '').trim()));
  for (const x of utili) {
    const k = `${x.ruolo}|${chiave(x.nome)}`;
    const n = (visti.get(k) || 0) + 1;
    visti.set(k, n);
    const nome = String(x.nome || '').replace(/\s+/g, ' ').trim();
    const valore = String(x.valore || '').replace(/\s+/g, ' ').trim();
    let riga = `${'  '.repeat(Math.min(12, Math.max(0, x.profondita || 0)))}- ${x.ruolo}${nome ? ` «${nome.slice(0, 200)}»` : ''}`;
    if (valore && valore !== nome) riga += ` = «${valore.length > 300 ? `${valore.slice(0, 299)}…` : valore}»`;
    if (x.stato && x.stato.abilitato === false) riga += ' (disattivato)';
    if (conti.get(k) > 1) riga += ` [numero ${n}]`;
    if (usati + riga.length + 1 > tetto) break;
    righe.push(riga);
    usati += riga.length + 1;
    mostrati += 1;
  }
  return { testo: righe.join('\n'), mostrati, totali: utili.length };
}

module.exports = {
  GESTI, gestoDi, trovaFinestra, risolviControllo, testoDelDialogo, bersaglio, eBrowser, classifica, classificaTasto, fuocoDi, frasePavimento, conUscita,
  scritturaDelTasto, testoDelGesto, destinatariDi,
  stessoBersaglio, impronta, alberoInTesto, diFilo, chiave, TETTO_ALBERO,
};
