// Le parole che l'utente ha scritto in un sito, tolte dal titolo e dal testo che un modello legge di quella pagina (#3254):
// un sito ripete quello che si cerca nel titolo e nei suggerimenti. Arrivano con ogni gesto da src/preload/gesto-su.js e
// restano in memoria, sulla scheda, finché si resta su quel sito. Prove: tests/unit/schedeGiudizio.test.mjs.

if (!globalThis.SN_STESSO_SITO) require('../../shared/stessoSito.js');
const { INSTRADAMENTO, RICERCA, CAMPAGNA, piatta } = require('./indirizzoPerModello');

// Un testo lungo ha poche migliaia di parole diverse: oltre, escono quelle scritte prima.
const MASSIMO = 20000;
const PEZZO = /\p{L}+|\p{N}+/gu;
// Scritture senza spazi fra le parole: lì una parola sta dentro un pezzo più lungo.
const ATTACCATE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

const sitoDi = (url) => { try { return globalThis.SN_STESSO_SITO.sitoDi(url) || new URL(url).host; } catch (_) { return ''; } };
const composto = (s) => String(s == null ? '' : s).normalize('NFC');

// Una sola lettera non dice niente; «*» in fondo segna la parola lasciata a metà, che il sito può aver completato.
const pulita = (p) => {
  const aMeta = p.endsWith('*');
  const t = piatta(aMeta ? p.slice(0, -1) : p);
  return t.length > 1 || ATTACCATE.test(t) ? `${t}${aMeta ? '*' : ''}` : '';
};

function parole(testo) { return (composto(testo).match(PEZZO) || []).map(pulita).filter(Boolean); }

// `scritto`: { parole, restano } dal preload. `restano` falso è un campo ancora in mano: vale solo l'ultima versione, o ogni
// tasto lascerebbe un pezzo di parola.
function annota(wc, scritto, pagina) {
  const s = scritto && typeof scritto === 'object' ? scritto : {};
  const sito = sitoDi(pagina);
  if (!wc._filoScritto || wc._filoScritto.sito !== sito) wc._filoScritto = { sito, parole: new Set(), adesso: [] };
  const m = wc._filoScritto;
  const nuove = (Array.isArray(s.parole) ? s.parole : []).slice(0, MASSIMO).map((p) => pulita(composto(p).slice(0, 200))).filter(Boolean);
  if (s.restano !== true) { m.adesso = nuove; return; }
  // Un campo di un altro riquadro questo gesto non lo rilegge: vale quello che se ne sapeva all'ultimo tasto.
  const altrove = m.adesso.filter((p) => !nuove.some((x) => x.startsWith(p.replace('*', ''))));
  m.adesso = [];
  for (const p of [...altrove, ...nuove]) { m.parole.delete(p); m.parole.add(p); }
  for (const p of m.parole) { if (m.parole.size <= MASSIMO) break; m.parole.delete(p); }
}

function di(wc, pagina) {
  const m = wc && wc._filoScritto;
  return m && m.sito === sitoDi(pagina) ? [...m.parole, ...m.adesso] : [];
}

// Quello che si è cercato sta anche nell'indirizzo dei risultati, e lì c'è pure in una scheda nuova. PURA.
function nellIndirizzo(url) {
  let u = null;
  try { u = new URL(String(url || '')); } catch (_) { return []; }
  const out = [];
  const daiParametri = (params) => { for (const [k, v] of params) if (!v) out.push(...parole(k)); else if (!CAMPAGNA.test(k)) out.push(...parole(v)); };
  const dalPercorso = (p) => {
    let cercato = false;
    for (const x of p.split('/')) {
      let t = x;
      try { t = decodeURIComponent(x.replace(/\+/g, ' ')); } catch (_) {}
      if (cercato) out.push(...parole(t));
      cercato = cercato || RICERCA.test(piatta(t));
    }
  };
  daiParametri(u.searchParams);
  dalPercorso(u.pathname);
  const [percorso, resto = ''] = u.hash.slice(1).split('?');
  if (/=/.test(percorso)) daiParametri(new URLSearchParams(percorso)); else dalPercorso(percorso);
  daiParametri(new URLSearchParams(resto));
  return out;
}

function tocca(p, intere, resto) {
  if (intere.has(p)) return true;
  if (/^\p{N}+$/u.test(p)) return p.length > 2 && resto.numeri.some((s) => s.includes(p) || p.includes(s));
  return resto.aMeta.some((s) => p.startsWith(s)) || (ATTACCATE.test(p) && resto.attaccate.some((s) => p.includes(s) || s.includes(p)));
}

// `testo` con «…» al posto di quelle parole e di ogni indirizzo di posta. Le parole con cui un sito instrada («cerca»,
// «scarica») restano: sono le stesse che si leggono nell'indirizzo. PURA.
function copri(testo, scritte) {
  const intere = new Set();
  const aMeta = [];
  for (const p of scritte || []) if (p.endsWith('*')) { aMeta.push(p.slice(0, -1)); intere.add(p.slice(0, -1)); } else intere.add(p);
  const tutte = [...intere];
  const resto = {
    aMeta: aMeta.filter((s) => !/^\p{N}/u.test(s)),
    numeri: tutte.filter((s) => s.length > 2 && /^\p{N}/u.test(s)),
    attaccate: tutte.filter((s) => ATTACCATE.test(s)),
  };
  return composto(testo).replace(/[^\s«»"“”<>()]+@[^\s«»"“”<>()]+/g, '…')
    .replace(PEZZO, (x) => { const p = piatta(x); return !INSTRADAMENTO.has(p) && tocca(p, intere, resto) ? '…' : x; })
    .replace(/…(?:[^\p{L}\p{N}«»|()]*…)+/gu, '…');
}

module.exports = { annota, di, nellIndirizzo, copri, parole };
