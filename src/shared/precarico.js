// Il precarico dei link (#1985): quali link si precaricano, con quali tetti e tempi, e quando il livello dei link a
// schermo si ferma. Logica pura, per il content script (src/content/precarico.js) e per il main; il DOM sta lì.
// Regole: tests/unit/precarico.test.mjs.

(function (global) {
  'use strict';

  const LIMITI = Object.freeze({
    // Link a schermo precaricati per pagina; oltre, i link restanti partono al passaggio del mouse.
    TETTO_VISIBILI: 20,
    // Link passati col mouse e link premuti tenuti in lista: Chromium ne accetta 50 per pagina, coi 20 a schermo.
    PASSAGGI_TENUTI: 25,
    PREMUTI_TENUTI: 5,
    // Fra un link a schermo e il successivo, al minimo; su un sito lento il passo si allunga (passoVisibili).
    PASSO_MS: 700,
    // Precarichi dei link a schermo in corso insieme: la pagina non vede quelli di Chromium, il passo li stima.
    IN_CORSO_MAX: 2,
    // Il passo più lungo: un sito lentissimo non ferma del tutto i link a schermo.
    PASSO_MAX_MS: 10000,
    // La rete è ferma quando nessuna risorsa della pagina è finita da almeno questo tempo.
    RETE_FERMA_MS: 500,
    // Con uno scaricamento in corso o senza la spina, ogni quanto si richiede al main se si può ripartire.
    RIPROVA_PERMESSO_MS: 5000,
    // Dopo un clic che non ha portato via la pagina (un file scaricato, una risposta vuota) i link a schermo ripartono.
    RIPRESA_DOPO_CLIC_MS: 8000,
    // Di ogni pezzo del testo di un link (testo, etichetta, titolo, classe) basta l'inizio: una scheda intera dentro un
    // link non dice di più.
    TESTO_LINK: 200,
    // Il giudizio del modello: link per chiamata (quelli in più aspettano la chiamata dopo), quanto del testo vede, e
    // l'indirizzo più lungo che giudica (tagliato, giudicherebbe un altro link: resta alla pressione del tasto).
    LOTTO_GIUDIZIO: 120,
    // Il mouse su un link non ancora giudicato chiede il giudizio dopo questo fermo: chi attraversa dieci link fa una
    // domanda sola.
    GIUDIZIO_AL_PASSAGGIO_MS: 150,
    TESTO_GIUDIZIO: 200,
    INDIRIZZO_GIUDIZIO: 600,
    // La pagina intera (#1986): il mouse è fermo sul link da questo tempo; chi ci trema sopra non aspetta oltre il secondo.
    PAGINA_FERMO_MS: 100,
    PAGINA_FERMO_MAX_MS: 300,
    PAGINA_TREMOLIO_PX: 3,
    // Un campo appena scritto arriva nella cronologia di Chromium con questo ritardo: prima, tornando indietro si perderebbe.
    PAGINA_DOPO_SCRITTO_MS: 1500,
    // Una pagina pronta che nessuno apre costa memoria, e invecchia.
    PAGINA_VITA_MS: 60000,
    // Ogni quanto si riguarda se la pagina pronta può restare (la spina staccata, uno scaricamento partito).
    PAGINA_RICONTROLLO_MS: 5000,
    // Una richiesta che scrive, partita entro questo tempo da un clic o da un tasto, è un'azione dell'utente: il sito può
    // chiedere prima un gettone, e metterci qualche secondo. Più tardi è il sito che parla per conto suo.
    AZIONE_DOPO_GESTO_MS: 5000,
    // Un'azione che il sito non chiude mai non tiene spento il precarico oltre questo tempo.
    AZIONE_ATTESA_MAX_MS: 10000,
    // Quante volte per pagina i link a schermo si rifanno dopo un'azione: in una chat ogni messaggio ne rifarebbe venti.
    RIFATTI_DOPO_AZIONE: 3,
  });

  // Quando si costruisce la pagina intera del link sotto il mouse. Il primo è quello di serie.
  const MODI_PAGINA = Object.freeze(['spina', 'sempre', 'mai']);

  // Le parole d'azione stanno coi link sospetti (src/shared/linkSospetto.js). L'elenco non si allunga più a ogni caso
  // nuovo: il secondo controllo è il giudizio del modello (D-284 di #1985).
  function paroleDi(quali) {
    if (!global.SN_LINK_SOSPETTO && typeof require === 'function') { try { require('./linkSospetto.js'); } catch (_) {} }
    const L = global.SN_LINK_SOSPETTO;
    return L && Array.isArray(L[quali]) ? L[quali] : null;
  }
  const paroleAzione = () => paroleDi('PAROLE_AZIONE');
  const paroleUscita = () => paroleDi('PAROLE_USCITA');

  // In ogni alfabeto: un testo in cirillico o in giapponese non deve sparire prima del confronto.
  function normalizza(s) {
    return String(s || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');
  }
  function parole(s) {
    return normalizza(s).replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  }

  const elenchiNormali = new WeakMap();
  function normali(elenco) {
    let n = elenchiNormali.get(elenco);
    if (!n) {
      n = elenco.map((w) => {
        const x = normalizza(w).toLowerCase();
        // Le scritture senza spazi fra le parole (giapponese, cinese) e quelle non latine si cercano anche dentro.
        return { w: x, dentro: x.length >= 5 || /[^\x00-\x7f]/.test(x) };
      });
      elenchiNormali.set(elenco, n);
    }
    return n;
  }

  // Precaricare un link d'uscita fa uscire dal sito: meglio perdere il precarico di una pagina che l'accesso. Una
  // parola d'azione vale anche dentro una composta («doLogout», «deleteAccount») e scritta in due («log out»).
  function faAzione(testo, elenco) {
    const p = parole(testo);
    const voci = normali(elenco);
    for (let i = 0; i < p.length; i++) {
      const due = i + 1 < p.length ? p[i] + p[i + 1] : '';
      for (const { w, dentro } of voci) {
        if (p[i] === w || due === w || (dentro && p[i].includes(w))) return true;
      }
    }
    return false;
  }
  // Un pulsante che dice un'azione: un testo più lungo di così non è il nome di un pulsante.
  function diceAzione(testo) {
    const t = String(testo || '').trim();
    const azioni = paroleAzione();
    return !!t && !!azioni && t.length <= LIMITI.TESTO_LINK && faAzione(t, azioni);
  }
  // Un file non è una pagina: precaricarlo scaricherebbe megabyte che nessuno ha chiesto.
  const FILE = /\.(?:pdf|zip|rar|7z|gz|tgz|bz2|xz|tar|exe|msi|dmg|pkg|deb|rpm|apk|appimage|iso|img|bin|jar|torrent|mp3|m4a|wav|flac|ogg|mp4|m4v|mkv|mov|avi|webm|docx?|xlsx?|pptx?|odt|ods|odp|csv|jpe?g|png|gif|webp|avif|svg)$/i;

  function leggi(url) {
    try { return new URL(String(url)); } catch (_) { return null; }
  }

  // Stesso sito con lo schema: verso un altro sito il precarico parte senza cookie, sprecato sulle pagine con l'accesso.
  function stessoSito(a, b) {
    if (a.protocol !== b.protocol) return false;
    const S = global.SN_STESSO_SITO;
    if (S && typeof S.stessoSito === 'function') return S.stessoSito(a.href, b.href);
    return a.hostname === b.hostname;
  }

  function stessoSitoDi(url, pagina) {
    const u = leggi(url);
    const p = leggi(pagina);
    return !!(u && p && stessoSito(u, p));
  }

  // Il link si apre nella scheda della pagina: un precarico serve solo lì, Chromium non lo passa a un'altra scheda.
  function apreQui(target) {
    const t = String(target || '').trim().toLowerCase();
    return !t || t === '_self' || t === '_top' || t === '_parent';
  }

  function senzaFrammento(u) {
    return u.href.slice(0, u.href.length - u.hash.length);
  }

  // Il motivo per cui un link non si precarica, '' se si può. `link`: { href, rel, download, target, testo, classi }, con
  // `testo` quello che il link dice a chi lo guarda (testo, etichetta, titolo) e `classi` id e classe, dove si cerca
  // solo l'uscita; `pagina`: l'indirizzo che lo contiene.
  function motivoEscluso(link, pagina) {
    const l = link || {};
    const raw = String(l.href || '');
    const u = leggi(raw);
    const p = leggi(pagina);
    if (!u || !p) return 'indirizzo';
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'schema';
    if (u.username || u.password) return 'credenziali';
    if (raw.includes('?')) return 'query';
    if (senzaFrammento(u) === senzaFrammento(p)) return 'stessa-pagina';
    if (!stessoSito(u, p)) return 'altro-sito';
    if (/(?:^|\s)nofollow(?:\s|$)/i.test(String(l.rel || ''))) return 'nofollow';
    if (l.download) return 'download';
    if (!apreQui(l.target)) return 'altra-scheda';
    let percorso = u.pathname;
    try { percorso = decodeURIComponent(percorso); } catch (_) {}
    const azioni = paroleAzione();
    const uscita = paroleUscita();
    if (!azioni || !uscita || faAzione(percorso, azioni)
      || faAzione(String(l.testo || '').slice(0, LIMITI.TESTO_LINK * 5), azioni)
      || faAzione(String(l.classi || '').slice(0, LIMITI.TESTO_LINK * 2), uscita)) return 'azione';
    if (FILE.test(percorso)) return 'file';
    return '';
  }

  // La pagina di un link, per contarla una volta sola: senza il frammento, che al server non arriva. A Chromium invece va
  // il link com'è, frammento compreso.
  function indirizzoDaPrecaricare(href) {
    const u = leggi(href);
    return u ? senzaFrammento(u) : '';
  }

  // Connessione a consumo o lenta: niente link a schermo.
  function reteARisparmio(conn) {
    if (!conn) return false;
    return conn.saveData === true || /^(?:slow-2g|2g|3g)$/.test(String(conn.effectiveType || ''));
  }

  // L'interruttore dei link preparati prima del clic, acceso di serie: spento, niente giudizio del modello, niente link a
  // schermo né al passaggio del mouse, e un link parte solo alla pressione del tasto.
  function visibiliAcceso(impostazioni) {
    const p = impostazioni && impostazioni.precarico;
    return !(p && p.visibili === false);
  }

  // Se i link della pagina si possono far giudicare al modello adesso: una scheda dietro non spende (D-284 di #1985).
  function giudizioPermesso({ impostazioni, incognito = false, dietro = false } = {}) {
    return visibiliAcceso(impostazioni) && !incognito && !dietro;
  }

  // Un link che ha passato le regole fisse parte da solo (a schermo, al passaggio del mouse) solo col giudizio «pagina»
  // del modello; alla pressione del tasto il clic arriva comunque, e basta che il modello non l'abbia detto un'azione.
  // `giudizio`: 'pagina' | 'azione' | null; `modo`: 'schermo' | 'passaggio' | 'tocco' | 'pressione'. Il dito appoggiato
  // ('tocco') può essere l'inizio di uno scorrimento: vale «pressione» solo quando il tocco diventa un clic.
  function puoPartire(giudizio, modo) {
    if (giudizio === 'azione') return false;
    return modo === 'pressione' || giudizio === 'pagina';
  }

  // Se il dito alzato chiude un tocco che diventa clic: né scorrimento né pressione lunga (il menu). Le soglie sono quelle
  // del gesto (SN_GESTO, src/content/gesto.js): senza, nessun tocco vale clic. `durata` in ms, `spostamento` in px.
  function toccoDiventaClic({ durata, spostamento } = {}, gesto) {
    const lungo = gesto && Number(gesto.PRESSIONE_LUNGA_MS);
    const tremolio = gesto && gesto.SPOSTAMENTO_PX && Number(gesto.SPOSTAMENTO_PX.dito);
    const d = Number(durata);
    const s = Number(spostamento);
    return lungo > 0 && tremolio > 0 && Number.isFinite(d) && d >= 0 && d < lungo && Number.isFinite(s) && s <= tremolio;
  }

  // Perché il main ferma i link a schermo adesso, '' se possono partire.
  // `dietro`: la scheda non è quella davanti, o la finestra è ridotta. Per la pagina resta «visibile» lo stesso.
  function motivoFermoVisibili({ impostazioni, incognito = false, scaricando = false, aBatteria = false, dietro = false } = {}) {
    if (!visibiliAcceso(impostazioni)) return 'spento';
    if (incognito) return 'incognito';
    if (dietro) return 'dietro';
    if (scaricando) return 'scaricamento';
    if (aBatteria) return 'batteria';
    return '';
  }

  function modoPagina(impostazioni) {
    const p = impostazioni && impostazioni.precarico;
    return p && MODI_PAGINA.includes(p.paginaPronta) ? p.paginaPronta : MODI_PAGINA[0];
  }

  // Perché il main non costruisce la pagina intera adesso, '' se può. Spento il precarico manca il giudizio del modello,
  // e una pagina non si costruisce senza sapere che il link non fa un'azione.
  function motivoFermoPagina({ impostazioni, aBatteria = false, ...altro } = {}) {
    const modo = modoPagina(impostazioni);
    if (modo === 'mai') return 'spento';
    return motivoFermoVisibili({ impostazioni, aBatteria: aBatteria && modo !== 'sempre', ...altro });
  }

  // Il passo fra due link a schermo: un precarico dura circa quanto è durata la pagina stessa, e ogni durata/2 ne
  // tiene in corso al più due. `durataPagina`: ms dalla richiesta della pagina all'ultimo byte.
  function passoVisibili(durataPagina) {
    const d = Number(durataPagina);
    const stima = Number.isFinite(d) && d > 0 ? Math.ceil(d / LIMITI.IN_CORSO_MAX) : 0;
    return Math.min(LIMITI.PASSO_MAX_MS, Math.max(LIMITI.PASSO_MS, stima));
  }

  // Il prossimo link a schermo da precaricare: il più in alto, poi il più a sinistra. `candidati`: [{ url, top, left }].
  function prossimo(candidati, giaFatti) {
    let meglio = null;
    for (const c of candidati || []) {
      if (!c || !c.url || (giaFatti && giaFatti.has(c.url))) continue;
      if (!meglio || c.top < meglio.top || (c.top === meglio.top && c.left < meglio.left)) meglio = c;
    }
    return meglio;
  }

  const api = Object.freeze({
    LIMITI, motivoEscluso, diceAzione, apreQui, indirizzoDaPrecaricare, reteARisparmio, visibiliAcceso, motivoFermoVisibili, prossimo,
    passoVisibili, giudizioPermesso, puoPartire, toccoDiventaClic, stessoSitoDi, MODI_PAGINA, modoPagina, motivoFermoPagina,
  });
  global.SN_PRECARICO = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
