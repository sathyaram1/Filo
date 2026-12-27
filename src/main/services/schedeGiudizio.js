// Una scheda aperta da una pagina col clic dell'utente: la voleva, o è pubblicità che sfrutta il clic (#3254)? Qui stanno
// istruzioni, domanda, lettura della risposta e memoria per coppia di siti; non nasconde né chiude schede: lo fa
// src/main/tabs/schedeInGiudizio.js. Il banco che lo tara: tests/banco/schede-giudizio.mjs.

if (!globalThis.SN_ESTERNO) require('../../shared/contenutoEsterno.js');
if (!globalThis.SN_STESSO_SITO) require('../../shared/stessoSito.js');
const { memoria, inutileRiprovare, PAUSA_GUASTO_MS } = require('./giudiziRicordati');
const { indirizzoPerModello } = require('./indirizzoPerModello');
const Scritto = require('./scrittoDallUtente');

const LIMITI = Object.freeze({
  // Oltre, la scheda compare come senza giudizio: chi ha cliccato non aspetta un modello lento.
  ATTESA_MS: 1500,
  // La risposta arrivata dopo serve ancora: si ricorda per la volta dopo.
  RISPOSTA_MS: 15000,
  // Senza modello o senza crediti ogni chiamata fallirebbe uguale: intanto le schede non si nascondono nemmeno.
  PAUSA_GUASTO_MS,
  TITOLO: 160,
  TESTO: 80,
  RICORDATE: 20000,
});
const CHIAVE = 'sn_schede_giudizi';
const VOLUTA = 'voluta';
const PUBBLICITA = 'pubblicita';

const ISTRUZIONI = [
  'Una pagina web ha aperto una scheda nuova al clic o al tasto dell\'utente. Di\' se la scheda è quella che il gesto '
    + 'chiedeva («voluta») o se la pagina ha sfruttato il gesto per aprire tutt\'altro («pubblicita»).',
  'ATTENZIONE: «pubblicita» non vuol dire che la scheda mostra una pubblicità. Chi clicca un annuncio vuole vederlo, e '
    + 'quella scheda è «voluta»: anche da un giornale, anche se passa da una rete pubblicitaria (doubleclick, '
    + 'googlesyndication, 2mdn, taboola, outbrain), e anche se è un articolo consigliato a pagamento.',
  'Quello che conta è se la scheda mantiene ciò che l\'utente ha toccato, non che tipo di sito è. Nell\'ordine:\n'
    + '1. Porta a un servizio noto a cui le pagine mandano di proposito (social, chat, videochiamate, calendari, '
    + 'documenti e file condivisi, mappe, pagamenti, donazioni, negozi di app): voluta, anche se il testo toccato è generico '
    + 'o manca.\n'
    + '2. Porta a ciò che il testo toccato promette, che sia un sito chiamato per nome, un negozio, un programma, un '
    + 'sondaggio, una scommessa o un investimento: voluta, qualunque sia la categoria. Basta che il tipo di sito sia quello '
    + 'promesso: il pulsante non deve nominarlo.\n'
    + '3. Il testo toccato è un annuncio (nomina una marca o un\'offerta, è il titolo di un articolo, o è un pulsante '
    + 'dentro il riquadro di una rete pubblicitaria) e la scheda porta a quella marca o a una rete di annunci o di '
    + 'affiliazione nota: voluta. La rete conta i clic e poi manda alla marca, quindi il suo indirizzo non la nomina.\n'
    + '4. Porta a un grande negozio o a un sito di viaggi: voluta; pubblicità solo se il clic è caduto su un video o su uno '
    + 'spazio vuoto, o in un sito di film, musica o album.\n'
    + '5. Altrimenti il gesto non c\'entra con la meta (rete pubblicitaria, scommesse, incontri, investimenti, sondaggi, '
    + 'premi, programmi, promozioni, un dominio senza senso o estraneo alla pagina): pubblicità.',
  'Esempi:\n'
    + '- giornale, testo «Scarpe Rossi al 50%», rete di annunci: voluta\n'
    + '- giornale, pulsante «Compra ora» nel riquadro di una rete di annunci, rete di annunci: voluta\n'
    + '- giornale, testo «Dormire bene in tre mosse», rete di annunci: voluta\n'
    + '- confronto di quote, pulsante «Punta ora», sito di scommesse: voluta\n'
    + '- scheda di un programma, testo «Sito ufficiale», dominio mai sentito: voluta\n'
    + '- sito personale, pulsante senza testo o «CV», documento condiviso: voluta\n'
    + '- film, pulsante «Play» o clic sul video, sito di scommesse o rete di annunci: pubblicita\n'
    + '- ricette, spazio vuoto o riga di testo della ricetta, rete di annunci o sito estraneo: pubblicita\n'
    + '- convertitore di musica, pulsante «Download» o «Cerca», sondaggio o trading: pubblicita',
  'Un codice di affiliazione o di campagna (utm_, tag, aff, un rinvio che conta i clic) da solo non dice niente: '
    + 'lo portano anche le schede volute. «…» e «#» stanno per parole e numeri tolti da Filo, che toglie quasi tutto: '
    + 'non sono un indizio. Nemmeno un titolo che manca o un sito personale dicono niente.',
  'Di\' «pubblicita» solo quando il gesto e la meta non c\'entrano niente fra loro; se c\'è un legame, o nel dubbio, è '
    + '«voluta». Rispondi con una sola parola: voluta oppure pubblicita.',
].join('\n\n');

const unaRiga = (s, max) => {
  // Gli a capo e i separatori di riga scriverebbero una riga finta fra quelle di Filo.
  const t = String(s == null ? '' : s).replace(/[\s\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

const S = () => globalThis.SN_STESSO_SITO;
const sitoDi = (url) => {
  if (!/^https?:/i.test(String(url || ''))) return '';
  try { return S().sitoDi(url) || new URL(url).host; } catch (_) { return ''; }
};

// ── il gesto ────────────────────────────────────────────────────────────────
// Le parole le scrive Filo da un elenco chiuso; dalla pagina arriva solo il testo dell'elemento toccato.
const COSA = Object.freeze({
  pulsante: 'un pulsante', collegamento: 'un collegamento', immagine: 'un\'immagine', paragrafo: 'un testo della pagina',
  vuoto: 'uno spazio vuoto', video: 'il lettore di un video', campo: 'un campo da compilare', scelta: 'una casella o un menu a tendina',
});

function gestoInParole(gesto) {
  const g = gesto && typeof gesto === 'object' ? gesto : {};
  const cosa = Object.prototype.hasOwnProperty.call(COSA, g.tipo) ? COSA[g.tipo] : '';
  const testo = unaRiga(g.testo, LIMITI.TESTO);
  const base = g.tasto
    ? (g.tipo === 'campo' ? 'un tasto premuto in un campo da compilare' : cosa ? `un tasto premuto su ${cosa}` : 'un tasto premuto nella pagina')
    : (cosa ? `un clic su ${cosa}` : 'un clic, non si sa su cosa');
  return testo ? `${base}: «${testo}»` : base;
}

// Il testo toccato è l'indirizzo a cui porta la scheda, scritto a schermo senza un collegamento vero (le chat, le note,
// le lavagne): conta il sito, perché a schermo il resto è spesso accorciato e l'arrivo ha codici suoi. PURA.
function eIndirizzoToccato(gesto, url) {
  const t = String((gesto && gesto.indirizzo) || '');
  if (!t || !/^https?:/i.test(String(url || ''))) return false;
  try { return S().stessoSito(new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`).href, url); } catch (_) { return false; }
}

// Senza un titolo suo una pagina porta il proprio indirizzo, che può contenere di tutto.
const titoloVero = (titolo, pagina) => {
  const t = String(titolo || '').trim();
  const nudo = (s) => { let x = s; try { x = decodeURI(s); } catch (_) {} return x.replace(/^https?:\/\//i, '').replace(/\/$/, ''); };
  return t && nudo(pagina || '').startsWith(nudo(t)) && t.includes('/') ? '' : t;
};

// `scritte`: le parole che l'utente ha scritto in quel sito (scrittoDallUtente.js), che il sito può ripetere. PURA.
function domanda({ pagina, titolo, gesto, url, scritte = [] } = {}) {
  const sue = [...scritte, ...Scritto.nellIndirizzo(pagina)];
  const detta = Scritto.copri(titoloVero(titolo, pagina), sue);
  const suo = gesto && typeof gesto === 'object' ? { ...gesto, testo: Scritto.copri(gesto.testo, sue) } : gesto;
  const righe = [
    `Sito della pagina: ${sitoDi(pagina) || '(sconosciuto)'}`,
    `Titolo della pagina: ${unaRiga(detta, LIMITI.TITOLO) || '(nessuno)'}`,
    `Gesto dell'utente: ${gestoInParole(suo)}`,
  ];
  const riquadro = gesto && gesto.riquadro ? sitoDi(gesto.riquadro) : '';
  if (riquadro && riquadro !== sitoDi(pagina)) righe.push(`Il gesto è caduto in un riquadro di: ${riquadro}`);
  const detto = [unaRiga(detta, LIMITI.TITOLO), unaRiga(suo && suo.testo, LIMITI.TESTO), riquadro];
  righe.push(`Indirizzo della scheda: ${indirizzoPerModello(url, { detto, pagina })}`);
  return [
    { role: 'system', content: ISTRUZIONI },
    { role: 'user', content: globalThis.SN_ESTERNO.imbusta({ tipo: 'SCHEDA_DA_GIUDICARE', testo: righe.join('\n'), conIntestazione: true }) },
  ];
}

// 'voluta', 'pubblicita' o null: una risposta fuori dall'elenco, o che le dice tutte e due, vale come nessuna. PURA.
function leggiRisposta(testo) {
  const t = String(testo || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const si = /\bvoluta\b/.test(t) && !/\bnon\s+voluta\b/.test(t);
  const no = /\bpubblicita\b/.test(t);
  if (si === no) return null;
  return si ? VOLUTA : PUBBLICITA;
}

// ── la memoria ──────────────────────────────────────────────────────────────
let acceso = true;
let chiamaModello = null;
const ricordo = memoria({
  chiave: CHIAVE, campo: 'coppie', massimo: LIMITI.RICORDATE, attesaMs: 500, valida: (v) => v === VOLUTA || v === PUBBLICITA,
});
let tetto = null;
let fermoFino = 0;
const inVolo = new Map();
// Quello che si impara in una finestra in incognito vive con lei, mai sul disco.
const inIncognito = new WeakMap();

const coppia = (pagina, url) => {
  const a = sitoDi(pagina); const b = sitoDi(url);
  return a && b ? `${a}\t${b}` : '';
};

// `finestra`: chi tiene le schede in incognito (il TabManager), null per una finestra normale.
function ricorda(k, esito, finestra = null) {
  if (!k) return;
  if (finestra) {
    if (!inIncognito.has(finestra)) inIncognito.set(finestra, new Map());
    inIncognito.get(finestra).set(k, esito);
    return;
  }
  ricordo.carica().then(() => { ricordo.metti(k, esito); ricordo.salva(); }).catch(() => {});
}

// Il giudizio già dato per questa coppia di siti, o null. Sincrono: lo chiede il gestore delle finestre.
function noto(pagina, url, { finestra = null } = {}) {
  const k = coppia(pagina, url);
  if (!k) return null;
  const suo = finestra && inIncognito.get(finestra);
  if (suo && suo.has(k)) return suo.get(k);
  return (ricordo.voci && ricordo.voci.get(k)) || null;
}

// «Apri» sull'avviso: l'utente la voleva, e la volta dopo si apre senza chiedere.
function segnaVoluta(pagina, url, { finestra = null } = {}) {
  ricorda(coppia(pagina, url), VOLUTA, finestra);
}

// ── il giudizio ─────────────────────────────────────────────────────────────
// Vero se una scheda va nascosta e giudicata: l'interruttore è acceso, e una chiamata può servire a qualcosa.
function attivo() { return acceso && !!chiamaModello && Date.now() >= fermoFino; }

// Il giudizio parte da una pagina: una che apre un sito diverso a ogni tasto non spende senza limite.
function oltreIlTetto(wc) {
  if (!tetto) tetto = require('./tettoAutomatiche').crea();
  return !!tetto.ferma({ action: 'page_tab_judge' }, wc);
}

async function chiama(dati) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), LIMITI.RISPOSTA_MS);
  try { return leggiRisposta(await chiamaModello(domanda(dati), ctl.signal)); } finally { clearTimeout(timer); }
}

// 'voluta', 'pubblicita' o null (nessun giudizio: la scheda compare come oggi). `wc`: la pagina che apre.
async function giudica({ pagina, titolo, gesto, url, scritte }, { finestra = null, wc = null } = {}) {
  const k = coppia(pagina, url);
  if (!k) return null;
  await ricordo.carica();
  const gia = noto(pagina, url, { finestra });
  if (gia) return gia;
  if (!attivo()) return null;
  let privacy = 'campi';
  try { privacy = await globalThis.SN_DELICATE.chiede(pagina, { incognito: !!finestra, tipo: 'testo', wc }); } catch (_) {}
  if (privacy) return null;
  // Due aperture insieme verso la stessa coppia fanno una domanda; quelle in incognito non si mischiano con le altre.
  const volo = finestra ? null : inVolo.get(k);
  if (volo) return volo;
  if (oltreIlTetto(wc)) return null;
  const giro = chiama({ pagina, titolo, gesto, url, scritte }).then((esito) => {
    // «Apri» premuto mentre il modello rispondeva vince.
    const deciso = noto(pagina, url, { finestra });
    if (esito && !deciso) ricorda(k, esito, finestra);
    return deciso || esito;
  }, (e) => {
    if (inutileRiprovare(e)) fermoFino = Date.now() + LIMITI.PAUSA_GUASTO_MS;
    return null;
  });
  if (finestra) return giro;
  inVolo.set(k, giro);
  try { return await giro; } finally { inVolo.delete(k); }
}

// Cancellare la cronologia cancella anche queste coppie: dicono dove l'utente è stato. `pagine.sito` ne toglie uno solo.
async function dimentica(pagine) {
  const sito = pagine && pagine.sito ? String(pagine.sito) : '';
  const E = globalThis.SN_FILO_EVENTI;
  const suo = sito && E && typeof E.delSito === 'function';
  await ricordo.togli(suo ? (k) => k.split('\t').some((s) => E.delSito(`https://${s}/`, sito)) : null);
}

function configureFromSettings(settings) {
  const s = settings && settings.schedePagine;
  acceso = !(s && s.giudizio === false);
  // Cambiate le preferenze, forse anche il modello o la chiave: un guasto di prima non vale più.
  fermoFino = 0;
  if (acceso) ricordo.carica().catch(() => {});
}

function usaModello(fn) { chiamaModello = typeof fn === 'function' ? fn : null; }

let attesa = LIMITI.ATTESA_MS;
const attesaMs = () => attesa;

let modelloVero;
const _perProve = {
  // Una prova che guarda la scheda ancora nascosta decide lei quando il giudizio finisce, non la velocità della macchina.
  attendi(ms) { attesa = ms; },
  usaModelloFinto(fn) { if (modelloVero === undefined) modelloVero = chiamaModello; chiamaModello = fn; fermoFino = 0; },
  ripristina() { if (modelloVero !== undefined) { chiamaModello = modelloVero; modelloVero = undefined; } fermoFino = 0; },
  azzera() { ricordo.azzera(); tetto = null; fermoFino = 0; acceso = true; inVolo.clear(); },
};

const api = {
  LIMITI, VOLUTA, PUBBLICITA, ISTRUZIONI, COSA, indirizzoPerModello, eIndirizzoToccato, gestoInParole, domanda, leggiRisposta, sitoDi,
  noto, segnaVoluta, giudica, attesaMs, attivo, dimentica, configureFromSettings, usaModello, _perProve,
};
globalThis.SN_SCHEDE_GIUDIZIO = api;
module.exports = api;
