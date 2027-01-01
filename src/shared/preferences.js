// Mappa "linguaggio naturale → preferenza dell'app" per IMPOSTA_PREFERENZA: quale voce indica una chiave detta in chat,
// cosa si salva, costo e difesa abbassata (#530). Le voci stanno in preferenze<Area>.js: qui si uniscono, nel loro ordine.
// Regole: tests/unit/preferences.test.mjs (rischio obbligatorio, testo libero mai tagliato) e vociImpostazioni.test.mjs (`scrive`, `aiuto`).

(function (global) {
  'use strict';

  // Nel main le carica il loader; negli unit test che caricano solo questo file le porta require.
  if (!global.SN_SCRIVI_OVUNQUE && typeof require === 'function') require('./scriviOvunque.js');
  const PARTI = ['Comuni', 'Elenchi', 'Aspetto', 'Autonomia', 'AvvisiCentro', 'Bluetooth', 'Bordi', 'Campi', 'Cartelle', 'Categorie', 'Chat', 'Computer',
    'Correttore', 'LettoreAudio', 'Modelli', 'Pagine', 'Privacy', 'Schede', 'Sicurezza', 'Siti', 'Suoni', 'Tasti', 'Voce'];
  for (const parte of PARTI) {
    if (!global[`SN_PREFERENZE_${parte.toUpperCase()}`] && typeof require === 'function') require(`./preferenze${parte}.js`);
  }

  const {
    parsePrefBool, testoVisibile, parseItalianNumber, cifre, conVirgola, ritorno, nidifica, dentro, durataDetta, pianoChiave,
  } = global.SN_PREFERENZE_COMUNI;
  const { vocePer, sitoLeggibile } = global.SN_PREFERENZE_ELENCHI;
  const { nomeCartella } = global.SN_PREFERENZE_CARTELLE;
  const { tonoDa, TONI_ETICHETTE } = global.SN_PREFERENZE_SUONI;
  const { PARAMETRI_COLORE_TAB } = global.SN_PREFERENZE_SCHEDE;
  const {
    funzioneDetta, nomiDetti, doveModelloScelto, SENZA_CHIAVE_PROPRIA,
  } = global.SN_PREFERENZE_MODELLI;

  const sitoLeggibileDi = sitoLeggibile;
  // In Automatico un sito dove Filo ti ha visto entrare è «connesso» come un fidato: «non restare connesso su X»
  // in chat lo toglie da tutti e due gli elenchi, come la voce del menu della scheda (#759).
  const TOGLIE_ANCHE = {
    'security.cookies.trustedSites': (correnti) => {
      const m = dentro(correnti, 'security.cookies.mode');
      return m === 'privacy' || m === 'manual' ? null : 'security.cookies.loggedSites';
    },
  };
  // L'elenco nuovo a partire da quello di adesso: { partial } da salvare, o { invariato } col perché.
  function applicaElenco(e, correnti) {
    const sitoLeggibile = e.percorso === 'documenti.cartelle' ? nomeCartella : sitoLeggibileDi;
    const attuale = (Array.isArray(dentro(correnti, e.percorso)) ? dentro(correnti, e.percorso) : [])
      .filter((x) => typeof x === 'string' && x.trim());
    // Una voce salvata prima della riduzione (mail.google.com) è la stessa di quella ridotta (google.com).
    const presente = (voci, x) => voci.includes(x) || voci.includes(vocePer(e.percorso, x));
    let nuovo;
    if (e.op === 'aggiungi') nuovo = attuale.concat(e.voci.filter((x) => !attuale.some((a) => a === x || vocePer(e.percorso, a) === x)));
    else if (e.op === 'togli') nuovo = attuale.filter((x) => !presente(e.voci, x));
    else nuovo = e.voci.slice();
    // Qui una voce copre i suoi sottodomini: «riaccendila su docs.figma.com» toglie anche figma.com (#4303).
    if (e.percorso === 'scriviOvunque.siti' && e.op !== 'sostituisci') {
      const O = global.SN_SCRIVI_OVUNQUE;
      nuovo = e.voci.reduce((l, v) => O.cambia(l, v, e.op === 'aggiungi') || l, attuale);
    }
    const abbinato = e.op === 'togli' && TOGLIE_ANCHE[e.percorso] ? TOGLIE_ANCHE[e.percorso](correnti) : null;
    const primaAbbinato = abbinato && Array.isArray(dentro(correnti, abbinato)) ? dentro(correnti, abbinato) : [];
    const dopoAbbinato = primaAbbinato.filter((x) => !presente(e.voci, x));
    if (abbinato && dopoAbbinato.length !== primaAbbinato.length) {
      const partial = nidifica(e.percorso, nuovo);
      const seg = abbinato.split('.');
      const padre = seg.slice(0, -1).reduce((o, k) => { o[k] = o[k] || {}; return o[k]; }, partial);
      padre[seg[seg.length - 1]] = dopoAbbinato;
      return { partial, lista: nuovo };
    }
    if (nuovo.length === attuale.length && nuovo.every((x, i) => x === attuale[i])) {
      const ha = attuale.length ? `adesso contiene: ${attuale.map(sitoLeggibile).join(', ')}` : 'adesso è vuoto';
      const voci = e.voci.map(sitoLeggibile).join(', ');
      const perche = e.op === 'aggiungi' ? `${voci} ${e.voci.length > 1 ? 'ci sono' : 'c\'è'} già`
        : e.op === 'togli' ? `${voci} non ${e.voci.length > 1 ? 'ci sono' : 'c\'è'}` : 'è già così';
      return { invariato: `nell'elenco «${e.nome}» ${perche} (${ha})` };
    }
    return { partial: nidifica(e.percorso, nuovo), lista: nuovo };
  }

  // La riflessione e le parole imparate (#3450): le voci stanno in un file loro.
  function riflessione() {
    if (!global.SN_PREFERENZE_RIFLESSIONE && typeof require === 'function') { try { require('./preferenzeRiflessione.js'); } catch (_) {} }
    const P = global.SN_PREFERENZE_RIFLESSIONE;
    return P ? P.setters({ parsePrefBool, durataDetta, parseItalianNumber, conVirgola }) : [];
  }
  // La salute del computer (#4268), anche lei in un file suo.
  function salute() {
    if (!global.SN_PREFERENZE_SALUTE && typeof require === 'function') { try { require('./preferenzeSalute.js'); } catch (_) {} }
    return global.SN_PREFERENZE_SALUTE ? global.SN_PREFERENZE_SALUTE.setters({ parsePrefBool, durataDetta, parseItalianNumber, conVirgola }) : [];
  }

  // Ogni voce: sinonimi di chiave + build(valore) → { partial, label }; `partial` si fonde nelle impostazioni.
  // `costo` (0-3) è il costo di sbagliare quando la cambia FILO dalla chat. Una voce con `allenta(r, attuali)` è un
  // freno (regola del freno, #1312): toglierlo è costo 4, stringerlo costo 1; il suo `costo` resta quello del cambio
  // per il registro dei cambi; `stringe(r)` dà costo 1 al verso che toglie portata a Filo in una voce che non è un freno.
  // `risk` è obbligatorio dal costo 2 o con `allenta`: è il rischio che il popup mostra.
  // L'ordine dei gruppi conta: una chiave vaga resta della prima voce che la prende, e il modello legge le voci così.
  const PREF_SETTERS = [
    ...global.SN_PREFERENZE_ASPETTO.VOCI,
    ...global.SN_PREFERENZE_SCHEDE.VOCI_ARCHIVIO,
    ...global.SN_PREFERENZE_BORDI.VOCI,
    ...global.SN_PREFERENZE_CHAT.VOCI_OSSERVA,
    ...global.SN_PREFERENZE_TASTI.VOCI_DOPPIE,
    ...global.SN_PREFERENZE_CHAT.VOCI_RICERCA,
    ...riflessione(),
    ...salute(),
    ...global.SN_PREFERENZE_COMPUTER.VOCI,
    ...global.SN_PREFERENZE_CAMPI.VOCI_EMAIL,
    ...global.SN_PREFERENZE_AUTONOMIA.VOCI_CONSIGLIO,
    ...global.SN_PREFERENZE_CAMPI.VOCI,
    ...global.SN_PREFERENZE_COMPUTER.VOCI_SHELL,
    ...global.SN_PREFERENZE_VOCE.VOCI_LETTURA,
    ...global.SN_PREFERENZE_CORRETTORE.VOCI,
    ...global.SN_PREFERENZE_PAGINE.VOCI_AIUTO,
    ...global.SN_PREFERENZE_SCHEDE.VOCI_INATTIVO,
    ...global.SN_PREFERENZE_SICUREZZA.VOCI,
    ...global.SN_PREFERENZE_MODELLI.VOCI_SCELTA,
    ...global.SN_PREFERENZE_TASTI.VOCI_SCORCIATOIE,
    ...global.SN_PREFERENZE_MODELLI.VOCI_FORNITORI,
    ...global.SN_PREFERENZE_SCHEDE.VOCI_COLORE,
    ...global.SN_PREFERENZE_SUONI.VOCI,
    ...global.SN_PREFERENZE_AVVISICENTRO.VOCI,
    ...global.SN_PREFERENZE_SCHEDE.VOCI_ANTEPRIMA,
    ...global.SN_PREFERENZE_LETTOREAUDIO.VOCI,
    ...global.SN_PREFERENZE_SCHEDE.VOCI_PARAMETRI_COLORE,
    ...global.SN_PREFERENZE_SITI.VOCI_BLOCCHI,
    ...global.SN_PREFERENZE_CATEGORIE.VOCI,
    ...global.SN_PREFERENZE_SITI.VOCI_FIDATI,
    ...global.SN_PREFERENZE_CARTELLE.VOCI,
    ...global.SN_PREFERENZE_SITI.VOCI_FILO,
    ...global.SN_PREFERENZE_BLUETOOTH.VOCI_PREFERITI,
    ...global.SN_PREFERENZE_VOCE.VOCI_MICROFONO,
    ...global.SN_PREFERENZE_CHAT.VOCI_CONTESTO,
    ...global.SN_PREFERENZE_PAGINE.VOCI_LETTURA,
    ...global.SN_PREFERENZE_BLUETOOTH.VOCI_VICINI,
    ...global.SN_PREFERENZE_PAGINE.VOCI_COPIE,
    ...global.SN_PREFERENZE_PRIVACY.VOCI,
    ...global.SN_PREFERENZE_AUTONOMIA.VOCI,
  ];

  // Una voce con `nascosta()` vera non può ancora funzionare: la chat non la vede e non la risolve.
  const offerti = () => PREF_SETTERS.filter((s) => !(typeof s.nascosta === 'function' && s.nascosta()));

  // Il nome con cui la pagina mostra la voce di un setter: è quello che legge l'utente, la chiave è per il modello.
  function nomeVoce(setter) {
    const K = global.SN_CAMBI;
    const v = K && K.voce && Array.isArray(setter.scrive) ? K.voce(setter.scrive[0]) : null;
    return v && v.nome ? v.nome : setter.keys[0].replace(/_/g, ' ');
  }
  const PAROLE_VUOTE = new Set(['per', 'dei', 'del', 'della', 'delle', 'degli', 'gli', 'con', 'nei', 'nel', 'nella', 'sui', 'sul', 'che', 'una', 'uno']);
  // Quante delle parole dette oltre la chiave che ha vinto («download» in «siti fidati per i download») toccano
  // questa voce, fra le sue chiavi e il nome con cui la pagina la mostra.
  function quanteNeTocca(setter, parole, tolta) {
    const testi = setter.keys.map(pianoChiave).filter((pk) => pk !== tolta).concat(pianoChiave(nomeVoce(setter)));
    return parole.filter((w) => {
      const r = w.length > 5 ? w.slice(0, w.length - 2) : w;
      return testi.some((t) => t.includes(r));
    }).length;
  }
  // Le voci che le parole toccano di più: una sola, o le pari merito.
  function piuToccate(setters, parole, tolta) {
    let punti = 0;
    let scelte = [];
    for (const s of setters) {
      const n = quanteNeTocca(s, parole, tolta);
      if (n > punti) { punti = n; scelte = [s]; } else if (n === punti && n) scelte.push(s);
    }
    return { punti, scelte };
  }

  // La voce indicata da una chiave: { setter }, { ambigui: [setter…] } se ne indica più d'una, o null.
  // Esatta prima; detta a metà vale solo se indica una voce sola: «pubblicità» è sia il blocco sia il salto dei
  // video. Vince la chiave più lunga contenuta in quella detta («adblocker» → adblock), ma se è il nome comune di
  // più voci («siti fidati»: programmi e cookie) decidono le altre parole dette; se non bastano, è ambigua.
  function risolviChiave(rawKey) {
    const key = String(rawKey == null ? '' : rawKey).trim().toLowerCase();
    if (!key) return null;
    const SETTERS = offerti();
    const diretto = SETTERS.find((s) => s.keys.includes(key));
    if (diretto) return { setter: diretto };
    const nk = pianoChiave(key);
    const esatto = SETTERS.find((s) => s.keys.some((k) => pianoChiave(k) === nk));
    if (esatto) return { setter: esatto };
    // Il nome che la lettura delle impostazioni mostra («blocco di pubblicità e tracker») vale come la chiave.
    const perNome = SETTERS.filter((s) => pianoChiave(nomeVoce(s)) === nk);
    if (perNome.length === 1) return { setter: perNome[0] };
    let migliore = null;
    let vinta = '';
    let pari = false;
    for (const setter of SETTERS) {
      for (const k of setter.keys) {
        const pk = pianoChiave(k);
        if (!pk || !nk.includes(pk)) continue;
        if (pk.length > vinta.length) { migliore = setter; vinta = pk; pari = false; } else if (pk.length === vinta.length && setter !== migliore) pari = true;
      }
    }
    if (migliore && !pari) {
      const fratelli = SETTERS.filter((s) => s !== migliore && s.keys.some((k) => { const pk = pianoChiave(k); return pk !== vinta && pk.includes(vinta); }));
      if (!fratelli.length) return { setter: migliore };
      const resto = nk.replace(vinta, ' ').split(' ').filter((w) => w.length >= 3 && !PAROLE_VUOTE.has(w));
      const tutti = [migliore, ...fratelli];
      const { scelte } = piuToccate(tutti, resto, vinta);
      return scelte.length === 1 ? { setter: scelte[0] } : { ambigui: scelte.length ? scelte : tutti };
    }
    const candidati = migliore
      ? SETTERS.filter((s) => s.keys.some((k) => pianoChiave(k).length === vinta.length && nk.includes(pianoChiave(k))))
      : SETTERS.filter((s) => s.keys.some((k) => pianoChiave(k).includes(nk)));
    if (candidati.length === 1) return { setter: candidati[0] };
    if (candidati.length) return { ambigui: candidati };
    // Nessuna chiave combacia per intero: decidono le parole («siti fidati dei programmi»), almeno due, e una voce sola.
    const parole = nk.split(' ').filter((w) => w.length >= 3 && !PAROLE_VUOTE.has(w));
    const { punti, scelte } = piuToccate(SETTERS, parole, '');
    if (punti < 2) return null;
    return scelte.length === 1 ? { setter: scelte[0] } : { ambigui: scelte };
  }

  // «Torna alla partenza» chiesto a parole (#3072), come nel tasto destro: le stesse parole per ogni voce aperta. Senza
  // l'elenco delle impostazioni (alcune pagine) decide il setter.
  const PAROLE_PARTENZA = /^(?:(?:torna|riporta|rimetti|metti|segui|ripristina)(?:l[aoie])? )?(?:(?:a|al|alla|ai|alle|il|lo|la|i|le|come|di|quell[oaie]) )*(?:valor[ei] )?(?:di )?(?:partenza|predefinit[oaie]|serie|default|original[ei]|inizial[ei]|azzera|reset|ripristina(?:l[aoie])?)$/;
  // Queste per qualche voce sono un valore suo (il testo «normale», il suono «standard»): vince il valore.
  const PAROLE_AMBIGUE = /^(?:(?:torna|riporta|rimetti|metti)(?:l[aoie])? )?(?:(?:a|al|alla|il|la|come|quell[oa]) )*(?:normal[ei]|standard)$/;
  const chiedeLaPartenza = (v) => PAROLE_PARTENZA.test(pianoChiave(v));
  function applicaSetter(setter, rawVal, attuali, rawKey) {
    const E = global.SN_ELENCO_IMPOSTAZIONI;
    const percorsi = Array.isArray(setter.scrive) ? setter.scrive : [];
    const segue = !!E && percorsi.length > 0 && percorsi.every((p) => E.aperta(p));
    if (segue && chiedeLaPartenza(rawVal)) return ritorno(percorsi, setter.tornaDetto);
    return setter.build(rawVal, attuali, rawKey) || (segue && PAROLE_AMBIGUE.test(pianoChiave(rawVal)) ? ritorno(percorsi, setter.tornaDetto) : null);
  }

  // Trova il setter giusto per una chiave e costruisce il partial. Ritorna { partial, label, costo, allenta, dove,
  // risk, testo?, avviso?, avvisoUtente?, partenza? }; `attuali` = le impostazioni correnti, se note: senza, un cambio di rigore vale come abbassare.
  // Oppure { rifiuto, perModello? } se va rifiutato spiegando perché (`rifiuto` lo legge l'utente, `perModello` dice al
  // modello come rimediare), o null se chiave/valore non validi (il perché lo dà spiegaNonValida).
  function buildPreferencePartial(rawKey, rawVal, { attuali = null } = {}) {
    const r = risolviChiave(rawKey);
    if (!r) return null;
    if (r.ambigui) {
      return {
        rifiuto: `«${String(rawKey).trim().slice(0, 60)}» può voler dire più impostazioni: ${[...new Set(r.ambigui.map(nomeVoce))].map((n) => `«${n}»`).join(', ')}`,
        perModello: `Le chiavi sono ${r.ambigui.map((s) => s.keys[0]).join(', ')}: usa quella che l'utente ha chiesto, o chiedigli quale.`,
      };
    }
    const setter = r.setter;
    const b = applicaSetter(setter, rawVal, attuali, rawKey);
    if (b && b.rifiuto) return b.perModello ? { rifiuto: b.rifiuto, perModello: b.perModello } : { rifiuto: b.rifiuto };
    if (!b) return null;
    let allenta = false;
    try { allenta = typeof setter.allenta === 'function' ? !!setter.allenta(b, attuali) : false; } catch (_) { allenta = true; }
    let chiede = false;
    try { chiede = typeof setter.chiede === 'function' ? !!setter.chiede(b, attuali) : false; } catch (_) { chiede = true; }
    let avvisi = [];
    try { avvisi = attuali && typeof setter.avviso === 'function' ? [].concat(setter.avviso(b, attuali)).filter(Boolean) : []; } catch (_) { avvisi = []; }
    // Al modello con la chiave per rimediare; all'utente (il riquadro prima dell'OK) solo le frasi scritte per intero da Filo.
    const avviso = avvisi.map((x) => (typeof x === 'string' ? x : `${x.frase} (chiave ${x.chiave})`)).join('. ');
    const avvisoUtente = avvisi.filter((x) => typeof x !== 'string').map((x) => `${x.frase[0].toUpperCase()}${x.frase.slice(1)}.`).join(' ');
    // Un freno costa 4 tolto e 1 stretto, nei due versi di un elenco come di un interruttore (#1312, #967).
    const freno = typeof setter.allenta === 'function';
    let stringe = false;
    try { stringe = !freno && typeof setter.stringe === 'function' && !!setter.stringe(b, attuali); } catch (_) { stringe = false; }
    let finale = freno ? (allenta ? 4 : 1) : (stringe ? 1 : setter.costo);
    // `costoDi(r, attuali)`: una voce con più di due versi (#1007) dà il costo da sé; il 4 è un freno tolto.
    if (typeof setter.costoDi === 'function') {
      try { finale = setter.costoDi(b, attuali); } catch (_) { finale = 4; }
      if (![1, 2, 3, 4].includes(finale)) finale = 4;
      allenta = finale === 4;
    }
    return {
      ...b,
      costo: finale,
      allenta,
      ...(chiede ? { chiede: true } : {}),
      ...(avviso ? { avviso } : {}),
      ...(avvisoUtente ? { avvisoUtente } : {}),
      dove: setter.dove || (finale === 4 ? doveAMano(setter) : ''),
      risk: setter.risk || '',
    };
  }
  // La strada a mano che il «no» del costo 4 dice dopo una lettura (#1312, #835.1): la pagina dove sta la voce.
  // La pagina la sa il catalogo delle voci (src/shared/vociImpostazioni.js), una fonte sola.
  const INDIRIZZO_PAGINA = Object.freeze({
    preferences: 'filo://preferences/preferences.html', security: 'filo://security/security.html',
    options: 'filo://options/options.html', altro: 'filo://options/altro.html',
  });
  function doveAMano(setter) {
    const scrive = new Set(Array.isArray(setter && setter.scrive) ? setter.scrive.map(String) : []);
    const voce = (global.SN_VOCI_IMPOSTAZIONI && global.SN_VOCI_IMPOSTAZIONI.voci ? global.SN_VOCI_IMPOSTAZIONI.voci() : [])
      .find((v) => v.pagina && scrive.has(v.percorso));
    return voce && INDIRIZZO_PAGINA[voce.pagina]
      ? `Si cambia a mano nella pagina ${voce.titolo} (${INDIRIZZO_PAGINA[voce.pagina]}).`
      : 'Si cambia a mano nelle impostazioni di Filo, dove sta la voce.';
  }

  // Perché una chiave o un valore non si applicano (buildPreferencePartial ha reso null): { rifiuto, perModello }.
  function spiegaNonValida(rawKey, rawVal) {
    const r = risolviChiave(rawKey);
    const detta = String(rawKey == null ? '' : rawKey).trim().slice(0, 60);
    if (!r || !r.setter) {
      return {
        rifiuto: `«${detta}» non è un'impostazione che Filo conosce`,
        perModello: 'Cerca la chiave giusta con impostazioni(leggi): ogni voce porta la sua chiave e i valori ammessi.',
      };
    }
    const aiuto = typeof r.setter.aiuto === 'function' ? r.setter.aiuto({}) : r.setter.aiuto;
    const valore = typeof rawVal === 'string' ? rawVal.trim().slice(0, 60) : String(rawVal);
    return {
      rifiuto: `«${valore}» non è un valore che «${nomeVoce(r.setter)}» accetta`,
      perModello: `Valori ammessi per ${r.setter.keys[0]}: ${aiuto || 'li dice impostazioni(leggi) con la chiave'}. Riprova con uno di questi se è chiaro quale vuole l'utente, altrimenti chiediglielo.`,
    };
  }

  // Una lezione è la sorella dello stile (#592): il popup mostra il testo che si
  // salva, e oltre il tetto torna un rifiuto col perché, mai un taglio.
  // `cosa`: come il rifiuto chiama il testo, perché una correzione di una riga del profilo non è una lezione.
  // `max`: una riga del diario può essere più lunga di una lezione.
  function lezioneDaAzione(a, { cosa = 'la lezione', max = global.SN_CONST.LESSON_MAX } = {}) {
    const testo = testoVisibile(a && (a.testo ?? a.text ?? a.lezione));
    if (!testo) return { testo: '' };
    const n = global.SN_CONST.agentStyleLength(testo);
    if (n > max) return { testo, rifiuto: `${cosa} è lunga ${cifre(n)} caratteri e il massimo è ${cifre(max)}` };
    return { testo };
  }

  // Il setter di un'impostazione, dal percorso che scrive: è la chiave con cui la chat la cambia.
  // Anche una voce di un percorso jolly: «models.filo_chat» la scrive chi scrive «models.*».
  function setterDi(percorso) {
    const p = String(percorso || '');
    const sotto = (x) => x.endsWith('.*') && p.length > x.length - 1 && p.startsWith(x.slice(0, -1));
    // Chi scrive ogni voce di una mappa (`x.*`) è anche il setter della mappa intera, che una pagina mostra come elenco.
    const buoni = PREF_SETTERS.filter((s) => Array.isArray(s.scrive) && (s.scrive.includes(p) || s.scrive.includes(`${p}.*`) || s.scrive.some(sotto)));
    // Chi scrive un gruppo intero (il colore delle tab) cede a chi scrive quella voce sola.
    return buoni.find((s) => !s.tornaDetto) || buoni[0] || null;
  }

  // Il setter che una chiave detta in chat sceglie, o null (anche quando è ambigua).
  function setterDellaChiave(rawKey) {
    const r = risolviChiave(rawKey);
    return (r && r.setter) || null;
  }

  // Un pezzo di impostazioni scritto per intero, come l'annullo di un cambio (#1840): abbassa una difesa se uno dei freni
  // che tocca, giudicato dal suo setter come una richiesta in chat, la allenta. Un freno che non si sa giudicare la abbassa.
  // La prima voce che `partial` allenterebbe: { setter }, { setter: null } se non si sa giudicare (vale allentata), o null.
  function freniAllentati(partial, attuali) {
    for (const s of PREF_SETTERS) {
      if (typeof s.allenta !== 'function' || !Array.isArray(s.scrive)) continue;
      for (const p of s.scrive) {
        const percorso = String(p).replace(/\.\*$/, '');
        const v = dentro(partial, percorso);
        if (v === undefined) continue;
        const r = Array.isArray(v) ? { partial, elenco: { percorso, op: 'sostituisci', voci: v } } : { partial };
        try { if (s.allenta(r, attuali)) return { setter: s }; } catch (_) { return { setter: null }; }
      }
    }
    return null;
  }
  function allentaParziale(partial, attuali) { return !!freniAllentati(partial, attuali); }
  // La strada a mano per un cambio di più voci che toglie un freno («rimetti com'era», il ripristino di serie): '' se non ne toglie.
  function doveSeAllenta(partial, attuali) {
    const f = freniAllentati(partial, attuali);
    if (!f) return '';
    return (f.setter && f.setter.dove) || doveAMano(f.setter);
  }

  global.SN_PREF = {
    buildPreferencePartial, allentaParziale, doveSeAllenta, parsePrefBool, parseItalianNumber, PREF_SETTERS, lezioneDaAzione,
    applicaElenco, setterDi, setterDellaChiave, spiegaNonValida, chiedeLaPartenza, PARAMETRI_COLORE_TAB,
    SENZA_CHIAVE_PROPRIA, tonoDa, TONI_ETICHETTE, funzioneDetta, nomiDetti, doveModelloScelto,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
