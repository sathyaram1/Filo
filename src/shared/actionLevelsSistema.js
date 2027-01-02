// Le azioni sul computer nel registro delle azioni (actionLevels.js): volume, Bluetooth, Wi-Fi, blocco, desktop,
// registrazione, e ciò che Filo guarda o fa in altre finestre.

(function (global) {
  'use strict';

  if (!global.SN_LIVELLI_COMUNI && typeof require === 'function') require('./actionLevelsComuni.js');
  const { cit, alPercento } = global.SN_LIVELLI_COMUNI;

  const letturaDetta = (quale) => {
    if (!global.SN_SISTEMA && typeof require === 'function') require('./sistema.js');
    return global.SN_SISTEMA.FRASI_LETTO[quale];
  };
  // #781 — USA_COMPUTER: costo e riquadro stanno in riquadroAltraApp.js.
  const riquadroAltraApp = () => {
    if (!global.SN_RIQUADRO_ALTRA_APP && typeof require === 'function') require('./riquadroAltraApp.js');
    return global.SN_RIQUADRO_ALTRA_APP;
  };
  const altraApp = (a) => riquadroAltraApp().altraApp(a);
  const costoAltraApp = (a) => riquadroAltraApp().costo(a);
  const descriviAltraApp = (a) => riquadroAltraApp().descrivi(a);
  const descriviAltraAppFatto = (a) => riquadroAltraApp().descriviFatto(a);

  // L'ora la sceglie il modello: il sì si dà vedendola.
  const fraMinuti = (a, dici, altrimenti) => {
    const minuti = Math.round(Number(a && a.minuti)) || 0;
    if (!(minuti > 0)) return altrimenti;
    if (!global.SN_RIAVVIO_PC && typeof require === 'function') require('./riavvioPc.js');
    const ora = Date.now();
    return dici(global.SN_RIAVVIO_PC, ora + minuti * 60000, ora);
  };
  const nonPrimaDelle = (a) => fraMinuti(a, (R, ms, ora) => `${R.quandoDetto(ms, ora)} o dopo`, 'più tardi');
  const fermoFinoA = (a) => fraMinuti(a, (R, ms, ora) => ` ${R.finoA(ms, ora)}`, '');

  const REGISTRY = {
    VEDI_SCHERMO: {
      // #778 — guardare una finestra non cambia niente: costo 0. Leggere fuori da Filo è un fatto di privacy, quindi
      // la prima lettura di ogni finestra esterna (o di una pagina delicata in Filo) in una richiesta la concede
      // l'utente a ogni livello; le letture dopo della stessa finestra partono da sole. `_finestra` e `_approvata` li
      // scrive il main (src/main/services/schermo.js), mai il modello.
      costo: 0,
      consenso: (a) => {
        const f = a && a._finestra;
        if (f && ((f.filo === true && !f.delicata) || a._approvata === true)) return '';
        return f && f.delicata
          ? 'Te lo chiedo perché in quella scheda c\'è una pagina delicata.'
          : 'Te lo chiedo la prima volta che guardo una finestra fuori da Filo, a ogni tua richiesta.';
      },
      describe: (a) => {
        const f = (a && a._finestra) || {};
        // Il nome è il titolo che sceglie chi ha aperto la finestra (per una scheda, il sito): sta nel riquadro.
        const nome = String(f.nome || (a && a.finestra) || '').trim();
        let quale = nome ? ['la finestra ', cit(nome)] : ['una finestra'];
        if (f.tipo === 'schermo') quale = nome ? [cit(nome)] : ['lo schermo'];
        else if (f.tipo === 'selettore') quale = ['una finestra o lo schermo, che scegli tu nel selettore del sistema'];
        else if (f.filo) quale = nome ? ['la finestra di Filo ', cit(nome)] : ['una finestra di Filo'];
        return ['Filo vuole guardare ', ...quale, typeof quale[quale.length - 1] === 'string' ? '.' : '',
          '\n\nNe cattura l\'immagine e la fa leggere al modello che descrive le immagini, '
          + 'insieme alla tua domanda. Non clicca, non scrive e non salva l\'immagine.'];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const nome = String(o.finestra || (a && a._finestra && a._finestra.nome) || '').trim();
        if (Array.isArray(o.elenco) && !o.testo) return 'Ho guardato quali finestre sono aperte';
        if (!nome) return 'Ho guardato lo schermo';
        return o.tipo === 'schermo' ? `Ho guardato «${nome}»` : `Ho guardato la finestra «${nome}»`;
      },
    },
    // #781 — un gesto alla volta in un'altra applicazione: il costo è il livello di targetClassify sul controllo risolto
    // (un acquisto vale 4); il pavimento lo ferma il main prima di arrivare qui.
    USA_COMPUTER: {
      costo: (a) => costoAltraApp(a),
      // #1007 — un'applicazione mai usata chiede la prima volta, anche per un gesto che da solo partirebbe.
      consenso: (a) => (altraApp(a) && altraApp(a).primaVolta ? 'Te lo chiedo perché Filo non ha ancora usato questa applicazione.' : ''),
      ignota: (a) => riquadroAltraApp().ignota(a),
      fatti: (a) => riquadroAltraApp().fatti(a),
      destinatari: (a) => altraApp(a) && altraApp(a).destinatari,
      // Quello che Filo scrive in un'altra applicazione lo riceve lei: passa dalla porta delle uscite (§ 8).
      uscita: (a) => (altraApp(a) && altraApp(a).gesto === 'scrivi' ? String((a && a.testo) ?? '') : ''),
      describe: descriviAltraApp,
      describeDone: descriviAltraAppFatto,
    },
    // ── volume, Bluetooth e Wi-Fi del computer (#874) ───────────────────────
    // Spegnere o staccare quello che sta servendo (le cuffie, la tastiera, la rete della chat stessa) è 2; il resto
    // 1, e 1 anche ciò che è già com'è chiesto (`gia`: niente cade). Il costo legge `_richiestaSistema`, che il main scrive sempre prima del cancello con la stessa funzione che
    // poi esegue (src/main/services/comandiSistema.js): quello che si conferma è quello che parte.
    VOLUME: {
      costo: 1,
      describe: (a) => {
        const r = (a && a._richiestaSistema) || {};
        if (r.elenca) return 'Guardare le uscite audio e chi suona';
        // #2406 — di un programma o di una scheda sola: il computer resta com'è.
        const di = r.programma ? [' di ', cit(r.programma)] : [' del computer'];
        const chi = r.programma ? cit(r.programma) : 'il computer';
        const parti = [];
        if (r.uscita) parti.push(['Portare l\'audio', ...di, ' su ', cit(r.uscita)]);
        if (r.predefinita) parti.push(['Riportare l\'audio', ...di, ' sull\'uscita del computer']);
        if (r.microfono) parti.push(['Usare il microfono ', cit(r.microfono)]);
        if (r.livello != null) parti.push(['Portare il volume', ...di, ` ${alPercento(r.livello)}`]);
        else if (r.passo != null) parti.push([`${r.passo > 0 ? 'Alzare' : 'Abbassare'} il volume`, ...di]);
        if (r.muto === true) parti.push(['Mettere muto ', chi]);
        if (r.muto === false) parti.push(['Togliere il muto ', ...(r.programma ? ['a ', chi] : ['al computer'])]);
        if (!parti.length) return 'Cambiare il volume del computer';
        const frase = parti.flatMap((p, i) => (i ? ['\n', ...p] : p));
        return frase.every((x) => typeof x === 'string') ? frase.join('') : frase;
      },
    },
    LEGGI_COMPUTER: {
      costo: 0,
      describe: (a) => ({
        batteria: 'Leggere la batteria', rete: 'Leggere la rete del computer', bluetooth: 'Leggere il Bluetooth del computer', settimana: 'Leggere l’uso della settimana',
      }[String((a && a.cosa) || '').toLowerCase()] || 'Leggere lo stato del computer'),
    },
    // #4268 — toccare il computer chiede il sì col testo del piano davanti; togliere dal piano, fermare e rimettere no.
    SALUTE_COMPUTER: {
      costo: (a) => ({ guarda: 0, stato: 0, spazio: 0, trovati: 0, leggi_tutto: 0, sistema: 2 }[String((a && a.operazione) || '')] ?? 1),
      consenso: (a) => (String((a && a.operazione) || '') === 'sistema' ? 'Te lo chiedo sempre, col piano davanti.' : ''),
      describe: (a) => {
        const op = String((a && a.operazione) || '');
        const nome = cit((a && (a.nome || a.gruppo)) || 'qualcosa');
        if (op === 'sistema') return a._piano && a._piano.testo ? ['Sistemare il computer:\n', cit(a._piano.testo)] : 'Sistemare il computer come dice la proposta';
        if (op === 'lascia') return ['Non toccare ', nome, ' quando sistemo il computer'];
        if (op === 'riammetti') return ['Rimettere nel piano ', nome];
        if (op === 'rimetti') return a.nome || a.gruppo ? ['Rimettere al suo posto ', nome] : 'Rimettere tutto quello che ho tolto dal computer';
        return { spazio: 'Guardare chi ha preso spazio sul disco', trovati: 'Rileggere cosa ho trovato nel computer', leggi_tutto: 'Leggere tutto il disco', rimanda:'Riproporre più tardi di sistemare il computer', guarda: 'Guardare come sta il computer', stato: 'Leggere cosa ho sistemato nel computer', ferma: 'Fermare la sistemazione del computer', annulla: 'Rimettere il computer com\'era', no: 'Lasciare il computer com\'è' }[op] || 'La salute del computer';
      },
      describeDone: (a) => ({
        spazio: 'Guardo chi ha preso spazio', trovati: 'Riletto cosa ho trovato', leggi_tutto: 'Leggo tutto il disco', guarda: 'Guardato il computer', stato: 'Riletto cosa ho sistemato', lascia: 'Piano aggiornato', riammetti: 'Piano aggiornato', rimanda: 'Te lo ripropongo più tardi', sistema: 'Sistemo il computer', ferma: 'Mi fermo', annulla: 'Computer rimesso com\'era', rimetti: 'Rimesso al suo posto', no: 'Computer lasciato com\'è',
      }[String((a && a.operazione) || '')] || 'La salute del computer'),
    },
    // #4308 — «riavvia» prepara solo l'elenco nella home: il sì è un clic lì. «quando» invece riavvia senza un altro sì.
    RIAVVIO_PC: {
      costo: (a) => ({ perche: 0, quando: 2 }[String((a && a.operazione) || '')] ?? 1),
      describe: (a) => ({
        riavvia: 'Preparare il riavvio del PC', quando: `Riavviare il PC ${nonPrimaDelle(a)}, quando è libero`, ricorda: 'Riproporti più tardi il riavvio del PC', annulla: `Non riavviare il PC${fermoFinoA(a)}`, riprendi: 'Tornare a riavviare il PC da solo', perche: 'Guardare se il PC aspetta un riavvio',
      }[String((a && a.operazione) || '')] || 'Il riavvio del PC'),
      describeDone: (a) => ({
        riavvia: 'Riavvio pronto nella home', lascia: 'Elenco del riavvio chiuso, il riavvio da solo resta com\'era', quando: 'Riavvio il PC quando è libero', ricorda: 'Te lo ripropongo più tardi', annulla: `Non riavvio il PC${fermoFinoA(a)}`, riprendi: 'Torno a riavviare il PC quando serve', perche: 'Guardato se il PC aspetta un riavvio',
      }[String((a && a.operazione) || '')] || 'Il riavvio del PC'),
    },
    BLUETOOTH: {
      costo: (a) => {
        const r = a && a._richiestaSistema;
        if (!r || r.errore) return 2;
        // Dimenticato, torna solo riabbinandolo col dispositivo in mano (#2096). I preferiti sono solo un ordine.
        if (r.dimentica) return 3;
        // #2396 — un dispositivo abbinato entra nel computer: una tastiera di un altro scriverebbe al posto dell'utente.
        if (r.abbina) return 3;
        if (r.cerca) return 1;
        // Il nome nel riquadro è solo un'etichetta di Filo (#2395): il sistema non lo vede.
        if (r.preferito != null || r.rinomina != null) return 1;
        // #2398 — una scelta di Filo all'accensione, annullabile dal filo come ogni impostazione.
        if (r.accensione !== undefined) return 1;
        if (r.gia === true) return 1;
        return r.acceso === false || (r.nome && r.collega === false) ? 2 : 1;
      },
      describe: (a) => {
        const r = (a && a._richiestaSistema) || {};
        const nome = (a && a._nomeSistema) || r.nome;
        if (r.elenca) return 'Leggere i dispositivi Bluetooth abbinati';
        if (r.cerca) return 'Cercare i dispositivi Bluetooth nuovi in vista';
        if (r.nome && r.abbina) {
          const chi = a && a._nomeMostrato ? `${a._nomeMostrato} (${nome})` : nome;
          return ['Abbinare e collegare col Bluetooth ', cit(chi), '\n\nUn dispositivo abbinato si collega da solo quando è vicino: abbina solo quelli che riconosci.'];
        }
        if (r.nome && r.rinomina != null) return r.rinomina ? ['Chiamare ', cit(nome), ' ', cit(r.rinomina), ' nella home'] : ['Ridare a ', cit(nome), ' il nome scelto da Filo'];
        if (r.nome && r.dimentica) {
          // Il nome della riga della home distingue due omonimi; il vero accanto (#2395 r4).
          const chi = a && a._nomeMostrato ? `${a._nomeMostrato} (${nome})` : nome;
          return ['Dimenticare il dispositivo Bluetooth ', cit(chi), '\n\nPer usarlo di nuovo andrà riabbinato, col dispositivo pronto ad abbinarsi.'];
        }
        if (r.nome && r.preferito != null) return r.preferito ? ['Mettere fra i preferiti ', cit(nome)] : ['Togliere dai preferiti ', cit(nome)];
        if (r.nome && r.accensione !== undefined) return ['Quando si accende ', cit(nome), `: ${global.SN_CONST.ACCESI_DETTI[r.accensione] || 'come per gli altri dispositivi'}`];
        if (r.nome && r.collega === false) {
          return ['Scollegare dal Bluetooth ', cit(a && a._nomeMostrato ? `${a._nomeMostrato} (${nome})` : nome), '\n\nSe è una tastiera, un mouse o le cuffie che stai usando, smette di funzionare finché non lo ricolleghi.'];
        }
        // Il nome del dispositivo lo sceglie chi l'ha fatto, o il modello: nel riquadro.
        if (r.nome) return ['Collegare col Bluetooth ', cit(nome)];
        if (r.acceso === true) return 'Accendere il Bluetooth';
        if (r.acceso === false) {
          return 'Spegnere il Bluetooth.\n\nCuffie, casse, tastiere e mouse Bluetooth si scollegano finché non lo riaccendi, dal tasto nella home o chiedendolo a Filo.';
        }
        return 'Cambiare il Bluetooth del computer';
      },
      // Dopo una conferma: quello che è successo, senza i rischi che il popup ha già spiegato.
      describeDone: (a) => {
        const r = (a && a._richiestaSistema) || {};
        const nome = (a && a._nomeSistema) || r.nome;
        if (r.nome && r.dimentica) return `Dimenticato «${nome}»`;
        if (r.nome && r.abbina) return `Abbinato «${nome}»`;
        if (r.cerca) return letturaDetta('cerca');
        if (r.elenca) return letturaDetta('bluetooth');
        if (r.nome && r.preferito != null) return r.preferito ? `«${nome}» fra i preferiti` : `«${nome}» tolto dai preferiti`;
        if (r.nome && r.rinomina != null) return r.rinomina ? `«${nome}» ora si chiama «${r.rinomina}»` : `«${nome}» col nome scelto da Filo`;
        if (r.nome && r.accensione !== undefined) return `Quando si accende «${nome}»: ${global.SN_CONST.ACCESI_DETTI[r.accensione] || 'come per gli altri dispositivi'}`;
        if (r.nome) return r.collega === false ? `Scollegato «${nome}» dal Bluetooth` : `Collegato «${nome}» col Bluetooth`;
        return r.acceso === false ? 'Bluetooth spento' : r.acceso === true ? 'Bluetooth acceso' : 'Bluetooth cambiato';
      },
    },
    WIFI: {
      costo: (a) => {
        const r = a && a._richiestaSistema;
        if (!r || r.errore) return 2;
        // Dimenticata, ci si ricollega solo con la password (#2096).
        if (r.dimentica) return 3;
        // #2400 — il nome nella home è solo un'etichetta di Filo: il sistema non lo vede.
        if (r.rinomina != null || r.evita != null) return 1;
        if (r.cancellaStorico) return 2;
        if (r.gia === true) return 1;
        return r.acceso === false || !!r.nome ? 2 : 1;
      },
      describe: (a) => {
        const r = (a && a._richiestaSistema) || {};
        const nome = (a && a._nomeSistema) || r.nome;
        const chi = a && a._nomeMostrato ? `${a._nomeMostrato} (${nome})` : nome;
        if (r.elenca) return 'Leggere le reti Wi-Fi conosciute e quelle in vista';
        if (r.nome && r.rinomina != null) return r.rinomina ? ['Chiamare ', cit(nome), ' ', cit(r.rinomina), ' nella home'] : ['Ridare a ', cit(nome), ' il nome scelto da Filo'];
        if (r.nome && r.dimentica) {
          return ['Dimenticare la rete Wi-Fi ', cit(chi), '\n\nPer ricollegarsi servirà di nuovo la password. Si cancella anche lo storico di come va.'];
        }
        if (r.cancellaStorico) return r.nome ? ['Cancellare lo storico di come va la rete ', cit(chi)] : 'Cancellare lo storico di come vanno tutte le reti Wi-Fi';
        if (r.nome && r.evita != null) return r.evita ? ['Non passare mai da solo alla rete ', cit(chi)] : ['Poter passare da solo alla rete ', cit(chi)];
        if (r.nome) {
          return ['Collegare il computer alla rete Wi-Fi ', cit(chi), '\n\nPer qualche secondo la connessione di adesso cade: scaricamenti e chiamate in corso possono interrompersi.'];
        }
        if (r.acceso === true) return 'Accendere il Wi-Fi';
        if (r.acceso === false) {
          return 'Spegnere il Wi-Fi.\n\nSenza un cavo il computer resta senza rete, e a parole non potrai riaccenderlo: senza rete Filo non ti sente. Si riaccende dal tasto nella home o dal sistema.';
        }
        return 'Cambiare il Wi-Fi del computer';
      },
      describeDone: (a) => {
        const r = (a && a._richiestaSistema) || {};
        const nome = (a && a._nomeSistema) || r.nome;
        if (r.elenca) return letturaDetta('wifi');
        if (r.nome && r.dimentica) return `Dimenticata la rete Wi-Fi «${nome}»`;
        if (r.cancellaStorico) return r.nome ? `Cancellato lo storico di «${nome}»` : 'Cancellato lo storico delle reti Wi-Fi';
        if (r.nome && r.evita != null) return r.evita ? `Filo non passa più da solo a «${nome}»` : `Filo può di nuovo passare da solo a «${nome}»`;
        if (r.nome && r.rinomina != null) return r.rinomina ? `«${nome}» ora si chiama «${r.rinomina}»` : `«${nome}» col nome scelto da Filo`;
        if (r.nome) return `Collegato il computer alla rete Wi-Fi «${nome}»`;
        return r.acceso === false ? 'Wi-Fi spento' : r.acceso === true ? 'Wi-Fi acceso' : 'Wi-Fi cambiato';
      },
    },
    // #2407 — modalità e luminosità si rimettono e una scheda sospesa si ricarica (con del testo scritto dentro non si sospende): 1.
    // Chiudere un programma è 2: il lavoro dentro non è di Filo, e non tutti chiedono se salvarlo.
    BATTERIA: {
      costo: (a) => {
        const r = a && a._richiestaSistema;
        return !r || r.errore || r.chiudi ? 2 : 1;
      },
      describe: (a) => {
        const r = (a && a._richiestaSistema) || {};
        const nome = (a && a._nomeSistema) || r.nome || '';
        if (r.modalita) return `Mettere la batteria in modalità ${global.SN_BATTERIA.nomeModalita(r.modalita).toLowerCase()}`;
        if (r.luminosita != null) return `Cambiare la luminosità dello schermo${typeof r.luminosita === 'number' ? `: ${r.luminosita}%` : ''}`;
        if (r.chiudi) return ['Chiudere il programma ', cit(nome), '\n\nSe lì dentro hai qualcosa di non salvato, salvalo prima: non tutti i programmi lo chiedono.'];
        if (r.sospendi) return ['Sospendere la scheda ', cit(nome)];
        return 'Leggere quanto dura la batteria e cosa la consuma';
      },
      describeDone: (a) => {
        const r = (a && a._richiestaSistema) || {};
        const nome = (a && a._nomeSistema) || r.nome || '';
        if (r.modalita) return `Batteria in modalità ${global.SN_BATTERIA.nomeModalita(r.modalita).toLowerCase()}`;
        if (r.luminosita != null) return a && a._output && a._output.luminosita != null ? `Luminosità dello schermo al ${a._output.luminosita}%` : 'Luminosità dello schermo cambiata';
        if (r.chiudi) return a && a._output && a._output.chiuso === false ? `Chiesto a «${nome}» di chiudersi` : `Chiuso «${nome}»`;
        if (r.sospendi) return `Sospesa la scheda «${nome}»`;
        return 'Letti durata e consumi della batteria';
      },
    },
    // Costo 1 (#2377): subito, senza domanda; un blocco non voluto costa solo la password.
    BLOCCA_PC: {
      costo: 1,
      describe: () => 'Bloccare il computer',
    },
    // Costo 1 (#2871, #4487): su Windows apre una pagina del sistema, dove sceglie l'utente; su Mac e Linux cambia
    // subito, e «rimetti» ridà il programma di prima. Chiedere chi apre cosa non costa.
    PROGRAMMA_PREDEFINITO: {
      costo: (a) => (a && a.operazione === 'stato' ? 0 : 1),
      describe: (a) => {
        const op = (a && a.operazione) || '';
        if (op === 'stato') return 'Leggere chi apre i file col doppio clic';
        const T = global.SN_TIPI_DI_FILE;
        const quali = (Array.isArray(a && a.famiglie) ? a.famiglie : []).map((id) => T && T.riga(id)).filter(Boolean).map((r) => r.plurale).join(', ') || 'i file';
        return op === 'rimetti' ? `Ridare ${quali} al programma di prima` : `Aprire ${quali} con Filo col doppio clic`;
      },
    },
    // Costo 1 (#2373): la conferma è la scelta dello schermo, che fa sempre l'utente prima che parta qualunque traccia;
    // poi l'indicatore si vede, i file restano sul computer e «Scarta» li toglie. Fermarla non costa: si decide dopo.
    REGISTRA_SCHERMO: {
      costo: (a) => (a && a.ferma === true ? 0 : 1),
      describe: (a) => (a && a.ferma === true ? 'Fermare la registrazione dello schermo' : 'Registrare schermo, microfono e telecamera'),
    },
    // ── icone del desktop del computer (#1621) ───────────────────────────────
    // Costo 1: ogni riordino è un cambio del filo, e l'annullo rimette ogni icona dov'era.
    ORDINA_DESKTOP: {
      costo: 1,
      describe: (a) => {
        const come = new Map([['nome', 'in ordine alfabetico'], ['tipo', 'per tipo'], ['data', 'per data'], ['dimensione', 'per dimensione']]);
        return `Mettere le icone del desktop ${come.get(String((a && a.ordine) || 'nome').trim().toLowerCase()) || 'in ordine'}`;
      },
    },
  };

  global.SN_LIVELLI_SISTEMA = { REGISTRY };
})(typeof globalThis !== 'undefined' ? globalThis : self);
