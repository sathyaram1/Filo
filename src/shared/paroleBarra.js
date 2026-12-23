// Le parole imparate dalla barra della home (#3450): «bollette» trova anche «enel energia», «/config» apre /preferenze.
// Sono dati (impostazione `paroleBarra`: «parola = a cosa risponde» → peso), una voce ciascuna così si annullano una per
// una. Logica pura; prove in tests/unit/paroleBarra.test.mjs.

(function (global) {
  'use strict';

  // I comandi a cui una parola può rispondere: aprono una pagina o una finestra. Quelli che chiudono Filo, chiudono o
  // archiviano schede, o vogliono un argomento non ci stanno: un sinonimo sbagliato lì farebbe un danno.
  const COMANDI = Object.freeze({
    '/home': 'torna in fondo al filo',
    '/newtab': 'apre una nuova scheda',
    '/modelli': 'impostazioni dei modelli',
    '/sicurezza': 'impostazioni di sicurezza',
    '/preferenze': 'preferenze',
    '/editor': 'apre l\'editor',
    '/incognito': 'apre una finestra in incognito',
    '/help': 'elenco dei comandi',
  });
  const PESI = Object.freeze([1, 2, 3]);
  const MAX_TESTO = 80;
  const MAX_VOCI = 2000;
  const FRECCIA = ' = ';

  const pulisci = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[=«»"\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
  const peso = (n) => (PESI.includes(Number(n)) ? Number(n) : 2);

  // La forma di una voce sta solo qui: chi la mostra o la toglie passa da queste quattro.
  const chiaveDi = (parola, a) => `${parola}${FRECCIA}${a}`;
  // `nome` è la parola come si scrive nella barra: un comando ha la sua barra davanti. null se la chiave non è una voce.
  function leggi(chiave) {
    const k = String(chiave == null ? '' : chiave);
    const i = k.indexOf(FRECCIA);
    const a = i < 1 ? '' : k.slice(i + FRECCIA.length);
    if (!a) return null;
    const parola = k.slice(0, i);
    const comando = a.startsWith('/');
    return { chiave: k, parola, a, comando, nome: comando ? `/${parola}` : parola };
  }
  const mappaDi = (m) => (m && typeof m === 'object' && !Array.isArray(m) ? m : {});
  function voci(mappa) {
    const out = [];
    for (const [k, v] of Object.entries(mappaDi(mappa))) {
      const x = v ? leggi(k) : null;
      if (x) out.push({ ...x, peso: peso(v) });
    }
    return out.sort((x, y) => y.peso - x.peso);
  }
  function senza(mappa, chiavi) {
    const out = { ...mappaDi(mappa) };
    for (const k of [].concat(chiavi)) delete out[k];
    return out;
  }

  // Quello che si scrive: «bollette = enel energia», «bollette = enel energia, peso 3», «/config = /preferenze»,
  // «togli bollette = enel energia», «togli bollette» (tutte le sue). → { mappa, label } o { rifiuto }; null se non è una forma nota.
  function daTesto(testo, attuale) {
    const t = String(testo == null ? '' : testo).trim();
    const ora = attuale && typeof attuale === 'object' && !Array.isArray(attuale) ? attuale : {};
    const via = /^(?:togli|dimentica|rimuovi|cancella)\s+(.+)$/i.exec(t);
    if (via) {
      const [p, a] = via[1].split('=').map(pulisci);
      const tolte = voci(ora).filter((v) => v.parola === p.replace(/^\//, '') && (a === undefined || v.a === a));
      if (!tolte.length) return { rifiuto: `«${p}» non è fra le parole imparate` };
      const mappa = { ...ora };
      for (const v of tolte) delete mappa[v.chiave];
      return { mappa, label: `Parola imparata tolta → ${tolte.map((v) => v.chiave).join(', ')}` };
    }
    const m = /^([^=]+)=([^=]+?)(?:,?\s*peso\s*([123]))?$/i.exec(t);
    if (!m) return null;
    const a = pulisci(m[2]);
    const parola = pulisci(m[1]).replace(/^\/\s*/, '');
    if (parola.length < 2 || a.length < 2) return { rifiuto: 'servono almeno due lettere da tutte e due le parti' };
    if (parola.length > MAX_TESTO || a.length > MAX_TESTO) return { rifiuto: `una parola imparata ha al più ${MAX_TESTO} caratteri` };
    if (a.startsWith('/') && !Object.hasOwn(COMANDI, a)) return { rifiuto: `«${a}» non è fra i comandi a cui una parola può rispondere: ${Object.keys(COMANDI).join(', ')}` };
    if (parola === a) return { rifiuto: 'le due parti sono uguali: non cambierebbe niente' };
    const chiave = `${parola}${FRECCIA}${a}`;
    if (!ora[chiave] && Object.keys(ora).length >= MAX_VOCI) return { rifiuto: `le parole imparate sono già ${MAX_VOCI}: prima ne va tolta qualcuna` };
    return { mappa: { ...ora, [chiave]: peso(m[3] || ora[chiave]) }, label: `Parola imparata → ${chiave}`, parola, a };
  }

  // Il comando a cui risponde «/config». Solo da sola: «/config di nginx non va» è un messaggio per Filo, e aprire le
  // preferenze ne perderebbe il testo.
  function comandoPer(testo, mappa) {
    const t = String(testo || '').trim();
    if (!t.startsWith('/')) return '';
    const q = pulisci(t.slice(1));
    const v = voci(mappa).find((x) => Object.hasOwn(COMANDI, x.a) && x.parola === q);
    return v ? v.a : '';
  }

  // Le ricerche da provare al posto di `q` quando `q` da sola non trova: la parola imparata cambiata con ciò che vale.
  function alternative(q, mappa, max = 6) {
    const frase = ` ${pulisci(q)} `;
    const out = [];
    for (const v of voci(mappa)) {
      if (v.a.startsWith('/') || !frase.includes(` ${v.parola} `)) continue;
      const altra = frase.replace(` ${v.parola} `, ` ${v.a} `).trim();
      if (!out.some((x) => x.q === altra)) out.push({ q: altra, parola: v.parola, a: v.a });
      if (out.length >= max) break;
    }
    return out;
  }

  global.SN_PAROLE_BARRA = { COMANDI, FRECCIA, voci, daTesto, comandoPer, alternative, pulisci };
})(typeof globalThis !== 'undefined' ? globalThis : self);
