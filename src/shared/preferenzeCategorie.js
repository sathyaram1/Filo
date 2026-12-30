// Le voci delle categorie di siti bloccate, a parole: le categorie e il riconoscimento delle loro pagine. Le usa preferences.js.

(function (global) {
  'use strict';

  const { nidifica, dentro } = global.SN_PREFERENZE_COMUNI;
  const { interruttore } = global.SN_PREFERENZE_ELENCHI;

  // #984 — le categorie di siti bloccate a parole. Aggiungerne o riaccenderne una alza una difesa (costo 1); toglierla o
  // spegnerla la abbassa (costo 4, la parola «conferma»): decisione dell'owner D48. Le forme: src/shared/categorieSiti.js.
  const VERSI_CATEGORIE = Object.freeze({
    aggiungi: 'aggiungi', blocca: 'aggiungi', togli: 'togli', rimuovi: 'togli', sblocca: 'togli',
    spegni: 'spegni', disattiva: 'spegni', accendi: 'accendi', riaccendi: 'accendi', attiva: 'accendi',
  });
  function categorieBloccate() {
    const P = 'security.siteBlock.categorie';
    const S = 'security.siteBlock.categorieSpente';
    const nome = 'Categorie di siti bloccate';
    const CS = () => {
      if (!global.SN_CATEGORIE_SITI && typeof require === 'function') require('./categorieSiti.js');
      return global.SN_CATEGORIE_SITI;
    };
    return {
      keys: ['categorie_bloccate', 'categorie bloccate', 'categorie di siti bloccate', 'categorie di siti', 'blocca categorie',
        'blocco per categorie', 'siti per categoria', 'categorie di siti da bloccare'],
      scrive: [P, S],
      aiuto: '"aggiungi <categorie>" | "togli <categorie>" | "spegni <categorie>" | "accendi <categorie>" (categorie di siti che '
        + 'Filo non apre, scritte a parole come «scommesse» o «siti porno»; più categorie separate da virgole)',
      costo: 2,
      allenta: (r) => !!r.categorie && (r.categorie.op === 'togli' || r.categorie.op === 'spegni'),
      // Una categoria che le parole non riconoscono si dice subito: l'elenco lo cerca un modello, e forse non c'è.
      // Senza il riconoscimento delle pagine una categoria senza elenco non ferma niente: si dice, col modo di accenderlo.
      avviso: (r, attuali) => {
        const ignote = r.categorie && r.categorie.op === 'aggiungi' ? r.categorie.voci.filter((x) => !CS().riconosci(x)) : [];
        const pagine = dentro(attuali, 'security.siteBlock.categoriePagine') !== false;
        const senzaElenco = pagine
          ? 'se non c\'è la riconosce pagina per pagina'
          : 'se non c\'è oggi non la sa riconoscere, perché «Riconosci anche i siti che nessun elenco conosce» è spento';
        return ignote.length
          ? `${ignote.map((x) => `«${x}»`).join(', ')}: Filo non la riconosce dalle parole; cerca con un modello un elenco di siti che le corrisponde, e ${senzaElenco} (lo dice la pagina Sicurezza sotto la categoria)`
          : '';
      },
      risk: 'Cambia le categorie di siti che Filo non apre. Una categoria tolta o spenta fa riaprire i suoi siti da ogni '
        + 'strada; una aggiunta li ferma finché non scegli «Apri comunque».',
      build(v, attuali) {
        const m = String(v == null ? '' : v).trim().match(/^(\S+)\s+([\s\S]+)$/);
        const op = m && VERSI_CATEGORIE[m[1].toLowerCase()];
        if (!op) return null;
        const voci = CS().normalizza(m[2].split(/[,;\n]/));
        if (!voci.length) return { rifiuto: 'Scrivi la categoria di siti, per esempio «scommesse».' };
        const label = `${nome} → ${op} ${voci.join(', ')}`;
        // Le categorie le scrive il modello: stanno nel riquadro del valore, mai fra le parole di Filo (#592.21).
        const scritto = { categorie: { op, voci }, campo: `${nome} (${op})`, valore: voci.join(', ') };
        // Senza le impostazioni di adesso (il controllo prima dell'OK) il verso basta: il cambio si calcola eseguendo.
        if (!attuali) return { partial: {}, label, ...scritto };
        let cat = CS().normalizza(dentro(attuali, P));
        let off = CS().normalizza(dentro(attuali, S));
        const k = CS().chiave;
        const ha = (l, x) => l.some((y) => k(y) === k(x));
        const senza = (l, x) => l.filter((y) => k(y) !== k(x));
        const ora = () => (cat.length ? `adesso sono: ${cat.join(', ')}` : 'adesso non ce n\'è nessuna');
        const prima = JSON.stringify([cat, off]);
        for (const x of voci) {
          if (op === 'aggiungi') {
            if (ha(cat, x)) { off = senza(off, x); continue; }
            const n = CS().nuova(x, cat);
            if (n.rifiuto) return { rifiuto: n.rifiuto };
            cat = cat.concat(n.testo);
          } else {
            if (!ha(cat, x)) return { rifiuto: `«${x}» non è fra le categorie bloccate (${ora()})` };
            if (op === 'togli') { cat = senza(cat, x); off = senza(off, x); } else if (op === 'spegni') { if (!ha(off, x)) off = off.concat(cat.find((y) => k(y) === k(x))); } else off = senza(off, x);
          }
        }
        if (JSON.stringify([cat, off]) === prima) {
          const gia = { aggiungi: 'già fra le categorie bloccate e accese', spegni: 'già spente', accendi: 'già accese' }[op] || 'invariate';
          return { rifiuto: `${voci.map((x) => `«${x}»`).join(', ')}: ${gia} (${ora()})` };
        }
        return { partial: nidifica('security.siteBlock', { categorie: cat, categorieSpente: off }), label, ...scritto };
      },
    };
  }

  const VOCI = [
    categorieBloccate(),
    interruttore({
      keys: ['categorie_pagine', 'riconosci le pagine delle categorie', 'riconoscimento delle pagine', 'pagine sconosciute',
        'riconosci le pagine sconosciute', 'controlla le pagine sconosciute'],
      percorso: 'security.siteBlock.categoriePagine',
      nome: 'Riconoscimento delle pagine delle categorie bloccate',
      stati: ['acceso', 'spento'],
      aiuto: 'true | false (con una categoria bloccata accesa, un modello guarda indirizzo e inizio delle pagine che nessun '
        + 'elenco conosce e le ferma se sono di quella categoria; la stima del costo col modello scelto sta accanto alla voce, in Sicurezza)',
      risk: 'Decide se Filo manda indirizzo e inizio delle pagine che nessun elenco conosce al modello scelto per riconoscerle. '
        + 'Spento, niente esce dal computer, ma i popup e le pagine di una categoria bloccata che mancano dagli elenchi si aprono.',
    }),
  ];

  global.SN_PREFERENZE_CATEGORIE = { VOCI };
})(typeof globalThis !== 'undefined' ? globalThis : self);
