// Le categorie di siti che l'utente blocca scrivendole a parole (#984): gli elenchi di domini noti, il riconoscimento
// a parole chiave e la forma delle voci salvate in security.siteBlock.categorie. Pura: niente rete, niente Electron.
// Il download degli elenchi e il modello stanno in src/main/services/categorieSiti.js; regole: tests/unit/categorieSiti.test.mjs.

(function (global) {
  'use strict';

  const BASE = 'https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/';
  // Gli elenchi per categoria dello stesso autore della lista dell'ad-blocker (src/main/services/adblock.js).
  const LISTE = Object.freeze({
    porn: Object.freeze({ nome: 'siti per adulti', descrizione: 'pornografia e contenuti per adulti', url: `${BASE}porn-only/hosts` }),
    gambling: Object.freeze({ nome: 'scommesse e gioco d\'azzardo', descrizione: 'scommesse, casinò, slot, poker e lotterie online', url: `${BASE}gambling-only/hosts` }),
    social: Object.freeze({ nome: 'social network', descrizione: 'social network e siti di condivisione fra persone', url: `${BASE}social-only/hosts` }),
    fakenews: Object.freeze({ nome: 'siti di notizie false', descrizione: 'siti noti per notizie false e disinformazione', url: `${BASE}fakenews-only/hosts` }),
  });

  // Le parole che bastano da sole: «siti porno», «scommesse» non chiedono un modello né un'attesa.
  const PAROLE = Object.freeze({
    porn: /\b(porn\w*|porno\w*|xxx|hard ?core|per adulti|contenuti adulti|adult\w*|sesso|sex\w*|erotic\w*|hentai|nsfw|escort\w*|camgirl\w*|luci rosse)\b/,
    gambling: /\b(scommess\w*|azzard\w*|gambling|betting|scommettere|casino|casin[oò]|slot|poker|lotteri\w*|bookmaker\w*|giochi d.azzardo|gratta e vinci)\b/,
    social: /\b(social|socials|social network|reti sociali)\b/,
    fakenews: /\b(fake ?news|notizie false|bufal\w*|disinformazion\w*|complott\w*|false notizie)\b/,
  });

  // Più lungo di così non è il nome di una categoria: si rifiuta col numero, non si taglia.
  const MAX_TESTO = 80;
  // Un elenco di categorie più lungo non è un uso realistico, e ognuna pesa su ogni giudizio delle pagine.
  const MAX_CATEGORIE = 40;

  function pulisci(testo) {
    return String(testo == null ? '' : testo).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function chiave(testo) {
    return pulisci(testo).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  // L'elenco noto che corrisponde alle parole, o '' se le parole non bastano (allora decide il modello).
  function riconosci(testo) {
    const k = ` ${chiave(testo)} `;
    if (!k.trim()) return '';
    for (const [lista, re] of Object.entries(PAROLE)) if (re.test(k)) return lista;
    return '';
  }

  function listaValida(l) {
    return typeof l === 'string' && Object.prototype.hasOwnProperty.call(LISTE, l);
  }

  // Una voce salvata: `lista` è l'elenco ('porn'…), '' se nessun elenco la conosce, null finché non è stata riconosciuta.
  // `errore`: perché il riconoscimento non è riuscito, da dire all'utente col modo di riprovare.
  function voce(v) {
    if (typeof v === 'string') v = { testo: v };
    if (!v || typeof v !== 'object') return null;
    const testo = pulisci(v.testo);
    if (!testo || testo.length > MAX_TESTO) return null;
    const lista = listaValida(v.lista) ? v.lista : (v.lista === '' ? '' : null);
    const out = { testo, lista, attiva: v.attiva !== false };
    if (lista === null && typeof v.errore === 'string' && v.errore) out.errore = v.errore.slice(0, 300);
    return out;
  }

  // L'elenco salvato, ripulito: niente doppioni (la prima vince), niente voci rotte.
  function normalizza(arr) {
    const out = [];
    const viste = new Set();
    for (const x of Array.isArray(arr) ? arr : []) {
      const v = voce(x);
      if (!v) continue;
      const k = chiave(v.testo);
      if (viste.has(k)) continue;
      viste.add(k);
      out.push(v);
    }
    return out;
  }

  function attive(arr) {
    return normalizza(arr).filter((c) => c.attiva);
  }

  function stessa(a, b) {
    return chiave(a && typeof a === 'object' ? a.testo : a) === chiave(b && typeof b === 'object' ? b.testo : b);
  }

  // Una categoria scritta dall'utente, pronta da salvare: { voce } o { rifiuto } col perché.
  function nuova(testo, esistenti) {
    const t = pulisci(testo);
    if (!t) return { rifiuto: 'Scrivi la categoria di siti da bloccare, per esempio «scommesse».' };
    if (t.length > MAX_TESTO) return { rifiuto: `Una categoria si scrive in poche parole: questa ne ha ${t.length} caratteri, il massimo è ${MAX_TESTO}.` };
    const ora = normalizza(esistenti);
    if (ora.some((c) => stessa(c, t))) return { rifiuto: `«${t}» è già fra le categorie bloccate.` };
    if (ora.length >= MAX_CATEGORIE) return { rifiuto: `Le categorie bloccate sono già ${MAX_CATEGORIE}, il massimo: togline una prima di aggiungerne altre.` };
    const lista = riconosci(t);
    return { voce: { testo: t, lista: lista || null, attiva: true } };
  }

  // Cosa dire sotto una categoria: l'elenco che la riconosce, o come la riconosce Filo senza elenco.
  function nota(c, { pagine = true } = {}) {
    if (!c) return '';
    if (listaValida(c.lista)) return `Elenco dei ${LISTE[c.lista].nome}`;
    if (c.lista === null) return c.errore ? c.errore : 'Riconosco la categoria…';
    return pagine
      ? 'Nessun elenco la conosce: Filo la riconosce pagina per pagina'
      : 'Nessun elenco la conosce: oggi Filo non la sa riconoscere';
  }

  global.SN_CATEGORIE_SITI = Object.freeze({
    LISTE,
    MAX_TESTO,
    MAX_CATEGORIE,
    pulisci,
    chiave,
    riconosci,
    listaValida,
    voce,
    normalizza,
    attive,
    stessa,
    nuova,
    nota,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
