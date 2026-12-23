// L'immagine presa da una pagina e lasciata in una chat di Filo (#1623.1): arriva come indirizzo, e si scarica per conto
// della scheda da cui è partita (sessione, cookie, Referer), che il preload delle pagine segnala al dragstart; senza quel
// segno, per conto di chi la riceve. Mai un rilascio muto: chi non la ottiene riceve il motivo in parole sue.

'use strict';

// Un trascinamento si chiude in secondi; dieci minuti tengono anche chi si ferma a metà a leggere.
const VALIDO_MS = 10 * 60 * 1000;
const DATA_IMMAGINE = /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i;
let partito = null;

function vivo(sender) {
  const wc = sender && sender.wc;
  try { return !!wc && !wc.isDestroyed(); } catch (_) { return false; }
}

// Dal preload della pagina, su un dragstart vero di una sua <img>.
function ricorda(sender, url) {
  const u = String(url || '');
  if (!/^https?:\/\//i.test(u) || u.length > 8192 || !vivo(sender)) return;
  partito = { url: u, sender, quando: Date.now() };
}

function motivo(esito) {
  const e = esito || {};
  const err = String(e.error || '');
  if (e.notImage) return 'a quell’indirizzo non c’è un’immagine';
  if (e.tooBig) return 'è più grande di 64 MB';
  if (/timeout/i.test(err)) return 'il sito non ha risposto in tempo';
  if (/^HTTP 4\d\d/.test(err)) return 'il sito non la dà a chi la chiede da fuori la pagina';
  if (/^HTTP 5\d\d/.test(err)) return 'il sito ha avuto un problema';
  if (/blocked|bad-url|scheme/i.test(err)) return 'da qui quell’indirizzo non si può aprire';
  return 'il sito non si è raggiunto';
}

// `ripiego`: chi la chiede (la chat che l'ha ricevuta, o la scheda davanti). Torna { ok, dataUrl } o { ok: false, motivo }.
// `perUnSito`: a chiedere è un sito, e i byte tornano a lui: si scarica per conto suo con quelle regole, mai per conto
// della scheda da cui è partito il trascinamento, che sarebbe un'altra (#1822).
async function scarica(url, ripiego, { perUnSito = null } = {}) {
  const u = String(url || '').trim();
  if (/^data:/i.test(u)) return DATA_IMMAGINE.test(u) ? { ok: true, dataUrl: u } : { ok: false, motivo: 'a quell’indirizzo non c’è un’immagine' };
  // Una copia di Filo (una foto della chat trascinata nel campo, #2272.1) si legge dal disco, ma solo per una pagina di
  // Filo: a un sito direbbe quali immagini ci sono sul computer.
  const Copie = require('./services/copieIcone');
  if (Copie.eCopia(u)) {
    const dataUrl = perUnSito ? '' : await Copie.comeDato(u);
    return dataUrl ? { ok: true, dataUrl } : { ok: false, motivo: perUnSito ? 'da qui quell’indirizzo non si può aprire' : 'l’immagine non c’è più' };
  }
  if (!/^https?:\/\//i.test(u)) return { ok: false, motivo: 'da qui quell’indirizzo non si può aprire' };
  const dalla = !perUnSito && partito && partito.url === u && Date.now() - partito.quando < VALIDO_MS && vivo(partito.sender) ? partito.sender : null;
  const sender = dalla || ripiego;
  if (!vivo(sender)) return { ok: false, motivo: 'la pagina da cui veniva è stata chiusa' };
  let esito;
  try {
    esito = await require('./services/handlers/misc').byteImmagineRemota({ sender, url: u, politiche: [], perUnSito });
  } catch (e) {
    esito = { ok: false, error: e && e.message };
  }
  if (esito && esito.ok && typeof esito.dataUrl === 'string') return { ok: true, dataUrl: esito.dataUrl };
  return { ok: false, motivo: motivo(esito) };
}

module.exports = { ricorda, scarica, motivo };
