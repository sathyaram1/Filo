// Il posto di un feedback nella fila come lo mostra Gestione (SPEC-FILA § 1, #3114): quale voce del selettore, il testo
// sulla riga e nel suo hover, l'ordine dentro una voce, i conteggi per posto. I posti, il posto senza priorità e i motivi
// del posto fuori dalla fila li legge da SN_FB_TRANSITIONS, mai ricopiati. Prove: tests/unit/filaPosti.test.mjs.
(function (global) {
  'use strict';

  if (!global.SN_FB_TRANSITIONS && typeof require === 'function') require('./feedbackTransitions.js');
  if (!global.SN_FILA_QUANTO && typeof require === 'function') require('./filaQuanto.js');
  const T = global.SN_FB_TRANSITIONS;
  const Q = global.SN_FILA_QUANTO;
  if (!T || !T.POSTI || !Q) throw new Error('carica shared/feedbackTransitions.js e shared/filaQuanto.js prima di filaPosti.js');

  const una = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  // Dal più alto: l'ordine del selettore. POSTO dà il numero di ogni ruolo del dato (emergenza, fila, fuori, catalogo).
  const POSTI = Object.freeze(Object.keys(T.POSTI).map(Number).filter(Number.isInteger).sort((a, b) => b - a));
  const POSTO = Object.freeze(Object.fromEntries(POSTI.map((n) => [T.POSTI[n], n])));
  const TESTI = {
    emergenza: { nome: 'Emergenze', riga: 'Partono appena possibile, davanti a tutta la fila.', vuota: 'Nessuna emergenza.' },
    fila: { nome: 'In fila', riga: 'Vengono fatti tutti: i nuovi nell’ordine in cui sono entrati, fra quelli già iniziati prima chi aspetta da più tempo.', vuota: 'Nessun lavoro in fila.' },
    fuori: { nome: 'Fuori dalla fila', riga: 'Da giudicare, o fermi su qualcosa che non è un lavoro in fila.', vuota: 'Niente da giudicare né fermo.' },
    catalogo: { nome: 'Catalogo', riga: 'Cose che possono aspettare: si pescano quando la fila è corta.', vuota: 'Il catalogo è vuoto.' },
  };
  const VOCI = Object.freeze(Object.fromEntries(POSTI.map((n) => [n,
    Object.freeze(TESTI[T.POSTI[n]] || { nome: `Posto ${n}`, riga: '', vuota: 'Nessun feedback qui.' })])));
  const VOCE_PREDEFINITA = POSTO.fila;
  // Il primo motivo dell'elenco è quello di chi non ne ha uno scritto (FEEDBACK-STATES.md §3c: «senza, da_giudicare»).
  const MOTIVI = T.POSTO_UNO_MOTIVI;
  const FERMO = 'fermo';
  const PAROLE_MOTIVO = { da_giudicare: ['da giudicare', 'da giudicare'], fermo: ['fermo', 'fermi'] };
  const CIFRATA_RE = /^FENC\d*:/;
  const ruolo = (posto) => T.POSTI[posto] || '';
  const motivoDi = (m) => (MOTIVI.includes(m) ? m : MOTIVI[0]);

  /**
   * Il posto della riga dai suoi campi (la priorità già decifrata dalla pagina, `posto1` del server), come lo calcola il
   * server (routine/fila.postoDi): senza priorità vale `POSTO_SENZA_PRIORITA`. null se la priorità non si legge. PURA.
   */
  function postoDi(fb) {
    if (!fb || typeof fb !== 'object') return null;
    const raw = fb.priority;
    if (typeof raw === 'string' && CIFRATA_RE.test(raw)) return null;
    const n = raw === undefined || raw === null || raw === '' ? T.POSTO_SENZA_PRIORITA : Number(raw);
    if (!POSTI.includes(n)) return null;
    if (n !== POSTO.fuori) return { posto: n };
    const p = fb.posto1 && typeof fb.posto1 === 'object' ? fb.posto1 : {};
    const motivo = motivoDi(p.motivo);
    if (motivo !== FERMO) return { posto: n, motivo };
    return { posto: n, motivo, su: una(p.su).slice(0, 200), causa: una(p.causa).slice(0, 40) };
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

  const fuso = (fb) => String((fb && fb.status) || '') === 'done';
  const inFila = (posto) => ruolo(posto) === 'emergenza' || ruolo(posto) === 'fila';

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
    if (ruolo(p.posto) === 'emergenza') return `emergenza: ${pos}`;
    if (ruolo(p.posto) === 'fila') {
      if (!Number.isInteger(v.davanti)) return 'in fila: -';
      return `in fila: ${pos}, ${Q.circaGiorni(v.giorni) || 'giorni -'}`;
    }
    if (ruolo(p.posto) === 'catalogo') return 'catalogo';
    if (p.motivo === FERMO) {
      const su = p.su || una(v.su);
      return su ? `fermo: ${suInParole(su)}` : 'fermo';
    }
    const r = Number.isInteger(v.rimandi) && v.rimandi > 0 ? v.rimandi : 0;
    return r ? `da giudicare, rimandato ${Q.conta(r, 'volta', 'volte')}` : 'da giudicare';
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
    if (inFila(p.posto)) {
      righe.push(Number.isInteger(v.davanti) ? `${v.davanti} davanti` : 'Davanti: -');
      if (Number.isFinite(v.giorni)) righe.push(Q.circaGiorni(v.giorni).replace(/^c/, 'C'));
      const l = lavoro && typeof lavoro === 'object' ? lavoro : null;
      if (l && l.partito) righe.push('In corso');
      else if (l && l.parte) righe.push('Parte al prossimo giro');
      else if (l && l.perche) righe.push(`Non parte: ${una(l.perche)}`);
    } else if (ruolo(p.posto) === 'fuori' && p.motivo !== FERMO) {
      const n = v.lettiPrima;
      righe.push(Number.isInteger(n) ? `${n} ${n === 1 ? 'verrà letto' : 'verranno letti'} prima di lui` : '- verranno letti prima di lui');
    } else if (ruolo(p.posto) === 'fuori') {
      righe.push('Rientra al suo posto quando il motivo cade');
    } else {
      righe.push(VOCI[p.posto].riga);
    }
    return righe.join('\n');
  }

  /** La voce del selettore in cui si elenca una riga della Fila: il suo posto, un fuso in fila, illeggibile fuori. PURA. */
  function voceDi(fb) {
    if (fuso(fb)) return POSTO.fila;
    const p = postoDi(fb);
    return p ? p.posto : POSTO.fuori;
  }

  /** { posto: [] } per ogni posto, nell'ordine ricevuto. PURA. */
  function partiziona(lista) {
    const out = Object.fromEntries(POSTI.map((n) => [n, []]));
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

  /** Il modo «lettura» dell'ordine vale solo fuori dalla fila: altrove non c'è. PURA. */
  const ordineValido = (posto, modo) => modo !== 'lettura' || ruolo(posto) === 'fuori';

  /**
   * L'ordine dentro una voce: emergenze e fila per posto in fila (i fusi in fondo); fuori dalla fila col modo «lettura»
   * per chi verrà letto prima (i fermi dopo); il resto com'era. `voci`: { id: voce del server }. PURA.
   */
  function ordina(lista, posto, voci, modo) {
    const v = voci && typeof voci === 'object' ? voci : {};
    const items = Array.isArray(lista) ? lista.slice() : [];
    if (inFila(posto)) {
      return perChiave(items, (fb) => (fuso(fb) ? Infinity : (v[fb._id] && Number.isInteger(v[fb._id].davanti) ? v[fb._id].davanti : NaN)))
        .sort((a, b) => Number(fuso(a)) - Number(fuso(b)));
    }
    if (ruolo(posto) === 'fuori' && modo === 'lettura') {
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

  /** Quanti per posto e, fuori dalla fila, per motivo, dalle voci del server. null se la fila non c'è. PURA. */
  function contaVoci(voci, accesa) {
    if (!accesa) return null;
    const posti = Object.fromEntries(POSTI.map((n) => [n, 0]));
    const motivi = Object.fromEntries(MOTIVI.map((m) => [m, 0]));
    for (const v of Object.values(voci || {})) {
      if (!v || !POSTI.includes(v.posto)) continue;
      posti[v.posto] += 1;
      if (v.posto === POSTO.fuori) motivi[motivoDi(v.motivo)] += 1;
    }
    return { posti, motivi };
  }

  /** «Emergenze 1 · In fila 3 · Fuori dalla fila 3 (2 da giudicare, 1 fermo) · Catalogo 1»; senza conti, trattini. PURA. */
  function testoConteggi(c) {
    const n = (k, x) => (c ? Q.numero(c[k][x]) : '-');
    return POSTI.map((p) => {
      const base = `${VOCI[p].nome} ${n('posti', p)}`;
      if (p !== POSTO.fuori) return base;
      const motivi = MOTIVI.map((m) => {
        const parole = PAROLE_MOTIVO[m] || [m, m];
        return `${n('motivi', m)} ${c && c.motivi[m] === 1 ? parole[0] : parole[1]}`;
      });
      return `${base} (${motivi.join(', ')})`;
    }).join(' · ');
  }

  global.SN_FILA_POSTI = Object.freeze({
    POSTI, POSTO, VOCI, VOCE_PREDEFINITA, postoDi, suInParole, testoPosto, titoloPosto, voceDi, partiziona, ordina,
    ordineValido, voceSalvata, contaVoci, testoConteggi,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
