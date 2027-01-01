// Le righe che la proposta sotto un campo mostra (#1762): email dell'account, accessi salvati per quel sito, indirizzi, carte.
// Il segreto si legge solo alla scelta (valoriDi), e solo per il campo scelto. Disegno e tasti: propostaEmail.js.
// Regole: patterns/i-segreti-salvati-escono-solo-nel-campo-scelto.md

const { cassaforte } = require('./services/cassaforte');
require('../shared/campoAccesso.js');
require('../shared/campoCredenziali.js');

const C = globalThis.SN_CAMPO_ACCESSO;
const K = globalThis.SN_CAMPO_CREDENZIALI;

function origineDi(frame) {
  try { return String(frame.origin || ''); } catch (_) { return ''; }
}

// L'origine del frame se è un sito e tutto quello che lo contiene è della stessa origine; '' altrimenti. Un riquadro di
// un altro sito, o un sito dentro la pagina di un altro, non riceve e non salva niente.
function origineAmmessa(frame) {
  const o = origineDi(frame);
  if (!/^https?:\/\/[^/]+$/.test(o)) return '';
  try {
    let p = frame.parent;
    for (let i = 0; p; i++, p = p.parent) if (i >= 32 || origineDi(p) !== o) return '';
  } catch (_) { return ''; }
  return o;
}

// Una carta non viaggia su una connessione che chiunque in mezzo legge.
function sicura(origine) {
  if (/^https:/.test(origine)) return true;
  try { return /^(localhost|127(\.\d+){3}|\[::1\])$/.test(new URL(origine).hostname); } catch (_) { return false; }
}

function opzioni(s) {
  const p = (s && s.compilazione) || {};
  return { password: p.password !== false, indirizzi: p.indirizzi !== false, carte: p.carte !== false, salva: p.salva !== false, porta: p.porta !== false };
}

const unione = (l, sep = ', ') => l.filter(Boolean).join(sep);
const ultime = (n) => `•••• ${String(n || '').slice(-4)}`;
const scadenza = (c) => `${String(c.mese).padStart(2, '0')}/${String(c.anno).slice(-2)}`;

function rigaIndirizzo(x, tipo, forma) {
  const nome = unione([x.nome, x.cognome], ' ');
  const testo = K.valoriPer(tipo, x, forma)[0] || '';
  const resto = [nome, x.azienda, x.via, x.citta].filter((v) => v && v !== testo);
  return { tipo: 'indirizzi', id: x.id, icona: 'home', testo, dettaglio: unione(resto.slice(0, 2)) };
}

/**
 * Le righe per un campo, la più probabile per prima.
 * c: { tipo, valore, digitato, pieno, utente, origine }: `origine` è quella ammessa (origineAmmessa), '' se non lo è.
 * email: quella dell'account da proporre, '' se l'interruttore è spento.
 * porta: come si chiama l'offerta di portare qui le password di un altro browser (#4261), '' se qui non si fa.
 */
function righePer(c, { email = '', porta = '', opzioni: o, cassa = cassaforte() }) {
  const genere = K.genereDi(c.tipo);
  const out = [];
  const passa = (testo) => C.daProporre(c.valore, testo, c.digitato);
  if (c.origine && o[genere] && !c.pieno) {
    if (genere === 'password' && c.tipo !== 'nuova-password') {
      const accessi = cassa.accessiPer(c.origine);
      if (c.tipo === 'password') {
        const suo = String(c.utente || '').trim().toLowerCase();
        const pari = (x) => (suo && x.utente.trim().toLowerCase() === suo ? 0 : 1);
        for (const x of [...accessi].sort((a, b) => pari(a) - pari(b))) {
          out.push({ tipo: 'accessi', id: x.id, icona: 'key', testo: x.utente || 'Password salvata', dettaglio: '••••••••' });
        }
      } else {
        for (const x of accessi) if (x.utente && passa(x.utente)) out.push({ tipo: 'accessi', id: x.id, icona: 'key', testo: x.utente, dettaglio: '' });
      }
    } else if (genere === 'indirizzi') {
      const visti = new Set();
      for (const x of cassa.lista('indirizzi')) {
        const r = rigaIndirizzo(x, c.tipo, c.forma);
        // Due indirizzi con lo stesso nome sono due scelte diverse solo se la riga lo dice.
        const chiave = `${r.testo}\u0000${r.dettaglio}`.toLowerCase();
        if (!r.testo || visti.has(chiave) || !passa(r.testo)) continue;
        visti.add(chiave);
        out.push(r);
      }
    } else if (genere === 'carte' && sicura(c.origine)) {
      for (const x of cassa.lista('carte')) {
        const v = K.valoriPer(c.tipo, x, c.forma)[0] || '';
        // Il campo può spezzare il numero a gruppi di quattro mentre lo si scrive.
        if (!v || !C.daProporre(c.tipo === 'carta.numero' ? K.cifre(c.valore) : c.valore, v, c.digitato)) continue;
        out.push({ tipo: 'carte', id: x.id, icona: 'credits', testo: `${K.circuito(x.numero)} ${ultime(x.numero)}`, dettaglio: unione([scadenza(x), x.nome]) });
      }
    }
  }
  const chiedeEmail = c.tipo === 'utente' || c.tipo === 'email' || c.tipo === 'indirizzo.email';
  if (chiedeEmail && email && passa(email) && !out.some((r) => r.testo.toLowerCase() === email.toLowerCase())) {
    out.push({ tipo: 'email', id: '', icona: 'user', testo: email, dettaglio: '' });
  }
  if (porta && c.origine && o.password && o.porta && !c.pieno && !c.valore && (c.tipo === 'password' || c.tipo === 'utente') && !cassa.lista('accessi').length) {
    out.push({ tipo: 'porta', id: '', icona: 'key', testo: porta, dettaglio: '', mai: 'Non proporlo più' });
  }
  return out;
}

/** Il valore da scrivere nel campo scelto (il primo, gli altri per una tendina), vuoto se la voce non c'è più. */
function valoriDi(riga, c, { cassa = cassaforte() } = {}) {
  if (riga.tipo === 'email') return [riga.testo];
  const x = cassa.trova(riga.tipo, riga.id);
  if (!x || !c.origine) return [];
  if (riga.tipo !== 'accessi') return K.valoriPer(c.tipo, x, c.forma);
  if (x.origine !== c.origine) return [];
  return [c.tipo === 'password' ? x.password : x.utente].filter(Boolean);
}

/** I tipi che la stessa voce sa riempire: dopo una scelta il fuoco passa al campo dopo di uno di questi. */
function tipiDi(riga, { cassa = cassaforte() } = {}) {
  if (riga.tipo === 'accessi') return [...K.CHI_E, 'password'];
  const x = cassa.trova(riga.tipo, riga.id);
  return x ? [...K.TIPI].filter((t) => K.genereDi(t) === riga.tipo && K.valoriPer(t, x).length) : [];
}

module.exports = { righePer, valoriDi, tipiDi, opzioni, origineDi, origineAmmessa, sicura, ultime, scadenza };
