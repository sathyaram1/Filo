// Come si chiedono al sistema schermi e finestre, per tutti quelli che li usano: la registrazione, i siti che chiedono lo
// schermo e Filo che guarda (schermo.js). Qui anche quando la scelta passa dal selettore del sistema. Chi corregge una
// regola la corregge per tutti. Prove: tests/unit/fontiSchermo.test.mjs.

const os = require('node:os');

const RIPROVE = 2;
const PAUSA = 250;

// Chromium su Linux cattura dal selettore del sistema (PipeWire) quando la sessione è Wayland, anche con Filo su X:
// lì non si elencano le finestre, e ogni cattura apre il selettore.
function sessioneWayland(env = process.env, piattaforma = process.platform) {
  if (piattaforma !== 'linux') return false;
  return String(env.XDG_SESSION_TYPE || '').toLowerCase() === 'wayland' && !!env.WAYLAND_DISPLAY;
}

// 'mac': da macOS 15 (Darwin 24) lo schermo si sceglie nella finestra di macOS. 'wayland': le finestre delle altre app
// non si elencano, e la richiesta stessa apre il selettore del sistema (come per la cattura). '': l'elenco di Filo.
function selettore({ piattaforma = process.platform, versione = os.release(), env = process.env } = {}) {
  if (piattaforma === 'darwin') return Number(String(versione).split('.')[0]) >= 24 ? 'mac' : '';
  return sessioneWayland(env, piattaforma) ? 'wayland' : '';
}

const richiesta = (dc, anteprima) => (tipi) => dc.getSources({ types: tipi, thumbnailSize: anteprima || { width: 0, height: 0 }, fetchWindowIcons: false });

// Un tipo per richiesta (#778.2): su X11 schermi e finestre chiesti insieme tornavano vuoti quasi una volta su due, lo
// schermo da solo mai. Una risposta vuota non è vera (ci sono sempre uno schermo e le finestre di Filo): si richiede, con
// una pausa. Dove l'elenco è vuoto davvero (X senza gestore delle finestre) ogni richiesta di finestre costa tre secondi:
// chi aspetta la risposta le chiede una volta (`volte: 1`). `prendi(tipi)`: la richiesta al sistema, o quella finta.
async function perTipo(tipo, prendi, { volte = 1 + RIPROVE, pausaPrima = false } = {}) {
  let l = [];
  for (let i = 0; i < volte && !l.length; i++) {
    if (i > 0 || pausaPrima) await new Promise((ok) => setTimeout(ok, PAUSA));
    l = ((await prendi([tipo])) || []).filter((f) => String(f.id).startsWith(`${tipo}:`));
  }
  return l;
}

function nomeSchermo(i, quanti) { return quanti > 1 ? `Schermo ${i + 1}` : 'Schermo intero'; }

const immagine = (t) => { try { return t && !t.isEmpty() ? t.toDataURL() : ''; } catch (_) { return ''; } };

// `proprie`: gli id delle finestre di Filo da non offrire. → { schermi, finestre }: [{ id, tipo, nome, anteprima, sorgente }]
// Le finestre una volta sola: l'elenco lo aspetta chi sceglie.
async function elenca({ anteprima, proprie = new Set(), capturer = null } = {}) {
  const prendi = richiesta(capturer || require('electron').desktopCapturer, anteprima);
  const sicura = (tipi) => Promise.resolve().then(() => prendi(tipi)).catch(() => []);
  const [schermi, lista] = await Promise.all([perTipo('screen', sicura), perTipo('window', sicura, { volte: 1 })]);
  return {
    schermi: schermi.map((f, i) => ({ id: f.id, tipo: 'schermo', nome: nomeSchermo(i, schermi.length), anteprima: immagine(f.thumbnail), sorgente: f })),
    finestre: lista.filter((f) => !proprie.has(f.id) && String(f.name || '').trim())
      .map((f) => ({ id: f.id, tipo: 'finestra', nome: String(f.name), anteprima: immagine(f.thumbnail), sorgente: f })),
  };
}

// Su Wayland: una richiesta sola, che apre il selettore del sistema e torna con quello che l'utente ha scelto (null se
// l'ha chiuso). Due richieste aprirebbero il selettore due volte.
async function dalSelettore({ capturer = null, anteprima = null, prendi = null } = {}) {
  try {
    const l = await (prendi || richiesta(capturer || require('electron').desktopCapturer, anteprima))(['screen', 'window']);
    return (l || [])[0] || null;
  } catch (_) { return null; }
}

// La voce che sui siti prende il posto di schermi e finestre quando sceglie il selettore del sistema: al clic, dalSelettore().
const VOCE_SELETTORE = Object.freeze({ id: 'selettore', tipo: 'selettore', nome: 'Schermo o finestra…', anteprima: '', aiuto: 'Lo scegli nel selettore del sistema' });

module.exports = { selettore, sessioneWayland, perTipo, elenca, dalSelettore, nomeSchermo, VOCE_SELETTORE, RIPROVE, PAUSA };
