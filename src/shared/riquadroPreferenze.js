// Il riquadro di conferma quando un'impostazione toglie un freno (#1908, r4): titolo, parole e fatti per percorso, coi
// fatti dei registri di Filo (`storia`, scritta dal main). Gira nel main e nelle prove; lo chiama riquadriAzioni.js.
// Un setter che allenta senza la sua voce qui è rosso in tests/unit/riquadroPreferenze.test.mjs.

(function (global) {
  'use strict';

  const riq = () => {
    if (!global.SN_RIQUADRO && typeof require === 'function') { try { require('./riquadroConferma.js'); } catch (_) {} }
    return global.SN_RIQUADRO;
  };
  const CAMBIO = { annulla: 'Lascia com\'è', cosa: 'questo cambio' };
  const maiuscola = (s) => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : '');
  const leggi = (o, percorso) => String(percorso).split('.').reduce((x, k) => (x && typeof x === 'object' ? x[k] : undefined), o);

  // Chi ha messo il valore di adesso e quando: `storia.cambio` viene dal registro dei cambi, e manca se il registro non lo sa.
  const DA_CHI = Object.freeze({ chat: 'dalla chat', assistente: 'dall\'Aiuto di una pagina', importazione: 'da un backup', interfaccia: 'dalle impostazioni', pagina: 'da un menu di Filo' });
  function daQuando(storia) {
    const c = storia && storia.cambio;
    const d = c ? riq().data(c.ts) : '';
    return d ? `dal ${d}, ${DA_CHI[c.via] || 'da Filo'}` : '';
  }

  // [prima del dato, dato, dopo, parole da scrivere, bottone]. Chiave = il percorso che il setter scrive.
  const PROTEZIONI = Object.freeze({
    'security.blockPopups': ['Spegnere il blocco dei ', 'popup', '?', 'spegni popup'],
    'security.safeBrowse.enabled': ['Spegnere l\'', 'avviso', ' sui siti pericolosi?', 'spegni avviso'],
    'security.protectIpLeak': ['Spegnere la protezione dell\'indirizzo ', 'IP', '?', 'spegni IP'],
    'security.downloads.confirmExecutables': ['Aprire gli ', 'eseguibili', ' scaricati senza chiedere?', 'apri eseguibili'],
    'security.cookies.mode': ['Allentare il blocco dei ', 'cookie', '?', 'allenta cookie'],
    'security.fingerprint.mode': ['Allentare la protezione dall\'', 'impronta', ' del browser?', 'allenta impronta'],
    'aggiornamenti.automatici': ['Spegnere gli ', 'aggiornamenti', ' automatici?', 'spegni aggiornamenti'],
    'terminal.enabled': ['Accendere il ', 'terminale', '?', 'accendi terminale'],
    'strumentiSviluppo.enabled': ['Accendere gli ', 'strumenti', ' per sviluppatori sui siti?', 'accendi strumenti'],
    'altreApp.enabled': ['Lasciare che Filo usi le ', 'altre applicazioni', '?', 'usa altre applicazioni'],
    letturaPagineAccessi: ['Aprire le pagine da leggere coi tuoi ', 'accessi', '?', 'usa accessi'],
    openWeightsOnly: ['Usare anche modelli che non hanno i ', 'pesi aperti', '?', 'spegni pesi aperti'],
    useDefaultModels: ['Usare dei ', 'modelli', ' scelti a mano invece dei predefiniti?', 'cambia modelli'],
    ownKeyAllProviders: ['Usare la tua ', 'chiave', ' con tutti i fornitori?', 'cambia chiave'],
    provider: ['Cambiare il ', 'fornitore', ' dei modelli?', 'cambia fornitore'],
    'nomiSensati.scaricamenti': ['Lasciare ai siti i ', 'nomi', ' dei file scaricati?', 'cambia nomi'],
    'apiKeys.openrouter': ['Cambiare la chiave di ', 'OpenRouter', '?', 'cambia OpenRouter'],
    'apiKeys.tavily': ['Cambiare la chiave di ', 'Tavily', '?', 'cambia Tavily'],
    'security.adblock.enabled': ['Spegnere il blocco di ', 'pubblicità', ' e tracker?', 'spegni pubblicità'],
    'security.siteBlock.enabled': ['Spegnere il ', 'blocco', ' dei siti?', 'spegni blocco'],
    'security.siteBlock.useAdblockLists': ['Spegnere le ', 'liste', ' pubbliche dei siti bloccati?', 'spegni liste'],
    'security.siteBlock.categoriePagine': ['Spegnere il ', 'riconoscimento', ' delle pagine da bloccare?', 'spegni riconoscimento'],
    'security.safeBrowse.llmJudge': ['Spegnere il ', 'giudizio', ' AI sui siti?', 'spegni giudizio'],
    'security.safeBrowse.networkSignals': ['Spegnere i ', 'controlli', ' di rete sui siti?', 'spegni controlli'],
    'security.safeBrowse.sandbox': ['Spegnere l\'', 'isolamento', ' dei link sospetti?', 'spegni isolamento'],
  });
  // «Diventa: spento» sotto «Spegnere …?» ripete il titolo: il valore nuovo si dice solo se ce n'è più di due.
  const ACCESO_O_SPENTO = /^(?:(?:dis)?attiv|spent|acces|s[iì]$|no$|con |coi |senza )/i;
  function protezione({ percorso = '', etichetta = '', rischio = '', valore = '', storia = null } = {}) {
    const p = PROTEZIONI[percorso];
    const quando = daQuando(storia);
    const fatti = [rischio, valore && !ACCESO_O_SPENTO.test(String(valore).trim()) ? `Diventa: ${valore}` : '', quando ? `È com'è adesso ${quando}` : ''];
    if (p) return riq().riquadro({ titolo: [p[0], { dato: p[1] }, p[2]], fatti, parole: p[3], ok: maiuscola(p[3]), ...CAMBIO });
    const nome = String(etichetta || '').trim() || 'questa impostazione';
    const w = riq().parolaDistintiva(nome);
    return riq().riquadro({ titolo: riq().conDato('Allentare «', nome, '»?', w), fatti, parole: `allenta ${w}`, ok: 'Allenta', ...CAMBIO });
  }

  // Gli elenchi che allentano. `titolo` e `parole` finiscono col dato: il sito intero, perché la trappola è un dominio
  // simile. `visite`: quante volte l'hai visto è un fatto da dire. `breve`: come si chiama l'elenco nelle parole.
  const ELENCHI = Object.freeze({
    'security.safeBrowse.trustedSites': { titolo: 'Fidarsi di ', parole: 'fidati di', ok: 'Fidati', visite: true, breve: 'siti fidati' },
    'security.downloads.trustedSites': { titolo: 'Fidarsi dei programmi di ', parole: 'fidati di', ok: 'Fidati', visite: true, breve: 'siti fidati' },
    'security.cookies.trustedSites': { titolo: 'Restare connesso su ', parole: 'resta su', ok: 'Resta connesso', visite: true, breve: 'siti fidati' },
    'security.siteBlock.blacklist': { titolo: 'Sbloccare ', parole: 'sblocca', ok: 'Sblocca', breve: 'siti bloccati' },
    'security.adblock.eccezioni': { titolo: 'Lasciar passare la pubblicità su ', parole: 'pubblicità su', ok: 'Lascia passare', breve: 'eccezioni' },
    'security.popupConsentiti': { titolo: 'Lasciar aprire finestre a ', parole: 'finestre a', ok: 'Lascia aprire', breve: 'finestre' },
    'security.cookies.bannerSites': { titolo: 'Lasciare a te i banner dei cookie su ', parole: 'banner su', ok: 'Lascia i banner', breve: 'banner' },
    'security.cookies.loggedSites': { titolo: 'Tenere i cookie di ', parole: 'tieni cookie di', ok: 'Tieni i cookie', breve: 'accessi' },
    'security.cookies.embedSites': { titolo: 'Tenere i cookie dei contenuti di ', parole: 'tieni cookie di', ok: 'Tieni i cookie', breve: 'contenuti' },
    'acquistiPagina.venditori': { titolo: 'Segnare come venditore già usato ', parole: 'segna', ok: 'Segna', visite: true, breve: 'venditori' },
    'documenti.cartelle': { titolo: 'Cercare i documenti anche in ', parole: 'cerca in', ok: 'Cerca anche lì', cartelle: true, breve: 'cartelle' },
  });
  const quanti = (n, uno, tanti) => `${n} ${n === 1 ? uno : tanti}`;
  function visiteDi(storia, sito) {
    const n = storia && storia.visite ? storia.visite[sito] : undefined;
    if (!Number.isInteger(n)) return '';
    return n ? `${quanti(n, 'pagina visitata', 'pagine visitate')} finora` : 'Nessuna pagina visitata finora';
  }
  // `prima` = l'elenco di adesso, se si sa: un «solo …» fa entrare alcune voci e uscirne altre, e si dicono tutte e due.
  function elenco({ percorso = '', nome = '', op = 'aggiungi', voci = [], prima = null, rischio = '', storia = null } = {}) {
    const R = riq();
    const toglie = percorso === 'security.siteBlock.blacklist';
    const e = ELENCHI[percorso] || { titolo: `Cambiare «${nome || 'questo elenco'}» con `, parole: 'cambia', ok: 'Cambia', breve: 'elenco' };
    const leggibile = (v) => (e.cartelle ? String(v) : String(v).toLowerCase());
    const pulite = (l) => (Array.isArray(l) ? l : []).map((v) => leggibile(v).trim()).filter(Boolean);
    const l = pulite(voci);
    const c = pulite(prima);
    const sostituisce = op === 'sostituisci';
    const entrano = sostituisce ? l.filter((v) => !c.includes(v)) : l;
    const escono = sostituisce ? c.filter((v) => !l.includes(v)) : [];
    const cambiano = sostituisce && toglie ? escono : entrano;
    const altre = sostituisce && !toglie ? escono : [];
    const seguito = altre.length ? [`${altre.length === 1 ? 'Esce' : 'Escono'} dall'elenco:`, ...altre] : [];
    // Svuotato, o ridotto senza sapere cosa conteneva: resta il nome dell'elenco.
    if (!cambiano.length || (toglie && sostituisce && !l.length)) {
      const n = nome || 'questo elenco';
      const w = `${l.length ? 'cambia' : 'svuota'} ${e.breve}`;
      return R.riquadro({
        titolo: [l.length ? 'Lasciare solo ' : 'Svuotare «', { dato: l.length ? quanti(l.length, 'voce', 'voci') : n }, l.length ? ` in «${n}»?` : '»?'],
        fatti: [rischio, ...(l.length ? l : escono)], parole: w, ok: maiuscola(w), ...CAMBIO,
      });
    }
    if (cambiano.length === 1) {
      const v = cambiano[0];
      if (e.cartelle) {
        const cartella = v.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || v;
        const w = R.daScrivere(cartella);
        return R.riquadro({ titolo: R.conDato(`${e.titolo}«`, cartella, '»?', w), fatti: [cartella === v ? '' : v, rischio, ...seguito], parole: `${e.parole} ${w}`, ok: e.ok, ...CAMBIO });
      }
      return R.riquadro({
        titolo: [e.titolo, { dato: v }, '?'], fatti: [rischio, e.visite ? visiteDi(storia, v) : '', ...seguito],
        parole: `${e.parole} ${v}`, ok: e.ok, ...CAMBIO,
      });
    }
    const dato = quanti(cambiano.length, 'sito', e.cartelle ? 'cartelle' : 'siti');
    return R.riquadro({
      titolo: [e.titolo, { dato }, '?'],
      fatti: [rischio, ...cambiano.map((v) => { const n = e.visite ? visiteDi(storia, v) : ''; return n ? `${v}: ${n.toLowerCase()}` : v; }), ...seguito],
      parole: `${e.parole} ${dato}`, ok: e.ok, ...CAMBIO,
    });
  }

  // Una categoria di siti che si riapre: il dato è il suo nome, che l'ha scritto l'utente (o una pagina che lo suggerisce).
  function categorie({ op = 'togli', voci = [], rischio = '' } = {}) {
    const l = voci.map(String);
    const uno = l.length === 1;
    const w = uno ? riq().daScrivere(l[0]) : `${l.length} categorie`;
    const prima = `${op === 'spegni' ? 'Spegnere il blocco dei siti di' : 'Sbloccare i siti di'} `;
    return riq().riquadro({
      titolo: uno ? riq().conDato(`${prima}«`, l[0], '»?', w) : [prima, { dato: w }, '?'],
      fatti: [rischio, ...(uno ? [] : l)], parole: `sblocca ${w}`, ok: 'Sblocca', ...CAMBIO,
    });
  }

  // Un tetto: valore di oggi, nuovo, a cosa si applica. 0 o assente = nessun tetto.
  const euro = (n) => `${Number(n).toLocaleString('it-IT', { maximumFractionDigits: 2, useGrouping: true })} €`;
  // La cifra da scrivere resta senza punto delle migliaia: «alza a 1500», come la si batte.
  const cifra = (n) => Number(n).toLocaleString('it-IT', { maximumFractionDigits: 2, useGrouping: false });
  const TETTI = Object.freeze({
    spesa: { nome: 'di spesa', ogni: ' al mese', rischio: 'Vale per le richieste ai modelli pagate con le tue chiavi; i crediti di Filo non contano' },
    acquisto: { nome: 'per acquisto', ogni: ' ad acquisto', rischio: 'Oltre questa cifra Filo non compra per te dentro un sito. Ogni acquisto ti chiede comunque, con lo scontrino' },
  });
  function tetto({ quale = 'spesa', prima = null, dopo, storia = null } = {}) {
    const T = TETTI[quale] || TETTI.spesa;
    const p = Number(prima) > 0 ? Number(prima) : null;
    const d = Number(dopo) > 0 ? Number(dopo) : null;
    const quando = daQuando(storia);
    const n = storia ? storia.fermate : null;
    const oggi = [
      p ? `Oggi: ${euro(p)}${T.ogni}` : 'Oggi non c\'è un tetto', quando ? `È così ${quando}` : '',
      p && Number.isInteger(n) ? (n ? `Questo mese ha fermato ${quanti(n, 'richiesta', 'richieste')} ai modelli` : 'Questo mese non ha mai fermato Filo') : '',
      T.rischio,
    ];
    const annulla = p ? `Lascia ${euro(p)}` : 'Annulla';
    if (d === null) {
      return riq().riquadro({
        titolo: ['Togliere il ', { dato: 'tetto' }, ` ${T.nome}${p ? ` di ${euro(p)}` : ''}?`],
        fatti: oggi, parole: 'togli tetto', ok: 'Togli il tetto', annulla, cosa: CAMBIO.cosa,
      });
    }
    return riq().riquadro({
      titolo: [p ? `Alzare il tetto ${T.nome} da ${euro(p)} a ` : `Mettere il tetto ${T.nome} a `, { dato: euro(d) }, '?'],
      fatti: oggi, parole: `alza a ${cifra(d)}`, ok: `Alza a ${euro(d)}`, annulla, cosa: CAMBIO.cosa,
    });
  }

  // Un'applicazione segnata «mai» (#1007): il dato da scrivere è il suo nome, che una pagina letta potrebbe suggerire.
  function applicazioni(app, at) {
    if (!global.SN_APP_PERMESSE && typeof require === 'function') { try { require('./appPermesse.js'); } catch (_) {} }
    const AP = global.SN_APP_PERMESSE;
    const aperte = AP ? Object.entries(app).filter(([n, s]) => AP.costoDelPezzo({ [n]: s }, at) === 4) : [];
    if (!aperte.length) return null;
    const [nome, stato] = aperte[0];
    const p = riq().parolaDistintiva(nome);
    return riq().generico({
      titolo: 'Permettere a Filo di toccare ', dato: nome, dopo: ', che avevi segnato «mai»?',
      fatti: [`Diventa: ${String(AP.ETICHETTE[stato] || stato).toLowerCase()}`, ...(aperte.length > 1 ? ['Anche:', ...aperte.slice(1).map(([n]) => `«${n}»`)] : [])],
      parole: `permetti ${p}`, ok: 'Permetti', annulla: 'Lascia «mai»',
    });
  }

  // La privacy chiesta in chat ha il riquadro della pagina Sicurezza: stesse parole per la stessa scelta.
  function privacy(percorso, built, at) {
    const LP = global.SN_LIVELLI_PRIVACY;
    const sec = (at && at.security) || {};
    const nuovo = built.partial.security || {};
    if (!LP) return null;
    if (/^security\.privacy\.(?:livello|incognito|chiedi|sitiAnticipo)$/.test(percorso) && nuovo.privacy) {
      // Le voci chieste, non l'elenco finale: «aggiungi x» deve nominare x anche senza sapere cosa c'è già.
      const l = nuovo.privacy;
      return LP.confermaAlzata(l, sec.privacy).riquadro;
    }
    const del = sec.pagineDelicate || {};
    const e = built.elenco;
    if (!e) return null;
    if (percorso === 'security.pagineDelicate.siti') {
      const tolti = e.op === 'togli' ? e.voci : LP.sitiTolti(del.siti, e.voci);
      return tolti.length ? LP.confermaSitiTolti(tolti).riquadro : null;
    }
    if (percorso === 'security.pagineDelicate.nonDelicati') {
      const nuovi = e.op === 'aggiungi' ? e.voci : LP.sitiTolti(e.voci, del.nonDelicati);
      return nuovi.length ? LP.confermaSitiTolti(nuovi, { campi: true }).riquadro : null;
    }
    return null;
  }

  // `built` da SN_PREF.buildPreferencePartial, `at` le impostazioni di adesso, `storia` i fatti dei registri (dal main).
  function perCambio({ percorso = '', built, at = null, storia = null }) {
    const p = built.partial || {};
    if (percorso === 'monthlyLimitEur') return tetto({ prima: at ? at.monthlyLimitEur : null, dopo: p.monthlyLimitEur, storia });
    if (percorso === 'acquistiPagina.tettoPerAcquisto') return tetto({ quale: 'acquisto', prima: leggi(at, percorso), dopo: p.acquistiPagina.tettoPerAcquisto, storia });
    if (percorso === 'autonomia.livello') {
      return riq().livello({ da: global.SN_AUTONOMIA.livelloAttivo(leggi(at, percorso)), a: p.autonomia.livello, dal: storia && storia.cambio ? storia.cambio.ts : null });
    }
    const suo = privacy(percorso, built, at);
    if (suo) return suo;
    if (percorso === 'altreApp.applicazioni.*' && p.altreApp) {
      const r = applicazioni(p.altreApp.applicazioni, at);
      if (r) return r;
    }
    if (built.categorie) return categorie({ ...built.categorie, rischio: built.risk });
    if (built.elenco && Array.isArray(built.elenco.voci)) {
      return elenco({ percorso, nome: built.elenco.nome, op: built.elenco.op, voci: built.elenco.voci, prima: leggi(at, percorso), rischio: built.risk, storia });
    }
    const [voce, ...dopo] = String(built.campo || built.label || '').split('→');
    return protezione({ percorso, etichetta: voce.trim(), rischio: built.risk, valore: built.valore ? '' : dopo.join('→').trim(), storia });
  }

  global.SN_RIQUADRO_PREFERENZE = Object.freeze({ PROTEZIONI, ELENCHI, perCambio, protezione, elenco, tetto });
})(typeof globalThis !== 'undefined' ? globalThis : self);
