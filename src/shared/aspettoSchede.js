// Come si presenta una scheda (#4472): icona, famiglia di colore e nome delle pagine di Filo e dei file, iniziale di un
// sito senza icona. Una regola sola per barra, schermo intero, Ctrl+Tab, recenti e chiuse, filo della home e gettoni.
// Logica pura: le icone escono come data: URL, l'unica forma che tutte quelle superfici accettano.

(function (global) {
  'use strict';

  // Nel main e nelle prove i moduli che servono si caricano da soli; una pagina li mette prima di questo.
  const SERVONO = [
    ['SN_ICONS', './icons.js'], ['SN_THEME_TOKENS', './themeTokens.js'], ['SN_TAB_COLOR', './tabColor.js'], ['SN_CARTE_HOME', './carteHome.js'],
    ['SN_NOMI_SITO', './nomiSito.js'], ['SN_TIPI_IMMAGINE', './tipiImmagine.js'], ['SN_LETTORE_AUDIO', './lettoreAudio.js'],
    ['SN_LETTORE_VIDEO', './lettoreVideo.js'], ['SN_FOGLIO_LETTURA', './foglioLettura.js'], ['SN_LINGUAGGI_CODICE', './linguaggiCodice.js'],
  ];
  if (typeof require === 'function') for (const [nome, file] of SERVONO) if (!global[nome]) require(file);

  // L'ordine è quello del riordino della barra; i colori sono i token `schede.<famiglia>` di themeTokens.js.
  const FAMIGLIE = Object.freeze(['home', 'documenti', 'memorie', 'ricorrenti', 'impostazioni']);

  // Chiave: l'host, o host e percorso quando un host ha più pagine. `icona` manca a quelle della home, che la prendono dal
  // suo catalogo (carteHome.js). `nome`: quello del TASTO che la apre, al posto del titolo della pagina (due nomi per la
  // stessa cosa sono un modo di non farla trovare). `detta`: il nome nell'elenco delle pagine di una famiglia, dove il
  // titolo della pagina resta il suo. `file`: la pagina mostra un file, e l'icona ne dice il tipo.
  const PAGINE = {
    newtab: { famiglia: 'home', logo: true, nome: 'Home' },
    dashboard: { famiglia: 'home', logo: true, nome: 'Home' },
    chatpura: { famiglia: 'home' },
    editor: { famiglia: 'documenti', nome: 'Editor' },
    'editor/codice.html': { famiglia: 'documenti', file: true },
    documento: { famiglia: 'documenti', file: 'testo' },
    foglio: { famiglia: 'documenti', file: 'foglio' },
    foto: { famiglia: 'documenti', file: 'foto' },
    audio: { famiglia: 'documenti', file: 'audio' },
    contenuto: { famiglia: 'documenti', file: 'archivio' },
    registra: { famiglia: 'documenti', icona: 'record', detta: 'Registrazione' },
    spellcheck: { famiglia: 'documenti', icona: 'correttore', nome: 'Correttore' },
    quaderno: { famiglia: 'memorie', nome: 'Memorie' },
    archive: { famiglia: 'memorie', come: 'quaderno', nome: 'Memorie' },
    downloads: { famiglia: 'memorie' },
    home: { famiglia: 'memorie', nome: 'Aperti per dopo' },
    history: { famiglia: 'memorie', icona: 'history', nome: 'Cronologia AI' },
    decks: { famiglia: 'memorie' },
    scacchissimi: { famiglia: 'memorie' },
    ricorrenti: { famiglia: 'ricorrenti' },
    // Gestione e Red Team non hanno `detta`: un utente qualunque non le vede, e l'elenco gliele nominerebbe.
    manage: { famiglia: 'ricorrenti', icona: 'colonne' },
    credits: { famiglia: 'ricorrenti', icona: 'hourglass', detta: 'Uso di Filo' },
    board: { famiglia: 'ricorrenti', detta: 'Segnalazioni' },
    redteam: { famiglia: 'ricorrenti', icona: 'redteam' },
    preferences: { famiglia: 'impostazioni', nome: 'Preferenze' },
    options: { famiglia: 'impostazioni', icona: 'chip', nome: 'Modelli' },
    'options/altro.html': { famiglia: 'impostazioni', icona: 'sliders', nome: 'Altro' },
    security: { famiglia: 'impostazioni', icona: 'lock', nome: 'Sicurezza' },
    password: { famiglia: 'impostazioni', icona: 'key', detta: 'Password' },
    transparency: { famiglia: 'impostazioni', icona: 'transparency', detta: 'Trasparenza' },
    novita: { famiglia: 'impostazioni', icona: 'novita', detta: 'Novità' },
    tastiera: { famiglia: 'impostazioni', icona: 'dispTastiera' },
    error: { famiglia: 'impostazioni', icona: 'warning' },
  };
  // Una pagina nuova non ancora in tabella: mai il logo, che è il posto della home.
  const SCONOSCIUTA = { famiglia: 'impostazioni', icona: 'windowFrame' };

  const TIPI_FILE = Object.freeze({
    testo: 'righeTesto', foglio: 'tabella', foto: 'image', audio: 'musica', codice: 'codice', pdf: 'pdf', video: 'filmato',
    archivio: 'archive', altro: 'foglioVuoto',
  });
  const ARCHIVI = ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz'];
  const SCRITTI = ['doc', 'docx', 'odt', 'rtf', 'pages'];

  const proprio = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null);
  const chiaveDi = (url) => (/^filo:\/\//i.test(url || '') ? String(url).slice('filo://'.length).split(/[?#]/)[0].replace(/\/+$/, '') : '');
  function voceDi(url) {
    const k = chiaveDi(url);
    if (!k) return null;
    const host = k.split('/')[0];
    return { host, ...(proprio(PAGINE, k) || proprio(PAGINE, host) || SCONOSCIUTA) };
  }

  // Le app della home per pagina: la Bacheca in pausa porta alle Segnalazioni, che hanno la loro icona (`frammento`).
  function appDellaHome(host, url = '') {
    const C = global.SN_CARTE_HOME;
    const tutte = [C.SEGNALAZIONI, ...C.APP, ...C.CARTE].filter((a) => a.url && chiaveDi(a.url).split('/')[0] === host);
    const frammento = (u) => (String(u).split('#')[1] || '');
    return tutte.find((a) => frammento(a.url) && frammento(a.url) === frammento(url)) || tutte.find((a) => !frammento(a.url)) || null;
  }

  // ── Il tipo di un file, dal suo nome ──
  const senzaFilo = (t) => String(t || '').replace(/\s+[—–-]\s*Filo\s*$/i, '').trim();
  function nomeDelFile(url) {
    const ultimo = String(url || '').split(/[?#]/)[0].split('/').pop();
    try { return decodeURIComponent(ultimo); } catch (_) { return ultimo; }
  }
  function tipoDelFile(nome) {
    const n = String(nome || '').trim();
    const ext = (/\.([a-z0-9+]+)$/i.exec(n) || ['', ''])[1].toLowerCase();
    const Audio = global.SN_LETTORE_AUDIO;
    const L = global.SN_LINGUAGGI_CODICE;
    if (!ext && !n) return 'altro';
    if (ext === 'pdf') return 'pdf';
    if (Audio.eAudio(n) || Audio.eAudioMuto(n)) return 'audio';
    if (global.SN_TIPI_IMMAGINE.mimeDi(n)) return 'foto';
    if (global.SN_LETTORE_VIDEO.eVideo(n)) return 'video';
    if (global.SN_FOGLIO_LETTURA.eFoglio(n)) return 'foglio';
    if (ARCHIVI.includes(ext)) return 'archivio';
    if (SCRITTI.includes(ext)) return 'testo';
    const { lingua, codice } = L.riconosci(n);
    if (codice) return lingua === 'markdown' ? 'testo' : 'codice';
    return Object.values(L.LINGUE).some((x) => x.ext.includes(ext)) ? 'testo' : 'altro';
  }

  const DATO = /^data:image\//;
  const iconaSua = (t) => (DATO.test((t && t.favicon) || '') ? t.favicon : '');

  // Cosa dice l'icona di una scheda `{ url, title, favicon }`: { tipo: 'home'|'pagina'|'file'|'sito', icona?, famiglia? }.
  function segno(t) {
    const url = String((t && t.url) || '');
    const p = voceDi(url);
    if (p) {
      if (p.logo) return { tipo: 'home', famiglia: p.famiglia };
      if (p.file) {
        const titolo = senzaFilo(t.title);
        // Finché il titolo è quello della pagina («Filo — File») il file non si conosce: un testo è il caso più comune.
        const tipo = p.file !== true ? p.file : /\.[a-z0-9+]+$/i.test(titolo) ? tipoDelFile(titolo) : 'testo';
        return { tipo: 'file', file: tipo, icona: TIPI_FILE[tipo], famiglia: p.famiglia };
      }
      const app = p.icona ? null : appDellaHome(p.come || p.host, url);
      return { tipo: 'pagina', icona: p.icona || (app && app.icona) || SCONOSCIUTA.icona, famiglia: p.famiglia };
    }
    if (/^file:\/\//i.test(url)) {
      const nome = nomeDelFile(url);
      // Una pagina HTML del computer che ha un'icona sua la tiene, e con lei il suo colore.
      if (/\.x?html?$/i.test(nome) && iconaSua(t)) return { tipo: 'sito' };
      const tipo = tipoDelFile(nome);
      return { tipo: 'file', file: tipo, icona: TIPI_FILE[tipo], famiglia: 'documenti' };
    }
    return { tipo: 'sito' };
  }

  // L'icona di una pagina di Filo per i menu che la aprono: la stessa della sua scheda.
  const iconaPagina = (url) => segno({ url }).icona || 'filoLogo';

  // ── Impostazioni: i token `schede.*` ──
  const valore = (nome, token, scuro) => global.SN_THEME_TOKENS.effectiveValue(nome, token || {}, scuro ? 'dark' : 'light');
  const acceso = (nome, token) => valore(`schede.${nome}`, token) !== 'spento';
  function rgbDelToken(nome, token, scuro) {
    const T = global.SN_THEME_TOKENS;
    const tre = T.toRgbTriplet(valore(nome, token, scuro)) || T.toRgbTriplet(T.defaultValue(nome, scuro ? 'dark' : 'light'));
    return tre ? tre.split(',').map(Number) : null;
  }

  // Il fondo di una scheda di Filo dietro le altre: la famiglia appena mescolata alla barra. null se resta neutra.
  function fondoFamiglia(famiglia, bar, { token, scuro } = {}) {
    if (!famiglia || !acceso('colori', token)) return null;
    const c = rgbDelToken(`schede.${famiglia}`, token, scuro);
    return c ? global.SN_TAB_COLOR.blendRgb(c, bar, valore('schede.fondo', token, scuro)) : null;
  }

  // ── I disegni, come data: URL in base64 (il gettone in chat accetta solo quello, schedeInChat.js) ──
  const noti = new Map();
  const NOTI_MAX = 600;
  function comeDato(svg) {
    let dato = noti.get(svg);
    if (dato) return dato;
    let byte = '';
    for (const b of new TextEncoder().encode(svg)) byte += String.fromCharCode(b);
    dato = `data:image/svg+xml;base64,${btoa(byte)}`;
    if (noti.size >= NOTI_MAX) noti.clear();
    noti.set(svg, dato);
    return dato;
  }
  const esa = (c) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

  // Alla misura di una scheda il tratto da 1,75 sbiadisce: qui è 2.
  function disegno(nome, colore) {
    const f = global.SN_ICONS[nome] || global.SN_ICONS[SCONOSCIUTA.icona];
    const dentro = f(24).replace(/^<svg[^>]*>|<\/svg>$/g, '');
    return comeDato(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" color="${esa(colore)}" fill="none" stroke="currentColor" `
      + `stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${dentro}</svg>`);
  }
  // Il marchio a colori: lo stesso di assets/icons/filo-logo-piccolo.svg, ritagliato ai suoi bordi.
  const logo = () => comeDato('<svg xmlns="http://www.w3.org/2000/svg" viewBox="1 2 94 94"><g transform="rotate(6 48 44)">'
    + '<circle cx="48" cy="44" r="40" fill="#EADBC0" stroke="#C9B48F" stroke-width="2"/><g fill="#4A382B"><circle cx="48" cy="32" r="5.8"/>'
    + '<circle cx="48" cy="56" r="5.8"/><circle cx="34" cy="44" r="5.8"/><circle cx="62" cy="44" r="5.8"/></g><g fill="none" stroke="#C2332A" '
    + 'stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round"><path d="M68 25.5C69 15 56 9 50.8 17.5 48.8 22 48 27 48 32"/>'
    + '<path d="M34 44H62"/><path d="M48 56C48 70 47.5 80 43.5 86.5 40 92 32 93 27 89"/></g></g></svg>');

  // ── L'iniziale di un sito senza icona ──
  // Stessa luminanza per ogni tinta: la lettera bianca sopra 4,5:1, e il riquadro che si stacca dalla barra chiara e scura.
  const LUCE_INIZIALE = 0.165;
  function iniziale(url) {
    const sito = global.SN_NOMI_SITO.sitoDi(url);
    if (!sito) return null;
    const nome = sito.replace(/^www\./i, '');
    const lettera = (/[\p{L}\p{N}]/u.exec(nome) || ['?'])[0].toUpperCase();
    let h = 2166136261;
    for (let i = 0; i < nome.length; i++) h = Math.imul(h ^ nome.charCodeAt(i), 16777619) >>> 0;
    // Due porte vicine (3000 e 3001) escono da FNV quasi uguali: si rimescola prima di farne una tinta.
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    const TC = global.SN_TAB_COLOR;
    const tinta = (h % 360) / 360;
    const sat = 0.45 + ((h >>> 9) % 3) * 0.15;
    let lo = 0, hi = 1;
    for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (TC.relativeLuminance(TC.hslToRgb(tinta, sat, m)) > LUCE_INIZIALE) hi = m; else lo = m; }
    return { lettera, colore: TC.hslToRgb(tinta, sat, lo) };
  }
  // Il contorno chiaro stacca il riquadro anche da una scheda del suo stesso colore.
  function riquadro({ lettera, colore }) {
    const scrive = lettera.replace(/[&<>"']/g, '');
    return comeDato(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="1" y="1" width="22" height="22" rx="5.5" fill="${esa(colore)}" stroke="#fff" stroke-opacity=".75" stroke-width="1.5"/>`
      + `<text x="12" y="17.4" text-anchor="middle" font-family="system-ui,'Segoe UI',Ubuntu,sans-serif" font-size="15" font-weight="700" fill="#fff">${scrive}</text></svg>`);
  }

  // L'icona da mostrare, '' se ancora non si sa (chi la disegna mette il globo). `fondi`: dove si appoggia, per un tratto
  // che si legga; senza, quelli del tema.
  function icona(t, { token = {}, scuro = false, fondi = null } = {}) {
    const s = segno(t);
    if (s.tipo === 'home') return logo();
    if (s.tipo === 'sito') {
      const sua = iconaSua(t);
      if (sua) return sua;
      const i = t && t.senzaIcona && acceso('iniziale', token) ? iniziale(t.url) : null;
      return i ? riquadro(i) : '';
    }
    const neutro = !acceso('colori', token);
    const barra = rgbDelToken('topbar', token, scuro);
    const sotto = fondi || [rgbDelToken('background', token, scuro), fondoFamiglia(s.famiglia, barra, { token, scuro }) || barra];
    const c = rgbDelToken(neutro ? 'text' : `schede.${s.famiglia}`, token, scuro);
    return disegno(s.icona, global.SN_TAB_COLOR.coloreLeggibile(c, sotto));
  }

  // ── Il nome ──
  const senzaPrefisso = (title) => String(title || '').replace(/^\s*Filo\s*[—–-]\s*/i, '').trim();
  // `conversazione`: il titolo dell'ultima conversazione di quella home (titoloHome.js, nel main).
  function nome(t, token = {}) {
    const url = t.url || '';
    const p = voceDi(url);
    if (p) {
      // A tutta scheda la home è una cartella (dashboard-file.js), e due cartelle si distinguono dal nome.
      const cartella = p.logo && /^(.+) — File$/.exec(t.title || '');
      if (cartella) return cartella[1];
      if (p.logo) return (t.conversazione && acceso('titolo', token) && String(t.conversazione)) || p.nome;
      if (p.nome) return p.nome;
      const pulito = senzaPrefisso(t.title);
      if (pulito) return pulito;
    }
    return t.title || (p && p.logo ? '' : url) || 'Nuova scheda';
  }

  // Le pagine di una famiglia coi nomi che l'utente conosce: l'hover del suo colore in Preferenze.
  function pagineDi(famiglia) {
    const nomi = Object.entries(PAGINE).filter(([, p]) => p.famiglia === famiglia && !p.file && !p.come)
      .map(([k, p]) => p.nome || p.detta || (appDellaHome(k.split('/')[0]) || {}).titolo).filter(Boolean);
    return [...new Set(famiglia === 'documenti' ? [...nomi, 'i file del computer'] : nomi)];
  }

  // Il posto nel riordino per colore: −1 per i siti, che si ordinano col loro; le pagine di Filo stanno insieme in coda.
  function posto(t) {
    const s = segno(t);
    return s.famiglia ? FAMIGLIE.indexOf(s.famiglia) : -1;
  }

  // Tema e colori in vigore in una pagina di Filo, per `icona`.
  const daPagina = () => ({ token: global.SN_PAGE_BOOTSTRAP?.tokenSalvati?.() || {}, scuro: global.document.documentElement.dataset.snTheme === 'dark' });

  global.SN_ASPETTO_SCHEDE = Object.freeze({
    FAMIGLIE, PAGINE, TIPI_FILE, daPagina, segno, icona, iconaPagina, iniziale, nome, fondoFamiglia, acceso, pagineDi, posto, tipoDelFile,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
