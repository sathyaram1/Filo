// La risposta di Filo scritta in più giri: i pezzi si uniscono senza dire due volte la stessa cosa, e le note che il
// modello scrive al sistema non arrivano all'utente. Usata dal main e dalla scheda, che in diretta devono concordare.
// Prove: tests/unit/rispostaAPezzi.test.mjs, tests/chat-risposta-ripetuta.spec.mjs.

(function (global) {
  'use strict';

  const testo = (s) => String(s == null ? '' : s).trim();

  // I marcatori ([[fonte: …]], [[immagine: …]]) non sono parole: una copia li ha, l'altra spesso no.
  const MARCATORI = /\[\[(?:[^[\]]|\](?!\])|\[(?!\[)){0,6000}?\]\]/g;
  // Il punto interrogativo resta: «hai pagato 5 €?» e «hai pagato 5 €.» non dicono la stessa cosa.
  const ORLO = '[*_`~"\'«»“”‘’().,;:!…\\[\\]]+';
  const ORLI = new RegExp(`^${ORLO}|${ORLO}$`, 'g');
  const FINE_FRASE = /[.!?…:;]["'»”’)\]*_`]*$/;
  const SEGNO_DI_RIGA = /^(?:[-*+>•–—]|#{1,6}|\d+[.)])$/;
  // Sotto queste parole una coincidenza è un caso, a meno che non sia una frase intera.
  const PAROLE_DI_UN_PEZZO = 5;
  const PAROLE_IN_CODA = 3;

  // Le parole di un testo col loro posto, e se lì comincia una frase o una riga.
  function parole(t) {
    const pulito = t.replace(MARCATORI, (m) => ' '.repeat(m.length));
    const out = [];
    let fine = 0;
    for (const m of pulito.matchAll(/\S+/g)) {
      const prima = out[out.length - 1];
      const riga = !prima || pulito.slice(fine, m.index).includes('\n');
      out.push({
        n: m[0].replace(ORLI, '').toLowerCase() || m[0], grezza: m[0], da: m.index, riga,
        inizio: riga || FINE_FRASE.test(prima.grezza) || SEGNO_DI_RIGA.test(prima.grezza),
      });
      fine = m.index + m[0].length;
    }
    return out;
  }
  const confine = (w, i) => i >= w.length || w[i].inizio;

  // Quante parole di fila coincidono da a[i] e b[j]. `aMeta`: l'ultima parola di b sta ancora arrivando.
  function uguali(a, i, b, j, aMeta = false) {
    let k = 0;
    while (i + k < a.length && j + k < b.length) {
      const x = a[i + k].n;
      const y = b[j + k].n;
      if (x !== y && !(aMeta && j + k === b.length - 1 && x.startsWith(y))) break;
      k += 1;
    }
    return k;
  }

  // I paragrafi, coi blocchi di codice interi.
  function paragrafi(t) {
    const out = [];
    let recinto = false;
    let da = -1;
    let pos = 0;
    for (const riga of t.split('\n')) {
      if (/^\s*(?:```|~~~)/.test(riga)) recinto = !recinto;
      if (riga.trim() || recinto) { if (da < 0) da = pos; } else if (da >= 0) { out.push(t.slice(da, pos).trimEnd()); da = -1; }
      pos += riga.length + 1;
    }
    if (da >= 0) out.push(t.slice(da));
    return out;
  }
  // Una riga che annuncia quello che segue (titolo, «Ecco i prezzi:»): tolta la copia, resta orfano il resto.
  const annuncia = (riga) => /^\s*#{1,6}\s|:[*_\s]*$|^\s*(?:\*\*|__)[^*_]+(?:\*\*|__)\s*$/.test(riga);
  const strutturata = (p) => /^\s*(?:```|~~~|\||[-*+•]\s|\d+[.)]\s|>)/m.test(p);

  const ABBREVIAZIONE = /^(?:\p{L}|dott|dr|prof|sig|ing|avv|geom|rag|arch|art|pag|pagg|es|ecc|vs|ca|tel|nr|cfr|fig|cap|vol|st|mr|mrs|gen|feb|mar|apr|mag|giu|lug|ago|set|sett|ott|nov|dic)$/iu;

  // Dove riprende `dopo` quando comincia con frasi già dette e poi continua per conto suo. 0 se non ne ripete.
  function dopoLeFrasiDette(p, d, dopo) {
    let k = 0;
    for (let i = 0; i < p.length; i++) if (p[i].inizio) k = Math.max(k, uguali(p, i, d, 0));
    for (; k >= PAROLE_DI_UN_PEZZO; k--) {
      if (k >= d.length || !d[k].inizio) continue;
      const detto = dopo.slice(0, d[k].da);
      const aCapo = /\n[ \t]*\n\s*$/.test(detto);
      // «dal dott. Rossi»: lì la frase non finisce.
      if (!aCapo && (!/[.!?…]["'»”’)*_]*$/.test(d[k - 1].grezza) || ABBREVIAZIONE.test(d[k - 1].n))) continue;
      if (!aCapo && strutturata(paragrafi(dopo).find((x, n, tutti) => tutti.slice(0, n + 1).join('\n\n').length >= detto.trimEnd().length) || '')) continue;
      if (annuncia(detto.trimEnd().split('\n').pop())) continue;
      return d[k].da;
    }
    return 0;
  }

  let ultima = { testo: '', parole: [] };
  // Due pezzi in uno. Niente di quello che dice `dopo` si perde: si toglie solo ciò che `prima` dice già.
  function unisciDue(prima, dopo, diretta) {
    if (!prima || !dopo) return prima || dopo;
    // In diretta `prima` è lo stesso testo a ogni pezzo che arriva: le sue parole si contano una volta.
    if (ultima.testo !== prima) ultima = { testo: prima, parole: parole(prima) };
    const p = ultima.parole;
    let d = parole(dopo);
    if (!p.length || !d.length) return `${prima}\n\n${dopo}`;
    for (let i = 0; i < p.length; i++) {
      if (!p[i].inizio) continue;
      const k = uguali(p, i, d, 0, diretta);
      if (k === d.length && (diretta || confine(p, i + k) || k >= PAROLE_DI_UN_PEZZO)) return prima;
      // La coda di `prima` riscritta all'inizio di `dopo`: resta la copia nuova, che continua.
      if (k && i + k === p.length && (k >= PAROLE_IN_CODA || confine(d, k))) return `${prima.slice(0, p[i].da)}${dopo}`;
    }
    for (let j = 1; j < d.length; j++) {
      if (d[j].inizio && uguali(d, j, p, 0) === p.length && (p.length >= PAROLE_DI_UN_PEZZO || confine(d, j + p.length))) return dopo;
    }
    let resto = dopo.slice(dopoLeFrasiDette(p, d, dopo)).trim();
    const chiave = (x) => parole(x).map((w) => w.n).join(' ');
    const detti = new Set(paragrafi(prima).map(chiave));
    const tenuti = [];
    for (const x of paragrafi(resto)) {
      const c = chiave(x);
      const orfano = tenuti.length && annuncia(tenuti[tenuti.length - 1].split('\n').pop());
      if (detti.has(c) && c.split(' ').length >= PAROLE_DI_UN_PEZZO && !annuncia(x.split('\n').pop()) && !orfano) continue;
      tenuti.push(x);
    }
    if (tenuti.length < paragrafi(resto).length) resto = tenuti.join('\n\n');
    // In diretta la ripetizione che sta arrivando si trattiene finché non se ne stacca, o si vedrebbe comparire e sparire.
    if (diretta) {
      d = parole(resto);
      const inizi = new Map();
      p.forEach((w, i) => { if (w.inizio) { if (!inizi.has(w.n)) inizi.set(w.n, []); inizi.get(w.n).push(i); } });
      for (let j = 0; j <= d.length - PAROLE_IN_CODA; j++) {
        if (!d[j].inizio || !(inizi.get(d[j].n) || []).some((i) => uguali(p, i, d, j, true) === d.length - j)) continue;
        resto = resto.slice(0, d[j].da).trimEnd();
        break;
      }
    }
    return resto ? `${prima}\n\n${resto}` : prima;
  }

  // I pezzi della risposta, in ordine. `diretta`: l'ultimo è ancora a metà.
  function unisci(parti, { diretta = false } = {}) {
    const vive = (Array.isArray(parti) ? parti : []).map(testo).filter(Boolean);
    return vive.reduce((a, b, i) => unisciDue(a, b, diretta && i === vive.length - 1), '');
  }

  // `dopo` comincia riscrivendo la coda di `prima`, non il suo inizio: da solo sarebbe una risposta senza la testa.
  function riprendeDallaCoda(prima, dopo) {
    const p = parole(testo(prima));
    const d = parole(testo(dopo));
    return p.some((w, i) => i > 0 && w.inizio && p.length - i >= PAROLE_DI_UN_PEZZO && uguali(p, i, d, 0) === p.length - i);
  }

  // Con cosa il modello parla al sistema e non all'utente: della risposta, dell'avviso, dell'utente in terza persona.
  const PER_IL_SISTEMA = /(?:^|[^\p{L}])(?:rispost[ae]|riscri\p{L}*|ripet\p{L}*|avviso|not[ae] di lavoro|nota (?:interna|di sistema)|per il sistema|messaggio precedente|(?:l|all|dell)['’]utente|answer|reply|the user|system note)(?!\p{L})/iu;
  const PAROLE_DI_UNA_NOTA = 4;

  // Toglie la nota fra quadre con cui il modello risponde all'avviso sulle note di lavoro (#1921.4): «[La risposta sopra
  // resta quella…]», da sola o in testa o in coda. Va chiamata solo dopo un giro che quell'avviso l'ha ricevuto. Un
  // segnaposto («[Nome e cognome]») e un collegamento restano.
  function senzaNotaAlSistema(t, { diretta = false } = {}) {
    const s = testo(t);
    for (let da = s.indexOf('['); da >= 0; da = s.indexOf('[', da + 1)) {
      if (s[da + 1] === '[') { da += 1; continue; }
      const prima = s.slice(0, da).replace(/[*_]{1,3}$/, '');
      if (!/(?:^|\n|[.!?…:]["'»”’)*_]*[ \t]+)[ \t]*$/.test(prima) || (prima.match(/```/g) || []).length % 2) continue;
      let fondo = 0;
      let a = -1;
      for (let i = da; i < s.length; i++) {
        if (s[i] === '[') fondo += 1;
        else if (s[i] === ']' && --fondo === 0) { a = i; break; }
      }
      if (a < 0) { if (diretta) return prima.trim(); continue; }
      if (/^[([:]/.test(s.slice(a + 1))) continue;
      const dopo = s.slice(a + 1).replace(/^[*_]{1,3}/, '').trim();
      if (prima.trim() && dopo) { da = a; continue; }
      const dentro = s.slice(da + 1, a);
      if (PER_IL_SISTEMA.test(dentro) && dentro.trim().split(/\s+/).length >= PAROLE_DI_UNA_NOTA) return senzaNotaAlSistema(prima.trim() || dopo, { diretta });
      da = a;
    }
    return s;
  }

  global.SN_RISPOSTA_A_PEZZI = Object.freeze({ unisci, riprendeDallaCoda, senzaNotaAlSistema });
})(typeof globalThis !== 'undefined' ? globalThis : self);
