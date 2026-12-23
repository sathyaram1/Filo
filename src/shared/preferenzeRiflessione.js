// Le voci della riflessione e delle parole imparate dalla barra della home, a parole (#3450): le usa preferences.js, che
// tiene la forma dei setter e dà qui i suoi lettori di numeri e di sì/no.

(function (global) {
  'use strict';

  if (!global.SN_RIFLESSIONE && typeof require === 'function') require('./riflessione.js');
  if (!global.SN_PAROLE_BARRA && typeof require === 'function') require('./paroleBarra.js');
  if (!global.SN_CORSIA_VELOCE && typeof require === 'function') require('./corsiaVeloce.js');
  const R = () => global.SN_RIFLESSIONE;

  function setters({ parsePrefBool, durataDetta, parseItalianNumber, conVirgola }) {
    const partial = (campo, v) => ({ riflessione: { [campo]: v } });
    const fuori = (n, [min, max], unita) => ({ rifiuto: `${conVirgola(n)}${unita} è fuori dai limiti: da ${conVirgola(min)} a ${conVirgola(max)}${unita}` });
    return [
      {
        scrive: ['riflessione.acceso'],
        costo: 1,
        aiuto: 'true | false (una volta al giorno, mentre non usi il computer, Filo rilegge la giornata con un modello e la mattina dice cosa ha fatto)',
        keys: ['riflessione', 'riflessione di fine giornata', 'riflessione della notte', 'riflessione notturna', 'rilettura della giornata', 'riflessione.acceso'],
        build(v) {
          const b = parsePrefBool(v);
          if (b === null) return null;
          return { partial: partial('acceso', b), label: `Riflessione di fine giornata → ${b ? 'attiva' : 'spenta'}` };
        },
      },
      {
        scrive: ['riflessione.ora'],
        costo: 1,
        aiuto: 'un\'ora, per esempio 22:00 (la riflessione parte alla prima pausa dopo quest\'ora)',
        keys: ['ora_riflessione', 'ora della riflessione', 'orario della riflessione', 'riflessione dopo le', 'riflessione.ora'],
        build(v) {
          const ora = global.SN_CORSIA_VELOCE.oraSola(v);
          return ora ? { partial: partial('ora', ora), label: `Riflessione dopo le → ${ora}` } : null;
        },
      },
      {
        scrive: ['riflessione.pausaMin'],
        costo: 1,
        aiuto: 'minuti 2-240 (da quanto il computer dev\'essere fermo perché la riflessione parta)',
        keys: ['pausa_riflessione', 'pausa della riflessione', 'pausa prima della riflessione', 'riflessione.pausamin'],
        build(v) {
          const n = durataDetta(v, 'min', () => 'min');
          if (n == null || n.rifiuto) return n;
          const lim = R().LIMITI.pausaMin;
          if (n < lim[0] || n > lim[1]) return fuori(n, lim, ' minuti');
          return { partial: partial('pausaMin', Math.round(n)), label: `Pausa prima della riflessione → ${Math.round(n)} min` };
        },
      },
      {
        scrive: ['riflessione.batteriaMin'],
        costo: 1,
        aiuto: 'percentuale 0-100 (sotto questa carica, senza corrente, la riflessione aspetta; 0 = parte sempre)',
        keys: ['batteria_riflessione', 'batteria della riflessione', 'batteria minima della riflessione', 'riflessione.batteriamin'],
        build(v) {
          const n = parseItalianNumber(v);
          if (!Number.isFinite(n)) return null;
          const lim = R().LIMITI.batteriaMin;
          if (n < lim[0] || n > lim[1]) return fuori(n, lim, '%');
          return { partial: partial('batteriaMin', Math.round(n)), label: `Batteria minima per la riflessione → ${Math.round(n)}%` };
        },
      },
      {
        scrive: ['riflessione.spesaMax'],
        costo: 1,
        aiuto: 'dollari 0,01-20 (quanto può spendere al massimo una riflessione)',
        keys: ['spesa_riflessione', 'tetto di spesa della riflessione', 'spesa massima della riflessione', 'costo massimo della riflessione', 'riflessione.spesamax'],
        build(v) {
          const n = parseItalianNumber(v);
          if (!Number.isFinite(n)) return null;
          const lim = R().LIMITI.spesaMax;
          if (n < lim[0] || n > lim[1]) return fuori(n, lim, ' $');
          return { partial: partial('spesaMax', n), label: `Tetto di spesa di una riflessione → ${conVirgola(n)} $` };
        },
      },
      {
        scrive: ['riflessione.argomenti.*'],
        costo: 1,
        aiuto: 'cosa guarda la riflessione: «non guardare più le ricerche della home» o «guarda le ricerche della home»; con un nome sbagliato risponde con l\'elenco',
        keys: ['argomento_riflessione', 'argomento della riflessione', 'argomenti della riflessione', 'cosa guarda la riflessione', 'riflessione.argomenti'],
        build(v) {
          const s = String(v == null ? '' : v).trim();
          const m = /^(non guardare(?: pi[uù])?|non farlo pi[uù]|spegni|togli|disattiva|ferma|guarda(?: anche)?|accendi|attiva|riaccendi)\s+(.+)$/i.exec(s);
          const noti = R().conosciuti();
          const elenco = noti.map((a) => `«${a.titolo}»`).join(', ');
          if (!m) return { rifiuto: `scrivi cosa: «non guardare più …» o «guarda …». Gli argomenti sono: ${elenco}` };
          const a = R().trova(m[2]);
          if (!a) return { rifiuto: `«${m[2].slice(0, 60)}» non è fra gli argomenti della riflessione: ${elenco}` };
          const acceso = /^(guarda|accendi|attiva|riaccendi)/i.test(m[1]);
          return { partial: { riflessione: { argomenti: { [a.id]: acceso } } }, label: `Riflessione su «${a.titolo}» → ${acceso ? 'attiva' : 'spenta'}` };
        },
      },
      {
        scrive: ['paroleBarra.*'],
        costo: 1,
        aiuto: 'una parola con cui cerchi nella home e a cosa risponde: «bollette = enel energia»; un comando: «/config = /preferenze»; «, peso 3» la mette davanti alle altre; «togli bollette» la dimentica',
        keys: ['parole_barra', 'parole della barra', 'parole imparate', 'parole della ricerca', 'sinonimi della home', 'sinonimo della ricerca', 'parolebarra'],
        build(v, attuali) {
          const r = global.SN_PAROLE_BARRA.daTesto(v, attuali && attuali.paroleBarra);
          if (!r || r.rifiuto) return r;
          return { partial: { paroleBarra: r.mappa }, label: r.label };
        },
      },
    ];
  }

  global.SN_PREFERENZE_RIFLESSIONE = { setters };
})(typeof globalThis !== 'undefined' ? globalThis : self);
