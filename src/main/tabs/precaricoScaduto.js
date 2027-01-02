// Le pagine preparate prima del clic scadono quando l'utente (o Filo per lui) manda qualcosa al sito: un carrello
// preparato prima di «Metti nel carrello» si aprirebbe vuoto (#349.3). Cosa conta come invio lo dice la rete, cosa come
// gesto la scheda; i link li butta e li rifà src/content/precarico.js, la pagina intera paginaPrecostruita.js.

const Cookies = require('../services/cookies');
if (!globalThis.SN_PRECARICO) require('../../shared/precarico');
const { LIMITI } = globalThis.SN_PRECARICO;

const LEGGE = /^(?:GET|HEAD|OPTIONS)$/i;
const MODIFICATORI = /^(?:Shift|Control|Alt|Meta|AltGraph)/;

const schede = new Map(); // id della pagina → { wc, gesto: quando l'ultimo clic o tasto }
const inViaggio = new Map(); // richiesta → { sito, timer }
let suScaduto = () => {};

const sitoDi = (url) => {
  try { return Cookies.registrableOf(url) || new URL(url).hostname; } catch (_) { return ''; }
};
const sitoDellaScheda = (s) => { try { return s.wc.isDestroyed() ? '' : sitoDi(s.wc.getURL()); } catch (_) { return ''; } };
const chiaveDi = (d) => `${d.webContentsId || 'sw'}:${d.id}`;

function gesto(wc) {
  const s = wc && schede.get(wc.id);
  if (s) s.gesto = Date.now();
}

// Rotella e movimento non contano: un sito che legge con dei POST mentre si scorre butterebbe tutto di continuo.
function segui(wc) {
  if (schede.has(wc.id)) return;
  const { id } = wc;
  schede.set(id, { wc, gesto: 0 });
  wc.once('destroyed', () => schede.delete(id));
  const mouse = (_e, i) => { if (i && (i.type === 'mouseDown' || i.type === 'mouseUp' || i.type === 'gestureTap')) gesto(wc); };
  wc.on('input-event', mouse);
  // `input-event` vede solo la pagina principale: questo anche i riquadri.
  wc.on('before-mouse-event', mouse);
  wc.on('before-input-event', (_e, i) => { if (i && i.type === 'keyDown' && !MODIFICATORI.test(String(i.key || ''))) gesto(wc); });
}

const recente = (s) => Date.now() - s.gesto < LIMITI.AZIONE_DOPO_GESTO_MS;

// Il sito le cui pagine preparate non valgono più per questa richiesta, '' se non ne fa scadere.
function sitoCheCambia(d) {
  if (!d || LEGGE.test(String(d.method || 'GET')) || d.resourceType === 'ping' || Cookies.isTrackerUrl(d.url)) return '';
  const arrivo = sitoDi(d.url);
  // Un modulo che apre una pagina è sempre un gesto, anche quando la risposta va in una scheda nuova.
  if (d.resourceType === 'mainFrame') return arrivo;
  if (d.webContentsId) {
    const s = schede.get(d.webContentsId);
    return s && recente(s) ? sitoDellaScheda(s) : '';
  }
  // Passata dal lavoratore del sito, la richiesta non dice da quale pagina viene.
  return [...schede.values()].some((s) => recente(s) && sitoDellaScheda(s) === arrivo) ? arrivo : '';
}

const inCorso = (url) => { const sito = sitoDi(url); return !!sito && [...inViaggio.values()].some((x) => x.sito === sito); };

function scade(sito, url) {
  suScaduto(sito);
  const { MSG } = globalThis.SN_MSG;
  const aperto = inCorso(url);
  for (const s of schede.values()) {
    if (sitoDellaScheda(s) !== sito) continue;
    try { s.wc.send('filo:broadcast', { type: MSG.PRECARICO_SCADUTO, inCorso: aperto }); } catch (_) {}
  }
}

function finita(k) {
  const x = inViaggio.get(k);
  if (!x) return;
  clearTimeout(x.timer);
  inViaggio.delete(k);
  scade(x.sito, x.url);
}

Cookies.osservaRichieste((d) => {
  const sito = sitoCheCambia(d);
  const k = sito && chiaveDi(d);
  if (!sito || inViaggio.has(k)) return;
  // Una risposta che non arriva mai non tiene spento il precarico.
  const timer = setTimeout(() => finita(k), LIMITI.AZIONE_ATTESA_MAX_MS);
  timer.unref?.();
  let url = d.url;
  if (sitoDi(url) !== sito) url = schede.get(d.webContentsId).wc.getURL();
  inViaggio.set(k, { sito, url, timer });
  scade(sito, url);
}, (d) => { if (d) finita(chiaveDi(d)); });

module.exports = { segui, gesto, inCorso, sitoDi, quandoScade: (fn) => { suScaduto = fn; } };
