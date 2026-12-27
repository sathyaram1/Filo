// Le preferenze a parole, la parte di tutti: come si legge un sì/no, un numero, una durata, un «predefinito», e come si
// scrive il pezzo di impostazioni che ne esce. Le voci di ogni area stanno nei preferenze<Area>.js, preferences.js le unisce.

(function (global) {
  'use strict';

  // Interpreta un "sì/no" scritto in linguaggio naturale. true/false o null.
  function parsePrefBool(v) {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    const s = String(v == null ? '' : v).trim().toLowerCase();
    if (['true', 'si', 'sì', 'on', 'attiva', 'attivo', 'attivare', 'attivata', 'attivato', 'mostra', 'mostrare', 'abilita', 'abilitato', 'abilitare',
      'accendi', 'accendere', 'acceso', 'accesa', '1', 'yes', 'y'].includes(s)) return true;
    if (['false', 'no', 'off', 'disattiva', 'disattivo', 'disattivare', 'disattivata', 'disattivato', 'nascondi', 'nascondere', 'disabilita', 'disabilitato', 'disabilitare',
      'spegni', 'spegnere', 'spento', 'spenta', '0', 'n'].includes(s)) return false;
    return null;
  }

  // Un testo libero che finisce in un popup di conferma, ridotto a quello che si
  // legge: quello che l'utente conferma è quello che si salva (#592).
  function testoVisibile(v) {
    return global.SN_CONST.testoLeggibile(v);
  }

  // Interpreta un numero scritto in linguaggio naturale tollerando il formato
  // italiano (punto = separatore delle migliaia, virgola = decimale) SENZA
  // rompere il formato inglese (punto decimale). Nasce dal bug: "2.500 euro"
  // veniva letto come 2,50 perché il punto delle migliaia finiva per fare da
  // separatore decimale. Regole di disambiguazione (nell'ordine):
  //   • se c'è una virgola → è SEMPRE il decimale, e ogni punto è migliaia:
  //       "2.500,50" → 2500.50   "1.234,5" → 1234.5   "2,50" → 2.5
  //   • se ci sono SOLO punti e la stringa è fatta di gruppi da 3 cifre
  //     (es. "2.500", "1.000", "1.234.567") → sono separatori di migliaia:
  //       "2.500" → 2500   "1.000" → 1000
  //   • altrimenti il punto è decimale (formato inglese), invariato:
  //       "1.5" → 1.5   "2.50" → 2.5   "0.9" → 0.9
  // Ritorna un numero finito oppure NaN.
  function parseItalianNumber(raw) {
    let s = String(raw == null ? '' : raw).trim().replace(/[^0-9.,-]/g, '');
    if (!s) return NaN;
    if (s.includes(',')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      if (!global.SN_NUMERI && typeof require === 'function') { try { require('./numeri.js'); } catch (_) {} }
      const m = global.SN_NUMERI.migliaia(s);
      if (Number.isFinite(m)) return m;
    }
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : NaN;
  }
  // Il verso opposto, per i numeri interi che l'utente legge: 1.500 ms, 1.200 caratteri.
  const cifre = (n) => Number(n).toLocaleString('it-IT', { useGrouping: true, maximumFractionDigits: 0 });
  const conVirgola = (n) => Number(n).toLocaleString('it-IT', { useGrouping: true, maximumFractionDigits: 2 });
  const decimali = (n) => Number(n).toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: 1, maximumFractionDigits: 2 });

  // «Torna com'era di serie» detto per una voce: non è il nome di una voce, né lo è un sì/no.
  const VOCE_AUTOMATICA = /^(?:auto|automatic[ao]|nessun[ao]?|niente|default|predefinit[ao]|di serie|standard|originale|normale|quella di serie)$/;
  function voceAutomatica(v) {
    if (typeof v === 'boolean' || typeof v === 'number') return true;
    const s = String(v == null ? '' : v).trim().toLowerCase().replace(/[.!]+$/, '');
    return VOCE_AUTOMATICA.test(s) || parsePrefBool(s) !== null;
  }
  const DI_SERIE = /^(?:(?:tutte|tutti|le scorciatoie|scorciatoie)\s+)?(?:di serie|come di serie|predefinit[aeio]|default|originali?|standard|come prima|ripristina(?:te)?|azzera(?:te)?|reset)$/;

  // «predefinito», «di serie», «come prima»: torna al valore dei Modelli predefiniti.
  function predefinito(v) {
    if (v === null) return true;
    const s = String(v == null ? '' : v).trim().toLowerCase();
    return ['predefinito', 'predefiniti', 'di serie', 'default', 'come i predefiniti', 'automatico', 'azzera', 'reset'].includes(s);
  }

  // La partenza che vale adesso: quella dell'owner, o quella del codice (#3072).
  const delCodice = (percorso) => percorso.split('.').reduce((o, k) => (o ? o[k] : undefined), global.SN_CONST.DEFAULT_SETTINGS);
  const partenzaDi = (percorso) => (global.SN_PARTENZE ? global.SN_PARTENZE.valore(percorso) : delCodice(percorso));
  // Il solo modo in cui un setter torna di serie: chi applica legge `partenza`, i percorsi che tornano a seguirla.
  function ritorno(percorsi, label) {
    const E = global.SN_ELENCO_IMPOSTAZIONI;
    const detta = (p) => (E ? `${E.nome(p)} → ${E.leggibile(p, partenzaDi(p))}` : p);
    const partial = {};
    for (const p of percorsi) {
      const seg = p.split('.');
      seg.reduce((o, k, i) => (i === seg.length - 1 ? (o[k] = partenzaDi(p)) : (o[k] = o[k] || {})), partial);
    }
    return { partial, label: label || `${percorsi.map(detta).join(', ')}, la partenza`, partenza: [...percorsi] };
  }

  function nidifica(percorso, valore) {
    const seg = String(percorso).split('.');
    const out = {};
    let nodo = out;
    for (let i = 0; i < seg.length - 1; i++) { nodo[seg[i]] = {}; nodo = nodo[seg[i]]; }
    nodo[seg[seg.length - 1]] = valore;
    return out;
  }
  function dentro(o, percorso) {
    return String(percorso).split('.').reduce((x, k) => (x && typeof x === 'object' ? x[k] : undefined), o);
  }

  // Il minimo è un secondo: un numero sotto 100 senza unità sono secondi («mettilo a 5»).
  function msSecondiDentro(v, [min, max], fai) {
    const n = msDaTesto(v, 100);
    if (n == null || n.rifiuto) return n;
    if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
    return fai(n);
  }

  // Ogni durata detta in chat passa dalla lettura unica (#949.5): il numero nell'unità chiesta, null se non c'è una
  // quantità, o il rifiuto che fa riprovare il modello con un numero.
  const NOMI_UNITA = { ms: 'millisecondi', s: 'secondi', min: 'minuti', h: 'ore', g: 'giorni' };
  function durataDetta(v, unita, senzaUnita) {
    const n = global.SN_CONST.durataDaTesto(v, unita, { senzaUnita });
    if (n === null || Number.isFinite(n)) return n;
    return { rifiuto: `«${String(v).trim().slice(0, 60)}» non si legge come una durata sola: scrivila con un numero in ${NOMI_UNITA[unita] || unita}` };
  }

  // Millisecondi da una frase: «0,5 s», «400 ms», «400». Senza unità sono millisecondi, sotto `secondiSotto` secondi.
  function msDaTesto(v, secondiSotto = 0) {
    const n = durataDetta(v, 'ms', (x) => (x > 0 && x < secondiSotto ? 's' : 'ms'));
    return typeof n === 'number' ? Math.round(n) : n;
  }

  function pianoChiave(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  global.SN_PREFERENZE_COMUNI = {
    parsePrefBool, testoVisibile, parseItalianNumber, cifre, conVirgola, decimali, VOCE_AUTOMATICA, voceAutomatica, DI_SERIE,
    predefinito, delCodice, partenzaDi, ritorno, nidifica, dentro, msSecondiDentro, durataDetta, msDaTesto, pianoChiave,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
