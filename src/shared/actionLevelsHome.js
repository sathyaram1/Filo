// Le azioni sulla home e sulla finestra di Filo nel registro delle azioni (actionLevels.js): carte, collegamenti fra le
// app, icone, pannello di destra, comandi della finestra.

(function (global) {
  'use strict';

  if (!global.SN_LIVELLI_COMUNI && typeof require === 'function') require('./actionLevelsComuni.js');
  const { cit, RISCHIO_INVENTATO, costoIndirizzo, restaSulComputer, piatto, cartellaFotoFuori } = global.SN_LIVELLI_COMUNI;

  // Dove va un'icona chiesta a parole: la barra, il suo «Altro…», la fila del tasto destro di un contesto (#1434).
  function doveDellIcona(a) {
    const D = global.SN_DISPOSIZIONE_ICONE;
    const z = D && D.zonaDellAzione ? D.zonaDellAzione(a) : '';
    if (!z) return '';
    const n = D.nomeZona(z);
    return `${n.in} ${n.nome}`;
  }
  const comandoFinestra = (a) => String((a && (a.comando ?? a.command ?? a.cmd)) || '').trim().toLowerCase();

  // Il nome che l'utente vede sulla carta, non l'id che il modello manda.
  // Il pannello di destra a parole: il nome dello strumento lo dice il catalogo, uno sconosciuto l'ha scritto il modello.
  function descriviPannello(a, fatto) {
    const P = global.SN_PANNELLI_APP;
    const op = String((a && a.operazione) || '').trim().toLowerCase();
    const noto = P ? P.nomeDetto(a && a.elemento, (a && a._output && a._output.app) || (a && a.app)) : '';
    const giaCosi = fatto && !!(a && a._output && a._output.giaCosi);
    // La barra delle app della home (#4310): non ha strumenti suoi, si mostra e si nasconde.
    if (((a && a._output && a._output.app) || (a && a.app)) === 'home') {
      const home = { apri: ['Mostrare le app della home', 'Le app della home sono in vista'], chiudi: ['Chiudere le app della home', 'Le app della home sono chiuse'],
        blocca: ['Tenere in vista le app della home', 'Le app della home restano in vista'],
        sblocca: ['Nascondere le app della home', 'Le app della home sono nascoste: tornano andando sul bordo destro'] }[op];
      if (home) return `${home[fatto ? 1 : 0]}${giaCosi ? ', com\'erano già' : ''}`;
    }
    if (giaCosi && op === 'annulla') return 'Nel pannello degli strumenti non c\'è niente da annullare';
    const nome = noto ? `«${noto}»` : (a && a.elemento ? `«${String(a.elemento).slice(0, 60)}»` : 'uno strumento');
    if (giaCosi) return noto ? `${nome}: nel pannello degli strumenti è già così` : 'Il pannello degli strumenti è già così';
    if (op === 'aggiungi') return fatto ? `${nome} ora sta nel pannello degli strumenti` : `Mettere ${nome} nel pannello degli strumenti`;
    if (op === 'togli') return fatto ? `${nome} non sta più nel pannello degli strumenti` : `Togliere ${nome} dal pannello degli strumenti`;
    const frasi = {
      sposta: [`Spostare ${nome} nel pannello degli strumenti`, `${nome} ha cambiato posto nel pannello degli strumenti`],
      riduci: [`Rimpicciolire ${nome} nel pannello degli strumenti`, `${nome} ora è piccolo`],
      ingrandisci: [`Ingrandire ${nome} nel pannello degli strumenti`, `${nome} ora è grande`],
      rimetti: ['Rimettere il pannello degli strumenti com\'era all\'inizio', 'Il pannello degli strumenti è com\'era all\'inizio'],
      annulla: ['Annullare l\'ultima mossa nel pannello degli strumenti', 'Il pannello degli strumenti è com\'era prima'],
      foto: ['Modificare la foto', 'Sto modificando la foto: i passi compaiono lì, e ognuno si annulla'],
      apri: ['Aprire il pannello degli strumenti', 'Il pannello degli strumenti è aperto'],
      chiudi: ['Chiudere il pannello degli strumenti', 'Il pannello degli strumenti è chiuso'],
      blocca: ['Tenere aperto il pannello degli strumenti', 'Il pannello degli strumenti resta aperto e spinge la pagina'],
      sblocca: ['Sbloccare il pannello degli strumenti', 'Il pannello degli strumenti si apre sopra la pagina'],
    }[op] || ['Cambiare il pannello degli strumenti', 'Pannello degli strumenti cambiato'];
    return frasi[fatto ? 1 : 0];
  }

  function descriviCarta(a, fatto) {
    const C = global.SN_CARTE_HOME;
    // Un nome di destra si riconosce solo esatto: «lo scaricamento del file» è una carta di sinistra, non l'Editor.
    const id = C ? C.risolvi(a && a.carta, { esatto: true }) : null;
    const detto = String((a && a.carta) || '').trim();
    // Una chiave («avviso:…») non è un nome da mostrare: la frase resta senza. Un nome non riconosciuto è del modello.
    const def = id ? C.carta(id) || C.tasto(id) || (C.voceSistema && C.voceSistema(id)) : null;
    const nome = def ? [` «${def.titolo}»`] : (detto && !/^[a-z]+:/.test(detto) ? [' ', cit(detto.length > 60 ? `${detto.slice(0, 59)}…` : detto)] : []);
    const op = String((a && (a.operazione ?? a.op)) || '').toLowerCase();
    const frase = (prima, dopo) => (fatto ? piatto([prima, ...nome, dopo]) : [prima, ...nome, dopo]);
    if (op === 'ripristina') return fatto ? 'Carte della home rimesse com\'erano all\'inizio' : 'Rimettere le carte della home com\'erano all\'inizio';
    if (op === 'annulla_ripristino') return fatto ? 'Carte della home rimesse come le aveva disposte l\'utente' : 'Rimettere le carte della home come le aveva disposte l\'utente';
    if (op === 'annulla') return fatto ? 'La home è com\'era prima dell\'ultima mossa' : 'Annullare l\'ultima mossa sulla home';
    if (op === 'ingrandisci' || op === 'riduci') return fatto ? frase('App', op === 'riduci' ? ' rimpicciolita' : ' ingrandita') : frase(op === 'riduci' ? 'Rimpicciolire' : 'Ingrandire', ' nella home');
    // `_output`, com'è finita davvero: nel «+» (`altro`), o fuori dal «+» (`inVista`), e se era un `collegamento`. Il suo
    // nome non si dice: può averlo scelto il sito, e chi rilegge la frase la prende per parole di Filo.
    const esito = (fatto && a && a._output) || {};
    if (esito.collegamento) return `Collegamento ${op === 'togli' ? 'messo nel «+»' : esito.inVista || op !== 'sposta' ? 'rimesso in vista' : 'spostato nella home'}`;
    // Una voce del computer nella griglia (#2781): togliere la nasconde.
    if (def && !C.carta(id) && !C.tasto(id)) {
      if (op === 'togli') return fatto ? frase('Voce', ' nascosta dalla home') : frase('Nascondere la voce', ' dalla home');
      if (op === 'rimetti' || op === 'aggiungi') return fatto ? frase('Voce', ' rimessa nella home') : frase('Rimettere la voce', ' nella home');
      return fatto ? frase('Voce', ' spostata') : frase('Spostare la voce', '');
    }
    // Un tasto della griglia (#2372): togliere lo mette nel «+».
    if (def && C.tasto(id)) {
      if (op === 'togli') return fatto ? frase('Tasto', ' messo nel «+»') : frase('Mettere il tasto', ' nel «+»');
      if (op === 'rimetti' || op === 'aggiungi') return fatto ? frase('Tasto', ' rimesso in vista') : frase('Rimettere in vista il tasto', '');
      return fatto ? frase('Tasto', esito.inVista ? ' rimesso in vista' : ' spostato') : frase('Spostare il tasto', '');
    }
    if (op === 'sposta' && esito.inVista) return frase('Carta', ' rimessa in vista');
    if (op === 'togli' && !id) return fatto ? frase('Carta', ' tolta dalla home') : frase('Togliere la carta', ' dalla home');
    // Da sotto la griglia una carta diventa un'icona; dalla griglia va nel «+».
    const nelPiu = !!def && Array.isArray(esito.altro) && esito.altro.includes(def.titolo);
    if (op === 'togli') return fatto ? frase('Carta', ` tolta dalla home${a._mossaNelPiu ? '' : nelPiu ? ': resta fra tutte le app, nel «+»' : ': ora è un\'icona fra le app'}`) : frase('Togliere la carta', ' dalla home');
    if (op === 'rimetti' || op === 'aggiungi') return fatto ? frase('Carta', ' rimessa nella home') : frase('Rimettere la carta', ' nella home');
    return fatto ? frase('Carta', ' spostata nella home') : frase('Spostare la carta', ' nella home');
  }

  // `_nelPiu`: i nomi delle app che la mossa ha lasciato nel «+» a griglia piena (#2887.1). Li mette chi scrive l'esito per
  // il modello, così passano dal recinto dei testi salvati (azioniPerModello.js). Con `_mossaNelPiu` fra loro c'è quella
  // mossa, che non ha fatto posto a nessuno; nemmeno il ripristino ha un'app sola a cui farlo.
  function conNelPiu(fatta, a) {
    const C = global.SN_CARTE_HOME;
    const frase = C && C.fraseNelPiu && a && Array.isArray(a._nelPiu) ? C.fraseNelPiu(a._nelPiu) : '';
    if (!frase) return fatta;
    const perLei = !a._mossaNelPiu && !['ripristina', 'annulla_ripristino'].includes(String(a.operazione ?? a.op ?? '').toLowerCase());
    return `${String(fatta || '').replace(/\.+\s*$/, '')}. ${perLei ? 'Per farle posto, ' : ''}${frase}`;
  }

  // L'operazione la riconosce src/shared/barraSiti.js; dove non è caricato (una pagina) resta la parola detta.
  function barraSiti() {
    if (!global.SN_BARRA_SITI && typeof require === 'function') { try { require('./barraSiti.js'); } catch (_) {} }
    return global.SN_BARRA_SITI || null;
  }
  function opBarraSiti(a) {
    const B = barraSiti();
    return B ? B.operazione(a) : String((a && (a.operazione ?? a.op)) || '').trim().toLowerCase();
  }
  // Il percorso del programma che la mossa metterebbe nella barra, o ''. Senza il modulo vale il solo `percorso`.
  function programmaDellaBarra(a) {
    const B = barraSiti();
    if (!B) return String((a && a.percorso) || '').trim();
    const m = B.mossaDaChat(a);
    return m.tipo === 'aggiungi' && m.percorso ? m.percorso : '';
  }
  function sitoDellaBarra(a) {
    const B = barraSiti();
    return B && B.sitoDaMettere ? B.sitoDaMettere(a) : '';
  }
  // Il riquadro di un sito che la porta delle uscite ha segnato, o null: l'indirizzo si legge intero.
  function rischioDelSito(a) {
    const link = a && (a._nonCompare || a._exfil) ? sitoDellaBarra(a) : '';
    if (!link) return null;
    const perche = a._exfilReason ? ` che ${a._exfilReason}` : '';
    if (a._nonCompare) {
      return [`Mettere fra le app della home un sito${perche ? `${perche}, scritto` : ' scritto'} a memoria da Filo:\n`, cit(link, true), `\n\n${RISCHIO_INVENTATO}`];
    }
    return [`Mettere fra le app della home un sito il cui indirizzo${a._exfilReason ? ` ${a._exfilReason}` : ' porta tuoi dati'}:\n`, cit(link, true),
      '\n\nPotrebbe inviare tuoi dati a un sito esterno: il sito riceve subito una richiesta. Mettilo solo se l\'hai chiesto tu.'];
  }
  // Il programma si mostra col percorso intero: è quello che partirà al clic.
  function descriviBarraSiti(a, fatto) {
    const op = opBarraSiti(a);
    const corto = (t) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > 80 ? `${x.slice(0, 79)}…` : x; };
    const percorso = programmaDellaBarra(a);
    const detto = a && (a.elemento ?? a.voce);
    // Detto «youtube.com», la riga dice quello: `indirizzo` lo completa il main per la porta delle uscite.
    const completo = a && (a.indirizzo ?? a.url);
    const sito = corto(detto && completo && sitoDellaBarra({ operazione: 'aggiungi', elemento: detto }) === completo ? detto : (completo ?? detto));
    const voce = corto(detto ?? (a && a.indirizzo));
    const frase = (parti) => (fatto ? piatto(parti) : parti);
    if (op === 'elenca') return fatto ? 'Letti i collegamenti della home' : 'Leggere i collegamenti della home';
    // Dell'esito si leggono solo i segni: il nome resta quello detto nella richiesta.
    const B = fatto ? barraSiti() : null;
    const o = (a && a._output) || {};
    const gia = B && B.giaCosi ? B.giaCosi(op, { gia: !!o.gia, nelPiu: !!o.nelPiu, invariata: !!o.invariata }) : '';
    if (gia) {
      const chi = op === 'aggiungi' ? (percorso ? cit(percorso, true) : sito ? cit(sito) : '') : (voce ? cit(voce) : '');
      return frase(chi ? [`${gia} `, chi] : [gia]);
    }
    const messo = a && a._mossaNelPiu ? 'Aggiunto ai collegamenti' : 'Messo fra le app della home';
    if (op === 'aggiungi' && percorso) return frase([fatto ? `${messo} il programma ` : 'Mettere fra le app della home il programma ', cit(percorso, true)]);
    if (op === 'aggiungi') return frase([fatto ? `${messo} ` : 'Mettere fra le app della home ', ...(sito ? [cit(sito)] : ['un sito'])]);
    const chi = voce ? [cit(voce)] : ['un collegamento'];
    if (op === 'togli') return frase([fatto ? 'Tolto dalle app della home ' : 'Togliere dalle app della home ', ...chi]);
    if (op === 'rinomina') return frase([fatto ? 'Rinominato fra le app della home ' : 'Rinominare fra le app della home ', ...chi, ...(a && a.nome ? [' in ', cit(corto(a.nome))] : [])]);
    return frase([fatto ? 'Spostato fra le app della home ' : 'Spostare fra le app della home ', ...chi]);
  }

  const REGISTRY = {
    // ── comandi della finestra / barra di Filo via chat (#419) ────────────────
    // L'agente della home aziona i controlli del browser stesso (schermo intero,
    // riduci a icona, menu Impostazioni/App/Account, home) — la stessa cosa che
    // sa già fare l'assistente di pagina. Costo 1: azionare un controllo
    // della finestra è benigno e completamente reversibile (uno schermo intero si
    // toglie, un menu si richiude). Chiudere la finestra o uscire (#2097) porta via anche la chat che l'ha chiesto:
    // costo 2, così lo conferma l'utente. L'Aiuto accanto alla pagina quei due non li ha.
    COMANDO_FINESTRA: {
      costo: (a) => (['close', 'quit'].includes(comandoFinestra(a)) ? 2 : 1),
      describe: (a) => {
        const cmd = comandoFinestra(a);
        const labels = {
          maximize: 'Ingrandire la finestra di Filo',
          restore: 'Riportare la finestra di Filo alla misura di prima',
          normal_window: 'Aprire una finestra normale di Filo',
          close: 'Chiudere questa finestra di Filo, con le sue schede',
          quit: 'Uscire da Filo e chiudere tutte le sue finestre',
          download_pause: 'Mettere in pausa uno scaricamento',
          download_resume: 'Riprendere uno scaricamento',
          download_cancel: 'Annullare uno scaricamento',
          download_link: 'Copiare il collegamento di uno scaricamento',
          download_status: 'Guardare a che punto sono gli scaricamenti',
          fullscreen: 'Mettere o togliere lo schermo intero',
          minimize: 'Ridurre a icona la finestra di Filo',
          home: 'Aprire la home di Filo',
          settings: 'Aprire il menu Impostazioni',
          account: 'Aprire il menu Account',
          aiuto: 'Aprire l\'Aiuto sulla scheda davanti',
          sidebar: 'Aprire la barra laterale',
          sidebar_close: 'Chiudere la barra laterale',
          tastiera: 'Aprire la tastiera su schermo',
          tastiera_chiudi: 'Chiudere la tastiera su schermo',
          sidebar_lock: 'Tenere aperta la barra laterale accanto alla pagina',
          sidebar_unlock: 'Sbloccare la barra laterale',
          sidebar_all: 'Mostrare tutte le voci della barra laterale',
          sidebar_tag: 'Far rivedere il cartellino della barra laterale',
        };
        return labels[cmd] || 'Azionare un comando della finestra di Filo';
      },
      // Con più scaricamenti vale l'ultimo partito: Filo lo dice, senza il nome del file, che è del sito.
      describeDone: (a) => {
        const base = global.SN_ACTION_LEVELS.describe(a);
        const fra = Number(a && a._output && a._output.fra) || 0;
        return fra > 1 ? `${base}: l'ultimo partito dei ${fra} possibili` : base;
      },
    },
    // #870 — le carte della home, come le dispone l'utente trascinandole. Costo 1: ogni mossa si annulla con
    // quella opposta, e una carta tolta resta in «altro», da cui si rimette.
    CARTA_HOME: {
      costo: 1,
      describe: (a) => descriviCarta(a, false),
      describeDone: (a) => conNelPiu(descriviCarta(a, true), a),
    },
    // #1803, #2711 — i collegamenti fra le app della home. Un sito si toglie con un gesto: costo 1. Un programma messo dalla
    // chat parte poi a un clic: costo 3, così lo conferma chi l'ha chiesto e mai solo un testo letto in una pagina.
    // Un sito messo dalla chat si sente chiedere subito l'icona: il suo indirizzo pesa come in SALVA_PER_DOPO.
    BARRA_SITI: {
      costo: (a) => {
        if (opBarraSiti(a) === 'elenca') return 0;
        if (programmaDellaBarra(a)) return 3;
        return sitoDellaBarra(a) ? costoIndirizzo(a, 1) : 1;
      },
      uscita: (a) => { const url = sitoDellaBarra(a); return restaSulComputer(url) ? '' : url; },
      describe: (a) => rischioDelSito(a) || descriviBarraSiti(a, false),
      describeDone: (a) => conNelPiu(descriviBarraSiti(a, true), a),
    },
    // ── la disposizione delle icone a parole (#871) ──────────────────────────
    // Costo 1: è lo stesso trascinamento che l'utente fa col mouse, e si disfa allo stesso modo.
    SPOSTA_ICONA: {
      costo: 1,
      describe: (a) => {
        const D = global.SN_DISPOSIZIONE_ICONE;
        const id = String((a && (a.icona ?? a.id)) || '').trim();
        // Un nome che Filo non conosce l'ha scritto il modello: nel riquadro.
        const nome = D && D.esiste(id) ? `«${D.nome(id)}»` : (id ? cit(id) : 'un\'icona');
        const b = D ? D.bloccoDellAzione(a) : null;
        if (b !== null) return [b ? 'Bloccare ' : 'Sbloccare ', nome, ' nel tasto destro'];
        const d = doveDellIcona(a);
        return ['Spostare ', nome, d ? ` ${d}` : ''];
      },
      describeDone: (a) => {
        const D = global.SN_DISPOSIZIONE_ICONE;
        const id = String((a && (a.icona ?? a.id)) || '').trim();
        const nome = D && D.esiste(id) ? D.nome(id) : id;
        const b = D ? D.bloccoDellAzione(a) : null;
        if (b !== null) return b ? `«${nome}» resta dov'è: l'uso non la sposta più` : `«${nome}» torna a spostarsi con l'uso`;
        return `«${nome}» ora sta ${doveDellIcona(a) || 'al suo nuovo posto'}`;
      },
    },
    // ── il pannello di destra delle app di Filo a parole (#1433) ──────────────
    // Costo 1: è quello che l'utente fa col mouse (aprirlo, bloccarlo, trascinarci dentro o fuori uno strumento), e si
    // disfa allo stesso modo.
    PANNELLO_APP: {
      costo: 1,
      describe: (a) => descriviPannello(a, false),
      describeDone: (a) => descriviPannello(a, true),
    },
    // Le immagini del giro restano sul computer: costo 1, 2 se la cartella sta fuori da quella personale (#3498).
    CAROSELLO: {
      costo: (a) => (cartellaFotoFuori(a) ? 2 : 1),
      describe: (a) => {
        if (a && a.spegni === true) return 'Fermare il carosello dello sfondo';
        const fuori = cartellaFotoFuori(a);
        const c = String((a && (a._cartella || a.cartella)) || '').trim();
        const dove = c ? [' con le foto della cartella ', cit(c, true)] : [];
        return [a && a.aggiungi === true ? 'Aggiungere immagini al carosello dello sfondo' : 'Far girare le immagini sullo sfondo della home', ...dove,
          ...(fuori ? [`\nPerché te lo chiedo: ${fuori}`] : [])];
      },
    },
  };

  global.SN_LIVELLI_HOME = { REGISTRY };
})(typeof globalThis !== 'undefined' ? globalThis : self);
