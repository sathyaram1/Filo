// Le modifiche di un mazzo come differenze che si annullano e si rifanno (#977), logica pura. Una modifica annullata
// tardi disfa solo ciò che aveva fatto lei: quello che è venuto dopo resta.
// Le registra src/main/services/deckStore.js, le applica deckAnnulla.js. Prove: tests/unit/deckModifiche.test.mjs.

(function (global) {
  'use strict';
  const Decks = global.SN_DECKS;

  const uguali = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
  const stessiTag = (a, b) => uguali(a || [], b || []);

  // I campi del mazzo che cambiano insieme: il nome col suo «automatico», il commander coi suoi dati.
  const CAMPI = {
    nome: (d) => ({ nome: d.nome, nomeAuto: d.nomeAuto }),
    commander: (d) => ({ commander: d.commander, commanderMeta: d.commanderMeta }),
    raggruppamento: (d) => ({ raggruppamento: d.raggruppamento }),
    budget: (d) => ({ budget: d.budget }),
  };

  /** Cosa è cambiato fra due stati dello stesso mazzo. null se niente. */
  function differenza(prima, dopo) {
    const campi = {};
    for (const [k, leggi] of Object.entries(CAMPI)) {
      if (!uguali(leggi(prima), leggi(dopo))) campi[k] = { prima: leggi(prima), dopo: leggi(dopo) };
    }
    const nuove = new Map(dopo.carte.map((c, i) => [c.scryfall_id, { voce: c, i }]));
    const carte = [];
    prima.carte.forEach((c, i) => {
      const n = nuove.get(c.scryfall_id);
      nuove.delete(c.scryfall_id);
      if (!n || !uguali(c, n.voce)) carte.push({ id: c.scryfall_id, posto: i, prima: c, dopo: n ? n.voce : null });
    });
    for (const [id, n] of nuove) carte.push({ id, posto: n.i, prima: null, dopo: n.voce });
    return carte.length || Object.keys(campi).length ? { campi, carte } : null;
  }

  // Da `via` a `verso` su una carta che c'è in tutti e due: solo ciò che la modifica aveva toccato. Le copie vanno per
  // differenza: annullare «togli 3 Foreste» dopo averne tolta un'altra ne rimette tre.
  function voceVerso(ora, via, verso) {
    const out = { ...ora, tags: [...ora.tags] };
    if (via.qty !== verso.qty) out.qty = Math.max(1, ora.qty + verso.qty - via.qty);
    if (!stessiTag(via.tags, verso.tags)) {
      if (stessiTag(ora.tags, via.tags)) out.tags = [...verso.tags];
      else {
        const tolti = via.tags.filter((t) => !verso.tags.includes(t));
        out.tags = ora.tags.filter((t) => !tolti.includes(t));
        for (const t of verso.tags) if (!via.tags.includes(t) && !out.tags.includes(t)) out.tags.push(t);
      }
    }
    const [gOra, gVia, gVerso] = [ora, via, verso].map((v) => v.gruppo_override || {});
    const gruppi = { ...gOra };
    for (const v of Decks.RAGGRUPPAMENTI) {
      if (gVia[v] === gVerso[v] || gOra[v] !== gVia[v]) continue;
      if (gVerso[v]) gruppi[v] = gVerso[v]; else delete gruppi[v];
    }
    if (Object.keys(gruppi).length) out.gruppo_override = gruppi; else delete out.gruppo_override;
    return out;
  }

  /**
   * Porta il mazzo indietro (`annulla`) o avanti (`rifai`) di una modifica. Ogni parte vale solo se il mazzo è ancora
   * dove la modifica l'aveva lasciato; una versione sola in più. Lo stesso riferimento se non c'era più niente da fare.
   */
  function applica(deck, diff, verso) {
    const [A, B] = verso === 'rifai' ? ['prima', 'dopo'] : ['dopo', 'prima'];
    const next = { ...deck };
    let fatto = false;
    const ferme = new Set();
    for (const [k, c] of Object.entries(diff.campi || {})) {
      if (!CAMPI[k]) continue;
      if (uguali(CAMPI[k](deck), c[A])) { Object.assign(next, c[B]); fatto = true; }
      // Il commander è già un altro: le due carte dello scambio restano dove sono, o una sparirebbe.
      else if (k === 'commander') for (const x of [c.prima.commander, c.dopo.commander]) ferme.add(x);
    }
    let carte = [...deck.carte];
    for (const c of [...(diff.carte || [])].sort((x, y) => x.posto - y.posto)) {
      if (ferme.has(c.id)) continue;
      const i = carte.findIndex((x) => x.scryfall_id === c.id);
      const [via, dove] = [c[A], c[B]];
      if (via && dove) {
        if (i < 0) continue;
        const v = voceVerso(carte[i], via, dove);
        if (uguali(v, carte[i])) continue;
        carte[i] = v;
      } else if (dove) {
        if (i >= 0) continue;
        carte.splice(Math.min(c.posto, carte.length), 0, dove);
      } else {
        if (i < 0) continue;
        // Entrata con questa modifica e cresciuta dopo: restano le copie arrivate dopo.
        if (carte[i].qty > via.qty) carte[i] = { ...carte[i], qty: carte[i].qty - via.qty };
        else carte.splice(i, 1);
      }
      fatto = true;
    }
    if (next.commander) carte = carte.filter((x) => x.scryfall_id !== next.commander);
    return fatto ? Decks.touch({ ...next, carte }) : deck;
  }

  const NOMI_VISTA = { tipo: 'tipo', tag: 'tag', cmc: 'costo di mana', colore: 'colore' };

  /** I nomi in fila: tanti si accorciano, e l'elenco intero si legge al passaggio del mouse. */
  function elenco(nomi, { max = 6 } = {}) {
    if (nomi.length <= max) return nomi.join(', ');
    const resto = nomi.slice(max - 2);
    const pulito = (t) => String(t).replace(/[[\]{}|`]/g, '');
    return `${nomi.slice(0, max - 2).join(', ')} {{e altre ${resto.length}|${resto.map(pulito).join(', ')}}}`;
  }

  /** Cosa ha fatto una modifica, a frasi. `nome(id)`: il nome della carta come va scritto. */
  function descrivi(diff, nome) {
    const di = (l) => elenco(l.map((c) => nome(c.id)));
    const per = (f) => (diff.carte || []).filter(f);
    const una = (l, a, b) => (l.length === 1 ? a : b);
    const out = [];
    const tolte = per((c) => c.prima && !c.dopo);
    const messe = per((c) => !c.prima && c.dopo);
    const copie = per((c) => c.prima && c.dopo && c.prima.qty !== c.dopo.qty);
    const tag = per((c) => c.prima && c.dopo && !stessiTag(c.prima.tags, c.dopo.tags));
    const gruppi = per((c) => c.prima && c.dopo && !uguali(c.prima.gruppo_override, c.dopo.gruppo_override));
    if (tolte.length) out.push(`${una(tolte, 'Tolta', 'Tolte')} dal mazzo: ${di(tolte)}.`);
    if (messe.length) out.push(`${una(messe, 'Messa', 'Messe')} nel mazzo: ${di(messe)}.`);
    if (copie.length) out.push(`Copie: ${copie.map((c) => `${nome(c.id)} da ${c.prima.qty} a ${c.dopo.qty}`).join(', ')}.`);
    if (tag.length) out.push(`Tag cambiati a ${di(tag)}.`);
    if (gruppi.length) out.push(`${una(gruppi, 'Spostata', 'Spostate')} di gruppo: ${di(gruppi)}.`);
    const k = diff.campi || {};
    if (k.commander) out.push(k.commander.dopo.commander ? `Commander: ${nome(k.commander.dopo.commander)}.` : 'Tolto il commander.');
    if (k.nome) out.push(`Nome del mazzo: «${k.nome.dopo.nome}».`);
    if (k.raggruppamento) out.push(`Carte raggruppate per ${NOMI_VISTA[k.raggruppamento.dopo.raggruppamento]}.`);
    if (k.budget) out.push(k.budget.dopo.budget === null ? 'Budget tolto.' : `Budget: ${Decks.budgetTesto(k.budget.dopo.budget)} €.`);
    return out;
  }

  // La stessa differenza vista dall'altra parte: annullare «tolta» si racconta «messa».
  function rovescia(diff) {
    return {
      campi: Object.fromEntries(Object.entries(diff.campi || {}).map(([k, c]) => [k, { prima: c.dopo, dopo: c.prima }])),
      carte: (diff.carte || []).map((c) => ({ ...c, prima: c.dopo, dopo: c.prima })),
    };
  }

  const oggetto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

  /** Una modifica riletta dal disco: con la forma giusta, o null. Il mazzo che ne esce ripassa comunque da sanitizeDeck. */
  function pulisci(m) {
    if (!oggetto(m) || typeof m.id !== 'string' || !m.id || !Array.isArray(m.parti)) return null;
    const voce = (v) => (oggetto(v) && Array.isArray(v.tags) && Number(v.qty) > 0 ? v : null);
    const parti = [];
    for (const p of m.parti) {
      if (!oggetto(p) || typeof p.deckId !== 'string' || !p.deckId) return null;
      if (oggetto(p.creato)) { parti.push({ deckId: p.deckId, creato: p.creato }); continue; }
      if (!oggetto(p.diff)) return null;
      const campi = {};
      for (const [k, c] of Object.entries(oggetto(p.diff.campi) ? p.diff.campi : {})) {
        if (CAMPI[k] && oggetto(c) && oggetto(c.prima) && oggetto(c.dopo)) campi[k] = { prima: c.prima, dopo: c.dopo };
      }
      const carte = (Array.isArray(p.diff.carte) ? p.diff.carte : [])
        .filter((c) => oggetto(c) && typeof c.id === 'string' && c.id && (voce(c.prima) || voce(c.dopo)))
        .map((c) => ({ id: c.id, posto: Math.max(0, Math.floor(Number(c.posto)) || 0), prima: voce(c.prima), dopo: voce(c.dopo) }));
      parti.push({ deckId: p.deckId, diff: { campi, carte } });
    }
    if (!parti.length) return null;
    const totale = Math.floor(Number(m.totale));
    return {
      id: m.id, parti, ...(m.annullata === true ? { annullata: true } : {}),
      ...(typeof m.esito === 'string' && m.esito ? { esito: m.esito.slice(0, 200) } : {}),
      ...(totale > 0 ? { totale } : {}),
    };
  }

  /** Lo stato che un file esportato fotografa: se non torna più uguale, il file è vecchio. */
  function firma(deck) {
    return `${deck.commander || ''}|${deck.carte.map((c) => `${c.scryfall_id}:${c.qty}`).sort().join(',')}`;
  }

  global.SN_DECK_MODIFICHE = { differenza, applica, descrivi, rovescia, elenco, pulisci, firma, NOMI_VISTA };
})(typeof globalThis !== 'undefined' ? globalThis : self);
