// Gli strumenti della chat dei Mazzi che fanno a parole i gesti del banco di lavoro e della libreria (#977): lo stesso
// stato del mouse, perché passano dalle stesse funzioni di src/shared/decks.js. Li registra chatDeiMazziStrumenti.js,
// che dà gli aiuti comuni. Prove: tests/decks-chat-azioni.spec.mjs.
'use strict';

const Annulla = require('./deckAnnulla');
const Esporta = require('./deckEsporta');

const g = () => globalThis;
const NOMI_VISTA = () => g().SN_DECK_MODIFICHE.NOMI_VISTA;

// Nomi confrontati senza maiuscole, accenti e segni: «lim-dul» è Lim-Dûl.
const piano = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}+]+/gu, ' ').trim();
const maiuscola = (t) => t.charAt(0).toUpperCase() + t.slice(1);

module.exports = function azioni({ fn, FINITO, mazzoDiAdesso, bozzaDi, tieniBozza, modifica, nota, giaDetta, suo, scryfallDownText }) {
  const carteDelMazzo = (descrizione) => ({
    type: 'array', description: descrizione,
    items: { type: 'object', properties: { nome: { type: 'string', description: 'Il nome come sta scritto nell\'elenco del mazzo.' }, id: { type: 'string', description: 'scryfall_id, se lo hai.' } } },
  });
  const MAZZO = { type: 'string', description: 'Il nome di un altro mazzo, solo se l\'utente lo nomina. Ometti per il mazzo corrente.' };
  const viste = ['tipo', 'tag', 'cmc', 'colore'];

  const DEFINIZIONI = [
    fn('togli_carte', 'Toglie carte dal mazzo ("togli Shock", "via tutte quelle sopra i 6 mana", "togli la 1 e la 3"). Riconosci tu la carta nell\'elenco del mazzo, anche se il nome è storpiato, parziale, in italiano o descritto ("quella col ragno"). Per il commander usa togli_commander.', {
      carte: { ...carteDelMazzo('Le carte da togliere.'), items: { type: 'object', properties: { nome: { type: 'string', description: 'Il nome come sta scritto nell\'elenco del mazzo.' }, id: { type: 'string', description: 'scryfall_id, se lo hai.' }, quantita: { type: 'integer', description: 'Quante copie togliere, se il mazzo ne ha più d\'una e l\'utente dice quante; per tutte, il numero che ne ha il mazzo. Se non lo dice ometti: Filo ne toglie una e lo scrive.' } } } },
      mazzo: MAZZO, finito: FINITO,
    }, ['carte']),
    fn('sposta_carte', 'Sposta carte in un altro gruppo di una vista, come trascinandole ("metti Solemn fra gli artefatti"). Per i tag, compresi "nel ramp" o "nel draw", usa cambia_tag.', {
      carte: carteDelMazzo('Le carte da spostare.'),
      vista: { type: 'string', enum: ['tipo', 'cmc', 'colore'], description: 'La vista a cui appartiene il gruppo, anche se non è quella aperta.' },
      gruppo: { type: ['string', 'null'], description: 'Il gruppo di arrivo. tipo: Creature, Istantanei, Stregonerie, Artefatti, Incantesimi, Planeswalker, Battaglie, Terre, Altro. cmc: 0, 1, 2, 3, 4, 5, 6, 7+. colore: Bianco, Blu, Nero, Rosso, Verde, Multicolore, Incolore. null rimette la carta nel suo gruppo naturale.' },
      finito: FINITO,
    }, ['carte', 'vista', 'gruppo']),
    fn('cambia_tag', 'Cambia i tag di carte precise del mazzo ("Solemn mettilo nel ramp", "togli il tag draw a Shock"). "Nel ramp, non nel draw" aggiunge ramp e toglie draw; se l\'utente non dice di togliere, aggiungi soltanto. Per taggare tutto il mazzo a giudizio usa tagga_carte.', {
      carte: carteDelMazzo('Le carte.'),
      aggiungi: { type: 'array', items: { type: 'string' }, description: 'I tag da mettere.' },
      togli: { type: 'array', items: { type: 'string' }, description: 'I tag da togliere.' },
      sostituisci: { type: 'boolean', description: 'true: restano solo i tag di aggiungi, gli altri se ne vanno. Con aggiungi vuoto toglie tutti i tag.' },
      finito: FINITO,
    }, ['carte']),
    fn('altro_mazzo', 'Copia o sposta carte fra due mazzi dell\'utente, con i loro tag e tutte le copie.', {
      carte: carteDelMazzo('Le carte, dal mazzo di partenza.'),
      da: { type: 'string', description: 'Il mazzo di partenza. Ometti per il mazzo corrente.' },
      a: { type: 'string', description: 'Il mazzo di arrivo. Ometti per il mazzo corrente.' },
      sposta: { type: 'boolean', description: 'true: escono dal mazzo di partenza. false: ne va una copia.' },
      finito: FINITO,
    }, ['carte', 'sposta']),
    fn('togli_commander', 'Toglie il commander: la carta torna nel mazzo come carta normale e le ricerche non hanno più il vincolo dei colori.', { finito: FINITO }),
    fn('cambia_vista', 'Cambia come si vede il mazzo: il raggruppamento dell\'elenco, i gruppi chiusi o aperti, cosa mostra il riquadro sotto l\'anteprima di una carta.', {
      per: { type: 'string', enum: viste, description: 'Il nuovo raggruppamento: cmc è il costo di mana.' },
      chiudi: { type: 'array', items: { type: 'string' }, description: 'I gruppi da chiudere, coi nomi della vista; ["tutti"] per tutti.' },
      apri: { type: 'array', items: { type: 'string' }, description: 'I gruppi da aprire; ["tutti"] per tutti.' },
      riquadro: { type: 'string', enum: ['dati', 'curva', 'prezzo', 'parere'], description: 'Cosa mostra il riquadro: dati della carta, mini curva di mana, prezzo e ristampe, parere di Filo.' },
      finito: FINITO,
    }),
    fn('rinomina_mazzo', 'Cambia il nome del mazzo. Un errore di battitura evidente correggilo.', {
      nome: { type: 'string', description: 'Il nome nuovo.' }, mazzo: MAZZO, finito: FINITO,
    }, ['nome']),
    fn('esporta_mazzo', 'Dà all\'utente la lista del mazzo nel formato che accettano Moxfield, Archidekt e gli altri siti: un file di testo nei Download, che la risposta mostra. Contiene le modifiche già fatte in questo turno.', {
      solo_testo: { type: 'boolean', description: 'true se vuole solo copiarla ("copiami la lista"): va negli appunti, senza file.' },
      mazzo: MAZZO, finito: FINITO,
    }),
    fn('annulla_modifica', 'Annulla o rifà modifiche del mazzo, fatte dalla chat o col mouse: sono numerate nel contesto, dalla più recente. "Annulla" è l\'ultima; "rimettila" è quella che ha tolto la carta. Ciò che è venuto dopo resta. Per disfare solo una parte di una modifica usa lo strumento di quella carta.', {
      quali: { type: 'array', items: { type: 'integer' }, description: 'I numeri nel contesto. Ometti per l\'ultima.' },
      rifai: { type: 'boolean', description: 'true per rifare una modifica annullata.' },
      finito: FINITO,
    }),
    fn('duplica_mazzo', 'Fa una copia del mazzo. Quello aperto resta aperto.', { mazzo: MAZZO, finito: FINITO }),
    fn('elimina_mazzo', 'L\'utente chiede di eliminare un mazzo: Filo gli chiede conferma, e finché non conferma il mazzo resta. Il turno finisce qui: chiamalo per ultimo.', { mazzo: MAZZO }),
    fn('apri_carta', 'Mostra una carta all\'utente: grande nel pannello a destra, sulla pagina di Scryfall, o col parere di Filo ricalcolato adesso.', {
      nome: { type: 'string', description: 'Il nome inglese della carta.' }, id: { type: 'string', description: 'scryfall_id, se lo hai.' },
      dove: { type: 'string', enum: ['pannello', 'scryfall', 'parere'] },
      finito: FINITO,
    }, ['dove']),
    fn('apri_mazzo', 'Apre un altro mazzo dell\'utente al posto di questo, o ne crea uno nuovo e lo apre.', {
      mazzo: { type: 'string', description: 'Il nome del mazzo da aprire, o quello del mazzo nuovo se l\'utente lo dice.' },
      nuovo: { type: 'boolean', description: 'true per crearne uno vuoto.' },
      finito: FINITO,
    }),
  ];

  // ── Aiuti ───────────────────────────────────────────────────────────────

  const nomeDi = (st, id) => (st.carte[id] && st.carte[id].name) || '';
  const scritta = (st, id) => (nomeDi(st, id) ? `[[${nomeDi(st, id)}]]` : 'una carta senza nome');
  const elenco = (st, ids) => g().SN_DECK_MODIFICHE.elenco(ids.map((id) => scritta(st, id)));
  const una = (l, a, b) => (l.length === 1 ? a : b);
  const altrove = (st, d) => (d.id === st.deck.id ? '' : `«${d.nome}»`);
  const no = (riga, perModello) => ({ esito: 'fallita', riga, perModello });

  /** L'esito di uno strumento: le frasi che l'utente vedrà, e al modello che le vede già. `resta`: qualcosa non è riuscito. */
  function fine(st, { esito = 'ok', riga, frasi, resta = false, perModello = '' }) {
    const dette = frasi.filter(Boolean);
    for (const f of dette) nota(st, f);
    return { esito, riga, resta, perModello: `${perModello}${giaDetta(dette)}`.trim() || 'Fatto.' };
  }

  // Il mazzo nominato, com'è a questo punto del turno. Un nome che va bene a più mazzi non sceglie il codice.
  async function bersaglio(st, nome) {
    const k = piano(nome);
    if (!k || k === piano(st.deck.nome)) return { d: await mazzoDiAdesso(st) };
    const tutti = [st.deck, ...st.mazzi].map((d) => bozzaDi(st, d));
    const uguali = tutti.filter((d) => piano(d.nome) === k);
    const simili = uguali.length ? uguali : tutti.filter((d) => piano(d.nome).includes(k));
    if (simili.length === 1) return { d: simili[0] };
    const nomi = (simili.length ? simili : tutti).map((d) => `«${d.nome}»`).join(', ');
    return { no: no('Mazzo non trovato', simili.length ? `Più mazzi hanno un nome così: ${nomi}. Chiedi all'utente quale.` : `Nessun mazzo si chiama così. I mazzi: ${nomi}.`) };
  }

  // Le carte chieste, ritrovate fra quelle del mazzo: per id, per nome, e solo se serve chiedendo a Scryfall che carta è.
  async function risolvi(st, deck, voci) {
    const out = { trovate: [], frasi: [], commander: false };
    const perNome = (n) => deck.carte.find((c) => {
      const nome = nomeDi(st, c.scryfall_id);
      return nome && (piano(nome) === piano(n) || nome.split(' // ').some((p) => piano(p) === piano(n)));
    });
    const mancano = [];
    let giu = null;
    for (const v of Array.isArray(voci) ? voci : []) {
      const id = String((v && v.id) || '').trim();
      const nome = String((v && v.nome) || '').trim();
      if (!id && !nome) continue;
      let entry = deck.carte.find((c) => c.scryfall_id === id) || (nome && perNome(nome));
      let chi = nome ? `«${nome}»` : scritta(st, id);
      const eCommander = (x, n) => !!deck.commander && (x === deck.commander || (!!n && piano(n) === piano(deck.commanderMeta && deck.commanderMeta.name)));
      if (!entry && eCommander(id, nome)) { out.commander = true; continue; }
      if (!entry && nome && !giu) {
        try {
          const card = await g().SN_SCRYFALL.named(nome, { signal: st.signal });
          if (card) {
            if (eCommander(card.id, card.name)) { out.commander = true; continue; }
            st.carte[card.id] = card;
            entry = deck.carte.find((c) => c.scryfall_id === card.id) || perNome(card.name);
            chi = `[[${card.name}]]`;
          }
        } catch (e) {
          if (st.signal.aborted) throw e;
          giu = e;
        }
      }
      if (entry) out.trovate.push({ id: entry.scryfall_id, quantita: Math.floor(Number(v.quantita)) || 0 });
      else mancano.push(chi);
    }
    if (mancano.length) {
      out.frasi.push(giu ? `Non ho riconosciuto ${mancano.join(', ')}: ${scryfallDownText(giu)}. Riprova tra poco.`
        : `Nel mazzo ${altrove(st, deck) ? `${altrove(st, deck)} ` : ''}non c'è ${mancano.join(', ')}.`);
    }
    return out;
  }

  // Una carta alla volta sulla bozza, e la stessa fila di passi sul mazzo riletto a fine turno.
  function applica(st, deck, passi) {
    const f = (d) => passi.reduce((x, p) => p(x), d);
    modifica(st, f(deck), f);
  }

  // ── Le azioni ───────────────────────────────────────────────────────────

  async function togliCarte(st, a) {
    const Decks = g().SN_DECKS;
    const b = await bersaglio(st, a.mazzo);
    if (b.no) return b.no;
    const r = await risolvi(st, b.d, a.carte);
    const passi = [];
    const via = [];
    const copie = [];
    let d = b.d;
    for (const t of r.trovate) {
      const era = d.carte.find((c) => c.scryfall_id === t.id);
      if (!era) continue;
      const n = Math.max(1, t.quantita);
      const passo = (x) => Decks.removeCopies(x, t.id, n).deck;
      passi.push(passo);
      d = passo(d);
      const ora = d.carte.find((c) => c.scryfall_id === t.id);
      if (ora) copie.push(`${era.qty - ora.qty === 1 ? 'Tolta 1 copia' : `Tolte ${era.qty - ora.qty} copie`} di ${scritta(st, t.id)}: ne ${ora.qty === 1 ? 'resta 1' : `restano ${ora.qty}`}.`);
      else via.push(t.id);
    }
    if (passi.length) applica(st, b.d, passi);
    const da = altrove(st, b.d) || 'dal mazzo';
    const nomi = r.trovate.map((t) => nomeDi(st, t.id)).join(', ');
    return fine(st, {
      esito: passi.length ? 'ok' : 'fallita', resta: r.commander || r.frasi.length > 0,
      riga: passi.length ? ['Tolte dal mazzo · ', suo(nomi)] : 'Nessuna carta tolta',
      frasi: [via.length ? `${una(via, 'Tolta', 'Tolte')} ${da === 'dal mazzo' ? da : `da ${da}`}: ${elenco(st, via)}.` : '', ...copie, ...r.frasi],
      perModello: r.commander ? 'Una di quelle è il commander: si toglie con togli_commander.' : '',
    });
  }

  async function spostaCarte(st, a) {
    const Decks = g().SN_DECKS;
    const vista = Decks.GRUPPI[a.vista] ? a.vista : 'tipo';
    const d = await mazzoDiAdesso(st);
    const nomi = [...new Set([...Decks.GRUPPI[vista], ...Decks.groupDeck({ ...d, raggruppamento: vista }, st.carte).map((x) => x.name)])];
    const naturale = a.gruppo === null || a.gruppo === undefined || !piano(a.gruppo);
    const gruppo = naturale ? null : nomi.find((n) => piano(n) === piano(a.gruppo));
    if (!naturale && !gruppo) return no('Gruppo non trovato', `Nella vista per ${NOMI_VISTA()[vista]} i gruppi sono: ${nomi.join(', ')}.`);
    const r = await risolvi(st, d, a.carte);
    const passi = [];
    const spostate = [];
    const ferme = [];
    for (const t of r.trovate) {
      const entry = d.carte.find((c) => c.scryfall_id === t.id);
      const passo = (x) => Decks.setGroupOverride(x, t.id, gruppo, vista);
      if (passo(d) === d || (gruppo && Decks.groupOf(entry, st.carte[t.id], vista) === gruppo)) { ferme.push(t.id); continue; }
      passi.push(passo);
      spostate.push(t.id);
    }
    if (passi.length) applica(st, d, passi);
    const dove = gruppo ? `in «${gruppo}»` : 'nel suo gruppo naturale';
    const altraVista = vista !== d.raggruppamento ? ` Si vede raggruppando per ${NOMI_VISTA()[vista]}.` : '';
    return fine(st, {
      esito: passi.length || ferme.length ? 'ok' : 'fallita', resta: r.commander || r.frasi.length > 0,
      riga: passi.length ? ['Spostate di gruppo · ', suo(spostate.map((id) => nomeDi(st, id)).join(', '))] : 'Nessuna carta spostata',
      frasi: [spostate.length ? `${una(spostate, 'Spostata', 'Spostate')} ${dove}: ${elenco(st, spostate)}.${altraVista}` : '',
        ferme.length ? `${una(ferme, 'Era', 'Erano')} già ${dove}: ${elenco(st, ferme)}.` : '', ...r.frasi],
      perModello: r.commander ? 'Il commander sta sopra l\'elenco e non si sposta di gruppo.' : '',
    });
  }

  async function cambiaTag(st, a) {
    const Decks = g().SN_DECKS;
    const d = await mazzoDiAdesso(st);
    const usati = Decks.tagOrderOf(d);
    // «Ramp» scritto con la maiuscola è il tag «ramp» che il mazzo ha già, non un secondo.
    const tag = (l) => [...new Set((Array.isArray(l) ? l : []).map((t) => String(t).trim()).filter(Boolean)
      .map((t) => usati.find((u) => piano(u) === piano(t)) || t.toLowerCase()))];
    const [piu, meno] = [tag(a.aggiungi), tag(a.togli)];
    const solo = a.sostituisci === true;
    if (!piu.length && !meno.length && !solo) return no('Tag non indicati', 'Mancano i tag da mettere o da togliere.');
    const r = await risolvi(st, d, a.carte);
    const passi = [];
    const cambiate = [];
    const ferme = [];
    for (const t of r.trovate) {
      const passo = (x) => {
        const c = x.carte.find((y) => y.scryfall_id === t.id);
        if (!c) return x;
        const restano = solo ? [] : c.tags.filter((y) => !meno.includes(y));
        return Decks.replaceCardTags(x, t.id, [...restano, ...piu.filter((y) => !restano.includes(y))]);
      };
      if (passo(d) === d) { ferme.push(t.id); continue; }
      passi.push(passo);
      cambiate.push(t.id);
    }
    if (passi.length) applica(st, d, passi);
    const nomi = (l) => l.map((t) => `«${t}»`).join(', ');
    const chi = elenco(st, cambiate);
    const frase = !cambiate.length ? ''
      : solo ? (piu.length ? `Ora ${chi} ${una(cambiate, 'ha', 'hanno')} solo ${una(piu, 'il tag', 'i tag')} ${nomi(piu)}.` : `Tolti tutti i tag a ${chi}.`)
        : [piu.length ? `${una(piu, 'Aggiunto il tag', 'Aggiunti i tag')} ${nomi(piu)} a ${chi}.` : '', meno.length ? `${una(meno, 'Tolto il tag', 'Tolti i tag')} ${nomi(meno)} a ${chi}.` : ''].filter(Boolean).join(' ');
    return fine(st, {
      esito: passi.length || ferme.length ? 'ok' : 'fallita', resta: r.commander || r.frasi.length > 0,
      riga: passi.length ? ['Cambiati i tag · ', suo(cambiate.map((id) => nomeDi(st, id)).join(', '))] : 'Nessun tag cambiato',
      frasi: [frase, ferme.length ? `I tag di ${elenco(st, ferme)} erano già così.` : '', ...r.frasi],
      perModello: r.commander ? 'Il commander non ha tag: sta fuori dall\'elenco.' : '',
    });
  }

  async function altroMazzo(st, a) {
    const Decks = g().SN_DECKS;
    const [da, verso] = [await bersaglio(st, a.da), await bersaglio(st, a.a)];
    if (da.no || verso.no) return da.no || verso.no;
    if (da.d.id === verso.d.id) return no('Mazzo mancante', 'Il mazzo di partenza e quello di arrivo sono lo stesso: di\' quale altro mazzo.');
    const sposta = a.sposta === true;
    const r = await risolvi(st, da.d, a.carte);
    const fatte = [];
    let sommate = 0;
    for (const t of r.trovate) {
      const [x, y] = [bozzaDi(st, da.d), bozzaDi(st, verso.d)];
      if (y.commander === t.id) { r.frasi.push(`${scritta(st, t.id)} è già il commander di «${y.nome}».`); continue; }
      const p = Decks.portaCarta(x, y, t.id, { sposta });
      sommate += p.merged ? 1 : 0;
      fatte.push(t.id);
      tieniBozza(st, p.da);
      tieniBozza(st, p.a);
      st.modifiche.push((mondo) => {
        const [m, n] = [mondo.get(x.id), mondo.get(y.id)];
        if (!m || !n || !m.carte.some((c) => c.scryfall_id === t.id)) return;
        const q = Decks.portaCarta(m, n, t.id, { sposta });
        mondo.set(x.id, q.da);
        mondo.set(y.id, q.a);
      });
    }
    return fine(st, {
      esito: fatte.length ? 'ok' : 'fallita', resta: r.commander || r.frasi.length > 0,
      riga: fatte.length ? [sposta ? 'Spostate in un altro mazzo · ' : 'Copiate in un altro mazzo · ', suo(fatte.map((id) => nomeDi(st, id)).join(', '))] : 'Nessuna carta portata',
      frasi: [fatte.length ? `${sposta ? una(fatte, 'Spostata', 'Spostate') : una(fatte, 'Copiata', 'Copiate')} da «${da.d.nome}» a «${verso.d.nome}»: ${elenco(st, fatte)}.${sommate ? ' Dove la carta c\'era già, le copie si sono sommate.' : ''}` : '', ...r.frasi],
      perModello: r.commander ? 'Il commander non sta fra le carte del mazzo: per portarlo di là aggiungilo in quel mazzo.' : '',
    });
  }

  async function togliCommander(st) {
    const Decks = g().SN_DECKS;
    const d = await mazzoDiAdesso(st);
    if (!d.commander) return fine(st, { esito: 'fallita', riga: 'Nessun commander da togliere', frasi: ['Questo mazzo non ha un commander.'] });
    const nome = (d.commanderMeta && d.commanderMeta.name) || '';
    const f = (x) => Decks.replaceCommander(x, '', null).deck;
    modifica(st, f(d), f);
    st.identity = null;
    return fine(st, {
      riga: ['Tolto il commander · ', suo(nome)],
      frasi: [`${nome ? `[[${nome}]]` : 'La carta'} non è più il commander: torna nel mazzo come carta normale.`],
    });
  }

  const RIQUADRI = { dati: ['default', 'i dati della carta'], curva: ['curve', 'la mini curva di mana'], prezzo: ['price', 'prezzo e ristampe'], parere: ['opinion', 'il parere di Filo'] };
  async function cambiaVista(st, a) {
    const Decks = g().SN_DECKS;
    let d = await mazzoDiAdesso(st);
    const frasi = [];
    const mancano = [];
    if (Decks.RAGGRUPPAMENTI.includes(a.per)) {
      if (a.per === d.raggruppamento) frasi.push(`Le carte sono già raggruppate per ${NOMI_VISTA()[a.per]}.`);
      else {
        const f = (x) => Decks.setRaggruppamento(x, a.per);
        d = f(d);
        modifica(st, d, f);
        frasi.push(`Carte raggruppate per ${NOMI_VISTA()[a.per]}.`);
      }
    }
    const gruppi = Decks.groupDeck(d, st.carte).map((x) => x.name);
    const scelti = (l) => {
      const chiesti = (Array.isArray(l) ? l : []).map(piano).filter(Boolean);
      if (chiesti.some((x) => x === 'tutti' || x === 'tutte')) return gruppi;
      return chiesti.map((x) => gruppi.find((n) => piano(n) === x) || (mancano.push(x), '')).filter(Boolean);
    };
    const [chiudi, apri] = [scelti(a.chiudi), scelti(a.apri)];
    if (chiudi.length || apri.length) {
      st.pagina.push({ fai: 'gruppi', chiudi, apri });
      const detti = (l) => (l.length === gruppi.length && l.length > 1 ? 'tutti i gruppi' : l.map((x) => `«${x}»`).join(', '));
      if (chiudi.length) frasi.push(`Chiuso ${detti(chiudi)}.`.replace('Chiuso tutti', 'Chiusi tutti'));
      if (apri.length) frasi.push(`Aperto ${detti(apri)}.`.replace('Aperto tutti', 'Aperti tutti'));
    }
    if (RIQUADRI[a.riquadro]) {
      st.pagina.push({ fai: 'riquadro', modulo: RIQUADRI[a.riquadro][0] });
      frasi.push(`Il riquadro sotto l'anteprima ora mostra ${RIQUADRI[a.riquadro][1]}.`);
    }
    if (mancano.length) return { ...fine(st, { esito: frasi.length ? 'ok' : 'fallita', riga: 'Cambiata la vista', frasi, resta: true }), perModello: `Questi gruppi non ci sono: ${mancano.join(', ')}. Quelli della vista: ${gruppi.join(', ') || 'nessuno'}.${giaDetta(frasi)}` };
    if (!frasi.length) return no('Vista non cambiata', 'Di\' il raggruppamento, i gruppi o il riquadro da cambiare.');
    return fine(st, { riga: a.per ? `Cambiata la vista · per ${NOMI_VISTA()[a.per] || ''}` : 'Cambiata la vista', frasi });
  }

  async function rinominaMazzo(st, a) {
    const Decks = g().SN_DECKS;
    const nome = String(a.nome || '').replace(/\s+/g, ' ').trim();
    if (!nome) return no('Nome mancante', 'Manca il nome nuovo.');
    const b = await bersaglio(st, a.mazzo);
    if (b.no) return b.no;
    const f = (x) => Decks.renameDeck(x, nome);
    const gia = f(b.d) === b.d;
    if (!gia) modifica(st, f(b.d), f);
    const doppio = [st.deck, ...st.mazzi].some((d) => d.id !== b.d.id && bozzaDi(st, d).nome.toLowerCase() === nome.toLowerCase());
    return fine(st, {
      riga: ['Rinominato il mazzo · ', suo(nome)],
      frasi: [gia ? `Il mazzo si chiama già «${nome}».` : (altrove(st, b.d) ? `«${b.d.nome}» ora si chiama «${nome}».` : `L'ho chiamato «${nome}».`),
        doppio ? 'Anche un altro tuo mazzo ha questo nome.' : ''],
    });
  }

  // La lista si fotografa qui, con le modifiche chieste prima; su disco o negli appunti ci va a turno finito, così «Ferma»
  // non lascia un file di modifiche mai fatte.
  async function esportaMazzo(st, a) {
    const b = await bersaglio(st, a.mazzo);
    if (b.no) return b.no;
    if (!b.d.carte.length && !b.d.commander) return fine(st, { esito: 'fallita', riga: 'Mazzo vuoto', frasi: ['Il mazzo è vuoto: non c\'è niente da esportare.'] });
    const foto = await Esporta.fotografa(b.d);
    st.esporta.push({ foto, soloTesto: a.solo_testo === true });
    const avvisi = Esporta.avvisi(foto);
    return {
      esito: 'ok', riga: a.solo_testo === true ? 'Copiata la lista' : ['Esportato il mazzo · ', suo(b.d.nome)], haEsito: true,
      perModello: `Filo mostra all'utente ${a.solo_testo === true ? 'che la lista è negli appunti' : 'il file nella risposta'}${avvisi.length ? `, e gli dice: «${avvisi.join(' ')}»` : ''}. Non ripeterlo e non riscrivere la lista.`,
    };
  }

  async function annullaModifica(st, a) {
    const Mod = g().SN_DECK_MODIFICHE;
    const verso = a.rifai === true ? 'rifai' : 'annulla';
    const numeri = (Array.isArray(a.quali) ? a.quali : []).map((n) => Math.floor(Number(n))).filter((n) => n > 0);
    const fuori = numeri.filter((n) => !st.fatte[n - 1]);
    if (fuori.length) return no('Modifica non trovata', `Le modifiche nel contesto vanno da 1 a ${st.fatte.length}.`);
    const scelte = numeri.length ? [...new Set(numeri)].sort((x, y) => (verso === 'annulla' ? x - y : y - x)).map((n) => st.fatte[n - 1])
      : [await Annulla.trova(st.deck.id, '', verso)].filter(Boolean);
    const buone = scelte.filter((m) => !!m.annullata === (verso === 'rifai') && !st.annulli.some((x) => x.id === m.id));
    if (!buone.length) return fine(st, { esito: 'fallita', riga: verso === 'rifai' ? 'Niente da rifare' : 'Niente da annullare', frasi: [Annulla.NIENTE[verso]] });
    for (const m of buone) {
      st.annulli.push({ id: m.id, verso });
      // La bozza va avanti con l'annullo, così una richiesta dopo nello stesso turno lavora sul mazzo giusto.
      for (const p of m.parti) {
        const d = p.diff && (p.deckId === st.deck.id ? await mazzoDiAdesso(st) : st.mazzi.filter((x) => x.id === p.deckId).map((x) => bozzaDi(st, x))[0]);
        if (d) tieniBozza(st, Mod.applica(d, p.diff, verso));
      }
    }
    const colori = (await mazzoDiAdesso(st)).commanderMeta;
    st.identity = colori && Array.isArray(colori.colors) ? colori.colors : null;
    return {
      esito: 'ok', haEsito: true,
      riga: verso === 'rifai' ? 'Rifatta una modifica' : (buone.length === 1 ? 'Annullata una modifica' : `Annullate ${buone.length} modifiche`),
      perModello: `${verso === 'rifai' ? 'Rifatta' : 'Annullata'}: Filo dice già all'utente com'è tornato il mazzo. Non ripeterlo.`,
    };
  }

  async function duplicaMazzo(st, a) {
    const Decks = g().SN_DECKS;
    const b = await bersaglio(st, a.mazzo);
    if (b.no) return b.no;
    const copia = Decks.duplicateDeck(b.d);
    st.modifiche.push((mondo) => {
      const src = mondo.get(b.d.id);
      if (src) mondo.set(copia.id, { ...Decks.duplicateDeck(src), id: copia.id });
    });
    st.mazzi.push(copia);
    st.apribili.push({ id: copia.id, nome: copia.nome });
    return fine(st, { riga: ['Duplicato il mazzo · ', suo(b.d.nome)], frasi: [`Fatta la copia di «${b.d.nome}»: si chiama «${copia.nome}».`] });
  }

  // Come svuotare la chat: la conferma è della pagina, e il mazzo resta finché l'utente non la dà.
  async function eliminaMazzo(st, a) {
    const b = await bersaglio(st, a.mazzo);
    if (b.no) return b.no;
    st.eliminaMazzo = { id: b.d.id, nome: b.d.nome };
    nota(st, `Elimino «${b.d.nome}»? Con il mazzo se ne va anche la sua chat.`);
    return { esito: 'ok', riga: ['Chiesto di eliminare · ', suo(b.d.nome)], perModello: 'Filo chiede conferma all\'utente.' };
  }

  async function apriCarta(st, a) {
    const d = await mazzoDiAdesso(st);
    const nome = String(a.nome || '').trim();
    const r = await risolvi(st, d, [{ id: a.id, nome }]);
    let id = r.trovate.length ? r.trovate[0].id : (r.commander ? d.commander : '');
    if (!id) id = (st.carte[a.id] && a.id) || Object.keys(st.carte).find((k) => nome && piano(nomeDi(st, k)) === piano(nome)) || '';
    // risolvi() ha già chiesto a Scryfall: la carta che ha riconosciuto è fra quelle del turno, anche se non è nel mazzo.
    if (!id && nome) id = Object.keys(st.carte).find((k) => r.frasi.some((f) => f.includes(`[[${nomeDi(st, k)}]]`))) || '';
    if (id && !st.carte[id]) Object.assign(st.carte, await g().SN_SCRYFALL.cards([id], { signal: st.signal }).catch(() => ({})));
    const card = id && st.carte[id];
    if (!card) return fine(st, { esito: 'fallita', riga: 'Carta non trovata', frasi: [`Non ho trovato la carta «${nome || a.id || ''}».`] });
    st.extra[id] = card;
    if (a.dove === 'scryfall') {
      const e = card.scryfallUri ? await st.apri(card.scryfallUri) : { aperto: false };
      if (!e.aperto) return fine(st, { esito: 'fallita', riga: 'Pagina non aperta', frasi: [e.frase || `Non sono riuscito ad aprire [[${card.name}]] su Scryfall. Riprova dal tasto destro sulla carta.`] });
      return fine(st, { riga: ['Aperta su Scryfall · ', suo(card.name)], frasi: [`Aperta su Scryfall: [[${card.name}]].`] });
    }
    st.pagina.push({ fai: a.dove === 'parere' ? 'parere' : 'carosello', id });
    return fine(st, {
      riga: [a.dove === 'parere' ? 'Aggiornato il parere · ' : 'Mostrata una carta · ', suo(card.name)],
      frasi: [a.dove === 'parere' ? `Ricalcolo il parere su [[${card.name}]]: lo leggi nel pannello a destra.` : `Ecco [[${card.name}]], nel pannello a destra.`],
    });
  }

  async function apriMazzo(st, a) {
    const nome = String(a.mazzo || '').replace(/\s+/g, ' ').trim();
    if (a.nuovo === true) {
      st.pagina.push({ fai: 'nuovo_mazzo', nome });
      return fine(st, { riga: 'Creato un mazzo nuovo', frasi: [nome ? `Creo il mazzo «${nome}» e lo apro.` : 'Creo un mazzo nuovo e lo apro.'] });
    }
    if (!nome) return no('Mazzo non indicato', 'Manca il nome del mazzo da aprire.');
    const b = await bersaglio(st, nome);
    if (b.no) return b.no;
    if (b.d.id === st.deck.id) return fine(st, { riga: 'Mazzo già aperto', frasi: [`«${b.d.nome}» è già aperto.`] });
    st.pagina.push({ fai: 'apri_mazzo', id: b.d.id });
    return fine(st, { riga: ['Aperto il mazzo · ', suo(b.d.nome)], frasi: [`Apro «${b.d.nome}».`] });
  }

  return {
    DEFINIZIONI,
    ESEGUI: {
      togli_carte: togliCarte,
      sposta_carte: spostaCarte,
      cambia_tag: cambiaTag,
      altro_mazzo: altroMazzo,
      togli_commander: togliCommander,
      cambia_vista: cambiaVista,
      rinomina_mazzo: rinominaMazzo,
      esporta_mazzo: esportaMazzo,
      annulla_modifica: annullaModifica,
      duplica_mazzo: duplicaMazzo,
      elimina_mazzo: eliminaMazzo,
      apri_carta: apriCarta,
      apri_mazzo: apriMazzo,
    },
  };
};

// Cosa la modifica ha appena rotto: detto solo se prima non c'era. Filo non rimedia da solo.
module.exports.problemiNuovi = function problemiNuovi(prima, dopo, cards) {
  const Decks = g().SN_DECKS;
  const [era, ora] = [Decks.legalityChecks(prima, cards), Decks.legalityChecks(dopo, cards)];
  const nuove = (k) => ora[k].violations.filter((n) => !era[k].violations.includes(n));
  const fuori = nuove('identity');
  return [
    era.count >= 100 && ora.count < 100 ? `Il mazzo scende sotto le 100 carte: ${100 - ora.count === 1 ? 'ne manca 1' : `ne mancano ${100 - ora.count}`}.` : '',
    fuori.length ? `${fuori.length === 1 ? 'Resta' : 'Restano'} fuori dai colori del commander: ${g().SN_DECK_MODIFICHE.elenco(fuori.map((n) => `[[${n}]]`))}.` : '',
  ].filter(Boolean);
};
