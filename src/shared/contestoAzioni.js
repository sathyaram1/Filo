// Cosa hanno portato nel contesto del modello le azioni di un compito: testo di altri, dati del computer, indirizzi visti,
// ognuno con la sua provenienza. Lo leggono le regole d'uscita (urlExfil.js), che ne riesportano i nomi.
// Sentinella: tests/unit/autonomia.test.mjs (ogni fonte di classe 3 o più del registro ha qui il suo ramo, e viceversa).

(function (global) {
  'use strict';

  const MAX_LETTO = 2000000; // tetto di calcolo: i pezzi più recenti restano

  // Un link come lo si confronta: senza frammento né barra finale, dominio minuscolo.
  function chiaveLink(url) {
    const raw = String(url || '').trim();
    try {
      const u = new URL(raw);
      return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`;
    } catch (_) { return raw.replace(/#.*$/, '').replace(/\/+$/, ''); }
  }

  function hostDi(url) {
    try { return new URL(url).hostname; } catch (_) { return String(url || '').slice(0, 80); }
  }

  // La provenienza di un segreto letto da una pagina: la frase è per l'utente, e il registro dei segreti letti la
  // riconosce da qui per sapere che può essere dell'utente (#810.8). Una frase nuova si aggiunge qui, non altrove.
  // Sentinella: tests/unit/usciteSegreti.test.mjs.
  const FONTI_DI_PAGINA = Object.freeze({ conSito: 'dalla pagina', senzaSito: 'dalla pagina', busta: 'da una pagina', letta: 'da una pagina letta' });
  function fonteDallaPagina(host, senzaSito = FONTI_DI_PAGINA.senzaSito) {
    return host ? `${FONTI_DI_PAGINA.conSito} ${host}` : senzaSito;
  }
  function fonteDiPagina(fonte) {
    const f = String(fonte || '');
    return Object.values(FONTI_DI_PAGINA).includes(f) || f.startsWith(`${FONTI_DI_PAGINA.conSito} `);
  }

  // Il testo di altri che il contesto di un turno porta senza passare da un'azione (#2293, #2305): titoli delle pagine e
  // delle schede, nomi di reti e dispositivi, testi salvati. Un gruppo per sezione, con la sua fonte (`daFuori` di
  // filoState.js e filoTrattoVivo.js). Accende testo di sconosciuti, ma non è una fonte del compito: contarlo nei
  // livelli di autonomia è una scelta dell'owner (domanda aperta su #2293).
  const DAI_SITI = 'CONTESTO_DAI_SITI';
  function testoDeiSitiComeAzione(gruppi) {
    const dalContesto = (Array.isArray(gruppi) ? gruppi : [])
      .map((g) => ({ testo: (Array.isArray(g && g.testi) ? g.testi : []).filter((t) => typeof t === 'string' && t.trim()).join('\n'), fonte: String((g && g.fonte) || '') }))
      .filter((g) => g.testo);
    return dalContesto.length ? { type: DAI_SITI, _executed: true, _output: { dalContesto } } : null;
  }

  const AGITE = new Set(['ELEMENTI_PAGINA', 'CLICCA', 'SCRIVI_NELLA_PAGINA']);
  const paginaAgita = (type) => AGITE.has(type);
  // Quello che un gesto dentro una pagina ha riportato del sito (#575). Il valore riletto da un campo conta solo se non è
  // quello che Filo ci ha scritto: lì l'ha cambiato il sito. Il motore lo taglia coi puntini (motorePagina.js, `corto`).
  function testoDelSito(action, out) {
    const testo = (v) => (typeof v === 'string' ? v : '');
    const unaRiga = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
    const letti = [testo(out.titolo), testo(out.testo), testo(out.etichetta), testo(out.indirizzo), testo(out.cliccato),
      ...(Array.isArray(out.voci) ? out.voci.map(testo) : [])];
    const valore = unaRiga(testo(out.valore));
    const scritto = unaRiga(action && (action.testo ?? action.text));
    const intero = valore === scritto || (valore.endsWith('…') && scritto.startsWith(valore.slice(0, -1)));
    // Una casella risponde con le parole di Filo, non del sito.
    if (valore && !intero && valore !== 'scelta' && valore !== 'non scelta') letti.push(valore);
    return letti.filter((t) => t.trim()).join('\n');
  }

  // Dalle azioni viste dal modello, turni passati compresi: `letto` = dati del computer, `nonFidato` = è entrato testo
  // scritto da altri, `linkNoti` = gli indirizzi dei risultati di ricerca, `esterni` = i
  // pezzi scritti da altri con da dove vengono (la riga di un blocco li nomina, #810), `scritto` = le conversazioni
  // ripescate, dove stanno le parole dell'utente fuori dalla finestra (#868.6), `salvate` = le pagine di «Aperti per
  // dopo» lette (#845).
  // `letture`: ogni pezzo letto con da dove veniva (`da`, e `app`/`finestra` per le altre applicazioni): chi scrive in
  // un'altra applicazione non chiede per ciò che rimette dove l'ha preso (#783). Vive col contesto del compito.
  function contestoDaAzioni(actions) {
    const letture = [];
    const leggi = (origine, ...testi) => { for (const t of testi) letture.push({ testo: t, ...origine }); };
    const conversazioni = [];
    const salvate = [];
    let nonFidato = false;
    const linkNoti = new Set();
    const esterni = [];
    const testo = (v) => (typeof v === 'string' ? v : '');
    const daFuori = (t, fonte) => { if (t.trim()) esterni.push({ testo: t, fonte }); };
    for (const a of Array.isArray(actions) ? actions : []) {
      const type = String((a && a.type) || '').toUpperCase();
      if (type === 'RINOMINA_FILE') {
        // I nomi nuovi nascono dall'inizio dei file: tornano al modello anche mentre la rinomina aspetta l'OK, senza esito.
        const nomi = [].concat(a._proposte, a._output && a._output.rinominati).filter(Boolean)
          .map((x) => `${testo(x.prima)}\n${testo(x.nome)}`).filter((t) => t.trim());
        if (nomi.length) {
          nonFidato = true;
          leggi({ da: "dall'inizio dei file da rinominare" }, ...nomi);
          daFuori(nomi.join('\n'), "dall'inizio dei file da rinominare");
        }
      }
      // Prima dell'esito: la scritta del pulsante arriva al modello già con la domanda (#1829).
      if (type === 'SCARICA_FILE') {
        if (!global.SN_AGIRE_PAGINA && typeof require === 'function') require('./agirePagina.js');
        const t = global.SN_AGIRE_PAGINA.testiDelloScaricamento(a).join('\n');
        if (t) { nonFidato = true; daFuori(t, fonteDallaPagina(a.url ? hostDi(a.url) : '', FONTI_DI_PAGINA.letta)); }
      }
      const out = a && a._output;
      if (!out || typeof out !== 'object') continue;
      // Testo venuto da fuori che il filo riporta (#868), da qualunque azione: la lettura che era.
      for (const x of Array.isArray(out.daFuori) ? out.daFuori : []) {
        const t = testo(x && x.testo);
        if (t.trim()) { nonFidato = true; leggi({ da: testo(x.fonte) || 'da fuori' }, t); daFuori(t, testo(x.fonte) || 'da fuori'); }
      }
      if (type === DAI_SITI) {
        for (const x of Array.isArray(out.dalContesto) ? out.dalContesto : []) {
          const t = testo(x && x.testo);
          if (t.trim()) { nonFidato = true; daFuori(t, testo(x.fonte) || 'dalle pagine visitate'); }
        }
      } else if (['BLUETOOTH', 'WIFI', 'VOLUME', 'BATTERIA', 'LEGGI_COMPUTER'].includes(type)) {
        // I nomi di reti e dispositivi li sceglie chi li possiede, anche un vicino (#2305), e quello di una scheda che
        // suona il suo sito (#2406): come nella sezione SISTEMA. Quelli di programmi e schede che consumano (#2407), chi li ha fatti.
        if (!global.SN_SISTEMA && typeof require === 'function') require('./sistema.js');
        const nomi = global.SN_SISTEMA.nomiLetti(out);
        if (nomi.length) { nonFidato = true; daFuori(nomi.join('\n'), global.SN_SISTEMA.fonteNomi(type)); }
      } else if (type === 'ESEGUI_COMANDO') {
        if (out.blocked) continue;
        const t = `${testo(out.stdout)}\n${testo(out.stderr)}`;
        if (t.trim()) { nonFidato = true; leggi({ da: "dall'output di un comando" }, t); daFuori(t, "dall'output di un comando"); }
      } else if (type === 'VEDI_SCHERMO') {
        // #778 — quello che si vede in una finestra (e i titoli delle finestre aperte) l'hanno scritto altri.
        const elenco = (Array.isArray(out.elenco) ? out.elenco : []).map((v) => testo(v && v.nome)).filter((n) => n.trim());
        const titoli = [testo(out.finestra), ...elenco].filter((t) => t.trim()).join('\n');
        const t = [testo(out.testo), titoli].filter((x) => x.trim()).join('\n');
        if (t.trim()) { nonFidato = true; daFuori(t, 'da una finestra guardata sullo schermo'); }
        // Di una cattura si sa la finestra, non l'applicazione: si rimette senza chiedere solo nella stessa finestra.
        const vista = [testo(out.testo), testo(out.finestra)].filter((x) => x.trim()).join('\n');
        const f = testo(out.finestra).trim();
        if (vista.trim()) leggi(f ? { da: 'dalla finestra', nome: f, finestra: f } : { da: 'da una finestra guardata sullo schermo' }, vista);
        for (const n of elenco) leggi({ da: 'dalla finestra', nome: n, finestra: n }, n);
      } else if (type === 'USA_COMPUTER') {
        // #781 — i controlli e i titoli di un'altra applicazione l'hanno scritti altri: come l'uscita di un comando.
        const elenco = (Array.isArray(out.elenco) ? out.elenco : []).filter(Boolean)
          .map((v) => ({ app: testo(v.applicazione).trim(), t: `${testo(v.applicazione)} ${testo(v.titolo)}` })).filter((v) => v.t.trim());
        const titoli = [testo(out.finestra), ...elenco.map((v) => v.t)].filter((t) => t.trim()).join('\n');
        const t = [testo(out.albero), titoli].filter((x) => x.trim()).join('\n');
        if (t.trim()) { nonFidato = true; daFuori(t, "da una finestra di un'altra applicazione"); }
        const dallApp = (app) => (app ? { da: "dall'applicazione", nome: app, app } : { da: "da una finestra di un'altra applicazione" });
        const finestra = [testo(out.albero), testo(out.finestra)].filter((x) => x.trim()).join('\n');
        if (finestra.trim()) leggi(dallApp(testo(out.applicazione).trim()), finestra);
        for (const v of elenco) leggi(dallApp(v.app), v.t);
      } else if (type === 'LEGGI_DOCUMENTO') {
        if (testo(out.text)) {
          nonFidato = true;
          leggi(testo(out.name).trim() ? { da: 'dal documento', nome: testo(out.name).trim() } : { da: 'da un documento' }, out.text);
          daFuori(out.text, 'da un documento');
        }
      } else if (type === 'CERCA_DOCUMENTI') {
        const trovati = (Array.isArray(out.risultati) ? out.risultati : []).filter(Boolean)
          .map((r) => `${testo(r.nome)}\n${testo(r.percorso)}\n${testo(r.inizio)}\n${testo(r.squarcio)}`);
        if (trovati.length) { nonFidato = true; leggi({ da: 'dai documenti trovati sul disco' }, ...trovati); daFuori(trovati.join('\n'), 'dai documenti trovati sul disco'); }
      } else if (type === 'LEGGI_FILE') {
        leggi(testo(out.title).trim() ? { da: "dal file dell'Editor", nome: testo(out.title).trim() } : { da: "da un file dell'Editor" }, testo(out.text));
      } else if (type === 'CERCA_CHAT') {
        nonFidato = true;
        const letti = [testo(out.title), testo(out.transcript)];
        for (const r of Array.isArray(out.results) ? out.results : []) {
          if (r) letti.push(`${testo(r.title)}\n${testo(r.snippet)}`);
        }
        conversazioni.push(...letti);
        // I cambi del filo sono dati del computer; le pagine visitate si riaprono tali e quali, come i link di
        // una ricerca, e quello che ci hanno scritto i siti conta come testo di fuori (#868).
        for (const c of Array.isArray(out.cambi) ? out.cambi : []) if (c) letti.push(testo(c.frase));
        leggi({ da: 'da una conversazione archiviata' }, ...letti);
        daFuori(letti.filter(Boolean).join('\n'), 'da una conversazione archiviata');
        const pagine = (Array.isArray(out.pagine) ? out.pagine : []).filter(Boolean);
        for (const p of pagine) if (p.url) linkNoti.add(chiaveLink(p.url));
        daFuori(pagine.map((p) => `${testo(p.title)}\n${testo(p.url)}\n${testo(p.riassunto)}`).join('\n'), 'dalle pagine visitate');
      } else if (type === 'ESPANDI_FILO') {
        // Il grezzo di quelle ore: pagine e risposte nate da testo di altri sono di fuori, come la prima volta; le sole
        // parole dell'utente e di Filo no (la stessa regola di fonte in actionLevels.js).
        const t = testo(out.testo);
        conversazioni.push(t);
        leggi({ da: 'dal filo riletto' }, t);
        if (t.trim() && (out.esterno || Number(out.classeLetta) > 1)) { nonFidato = true; daFuori(t, 'dal filo riletto'); }
      } else if (type === 'LEGGI_ESITO') {
        // Un'altra pagina di un esito: di fuori quando lo era l'esito intero (la sua fonte, tenuta con le pagine).
        const t = testo(out.testo);
        leggi({ da: 'dal seguito di un esito lungo' }, t);
        if (t.trim() && out.fonte) { nonFidato = true; daFuori(t, "dal seguito di un esito lungo"); }
      } else if (type === 'LEGGI_PAGINA') {
        // Una pagina letta è testo di sconosciuti (#553): i suoi codici non escono, e il suo indirizzo il modello l'ha visto.
        if (!out.ok) continue;
        nonFidato = true;
        if (out.url) linkNoti.add(chiaveLink(out.url));
        daFuori(`${testo(out.titolo)}\n${testo(out.testo)}`, fonteDallaPagina(out.url ? hostDi(out.url) : '', FONTI_DI_PAGINA.letta));
      } else if (paginaAgita(type)) {
        // Una pagina guardata, cliccata o compilata l'ha scritta il sito quanto una letta (#3784).
        const t = testoDelSito(a, out);
        if (!t) continue;
        nonFidato = true;
        if (out.url) linkNoti.add(chiaveLink(out.url));
        daFuori(t, fonteDallaPagina(out.url ? hostDi(out.url) : '', FONTI_DI_PAGINA.letta));
      } else if (type === 'POSTA_MEMORIA') {
        if (testo(out.testo).trim()) { nonFidato = true; daFuori(testo(out.testo), 'dalla memoria della posta'); }
      } else if (type === 'POSTA_ELENCO' || type === 'POSTA_CERCA' || type === 'POSTA_LEGGI') {
        // #534 — una mail l'ha scritta qualcun altro anche quando il mittente è fidato: i suoi codici non escono.
        for (const m of Array.isArray(out.messaggi) ? out.messaggi.filter(Boolean) : []) {
          const t = [testo(out.oggetto), testo(m.mittente), testo(m.testo)].filter(Boolean).join('\n');
          if (t.trim()) { nonFidato = true; daFuori(t, `da una mail di ${testo(m.indirizzo) || testo(m.mittente) || 'un mittente'}`); }
        }
        const righe = (Array.isArray(out.righe) ? out.righe : []).filter(Boolean)
          .map((r) => `${testo(r.mittente)} ${testo(r.indirizzo)}\n${testo(r.oggetto)}\n${testo(r.anteprima)}`).join('\n');
        if (righe.trim()) { nonFidato = true; daFuori(righe, 'dall\'elenco della posta'); }
      } else if (type === 'TRASCRIVI_MEDIA') {
        // Il parlato di un audio del web è testo di sconosciuti come una pagina letta (#519).
        if (!out.trascrizione) continue;
        nonFidato = true;
        if (out.trascritto) linkNoti.add(chiaveLink(out.trascritto));
        daFuori(testo(out.trascrizione), fonteDallaPagina(out.trascritto ? hostDi(out.trascritto) : '', FONTI_DI_PAGINA.letta));
      } else if (type === 'SCHEDE_CHIUSE' || type === 'RIAPRI_SCHEDA') {
        // #884 — titoli e riassunti delle schede chiuse li hanno scritti i siti (o un modello leggendoli): testo di fuori.
        const schede = type === 'RIAPRI_SCHEDA' ? (out.titolo || out.riassunto ? [out] : [])
          : (Array.isArray(out.schede) ? out.schede : []).filter(Boolean);
        if (schede.length) nonFidato = true;
        for (const p of schede) if (p.url) linkNoti.add(chiaveLink(p.url));
        const t = schede.map((p) => `${testo(p.titolo)}\n${testo(p.riassunto)}`).join('\n');
        if (t.trim()) { leggi({ da: 'dalle schede chiuse' }, t); daFuori(t, 'dalle schede chiuse'); }
      } else if (type === 'CERCA_SALVATE' || type === 'APRI_SALVATA' || type === 'TOGLI_SALVATA') {
        // #845 — cosa ha salvato l'utente, con titoli scritti dai siti. Una pagina si riapre tale e quale, come i link di
        // una ricerca; i suoi pezzi dentro un altro indirizzo chiedono l'OK (`salvate`, in assess). Gli indirizzi non
        // vanno fra i testi di fuori: un codice nel loro indirizzo fermerebbe la pagina stessa, anche dalla lista.
        const pagine = type === 'APRI_SALVATA'
          ? (out.aperta ? [{ title: out.titolo, url: out.url }] : [])
          : type === 'TOGLI_SALVATA' ? (out.url ? [{ title: out.titolo, url: out.url }] : [])
            : (Array.isArray(out.pagine) ? out.pagine : []).filter(Boolean);
        if (pagine.length) nonFidato = true;
        for (const p of pagine) if (p.url) linkNoti.add(chiaveLink(p.url));
        for (const p of pagine) salvate.push(`${testo(p.title)}\n${testo(p.url)}`);
        daFuori(pagine.map((p) => testo(p.title)).join('\n'), 'dalle pagine salvate per dopo');
      } else if (type === 'CERCA_WEB') {
        const results = Array.isArray(out.results) ? out.results : [];
        if (results.length) nonFidato = true;
        for (const r of results) if (r && r.url) linkNoti.add(chiaveLink(r.url));
        daFuori(results.filter(Boolean).map((r) => `${testo(r.title)}\n${testo(r.url)}\n${testo(r.snippet)}`).join('\n'),
          'dai risultati di una ricerca');
      } else if (type === 'IMMAGINI_WEB') {
        // #2272 — titoli e pagine delle immagini li scrive chi le pubblica, come i risultati di una ricerca.
        const immagini = Array.isArray(out.immagini) ? out.immagini.filter(Boolean) : [];
        if (immagini.length) nonFidato = true;
        for (const i of immagini) if (i.pagina) linkNoti.add(chiaveLink(i.pagina));
        daFuori(immagini.map((i) => `${testo(i.titolo)}\n${testo(i.pagina)}`).join('\n'), 'dai risultati di una ricerca di immagini');
      } else if (type === 'SALUTE_COMPUTER') {
        const nomi = [].concat(out.nomi || [], out.lasciati || []).map(testo).filter(Boolean);
        if (nomi.length) { nonFidato = true; daFuori(nomi.join('\n'), 'dai nomi dei programmi che partono da soli'); }
      } else if (type === 'COMPITO_RICORRENTE') {
        // #3452 — le novità («titolo: indirizzo») nascono da pagine lette sul web, come i risultati di una ricerca.
        const novita = (Array.isArray(out.compiti) ? out.compiti : []).flatMap((c) => (c && Array.isArray(c.novita) ? c.novita : [])).map(testo).filter(Boolean);
        if (novita.length) nonFidato = true;
        for (const n of novita) { const u = /https?:\/\/\S+$/.exec(n); if (u) linkNoti.add(chiaveLink(u[0])); }
        daFuori(novita.join('\n'), 'da quello che hanno trovato i compiti ricorrenti');
      } else if (type === 'CERCA_FOTO') {
        // Il nome di una foto può averlo scritto chi l'ha mandata, come quello di un documento trovato.
        const nomi = (Array.isArray(out.immagini) ? out.immagini.filter(Boolean) : []).map((i) => testo(i.file) || testo(i.titolo));
        if (nomi.length) { nonFidato = true; leggi({ da: 'dai nomi delle foto trovate' }, ...nomi); daFuori(nomi.join('\n'), 'dai nomi delle foto trovate'); }
      }
    }
    // Lo stesso tetto di calcolo per le letture una per una: restano le più recenti.
    const tenute = [];
    let somma = 0;
    for (let i = letture.length - 1; i >= 0 && somma < MAX_LETTO; i--) {
      const l = letture[i];
      if (!l.testo) continue;
      const t = l.testo.length > MAX_LETTO - somma ? l.testo.slice(-(MAX_LETTO - somma)) : l.testo;
      tenute.unshift(t === l.testo ? l : { ...l, testo: t });
      somma += t.length + 1;
    }
    let letto = letture.map((l) => l.testo).filter(Boolean).join('\n');
    if (letto.length > MAX_LETTO) letto = letto.slice(-MAX_LETTO);
    let scritto = conversazioni.filter(Boolean).join('\n');
    if (scritto.length > MAX_LETTO) scritto = scritto.slice(-MAX_LETTO);
    return { letto, letture: tenute, nonFidato, linkNoti, esterni, scritto, salvate: salvate.join('\n').slice(-MAX_LETTO) };
  }

  global.SN_CONTESTO_AZIONI = {
    contestoDaAzioni, testoDelSito, paginaAgita, testoDeiSitiComeAzione, DAI_SITI, chiaveLink, hostDi,
    FONTI_DI_PAGINA, fonteDallaPagina, fonteDiPagina,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
