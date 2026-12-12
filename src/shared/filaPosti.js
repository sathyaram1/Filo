// Il posto di un feedback nella fila come lo mostra Gestione (SPEC-FILA § 1, #3114): quale voce del selettore 3 2 1 0, il
// testo sulla riga e nel suo hover, l'ordine dentro una voce. I numeri (davanti, giorni, letti prima) li dà il server
// (`quanto`); un numero che non si sa è un trattino. Prove: tests/unit/filaPosti.test.mjs.
(function (global) {
  'use strict';

  const una = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const POSTI = Object.freeze([3, 2, 1, 0]);
  const VOCI = Object.freeze({
    3: Object.freeze({ nome: 'Emergenze', riga: 'Partono appena possibile, davanti a tutta la fila.', vuota: 'Nessuna emergenza.' }),
    2: Object.freeze({ nome: 'In fila', riga: 'Vengono fatti tutti, nell’ordine in cui sono entrati.', vuota: 'Nessun lavoro in fila.' }),
    1: Object.freeze({ nome: 'Fuori dalla fila', riga: 'Da giudicare, o fermi su qualcosa che non è un lavoro in fila.', vuota: 'Niente da giudicare né fermo.' }),
    0: Object.freeze({ nome: 'Catalogo', riga: 'Cose che possono aspettare: si pescano quando la fila è corta.', vuota: 'Il catalogo è vuoto.' }),
  });
  const VOCE_PREDEFINITA = 2;
  const CIFRATA_RE = /^FENC\d*:/;

  /**
   * Il posto della riga dai suoi campi (la priorità già decifrata dalla pagina, `posto1` del server), come lo calcola il
   * server (routine/fila.postoDi): senza priorità vale 1 «da giudicare». null se la priorità non si legge. PURA.
   */
  function postoDi(fb) {
    if (!fb || typeof fb !== 'object') return null;
    const raw = fb.priority;
    if (typeof raw === 'string' && CIFRATA_RE.test(raw)) return null;
    const n = raw === undefined || raw === null || raw === '' ? 1 : Number(raw);
    if (!Number.isInteger(n) || n < 0 || n > 3) return null;
    if (n !== 1) return { posto: n };
    const p = fb.posto1 && typeof fb.posto1 === 'object' ? fb.posto1 : {};
    if (p.motivo !== 'fermo') return { posto: 1, motivo: 'da_giudicare' };
    return { posto: 1, motivo: 'fermo', su: una(p.su).slice(0, 200), causa: una(p.causa).slice(0, 40) };
  }

  /** «domanda D-12» → «aspetta D-12», «approvazione L5 dell'owner» → «approvazione L5»; il resto com'è. PURA. */
  function suInParole(su) {
    const s = una(su);
    const d = /^domanda\s+(D-\d+)$/i.exec(s);
    if (d) return `aspetta ${d[1]}`;
    const a = /^approvazione\s+(L[45])\b/i.exec(s);
    if (a) return `approvazione ${a[1].toUpperCase()}`;
    return s;
  }

  const numero = (v) => String(v).replace('.', ',');
  const fuso = (fb) => String((fb && fb.status) || '') === 'done';

  /**
   * Il testo del posto sulla riga: «in fila: 34°, circa 2 giorni», «da giudicare», «fermo: aspetta D-12», «catalogo».
   * `voce` è quella del server per questo id (può mancare). PURA.
   */
  function testoPosto(fb, voce) {
    if (fuso(fb)) return 'fuso, esce con la prossima versione';
    const p = postoDi(fb);
    if (!p) return 'posto: -';
    const v = voce && typeof voce === 'object' ? voce : {};
    const pos = Number.isInteger(v.davanti) ? `${v.davanti + 1}°` : '-';
    if (p.posto === 3) return `emergenza: ${pos}`;
    if (p.posto === 2) {
      if (!Number.isInteger(v.davanti)) return 'in fila: -';
      return `in fila: ${pos}, ${Number.isFinite(v.giorni) ? `circa ${numero(v.giorni)} giorni` : 'giorni -'}`;
    }
    if (p.posto === 0) return 'catalogo';
    if (p.motivo === 'fermo') {
      const su = p.su || una(v.su);
      return su ? `fermo: ${suInParole(su)}` : 'fermo';
    }
    const r = Number.isInteger(v.rimandi) && v.rimandi > 0 ? v.rimandi : 0;
    return r ? `da giudicare, rimandato ${r} volt${r === 1 ? 'a' : 'e'}` : 'da giudicare';
  }

  /**
   * L'hover del posto: cosa vuol dire, e per un lavoro in fila che non parte il perché (dallo stato del server, per
   * numero: `lavoro` = { perche?, partito?, parte? }). PURA.
   */
  function titoloPosto(fb, voce, lavoro) {
    if (fuso(fb)) return 'Fuso su main: esce con la prossima versione di Filo.';
    const p = postoDi(fb);
    if (!p) return 'La priorità non si legge: il posto non si sa.';
    const v = voce && typeof voce === 'object' ? voce : {};
    const righe = [VOCI[p.posto].nome];
    if (p.posto === 3 || p.posto === 2) {
      righe.push(Number.isInteger(v.davanti) ? `${v.davanti} davanti` : 'Davanti: -');
      if (Number.isFinite(v.giorni)) righe.push(`Circa ${numero(v.giorni)} giorni`);
      const l = lavoro && typeof lavoro === 'object' ? lavoro : null;
      if (l && l.partito) righe.push('In corso');
      else if (l && l.parte) righe.push('Parte al prossimo giro');
      else if (l && l.perche) righe.push(`Non parte: ${una(l.perche)}`);
    } else if (p.posto === 1 && p.motivo === 'da_giudicare') {
      righe.push(`${Number.isInteger(v.lettiPrima) ? v.lettiPrima : '-'} verranno letti prima di lui`);
    } else if (p.posto === 1) {
      righe.push('Rientra al suo posto quando il motivo cade');
    } else {
      righe.push(VOCI[0].riga);
    }
    return righe.join('\n');
  }

  /** La voce del selettore in cui si elenca una riga della Fila: il suo posto, un fuso nella 2, illeggibile nella 1. PURA. */
  function voceDi(fb) {
    if (fuso(fb)) return 2;
    const p = postoDi(fb);
    return p ? p.posto : 1;
  }

  /** { 3: [], 2: [], 1: [], 0: [] } nell'ordine ricevuto. PURA. */
  function partiziona(lista) {
    const out = { 3: [], 2: [], 1: [], 0: [] };
    for (const fb of Array.isArray(lista) ? lista : []) out[voceDi(fb)].push(fb);
    return out;
  }

  // Un ordine stabile su una chiave numerica; chi non ce l'ha va in fondo, nell'ordine di prima.
  function perChiave(lista, chiave) {
    return lista.map((fb, i) => ({ fb, i, k: chiave(fb) }))
      .sort((a, b) => {
        const fa = Number.isFinite(a.k);
        const fb = Number.isFinite(b.k);
        if (fa !== fb) return fa ? -1 : 1;
        return (fa && a.k !== b.k) ? a.k - b.k : a.i - b.i;
      })
      .map((x) => x.fb);
  }

  /**
   * L'ordine dentro una voce: 3 e 2 per posto in fila (i fusi in fondo); 1 col modo «lettura» per chi verrà letto prima
   * (i fermi dopo); il resto com'era. `voci`: { id: voce del server }. PURA.
   */
  function ordina(lista, posto, voci, modo) {
    const v = voci && typeof voci === 'object' ? voci : {};
    const items = Array.isArray(lista) ? lista.slice() : [];
    if (posto === 3 || posto === 2) {
      return perChiave(items, (fb) => (fuso(fb) ? Infinity : (v[fb._id] && Number.isInteger(v[fb._id].davanti) ? v[fb._id].davanti : NaN)))
        .sort((a, b) => Number(fuso(a)) - Number(fuso(b)));
    }
    if (posto === 1 && modo === 'lettura') {
      return perChiave(items, (fb) => (v[fb._id] && Number.isInteger(v[fb._id].lettiPrima) ? v[fb._id].lettiPrima : NaN));
    }
    return items;
  }

  /** La voce ricordata, letta da una stringa salvata; una storta vale la predefinita. PURA. */
  function voceSalvata(raw) {
    if (raw === null || raw === undefined || String(raw).trim() === '') return VOCE_PREDEFINITA;
    const n = Number(raw);
    return POSTI.includes(n) ? n : VOCE_PREDEFINITA;
  }

  global.SN_FILA_POSTI = Object.freeze({
    POSTI, VOCI, VOCE_PREDEFINITA, postoDi, suInParole, testoPosto, titoloPosto, voceDi, partiziona, ordina, voceSalvata,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
