// Scheda «Statistiche feedback» di Gestione (#496, #998): finestra, origini, elenco sotto un numero e fuoco della
// tastiera; i disegni stanno in manageStatisticheDisegni.js, i conti in src/shared/feedbackStats.js. Tocca il DOM
// solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-statistiche-feedback.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      FB, sendToMain, WORKER_LOG_GET, roleLabel, toast, esc, LIVE, liveSources, fsApriSegnalazione,
    } = pagina;

    // ══ Tab "Statistiche feedback" (#496) ═══════════════════════════════════
    //
    // DUE SORGENTI, DUE DATE, e non sono intercambiabili (il perché sta in
    // src/shared/feedbackStats.js, che fa i conti):
    //   · l'INSIEME dei feedback, letto per intero — non i 500 più recenti che
    //     riempiono la lista a sinistra. Qui le domande sono sul totale
    //     («quanti ne sono arrivati»), e a una domanda sul totale una finestra
    //     sui più recenti risponde sbagliato in silenzio
    //     (patterns/una-pagina-dei-piu-recenti-non-e-tutto.md);
    //   · il REGISTRO DEI WORKER, che porta la data di LAVORAZIONE.
    //
    // Tutto si ricalcola in pagina a ogni cambio di finestra o di filtro: i dati
    // si leggono una volta per apertura, i conti costano microsecondi.
    const FS = window.SN_FEEDBACK_STATS;
    // La scelta della scheda, tutta intera: la finestra, le due date scritte a
    // mano e il filtro per origine. Prima si ricordava la sola finestra, e
    // «Scegli tu» tornava con i campi vuoti: una finestra senza estremi vuol
    // dire TUTTO, quindi i numeri sullo schermo erano quelli di sempre sotto una
    // pasticca che prometteva un periodo scelto da te. Metà di una scelta
    // ricordata è peggio di nessuna.
    const FS_SCELTA_KEY = 'filo_manage_fs_scelta';
    const FS_RANGE_KEY  = 'filo_manage_fs_range';   // la vecchia chiave, letta come ripiego
    // I colori delle fette: un gradino per quanto è costato il lavoro, dal verde
    // di «passato subito» al rosso di «fermato, decidi tu» — lo stesso rosso con
    // cui la coda segna quello che aspetta l'owner. Palette fissa e non token di
    // tema: servono cinque colori distinguibili su chiaro e su scuro.
    const FS_COLORI = {
      g0: '#3bbf7a', g1: '#c9a13b', g2: '#c45a3b', g3: '#8a4fc4', fermati: '#c0392b',
    };

    const mgFsBody     = document.getElementById('mgFsBody');
    const mgFsDenied   = document.getElementById('mgFsDenied');
    const mgFsLoading  = document.getElementById('mgFsLoading');
    const mgFsRangeBar = document.getElementById('mgFsRange');
    const mgFsCustom   = document.getElementById('mgFsCustom');
    const mgFsFinestra = document.getElementById('mgFsFinestra');
    const mgFsFrom     = document.getElementById('mgFsFrom');
    const mgFsTo       = document.getElementById('mgFsTo');
    const mgFsCreators = document.getElementById('mgFsCreators');
    const mgFsNota     = document.getElementById('mgFsNota');
    const mgFsTiles    = document.getElementById('mgFsTiles');
    const mgFsPie      = document.getElementById('mgFsPie');
    const mgFsPieMid   = document.getElementById('mgFsPieMid');
    const mgFsPieHint  = document.getElementById('mgFsPieHint');
    const mgFsPieVuoto = document.getElementById('mgFsPieVuoto');
    const mgFsLegend   = document.getElementById('mgFsLegend');
    const mgFsEsiti    = document.getElementById('mgFsEsiti');
    const mgFsAltro   = document.getElementById('mgFsAltro');
    const mgFsDrill      = document.getElementById('mgFsDrill');
    const mgFsDrillTitle = document.getElementById('mgFsDrillTitle');
    const mgFsDrillList  = document.getElementById('mgFsDrillList');
    const mgFsDrillClose = document.getElementById('mgFsDrillClose');

    let fsRangeKey = '30g';
    let fsCustom   = { da: '', a: '' };
    const MT = window.SN_MITTENTI;
    const ORIGINI = MT.ORIGINI;
    let fsCreators = [];       // le origini scelte; vuoto = tutte
    let fsAperto   = '';       // quale riquadro è espanso
    let fsFeedbacks = null;    // l'insieme completo (null = non ancora letto)
    let fsCompleto  = true;    // il freno sulle pagine non è scattato
    let fsRipiego   = false;   // lettura completa fallita: si usa la lista in pagina
    let fsLog       = [];
    let fsLogOk     = false;
    let fsCaricato  = false;
    let fsCaricando = false;
    let fsErrore    = '';

    // Una data buona è quella che i due campi sanno scrivere: 'AAAA-MM-GG'.
    // Qualunque altra cosa trovata in memoria si butta invece di farla arrivare
    // ai conti.
    const FS_DATA_OK = /^\d{4}-\d{2}-\d{2}$/;

    function fsLeggiScelta() {
      let salvata = null;
      try { salvata = JSON.parse(localStorage.getItem(FS_SCELTA_KEY) || 'null'); } catch (_) { salvata = null; }
      if (!salvata || typeof salvata !== 'object') {
        // Chi aveva già scelto una finestra prima di oggi non la perde.
        try {
          const vecchia = localStorage.getItem(FS_RANGE_KEY);
          if (vecchia && FS && FS.presetOf(vecchia)) fsRangeKey = vecchia;
        } catch (_) { /* senza memoria si riparte da 30 giorni */ }
        return;
      }
      if (FS && FS.presetOf(salvata.range)) fsRangeKey = salvata.range;
      const da = FS_DATA_OK.test(String(salvata.da || '')) ? String(salvata.da) : '';
      const a  = FS_DATA_OK.test(String(salvata.a  || '')) ? String(salvata.a)  : '';
      fsCustom = { da, a };
      // Un filtro salvato con le voci di prima delle tre origini (#4389) si butta intero: tenerne metà nasconderebbe il
      // resto senza dirlo.
      if (Array.isArray(salvata.creatori) && salvata.creatori.every((k) => ORIGINI.some((o) => o.key === k))) {
        fsCreators = salvata.creatori.slice();
      }
    }

    function fsSalvaScelta() {
      try {
        localStorage.setItem(FS_SCELTA_KEY, JSON.stringify({
          range: fsRangeKey, da: fsCustom.da || '', a: fsCustom.a || '', creatori: fsCreators.slice(),
        }));
      } catch (_) { /* senza memoria la scelta vale per questa volta */ }
    }

    if (FS) fsLeggiScelta();

    function fsRange() {
      return FS.rangeOf(fsRangeKey, Date.now(), fsCustom);
    }

    // I dati della scheda: l'insieme dei feedback (dal main, col cursore) e il
    // registro dei worker. Si rileggono a ogni apertura della scheda — lavoro
    // nuovo può essere successo nel frattempo, e una fotografia vecchia qui vale
    // meno di niente.
    async function loadFsData() {
      if (fsCaricando) return;
      fsCaricando = true;
      fsErrore = '';
      if (!pagina.isAdmin) {
        fsCaricando = false;
        renderFs();
        return;
      }
      if (!fsCaricato) { mgFsLoading.hidden = false; mgFsBody.hidden = true; }
      else if (fsIndietro) renderFs();
      fsIndietro = false;
      // Le due letture non dipendono l'una dall'altra: partono insieme.
      const [lista, log] = await Promise.all([
        (async () => {
          // La lista in pagina è già TUTTI i feedback, tenuta in pari dal giro: rileggerli interi costava migliaia di
          // letture a ogni apertura (#2470). Il dettaglio che manca (l'esito della sicurezza) lo chiede fsCompletaRighe.
          if (pagina.dataLoaded) return { rows: pagina.allFeedbacks.slice(), complete: !pagina.caricoIncompleto, ripiego: false };
          try {
            const r = await FB.listAllPaged({});
            return { rows: r.rows, complete: r.complete !== false, ripiego: false };
          } catch (err) {
            // La lettura completa non è passata. Meglio i numeri della lista già
            // in pagina che una scheda muta — ma si DICE, perché quei numeri
            // sono minimi e non totali.
            console.error('[manage] statistiche: lettura completa non riuscita:', err);
            return { rows: pagina.allFeedbacks, complete: false, ripiego: true, err };
          }
        })(),
        (async () => {
          try {
            const r = await sendToMain({ type: WORKER_LOG_GET });
            if (!r || r.ok === false) return { entries: [], ok: false };
            return { entries: r.entries || [], ok: true };
          } catch (err) {
            console.error('[manage] statistiche: registro dei worker non letto:', err);
            return { entries: [], ok: false };
          }
        })(),
      ]);

      fsFeedbacks = Array.isArray(lista.rows) ? lista.rows : [];
      fsChiesteIntere = new Set();
      fsCompleto  = lista.complete;
      fsRipiego   = lista.ripiego;
      if (lista.ripiego && lista.err && lista.err.code === 'FEEDBACK_READ_DENIED') {
        fsErrore = 'I feedback li vede chi li gestisce: accedi con un account amministratore.';
      }
      fsLog   = log.entries;
      fsLogOk = log.ok;

      // Lo stato viaggia cifrato: senza decifrarlo ogni categoria sarebbe
      // «non leggibile». Una sola IPC per tutta la lista, come fa il caricamento
      // della dashboard.
      if (fsFeedbacks.length && !fsRipiego) {
        try {
          const r = await sendToMain({ type: 'feedback_decrypt_fields', list: fsFeedbacks });
          if (r && r.ok && Array.isArray(r.list)) fsFeedbacks = r.list;
        } catch (_) { /* senza chiave i conti restano, le categorie no: lo dice la voce «non leggibile» */ }
      }

      fsCaricato = true;
      fsCaricando = false;
      renderFs();
    }

    // La pagina si rimette in pari da sola ogni tot secondi. Finché questa
    // scheda non seguiva quel giro, chi la lasciava aperta guardava i numeri di
    // quando l'aveva aperta: proprio mentre le routine lavorano, che è quando li
    // si guarda. I documenti freschi li ha già letti il giro della pagina, quindi
    // si applicano; dalla rete si legge solo una segnalazione nuova, intera.
    let fsIndietro = false;
    async function fsSegueLive(fresh, removed) {
      if (!fsCaricato || !Array.isArray(fsFeedbacks)) return;
      const via = new Set(Array.isArray(removed) ? removed : []);
      const nuovi = Array.isArray(fresh) ? fresh : [];
      const aperto = fsPannelloAperto();
      if (!nuovi.length && !via.size && !aperto) return;
      if (nuovi.length || via.size) {
        // Il giro rilegge una PROIEZIONE: sostituita al documento intero si
        // portava via l'esito del controllo di sicurezza (#677.5). Si fonde come
        // fa la lista.
        fsFeedbacks = LIVE.applyChanges(fsFeedbacks, { fresh: nuovi, removed: Array.from(via) });
      }
      // Il registro delle esecuzioni è l'ALTRA sorgente, e cammina per conto
      // suo: un'esplorazione che non trova niente lo fa crescere senza toccare
      // nessuna segnalazione. Finché lo si rileggeva solo a rimorchio di una
      // segnalazione cambiata, tre numeri della stessa riga (esplorazioni,
      // lavorati, lanci) restavano fermi all'apertura della scheda mentre
      // quelli accanto camminavano, e niente lo diceva. Costa una lettura al
      // minuto, e solo mentre la scheda è davanti agli occhi.
      if (aperto) {
        try {
          const r = await sendToMain({ type: WORKER_LOG_GET });
          if (r && r.ok !== false) { fsLog = r.entries || []; fsLogOk = true; }
        } catch (_) { /* il registro resta quello di prima: la nota lo dice già */ }
      }
      // A scheda chiusa i conti di tutti i feedback non li guarda nessuno: si rifanno all'apertura (#3413).
      if (!fsPannelloAperto()) { fsIndietro = true; return; }
      renderFs();
      if (aperto && !fsRipiego) fsCompletaRighe().then((fatto) => { if (fatto) renderFs(); }).catch(() => {});
    }

    // Una riga d'elenco non porta i campi di dettaglio: il suo controllo di sicurezza risulterebbe «non letto»
    // (#997). A scheda davanti si leggono intere le sole righe che i conti della finestra chiedono, una volta per
    // caricamento: le statistiche partono dalla lista in pagina, e leggerle tutte intere era il conto di #2470.
    let fsChiesteIntere = new Set();
    async function fsCompletaRighe() {
      const servono = new Set((fsStat && fsStat.auditIds && fsStat.auditIds.nonLetti) || []);
      const ids = (fsFeedbacks || [])
        .filter((f) => f && f._proiezione && f._id && servono.has(f._id) && !fsChiesteIntere.has(f._id))
        .map((f) => f._id);
      if (!ids.length) return false;
      for (const id of ids) fsChiesteIntere.add(id);
      let interi;
      try {
        interi = await liveSources.getDettagli(ids);
      } catch (_) {
        return false;   // resta la riga, e il riquadro dice che l'esito non è letto
      }
      interi = (Array.isArray(interi) ? interi : []).filter((f) => f && f._id && !f._proiezione);
      if (!interi.length) return false;
      try {
        const r = await sendToMain({ type: 'feedback_decrypt_fields', list: interi });
        if (r && r.ok && Array.isArray(r.list)) interi = r.list;
      } catch (_) { /* come al caricamento: senza chiave lo dice la voce «non leggibile» */ }
      fsFeedbacks = LIVE.applyChanges(fsFeedbacks, { fresh: interi });
      return true;
    }

    function fsPannelloAperto() {
      const p = document.getElementById('panel-fbstats');
      return !!(p && p.classList.contains('mg-panel--active'));
    }

    // Barre, nota, riquadri, torta e tempi: manageStatisticheDisegni.js; il giorno per giorno: manageAndamento.js.
    const DISEGNI = window.SN_MANAGE_STATISTICHE_DISEGNI.init({
      pagina, roleLabel, esc, FS, FS_COLORI, mgFsRangeBar, mgFsCustom, mgFsFinestra, mgFsFrom, mgFsTo, mgFsCreators,
      mgFsNota, mgFsTiles, mgFsPie, mgFsPieMid, mgFsPieHint, mgFsPieVuoto, mgFsLegend, mgFsEsiti, mgFsAltro,
      get fsRangeKey() { return fsRangeKey; },
      get fsCustom() { return fsCustom; },
      get fsCreators() { return fsCreators; },
      get fsAperto() { return fsAperto; },
      get fsCompleto() { return fsCompleto; },
      get fsRipiego() { return fsRipiego; },
      get fsLogOk() { return fsLogOk; },
      get fsErrore() { return fsErrore; },
    });

    // ── Da un numero alle segnalazioni che ci stanno dietro ──────────────────
    // Ogni conto della scheda dice QUANTE e apre su QUALI: col clic, da tastiera
    // e col tasto destro. Un numero che non porta da nessuna parte lascia l'owner
    // a cercarlo a mano nella lista, che è il lavoro che la scheda dovrebbe
    // togliergli.
    let fsStat  = null;   // l'ultimo conto fatto: da qui si risolvono gli id
    // Cosa è aperto sotto i riquadri: NON gli id, ma la riga che è stata
    // cliccata. Tenendo gli id, l'elenco restava quello dell'istante in cui lo
    // avevi aperto mentre la riga sopra camminava coi feedback nuovi: due numeri
    // della stessa cosa, sulla stessa schermata, che non erano d'accordo.
    // Tenendo la riga, si rilegge dal conto fresco a ogni ridisegno.
    let fsDrill = null;   // { tipo, chiave, gruppo } o null
    let fsDrillChiave = '';   // finestra e filtro con cui l'elenco è stato aperto
    // Da dove l'elenco è stato aperto: chiudendolo il fuoco ci torna, invece di
    // cadere sul corpo della pagina e far ripartire il Tab dall'inizio.
    let fsDrillDaDove = '';

    // Da un elemento cliccato alla RIGA che rappresenta. Solo DOM: non guarda i
    // conti, così la stessa riga si può risolvere di nuovo più tardi.
    function fsDescrizione(el) {
      if (!el) return null;
      const bar = el.closest('[data-fs-bar]');
      if (bar) return { tipo: 'bar', chiave: bar.dataset.fsBar, gruppo: bar.dataset.fsBargroup };
      const gruppo = el.closest('[data-group]');
      if (gruppo) return { tipo: 'fetta', chiave: gruppo.dataset.group };
      // Un giorno di arrivi o priorità (manageAndamento.js): il pezzo di barra apre la sua voce, il resto il giorno intero.
      const giorno = el.closest('[data-and-apre]');
      if (giorno) {
        const seg = el.closest('.mg-and-seg[data-voce]');
        const tipo = giorno.closest('[data-and="priorita"]') ? 'priorita' : 'arrivo';
        return { tipo, chiave: giorno.dataset.andApre, gruppo: seg ? seg.dataset.voce : '' };
      }
      const esito = el.closest('[data-fs-esito]');
      if (esito) return { tipo: 'esito', chiave: esito.dataset.fsEsito };
      const tile = el.closest('[data-fs-id]');
      if (tile) return { tipo: 'tile', chiave: tile.dataset.fsId };
      // La pasticca dell'origine porta un conteggio come tutto il resto: il clic
      // resta il filtro, ma quel numero si può aprire come gli altri.
      const chip = el.closest('[data-fs-creator]');
      if (chip) return { tipo: 'creatore', chiave: chip.dataset.fsCreator };
      return null;
    }

    // Dalla riga a «cosa ha contato», sul conto di ADESSO. Torna null se dietro
    // non c'è nessuna segnalazione (i lanci delle routine, per esempio: un lancio
    // non è una segnalazione).
    function fsRisolvi(desc) {
      if (!desc || !fsStat) return null;
      const trova = (voci, chiave) => (voci || []).find((v) => String(v.key ?? v.kind ?? v.role) === chiave);
      const chiave = desc.chiave;

      if (desc.tipo === 'bar') {
        let v = null;
        if (desc.gruppo === 'categorie') v = trova(fsStat.ricevuti.categorie, chiave);
        else if (desc.gruppo === 'creatori') v = trova(fsStat.ricevuti.creatori, chiave);
        else if (desc.gruppo === 'stati') v = trova(fsStat.lavorati.stati, chiave);
        else if (desc.gruppo === 'audit') {
          const ids = (fsStat.auditIds && fsStat.auditIds[chiave]) || [];
          const nomi = { pass: 'Controllo di sicurezza passato', fail: 'Controllo di sicurezza bocciato', saltato: 'Controllo di sicurezza saltato da te', non_richiesto: 'Controllo di sicurezza non richiesto' };
          v = ids.length ? { label: nomi[chiave] || chiave, ids } : null;
        }
        if (!v) return null;
        const idsBar = v.ids || [];
        const manBar = v.mancanti || [];
        if (!idsBar.length && !manBar.length) return null;
        const nome = v.label || MT.etichettaOrigine(chiave) || chiave;
        return { ...desc, titolo: nome, ids: idsBar, mancanti: manBar };
      }

      if (desc.tipo === 'fetta') {
        const f = trova(fsStat.giri.fette, chiave);
        if (!f || !f.ids || !f.ids.length) return null;
        // Le altre fette dicono già il loro numero di critiche nel nome.
        return { ...desc, titolo: f.label, ids: f.ids, critiche: f.key === 'g3' ? f.critiche : null };
      }

      if (desc.tipo === 'arrivo') {
        // Lo stesso conto che disegna la barra, sulla stessa lista e lo stesso filtro.
        const A = window.SN_FEEDBACK_ANDAMENTO;
        const giorno = A.arriviIds(fsFeedbacks || [], [chiave], fsCreators)[chiave];
        if (!giorno) return null;
        const origine = ORIGINI.find((o) => o.key === desc.gruppo);
        const ids = origine
          ? (giorno[origine.key] || [])
          : ORIGINI.reduce((tutti, o) => tutti.concat(giorno[o.key] || []), []);
        if (!ids.length) return null;
        return { ...desc, titolo: `Arrivate il ${A.etichettaGiorno(chiave)}${origine ? ` · ${origine.label}` : ''}`, ids };
      }

      if (desc.tipo === 'priorita') {
        const A = window.SN_FEEDBACK_ANDAMENTO;
        const lettura = window.__mgAndamento.lettura();
        const giorno = A.prioritaIds(fsFeedbacks || [], [chiave], lettura, fsCreators)[chiave] || {};
        const voci = A.PRIORITA_VOCI.filter((v) => !desc.gruppo || v.key === desc.gruppo);
        const ids = voci.reduce((tutti, v) => tutti.concat(giorno[v.key] || []), []);
        if (!ids.length) return null;
        const quando = (lettura === 'aperti' ? 'aperte a fine giornata il ' : 'arrivate il ') + A.etichettaGiorno(chiave);
        return { ...desc, titolo: desc.gruppo ? `${voci[0].label}, ${quando}` : quando.charAt(0).toUpperCase() + quando.slice(1), ids };
      }

      if (desc.tipo === 'esito') {
        // Anche i tre numeri scritti nella frase sotto il titolo: sono conti come
        // gli altri, e prima erano gli unici a non portare da nessuna parte.
        const mappa = {
          fermati:     { titolo: 'Fermati: aspettano una tua decisione', ids: fsStat.giri.fermatiIds },
          rimandati:   { titolo: 'Passati lasciando indietro dei rilievi', ids: fsStat.giri.rimandatiIds },
          aperti:      { titolo: 'Ancora in mezzo al giro', ids: fsStat.giri.apertiIds },
          statoIgnoto: { titolo: 'Stato cifrato: non leggibile con questa chiave', ids: fsStat.giri.statoIgnotoIds },
          senzaGiri:   { titolo: 'Passati, ma le loro verifiche sono più vecchie del registro', ids: fsStat.giri.senzaGiriIds },
          ignoti:      { titolo: 'Lavorati, ma non fra le segnalazioni caricate', ids: [], mancanti: fsStat.giri.ignotiNumeri },
          // I due conti della riga sotto i filtri.
          senzaData:      { titolo: 'Senza una data d\'arrivo leggibile', ids: fsStat.ricevuti.senzaDataIds || [] },
          mittentiIgnoti: { titolo: 'Autore sconosciuto', ids: fsStat.ricevuti.mittentiIgnotiIds || [] },
        };
        const v = mappa[chiave];
        if (!v) return null;
        const man = v.mancanti || [];
        if (!v.ids.length && !man.length) return null;
        return { ...desc, titolo: v.titolo, ids: v.ids, mancanti: man };
      }

      if (desc.tipo === 'creatore') {
        // Il numero della pasticca è quello SENZA filtro, e si apre su quelle.
        const tutti = (fsStat.ricevuti.creatoriTutti || []);
        let ids = [];
        let titolo = '';
        if (chiave === '__tutti') { ids = tutti.reduce((a, c) => a.concat(c.ids || []), []); titolo = 'Tutte le origini'; }
        else { const v = tutti.find((c) => c.kind === chiave); ids = (v && v.ids) || []; titolo = MT.etichettaOrigine(chiave); }
        if (!ids.length) return null;
        return { ...desc, titolo, ids };
      }

      if (desc.tipo === 'tile') {
        // Ogni riquadro che ha contato delle segnalazioni, compresi i quattro
        // della fila in fondo: un numero si apre su cosa ha contato, e i loro
        // sottotitoli contano segnalazioni esattamente come gli altri.
        // Il terzo posto sono i NUMERI che il conto ha contato senza una
        // segnalazione dietro: l'elenco li nomina, così numero ed elenco dicono
        // la stessa cifra invece di divergere in silenzio.
        const dietro = {
          ricevuti: ['Feedback ricevuti in questa finestra', fsStat.ricevuti.ids],
          lavorati: ['Feedback lavorati in questa finestra', fsStat.lavorati.ids, fsStat.lavorati.mancanti],
          // `prober` e `arenati` (i numeri grandi) contano partenze e
          // arenamenti, non segnalazioni: non stanno qui apposta. A contare
          // segnalazioni è la riga piccola sotto.
          proberTrovate: ['Segnalazioni trovate dall\'esploratore', fsStat.prober.ritrovamentiIds],
          attesa:   ['Segnalazioni che hai preso in mano', fsStat.tempi.presaInCarico.ids],
          durata:   ['Lavorazioni misurate in questa finestra', fsStat.tempi.lavorazione.ids, fsStat.tempi.lavorazione.mancanti],
          audit:    ['Controllo di sicurezza passato', (fsStat.auditIds || {}).pass],
          auditNonLetti: ['Lavori con l\'esito del controllo di sicurezza non letto', (fsStat.auditIds || {}).nonLetti],
          arenatiFeedback: ['Segnalazioni la cui lavorazione si è arenata', fsStat.arenati.ids],
        }[chiave];
        if (!dietro) return null;
        const ids = dietro[1] || [];
        const man = dietro[2] || [];
        if (ids.length || man.length) return { ...desc, titolo: dietro[0], ids, mancanti: man };
      }
      return null;
    }

    function fsSorgente(el) { return fsRisolvi(fsDescrizione(el)); }

    function fsApriDrill(src) {
      if (!src) return;
      fsDrillDaDove = fsFuocoOra();
      fsDrill = { tipo: src.tipo, chiave: src.chiave, gruppo: src.gruppo };
      renderFsDrill();
      if (mgFsDrill) mgFsDrill.scrollIntoView({ block: 'nearest', behavior: window.SN_THEME_TOKENS?.scrollBehavior(document) || 'smooth' });
    }

    /** L'unica via di chiusura dell'elenco: qualunque porta, stesso ritorno del fuoco. */
    function fsChiudiDrill() {
      const daDove = fsDrillDaDove;
      fsDrillDaDove = '';
      fsDrill = null;
      renderFsDrill();
      fsRiprendiFuoco(daDove);
    }

    function renderFsDrill() {
      if (!mgFsDrill) return;
      // Si rilegge dal conto di adesso: l'elenco e la riga che l'ha aperto dicono
      // sempre lo stesso numero, anche mentre arrivano segnalazioni nuove.
      const src = fsRisolvi(fsDrill);
      if (!src) { mgFsDrill.hidden = true; mgFsDrillList.innerHTML = ''; return; }
      mgFsDrill.hidden = false;
      const mancanti = src.mancanti || [];
      const n = src.ids.length + mancanti.length;
      mgFsDrillTitle.textContent = `${src.titolo} · ${DISEGNI.fsNum(n)} ${n === 1 ? 'segnalazione' : 'segnalazioni'}`;
      const perId = new Map((fsFeedbacks || []).map((f) => [f._id, f]));
      // Prima quelle che si possono guardare, poi i numeri che il registro cita
      // e la lista non ha: restano contati e nominati, invece di sparire.
      const righeMancanti = mancanti.map((num) => '<li><button type="button" class="mg-fs-drill-row" disabled'
        + ' title="Il registro delle esecuzioni la cita, ma non è fra le segnalazioni caricate">'
        + `<span class="mg-fs-drill-num">#${esc(String(num))}</span>`
        + '<span class="mg-fs-drill-t">Lavorata, ma non è fra le segnalazioni caricate.</span></button></li>').join('');
      mgFsDrillList.innerHTML = src.ids.map((id) => {
        const fb = perId.get(id);
        if (!fb) {
          return '<li><button type="button" class="mg-fs-drill-row" disabled>'
            + '<span class="mg-fs-drill-num">—</span>'
            + '<span class="mg-fs-drill-t">Questa segnalazione non è più fra quelle caricate.</span></button></li>';
        }
        const num = FB.formatNum(fb.seq, fb.subSeq);
        // Un titolo fatto di soli spazi non è un titolo: lasciava la riga con un
        // vuoto fra il numero e la categoria, mentre il ripiego c'era già.
        const titolo = String(fb.name || '').trim() || FB.fallbackName(fb.text) || '(senza titolo)';
        const cat = FS.categoriaDi(fb);
        // Le segnalazioni caricate qui sono l'INSIEME, la lista a sinistra sono
        // le più recenti: una che sta qui e non lì non si può aprire, e la riga
        // lo dice invece di non fare niente al clic.
        const apribile = pagina.allFeedbacks.some((f) => f._id === id);
        const critiche = src.critiche ? src.critiche[id] : null;
        return `<li><button type="button" class="mg-fs-drill-row" data-fs-open="${esc(id)}"${apribile ? '' : ' disabled'}`
          + ` title="${esc(apribile ? 'Apri la segnalazione' : 'Non è fra le segnalazioni caricate nella lista: aprila dalla colonna di sinistra')}">`
          + `<span class="mg-fs-drill-num">${num ? '#' + esc(num) : '—'}</span>`
          + `<span class="mg-fs-drill-t">${esc(titolo)}</span>`
          + `<span class="mg-fs-drill-cat">${esc(cat.label)}</span>`
          + (typeof critiche === 'number'
            ? `<span class="mg-fs-drill-giri">${esc(DISEGNI.fsRigaCritiche(critiche))}</span>`
            : '')
          + '</button></li>';
      }).join('') + righeMancanti;
    }

    // Il menu del tasto destro della scheda: le stesse azioni del clic, più la
    // copia del numero. Stessa forma del menu di ordinamento della lista.
    let fsMenu = null;
    function fsChiudiMenu() {
      if (!fsMenu) return;
      fsMenu.remove();
      fsMenu = null;
      document.removeEventListener('mousedown', fsFuoriMenu, true);
      document.removeEventListener('keydown', fsEscMenu, true);
      window.removeEventListener('resize', fsChiudiMenu);
    }
    function fsFuoriMenu(e) { if (fsMenu && !fsMenu.contains(e.target)) fsChiudiMenu(); }
    // Il menu si prende l'Esc: sotto c'è l'elenco, che con lo stesso tasto si
    // chiuderebbe anche lui. Un Esc chiude una cosa sola, quella più in alto.
    function fsEscMenu(e) {
      if (e.key !== 'Escape' || !fsMenu) return;
      fsChiudiMenu();
      e.stopPropagation();
    }
    function fsApriMenu(x, y, voci, elemento) {
      fsChiudiMenu();
      if (!voci.length) return;
      // A icone come il tasto destro di Filo (#2555).
      const I = window.SN_MENU_ICONS;
      if (I && I.apriVoci && I.apriVoci({ x, y, elemento, voci: voci.map((v) => ({ label: v.label, onClick: () => v.run() })) })) return;
      const menu = document.createElement('div');
      menu.className = 'sn-select-pop mg-ctxmenu';
      menu.setAttribute('role', 'menu');
      for (const v of voci) {
        const opt = document.createElement('div');
        opt.className = 'sn-select-option';
        opt.setAttribute('role', 'menuitem');
        opt.textContent = v.label;
        opt.addEventListener('click', () => { fsChiudiMenu(); v.run(); });
        menu.appendChild(opt);
      }
      document.body.appendChild(menu);
      const vw = window.innerWidth, vh = window.innerHeight;
      menu.style.left = `${Math.max(4, Math.min(x, vw - menu.offsetWidth - 4))}px`;
      menu.style.top = `${Math.max(4, Math.min(y, vh - menu.offsetHeight - 4))}px`;
      fsMenu = menu;
      document.addEventListener('keydown', fsEscMenu, true);
      setTimeout(() => {
        if (fsMenu !== menu) return;
        document.addEventListener('mousedown', fsFuoriMenu, true);
        window.addEventListener('resize', fsChiudiMenu);
      }, 0);
    }

    // «Mostra le N segnalazioni contate», dove dietro il numero ce n'è davvero
    // qualcuna. Una voce sola, uguale su ogni superficie che porta un conteggio.
    function vociMostra(el, voci) {
      const src = fsSorgente(el);
      if (!src) return null;
      const n = src.ids.length + ((src.mancanti || []).length);
      voci.push({
        label: `Mostra ${n === 1 ? 'la segnalazione contata' : `le ${DISEGNI.fsNum(n)} segnalazioni contate`}`,
        run: () => fsApriDrill(src),
      });
      return src;
    }

    // Cosa può volere l'owner sopra questo pezzo di scheda.
    function fsVociMenu(el) {
      const voci = [];
      // Una riga dell'elenco: le stesse due cose che si vogliono fare a una
      // segnalazione ovunque nella dashboard.
      const riga = el.closest('[data-fs-open]');
      if (riga) {
        const fb = (fsFeedbacks || []).find((f) => f._id === riga.dataset.fsOpen);
        const num = fb ? FB.formatNum(fb.seq, fb.subSeq) : '';
        if (!riga.disabled) {
          voci.push({ label: 'Apri la segnalazione', run: () => fsApriSegnalazione(riga.dataset.fsOpen) });
        }
        if (num) voci.push({ label: 'Copia il numero', run: () => fsCopia('#' + num) });
        return voci;
      }
      // Le due barre in cima: portano una scelta e un numero, quindi il tasto
      // destro ha di che riempirsi. Prima rispondeva il menu generale della
      // pagina, quello che esce anche su uno spazio bianco.
      const chipR = el.closest('[data-fs-range]');
      if (chipR) {
        const key = chipR.dataset.fsRange;
        const p = FS.presetOf(key);
        const r = FS.rangeOf(key, Date.now(), fsCustom);
        const quando = r.da == null
          ? (r.a == null ? 'tutte le segnalazioni, senza limiti di data' : `da sempre al ${FS.dataBreve(r.a)}`)
          : `dal ${FS.dataBreve(r.da)} a oggi`;
        if (key !== fsRangeKey) voci.push({ label: 'Guarda questa finestra', run: () => fsScegliFinestra(key) });
        voci.push({ label: 'Copia la finestra', run: () => fsCopia(`${(p && p.label) || key}: ${quando}`) });
        return voci;
      }
      const chipC = el.closest('[data-fs-creator]');
      if (chipC) {
        const kind = chipC.dataset.fsCreator;
        if (kind === '__tutti') {
          // Era l'unica pasticca della barra a non offrire niente: col filtro già
          // tolto usciva il menu generale della pagina, quello di uno spazio
          // bianco, mentre le sue dieci vicine avevano le loro voci.
          if (fsCreators.length) voci.push({ label: 'Togli tutti i filtri', run: () => fsImpostaCreatori([]) });
          const n = chipC.querySelector('.mg-chip-n');
          vociMostra(chipC, voci);
          voci.push({ label: 'Copia riga e numero', run: () => fsCopia(`Tutti: ${n ? n.textContent.trim() : 0}`) });
          return voci;
        }
        const nome = MT.etichettaOrigine(kind);
        const acceso = fsCreators.indexOf(kind) >= 0;
        voci.push({ label: `Solo ${nome}`, run: () => fsImpostaCreatori([kind]) });
        voci.push(acceso
          ? { label: 'Togli dal filtro', run: () => fsImpostaCreatori(fsCreators.filter((k) => k !== kind)) }
          : { label: 'Aggiungi al filtro', run: () => fsImpostaCreatori(fsCreators.concat([kind])) });
        const v = fsStat && (fsStat.ricevuti.creatoriTutti || []).find((c) => c.kind === kind);
        vociMostra(chipC, voci);
        voci.push({ label: 'Copia riga e numero', run: () => fsCopia(`${nome}: ${DISEGNI.fsNum((v && v.n) || 0)}`) });
        return voci;
      }
      const src = vociMostra(el, voci);
      if (!src && el && el.querySelectorAll) {
        // Una FRASE che contiene dei numeri (quella sotto il titolo della torta):
        // il tasto destro sulla frase offre i conti che ci stanno dentro, uno per
        // voce, invece del menu generale della pagina. Sul numero da solo resta
        // il suo menu, più corto.
        for (const b of el.querySelectorAll('[data-fs-esito]')) {
          const s2 = fsSorgente(b);
          if (!s2) continue;
          const n2 = s2.ids.length + ((s2.mancanti || []).length);
          voci.push({ label: `Mostra ${s2.titolo.toLowerCase()} (${DISEGNI.fsNum(n2)})`, run: () => fsApriDrill(s2) });
        }
      }
      // Nome e numero della cosa sotto il dito, pronti da incollare altrove.
      const testo = fsTestoRiga(el, src);
      if (testo) voci.push({ label: 'Copia riga e numero', run: () => fsCopia(testo) });
      const colonna = el.closest('[data-and-apre]');
      if (colonna) {
        // Sopra una voce, il giorno intero resta a un passo; e anche un giorno vuoto si guarda da vicino.
        const giorno = src && src.gruppo ? fsRisolvi({ ...fsDescrizione(el), gruppo: '' }) : null;
        if (giorno) {
          const quali = giorno.tipo === 'priorita' && window.__mgAndamento.lettura() === 'aperti' ? 'aperte' : 'arrivate';
          voci.push({ label: `Mostra tutte le ${quali} quel giorno (${DISEGNI.fsNum(giorno.ids.length)})`, run: () => fsApriDrill(giorno) });
        }
        voci.push({ label: 'Restringi la finestra a questo giorno', run: () => fsRestringi(colonna.dataset.andApre) });
      }
      return voci;
    }

    // «Nome: numero», costruito dai pezzi veri della riga invece che dal testo
    // grezzo del nodo, che verrebbe fuori senza spazi fra un pezzo e l'altro.
    function fsTestoRiga(el, src) {
      const bar = el.closest('[data-fs-bar]');
      if (bar) {
        const l = bar.querySelector('.mg-bar-label');
        const n = bar.querySelector('.mg-bar-n');
        if (l && n) return `${l.textContent.trim()}: ${n.textContent.trim()}`;
      }
      const leg = el.closest('.mg-fs-legend li[data-group]');
      if (leg) {
        const n = leg.querySelector('.mg-fs-legend-n');
        return `${leg.childNodes[1] ? leg.childNodes[1].textContent.trim() : ''}: ${n ? n.textContent.trim() : ''}`.trim();
      }
      const esito = el.closest('[data-fs-esito]');
      if (esito) {
        const b = esito.querySelector('b');
        // Senza il numero in grassetto è uno dei conti scritti dentro una frase:
        // lì il nome della cosa contata lo sa solo il conto, non il DOM attorno.
        if (b) {
          const resto = esito.textContent.slice(b.textContent.length).trim();
          return `${resto}: ${b.textContent.trim()}`;
        }
        if (src) return `${src.titolo}: ${DISEGNI.fsNum(src.ids.length + ((src.mancanti || []).length))}`;
      }
      const colonna = el.closest('[data-and-apre]');
      if (colonna && !src) {
        const aperte = colonna.closest('[data-and="priorita"]') && window.__mgAndamento.lettura() === 'aperti';
        return `${aperte ? 'Aperte a fine giornata' : 'Arrivate'} il ${window.SN_FEEDBACK_ANDAMENTO.etichettaGiorno(colonna.dataset.andApre)}: 0`;
      }
      const tile = el.closest('[data-fs-id]');
      if (tile) {
        const n = tile.querySelector('.mg-tile-n');
        const t = tile.querySelector('.mg-tile-t');
        if (n && t) return `${t.textContent.trim()}: ${n.textContent.trim()}`;
      }
      if (src) return `${src.titolo}: ${DISEGNI.fsNum(src.ids.length + ((src.mancanti || []).length))}`;
      return '';
    }

    async function fsCopia(testo) {
      // La conferma parte DOPO che gli appunti hanno risposto: dire «copiato» a
      // un rifiuto è una bugia piccola e fastidiosa.
      try {
        await navigator.clipboard.writeText(testo);
        toast('Copiato');
      } catch (_) {
        toast('Gli appunti non hanno accettato la copia');
      }
    }

    // Le stesse due mosse del clic sulle pasticche, richiamabili dal menu.
    function fsScegliFinestra(key) {
      fsRangeKey = key;
      fsSalvaScelta();
      renderFs();
    }
    function fsImpostaCreatori(lista) {
      fsCreators = Array.from(new Set(lista));
      fsSalvaScelta();
      renderFs();
    }

    // Da un giorno del grafico degli arrivi alla finestra scritta a mano di quel giorno.
    function fsRestringi(giorno) {
      fsRangeKey = 'custom';
      fsCustom = { da: giorno, a: giorno };
      if (mgFsFrom) mgFsFrom.value = fsCustom.da;
      if (mgFsTo) mgFsTo.value = fsCustom.a;
      fsSalvaScelta();
      renderFs();
    }

    // ── Il fuoco della tastiera sopravvive al ridisegno ──────────────────────
    // Il giro di aggiornamento della pagina passa ogni minuto e ridisegna questa
    // scheda da capo, anche quando non è cambiato niente (il registro delle
    // routine cammina per conto suo). Riscrivere pasticche, riquadri, legenda ed
    // elenco butta il fuoco sul corpo della pagina: chi sta navigando senza
    // mouse ricominciava dall'inizio una volta al minuto, senza che niente lo
    // dicesse. Il resto della pagina già si guarda da questo — la lista tiene il
    // suo scorrimento, la conversazione non si ridisegna mentre la si scrive, e
    // qui i due campi delle date non vengono riscritti sotto le dita.
    //
    // Si ricorda la RIGA, non il nodo: il nodo dopo il ridisegno non esiste più.
    const FS_ANCORE = [
      'data-fs-open', 'data-fs-range', 'data-fs-creator', 'data-fs-tile',
      'data-fs-esito', 'data-and-apre', 'data-and-lettura', 'data-and-pct', 'data-group','data-fs-bar', 'data-fs-id',
    ];
    function fsFuocoOra() {
      const el = document.activeElement;
      const root = document.getElementById('mgFsRoot');
      if (!el || !root || el === root || !root.contains(el)) return '';
      const q = (v) => (window.CSS && CSS.escape ? CSS.escape(String(v)) : String(v).replace(/["\\]/g, '\\$&'));
      for (const attr of FS_ANCORE) {
        const host = el.closest(`[${attr}]`);
        if (!host) continue;
        let sel = `[${attr}="${q(host.getAttribute(attr))}"]`;
        // Due righe di ripartizione possono avere la stessa chiave in gruppi
        // diversi, e `data-group` sta sia sulla fetta sia sulla sua voce di
        // legenda: senza il secondo pezzo il fuoco tornerebbe sulla gemella.
        if (attr === 'data-fs-bar' && host.dataset.fsBargroup) {
          sel += `[data-fs-bargroup="${q(host.dataset.fsBargroup)}"]`;
        }
        if (attr === 'data-group' && host.closest('#mgFsLegend')) sel = `#mgFsLegend ${sel}`;
        // Lo stesso giorno sta in più grafici.
        if (attr === 'data-and-apre') sel = `[data-and="${q(host.closest('[data-and]').dataset.and)}"] ${sel}`;
        return sel;
      }
      return el.id ? `#${q(el.id)}` : '';
    }
    function fsRiprendiFuoco(sel) {
      if (!sel) return;
      const root = document.getElementById('mgFsRoot');
      const n = sel.charAt(0) === '#' ? document.querySelector(sel) : (root && root.querySelector(sel));
      // Solo se il fuoco non se n'è già andato altrove per mano di chi guarda.
      if (n && typeof n.focus === 'function' && document.activeElement !== n) {
        if (document.activeElement === document.body || root.contains(document.activeElement)) {
          n.focus({ preventScroll: true });
        }
      }
    }

    function renderFs() {
      if (!FS || !mgFsBody) return;
      const admin = pagina.isAdmin;
      mgFsDenied.hidden = admin;
      mgFsLoading.hidden = !admin || fsCaricato || !fsCaricando;
      mgFsBody.hidden = !admin || !fsCaricato;
      if (!admin || !fsCaricato) return;

      let stat;
      try {
        stat = FS.compute({
          feedbacks: fsFeedbacks || [],
          workerLog: fsLog,
          range: fsRange(),
          creatori: fsCreators,
          feedbackParziali: !fsCompleto,
          // Registro non letto: i suoi numeri tornano `null`, non zero. Stessa
          // cosa dall'altra sorgente: se la lettura delle segnalazioni è fallita
          // e in pagina non c'è nemmeno un ripiego, quei numeri non si sanno.
          registroLetto: fsLogOk,
          feedbackLetti: !(fsRipiego && !(fsFeedbacks || []).length),
        });
      } catch (err) {
        // Un conto che non si può fare si dice, non si disegna a zero.
        console.error('[manage] statistiche: conti non riusciti:', err);
        mgFsNota.textContent = 'I conti non si sono potuti fare: ' + (err && err.message ? err.message : 'guasto sconosciuto');
        mgFsNota.hidden = false;
        return;
      }
      fsStat = stat;
      if (fsAperto && !DISEGNI.fsEspandibili(stat)[fsAperto]) fsAperto = '';
      // L'elenco aperto su un conto vecchio non vale più: cambiata la finestra o
      // il filtro, quei numeri non sono più quelli. Si richiude da solo invece di
      // restare lì a dire una cosa che la scheda sopra non dice più.
      const chiave = `${fsRangeKey}|${fsCustom.da}|${fsCustom.a}|${fsCreators.join(',')}`;
      if (fsDrillChiave !== chiave) { fsDrill = null; fsDrillDaDove = ''; fsDrillChiave = chiave; }
      // Dov'era il fuoco e a che punto era sceso l'elenco: si rimettono dopo.
      const fuoco = fsFuocoOra();
      const scorrimento = mgFsDrillList ? mgFsDrillList.scrollTop : 0;
      DISEGNI.renderFsBars(stat);
      DISEGNI.renderFsNota(stat);
      DISEGNI.renderFsTiles(stat);
      DISEGNI.renderFsPie(stat);
      DISEGNI.renderFsEsiti(stat);
      DISEGNI.renderFsAltro(stat);
      // Il giorno per giorno (#3115): stessa finestra e stessa lista, disegnato da manageAndamento.js.
      if (window.__mgAndamento) window.__mgAndamento.disegna({ range: fsRange(), feedbacks: fsFeedbacks || [], creatori: fsCreators.slice() });
      renderFsDrill();
      if (mgFsDrillList && scorrimento) mgFsDrillList.scrollTop = scorrimento;
      fsRiprendiFuoco(fuoco);
      // Una finestra nuova può chiedere l'esito di righe che non si sono ancora lette intere.
      if (!fsRipiego && fsPannelloAperto() && ((stat.auditIds && stat.auditIds.nonLetti) || []).some((id) => !fsChiesteIntere.has(id))) {
        fsCompletaRighe().then((fatto) => { if (fatto) renderFs(); }).catch(() => {});
      }
    }

    // Finestra, origini e riquadri: un solo ascoltatore per la scheda.
    if (mgFsBody) {
      document.getElementById('mgFsRoot').addEventListener('click', (e) => {
        const chipR = e.target.closest('[data-fs-range]');
        if (chipR) {
          fsRangeKey = chipR.dataset.fsRange;
          fsSalvaScelta();
          renderFs();
          return;
        }
        const chipC = e.target.closest('[data-fs-creator]');
        if (chipC) {
          const kind = chipC.dataset.fsCreator;
          if (kind === '__tutti') fsCreators = [];
          else {
            const i = fsCreators.indexOf(kind);
            if (i >= 0) fsCreators.splice(i, 1); else fsCreators.push(kind);
          }
          fsSalvaScelta();
          renderFs();
          return;
        }
        // Una riga dell'elenco aperto: apre la segnalazione nella colonna di
        // sinistra, nella sua sezione.
        const apri = e.target.closest('[data-fs-open]');
        if (apri) {
          fsApriSegnalazione(apri.dataset.fsOpen);
          return;
        }
        if (e.target.closest('#mgFsDrillClose')) { fsChiudiDrill(); return; }

        const tile = e.target.closest('[data-fs-tile]');
        if (tile) {
          fsAperto = fsAperto === tile.dataset.fsTile ? '' : tile.dataset.fsTile;
          renderFs();
          return;
        }
        // Tutto il resto che porta un numero: fetta, voce di legenda, riga di
        // ripartizione, colonna del grafico, esito. Clic = «fammi vedere quali».
        const src = fsSorgente(e.target);
        if (src) fsApriDrill(src);
      });

      // Invio e spazio valgono il clic su ciò che non è già un pulsante (le voci
      // di legenda e gli esiti): stessa funzione, dalla tastiera.
      document.getElementById('mgFsRoot').addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const el = e.target.closest('[data-group], [data-fs-esito], [data-and-apre]');
        if (!el || el.tagName === 'BUTTON') return;
        const src = fsSorgente(el);
        if (!src) return;
        e.preventDefault();
        fsApriDrill(src);
      });

      // Esc chiude l'elenco aperto sotto un numero. È un riquadro aperto come un
      // altro, e in Filo Esc chiude prima il riquadro aperto
      // (patterns/esc-chiude-prima-il-riquadro-aperto-poi-la-modalita.md): finché
      // non lo faceva, l'unica via d'uscita era la scritta «chiudi» in alto a
      // destra, mentre lo stesso tasto chiudeva il menu del tasto destro della
      // stessa scheda. Il tasto si ascolta sul documento e IN CAPTURE: il menu
      // del tasto destro si prende l'Esc fermandone la corsa, e un ascolto in
      // risalita non lo vedeva mai arrivare. In capture si arriva prima, e la
      // precedenza resta al menu — se è aperto, l'Esc è suo e qui non si tocca
      // niente.
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || fsMenu) return;
        if (!mgFsDrill || mgFsDrill.hidden || !fsPannelloAperto()) return;
        e.preventDefault(); // senza, lo stesso Esc tornerebbe anche all'app di prima
        fsChiudiDrill();
      }, true);

      // Tasto destro: «voglio fare qualcosa qui».
      document.getElementById('mgFsRoot').addEventListener('contextmenu', (e) => {
        const voci = fsVociMenu(e.target);
        if (!voci.length) return;
        e.preventDefault();
        fsApriMenu(e.clientX, e.clientY, voci, e.target.closest('[data-fs-open], [data-fs-tile], [data-group], [data-fs-esito], [data-and-apre]') || e.target);
      });

      // L'altra lettura delle priorità conta altro: un elenco aperto da lì si chiude.
      document.addEventListener('mg-and-lettura', () => { if (fsDrill && fsDrill.tipo === 'priorita') { fsDrill = null; fsDrillDaDove = ''; renderFsDrill(); } });

      const suDate = () => {
        fsCustom = { da: mgFsFrom.value || '', a: mgFsTo.value || '' };
        fsSalvaScelta();
        renderFs();
      };
      mgFsFrom.addEventListener('change', suDate);
      mgFsTo.addEventListener('change', suDate);
    }

    // La scheda si rilegge a OGNI apertura: nel frattempo le routine possono
    // aver lavorato, e una fotografia vecchia qui è peggio di nessuna.
    document.addEventListener('mg-scheda', (e) => {
      if (e.detail.tab === 'fbstats') loadFsData();
    });

    // Tab "Statistiche feedback": dati finti al posto delle due letture vere
    // (negli spec non c'è né una sessione da proprietario né Firestore). Da qui
    // in poi la scheda esercita il codice VERO — conti, riquadri, torta.
    window.__mgTest.setFsData = (dati) => {
      const d = dati || {};
      fsFeedbacks = Array.isArray(d.feedbacks) ? d.feedbacks : [];
      fsChiesteIntere = new Set();
      fsLog       = Array.isArray(d.workerLog) ? d.workerLog : [];
      fsCompleto  = d.complete !== false;
      fsRipiego   = d.ripiego === true;
      fsLogOk     = d.logOk !== false;
      fsCaricato  = true;
      fsCaricando = false;
      renderFs();
    };
    window.__mgTest.setFsRange = (key, custom) => {
      fsRangeKey = key;
      if (custom) { fsCustom = custom; if (mgFsFrom) mgFsFrom.value = custom.da || ''; if (mgFsTo) mgFsTo.value = custom.a || ''; }
      renderFs();
    };
    window.__mgTest.getFsState = () => ({ rangeKey: fsRangeKey, creatori: fsCreators.slice(), aperto: fsAperto });
    window.__mgTest.loadFsData = loadFsData;

    return {
      loadFsData, fsSegueLive,
    };
  }

  window.SN_MANAGE_STATISTICHE = { init };
})();
