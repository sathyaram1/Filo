// Il pannello di destra delle app di Filo, come dati: cosa può starci per ogni app, cosa c'è di partenza e le mosse
// (posa, togli, configura, migrazione dai moduli della vecchia griglia). Logica pura: la pagina disegna, il main
// conserva. Regole: patterns/globale-nella-barra-contestuale-nel-tasto-destro.md.

(function (global) {
  'use strict';

  const CONTI = Object.freeze(['words', 'chars', 'sentences', 'paragraphs']);

  // `azione`: l'elemento fa una cosa sola, quindi prende una scorciatoia che fa quello che fa il suo clic.
  // `parole`: come lo chiama chi parla con Filo, oltre al nome.
  const CATALOGHI = Object.freeze({
    editor: Object.freeze({
      nome: 'Editor',
      partenza: Object.freeze(['word-count', 'search-replace', 'comment']),
      elementi: Object.freeze([
        { id: 'word-count', nome: 'Conteggio', azione: true, parole: ['conteggio parole', 'conta parole', 'parole', 'caratteri', 'contatore'] },
        { id: 'search-replace', nome: 'Cerca e sostituisci', azione: true, parole: ['cerca', 'sostituisci', 'trova', 'ricerca'] },
        { id: 'comment', nome: 'Commenta', azione: true, parole: ['commenti', 'commento', 'commentare'] },
        { id: 'text-size', nome: 'Dimensione testo', parole: ['dimensione', 'grandezza del testo', 'dimensione del testo'] },
        { id: 'align', nome: 'Allineamento', parole: ['allinea', 'allineare'] },
        { id: 'font', nome: 'Font', parole: ['carattere', 'tipo di carattere', 'caratteri tipografici'] },
        { id: 'undo', nome: 'Indietro', azione: true, parole: ['annulla'] },
        { id: 'redo', nome: 'Avanti', azione: true, parole: ['ripeti', 'rifai'] },
        { id: 'settings', nome: 'Impostazioni', parole: ['ingranaggio', 'impostazioni degli strumenti'] },
        { id: 'bold', nome: 'Grassetto', azione: true, parole: ['neretto'] },
        { id: 'italic', nome: 'Corsivo', azione: true, parole: [] },
        { id: 'underline', nome: 'Sottolineato', azione: true, parole: ['sottolinea'] },
      ].map((e) => Object.freeze({ ...e, parole: Object.freeze(e.parole) }))),
    }),
    // Il lettore dei file di testo e di codice (#3493, src/pages/editor/codice.html): qui il pannello è una colonna di icone.
    codice: Object.freeze({
      nome: 'Lettore dei file',
      partenza: Object.freeze(['search-replace', 'forma', 'esegui', 'cambi']),
      // La colonna è la seconda forma di questi strumenti: chi ne aveva aggiunti alla prima li ritrova sotto i nuovi.
      forma: 2,
      partenzaPrima: Object.freeze(['posizione', 'lingua', 'esegui']),
      elementi: Object.freeze([
        { id: 'search-replace', nome: 'Cerca', parole: ['cerca e sostituisci', 'sostituisci', 'trova', 'ricerca'] },
        { id: 'forma', nome: 'Forma o testo', parole: ['forma', 'mostra come testo', 'testo grezzo', 'tabella', 'pagina impaginata'] },
        { id: 'esegui', nome: 'Esegui', parole: ['esegui nel terminale', 'lancia', 'avvia', 'terminale', 'esegui il file'] },
        { id: 'cambi', nome: 'Cosa è cambiato', parole: ['cambi', 'modifiche', 'originale', 'differenze', 'versioni'] },
        { id: 'porta-fuori', nome: 'Porta fuori', parole: ['copia tutto', 'salva una copia', 'esporta'] },
        { id: 'posizione', nome: 'Vai alla riga', parole: ['riga', 'colonna', 'riga e colonna', 'posizione del cursore'] },
        { id: 'undo', nome: 'Indietro', parole: ['annulla'] },
        { id: 'redo', nome: 'Avanti', parole: ['ripeti', 'rifai'] },
        { id: 'testo', nome: 'Dimensione del testo', parole: ['dimensione', 'grandezza del testo', 'ingrandisci il testo'] },
        { id: 'lingua', nome: 'Linguaggio', parole: ['lingua', 'linguaggio di programmazione', 'evidenziazione', 'colori della sintassi'] },
        { id: 'rientro', nome: 'Rientro', parole: ['indentazione', 'tab', 'spazi', 'rientri'] },
        { id: 'codifica', nome: 'Codifica', parole: ['utf-8', 'fine riga', 'a capo del file', 'charset'] },
      ].map((e) => Object.freeze({ ...e, parole: Object.freeze(e.parole) }))),
    }),
    // Una foto aperta (#3489, #4298): la barra è una griglia di app (src/shared/grigliaPannello.js), disegnate da
    // src/shared/fotoApp.js. `griglia`: i posti di partenza [id, cella]. `misure`: le [larghezza, altezza] che l'app può
    // avere, la prima è quella con cui entra; senza, è un'icona.
    foto: Object.freeze({
      nome: 'Foto',
      etichetta: 'Strumenti della foto',
      forma: 3,
      griglia: Object.freeze([['copri', 0], ['segna', 1], ['ritaglia', 2], ['ruota', 3], ['peso', 4], ['dati', 5], ['luce', 6], ['filtri', 12],
        ['annulla', 15], ['copia', 16], ['condividi', 17]].map((p) => Object.freeze(p))),
      gruppi: Object.freeze({ segni: 'Nascondere e segnare', forma: 'Forma', luce: 'Luce', file: 'File', altro: 'Altro' }),
      elementi: Object.freeze([
        { id: 'copri', gruppo: 'segni', nome: 'Copri', parole: ['censura', 'nascondi', 'oscura', 'copertura'] },
        { id: 'cercaDati', gruppo: 'segni', nome: 'Cerca dati da coprire', parole: ['cerca dati', 'cerca i dati da coprire', 'dati da coprire', 'dati personali'] },
        { id: 'segna', gruppo: 'segni', nome: 'Segna', parole: ['evidenzia', 'scrivi'] },
        { id: 'freccia', gruppo: 'segni', nome: 'Freccia', parole: [] },
        { id: 'penna', gruppo: 'segni', nome: 'Penna', parole: ['disegna'] },
        { id: 'riquadro', gruppo: 'segni', nome: 'Riquadro', parole: ['rettangolo'] },
        { id: 'testo', gruppo: 'segni', nome: 'Testo', parole: ['scritta'] },
        { id: 'ritaglia', gruppo: 'forma', nome: 'Ritaglia', parole: ['taglia', 'ritaglio', 'proporzioni', 'quadrato'] },
        { id: 'linea', gruppo: 'forma', nome: 'Raddrizza su una linea', parole: ['raddrizza', 'linea', 'orizzonte'] },
        { id: 'ruota', gruppo: 'forma', nome: 'Ruota', parole: ['gira', 'rotazione'] },
        { id: 'specchia', gruppo: 'forma', nome: 'Specchia', parole: ['specchio', 'capovolgi'] },
        { id: 'luce', gruppo: 'luce', nome: 'Luce e colore', misure: [[3, 2], [1, 1]], parole: ['luce', 'colore', 'luminosità', 'contrasto', 'saturazione', 'calore', 'schiarisci', 'scurisci', 'cursori'] },
        { id: 'filtri', gruppo: 'luce', nome: 'Filtri', misure: [[3, 1], [1, 1]], parole: ['filtro', 'bianco e nero', 'seppia', 'vivido', 'sbiadito'] },
        { id: 'peso', gruppo: 'file', nome: 'Peso e formato', misure: [[1, 1], [3, 1]], parole: ['peso', 'formato', 'dimensioni', 'megabyte', 'riduci'] },
        { id: 'dati', gruppo: 'file', nome: 'Dati dello scatto', misure: [[1, 1], [3, 1]], parole: ['posizione', 'metadati', 'luogo', 'data dello scatto'] },
        { id: 'copia', gruppo: 'file', nome: 'Copia', parole: ['copiare', 'appunti'] },
        { id: 'condividi', gruppo: 'file', nome: 'Condividi', parole: ['manda', 'invia', 'condivisione'] },
        { id: 'salva', gruppo: 'file', nome: 'Salva una copia', parole: ['salva', 'esporta', 'scarica'] },
        { id: 'sostituisci', gruppo: 'file', nome: 'Sostituisci l\'originale', parole: ['sostituisci', 'sovrascrivi'] },
        { id: 'cartella', gruppo: 'file', nome: 'Mostra nella cartella', parole: ['cartella', 'apri la cartella'] },
        { id: 'annulla', gruppo: 'altro', nome: 'Annulla', parole: ['indietro'] },
        { id: 'rifai', gruppo: 'altro', nome: 'Rifai', parole: ['avanti', 'ripeti'] },
        { id: 'originale', gruppo: 'altro', nome: 'Torna all\'originale', parole: ['originale', 'ripristina', 'togli le modifiche'] },
        { id: 'confronta', gruppo: 'altro', nome: 'Confronta', parole: ['confronto', 'prima e dopo', 'mostra l\'originale'] },
      ].map((e) => Object.freeze({ ...e, parole: Object.freeze(e.parole) }))),
    }),
    // Un foglio di calcolo o un CSV aperto come tabella (#3495, src/pages/foglio/).
    foglio: Object.freeze({
      nome: 'Fogli',
      etichetta: 'Strumenti del foglio',
      partenza: Object.freeze(['cerca', 'filtra']),
      elementi: Object.freeze([
        { id: 'cerca', nome: 'Cerca', parole: ['trova', 'ricerca', 'cerca nel foglio'] },
        { id: 'filtra', nome: 'Filtra', parole: ['filtro', 'filtri', 'mostra solo', 'valori della colonna'] },
        { id: 'programma', nome: 'Apri col suo programma', parole: ['excel', 'libreoffice', 'programma', 'apri fuori'] },
      ].map((e) => Object.freeze({ ...e, parole: Object.freeze(e.parole) }))),
    }),
    // Un documento Word o LibreOffice (#3494): colonna stretta sempre in vista, non il pannello. Disegna colonnaStrumenti.js.
    documento: Object.freeze({
      nome: 'Documento',
      etichetta: 'Strumenti del documento',
      partenza: Object.freeze(['manda', 'cerca', 'firma']),
      elementi: Object.freeze([
        { id: 'manda', nome: 'Manda', parole: ['rimanda', 'esporta', 'salva una copia', 'invia'] },
        { id: 'cerca', nome: 'Cerca e capitoli', parole: ['cerca', 'trova', 'sostituisci', 'indice', 'capitoli'] },
        { id: 'firma', nome: 'Firma', parole: ['firmare'] },
        { id: 'ingrandisci', nome: 'Ingrandisci', parole: ['zoom', 'grandezza'] },
        { id: 'stampa', nome: 'Stampa', parole: ['stampare'] },
        { id: 'originale', nome: 'Torna all\'originale', parole: ['originale', 'ripristina'] },
      ].map((e) => Object.freeze({ ...e, parole: Object.freeze(e.parole) }))),
    }),
    // Un video aperto (#3491): la stessa colonna, dentro la scheda del video. Icone e tasti: src/shared/lettoreVideo.js.
    video: Object.freeze({
      nome: 'Video',
      etichetta: 'Strumenti del video',
      partenza: Object.freeze(['ripeti', 'velocita', 'fotogramma', 'pezzo']),
      elementi: Object.freeze([
        { id: 'ripeti', nome: 'Ripeti un pezzo', parole: ['ripeti', 'ripetizione', 'giro'] },
        { id: 'velocita', nome: 'Velocità', parole: ['rallenta', 'accelera'] },
        { id: 'fotogramma', nome: 'Copia il fotogramma', parole: ['fotogramma', 'foto', 'schermata'] },
        { id: 'pezzo', nome: 'Salva un pezzo', parole: ['taglia', 'ritaglia', 'clip', 'pezzo'] },
        { id: 'specchia', nome: 'Specchia', parole: ['specchio'] },
        { id: 'ruota', nome: 'Ruota', parole: ['gira', 'raddrizza'] },
        { id: 'intero', nome: 'Schermo intero', parole: ['tutto schermo'] },
        { id: 'mobile', nome: 'Finestra mobile', parole: ['in primo piano', 'picture in picture'] },
        { id: 'copia', nome: 'Salva una copia', parole: ['salva', 'scarica'] },
        { id: 'condividi', nome: 'Condividi', parole: ['manda', 'invia'] },
      ].map((e) => Object.freeze({ ...e, parole: Object.freeze(e.parole) }))),
    }),
    // Il lettore audio (#3492): qui gli strumenti stanno in una colonna stretta sempre in vista (colonnaStrumenti.js).
    audio: Object.freeze({
      nome: 'Lettore audio',
      etichetta: 'Strumenti dell\'audio',
      partenza: Object.freeze(['velocita', 'segno', 'trova']),
      elementi: Object.freeze([
        { id: 'velocita', nome: 'Velocità', parole: ['rallenta', 'accelera', 'più lento', 'più veloce'] },
        { id: 'segno', nome: 'Segno', parole: ['segni', 'segnalibro', 'metti un segno'] },
        { id: 'trova', nome: 'Cerca o coda', parole: ['cerca nel testo', 'coda', 'brani', 'cartella'] },
        { id: 'copia', nome: 'Salva una copia', parole: ['salva', 'esporta', 'scarica'] },
      ].map((e) => Object.freeze({ ...e, parole: Object.freeze(e.parole) }))),
    }),
    // Un archivio aperto come cartella (#3496, src/pages/contenuto/).
    contenuto: Object.freeze({
      nome: 'Archivi',
      etichetta: 'Strumenti dell\'archivio',
      partenza: Object.freeze(['estrai', 'cerca']),
      elementi: Object.freeze([
        { id: 'estrai', nome: 'Estrai', parole: ['estrazione', 'scompatta', 'decomprimi', 'tira fuori'] },
        { id: 'cerca', nome: 'Cerca', parole: ['trova', 'ricerca', 'cerca nell\'archivio'] },
        { id: 'ordina', nome: 'Ordina', parole: ['ordine', 'ordinamento'] },
      ].map((e) => Object.freeze({ ...e, parole: Object.freeze(e.parole) }))),
    }),
    // La home (#4310): la barra è la colonna delle app, che la pagina tiene coi dati di src/shared/carteHome.js. Di suo il
    // pannello ha solo il lucchetto, chiuso di partenza. `ospite`: il contenuto è un nodo della pagina.
    home: Object.freeze({ nome: 'Home', etichetta: 'App', ospite: true, partenza: Object.freeze([]), elementi: Object.freeze([]) }),
    // Gestione (#4302): ogni vista è un'app, e si apre nella pagina. Gli id delle schede sono quelli di manageReview.js
    // (SEZIONI). `cosa`: cosa conta, per l'hover e per il modello che deve sapere se una domanda ha già risposta.
    // `altre`: le app scritte a parole hanno un id loro e un nome che sa solo chi le tiene (appGestione.js).
    gestione: Object.freeze({
      nome: 'Gestione',
      etichetta: 'App di Gestione',
      forma: 1,
      bloccato: true,
      altre: Object.freeze({ id: /^g-[a-z0-9]{8}$/, gruppo: 'mie', nome: 'App', misure: Object.freeze([[2, 1], [1, 1], [2, 2], [3, 2]].map((m) => Object.freeze(m))) }),
      griglia: Object.freeze([['cerca', 0], ['aggiornato', 2], ['waiting', 3], ['inbox', 5], ['queue', 8], ['domande', 9], ['resolved', 11],
        ['priorita', 12], ['archived', 14], ['oggi', 15], ['crediti', 17], ['fusioni', 18]].map((p) => Object.freeze(p))),
      gruppi: Object.freeze({ mie: 'Scritte da Filo', domande: 'Domande', feedback: 'Feedback', routine: 'Routine', utenti: 'Utenti', predefinite: 'Impostazioni predefinite' }),
      elementi: Object.freeze([
        { id: 'domande', gruppo: 'domande', nome: 'Da rispondere', misure: [[2, 1], [1, 1]], cosa: 'le domande degli agenti che aspettano una risposta', parole: ['domande'] },
        { id: 'domande-smistamento', gruppo: 'domande', nome: 'In smistamento', cosa: 'le domande che un agente sta ancora smistando', parole: ['smistamento'] },
        { id: 'domande-lavoro', gruppo: 'domande', nome: 'In lavorazione', cosa: 'le domande con una risposta che un agente sta applicando', parole: ['lavorazione'] },
        { id: 'domande-automatiche', gruppo: 'domande', nome: 'Risposte automatiche', cosa: 'le domande a cui ha risposto una regola già scritta', parole: [] },
        { id: 'domande-archivio', gruppo: 'domande', nome: 'Archivio', cosa: 'le domande chiuse', parole: ['archivio domande'] },
        { id: 'cerca', gruppo: 'feedback', nome: 'Cerca', misure: [[2, 1], [1, 1], [3, 1]], cosa: 'un feedback dal numero o dalle parole', parole: ['ricerca', 'trova'] },
        { id: 'waiting', gruppo: 'feedback', nome: 'Aspettano', misure: [[2, 2], [2, 1], [1, 1]], cosa: 'i lavori fermi che aspettano una decisione', parole: ['aspettano me'] },
        { id: 'inbox', gruppo: 'feedback', nome: 'Ricevuti', cosa: 'i feedback arrivati e non ancora approvati', parole: [] },
        { id: 'priorita', gruppo: 'feedback', nome: 'Code per priorità', misure: [[2, 1], [1, 1]], cosa: 'i feedback in fila, divisi per priorità', parole: ['priorità', 'code'] },
        { id: 'oggi', gruppo: 'feedback', nome: 'Oggi', misure: [[2, 1], [1, 1]], cosa: 'i feedback arrivati, risolti e fusi da mezzanotte', parole: ['statistiche di oggi'] },
        { id: 'fusioni', gruppo: 'feedback', nome: 'Fusioni', misure: [[2, 1], [1, 1], [3, 2]], cosa: 'le fusioni riuscite, per giorno, settimana o mese', parole: ['grafico delle fusioni'] },
        { id: 'aggiornato', gruppo: 'feedback', nome: 'Aggiornato', cosa: 'quando sono stati letti gli ultimi feedback', parole: ['ultimo aggiornamento'] },
        { id: 'queue', gruppo: 'feedback', nome: 'Fila', cosa: 'i feedback approvati che un agente lavorerà', parole: ['coda'] },
        { id: 'resolved', gruppo: 'feedback', nome: 'Risolti', cosa: 'i feedback chiusi e già in una versione', parole: [] },
        { id: 'archived', gruppo: 'feedback', nome: 'Archiviati', cosa: 'i feedback archiviati', parole: [] },
        { id: 'fbstats', gruppo: 'feedback', nome: 'Statistiche feedback', cosa: 'arrivi, lavori, giri e costi in una finestra a scelta', parole: ['statistiche'] },
        { id: 'stats', gruppo: 'feedback', nome: 'In pausa', cosa: 'le funzioni in pausa e chi le vede', parole: ['red team'] },
        { id: 'automation', gruppo: 'routine', nome: 'Automazioni', cosa: 'come lavorano le routine, e le fusioni che aspettano il via libera', parole: [] },
        { id: 'compiti', gruppo: 'routine', nome: 'Compiti', cosa: 'i compiti aperti delle routine', parole: [] },
        { id: 'ricorrenti', gruppo: 'routine', nome: 'Compiti ricorrenti', cosa: 'i compiti che il server crea da solo, alla loro ora', parole: [] },
        { id: 'crediti', gruppo: 'routine', nome: 'Crediti', cosa: 'quanto resta dei crediti delle routine', parole: [] },
        { id: 'log', gruppo: 'routine', nome: 'Log', cosa: 'cosa hanno fatto gli agenti e le fusioni decise', parole: ['registro'] },
        { id: 'utenti', gruppo: 'utenti', nome: 'Inviti e utenti', cosa: 'chi usa Filo e gli inviti', parole: ['utenti', 'inviti'] },
        { id: 'contatori', gruppo: 'utenti', nome: 'Contatori', cosa: 'come si usa Filo: le somme dei contatori anonimi', parole: [] },
        { id: 'predefiniti', gruppo: 'predefinite', nome: 'Modelli predefiniti', cosa: 'i modelli con cui parte chi usa Filo', parole: ['modelli'] },
        { id: 'partenze', gruppo: 'predefinite', nome: 'Altre impostazioni', cosa: 'le altre impostazioni con cui parte chi usa Filo', parole: [] },
      ].map((e) => Object.freeze({ ...e, ...(e.misure ? { misure: Object.freeze(e.misure.map((m) => Object.freeze(m))) } : {}), parole: Object.freeze(e.parole) }))),
    }),
  });

  const lista = (v) => (Array.isArray(v) ? v : []);
  const testo = (v) => (typeof v === 'string' ? v : '');

  // ── la griglia (#4298): i conti sono quelli di src/shared/grigliaApp.js ──
  function G() {
    if (!global.SN_GRIGLIA_APP && typeof require === 'function') require('./grigliaApp.js');
    return global.SN_GRIGLIA_APP;
  }
  const ICONA = Object.freeze([Object.freeze([1, 1])]);
  const misure = (app, id) => { const e = elemento(app, id); return e ? e.misure || ICONA : null; };
  const grigliaDi = (app, posti) => G().normalizza(posti, (id) => misure(app, id));
  const entra = (app, posti, id) => { const [w, h] = misure(app, id)[0]; return [...posti, { id, c: G().libera(posti, w, h), w, h }]; };
  const grigliaDiPartenza = (app) => grigliaDi(app, CATALOGHI[app].griglia.map(([id, c]) => { const [w, h] = misure(app, id)[0]; return { id, c, w, h }; }));

  // Prima la foto aveva una colonna di icone (forma 2), e prima ancora altri gruppi (senza forma). Chi li aveva disposti
  // ritrova in cima i suoi, nel suo ordine, e fuori quelli che aveva tolto; il nuovo entra dopo. Chi non li aveva toccati
  // parte dalla griglia iniziale.
  const COLONNA_FOTO = Object.freeze(['copri', 'segna', 'ritaglia', 'ruota']);
  const GRUPPI_FOTO = Object.freeze(['orienta', 'ritaglia', 'luce', 'colore', 'filtri', 'modifiche', 'esporta']);
  function dallaColonna(app, o) {
    let suoi = lista(o.elementi).filter((id) => typeof id === 'string');
    if (!o.forma) {
      if (suoi.join() === GRUPPI_FOTO.join()) return grigliaDiPartenza(app);
      suoi = [...COLONNA_FOTO, ...suoi.map((id) => (id === 'colore' ? 'luce' : id)).filter((id) => ['luce', 'filtri'].includes(id))];
    }
    suoi = [...new Set(suoi)].filter((id) => noto(app, id));
    if (suoi.join() === COLONNA_FOTO.join()) return grigliaDiPartenza(app);
    let posti = suoi.map((id, c) => ({ id, c, w: 1, h: 1 }));
    for (const [id] of CATALOGHI[app].griglia) if (!suoi.includes(id) && !COLONNA_FOTO.includes(id)) posti = entra(app, posti, id);
    return grigliaDi(app, posti);
  }

  // Una mossa sulla griglia → lo stato nuovo, o null se non si può. m: { op: 'posa' (cella? | primaDi?: il posto di
  // quello, che gli resta accanto | niente: il primo posto libero; misura?) | 'togli' | 'scambia' | 'sposta' (verso) | 'misura' (misura) | 'rimetti' | 'disponi' (griglia: una
  // di prima, per annullare) | 'blocca' (bloccato), id }
  function mossaGriglia(app, stato, m) {
    const s = normalizza(app, stato);
    if (!s || !s.griglia || !m) return null;
    const con = (posti) => ({ ...s, ...conGriglia(app, posti) });
    if (m.op === 'rimetti') return con(grigliaDiPartenza(app));
    if (m.op === 'disponi') return Array.isArray(m.griglia) ? con(m.griglia) : null;
    if (m.op === 'blocca') return { ...s, bloccato: m.bloccato === true };
    const { id } = m;
    const mie = misure(app, id);
    if (!mie) return null;
    const qui = s.griglia.find((p) => p.id === id) || null;
    const chiesta = Array.isArray(m.misura) ? mie.find((x) => x[0] === m.misura[0] && x[1] === m.misura[1]) : null;
    if (m.op === 'togli') return qui ? con(G().togli(s.griglia, id)) : null;
    if (m.op === 'misura') return qui && chiesta ? con(G().ridimensiona(s.griglia, id, chiesta[0], chiesta[1])) : null;
    if (m.op === 'posa' || m.op === 'scambia' || m.op === 'sposta') {
      const rif = s.griglia.find((p) => p.id === (m.primaDi || m.con) && p.id !== id);
      if (rif && m.op === 'posa' && !Number.isInteger(m.cella)) return con(G().accanto(s.griglia, id, rif.id, ...(chiesta || (qui ? [qui.w, qui.h] : mie[0]))));
      const cella = Number.isInteger(m.cella) && m.cella >= 0 ? m.cella : rif ? rif.c : m.op === 'sposta' ? G().cellaNelVerso(s.griglia, id, m.verso) : null;
      const [w, h] = chiesta || (qui ? [qui.w, qui.h] : mie[0]);
      if (cella !== null) return con(G().posa(s.griglia, id, cella, { w, h }).posti);
      return m.op === 'posa' ? (qui ? s : con(entra(app, s.griglia, id))) : null;
    }
    return null;
  }
  const conGriglia = (app, posti) => { const griglia = grigliaDi(app, posti); return { griglia, elementi: griglia.map((p) => p.id) }; };

  function catalogo(app) {
    return Object.prototype.hasOwnProperty.call(CATALOGHI, app) ? CATALOGHI[app] : null;
  }

  function elemento(app, id) {
    const c = catalogo(app);
    return (c && (c.elementi.find((e) => e.id === id) || (c.altre && c.altre.id.test(String(id)) && { ...c.altre, id, parole: [] }))) || null;
  }

  function noto(app, id) { return !!elemento(app, id); }
  /** Vero per un'app di Gestione scritta da Filo, falso per una di serie. */
  const eScritta = (id) => CATALOGHI.gestione.altre.id.test(String(id || ''));

  function nome(app, id) {
    const e = elemento(app, id);
    return e ? e.nome : '';
  }

  // Solo i campi che l'elemento sa usare, e solo nella forma che serve a chi li legge.
  function pulisciConfig(app, id, v) {
    const e = elemento(app, id);
    const o = v && typeof v === 'object' ? v : {};
    const out = {};
    if (!e) return out;
    if (e.azione) {
      const sc = testo(o.shortcut).trim();
      if (sc && sc.length <= 80) out.shortcut = sc;
      const T = global.SN_TASTI;
      if (out.shortcut && typeof o.tasto === 'string' && (!T || typeof T.tastoValido !== 'function' || T.tastoValido(o.tasto))) out.tasto = o.tasto;
    }
    if (id === 'word-count' && CONTI.includes(o.count)) out.count = o.count;
    return out;
  }

  // Un salvato illeggibile, o mai scritto, riparte dagli elementi di partenza: nessuna mossa lo rende vuoto per sbaglio.
  function normalizza(app, v) {
    const c = catalogo(app);
    if (!c) return null;
    const o = v && typeof v === 'object' ? v : null;
    // L'utente ha già aperto la barra di quest'app: il cartellino che la presenta non serve più (linguettaDestra.js).
    const gia = o && o.conosciuta === true ? { conosciuta: true } : {};
    if (c.ospite) return { elementi: [], config: {}, migrato: true, bloccato: !(o && o.bloccato === false) };
    if (c.griglia) {
      const posti = o && o.forma === c.forma && Array.isArray(o.griglia) ? o.griglia
        : o && Array.isArray(o.elementi) ? dallaColonna(app, o) : grigliaDiPartenza(app);
      return { ...conGriglia(app, posti), bloccato: o && typeof o.bloccato === 'boolean' ? o.bloccato : !!c.bloccato, config: {}, migrato: !!(o && o.migrato), forma: c.forma, ...gia };
    }
    const elementi = [];
    const vecchia = !!(c.forma && o && Array.isArray(o.elementi) && o.forma !== c.forma);
    const scelti = !(o && Array.isArray(o.elementi)) ? c.partenza
      : vecchia ? [...c.partenza, ...o.elementi.filter((id) => !c.partenzaPrima.includes(id))] : o.elementi;
    for (const id of scelti) {
      if (typeof id === 'string' && noto(app, id) && !elementi.includes(id)) elementi.push(id);
    }
    const config = {};
    const grezza = o && o.config && typeof o.config === 'object' ? o.config : {};
    for (const e of c.elementi) {
      if (!Object.prototype.hasOwnProperty.call(grezza, e.id)) continue;
      const pulita = pulisciConfig(app, e.id, grezza[e.id]);
      if (Object.keys(pulita).length) config[e.id] = pulita;
    }
    return { elementi, config, migrato: !!(o && o.migrato), ...(c.forma ? { forma: c.forma } : {}), ...gia };
  }

  // La disposizione di partenza, senza perdere le regolazioni degli strumenti.
  function rimetti(app, stato) {
    const s = normalizza(app, stato);
    if (s && s.griglia) return mossaGriglia(app, s, { op: 'rimetti' });
    return s && { ...s, elementi: [...catalogo(app).partenza] };
  }

  // Dentro il pannello, davanti a `primaDi` (in fondo se manca): vale per chi entra e per chi si sposta.
  function posa(app, stato, id, primaDi = null) {
    const s = normalizza(app, stato);
    if (!s || !noto(app, id)) return null;
    const resto = s.elementi.filter((x) => x !== id);
    const i = primaDi && primaDi !== id ? resto.indexOf(primaDi) : -1;
    if (i >= 0) resto.splice(i, 0, id);
    else resto.push(id);
    return { ...s, elementi: resto };
  }

  // `id` e `con` si danno il posto: due che stanno già dentro si scambiano, uno che viene da fuori prende il posto dell'altro.
  function scambia(app, stato, id, con) {
    const s = normalizza(app, stato);
    if (!s || !noto(app, id) || id === con || !s.elementi.includes(con)) return null;
    return { ...s, elementi: s.elementi.map((x) => (x === con ? id : x === id ? con : x)) };
  }

  function togli(app, stato, id) {
    const s = normalizza(app, stato);
    if (!s || !s.elementi.includes(id)) return null;
    return { ...s, elementi: s.elementi.filter((x) => x !== id) };
  }

  // La configurazione data sostituisce quella di prima dell'elemento: chi svuota la scorciatoia la toglie.
  function configura(app, stato, id, conf) {
    const s = normalizza(app, stato);
    if (!s || !noto(app, id)) return null;
    const config = { ...s.config };
    const pulita = pulisciConfig(app, id, conf);
    if (Object.keys(pulita).length) config[id] = pulita;
    else delete config[id];
    return { ...s, config };
  }

  // I vecchi moduli (#1433): passa solo quello che un elemento sa ancora usare. Vince il documento aperto, poi i più
  // recenti; una scorciatoia già data a un altro elemento resta al primo.
  function configDaModuli(app, collezione) {
    if (app !== 'editor') return {};
    const files = lista(collezione && collezione.files).filter((f) => f && typeof f === 'object');
    const attivo = collezione && collezione.activeId;
    const ora = (f) => Date.parse((f.meta && f.meta.modified) || '') || 0;
    const ordinati = files.slice().sort((a, b) => (b.id === attivo) - (a.id === attivo) || ora(b) - ora(a));
    const config = {};
    const tasti = new Set();
    for (const f of ordinati) {
      for (const m of lista(f.modules)) {
        const id = m && testo(m.type);
        if (!noto(app, id) || config[id]) continue;
        const pulita = pulisciConfig(app, id, m.data);
        const chiave = pulita.tasto || pulita.shortcut;
        if (chiave && tasti.has(chiave)) { delete pulita.shortcut; delete pulita.tasto; }
        if (chiave && pulita.shortcut) tasti.add(chiave);
        if (Object.keys(pulita).length) config[id] = pulita;
      }
    }
    return config;
  }

  // Una volta sola, sul salvato che non l'ha ancora avuta: dopo, la configurazione è del pannello. Quella che
  // l'utente ha già dato a un elemento vince su quella dei vecchi moduli.
  function migraConfig(app, stato, conf) {
    const s = normalizza(app, stato);
    if (!s || s.migrato) return null;
    const config = {};
    const grezza = conf && typeof conf === 'object' ? conf : {};
    for (const id of Object.keys(grezza)) {
      const pulita = noto(app, id) ? pulisciConfig(app, id, grezza[id]) : {};
      if (Object.keys(pulita).length) config[id] = pulita;
    }
    const finale = { ...config, ...s.config };
    // Chi aveva dato una scorciatoia a un vecchio modulo ritrova lo strumento nel pannello, oltre al suo tasto.
    const elementi = s.elementi.slice();
    for (const e of catalogo(app).elementi) {
      if (config[e.id] && finale[e.id] && finale[e.id].shortcut && !elementi.includes(e.id)) elementi.push(e.id);
    }
    return { ...s, elementi, config: finale, migrato: true };
  }

  function migra(app, stato, collezione) {
    return migraConfig(app, stato, configDaModuli(app, collezione));
  }

  // Le scorciatoie degli elementi, dentro o fuori dal pannello (valgono comunque), per chi le confronta con le altre di Filo.
  function scorciatoie(app, stato) {
    const s = normalizza(app, stato);
    if (!s) return [];
    return catalogo(app).elementi.map((e) => e.id)
      .filter((id) => s.config[id] && s.config[id].shortcut)
      .map((id) => ({ id, nome: nome(app, id), shortcut: s.config[id].shortcut, tasto: s.config[id].tasto || '' }));
  }

  const piano = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();

  // L'elemento che chi parla con Filo ha nominato: l'id, il nome o una delle sue parole. null se non si capisce.
  function risolvi(app, detto) {
    const c = catalogo(app);
    const d = piano(detto);
    if (!c || !d) return null;
    const esatto = c.elementi.find((e) => e.id === String(detto).trim() || piano(e.nome) === d || e.parole.some((p) => piano(p) === d));
    if (esatto) return esatto.id;
    if (c.altre && c.altre.id.test(String(detto).trim())) return String(detto).trim();
    const contiene = c.elementi.filter((e) => d.includes(piano(e.nome)) || e.parole.some((p) => d.includes(piano(p))));
    return contiene.length === 1 ? contiene[0].id : null;
  }

  // Una mossa detta a parole (la chat, l'Aiuto, la casella della foto) → { op } per chi la conserva, o { errore }.
  // m: { operazione, elemento, dove: cima | fondo | prima | dopo, accanto: l'elemento di cui prendere il posto }
  function aParole(app, stato, m) {
    const s = normalizza(app, stato);
    const fai = piano(m && m.operazione);
    if (!s) return { errore: 'app sconosciuta' };
    if (fai === 'rimetti') return { op: { op: 'rimetti' } };
    if (fai === 'annulla') return { op: { op: 'annulla' } };
    const id = risolvi(app, m && m.elemento);
    if (!id) return { errore: 'elemento sconosciuto', disponibili: catalogo(app).elementi.map((e) => e.nome) };
    const dentro = s.elementi.includes(id);
    if (fai === 'togli') return { id, op: { op: 'togli', id } };
    if (fai === 'riduci' || fai === 'ingrandisci') {
      const qui = s.griglia && s.griglia.find((p) => p.id === id);
      const tutte = misure(app, id).slice().sort((a, b) => a[0] * a[1] - b[0] * b[1]);
      if (!s.griglia || tutte.length < 2) return { id, errore: 'questo elemento ha una misura sola' };
      if (!qui) return { id, errore: 'questo elemento non è nella barra: prima va aggiunto' };
      return { id, op: { op: 'misura', id, misura: [...(fai === 'riduci' ? tutte[0] : tutte[tutte.length - 1])] } };
    }
    if (fai !== 'aggiungi' && fai !== 'sposta') return { errore: 'operazione sconosciuta' };
    if (fai === 'sposta' && !dentro) return { id, errore: 'questo elemento non è nella barra: prima va aggiunto' };
    const accanto = m.accanto ? risolvi(app, m.accanto) : null;
    const dove = piano(m.dove);
    if (accanto && accanto !== id) return { id, op: { op: 'posa', id, primaDi: accanto } };
    if (fai === 'sposta' && !DOVE.includes(dove)) return { id, errore: `manca dove: ${DOVE.join(', ')}, o accanto a quale elemento` };
    if (s.griglia) {
      if (dentro && dove) return { id, op: { op: 'sposta', id, verso: dove } };
      return { id, op: { op: 'posa', id, ...(dove === 'cima' ? { cella: 0 } : {}) } };
    }
    const altri = s.elementi.filter((x) => x !== id);
    const i = s.elementi.indexOf(id);
    const davanti = { cima: altri[0], prima: altri[Math.max(0, i - 1)], dopo: altri[i + 1] }[dentro || dove === 'cima' ? dove : 'fondo'];
    return { id, op: { op: 'posa', id, primaDi: davanti || null } };
  }
  const DOVE = Object.freeze(['cima', 'fondo', 'prima', 'dopo']);

  // Il nome di uno strumento detto a parole, quando chi racconta la mossa non sa quale app aveva davanti.
  function nomeDetto(detto, app) {
    for (const a of catalogo(app) ? [app] : ['editor', 'codice', 'foto']) {
      const id = risolvi(a, detto);
      if (id) return nome(a, id);
    }
    return '';
  }

  global.SN_PANNELLI_APP = Object.freeze({
    nomeDetto,
    CATALOGHI, CONTI, catalogo, elemento, noto, eScritta, nome, normalizza, posa, togli, scambia, rimetti, configura, configDaModuli, migra, migraConfig,
    scorciatoie, risolvi, aParole, misure, mossaGriglia,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
