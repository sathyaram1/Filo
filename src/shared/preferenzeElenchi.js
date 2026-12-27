// Le due forme di voce delle pagine Sicurezza e Altro, a parole: l'interruttore di una difesa e l'elenco di siti
// («aggiungi x.it», «togli y.com», «svuota»), con la riduzione di un sito alla forma in cui si salva.

(function (global) {
  'use strict';

  const { parsePrefBool, nidifica, dentro } = global.SN_PREFERENZE_COMUNI;

  // Una voce che vale solo con un interruttore principale acceso: chiesta con quello spento, Filo lo dice (#835),
  // così «blocca x.com» non promette un blocco che non c'è.
  const PRINCIPALI = {
    bloccoSiti: { percorso: 'security.siteBlock.enabled', nome: 'il blocco dei siti in blacklist', chiave: 'blocco_siti' },
    sitiPericolosi: { percorso: 'security.safeBrowse.enabled', nome: 'l\'avviso sui siti pericolosi', chiave: 'navigazione_sicura' },
    pubblicita: { percorso: 'security.adblock.enabled', nome: 'il blocco di pubblicità e tracker', chiave: 'blocco_pubblicita' },
    popup: { percorso: 'security.blockPopups', nome: 'il blocco dei popup', chiave: 'blocco_popup' },
  };
  function principaleSpento(sotto, attuali) {
    const m = sotto && PRINCIPALI[sotto];
    if (!m || !attuali || dentro(attuali, m.percorso) !== false) return '';
    return { frase: `${m.nome} è spento: finché non si riaccende questo cambio non ha effetto`, chiave: m.chiave };
  }

  // Un interruttore della pagina Sicurezza: a parole sì/no, costo 2 col rischio in chiaro (#949). Spegnerlo
  // abbassa una difesa (#530), tranne dove `spentoAllenta` è falso.
  function interruttore({ keys, percorso, nome, risk, aiuto, stati = ['attivo', 'disattivato'], spentoAllenta = true, sotto = '' }) {
    return {
      keys,
      scrive: [percorso],
      aiuto: aiuto || 'true | false',
      costo: 2,
      // Senza un verso che abbassa una difesa non è un freno: spegnerlo manda fuori meno, quindi stringe (costo 1).
      ...(spentoAllenta ? { allenta: (r) => dentro(r.partial, percorso) === false } : { stringe: (r) => dentro(r.partial, percorso) === false }),
      avviso: (r, at) => (dentro(r.partial, percorso) === true ? principaleSpento(sotto, at) : ''),
      risk,
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: nidifica(percorso, b), label: `${nome} → ${b ? stati[0] : stati[1]}` };
      },
    };
  }

  // ── Elenchi di siti (#949) ─────────────────────────────────────────────────
  // Il setter dice cosa fare all'elenco («aggiungi x.it», «togli y.com», «solo …», «svuota»); chi
  // conosce l'elenco di adesso (il main) lo applica con applicaElenco. Un dominio non valido è un
  // rifiuto col suo nome, mai una voce scartata in silenzio.
  const OP_ELENCO = [
    ['aggiungi', /^(?:\+|(?:aggiungi|aggiungere|aggiungo|metti|inserisci|includi|blocca)\b)\s*:?\s*/i],
    ['togli', /^(?:-|(?:togli|togliere|tolgo|rimuovi|rimuovere|leva|elimina|cancella|sblocca|escludi)\b)\s*:?\s*/i],
    ['sostituisci', /^(?:=|(?:solo|soltanto|sostituisci(?:\s+con)?|imposta|elenco)\b)\s*:?\s*/i],
  ];
  const SVUOTA = /^(?:svuota(?:\s+l'?elenco)?|nessuno|nessuna|niente|vuoto|vuota|azzera|togli\s+tutt[oi]|rimuovi\s+tutt[oi]|cancella\s+tutt[oi])[.!]?$/i;
  const CONGIUNZIONI = new Set(['e', 'ed', 'and', 'poi', 'anche', 'il', 'lo', 'la', 'sito', 'siti', 'dominio', 'domini']);
  function nomiSito() {
    return global.SN_NOMI_SITO || (typeof require === 'function' ? require('./nomiSito.js') : null);
  }
  // La riduzione delle pagine (Sicurezza, Altro): «https://www.Sito.it/x» → «sito.it» (#843).
  function dominioDa(raw) {
    const N = nomiSito();
    return N ? N.daScritto(raw) : '';
  }
  function stessoSito() {
    return global.SN_STESSO_SITO || (typeof require === 'function' ? require('./stessoSito.js') : null);
  }
  function dominiGoogle() {
    return global.SN_DOMINI_GOOGLE || (typeof require === 'function' ? require('./dominiGoogle.js') : null);
  }
  function eseguibili() {
    if (!global.SN_ESEGUIBILI && typeof require === 'function') require('./eseguibili.js');
    return global.SN_ESEGUIBILI || null;
  }
  // #876 — i siti fidati si salvano come li usa Filo, uguali alla pagina Sicurezza: mail.google.com vale google.com, e fra
  // i programmi fidati una piattaforma che ospita i siti di chiunque (github.io) non entra, col perché.
  // Come la voce del menu della scheda e del tasto destro: il sito intero dei cookie (services/cookies.js, registrableOf).
  const sitoIntero = (d) => {
    const S = stessoSito();
    return { sito: (S && S.sitoDellaVoce(d)) || d };
  };
  const RIDUZIONI = {
    'security.cookies.bannerSites': sitoIntero,
    'security.adblock.eccezioni': sitoIntero,
    'security.popupConsentiti': sitoIntero,
    'security.cookies.trustedSites': (d) => {
      const S = stessoSito();
      const E = eseguibili();
      const G = dominiGoogle();
      if (S && E && S.piattaforma(d)) return { piattaforma: d, rifiuto: E.testoPiattaforma(d) };
      return { sito: (G && G.sitiDeiFidati([d])[0]) || (S && S.sitoDellaVoce(d)) || d };
    },
    'security.downloads.trustedSites': (d) => {
      const E = eseguibili();
      const v = E ? E.sitoFidabile(d) : null;
      if (v && v.piattaforma) return { piattaforma: v.piattaforma, rifiuto: E.testoPiattaforma(v.piattaforma) };
      return { sito: (v && v.sito) || d };
    },
  };
  // La voce che un elenco salva per `x`: per chi toglie o confronta una voce salvata prima della riduzione.
  function vocePer(percorso, x) {
    const riduci = RIDUZIONI[percorso];
    const d = dominioDa(x);
    if (!riduci || !d) return x;
    const r = riduci(d);
    return (r && r.sito) || d;
  }
  // `voceDi`: come un pezzo scritto diventa la voce dell'elenco ('' se non è un sito).
  function opElenco(v, riduci, voceDi = dominioDa) {
    const s = String(v == null ? '' : v).trim();
    if (!s) return null;
    if (SVUOTA.test(s)) return { op: 'sostituisci', voci: [] };
    let op = 'aggiungi';
    let resto = s;
    for (const [nome, re] of OP_ELENCO) {
      const m = s.match(re);
      if (m) { op = nome; resto = s.slice(m[0].length); break; }
    }
    const N = nomiSito();
    const pezzi = N ? N.pezziDi(resto, CONGIUNZIONI) : [];
    if (!pezzi.length) return null;
    const voci = [];
    const errati = [];
    const rifiuti = [];
    for (const p of pezzi) {
      let d = voceDi(p);
      // Togliere una piattaforma salvata prima che la si rifiutasse deve riuscire: lì resta com'è.
      const r = d && riduci ? riduci(d) : null;
      if (r && r.rifiuto && op !== 'togli') { if (!rifiuti.includes(r.rifiuto)) rifiuti.push(r.rifiuto); continue; }
      if (r && r.sito) d = r.sito;
      if (!d) errati.push(p);
      else if (!voci.includes(d)) voci.push(d);
    }
    if (errati.length) {
      const mostra = (x) => `«${x.length > 60 ? `${x.slice(0, 59)}…` : x}»`;
      return { rifiuto: `${errati.map(mostra).join(', ')} non ${errati.length > 1 ? 'sono domini' : 'è un dominio'}: scrivi il sito con la sua estensione, come facebook.com` };
    }
    if (rifiuti.length) return { rifiuto: rifiuti.join(' ') };
    return { op, voci };
  }
  // `allentaSe` (#530): il verso che abbassa una difesa. 'togli' per un elenco che protegge (un sito tolto
  // torna libero), 'aggiungi' per un elenco di eccezioni; senza l'elenco di adesso «solo …» vale come abbassare.
  function elenco({ keys, percorso, nome, risk, aiuto, allentaSe = null, sotto = '' }) {
    return {
      keys,
      scrive: [percorso],
      aiuto: `"aggiungi <siti>" | "togli <siti>" | "solo <siti>" | "svuota" (${aiuto}; più siti separati da virgole)`,
      costo: 2,
      avviso: (r, at) => (r.elenco && r.elenco.op !== 'togli' && r.elenco.voci.length ? principaleSpento(sotto, at) : ''),
      ...(allentaSe ? {
        allenta: (r, at) => {
          const e = r.elenco;
          if (!e) return false;
          if (e.op !== 'sostituisci') return e.op === allentaSe;
          const prima = at ? dentro(at, percorso) : null;
          if (!Array.isArray(prima)) return true;
          return allentaSe === 'togli' ? prima.some((x) => !e.voci.includes(x)) : e.voci.some((x) => !prima.includes(x));
        },
      } : {}),
      risk,
      build(v) {
        const o = opElenco(v, RIDUZIONI[percorso]);
        if (!o || o.rifiuto) return o;
        const lista = o.voci.map(sitoLeggibile).join(', ');
        const label = o.op === 'aggiungi' ? `${nome} → aggiungi ${lista}`
          : o.op === 'togli' ? `${nome} → togli ${lista}`
            : (o.voci.length ? `${nome} → solo ${lista}` : `${nome} → svuota l'elenco`);
        return { partial: nidifica(percorso, o.voci), label, elenco: { percorso, op: o.op, voci: o.voci, nome } };
      },
    };
  }

  // Si salva la forma «xn--» con cui il sito si confronta; a una persona si mostra münchen.de, come fa la pagina.
  function sitoLeggibile(x) {
    const N = nomiSito();
    return N && N.leggibile ? N.leggibile(x) : x;
  }

  global.SN_PREFERENZE_ELENCHI = { interruttore, OP_ELENCO, SVUOTA, dominioDa, vocePer, opElenco, elenco, sitoLeggibile };
})(typeof globalThis !== 'undefined' ? globalThis : self);
