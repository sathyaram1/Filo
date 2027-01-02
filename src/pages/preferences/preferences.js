// Preferenze: la pagina tiene insieme le sue parti (preferences-<parte>.js, una per area). Qui stanno il salvataggio dei
// campi toccati, il riallineamento ai cambi arrivati da fuori, il ripristino e gli aiuti che le parti ricevono.
// Niente pulsante «Salva»: ogni modifica si applica e si persiste subito, con un breve «Salvato».

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const Storage = window.SN_STORAGE;
  const Bootstrap = window.SN_PAGE_BOOTSTRAP;
  const Tokens = window.SN_THEME_TOKENS;
  const Partenze = window.SN_PARTENZE;

  const Aspetto = window.SN_PREF_ASPETTO;
  const Autonomia = window.SN_PREF_AUTONOMIA;
  const AvvisiCentro = window.SN_PREF_AVVISI_CENTRO;
  const Bordi = window.SN_PREF_BORDI;
  const Cartelle = window.SN_PREF_CARTELLE;
  const Computer = window.SN_PREF_COMPUTER;
  const Contesto = window.SN_PREF_CONTESTO;
  const Correttore = window.SN_PREF_CORRETTORE;
  // I preferiti Bluetooth, le scelte all'accensione e i nomi dati a dispositivi e reti (#2096, #2398, #2395, #2400):
  // preferences-dispositivi.js.
  const Dispositivi = window.SN_PREF_DISPOSITIVI;
  const Documenti = window.SN_PREF_DOCUMENTI;
  const Fidati = window.SN_PREF_FIDATI;
  const Funzioni = window.SN_PREF_FUNZIONI;
  // Le prove aperte e i loro comandi, copie di quelli di Avanzate (#3073): preferences-in-prova.js.
  const InProva = window.SN_PREF_IN_PROVA;
  const Intervista = window.SN_PREF_INTERVISTA;
  const Lettere = window.SN_PREF_LETTERE;
  const Lettore = window.SN_PREF_LETTORE;
  const LettoreAudio = window.SN_PREF_LETTORE_AUDIO;
  const Posta = window.SN_PREF_POSTA;
  const Rete = window.SN_PREF_RETE;
  const Riflessione = window.SN_PREF_RIFLESSIONE;
  const Salute = window.SN_PREF_SALUTE;
  const Schede = window.SN_PREF_SCHEDE;
  const Scorciatoie = window.SN_PREF_SCORCIATOIE;
  const ScriviOvunque = window.SN_PREF_SCRIVI_OVUNQUE;
  const Siti = window.SN_PREF_SITI;
  const Stile = window.SN_PREF_STILE;
  const Suoni = window.SN_PREF_SUONI;
  const Terminale = window.SN_PREF_TERMINALE;
  const Token = window.SN_PREF_TOKEN;
  const Voce = window.SN_PREF_VOCE;

  // Le parti coi campi che persist() manda: ognuna sa leggere, confrontare e scrivere i suoi.
  const CAMPI = [Aspetto, Schede, ScriviOvunque, LettoreAudio, Stile, Bordi, Lettere, Riflessione, Salute, Terminale, Computer, Documenti, Siti, Suoni, AvvisiCentro, Rete, Voce, Contesto, Funzioni, Lettore, Correttore, Fidati, Posta];

  function $(id) { return document.getElementById(id); }
  // I numeri che la pagina scrive: 1.234 e 1,5 (regola in tests/unit/numeriItaliani.test.mjs).
  const cifre = (n) => Number(n).toLocaleString('it-IT', { useGrouping: true });

  // Nessuna casella della pagina ha un «Salva», e chiudere o cambiare scheda non avvisa la pagina (#590.5): ognuna
  // parte da qui, dopo una pausa o al primo segno di uscita. Uscendo, i numeri fuori scala tornano al valore in uso.
  const caselle = window.SN_CASELLE.crea({
    uscita() {
      if (!caricato) return;
      Schede.canonAutoArchiveIdle();
      Suoni.canonNotifDuration();
    },
    spegni(nome) {
      for (const id of { token: ['tokenSavedHint', 'iconeSavedHint'], tabColor: ['tabColorSavedHint'] }[nome] || ['savedHint']) $(id)?.classList.remove('sn-show');
    },
  });
  caselle.registra('pref', () => persist());
  caselle.registra('token', () => Token.persistTokens());
  caselle.registra('tabColor', () => ColoreSchede.salva());

  // L'indicatore «Salvato» lampeggia sull'ancora più vicina al controllo toccato.
  function flashSaved(id = 'savedHint') {
    const hint = $(id);
    if (!hint) return;
    hint.classList.add('sn-show');
    window.SN_AVVISI.aTempo(hint, 1200, () => hint.classList.remove('sn-show'));
  }

  // Chi torna indietro dalla personalizzazione (#1471): cosa rimette di serie, per nome dell'elenco, mai il valore.
  function contaRipristino(campi) {
    try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.CONTATORI_EVENTO, misura: 'gesto', gesto: 'ripristino', ...campi })).catch(() => {}); } catch (_) {}
  }

  // La sezione delle impostazioni avanzate arrivata sotto gli occhi, una volta per apertura della pagina (#1471).
  let avanzateGuardate = false;
  function guardaLeAvanzate() {
    const sezione = document.getElementById('sec-advanced');
    if (avanzateGuardate || !sezione || typeof IntersectionObserver !== 'function') return;
    avanzateGuardate = true;
    const io = new IntersectionObserver((voci) => {
      if (!voci.some((v) => v.isIntersecting)) return;
      io.disconnect();
      contaRipristino({ cosa: 'avanzate_viste' });
    });
    io.observe(sezione);
  }

  // Chi ha chiesto i predefiniti non rivede il valore scritto un attimo prima: dal pulsante o dalla chat (#1343.8).
  function scartaInSospeso() {
    caselle.scarta();
    toccati.clear();
    Token.scarta();
    ColoreSchede.scarta();
  }

  // Un solo bottone riporta TUTTE le impostazioni ai predefiniti: una personalizzazione
  // fatta a voce resta appiccicata e i reset parziali non bastano. Le chiavi API restano.
  async function resetAllSettings() {
    const Ui = window.SN_CONFIRM_UI;
    const text = 'Riporta TUTTE le impostazioni di Filo ai valori predefiniti: '
      + 'tema, colori e aspetto, colore delle schede, dimensione del testo, '
      + 'notifiche, gestione delle schede e ogni altra preferenza. '
      + 'Le tue chiavi API, i proxy, la chiave del controllo dei siti pericolosi e l’autonomia di Filo restano come sono. Si rimette com’era con «annulla» sulla riga del cambio nella home, o chiedendolo a Filo.';
    const ok = Ui
      ? await Ui.confirm({ title: 'Ripristina tutte le impostazioni', text, okLabel: 'Ripristina tutto' })
      : window.confirm(`${text} Procedo?`);
    contaRipristino({ cosa: 'tutte_impostazioni', esito: ok ? 'confermato' : 'annullato' });
    if (!ok) return;
    scartaInSospeso();
    await chrome.runtime.sendMessage({ type: MSG.RESET_SETTINGS });
    // Ricarica la pagina: si ri-bootstrappa dai predefiniti, senza stato residuo.
    flashSaved('resetAllSavedHint');
    setTimeout(() => { try { location.reload(); } catch (_) {} }, 350);
  }

  const ColoreSchede = window.SN_PREF_COLORE_SCHEDE({ $, cifre, caselle, contaRipristino, flashSaved });

  // Campi toccati qui e non ancora partiti: persist() manda solo questi, e un
  // cambio arrivato da altrove (la chat, un'altra scheda) non li riscrive. Il
  // resto della pagina segue la memoria (#592).
  const toccati = new Set();
  // Quale campo scrive quale impostazione: lo dice la fonte unica delle voci, la stessa da cui la chat
  // legge e cambia ogni preferenza (#949).
  const CAMPO_DI = window.SN_VOCI_IMPOSTAZIONI.campi('preferences');

  // Ogni impostazione sta in una parte sola: chi non la conosce risponde undefined.
  function valoreDelCampo(k) {
    for (const parte of CAMPI) {
      const v = parte.valoreDelCampo(k);
      if (v !== undefined) return v;
    }
    return undefined;
  }

  // Lo stesso valore letto dalla memoria, con le stesse regole di riempi().
  function valoreSalvato(s, k) {
    for (const parte of CAMPI) {
      const v = parte.valoreSalvato(s, k);
      if (v !== undefined) return v;
    }
    return undefined;
  }

  async function persist() {
    const biglietto = caselle.spedita('pref');
    const styleOk = Stile.syncStyleNote();
    const settings = {};
    const partiti = [];
    for (const k of toccati) {
      // Oltre il tetto lo stile resta nel campo e in sospeso: non parte.
      if (k === 'agentStyle' && !styleOk) continue;
      // Un percorso a più livelli (security.cookies.x) scrive solo la sua foglia: il resto del ramo resta com'è.
      const parti = k.split('.');
      let ramo = settings;
      for (const p of parti.slice(0, -1)) ramo = ramo[p] = ramo[p] && typeof ramo[p] === 'object' ? ramo[p] : {};
      ramo[parti[parti.length - 1]] = valoreDelCampo(k);
      partiti.push(k);
    }
    for (const k of partiti) toccati.delete(k);

    const theme = $('theme').value;
    window.SN_PAGE_THEME = theme;
    Bootstrap.applyTheme(theme);
    Bootstrap.applyTextScale(parseFloat($('textScale').value) || 1);
    if (!partiti.length) return;
    await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings });
    // Una modifica arrivata mentre questa viaggiava: «Salvato» lo dice il salvataggio che la porta.
    if (caselle.aggiornata('pref', biglietto)) flashSaved();
  }

  // Scrive nei campi i valori di `settings`; `vuole(k)` dice quali campi
  // toccare (al caricamento tutti, a un cambio arrivato da altrove solo quelli
  // che l'utente non sta cambiando qui).
  function riempi(settings, vuole = () => true) {
    for (const parte of CAMPI) parte.riempi(settings, vuole);
  }

  // Campi che si salvano al cambio e, all'uscita, mostrano il valore davvero in uso.
  function salvaERiscrivi(ids) {
    for (const id of ids) {
      $(id).addEventListener('change', persist);
      $(id).addEventListener('blur', () => { $(id).value = String(valoreDelCampo(CAMPO_DI[id])); });
    }
  }

  // I limiti del campo e della sua etichetta sono quelli che l'app rispetta: si leggono, non si riscrivono. La frase
  // sta nella pagina, qui si mettono solo i numeri (#2876.3).
  function limitiDelCampo(id, [min, max]) {
    $(id).min = String(min);
    $(id).max = String(max);
    for (const el of document.querySelectorAll(`label[for="${id}"] [data-limite]`)) el.textContent = cifre(el.dataset.limite === 'max' ? max : min);
  }

  // Un elenco salvato che qui si vede tutto e si toglie voce per voce con la crocetta.
  function righeConCrocetta(box, voci, o) {
    box.textContent = '';
    if (!voci.length) {
      const p = document.createElement('p');
      p.className = 'sn-muted';
      p.textContent = o.vuoto;
      box.appendChild(p);
      return;
    }
    for (const v of voci) {
      const row = document.createElement('div');
      row.className = 'mem-riga';
      row.dataset[o.chiave] = v;
      const t = document.createElement('span');
      t.className = 'mem-testo';
      t.textContent = o.testo(v);
      row.appendChild(t);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mem-via';
      b.textContent = '×';
      if (o.titolo) b.title = o.titolo;
      b.setAttribute('aria-label', o.aria(t.textContent));
      b.addEventListener('click', () => o.togli(v));
      row.appendChild(b);
      box.appendChild(row);
    }
  }

  // ── Memoria di Filo: si legge e si corregge nel quaderno delle memorie (#872) ─────────
  function apriQuaderno() {
    try { chrome.tabs.create({ url: 'filo://quaderno/quaderno.html' }); } catch (_) {}
  }
  function apriNovita() {
    try { chrome.tabs.create({ url: 'filo://novita/novita.html' }); } catch (_) {}
  }

  const aiuti = { $, MSG, cifre, caselle, persist, flashSaved, contaRipristino, righeConCrocetta, limitiDelCampo, salvaERiscrivi };
  for (const parte of [...CAMPI, Token, Intervista, Cartelle, Dispositivi, Scorciatoie, Autonomia]) parte.init(aiuti);

  let caricato = false;

  async function load() {
    const [settings] = await Promise.all([Storage.getSettings(), Partenze.dalMain()]);
    Autonomia.disegna(settings);
    Stile.buildPresetOptions();
    Computer.opzioniOreAggiornamenti();
    Terminale.preparaShell();
    $('aggiornamentiQuando').hidden = !Terminale.shellDiWindows();
    Suoni.populateNotifSounds();
    Voce.preparaLettura();
    riempi(settings);
    InProva.aggiorna();
    Cartelle.disegna(settings);
    Siti.disegna(settings);
    Lettere.disegna(settings);
    Terminale.disegnaFidati();
    Fidati.carica();
    // Stanno sopra altre sezioni: si aspettano, o la pagina scorre fino a un posto che poi si sposta.
    await Promise.all([Posta.carica(), Autonomia.sospesi()]);
    Dispositivi.disegna(settings);
    Riflessione.disegna(settings);
    Salute.disegna();
    window.SN_PREF_ALTRE_APP.applicazioni(settings);
    Scorciatoie.disegna(settings);

    Bootstrap.applyTheme(settings.theme);
    Bootstrap.applyTextScale(settings.textScale);

    Token.costruisci(settings);

    ColoreSchede.costruisci(settings.tabColor);
    caricato = true;
    guardaLeAvanzate();
    // La sezione chiesta dall'indirizzo (la carta dell'aggiornamento manda a #sec-aggiornamenti) si raggiunge solo
    // adesso: le sezioni costruite qui sopra l'hanno spostata in giù dopo lo scorrimento del browser.
    vaiAllIndirizzo();
  }

  // Una sezione si porta in cima; una voce sola («Cambia colore» di una scheda) in mezzo, pronta da cambiare.
  function vaiAllIndirizzo() {
    try {
      let dove = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (!dove) return;
      // L'elenco vuoto (#4505) non c'è: si arriva al livello di autonomia, che gli sta sopra.
      if (dove.id === 'aspettano' && dove.hidden) dove = $('autonomia');
      const voce = dove.matches('input, select');
      dove.scrollIntoView(voce ? { block: 'center' } : undefined);
      if (voce) dove.focus({ preventScroll: true });
    } catch (_) {}
  }
  window.addEventListener('hashchange', vaiAllIndirizzo);

  // Un cambio arrivato da altrove: si riscrive solo quello che è davvero
  // cambiato e che l'utente non sta toccando qui, così il cursore non salta.
  function riallinea(settings) {
    window.SN_PREF_IMMAGINI.stima();
    window.SN_PREF_STIME.aggiorna();
    if (!caricato || !settings) return;
    Autonomia.riallinea(settings);
    riempi(settings, (k) => !toccati.has(k) && valoreDelCampo(k) !== valoreSalvato(settings, k));
    Token.riallineaToken(settings.themeTokens);
    ColoreSchede.riallinea(settings.tabColor);
    Cartelle.riallinea(settings);
    Siti.riallinea(settings);
    Lettere.riallinea(settings);
    Dispositivi.aggiorna(settings);
    Riflessione.aggiorna(settings);
    window.SN_PREF_ALTRE_APP.applicazioni(settings);
    InProva.aggiorna();
    Scorciatoie.riallinea(settings);
  }

  document.addEventListener('DOMContentLoaded', () => {
    InProva.disegna();
    Siti.preparaTendine();
    Computer.preparaTendine();
    // Prima di ogni altro ascoltatore: quando parte persist() il campo è già segnato.
    for (const [id, k] of Object.entries(CAMPO_DI)) {
      const el = $(id);
      if (!el) continue;
      el.addEventListener('input', () => toccati.add(k));
      el.addEventListener('change', () => toccati.add(k));
    }
    try {
      chrome.runtime.onMessage.addListener((msg) => {
        if (msg && msg.type === MSG.SETTINGS_UPDATED && msg.settings) { if (msg.ripristino) scartaInSospeso(); riallinea(msg.settings); }
        // Anche la partenza può essere cambiata (#3072): dove torna il ↺, qual è la forma di serie di una prova.
        if (msg && msg.type === MSG.SETTINGS_UPDATED && caricato) Partenze.dalMain().then((si) => { if (si) { ColoreSchede.ridisegna(); InProva.aggiorna(); } });
        // L'archivio delle interviste cambia anche da fuori: un «dimentica tutto» in chat, un'intervista che avanza.
        if (msg && msg.type === MSG.FILO_ONBOARDING_UPDATED && msg.onboarding) Intervista.renderOnboardingArchive(msg.onboarding);
        if (msg && msg.type === MSG.FIDUCIA_CAMBIATA) Fidati.carica();
        if (msg && msg.type === MSG.POSTA_CAMBIATA) Posta.carica();
        // Un backup importato non porta interviste, indice dei documenti né testo dei campi: quello che ne cambia
        // arriva con le impostazioni, e riallinea lo ridisegna (tests/import-data-pagine-aperte.spec.mjs).
      });
    } catch (_) {}
    load();
    window.SN_PREF_IMMAGINI.stima();
    window.SN_PREF_STIME.aggiorna();
    $('apriQuaderno').addEventListener('click', apriQuaderno);
    $('apriNovita').addEventListener('click', apriNovita);
    Cartelle.ascolta();
    Scorciatoie.ascolta();
    window.SN_PREF_ALTRE_APP.init({ MSG, $ });

    $('theme').addEventListener('change', () => {
      Bootstrap.applyTheme($('theme').value);
      // I default di alcuni token cambiano col tema: ridisegna le righe. Gli override diretti sono
      // indipendenti dal tema e restano.
      if (Tokens) for (const name of Tokens.names()) Token.renderTokenRow(name);
      persist();
    });
    for (const parte of CAMPI) parte.ascolta();
    Token.ascolta();

    const resetTabColorBtn = $('resetAllTabColor');
    if (resetTabColorBtn) resetTabColorBtn.addEventListener('click', ColoreSchede.azzeraTutti);

    const resetAllBtn = $('resetAllSettings');
    if (resetAllBtn) resetAllBtn.addEventListener('click', resetAllSettings);

    Intervista.ascolta();
  });
})();
