// Gli schermi e le finestre delle altre app da offrire a chi sceglie cosa mostrare (la registrazione e i siti che chiedono
// lo schermo), e quando la scelta passa invece dal selettore del sistema. Un elenco solo per tutti e due: chi lo corregge
// li corregge insieme. Prove: tests/unit/fontiSchermo.test.mjs.

const os = require('node:os');
const { sessioneWayland } = require('./schermo');

// 'mac': da macOS 15 (Darwin 24) lo schermo si sceglie nella finestra di macOS. 'wayland': le finestre delle altre app
// non si elencano, e la richiesta stessa apre il selettore del sistema (come per la cattura). '': l'elenco di Filo.
function selettore({ piattaforma = process.platform, versione = os.release(), env = process.env } = {}) {
  if (piattaforma === 'darwin') return Number(String(versione).split('.')[0]) >= 24 ? 'mac' : '';
  return sessioneWayland(env, piattaforma) ? 'wayland' : '';
}

function nomeSchermo(i, quanti) { return quanti > 1 ? `Schermo ${i + 1}` : 'Schermo intero'; }

const immagine = (t) => { try { return t && !t.isEmpty() ? t.toDataURL() : ''; } catch (_) { return ''; } };

// `proprie`: gli id delle finestre di Filo da non offrire. → { schermi, finestre }: [{ id, tipo, nome, anteprima, sorgente }]
async function elenca({ anteprima, proprie = new Set(), capturer = null } = {}) {
  const dc = capturer || require('electron').desktopCapturer;
  // Schermi e finestre si chiedono a parte: su Linux, a richiesta in corso, la lista insieme tornava vuota.
  const prendi = (tipo) => Promise.resolve(dc.getSources({ types: [tipo], thumbnailSize: anteprima })).catch(() => []);
  const lista = (await Promise.all([prendi('screen'), prendi('window')])).flat();
  const schermi = lista.filter((f) => String(f.id).startsWith('screen:'));
  return {
    schermi: schermi.map((f, i) => ({ id: f.id, tipo: 'schermo', nome: nomeSchermo(i, schermi.length), anteprima: immagine(f.thumbnail), sorgente: f })),
    finestre: lista.filter((f) => String(f.id).startsWith('window:') && !proprie.has(f.id) && String(f.name || '').trim())
      .map((f) => ({ id: f.id, tipo: 'finestra', nome: String(f.name), anteprima: immagine(f.thumbnail), sorgente: f })),
  };
}

// Su Wayland: una richiesta sola, che apre il selettore del sistema e torna con quello che l'utente ha scelto (null se
// l'ha chiuso). Due richieste aprirebbero il selettore due volte.
async function dalSelettore({ capturer = null } = {}) {
  const dc = capturer || require('electron').desktopCapturer;
  try {
    const l = await dc.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 }, fetchWindowIcons: false });
    return (l || [])[0] || null;
  } catch (_) { return null; }
}

// La voce che sui siti prende il posto di schermi e finestre quando sceglie il selettore del sistema: al clic, dalSelettore().
const VOCE_SELETTORE = Object.freeze({ id: 'selettore', tipo: 'selettore', nome: 'Schermo o finestra…', anteprima: '', aiuto: 'Lo scegli nel selettore del sistema' });

module.exports = { selettore, elenca, dalSelettore, nomeSchermo, VOCE_SELETTORE };
