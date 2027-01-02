// Il canale «(Sistema: …)» dell'Aiuto e le buste che lo accompagnano: turno automatico, ricerca web, documenti trovati,
// origine delle immagini, allegati (#3520). È il solo punto che compone quel canale: sentinella in contenutoEsterno.test.
// Una parte di SN_CONST.PROMPTS: la compone prompts.js.

(function (global) {
  'use strict';
  const P = global.SN_PROMPTS_PARTI || (global.SN_PROMPTS_PARTI = {});

  P.aiutoTurno = ({ PROMPTS, esterno }) => {
  return {
    // #593 — la busta dei risultati di una ricerca web.
    //
    // Titolo, indirizzo e riassunto di un risultato li scrive chi possiede
    // quella pagina, e comparire fra i primi risultati per una query non è
    // difficile. Prima questi tre campi venivano impastati in una frase e
    // rimandati al modello dentro «(Sistema: …)», cioè col timbro di Filo: chi
    // controllava una pagina fra i risultati parlava all'agente con l'autorità
    // del canale fidato, e senza bisogno di nessuna chiave (il ripiego di
    // ricerca è pubblico).
    //
    // La compongono in due — il main per il messaggio che parte, la sidebar per
    // la propria cronologia, che tornerà al modello nei turni dopo — e per
    // questo la funzione è UNA: la cronologia è proprio il posto dove un testo
    // avvelenato resterebbe per tutta la sessione.
    //
    // Anche la query sta dentro la busta: la scrive il modello, ma spesso
    // ricopiando qualcosa che ha letto sulla pagina.
    ricercaWebImbustata: ({ query = '', provider = '', results = [] } = {}) => {
      // Ogni campo è UNA riga, e ci resta: titolo, indirizzo e riassunto li
      // scrive il proprietario della pagina trovata, e un a capo dentro un
      // riassunto serve solo a far sembrare una riga di dati l'inizio di
      // qualcos'altro. La recinzione la tiene la marcatura, ma la lista deve
      // restare leggibile come lista.
      const riga = (v) => esterno().neutralizza(v, { unaRiga: true });
      const righe = [
        `Richiesta di ricerca: "${riga(query)}"`,
        `Motore: ${riga(provider) || 'non dichiarato'}`,
        '',
      ];
      for (let i = 0; i < results.length; i++) {
        const r = results[i] || {};
        righe.push(`${i + 1}. ${riga(r.title) || '(senza titolo)'}`);
        righe.push(`   ${riga(r.url) || '(senza indirizzo)'}`);
        if (r.snippet) righe.push(`   ${riga(r.snippet)}`);
      }
      return esterno().imbusta({
        tipo: 'RICERCA_WEB',
        testo: righe.join('\n'),
        conIntestazione: true,
      });
    },

    // Una ricerca fallita non è una ricerca senza risultati: la chat e l'Aiuto lo dicono al modello con queste parole. Il
    // motivo può essere il corpo della risposta di un servizio: passa dalla pulizia del canale di sistema.
    ricercaWebNonRiuscita: (motivo) => {
      const perche = esterno().perCanaleSistema(motivo || '');
      return `non riuscita${perche ? ` (${perche})` : ''}. Non vuol dire che non ci siano risultati: di' all'utente in una riga, con parole semplici, che la ricerca non è riuscita e perché; se rispondi con quello che sai già, di' che non l'hai verificato sul web`;
    },

    // #593 — la busta di un elemento della pagina nominato da una nota di
    // sistema. L'etichetta la scrive il sito, il selettore lo propone il
    // modello leggendo il sito: nessuno dei due è una frase di Filo, quindi
    // nessuno dei due sta nel canale «(Sistema: …)».
    elementoPaginaImbustato: ({ etichetta = '', selettore = '' } = {}) =>
      esterno().imbustaCampi({
        tipo: 'ELEMENTO_PAGINA',
        // Un elemento senza nome e senza selettore capita (un nodo sparito fra
        // un turno e l'altro): la busta si apre lo stesso, o la nota rimanda a
        // qualcosa che non c'è.
        campi: { Etichetta: etichetta || '(senza nome)', Selettore: selettore || '(ignoto)' },
      }),

    // #593 — IL TURNO AUTOMATICO DELL'AGENTE AIUTO, COMPOSTO IN UN POSTO SOLO.
    //
    // Dopo un'azione (un click dell'utente, una ricerca web, un comando
    // eseguito) l'agente riparte da solo, e il turno che gli arriva ha due
    // parti che non vanno confuse:
    //
    //   • LA NOTA DI FILO, che arriva come «(Sistema: …)». Le istruzioni
    //     dicono al modello che quello è il canale di Filo, quindi ci passa
    //     solo testo che nasce dentro Filo. `perCanaleSistema` lo riduce a una
    //     riga e gli toglie qualunque marcatura: non è la difesa principale —
    //     quella è non metterci dentro roba di fuori — ma è quella che regge
    //     se domani qualcuno scrive una nota nuova interpolandoci qualcosa.
    //
    //   • LE BUSTE, cioè quello che viene da fuori: i risultati di una ricerca
    //     web, l'etichetta di un elemento della pagina. Prima stavano dentro
    //     la nota, e chi controllava una pagina fra i primi risultati parlava
    //     all'agente col timbro di Filo.
    //
    // Lo stesso testo serve in due punti: il main lo mette nel messaggio che
    // parte, la sidebar lo mette nella propria cronologia, che tornerà al
    // modello nei turni dopo. Cambia solo la coda. Perciò si compone qui: due
    // composizioni a mano divergerebbero in silenzio, e la cronologia è
    // proprio il posto dove un testo avvelenato resterebbe per tutta la
    // sessione.
    // #593 — la busta di una scheda: titolo e indirizzo li scrive il sito.
    schedaImbustata: ({ titolo = '', url = '' } = {}) =>
      esterno().imbustaCampi({
        tipo: 'DATI_PAGINA',
        campi: { 'Titolo della scheda': titolo || '(senza titolo)', Indirizzo: url || '(ignoto)' },
      }),

    // #711 — l'esito delle etichette di origine delle immagini che l'utente ha davanti
    // quando chiede all'Aiuto. Il payload può scriverlo chiunque parli al canale: dei
    // numeri si tengono solo i numeri, e le frasi (nomi scritti da chi ha fatto il file) viaggiano imbustate.
    // #946 — gli esiti delle immagini allegate in messaggi precedenti della chat della Home: le etichette stanno nei
    // byte del file, non nei pixel che tornano al modello (#1166). I blocchi li ha composti il main, con le frasi del file già imbustate.
    origineGiaLettaInChat: (blocchi) => {
      const lista = (Array.isArray(blocchi) ? blocchi : []).filter((b) => typeof b === 'string' && b);
      if (!lista.length) return '';
      const testa = `(Sistema: ${esterno().perCanaleSistema('nei messaggi precedenti di questa chat l’utente ha allegato immagini; qui sotto l’esito delle loro etichette di origine e dei marchi invisibili, letti allora dai byte del file (dall’immagine che vedi non si ricavano), dal messaggio più vecchio')}.)`;
      return [testa, ...lista.map((b, i) => `— Messaggio con immagini n. ${i + 1}:\n${b}`)].join('\n\n');
    },
    // #1721 — la foto che non si è potuta coprire non parte: il modello sa che manca e perché, e non la chiede di nuovo.
    fotoMancanteAiuto: (perche) => `(Sistema: in questo turno non c'è lo screenshot della pagina, perché ${perche}. Lavora con l'elenco degli elementi.)`,
    origineImmaginiAiuto: (o) => {
      if (!o || typeof o !== 'object') return '';
      const intero = (v) => Math.max(0, Math.min(10000, Math.floor(Number(v) || 0)));
      const visibili = intero(o.visibili);
      const controllate = Math.min(intero(o.controllate), visibili);
      if (!visibili) return '';
      const quali = controllate === visibili
        ? `delle ${visibili} immagini visibili nella pagina`
        : `di ${controllate} delle ${visibili} immagini visibili nella pagina (le altre non le ho potute leggere, o stavano oltre le più grandi)`;
      const esiti = (Array.isArray(o.esiti) ? o.esiti : []).slice(0, 50)
        .filter((e) => e && typeof e.frase === 'string' && e.frase.trim());
      const nonProva = 'l’assenza di etichette e di marchi invisibili NON prova che un’immagine sia autentica: uno screenshot, una ricompressione o il caricamento su un social li cancellano, molti generatori non li scrivono affatto, e SynthID, il marchio di Google che portano anche le immagini di ChatGPT, sul computer non si legge';
      if (!esiti.length) {
        return `(Sistema: ${esterno().perCanaleSistema(`ho letto in locale le etichette di origine e i marchi invisibili aperti ${quali}: nessuna ne porta. ${nonProva}. Se l’utente chiede se un’immagine è fatta con l’AI, dillo così, senza giudicare l’origine dai pixel`)}.)`;
      }
      const righe = esiti.map((e) => {
        const alt = e.alt ? `, testo alternativo «${e.alt}»` : '';
        return `immagine ${intero(e.n)} (${intero(e.larghezza)}×${intero(e.altezza)} px${alt}): ${e.frase}`;
      });
      const testa = `(Sistema: ${esterno().perCanaleSistema(`ho letto in locale le etichette di origine ${quali}; quelle che ne portano sono nel blocco qui sotto, numerate dalla più grande, e le altre non ne hanno. Filo legge solo ciò che le immagini dichiarano (etichette nel file, o un marchio che il generatore scrive nei pixel) e non stima mai l’origine dall’aspetto: riporta quegli esiti senza aggiungerci un verdetto tuo, e per le altre ricorda che ${nonProva}`)}.)`;
      return `${testa}\n${esterno().imbusta({ tipo: 'ETICHETTA_FILE', testo: righe.join('\n'), conIntestazione: true })}`;
    },

    // #947 — quello che una ricerca fra i documenti ha trovato, per il modello che sceglie. Fuori dalla busta solo le
    // frasi di Filo e i numeri dell'indice; nomi, cartelle e pezzi di testo li ha scritti chi ha fatto i file.
    // `per: 'aiuto'` è l'Aiuto di una scheda: niente percorsi (la risposta la legge il sito), e il candidato si mostra
    // col suo numero invece che con APRI_FILE (#947.3).
    documentiTrovati: (out, { per = 'chat' } = {}) => {
      if (!out || typeof out !== 'object' || !('cercato' in out)) return '';
      const E = esterno();
      const aiuto = per === 'aiuto';
      const cercato = E.perCanaleSistema(out.cercato || '');
      if (out.cartellaDiRete) {
        return `[La cartella "${E.perCanaleSistema(out.cartellaDiRete)}" sta su un altro computer della rete: Filo non ci cerca. Dillo all'utente: se è una cartella sua, la aggiunge alla ricerca da Preferenze, alla voce Ricerca nei documenti.]`;
      }
      if (out.errore === 'fuori_perimetro') {
        return `[La cartella "${E.perCanaleSistema(out.cartella || '')}" sta fuori dalla cartella personale e l'utente non ha confermato: non ci ho cercato. Richiedila col percorso esatto e l'utente confermerà.]`;
      }
      if (out.errore) return `[La ricerca fra i documenti "${cercato}" non è riuscita: dillo all'utente.]`;
      if (out.cartellaMancante) {
        return `[La cartella "${E.perCanaleSistema(out.cartellaMancante)}" non c'è sul computer: chiedi all'utente dove sta, o cerca senza cartella.]`;
      }
      const dataBreve = (ms) => {
        const d = new Date(Number(ms) || 0);
        return Number.isNaN(d.getTime()) || !ms ? '' : d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
      };
      const ind = out.indice || {};
      const cartelle = (Array.isArray(ind.cartelle) ? ind.cartelle : []).map((c) => `${E.perCanaleSistema((c && c.nome) || '')}${c && c.esiste ? (c.negata ? ' (il sistema non la lascia leggere)' : '') : ' (non c\'è)'}`);
      const vuoto = aiuto ? 'l\'utente lo cambia in Preferenze, alla voce Ricerca nei documenti' : 'si cambia con la preferenza cartelle_documenti';
      const dove = cartelle.length ? `nelle cartelle ${cartelle.join(', ')}` : `in nessuna cartella (l'elenco è vuoto: ${vuoto})`;
      const conti = `${ind.documenti || 0} documenti${ind.scansioni ? `, di cui ${ind.scansioni} scansioni senza testo (si trovano solo per nome)` : ''}`
        + `${ind.senzaTesto ? `, ${ind.senzaTesto} di cui Filo non sa leggere il testo` : ''}`;
      const note = [];
      if (out.fermata) note.push('L\'utente ha FERMATO la ricerca mentre Filo leggeva i documenti nuovi: i risultati vengono solo da quelli già letti. Dillo in una riga.');
      if (ind.troppi) note.push('Le cartelle hanno più documenti di quanti Filo ne guardi in un giro: alcuni possono mancare.');
      const finoA = (x) => (x && x.lette && x.pagine ? `fino a pagina ${x.lette} di ${x.pagine}` : 'solo l\'inizio');
      const r = Array.isArray(out.risultati) ? out.risultati.filter(Boolean) : [];
      // Col documento fra i candidati lo dice la sua riga; per gli altri «non c'è» sarebbe falso, anche se qualcosa combacia.
      const parz = ind.parziali || {};
      const giaDetti = r.filter((x) => x.parziale);
      const quanti = (parz.quanti || 0) - giaDetti.length;
      if (quanti > 0) {
        const primi = (Array.isArray(parz.primi) ? parz.primi : []).filter((x) => x && !giaDetti.some((g) => g.nome === x.nome))
          .slice(0, quanti).map((x) => `«${E.perCanaleSistema(x.nome || '')}» (${finoA(x)})`);
        const altri = quanti - primi.length;
        note.push(`Filo ha letto SOLO IN PARTE ${primi.length ? primi.join(', ') + (altri > 0 ? ` e altri ${altri}` : '') : `${quanti} ${quanti === 1 ? 'documento' : 'documenti'}, troppo lunghi`}: `
          + (r.length ? 'se nessun candidato è quello giusto, ' : '')
          + 'all\'utente dì che non l\'hai trovato nelle parti lette, e quali sono letti in parte, mai che non c\'è.');
      }
      if (r.some((x) => x.parziale)) note.push('Se citi un documento letto solo in parte, dillo all\'utente con le pagine lette: il resto Filo non l\'ha guardato.');
      const negate = Array.isArray(ind.negate) ? ind.negate : [];
      if (negate.length) {
        note.push(`Il sistema NON lascia leggere a Filo ${negate.map((c) => E.perCanaleSistema((c && (c.nome || c.percorso)) || '')).join(', ')}: lì non ha guardato, `
          + `quindi non dire che il documento non c'è. Spiega all'utente che manca il permesso e come darlo (${E.perCanaleSistema(ind.comePermesso || '')}), poi di richiedere.`);
      }
      const coda = note.length ? ` ${note.join(' ')}` : '';
      if (!r.length) {
        return `[Nessun documento combacia con "${cercato}" fra i ${conti} ${dove}. `
          + 'Riprova con altre parole che quel documento conterrebbe (l\'ente che lo manda, il tipo, il mese scritto in numeri, l\'anno) prima di '
          + `dire all'utente che non c'è; se non c'è, digli in quali cartelle hai guardato e che può aggiungerne.${coda}]`;
      }
      const righe = r.map((x, i) => {
        const tipo = x.tipo === 'pdf' ? `PDF${x.pagine ? `, ${x.pagine} ${x.pagine === 1 ? 'pagina' : 'pagine'}` : ''}` : (x.tipo || '');
        const stato = x.scansione ? ' · SCANSIONE: niente testo, trovato solo per il nome'
          : (x.senzaTesto === 'nuvola' ? ' · sta solo nel cloud (OneDrive, iCloud): Filo non lo scarica per leggerlo, trovato solo per il nome'
            : (x.senzaTesto ? ' · testo non leggibile da Filo, trovato solo per il nome' : (x.parziale ? ` · LETTO SOLO IN PARTE: ${finoA(x.parziale)}` : '')));
        // Nell'Aiuto il numero lo dà il main e prosegue fra le ricerche (#947.5): uno solo per documento nella conversazione.
        const n = Number.isInteger(x.n) && x.n > 0 ? x.n : i + 1;
        return [
          `${n}. ${x.nome} · ${dataBreve(x.data)} · ${tipo}${stato}`,
          aiuto ? (x.dove ? `   cartella: ${x.dove}` : '') : `   percorso: ${x.percorso}`,
          x.inizio ? `   inizio: ${x.inizio}` : '',
          x.squarcio ? `   testo${x.pagina ? ` (pagina ${x.pagina})` : ''}: ${x.squarcio}` : '',
          Array.isArray(x.trovati) && x.trovati.length ? `   combacia con: ${x.trovati.join(', ')}` : '',
        ].filter(Boolean).join('\n');
      });
      const scegli = aiuto
        ? '[Scegli tu quello giusto guardando il testo (periodo, tipo, ente, data): rispondi col JSON normale aggiungendo "file": <il suo numero>, '
          + 'e di\' in una frase perché è quello. L\'utente lo vede come un bottone che apre il documento e che può trascinare nella pagina, '
          + 'per esempio sul campo per caricare un file. Se nessuno è quello giusto, dillo. Non inventare quello che il testo non dice.'
        : '[Scegli tu quello giusto guardando il testo (periodo, tipo, ente, data): mostralo con file(mostra) col suo percorso e di\' in una '
          + 'frase perché è quello. Se due si somigliano, leggili con file(leggi) prima di scegliere. Non inventare quello che il testo non dice.';
      return `[Ricerca fra i documenti dell'utente: "${cercato}". Ho guardato ${conti} ${dove}. I candidati, dal più probabile:]\n`
        + E.imbusta({ tipo: 'DOCUMENTI_TROVATI', testo: righe.join('\n'), conIntestazione: true })
        + `\n${scegli}${coda}]`;
    },

    turnoAutomaticoAiuto: ({ nota = '', dati = null, perCronologia = false } = {}) => {
      const buste = [];
      if (dati && dati.ricercaWeb) buste.push(PROMPTS.ricercaWebImbustata(dati.ricercaWeb));
      if (dati && dati.documenti && typeof dati.documenti === 'object') buste.push(PROMPTS.documentiTrovati(dati.documenti, { per: 'aiuto' }));
      if (dati && dati.commenti && typeof dati.commenti === 'object') buste.push(PROMPTS.commentiRaccolti(dati.commenti));
      if (dati && dati.elementoPagina) buste.push(PROMPTS.elementoPaginaImbustato(dati.elementoPagina));
      if (dati && dati.scheda) buste.push(PROMPTS.schedaImbustata(dati.scheda));
      if (dati && dati.azioneDelMenu) buste.push(esterno().imbustaCampi({ tipo: 'ELEMENTO_PAGINA', campi: { 'Azione del menu': dati.azioneDelMenu } }));
      const pulite = buste.filter(Boolean);
      if (!nota) return pulite.join('\n\n');
      const coda = perCronologia
        ? 'Stato pagina aggiornato.'
        : 'Stato pagina aggiornato — valuta lo screenshot e l\'outline correnti, poi indica il passo successivo o status:"done" se l\'obiettivo è completato.';
      const sistema = `(Sistema: ${esterno().perCanaleSistema(nota)}. ${coda})`;
      return [sistema, ...pulite].join('\n\n');
    },

    // Ciò che il guardiano non ha fatto partire (#4500, #4501): il perché e cosa resta da fare, uguale in chat e nell'Aiuto.
    azioneFermata: ({ motivo = '', url = '', ricordo = false, spezza = false, cartella = '' } = {}) => {
      const perche = `Motivo: ${JSON.stringify(String(motivo || ''))}. `;
      // «Scarica ed esegui» in una riga sola (#4503): il controllo legge il file fra i due comandi.
      if (spezza) {
        return 'NON fatta: il comando prepara del codice e lo esegue nella stessa riga, e Filo legge il codice prima che parta. '
          + `Fallo in due comandi separati. Nel primo scarica o scrivi il file in questa cartella: ${JSON.stringify(String(cartella))} (senza eseguirlo). `
          + 'Nel secondo esegui proprio quel file, passandolo al suo interprete (bash, python, node, powershell -File), con gli stessi '
          + 'argomenti e nella stessa cartella di lavoro. Non chiedere niente all\'utente per questo: continua adesso.';
      }
      if (url) {
        return `NON fatta: il controllo degli indirizzi scritti a memoria non fa partire questo. ${perche}`
          + 'Nessuna conferma lo sblocca: non riproporlo e non chiedere all\'utente di aprirlo. Cerca un\'altra strada (un indirizzo '
          + 'preso da una ricerca web o da una pagina letta, senza dati dell\'utente), o rispondi con quello che hai.';
      }
      return `NON fatta: un controllo automatico l'ha fermata. ${perche}`
        + (ricordo ? 'Nessuna conferma lo sblocca: non riproporlo. ' : 'Se c\'è un altro modo di fare quello che l\'utente ha chiesto, usa quello. '
          + 'Se l\'ha chiesta proprio lui, così com\'è, richiamala una volta: gli comparirà un riquadro e deciderà lui. ')
        + 'Se alla fine resta non fatta, dillo in una frase all\'inizio della risposta.';
    },

    // #1623 — le immagini che l'utente ha dato all'Aiuto, nel suo messaggio: solo il numero, i nomi li scrive chi ha
    // fatto il file.
    allegatiAiuto: (immagini = 0) => {
      const n = Math.max(0, Math.floor(Number(immagini) || 0));
      if (!n) return '';
      const quali = n === 1 ? 'l’immagine di questo messaggio l’ha allegata l’utente: non è la pagina'
        : `le ${n} immagini di questo messaggio le ha allegate l’utente: non sono la pagina`;
      return `(Sistema: ${esterno().perCanaleSistema(`${quali}, che vedi nello screenshot`)}.)`;
    },
    // Il messaggio con le sole immagini, senza testo scritto.
    soloAllegatiAiuto: () => '(Sistema: l’utente ti ha mandato le immagini allegate senza scrivere niente.)',
  };
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
