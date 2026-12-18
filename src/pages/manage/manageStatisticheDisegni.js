// I disegni della scheda «Statistiche feedback» di Gestione (#998): barre della finestra e dei mittenti, nota sulle
// fonti, riquadri, torta dei giri, andamento e tempi, da un conto già fatto (src/shared/feedbackStats.js). Tocca il
// DOM solo dentro init(scheda), che manageStatistiche.js chiama. Prove: tests/manage-statistiche-feedback.spec.mjs.

(function () {
  'use strict';

  function init(scheda) {
    const {
      pagina, roleLabel, esc, FS, FS_COLORI, mgFsRangeBar, mgFsCustom, mgFsFinestra, mgFsFrom, mgFsTo, mgFsCreators,
      mgFsNota, mgFsTiles, mgFsPie, mgFsPieMid, mgFsPieHint, mgFsPieVuoto, mgFsLegend, mgFsEsiti, mgFsTrend,
      mgFsTrendAxis, mgFsTrendHint, mgFsAltro,
    } = scheda;

    // ── La barra della finestra e quella dei mittenti ────────────────────────
    function renderFsBars(stat) {
      // Ogni pasticca dice, passandoci sopra, DA CHE GIORNO parte davvero: «30
      // giorni» conta anche oggi, e senza le date vere si resta a indovinare.
      mgFsRangeBar.innerHTML = '<span class="mg-fs-bar-label">Finestra</span>'
        + FS.PRESETS.map((p) => {
          const r = FS.rangeOf(p.key, Date.now(), scheda.fsCustom);
          // «Tutto» non ha nemmeno una fine: tiene dentro apposta anche le
          // segnalazioni con la data spostata in avanti dall'orologio storto di
          // chi le ha mandate. Scrivere «a oggi» prometteva un limite che quella
          // finestra non ha.
          const quando = r.da == null
            ? (r.a == null ? 'tutte le segnalazioni, senza limiti di data' : `da sempre al ${FS.dataBreve(r.a)}`)
            : `dal ${FS.dataBreve(r.da)} a oggi`;
          return `<button type="button" class="mg-chip${p.key === scheda.fsRangeKey ? ' mg-chip--on' : ''}"`
            + ` data-fs-range="${esc(p.key)}" aria-pressed="${p.key === scheda.fsRangeKey}"`
            + ` title="${esc(p.custom ? 'Scegli tu le due date' : quando)}">${esc(p.label)}</button>`;
        }).join('');
      mgFsCustom.hidden = scheda.fsRangeKey !== 'custom';
      // I due campi dicono la finestra che la scheda sta davvero usando, anche
      // quando quella finestra arriva dalla memoria e non da un clic di adesso.
      // Non si tocca il campo su cui sta scrivendo qualcuno: la data si legge a
      // pezzi mentre la si scrive, e riscriverla sotto le dita la cancella.
      for (const [campo, valore] of [[mgFsFrom, scheda.fsCustom.da], [mgFsTo, scheda.fsCustom.a]]) {
        if (campo && campo !== document.activeElement && campo.value !== (valore || '')) {
          campo.value = valore || '';
        }
      }
      // Quale finestra stai guardando DAVVERO, scritta come le altre date della
      // scheda. Serve a due cose: i due campi seguono la lingua del sistema (su
      // un computer non italiano scrivono mm/gg/aaaa), e due date messe al
      // contrario si raddrizzano da sole, cosa che prima non diceva nessuno.
      if (mgFsFinestra) {
        const r = stat ? stat.range : FS.rangeOf(scheda.fsRangeKey, Date.now(), scheda.fsCustom);
        const rovescio = !!(scheda.fsCustom.da && scheda.fsCustom.a && scheda.fsCustom.da > scheda.fsCustom.a);
        let testo = '';
        if (r.da == null && r.a == null) testo = 'Guardi tutto, senza limiti di data: nessuna delle due date è scelta.';
        else if (r.da == null) testo = `Guardi tutto fino al ${FS.dataBreve(r.a)}.`;
        else if (r.a == null) testo = `Guardi dal ${FS.dataBreve(r.da)} in poi.`;
        else testo = `Guardi dal ${FS.dataBreve(r.da)} al ${FS.dataBreve(r.a)}.`;
        mgFsFinestra.textContent = testo + (rovescio ? ' Le due date erano al contrario: le ho raddrizzate.' : '');
      }

      // Un mittente per pasticca, col conteggio dentro la finestra: la barra dei
      // filtri dice anche quanto contiene ogni voce, come la barra delle sezioni.
      // Il conteggio è quello SENZA filtro: è il numero che serve per decidere
      // quale pasticca accendere dopo, e calcolarlo col filtro attivo mandava a
      // zero tutte quelle spente.
      const conti = Object.create(null);
      for (const c of (stat ? stat.ricevuti.creatoriTutti : [])) conti[c.kind] = c.n;
      const tuttiOn = scheda.fsCreators.length === 0;
      // Le due pasticche di gruppo: «quanto è arrivato dalle persone» e «quanto
      // hanno prodotto le routine» sono le due domande che ci si fa qui, e con
      // una pasticca per mittente costavano sei clic e la conoscenza di quale
      // voce è una routine. La segnalazione chiedeva per esempio i feedback
      // «lanciati da prober o altre routine cloud».
      const gruppi = FS.GRUPPI_CREATORI.map((gr) => {
        const on = fsGruppoAcceso(gr);
        const n = gr.kinds.reduce((s, k) => s + (conti[k] || 0), 0);
        return `<button type="button" class="mg-chip${on ? ' mg-chip--on' : ''}" data-fs-creator="${esc(gr.key)}"`
          + ` aria-pressed="${on}" title="${esc(`${gr.label}: ${gr.kinds.map((k) => fsEtichettaCreatore(k)).join(', ')}`)}">`
          + `${esc(gr.label)}<span class="mg-chip-n">${esc(fsNum(n))}</span></button>`;
      }).join('');
      const voci = gruppi + FS.CREATORI.map((kind) => {
        const meta = FS.CLASSI_META[kind] || { icon: '', label: kind };
        const on = scheda.fsCreators.indexOf(kind) >= 0;
        const n = conti[kind] || 0;
        return `<button type="button" class="mg-chip${on ? ' mg-chip--on' : ''}" data-fs-creator="${esc(kind)}"`
          + ` aria-pressed="${on}" title="${esc(meta.label)}">${meta.icon} ${esc(meta.label)}`
          + `<span class="mg-chip-n">${esc(fsNum(n))}</span></button>`;
      }).join('');
      // Anche «Tutti» porta il suo numero, come ogni altra pasticca della barra:
      // era l'unica senza, e senza numero non aveva nemmeno niente da offrire col
      // tasto destro.
      const tuttiN = FS.CREATORI.reduce((s, k) => s + (conti[k] || 0), 0)
        + (conti[FS.CREATORE_ILLEGGIBILE] || 0);
      mgFsCreators.innerHTML = '<span class="mg-fs-bar-label">Creatore</span>'
        + `<button type="button" class="mg-chip${tuttiOn ? ' mg-chip--on' : ''}" data-fs-creator="__tutti"`
        + ` aria-pressed="${tuttiOn}" title="Tutti i mittenti, senza filtro">Tutti`
        + `<span class="mg-chip-n">${esc(fsNum(tuttiN))}</span></button>` + voci;
    }

    // Un conto scritto dentro una frase: resta parte della frase, ma si apre su
    // ciò che ha contato come ogni altro numero della scheda.
    function fsContoInFrase(chiave, n, testo) {
      return `<button type="button" class="mg-fs-quanti" data-fs-esito="${esc(chiave)}"`
        + ` title="${esc(`Mostra ${n === 1 ? 'la segnalazione contata' : 'le segnalazioni contate'}`)}">${esc(testo)}</button>`;
    }

    // ── Da dove partono davvero i numeri ─────────────────────────────────────
    // Un conteggio che afferma un totale che non conosce è peggio di nessun
    // conteggio (CLAUDE.md § Limiti). Qui si dice, in una riga, fin dove
    // arrivano le due sorgenti. `righe` porta HTML: il testo passa da `esc`.
    function renderFsNota(stat) {
      const righe = [];
      const testo = (t) => righe.push(esc(t));
      if (scheda.fsRipiego) {
        testo(scheda.fsErrore
          ? scheda.fsErrore
          : `Non è riuscita la lettura di tutte le segnalazioni: i numeri vengono dalla lista già in pagina${pagina.caricoIncompleto ? ", che è incompleta: sono minimi, non totali" : ", senza i campi di dettaglio"}.`);
      } else if (!scheda.fsCompleto) {
        testo('La lettura delle segnalazioni si è fermata prima della fine: i numeri sulle segnalazioni sono minimi, non totali.');
      }
      const cop = stat.copertura;
      if (!scheda.fsLogOk) {
        testo('Il registro delle esecuzioni delle routine non si è letto: esplorazioni, lavorati, lanci e giri di verifica non si sanno finché non torna, e al loro posto c\'è un trattino.');
      } else if (cop.logVuoto) {
        testo('Il registro delle esecuzioni delle routine è vuoto: esplorazioni, lavorati e giri di verifica non hanno ancora niente da contare.');
      } else if (cop.logCorto) {
        testo(`Il registro delle esecuzioni tiene le ultime: parte dal ${FS.dataBreve(cop.logDa)}. Esplorazioni, lavorati e giri di verifica contano da lì, non dall'inizio della finestra.`);
      }
      // Una segnalazione con la data d'arrivo mancante o illeggibile non cade in
      // nessuna finestra, «Tutto» compreso: qui si dice quante sono, e il numero
      // è l'unica strada per vederle.
      const sd = stat.ricevuti.senzaData;
      if (sd > 0) {
        righe.push(sd === 1
          ? `${fsContoInFrase('senzaData', 1, 'Una segnalazione')} ${esc('non ha una data d\'arrivo leggibile: resta fuori da ogni finestra, «Tutto» compreso.')}`
          : `${fsContoInFrase('senzaData', sd, fsNum(sd))} ${esc('segnalazioni non hanno una data d\'arrivo leggibile: restano fuori da ogni finestra, «Tutto» compreso.')}`);
      }
      // Il mittente viaggia cifrato come lo stato. Senza la chiave privata non si
      // legge, e la ripartizione per mittente (una delle cose chieste) non può
      // essere completa: si dice, invece di attribuirli tutti a una persona.
      const mi = stat.ricevuti.mittentiIgnoti;
      if (mi > 0) {
        righe.push(mi === 1
          ? `Di ${fsContoInFrase('mittentiIgnoti', 1, 'una segnalazione')} ${esc('non si è potuto leggere il mittente: serve la chiave dell\'owner su questo computer. Nel filtro per creatore non c\'è.')}`
          : `Di ${fsContoInFrase('mittentiIgnoti', mi, fsNum(mi))} ${esc('segnalazioni non si è potuto leggere il mittente: serve la chiave dell\'owner su questo computer. Nel filtro per creatore non ci sono.')}`);
      }
      mgFsNota.innerHTML = righe.join(' ');
      mgFsNota.hidden = righe.length === 0;
    }

    // ── I riquadri ───────────────────────────────────────────────────────────
    // Cosa conta ogni riquadro, e SU QUALE DATA. È la differenza che la scheda
    // non può mostrare coi numeri: i ricevuti vanno sulla data d'invio, i
    // lavorati e i lanci sulla data in cui le routine hanno girato. Passandoci
    // sopra si legge, invece di doverlo dedurre da due numeri che non tornano.
    const FS_SPIEGA = {
      ricevuti: 'Segnalazioni la cui DATA D\'INVIO cade nella finestra. Cliccalo per la divisione per categoria e per mittente.',
      lavorati: 'Segnalazioni su cui una routine ha lavorato nella finestra, contate sulla DATA DI LAVORAZIONE: una segnalazione vecchia lavorata ieri conta qui, non fra i ricevuti.',
      prober: 'Quante volte è partita l\'esplorazione dell\'app. Un lancio non ha un mittente, quindi il filtro per creatore non lo tocca.',
      lanci: 'Tutte le esecuzioni delle routine nella finestra, di qualunque mestiere. Un\'esecuzione non ha un mittente, quindi il filtro per creatore non la tocca. Cliccalo per la divisione per mestiere.',
      attesa: 'Quanto è rimasta in attesa una segnalazione prima che tu la prendessi in mano, al centro dell\'ordine.',
      durata: 'Dal primo all\'ultimo passaggio di lavorazione della stessa segnalazione, al centro dell\'ordine.',
      audit: 'Il controllo di sicurezza sul lavoro fatto, sulle segnalazioni lavorate in questa finestra.',
      arenati: 'Lavorazioni che si sono fermate e che il server ha rimesso in coda da solo.',
    };

    // Il nome del mittente di una riga della ripartizione. Un mittente che non
    // si è potuto leggere (chiave privata assente) NON è «Utente»: ha un nome
    // suo, lo stesso che la scheda usa già per la categoria illeggibile.
    function fsEtichettaCreatore(kind) {
      if (kind === FS.CREATORE_ILLEGGIBILE) return FS.ETICHETTA_ILLEGGIBILE;
      const gr = FS.GRUPPI_CREATORI.find((x) => x.key === kind);
      if (gr) return gr.label;
      return (FS.CLASSI_META[kind] || { label: kind }).label;
    }
    // Il ruolo di una routine che ha scritto il feedback (`mittenteRuolo`), coi nomi del registro dei lanci.
    const FS_RUOLI_MITTENTE = { residuo: 'Rilievi residui', ignoto: 'Ruolo non indicato' };
    function fsEtichettaRuolo(ruolo) {
      return FS_RUOLI_MITTENTE[ruolo] || roleLabel(ruolo);
    }

    // Un gruppo è acceso quando il filtro è ESATTAMENTE quel gruppo: se ci si
    // aggiunge o si toglie un mittente a mano, la pasticca si spegne invece di
    // dichiarare una selezione che non è più la sua.
    function fsGruppoAcceso(gr) {
      return gr.kinds.length === scheda.fsCreators.length && gr.kinds.every((k) => scheda.fsCreators.includes(k));
    }

    /**
     * Un riquadro. `modo`:
     *   'espandi' → si apre qui sotto sulla sua ripartizione;
     *   'apri'    → apre l'elenco delle segnalazioni che ha contato;
     *   false     → dietro non c'è niente da aprire, e non finge di esserci.
     */
    // Un numero che non si conosce si scrive col trattino, mai con uno zero: uno
    // zero grande si legge «non è successo niente», che è il contrario di «non lo
    // so». I conti tornano `null` quando la sorgente non ha risposto.
    // I numeri si scrivono all'italiana, come ovunque in Filo: il punto separa
    // le migliaia e la virgola i decimali (regola: tests/unit/numeriItaliani.test.mjs).
    function fsCifra(v, decimali) {
      if (typeof v !== 'number' || !Number.isFinite(v)) return String(v);
      return window.SN_NUMERI.cifra(v, decimali ? decimali : { min: 0, max: 3 });
    }
    function fsNum(v) { return v == null ? '—' : fsCifra(v); }
    // «Nome: conto», per ogni etichetta che porta un numero, compresi i
    // suggerimenti col mouse: lì il conto si leggeva «1200» e la legenda «1.200».
    function fsRigaConto(label, n) { return `${label}: ${fsNum(n)}`; }
    function fsRigaCritiche(n) { return n === 1 ? '1 critica' : `${fsNum(n)} critiche`; }

    /**
     * `sottoId`: il sottotitolo conta delle segnalazioni SUE, diverse da quelle
     * del numero grande, e si apre su quelle. Serve al riquadro delle
     * esplorazioni, dove il numero grande conta PARTENZE — che non sono
     * segnalazioni e non si aprono su niente — mentre la riga piccola conta i
     * ritrovamenti. Finché ad aprirsi era il riquadro intero, un numero che
     * diceva cinque apriva un elenco di uno, e il tasto destro sopra quel cinque
     * offriva «Mostra la segnalazione contata»
     * (patterns/un-numero-si-apre-su-cosa-ha-contato.md: un numero apre ciò che
     * HA contato, e dove non c'è niente da aprire la superficie non finge).
     */
    function fsTile(id, n, titolo, sotto, modo, sottoId) {
      const dettaglio = modo === 'espandi';
      const apribile = modo === 'apri';
      const aperto = dettaglio && scheda.fsAperto === id;
      // Un riquadro che si apre è un PULSANTE, tanto quando si espande qui sotto
      // quanto quando apre l'elenco delle segnalazioni. Finché il secondo era un
      // riquadro qualunque, il fuoco lo saltava: si apriva col mouse e col tasto
      // destro, e da tastiera quel numero non portava da nessuna parte, contro
      // la regola scritta in patterns/un-numero-si-apre-su-cosa-ha-contato.md
      // (clic, Invio o Spazio, tasto destro). Da pulsante, Invio e Spazio
      // diventano un clic da soli.
      const tag = (dettaglio || apribile) ? 'button' : 'div';
      const cls = 'mg-tile' + (dettaglio || apribile ? ' mg-tile--click' : '') + (aperto ? ' mg-tile--open' : '');
      // Se è un numero lo si decide sul valore crudo: dopo la formattazione
      // all'italiana «1.200» sarebbe ancora un numero per `Number()`, ma «12 ore»
      // no, ed è quello il caso che questa classe distingue.
      const testo = typeof n !== 'number' && !Number.isFinite(Number(n));
      n = fsNum(n);
      const spiega = FS_SPIEGA[id] ? ` title="${esc(FS_SPIEGA[id])}"` : '';
      // `data-fs-id` sta su TUTTI i riquadri (è il nome della cosa contata);
      // `data-fs-tile` solo su quelli che si aprono, perché è quello che
      // l'ascoltatore del clic cerca.
      return `<${tag} class="${cls}" data-fs-id="${esc(id)}"${spiega}`
        + `${tag === 'button' ? ' type="button"' : ''}`
        + `${dettaglio ? ` data-fs-tile="${esc(id)}" aria-expanded="${aperto}"` : ''}>`
        + `<span class="mg-tile-n${testo ? ' mg-tile-n--txt' : ''}">${esc(String(n))}</span>`
        + `<span class="mg-tile-t">${esc(titolo)}</span>`
        + (sotto
          ? (sottoId
            ? `<button type="button" class="mg-tile-sub mg-tile-sub--click" data-fs-id="${esc(sottoId)}"`
              + ` title="Mostra le segnalazioni contate">${esc(sotto)}</button>`
            : `<span class="mg-tile-sub">${esc(sotto)}</span>`)
          : '')
        + (dettaglio ? `<span class="mg-tile-more"><span class="mg-tile-caret">›</span>${aperto ? 'chiudi' : 'vedi il dettaglio'}</span>` : '')
        + (apribile ? '<span class="mg-tile-more"><span class="mg-tile-caret">›</span>vedi le segnalazioni</span>' : '')
        + `</${tag}>`;
    }

    // Un elenco a barre: etichetta, barra proporzionale, numero. Una riga che ha
    // delle segnalazioni dietro è un pulsante, e si apre su quelle: ogni numero
    // della scheda porta a cosa ha contato.
    function fsBars(voci, gruppo) {
      if (!voci.length) return '<p class="mg-fs-empty">Niente in questa finestra.</p>';
      const max = Math.max.apply(null, voci.map((v) => v.n)) || 1;
      return '<ul class="mg-bars">' + voci.map((v) => {
        const apribile = !!((v.ids && v.ids.length) || (v.mancanti && v.mancanti.length));
        const tag = apribile ? 'button' : 'div';
        return `<li><${tag} class="mg-bar-row${apribile ? ' mg-bar-row--click' : ''}"`
          + ` data-fs-bar="${esc(v.key)}"${gruppo ? ` data-fs-bargroup="${esc(gruppo)}"` : ''}`
          + (apribile ? ` type="button" title="${esc(`Mostra le ${v.n === 1 ? 'segnalazione contata' : 'segnalazioni contate'}`)}"` : '')
          + '>'
          + `<span class="mg-bar-label" title="${esc(v.label)}">${esc(v.label)}</span>`
          + `<span class="mg-bar-track"><span class="mg-bar-fill" style="width:${Math.round((v.n / max) * 100)}%"></span></span>`
          + `<span class="mg-bar-n">${esc(fsNum(v.n))}</span></${tag}></li>`;
      }).join('') + '</ul>';
    }

    function fsDettaglio(stat) {
      if (scheda.fsAperto === 'ricevuti') {
        return { titolo: 'Feedback ricevuti, divisi per categoria', html: fsBars(stat.ricevuti.categorie, 'categorie')
          + '<h4 style="margin-top:14px">…e per chi li ha mandati</h4>'
          + fsBars(stat.ricevuti.creatori.map((c) => ({
            key: c.kind, n: c.n, ids: c.ids, label: fsEtichettaCreatore(c.kind),
          })), 'creatori')
          + ((stat.ricevuti.ruoliRoutine || []).length
            ? '<h4 style="margin-top:14px">…e le routine, per ruolo</h4>'
              + fsBars(stat.ricevuti.ruoliRoutine.map((r) => ({ key: r.key, n: r.n, ids: r.ids, label: fsEtichettaRuolo(r.key) })), 'ruoliRoutine')
            : '') };
      }
      if (scheda.fsAperto === 'lavorati') {
        return { titolo: 'Dove sono arrivati, oggi', html: fsBars(stat.lavorati.stati, 'stati') };
      }
      if (scheda.fsAperto === 'audit') {
        // Tre numeri in un riquadro solo: aperto, diventano tre righe, e ognuna
        // porta alle segnalazioni che ha contato come tutte le altre.
        return { titolo: 'Il controllo di sicurezza sui lavori di questa finestra', html: fsBars([
          { key: 'pass',    n: stat.audit.pass,    ids: stat.auditIds.pass,    label: 'Passati' },
          { key: 'fail',    n: stat.audit.fail,    ids: stat.auditIds.fail,    label: 'Bocciati' },
          { key: 'saltato', n: stat.audit.saltato, ids: stat.auditIds.saltato, label: 'Saltati da te' },
        ].filter((v) => v.n > 0), 'audit') };
      }
      if (scheda.fsAperto === 'lanci') {
        // Un lancio non è una segnalazione: qui non c'è niente da aprire, e
        // infatti le righe non fanno finta di essere pulsanti.
        return { titolo: 'Lanci per mestiere', html: fsBars(stat.lanci.perRuolo.map((r) => ({
          key: r.role, n: r.n, label: roleLabel(r.role),
        })), 'ruoli') };
      }
      return null;
    }

    // Quali riquadri si aprono qui sotto: i tre in cima. Il quarto pannello
    // ('audit') vive sotto l'altra fila, e senza questa distinzione la sua
    // ripartizione compariva in mezzo ai riquadri sbagliati.
    const FS_DETTAGLI_TILES = ['ricevuti', 'lavorati', 'lanci'];

    // Quali riquadri si aprono qui sotto, sul conto di ADESSO. La leggono chi
    // disegna e chi tiene aperto il pannello: un riquadro che non si apre più
    // perde anche «chiudi», e il suo pannello restava lì senza uscita (#997).
    function fsEspandibili(stat) {
      const ko = stat.copertura.registroLetto === false;
      const a = stat.audit;
      return {
        ricevuti: stat.copertura.feedbackLetti !== false,
        lavorati: !ko,
        lanci: !ko,
        audit: ((a.pass || 0) + (a.fail || 0) + (a.saltato || 0)) > 0,
      };
    }

    function renderFsTiles(stat) {
      const det = FS_DETTAGLI_TILES.includes(scheda.fsAperto) ? fsDettaglio(stat) : null;
      const esp = fsEspandibili(stat);
      // Col registro non letto i tre riquadri che ne vivono non hanno un numero.
      // Il trattino da solo non basta: lo dicono anche sul riquadro, perché la
      // riga sopra sta in dodici pixel e il numero grande ne ha trenta.
      const ko = stat.copertura.registroLetto === false;
      const noto = ko ? 'registro delle routine non letto' : '';
      const fbKo = stat.copertura.feedbackLetti === false;
      mgFsTiles.innerHTML = [
        fsTile('ricevuti', stat.ricevuti.totale, 'Feedback ricevuti',
          fbKo ? 'segnalazioni non lette' : '', esp.ricevuti ? 'espandi' : false),
        // «in tutto» prometteva un totale che questo numero non ha: conta le
        // verifiche partite DENTRO la finestra, mentre la torta qui sotto conta
        // le critiche di un lavoro su tutto il registro. Con una finestra
        // stretta le due cose si contraddicevano a vista («1 verifica in tutto»
        // sopra, «2 critiche» sotto, stesso lavoro).
        fsTile('lavorati', stat.lavorati.totale, 'Feedback lavorati',
          ko ? noto : (stat.lavorati.verifiche
            ? `${fsNum(stat.lavorati.verifiche)} ${stat.lavorati.verifiche === 1 ? 'verifica partita' : 'verifiche partite'} in questa finestra`
            : ''), esp.lavorati ? 'espandi' : false),
        // Il numero grande conta PARTENZE dell'esplorazione: non sono
        // segnalazioni e non si aprono su niente, quindi il riquadro non promette
        // di aprirsi. A portare alle segnalazioni è la riga piccola, che è
        // l'unica delle due a contarle.
        fsTile('prober', stat.prober.lanciati, 'Esplorazioni lanciate',
          // I ritrovamenti vengono dalle segnalazioni: quelli si sanno lo stesso.
          (ko ? noto + ' · ' : '')
            + (fbKo
              ? 'segnalazioni dell\'esploratore non lette'
              : `${fsNum(stat.prober.ritrovamenti)} ${stat.prober.ritrovamenti === 1 ? 'segnalazione' : 'segnalazioni'} dall'esploratore`),
          false,
          stat.prober.ritrovamentiIds.length ? 'proberTrovate' : ''),
        fsTile('lanci', stat.lanci.totale, 'Lanci delle routine', ko ? noto : '', esp.lanci ? 'espandi' : false),
      ].join('') + (det
        ? `<div class="mg-fs-detail"><h4>${esc(det.titolo)}</h4>${det.html}</div>`
        : '');
    }

    // ── La torta dei giri ────────────────────────────────────────────────────
    // SVG a mano, una fetta per gruppo con `data-group` (così uno spec può
    // asserire QUALI fette ci sono e quanto valgono) e un buco al centro dove
    // sta la media — la risposta alla domanda che il grafico pone.
    function renderFsPie(stat) {
      const NS = 'http://www.w3.org/2000/svg';
      const fette = stat.giri.fette;
      const totale = fette.reduce((s, f) => s + f.n, 0);
      mgFsPie.innerHTML = '';
      mgFsLegend.innerHTML = '';

      // Chi entra nella torta e chi no, detto dove si guarda. I lavori ancora in
      // mezzo al giro restano fuori: le loro critiche possono ancora aumentare, e
      // contarli fra i «passati subito» faceva dire alla scheda che il lavoro più
      // aperto di tutti era il più economico.
      const aperti = stat.giri.aperti;
      const ignoti = stat.giri.ignoti;
      const senzaGiri = stat.giri.senzaGiri;
      const statoIgnoto = stat.giri.statoIgnoto || 0;
      // Ogni numero di questa frase è un conto come gli altri e si apre su ciò
      // che ha contato: erano gli ultimi rimasti muti, e il caso più comune —
      // il registro conserva solo le ultime esecuzioni — finisce proprio qui.
      const coda = [];
      const numeroApribile = (chiave, n) => fsContoInFrase(chiave, n, fsNum(n));
      if (aperti) coda.push(`${numeroApribile('aperti', aperti)} ${aperti === 1 ? 'lavoro è ancora in mezzo al giro e non entra' : 'lavori sono ancora in mezzo al giro e non entrano'} nel conto.`);
      // Senza la chiave dell'owner lo stato non si legge, e dove sia arrivato
      // quel lavoro è proprio la domanda a cui la torta risponde: si dichiara,
      // invece di darlo per ancora aperto (che su un lavoro già chiuso è il
      // contrario del vero).
      if (statoIgnoto) {
        coda.push(`${numeroApribile('statoIgnoto', statoIgnoto)} ${statoIgnoto === 1
          ? 'lavoro ha lo stato cifrato e non leggibile con questa chiave: dov\'è arrivato non si sa, quindi resta fuori dal conto.'
          : 'lavori hanno lo stato cifrato e non leggibile con questa chiave: dove sono arrivati non si sa, quindi restano fuori dal conto.'}`);
      }
      if (senzaGiri) coda.push(`${numeroApribile('senzaGiri', senzaGiri)} ${senzaGiri === 1 ? 'lavoro ha avuto il via libera ma le sue verifiche sono più vecchie del registro' : 'lavori hanno avuto il via libera ma le loro verifiche sono più vecchie del registro'}: quanto ${senzaGiri === 1 ? 'è costato' : 'sono costati'} non si sa.`);
      if (ignoti) coda.push(`${numeroApribile('ignoti', ignoti)} ${ignoti === 1 ? 'lavoro non è' : 'lavori non sono'} fra le segnalazioni caricate, quindi non se ne conosce l'esito.`);
      // La frase diceva «su tutta la storia del lavoro», e la riga in cima alla
      // scheda diceva il contrario: il registro tiene le ultime esecuzioni, e i
      // giri più vecchi di così non si contano. Due frasi opposte sulla stessa
      // schermata, con la media che passava per esatta.
      // Il registro non si è letto: questa sezione non ha guardato niente, e
      // dirlo è tutto quello che può fare. Scrivere «nessun lavoro verificato»
      // sarebbe un'affermazione su dati che non ha letto nessuno.
      const registroKo = stat.copertura.registroLetto === false;
      if (registroKo) {
        mgFsPieHint.textContent = 'Quanto è costato ogni lavoro si conta sul registro delle esecuzioni delle routine, '
          + 'e quel registro non si è letto: finché non torna, qui non c\'è niente da contare.';
        fsTortaVuota('Il registro delle esecuzioni non si è letto, quindi quanto è costato ogni lavoro non si sa.');
        return;
      }
      // La porta gemella: dove sia arrivato ogni lavoro sta sulla sua
      // segnalazione, e le segnalazioni non si sono lette.
      if (stat.copertura.feedbackLetti === false) {
        mgFsPieHint.textContent = 'Dove è arrivato ogni lavoro si legge sulla sua segnalazione, '
          + 'e le segnalazioni non si sono lette: finché non tornano, qui non c\'è niente da contare.';
        fsTortaVuota('Le segnalazioni non si sono lette, quindi quanto è costato ogni lavoro non si sa.');
        return;
      }
      const soloRegistro = stat.copertura.logCorto
        ? `Si contano i giri che il registro conserva, che parte dal ${FS.dataBreve(stat.copertura.logDa)}: un lavoro cominciato prima può risultare più economico di quanto è stato. `
        : 'Le critiche si contano su tutta la storia del lavoro che il registro conserva, anche i giri successi fuori dalla finestra. ';
      mgFsPieHint.innerHTML = esc('Un lavoro esce dal giro automatico quando la verifica non ha più niente da ridire. '
        + 'Ogni verifica in più è una critica che l\'ha rimandato indietro. '
        + soloRegistro
        + 'Quelli fermati aspettano una tua decisione e non entrano nella media. ')
        + coda.join(' ');

      if (!totale) {
        fsTortaVuota(aperti
          ? 'Nessun lavoro è ancora arrivato al via libera in questa finestra.'
          : (statoIgnoto
            ? 'Lo stato di questi lavori non si legge con questa chiave.'
            : 'Nessun lavoro verificato in questa finestra.'));
        return;
      }
      fsTortaVisibile(true);

      const cx = 100, cy = 100, r = 92, rInt = 58;
      if (fette.length === 1) {
        // Un gruppo solo: un anello pieno. L'arco da 0 a 2π collasserebbe.
        const c = document.createElementNS(NS, 'circle');
        c.setAttribute('cx', cx); c.setAttribute('cy', cy);
        c.setAttribute('r', (r + rInt) / 2);
        c.setAttribute('fill', 'none');
        c.setAttribute('stroke', FS_COLORI[fette[0].key] || FS_COLORI.g0);
        c.setAttribute('stroke-width', r - rInt);
        c.dataset.group = fette[0].key;
        c.dataset.n = fette[0].n;
        const t0 = document.createElementNS(NS, 'title');
        t0.textContent = fsRigaConto(fette[0].label, fette[0].n);
        c.appendChild(t0);
        mgFsPie.appendChild(c);
      } else {
        let ang = -Math.PI / 2;   // si parte da ore 12
        for (const f of fette) {
          const next = ang + (f.n / totale) * Math.PI * 2;
          const p = document.createElementNS(NS, 'path');
          p.setAttribute('d', fsAnello(cx, cy, r, rInt, ang, next));
          p.setAttribute('fill', FS_COLORI[f.key] || FS_COLORI.g0);
          p.dataset.group = f.key;
          p.dataset.n = f.n;
          const el = document.createElementNS(NS, 'title');
          el.textContent = fsRigaConto(f.label, f.n);
          p.appendChild(el);
          mgFsPie.appendChild(p);
          ang = next;
        }
      }

      const media = stat.giri.media;
      mgFsPieMid.innerHTML = media == null
        ? '<span>Nessun via libera in questa finestra</span>'
        : `<b>${esc(fsCifra(media, 1))}</b><span>critiche in media prima del via libera</span>`;

      mgFsLegend.innerHTML = fette.map((f) => `<li data-group="${esc(f.key)}" tabindex="0" role="button"`
        + ` title="${esc(`Mostra ${f.n === 1 ? 'la segnalazione contata' : 'le segnalazioni contate'}`)}">`
        + `<span class="mg-fs-sw" style="background:${FS_COLORI[f.key] || FS_COLORI.g0}"></span>`
        + `<span>${esc(f.label)}</span>`
        + `<span class="mg-fs-legend-n">${esc(fsNum(f.n))}</span></li>`).join('');
    }

    // Lo stato vuoto della sezione: la ciambella si TOGLIE invece di lasciare un
    // quadrato bianco di 200×200 con dentro, nel buco di un anello che non c'è,
    // la frase mandata a capo tre volte. La spiegazione va dove la si cerca,
    // sotto il titolo della sezione, e una volta sola.
    function fsTortaVisibile(on) {
      const box = mgFsPie && mgFsPie.closest('.mg-fs-pie');
      if (box) box.hidden = !on;
      if (mgFsPieVuoto) mgFsPieVuoto.hidden = on;
    }
    function fsTortaVuota(frase) {
      mgFsPieMid.innerHTML = '';
      mgFsLegend.innerHTML = '';
      if (mgFsPieVuoto) mgFsPieVuoto.textContent = frase;
      fsTortaVisibile(false);
    }

    // Una fetta di ANELLO: arco esterno in senso orario, arco interno indietro.
    function fsAnello(cx, cy, r, ri, start, end) {
      const grande = end - start > Math.PI ? 1 : 0;
      const x1 = cx + r * Math.cos(start), y1 = cy + r * Math.sin(start);
      const x2 = cx + r * Math.cos(end),   y2 = cy + r * Math.sin(end);
      const x3 = cx + ri * Math.cos(end),  y3 = cy + ri * Math.sin(end);
      const x4 = cx + ri * Math.cos(start), y4 = cy + ri * Math.sin(start);
      return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 ${grande} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} `
        + `L${x3.toFixed(2)} ${y3.toFixed(2)} A${ri} ${ri} 0 ${grande} 0 ${x4.toFixed(2)} ${y4.toFixed(2)} Z`;
    }

    // I due esiti che il grafico non racconta da solo: quanti sono stati fermati
    // e passati all'owner, e quanti sono passati lasciando indietro dei rilievi.
    function renderFsEsiti(stat) {
      const voce = (key, n, testo) => {
        const apribile = n > 0;
        return `<div class="mg-fs-esito${apribile ? ' mg-fs-esito--click' : ''}" data-fs-esito="${esc(key)}"`
          + (apribile ? ` tabindex="0" role="button" title="${esc(`Mostra ${n === 1 ? 'la segnalazione contata' : 'le segnalazioni contate'}`)}"` : '')
          + `><b>${esc(fsNum(n))}</b>${testo}</div>`;
      };
      mgFsEsiti.innerHTML = [
        voce('fermati', stat.giri.fermati, 'fermati: il giro automatico non ce l\'ha fatta e aspettano te'),
        voce('rimandati', stat.giri.rimandati, 'passati lasciando indietro dei rilievi, raccolti in una segnalazione derivata'),
        voce('aperti', stat.giri.aperti, 'ancora in mezzo al giro: quanto costeranno non si sa ancora'),
      ].join('');
    }

    // ── L'andamento nel tempo ────────────────────────────────────────────────
    // Il passo lo sceglie il conto sulla lunghezza della finestra, e va fino
    // all'anno: un elenco che si fermava al mese faceva scrivere «Una colonna
    // per undefined» su ogni finestra scritta a mano più lunga di dieci anni.
    // Il ripiego sul nome tecnico vale per il passo che verrà aggiunto dopo.
    const FS_PASSO_LABEL = { giorno: 'giorno', settimana: 'settimana', mese: 'mese', anno: 'anno' };
    function renderFsTrend(stat) {
      const serie = stat.ricevuti.serie;
      const punti = serie.punti;
      mgFsTrendHint.textContent = punti.length
        ? `Una colonna per ${FS_PASSO_LABEL[serie.passo] || serie.passo}: quante segnalazioni sono arrivate.`
        : '';
      if (!punti.length) {
        mgFsTrend.innerHTML = '';
        mgFsTrend.style.maxWidth = '';
        mgFsTrendAxis.style.maxWidth = '';
        mgFsTrendAxis.innerHTML = '<span class="mg-fs-empty">Nessuna segnalazione in questa finestra.</span>';
        return;
      }
      const max = Math.max.apply(null, punti.map((p) => p.n)) || 1;
      // Il tetto di larghezza delle colonne serve solo quando sono UNA o DUE:
      // lì senza tetto una colonna diventa un blocco a tutta pagina. Da tre in
      // su le colonne si allargano e riempiono il riquadro — sette colonne larghe
      // sono un grafico settimanale normale, mentre col tetto acceso fin sotto
      // le otto «7 giorni» disegnava in un angolo e lasciava bianco il 72% del
      // riquadro.
      //
      // E quando il tetto è acceso, il disegno e la SCALA devono stare sullo
      // stesso pezzo di riquadro: la riga delle date è giustificata agli estremi,
      // quindi con le colonne rimpicciolite la data di fine finiva a mezzo metro
      // di schermo dall'ultima colonna che nominava. Si stringono tutti e due
      // alla larghezza davvero disegnata.
      const poche = punti.length < 3;
      const disegnato = punti.length * 48 + (punti.length - 1) * 2;
      mgFsTrend.classList.toggle('mg-fs-trend--poche', poche);
      mgFsTrend.style.maxWidth = poche ? `${disegnato}px` : '';
      // La riga delle date non scende sotto una misura leggibile: con una colonna
      // sola, stretta a 48 pixel, la data e la punta si accavallavano.
      if (mgFsTrendAxis) mgFsTrendAxis.style.maxWidth = poche ? `${Math.max(disegnato, 240)}px` : '';
      // Una colonna per periodo della finestra, anche per i periodi vuoti: il
      // silenzio è metà di quello che un grafico degli arrivi deve far vedere.
      // Un periodo a zero non è un pulsante (dietro non c'è niente da aprire) e
      // resta una tacca sulla linea di base, non una colonnina che sembra un uno.
      mgFsTrend.innerHTML = punti.map((p) => {
        const titolo = esc(fsRigaConto(p.label, p.n));
        // Una colonna vuota non è un pulsante (dietro non c'è niente da aprire)
        // ma resta un periodo: il tasto destro le offre «Restringi la finestra a
        // questo periodo» come a quelle piene. Guardare da vicino un silenzio è
        // un modo legittimo di usare questo grafico, e due colonne identiche che
        // rispondevano in due modi erano l'asimmetria di sempre.
        if (!p.n) return `<span class="mg-fs-trend-col mg-fs-trend-col--zero" data-fs-punto="${esc(p.chiave)}" title="${titolo}"></span>`;
        return `<button type="button" class="mg-fs-trend-col" data-fs-punto="${esc(p.chiave)}"`
          + ` style="height:${Math.max(4, Math.round((p.n / max) * 100))}%"`
          + ` title="${titolo}"></button>`;
      }).join('');
      // Le date si scrivono come nel resto della scheda (25/8/2026), non nella
      // forma tecnica con cui le colonne sono raggruppate.
      // Con un solo punto i due estremi sono la stessa data: scriverla due volte
      // sembra un errore di conto, non una scala.
      const ultimo = punti[punti.length - 1];
      mgFsTrendAxis.innerHTML = `<span>${esc(punti[0].label)}</span>`
        + `<span>punta: ${esc(fsNum(max))}</span>`
        + (ultimo.chiave === punti[0].chiave ? '<span></span>' : `<span>${esc(ultimo.label)}</span>`);
    }

    // ── Tempi, controllo di sicurezza, arenamenti ────────────────────────────
    function renderFsAltro(stat) {
      const t = stat.tempi;
      // Anche qui ogni numero che ha contato delle segnalazioni si apre su
      // quelle: erano gli ultimi quattro rimasti muti.
      const ko = stat.copertura.registroLetto === false;
      const noto = 'registro delle routine non letto';
      // Senza segnalazioni lette, l'esito del controllo e gli arenamenti (che
      // stanno sui documenti dei lavori) non si sanno: trattino e motivo.
      const fbKo = stat.copertura.feedbackLetti === false;
      const nonLetti = stat.audit.nonLetti || 0;
      let auditSotto = `${fsNum(stat.audit.fail)} bocciati · ${fsNum(stat.audit.saltato)} saltati da te`;
      if (ko) auditSotto = noto;
      else if (fbKo) auditSotto = 'segnalazioni non lette';
      else if (nonLetti) auditSotto = `esito non letto su ${fsNum(nonLetti)} ${nonLetti === 1 ? 'lavoro' : 'lavori'}`;
      const det = scheda.fsAperto === 'audit' ? fsDettaglio(stat) : null;
      mgFsAltro.innerHTML = [
        fsTile('attesa', FS.durata(t.presaInCarico.mediana), 'Attesa prima che tu lo prendessi in mano',
          stat.copertura.feedbackLetti === false
            ? 'segnalazioni non lette'
            : (t.presaInCarico.n ? `mediana su ${fsNum(t.presaInCarico.n)}` : 'nessuno preso in mano qui'),
          t.presaInCarico.ids.length ? 'apri' : false),
        fsTile('durata', FS.durata(t.lavorazione.mediana), 'Durata di una lavorazione',
          ko ? noto : (t.lavorazione.n ? `mediana su ${fsNum(t.lavorazione.n)}` : 'nessuna lavorazione chiusa qui'),
          t.lavorazione.ids.length ? 'apri' : false),
        // Il controllo di sicurezza e gli arenamenti si leggono sulle lavorazioni
        // della finestra, e quali siano lo dice il registro: senza, non sono zero.
        // La riga piccola dei lavori senza esito letto si apre su quelli.
        fsTile('audit', stat.audit.pass, 'Controlli di sicurezza passati', auditSotto,
          fsEspandibili(stat).audit ? 'espandi' : false,
          !ko && !fbKo && nonLetti ? 'auditNonLetti' : ''),
        // Il numero grande conta ARENAMENTI: una segnalazione arenata due volte
        // ne vale due, quindi non è un conto di segnalazioni e non si apre.
        // Ad aprirle è la riga piccola, come nel riquadro delle esplorazioni.
        fsTile('arenati', stat.arenati.lavorazioni, 'Lavorazioni arenate e rimesse in coda',
          ko ? noto : fbKo ? 'segnalazioni non lette' : (stat.arenati.feedback
            ? `su ${fsNum(stat.arenati.feedback)} ${stat.arenati.feedback === 1 ? 'segnalazione' : 'segnalazioni'}`
            : 'nessuna'),
          false,
          stat.arenati.ids.length ? 'arenatiFeedback' : ''),
      ].join('') + (det
        ? `<div class="mg-fs-detail"><h4>${esc(det.titolo)}</h4>${det.html}</div>`
        : '');
    }

    return {
      renderFsBars, renderFsNota, fsEtichettaCreatore, fsEtichettaRuolo, fsGruppoAcceso, fsNum, fsRigaCritiche,
      fsEspandibili, renderFsTiles, renderFsPie, renderFsEsiti, renderFsTrend, renderFsAltro,
    };
  }

  window.SN_MANAGE_STATISTICHE_DISEGNI = { init };
})();
