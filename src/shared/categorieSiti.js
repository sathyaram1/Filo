// Le categorie di siti che l'utente blocca scrivendole a parole (#984): gli elenchi di domini noti, il riconoscimento
// a parole chiave e la forma delle impostazioni (security.siteBlock.categorie, categorieSpente, categorieElenchi). Pura.
// Il download degli elenchi e il modello stanno in src/main/services/categorieSiti.js; regole: tests/unit/categorieSiti.test.mjs.

(function (global) {
  'use strict';

  const BASE = 'https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/';
  // Gli elenchi per categoria dello stesso autore della lista dell'ad-blocker (src/main/services/adblock.js).
  const LISTE = Object.freeze({
    porn: Object.freeze({ nome: 'siti per adulti', descrizione: 'pornografia e contenuti per adulti', url: `${BASE}porn-only/hosts` }),
    gambling: Object.freeze({ nome: 'siti di scommesse e gioco d\'azzardo', descrizione: 'scommesse, casinò, slot, poker e lotterie online', url: `${BASE}gambling-only/hosts` }),
    social: Object.freeze({ nome: 'social network', descrizione: 'social network e siti di condivisione fra persone', url: `${BASE}social-only/hosts` }),
    fakenews: Object.freeze({ nome: 'siti di notizie false', descrizione: 'siti noti per notizie false e disinformazione', url: `${BASE}fakenews-only/hosts` }),
  });

  // Le parole che bastano da sole: «siti porno», «scommesse» non chiedono un modello né un'attesa.
  const PAROLE = Object.freeze({
    porn: /\b(porn\w*|porno\w*|xxx|hard ?core|per adulti|contenuti adulti|adult\w*|sesso|sex\w*|erotic\w*|hentai|nsfw|escort\w*|camgirl\w*|luci rosse)\b/,
    gambling: /\b(scommess\w*|azzard\w*|gambling|betting|scommettere|casino|slot|poker|lotteri\w*|bookmaker\w*|gratta e vinci)\b/,
    social: /\b(social|socials|social network|reti sociali)\b/,
    fakenews: /\b(fake ?news|notizie false|false notizie|bufal\w*|disinformazion\w*|complott\w*)\b/,
  });

  // Più lungo di così non è il nome di una categoria: si rifiuta col numero, non si taglia.
  const MAX_TESTO = 80;
  // Un elenco più lungo non è un uso realistico, e ogni categoria pesa su ogni giudizio delle pagine.
  const MAX_CATEGORIE = 40;
  // I siti nuovi che il riconoscimento delle pagine giudica in un mese, per la stima accanto all'opzione: una ventina al
  // giorno, perché il verdetto vale finché Filo resta aperto. Il costo di un giudizio lo dà il modello scelto.
  const SITI_AL_MESE = 600;
  const RISPOSTA_PAGINA = '1 s';

  function pulisci(testo) {
    return String(testo == null ? '' : testo).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // La forma con cui due categorie si riconoscono uguali: «Scommesse» e «scommesse », «casinò» e «casino».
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

  // Un elenco di categorie salvato, ripulito: testi, niente doppioni (la prima vince), niente voci vuote o troppo lunghe.
  function normalizza(arr) {
    const out = [];
    const viste = new Set();
    for (const x of Array.isArray(arr) ? arr : []) {
      const t = pulisci(typeof x === 'string' ? x : '');
      if (!t || t.length > MAX_TESTO) continue;
      const k = chiave(t);
      if (viste.has(k)) continue;
      viste.add(k);
      out.push(t);
    }
    return out;
  }

  function contiene(arr, testo) {
    const k = chiave(testo);
    return normalizza(arr).some((x) => chiave(x) === k);
  }

  // Le categorie accese: tutte quelle scelte tranne le spente.
  function accese(categorie, spente) {
    const off = new Set(normalizza(spente).map(chiave));
    return normalizza(categorie).filter((t) => !off.has(chiave(t)));
  }

  // Come Filo riconosce una categoria: l'elenco ('porn'…), '' se nessun elenco la conosce, null se non lo sa ancora.
  // `elenchi` è security.siteBlock.categorieElenchi, scritto dal main; le parole chiave valgono subito, anche prima.
  function listaDi(testo, elenchi) {
    const v = elenchi && typeof elenchi === 'object' ? elenchi[chiave(testo)] : undefined;
    if (listaValida(v) || v === '') return v;
    return riconosci(testo) || null;
  }

  // Perché il riconoscimento non è riuscito, da dire all'utente col modo di riprovare; '' se non c'è un errore.
  function erroreDi(testo, elenchi) {
    const v = elenchi && typeof elenchi === 'object' ? elenchi[chiave(testo)] : undefined;
    return v && typeof v === 'object' && typeof v.errore === 'string' && !riconosci(testo) ? v.errore : '';
  }

  // Una categoria scritta dall'utente, pronta da aggiungere: { testo } o { rifiuto } col perché.
  function nuova(testo, esistenti) {
    const t = pulisci(testo);
    if (!t) return { rifiuto: 'Scrivi la categoria di siti da bloccare, per esempio «scommesse».' };
    if (t.length > MAX_TESTO) return { rifiuto: `Una categoria si scrive in poche parole: questa ha ${t.length} caratteri, il massimo è ${MAX_TESTO}.` };
    if (contiene(esistenti, t)) return { rifiuto: `«${t}» è già fra le categorie bloccate.` };
    if (normalizza(esistenti).length >= MAX_CATEGORIE) return { rifiuto: `Le categorie bloccate sono già ${MAX_CATEGORIE}, il massimo: togline una prima di aggiungerne altre.` };
    return { testo: t };
  }

  // Cosa dire sotto una categoria: l'elenco che la riconosce, o come la riconosce Filo senza elenco.
  function nota(testo, elenchi, { pagine = true } = {}) {
    const l = listaDi(testo, elenchi);
    if (listaValida(l)) return `Elenco dei ${LISTE[l].nome}`;
    if (l === null) return erroreDi(testo, elenchi) || 'Riconosco la categoria…';
    return pagine
      ? 'Nessun elenco la conosce: Filo la riconosce pagina per pagina'
      : 'Nessun elenco la conosce: oggi Filo non la sa riconoscere';
  }

  global.SN_CATEGORIE_SITI = Object.freeze({
    LISTE,
    MAX_TESTO,
    MAX_CATEGORIE,
    SITI_AL_MESE,
    RISPOSTA_PAGINA,
    pulisci,
    chiave,
    riconosci,
    listaValida,
    normalizza,
    contiene,
    accese,
    listaDi,
    erroreDi,
    nuova,
    nota,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
