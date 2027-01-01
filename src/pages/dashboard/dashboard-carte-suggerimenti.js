// La carta «Filo ti suggerisce» della home: quali voci mostra e, di quelle che aprono un sito, quale (#3783).
// Il disegno, il menu e la disposizione sono di dashboard-carte.js.
(function (global) {
  'use strict';

  const VISIBILI = 5;
  // L'icona del sito se si carica, altrimenti quella del tipo di suggerimento.
  const ICONA_SUGGERIMENTO = { gmail: 'mailOpen', calendar: 'calendar', editor: 'editor', file: 'folder', note: 'note', link: 'globe', web: 'globe' };

  let d = null;

  function faviconDi(s, el) {
    const tipo = String((s.action && s.action.type) || '').toUpperCase();
    const ico = el('span', 'dash-carta-voce-ico');
    ico.setAttribute('aria-hidden', 'true');
    const generica = () => {
      const ICONS = global.SN_ICONS || {};
      // Un nome che l'insieme delle icone conosce vale com'è: col solo elenco, «Apri Opzioni» prendeva il globo dei siti.
      const propria = typeof ICONS[s.icon] === 'function' ? s.icon : '';
      const nome = ICONA_SUGGERIMENTO[s.icon] || propria || (tipo === 'NAVIGA' ? 'globe' : 'sparkles');
      ico.innerHTML = typeof ICONS[nome] === 'function' ? ICONS[nome](14) : '';
    };
    if (tipo !== 'NAVIGA') { generica(); return ico; }
    const img = el('img');
    img.alt = '';
    img.onerror = () => { img.remove(); generica(); };
    ico.appendChild(img);
    // Un suggerimento scritto da un modello che ha letto testo di altri prende l'icona solo dalle copie, mai dal sito,
    // che saprebbe dell'indirizzo prima di ogni clic (#1505). Una pagina salvata dall'utente (home senza modello) no.
    const w = doveApre(s);
    d.iconaDelSito(w ? w.indirizzo : s.action.url, { soloCopie: s.daSalvate !== true }).then((dato) => { if (dato) img.src = dato; else img.onerror(); });
    return ico;
  }

  // Dove porta il clic: il testo e l'indirizzo li scrive un modello, il nome del sito si legge dall'indirizzo che il clic
  // apre davvero, anche quando è scritto senza «https://».
  function doveApre(s) {
    const a = s.action || {};
    const tipo = String(a.type || '').toUpperCase();
    const url = tipo === 'NAVIGA' ? global.SN_URL_NAV.indirizzoChiesto(a.url) : tipo === 'APRI_FILE' ? a.url || a.path : '';
    try {
      const u = new URL(String(url || ''));
      return /^https?:$/.test(u.protocol) ? { sito: u.hostname.replace(/^www\./, ''), indirizzo: u.href } : null;
    } catch (_) { return null; }
  }

  function carta({ el, dati, senzaChiave, disegna }) {
    const tutti = dati.suggerimenti.filter((s) => s && s.text && s.carta !== 'crediti')
      .sort((a, b) => (b.importance || 0) - (a.importance || 0));
    const visibili = dati.tuttiSuggerimenti ? tutti : tutti.slice(0, VISIBILI);
    const conSito = (s) => { const w = doveApre(s); return `${s.text}${w ? ` (${w.sito})` : ''}`; };
    const voci = visibili.map((s, i) => {
      const w = doveApre(s);
      return {
        testo: s.text, iconaEl: faviconDi(s, el), fai: (b) => d.onSuggestionClick(s, b, i + 1), filo: `Ti suggerisco: ${conSito(s)}`,
        ...(w ? { coda: w.sito, codaSito: true, titolo: `${s.text}\n${w.indirizzo}`, spiegazione: w.indirizzo } : {}),
      };
    });
    if (tutti.length > VISIBILI) {
      voci.push({
        testo: dati.tuttiSuggerimenti ? 'Mostra meno' : `Mostra tutti (${tutti.length})`, piano: true,
        fai: () => { dati.tuttiSuggerimenti = !dati.tuttiSuggerimenti; disegna(); },
      });
    }
    return {
      stato: !dati.suggerimentiPronti ? '…' : (tutti.length ? null : 'niente da suggerire, per ora'),
      voci,
      principale: senzaChiave ? null : { etichetta: 'Aggiorna', fai: () => d.aggiornaSuggerimenti() },
      filo: tutti.length
        ? `Ti suggerisco:\n${visibili.map((s) => `- ${conSito(s)}`).join('\n')}`
        : 'Per ora non ho suggerimenti: chiedimi pure quello che ti serve.',
    };
  }

  global.SN_DASH_SUGGERIMENTI = { init(deps) { d = deps; }, carta };
})(typeof globalThis !== 'undefined' ? globalThis : self);
