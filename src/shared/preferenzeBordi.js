// Le voci di ciò che si apre sopra la pagina, a parole: barra laterale, pannello di destra, menu del tasto destro,
// tastiera su schermo, avviso dello schermo intero, percentuale dello zoom. Le usa preferences.js.

(function (global) {
  'use strict';

  const { parsePrefBool, parseItalianNumber, cifre, msSecondiDentro, msDaTesto } = global.SN_PREFERENZE_COMUNI;

  function tastieraSchermo() {
    if (!global.SN_TASTIERA_SCHERMO && typeof require === 'function') require('./tastieraSchermo.js');
    return global.SN_TASTIERA_SCHERMO;
  }

  function millisecondiMenuIcone(v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    return ['subito', 'zero', 'niente', 'nessuna', 'senza attesa', 'immediata'].includes(s) ? 0 : msDaTesto(v, 3);
  }
  // Il tasto destro a icone (#2555): un numero dentro i limiti, o il rifiuto col numero.
  function numeroMenuIcone(v, campo, etichetta) {
    const n = /Ms$/.test(campo) ? millisecondiMenuIcone(v)
      : Math.round(parseItalianNumber(String(v == null ? '' : v).trim().replace(/[^0-9.,-]/g, '')));
    if (n && n.rifiuto) return n;
    if (!Number.isFinite(n)) return null;
    const [min, max] = global.SN_CONST.MENU_ICONE_LIMITI[campo];
    if (n < min || n > max) return { rifiuto: `${cifre(n)} è fuori dai limiti: da ${cifre(min)} a ${cifre(max)}` };
    return { partial: { menuIcone: { [campo]: n } }, label: etichetta(cifre(n)) };
  }
  // «14-32» per l'aiuto del modello, dagli stessi limiti che l'app rispetta.
  function limitiMenuIcone(campo) {
    const l = global.SN_CONST && global.SN_CONST.MENU_ICONE_LIMITI && global.SN_CONST.MENU_ICONE_LIMITI[campo];
    return l ? `${l[0]}-${l[1]}` : '';
  }

  // Il pannello di destra delle app (#1433) ha gli stessi tempi della barra, e la stessa lettura.
  function msPannello(v, campo, etichetta) {
    const r = msBarra(v, campo, etichetta);
    return r && r.partial ? { ...r, partial: { pannelloDestro: r.partial.barraLaterale } } : r;
  }

  // Un tempo della barra laterale in millisecondi ("300", "300 ms", "0,5 secondi"); fuori dai limiti è un
  // rifiuto col numero, mai un taglio. Un numero sotto 10 senza unità sono secondi: nessuno chiede 1 ms.
  function msBarra(v, campo, etichetta) {
    const n = msDaTesto(v, 10);
    if (n == null || n.rifiuto) return n;
    const [min, max] = global.SN_CONST.BARRA_LATERALE_LIMITI[campo];
    if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
    return { partial: { barraLaterale: { [campo]: n } }, label: etichetta(cifre(n)) };
  }

  // Le misure della carta sui due bordi (#4300, #4318): quanto sporge, e da quanto lontano compare.
  const limitiDi = (quale) => (global.SN_CONST && global.SN_CONST[quale === 'barraLaterale' ? 'BARRA_LATERALE_LIMITI' : 'PANNELLO_DESTRO_LIMITI']) || {};
  function misuraCarta(v, campo, unita, etichetta, quale = 'pannelloDestro') {
    const n = Math.round(parseItalianNumber(v));
    if (!Number.isFinite(n)) return null;
    const [min, max] = limitiDi(quale)[campo];
    if (n < min || n > max) return { rifiuto: `${cifre(n)}${unita} è fuori dai limiti: da ${min} a ${max}${unita}` };
    return { partial: { [quale]: { [campo]: n } }, label: etichetta(n) };
  }
  const limitiCarta = (campo, quale = 'pannelloDestro') => {
    const l = limitiDi(quale)[campo];
    return l ? `${l[0]}-${l[1]}` : '';
  };

  function msAvvisoSchermoPieno(v) {
    return msSecondiDentro(v, global.SN_CONST.AVVISO_SCHERMO_PIENO_LIMITI.durataMs,
      (n) => ({ partial: { avvisoSchermoPieno: { durataMs: n } }, label: `Avviso del sito a schermo intero → ${cifre(n)} ms` }));
  }
  function msRiquadroZoom(v) {
    return msSecondiDentro(v, global.SN_CONST.ZOOM_PAGINA_LIMITI.riquadroMs,
      (n) => ({ partial: { zoomPagina: { riquadroMs: n } }, label: `Percentuale dello zoom in vista → ${cifre(n)} ms` }));
  }

  const VOCI = [
    {
      scrive: ['barraLaterale.spinta'],
      costo: 1,
      aiuto: 'true | false (la barra laterale si apre spingendo il mouse sul bordo sinistro)',
      keys: ['barra_spinta', 'barra spinta', 'apertura dal bordo', 'apri la barra dal bordo', 'spinta sul bordo', 'bordo sinistro'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { barraLaterale: { spinta: b } }, label: `Barra laterale spingendo sul bordo → ${b ? 'si apre' : 'non si apre'}` };
      },
    },
    {
      scrive: ['menuIcone.icona'],
      costo: 1,
      aiuto: `pixel ${limitiMenuIcone('icona')} (grandezza delle icone nel menu del tasto destro)`,
      keys: ['menu_icone_icona', 'grandezza icone tasto destro', 'icone del tasto destro', 'icone del menu', 'dimensione icone menu'],
      build(v) { return numeroMenuIcone(v, 'icona', (n) => `Icone del tasto destro → ${n} px`); },
    },
    {
      scrive: ['menuIcone.colonne'],
      costo: 1,
      aiuto: `numero ${limitiMenuIcone('colonne')} (quante icone per riga nel menu del tasto destro)`,
      keys: ['menu_icone_colonne', 'icone per riga', 'colonne del tasto destro', 'colonne del menu', 'griglia del tasto destro'],
      build(v) { return numeroMenuIcone(v, 'colonne', (n) => `Icone per riga nel tasto destro → ${n}`); },
    },
    {
      scrive: ['menuIcone.anteprima', 'menuIcone.anteprimaMs'],
      costo: 1,
      aiuto: `"accesa" | "spenta" | millisecondi ${limitiMenuIcone('anteprimaMs')} (passando su un'icona del tasto destro la pagina mostra cosa farebbe: se, o dopo quanto)`,
      keys: ['menu_icone_anteprima', 'ritardo dell\'anteprima delle icone', 'ritardo dell\'anteprima del tasto destro', 'attesa dell\'anteprima delle icone', 'attesa dell\'anteprima del tasto destro', 'anteprima delle icone', 'anteprima del tasto destro'],
      build(v) {
        // «0» e «1» sono millisecondi, non un sì o un no.
        const b = /\d/.test(String(v == null ? '' : v)) ? null : parsePrefBool(v);
        if (b !== null) return { partial: { menuIcone: { anteprima: b } }, label: `Anteprima delle icone del tasto destro → ${b ? 'accesa' : 'spenta'}` };
        return numeroMenuIcone(v, 'anteprimaMs', (n) => `Attesa dell'anteprima nel tasto destro → ${n} ms`);
      },
    },
    {
      scrive: ['menuIcone.ordineUso'],
      costo: 1,
      aiuto: 'true | false (le icone del tasto destro usate di più si avvicinano al puntatore; false: ordine fisso)',
      keys: ['menu_icone_ordine_uso', 'ordine dall\'uso', 'ordine delle icone', 'icone più usate più vicine', 'ordine del tasto destro', 'ordine fisso delle icone'],
      build(v) {
        const b = /^fiss/.test(String(v == null ? '' : v).trim().toLowerCase()) ? false : parsePrefBool(v);
        if (b === null) return null;
        return { partial: { menuIcone: { ordineUso: b } }, label: `Icone del tasto destro → ${b ? 'le più usate più vicine' : 'ordine fisso'}` };
      },
    },
    {
      scrive: ['tastieraSchermo.disposizione'],
      costo: 1,
      aiuto: '"auto" | "it" | "en" (disposizione della tastiera su schermo; auto segue la lingua di Filo)',
      keys: ['tastiera_disposizione', 'disposizione della tastiera', 'tastiera italiana', 'tastiera inglese', 'layout tastiera'],
      build(v) {
        const t = String(v == null ? '' : v).trim().toLowerCase();
        const d = /^(it|ita|italian)/.test(t) ? 'it' : /^(en|eng|ingl|english|us)/.test(t) ? 'en' : /auto|lingua|filo/.test(t) ? 'auto' : '';
        if (!d) return null;
        const T = tastieraSchermo();
        return { partial: { tastieraSchermo: { disposizione: d } }, label: `Tastiera su schermo → ${T ? T.NOMI_DISPOSIZIONE[d] : d}` };
      },
    },
    {
      scrive: ['tastieraSchermo.tasto'],
      costo: 1,
      aiuto: 'pixel, o "piccola" | "media" | "grande" (dimensione dei tasti della tastiera su schermo)',
      keys: ['tastiera_tasto', 'dimensione della tastiera', 'dimensione dei tasti', 'tasti più grandi', 'tasti più piccoli', 'tastiera grande', 'tastiera piccola'],
      build(v) {
        const T = tastieraSchermo();
        if (!T) return null;
        const t = String(v == null ? '' : v).trim().toLowerCase();
        const nome = Object.keys(T.DIMENSIONI).find((k) => t.startsWith(k.slice(0, 5)));
        const n = nome ? T.DIMENSIONI[nome] : Number(t.replace(/px$/, '').trim());
        if (!Number.isFinite(n) || t === '') return null;
        const tasto = T.opzioni({ tasto: n }).tasto;
        return { partial: { tastieraSchermo: { tasto } }, label: `Tasti della tastiera su schermo → ${tasto} px` };
      },
    },
    {
      scrive: ['tastieraSchermo.opacita'],
      costo: 1,
      aiuto: 'percento (opacità della tastiera su schermo: 100 è piena)',
      keys: ['tastiera_opacita', 'opacità della tastiera', 'tastiera trasparente', 'trasparenza della tastiera'],
      build(v) {
        const T = tastieraSchermo();
        const n = Number(String(v == null ? '' : v).replace('%', '').trim());
        if (!T || !Number.isFinite(n) || String(v).trim() === '') return null;
        const opacita = T.opzioni({ opacita: n <= 1 && n > 0 ? n * 100 : n }).opacita;
        return { partial: { tastieraSchermo: { opacita } }, label: `Opacità della tastiera su schermo → ${opacita}%` };
      },
    },
    {
      scrive: ['menuIcone.nome'],
      costo: 1,
      aiuto: '"sempre" | "passaggio" (la riga col nome sopra le icone del tasto destro: sempre, o solo passando su un\'icona)',
      keys: ['menu_icone_nome', 'riga del nome', 'nome delle icone', 'nome sopra le icone', 'riga del nome del tasto destro'],
      build(v) {
        const t = String(v == null ? '' : v).trim().toLowerCase();
        // «riga del nome: no» vale solo al passaggio, «sì» sempre.
        const si = parsePrefBool(v);
        const nome = /passagg|hover|sopra un|solo quando/.test(t) ? 'passaggio' : /sempre|fissa|riposo/.test(t) ? 'sempre'
          : si === null ? '' : si ? 'sempre' : 'passaggio';
        if (!nome) return null;
        return { partial: { menuIcone: { nome } }, label: `Riga del nome nel tasto destro → ${nome === 'sempre' ? 'sempre' : 'solo al passaggio'}` };
      },
    },
    {
      scrive: ['menuIcone.chiusura'],
      costo: 1,
      aiuto: '"subito" | "conferma" (dopo il clic su un\'icona il menu del tasto destro si chiude subito, o resta circa 200 ms per mostrare la conferma)',
      keys: ['menu_icone_chiusura', 'chiusura del menu', 'chiusura del tasto destro', 'il menu resta aperto dopo il clic'],
      build(v) {
        const t = String(v == null ? '' : v).trim().toLowerCase();
        // «il menu resta aperto dopo il clic: no» vale subito, «sì» la conferma.
        const si = parsePrefBool(v);
        const chiusura = /\b(?:non|senza)\b|subito|immediat/.test(t) ? 'subito' : /conferm|resta|attimo/.test(t) ? 'conferma'
          : si === null ? '' : si ? 'conferma' : 'subito';
        if (!chiusura) return null;
        return { partial: { menuIcone: { chiusura } }, label: `Il menu del tasto destro dopo il clic → ${chiusura === 'subito' ? 'si chiude subito' : 'resta un attimo per la conferma'}` };
      },
    },
    {
      scrive: ['barraLaterale.attesaMs'],
      costo: 1,
      aiuto: 'millisecondi 100-3000 (attesa sul bordo prima che la barra laterale si apra)',
      keys: ['barra_attesa', 'barra attesa', 'attesa sul bordo', 'attesa della spinta', 'ritardo apertura barra'],
      build(v) { return msBarra(v, 'attesaMs', (n) => `Attesa sul bordo prima che la barra si apra → ${n} ms`); },
    },
    {
      scrive: ['barraLaterale.uscitaMs'],
      costo: 1,
      aiuto: 'millisecondi 100-5000 (dopo quanto la barra laterale si chiude quando il mouse esce)',
      keys: ['barra_uscita', 'barra uscita', 'chiusura della barra', 'ritardo chiusura barra', 'barra resta aperta'],
      build(v) { return msBarra(v, 'uscitaMs', (n) => `La barra si chiude ${n} ms dopo che il mouse esce`); },
    },
    {
      scrive: ['barraLaterale.striscia'],
      costo: 1,
      aiuto: 'true | false (il bordo di carta che esce dal bordo sinistro quando il mouse si avvicina, e quando Filo ha risposto, e apre la barra laterale; spento, non compare nemmeno il cartellino)',
      keys: ['barra_striscia', 'barra striscia', 'striscia sul bordo', 'striscia', 'indizio della barra', 'bordo di carta a sinistra', 'carta sul bordo sinistro', 'linguetta a sinistra', 'carta della barra laterale'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { barraLaterale: { striscia: b } }, label: `Bordo di carta a sinistra → ${b ? 'compare' : 'non compare'}` };
      },
    },
    {
      scrive: ['barraLaterale.cartellino'],
      costo: 1,
      aiuto: 'true | false (il cartellino con la f che la prima volta che si apre un sito mostra dove sta la barra laterale; true lo fa rivedere, anche se era già acceso, e riaccende il bordo di carta)',
      keys: ['barra_cartellino', 'cartellino della barra', 'cartellino della barra laterale', 'cartellino a sinistra', 'cartellino con la f', 'fammi rivedere il cartellino', 'rivedi il cartellino'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        // Senza carta il cartellino non esce: chi lo chiede li vuole tutti e due.
        return { partial: { barraLaterale: b ? { cartellino: true, striscia: true } : { cartellino: false } }, label: `Cartellino della barra laterale → ${b ? 'torna sul prossimo sito' : 'non compare più'}` };
      },
    },
    {
      scrive: ['barraLaterale.sporge'],
      costo: 1,
      aiuto: `pixel ${limitiCarta('sporge', 'barraLaterale')} (quanto sporge dal bordo sinistro la carta che apre la barra laterale; di serie 20)`,
      keys: ['barra_sporge', 'quanto sporge la carta a sinistra', 'sporgenza della carta della barra laterale', 'quanto sporge la barra laterale'],
      build(v) { return misuraCarta(v, 'sporge', ' px', (n) => `La carta a sinistra sporge di ${n} px`, 'barraLaterale'); },
    },
    {
      scrive: ['barraLaterale.da'],
      costo: 1,
      aiuto: `percento ${limitiCarta('da', 'barraLaterale')} (quanto vicino al bordo sinistro, in percento della larghezza, deve arrivare il mouse perché esca la carta; di serie 12, più alto compare prima)`,
      keys: ['barra_da', 'da dove compare la carta a sinistra', 'distanza della carta a sinistra', 'quanto vicino compare la carta a sinistra'],
      build(v) { return misuraCarta(v, 'da', '%', (n) => `La carta a sinistra compare nell'ultimo ${n}% della larghezza`, 'barraLaterale'); },
    },
    {
      scrive: ['barraLaterale.schede'],
      costo: 1,
      aiuto: 'true | false (a schermo intero le schede compaiono portando il mouse sul bordo alto, e spariscono allontanandolo)',
      keys: ['barra_schede', 'schede a schermo intero', 'schede dal bordo alto', 'mostra le schede a schermo intero', 'schede in alto a schermo intero'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { barraLaterale: { schede: b } }, label: `Schede dal bordo alto a schermo intero → ${b ? 'compaiono' : 'restano nascoste'}` };
      },
    },
    {
      scrive: ['barraLaterale.bloccata'],
      costo: 1,
      aiuto: 'true | false (la barra laterale resta aperta e spinge la pagina invece di coprirla)',
      keys: ['barra_bloccata', 'barra bloccata', 'blocca la barra', 'tieni aperta la barra', 'lucchetto della barra', 'barra laterale fissa'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { barraLaterale: { bloccata: b } }, label: `Barra laterale → ${b ? 'bloccata aperta' : 'si apre sopra la pagina'}` };
      },
    },
    {
      scrive: ['pannelloDestro.spinta'],
      costo: 1,
      aiuto: 'true | false (il pannello degli strumenti delle app di Filo si apre spingendo il mouse sul bordo destro)',
      keys: ['pannello_spinta', 'pannello spinta', 'apri il pannello dal bordo', 'bordo destro', 'spinta sul bordo destro'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { pannelloDestro: { spinta: b } }, label: `Pannello degli strumenti spingendo sul bordo destro → ${b ? 'si apre' : 'non si apre'}` };
      },
    },
    {
      scrive: ['pannelloDestro.attesaMs'],
      costo: 1,
      aiuto: 'millisecondi 100-3000 (attesa sul bordo destro prima che il pannello degli strumenti si apra)',
      keys: ['pannello_attesa', 'pannello attesa', 'attesa sul bordo destro', 'ritardo apertura pannello'],
      build(v) { return msPannello(v, 'attesaMs', (n) => `Attesa sul bordo destro prima che il pannello si apra → ${n} ms`); },
    },
    {
      scrive: ['pannelloDestro.uscitaMs'],
      costo: 1,
      aiuto: 'millisecondi 100-5000 (dopo quanto il pannello degli strumenti si chiude quando il mouse esce)',
      keys: ['pannello_uscita', 'pannello uscita', 'chiusura del pannello', 'ritardo chiusura pannello'],
      build(v) { return msPannello(v, 'uscitaMs', (n) => `Il pannello si chiude ${n} ms dopo che il mouse esce`); },
    },
    {
      scrive: ['pannelloDestro.striscia'],
      costo: 1,
      aiuto: 'true | false (il bordo di carta, o linguetta, che sulle app di Filo esce dal bordo destro quando il mouse si avvicina e apre il pannello degli strumenti; spento, non compare nemmeno il cartellino)',
      keys: ['pannello_striscia', 'bordo di carta', 'linguetta', 'la linguetta', 'linguetta a destra', 'carta sul bordo destro', 'pannello striscia', 'striscia sul bordo destro', 'striscia del pannello'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { pannelloDestro: { striscia: b } }, label: `Bordo di carta a destra → ${b ? 'compare' : 'non compare'}` };
      },
    },
    {
      scrive: ['pannelloDestro.cartellino'],
      costo: 1,
      aiuto: 'true | false (il cartellino col filo che la prima volta invita ad aprire il pannello degli strumenti; true lo fa ripartire per tutti i tipi di contenuto, anche se era già acceso, e riaccende il bordo di carta)',
      keys: ['pannello_cartellino', 'cartellino', 'il cartellino', 'cartellino la prima volta', 'cartellino del pannello', 'invito della barra destra'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        // Senza carta il cartellino non esce: chi lo chiede li vuole tutti e due.
        return { partial: { pannelloDestro: b ? { cartellino: true, striscia: true } : { cartellino: false } }, label: `Cartellino del pannello degli strumenti → ${b ? 'torna la prossima volta' : 'non compare più'}` };
      },
    },
    {
      scrive: ['pannelloDestro.sporge'],
      costo: 1,
      aiuto: `pixel ${limitiCarta('sporge')} (quanto sporge dal bordo destro la carta che apre il pannello degli strumenti; di serie 20)`,
      keys: ['pannello_sporge', 'quanto sporge la linguetta', 'quanto sporge', 'sporgenza della linguetta', 'sporgenza del bordo di carta'],
      build(v) { return misuraCarta(v, 'sporge', ' px', (n) => `Il bordo di carta sporge di ${n} px`); },
    },
    {
      scrive: ['pannelloDestro.da'],
      costo: 1,
      aiuto: `percento ${limitiCarta('da')} (a che punto della larghezza della finestra, da sinistra, deve arrivare il mouse perché esca il bordo di carta; di serie 65, più basso compare prima)`,
      keys: ['pannello_da', 'da dove compare la linguetta', 'da dove compare', 'distanza della linguetta', 'da dove esce il bordo di carta'],
      build(v) { return misuraCarta(v, 'da', '%', (n) => `Il bordo di carta compare dal ${n}% della larghezza`); },
    },
    {
      scrive: ['pannelloDestro.bloccato'],
      costo: 1,
      aiuto: 'true | false (il pannello degli strumenti resta aperto e spinge la pagina invece di coprirla)',
      keys: ['pannello_bloccato', 'pannello bloccato', 'blocca il pannello', 'tieni aperto il pannello', 'lucchetto del pannello'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { pannelloDestro: { bloccato: b } }, label: `Pannello degli strumenti → ${b ? 'bloccato aperto' : 'si apre sopra la pagina'}` };
      },
    },
    {
      scrive: ['avvisoSchermoPieno.durataMs'],
      costo: 1,
      aiuto: 'millisecondi 1000-10000 (quanto resta l\'avviso col nome del sito quando una pagina va a schermo intero; non si spegne)',
      keys: ['avviso_schermo_pieno', 'avviso schermo pieno', 'avviso schermo intero', 'avviso a schermo intero',
        'durata avviso schermo intero', 'avviso del sito a schermo intero', 'esc per uscire'],
      build(v) { return msAvvisoSchermoPieno(v); },
    },
    {
      scrive: ['zoomPagina.riquadroMs'],
      costo: 1,
      get aiuto() {
        const [min, max] = global.SN_CONST.ZOOM_PAGINA_LIMITI.riquadroMs;
        return `millisecondi ${cifre(min)}-${cifre(max)} (quanto resta in vista la percentuale dello zoom dopo un cambio coi tasti, la rotella, il pizzico o una richiesta in chat)`;
      },
      keys: ['riquadro_zoom', 'riquadro dello zoom', 'percentuale dello zoom', 'percentuale zoom', 'durata percentuale zoom',
        'durata riquadro zoom', 'badge zoom'],
      build(v) { return msRiquadroZoom(v); },
    },
  ];

  global.SN_PREFERENZE_BORDI = { VOCI };
})(typeof globalThis !== 'undefined' ? globalThis : self);
