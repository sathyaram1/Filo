// Le pagine preparate prima del clic scadono quando l'utente (o Filo per lui) manda qualcosa al sito: un carrello
// preparato prima di «Metti nel carrello» si aprirebbe vuoto (#349.3). Cosa conta come invio lo dice la rete, cosa come
// gesto la scheda; i link li butta e li rifà src/content/precarico.js, la pagina intera paginaPrecostruita.js.

const Cookies = require('../services/cookies');
const { scrive, invio, sitoDi, vieneDa } = require('../services/inviiDellaPagina');
if (!globalThis.SN_PRECARICO) require('../../shared/precarico');
const { LIMITI } = globalThis.SN_PRECARICO;

const MODIFICATORI = /^(?:Shift|Control|Alt|Meta|AltGraph)/;
// Con cosa un sito fa un'azione senza mandare dati. Le immagini e gli stili che arrivano dopo un clic non ne sono una.
const LETTURE_CHE_FANNO = new Set(['xhr', 'mainFrame', 'subFrame']);
// Il precarico di un link si presenta come una pagina aperta, ma senza chi l'ha chiesta: contarlo lo farebbe scadere e
// rifare da capo senza fine.
const lettura = (d) => !scrive(d) && LETTURE_CHE_FANNO.has(d.resourceType) && !!d.initiatorOrigin;

const schede = new Map(); // id della pagina → { wc, gesto: quando l'ultimo clic o tasto, azione: era su un pulsante d'azione }
const inViaggio = new Map(); // richiesta → { sito, timer, oltre: aspettata troppo }
let suScaduto = () => {};

const indirizzoDi = (s) => { try { return s.wc.isDestroyed() ? '' : s.wc.getURL(); } catch (_) { return ''; } };
const sitoDellaScheda = (s) => sitoDi(indirizzoDi(s));
const chiaveDi = (d) => `${d.webContentsId || 'sw'}:${d.id}`;

function gesto(wc) {
  const s = wc && schede.get(wc.id);
  if (s) Object.assign(s, { gesto: Date.now(), azione: false });
}
// La pagina ha visto il clic appena arrivato cadere su un pulsante che dice un'azione («Aggiungi», «Rimuovi»).
function azione(wc) {
  const s = wc && schede.get(wc.id);
  if (s) s.azione = true;
}

// Rotella e movimento non contano: un sito che legge con dei POST mentre si scorre butterebbe tutto di continuo.
function segui(wc) {
  if (schede.has(wc.id)) return;
  const { id } = wc;
  schede.set(id, { wc, gesto: 0, azione: false });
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
  if (!d || Cookies.isTrackerUrl(d.url)) return '';
  // Un modulo che apre una pagina è sempre un gesto, anche quando la risposta va in una scheda nuova.
  if (invio(d) && d.resourceType === 'mainFrame') return sitoDi(d.url);
  // C'è chi mette nel carrello con una lettura: conta solo se l'ultimo gesto era su un pulsante che lo dice.
  const conta = invio(d) ? recente : !scrive(d) && LETTURE_CHE_FANNO.has(d.resourceType) ? (s) => recente(s) && s.azione : null;
  const da = conta && [...schede.values()].find((s) => conta(s) && vieneDa(d, s.wc.id, indirizzoDi(s)));
  return da ? sitoDellaScheda(da) : '';
}

const inCorso = (sito) => [...inViaggio.values()].some((x) => x.sito === sito && !x.oltre);

function scade(sito) {
  suScaduto(sito);
  const { MSG } = globalThis.SN_MSG;
  const aperto = inCorso(sito);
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
  scade(x.sito);
}

Cookies.osservaRichieste((d) => {
  const sito = sitoCheCambia(d);
  const k = sito && chiaveDi(d);
  if (!sito || inViaggio.has(k)) return;
  // Una risposta che non arriva mai non tiene spento il precarico.
  const x = { sito, oltre: false };
  x.timer = setTimeout(() => { x.oltre = true; scade(sito); }, LIMITI.AZIONE_ATTESA_MAX_MS);
  x.timer.unref?.();
  inViaggio.set(k, x);
  scade(sito);
}, (d) => { if (d) finita(chiaveDi(d)); });

module.exports = { segui, gesto, azione, inCorso, sitoDi, quandoScade: (fn) => { suScaduto = fn; } };
