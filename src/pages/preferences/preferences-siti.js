// Preferenze → Filo sui siti: chi tiene il suo menu (#975), compilazione, email proposta, testo dei campi, traduzione,
// letture con gli accessi, commenti, siti da dimenticare. Gli aiuti (`$`, crocette, `persist`) li passa preferences.js.
(function () {
  'use strict';

  const { nascosteDellaTraduzione, modoNascoste, NASCOSTE_TRADUZIONE, ACCESSI_LETTURA, accessiLettura, COMMENTI_TUTTI, modoCommentiTutti, minutiPrimaDiDimenticare } = window.SN_CONST;

  let $ = null;
  let MSG = null;
  let righeConCrocetta = null;
  let flashSaved = null;
  let persist = null;

  // ── Siti dove il tasto destro apre il loro menu (#975) ───────────────────
  // Si aggiungono dal tasto destro sul sito o chiedendolo a Filo; qui si vedono tutti e si tolgono.
  let sitiMenuSalvati = null;

  function disegnaSitiMenu(elenco) {
    const box = $('menuDelSitoSiti');
    if (!box) return;
    sitiMenuSalvati = Array.isArray(elenco) ? elenco.filter((x) => typeof x === 'string' && x.trim()) : [];
    const tasto = $('menuDelSitoTasto');
    if (tasto) tasto.textContent = window.SN_TASTI ? window.SN_TASTI.etichetta('Shift') : 'Shift';
    righeConCrocetta(box, sitiMenuSalvati, {
      vuoto: 'Nessun sito. Lo aggiungi da «Menu di …» in cima al menu di Filo, o chiedendolo a Filo.',
      chiave: 'sito',
      testo: (sito) => (window.SN_NOMI_SITO && window.SN_NOMI_SITO.leggibile(sito)) || sito,
      titolo: 'Torna al menu di Filo',
      aria: (t) => `Su ${t} torna al menu di Filo`,
      togli: (sito) => salvaSitiMenu((sitiMenuSalvati || []).filter((x) => x !== sito)),
    });
  }

  async function salvaSitiMenu(nuovo) {
    const elenco = Array.from(new Set(nuovo));
    disegnaSitiMenu(elenco);
    await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { menuDelSito: { siti: elenco } } });
    flashSaved('menuDelSitoHint');
  }

  function valoreDelCampo(k) {
    switch (k) {
      case 'propostaEmail.attiva': return $('propostaEmailAttiva').checked;
      case 'propostaEmail.incognito': return $('propostaEmailIncognito').checked;
      case 'compilazione.password': return $('compilaPassword').checked;
      case 'compilazione.indirizzi': return $('compilaIndirizzi').checked;
      case 'compilazione.carte': return $('compilaCarte').checked;
      case 'compilazione.salva': return $('compilaSalva').checked;
      case 'compilazione.porta': return $('compilaPorta').checked;
      case 'testoDeiCampi.attivo': return $('testoCampiAttivo').checked;
      case 'testoDeiCampi.giorni': return window.SN_TESTO_CAMPI.opzioni({ testoDeiCampi: { giorni: Number($('testoCampiGiorni').value) } }).giorni;
      case 'schedePagine.giudizio': return $('schedePagineGiudizio').checked;
      case 'aiutoCommenti.enabled': return $('aiutoCommenti').checked;
      case 'traduzionePagina.nascoste': return modoNascoste($('traduzioneNascoste').value);
      case 'letturaPagineAccessi': return accessiLettura($('letturaPagineAccessi').value);
      case 'commentiTutti.modo': return modoCommentiTutti($('commentiTutti').value);
      case 'security.cookies.dimenticaDopoMin': return minutiPrimaDiDimenticare({ dimenticaDopoMin: $('dimenticaSitoDopo').value });
      case 'descriviImmagini.enabled': return $('descriviImmagini').checked;
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    switch (k) {
      case 'propostaEmail.attiva': return !(s.propostaEmail && s.propostaEmail.attiva === false);
      case 'propostaEmail.incognito': return !!(s.propostaEmail && s.propostaEmail.incognito === true);
      case 'compilazione.password': return !(s.compilazione && s.compilazione.password === false);
      case 'compilazione.indirizzi': return !(s.compilazione && s.compilazione.indirizzi === false);
      case 'compilazione.carte': return !(s.compilazione && s.compilazione.carte === false);
      case 'compilazione.salva': return !(s.compilazione && s.compilazione.salva === false);
      case 'compilazione.porta': return !(s.compilazione && s.compilazione.porta === false);
      case 'testoDeiCampi.attivo': return window.SN_TESTO_CAMPI.opzioni(s).attivo;
      case 'testoDeiCampi.giorni': return window.SN_TESTO_CAMPI.opzioni(s).giorni;
      case 'schedePagine.giudizio': return !(s.schedePagine && s.schedePagine.giudizio === false);
      case 'aiutoCommenti.enabled': return !(s.aiutoCommenti && s.aiutoCommenti.enabled === false);
      case 'traduzionePagina.nascoste': return nascosteDellaTraduzione(s);
      case 'letturaPagineAccessi': return accessiLettura(s.letturaPagineAccessi);
      case 'commentiTutti.modo': return modoCommentiTutti(s.commentiTutti && s.commentiTutti.modo);
      case 'security.cookies.dimenticaDopoMin': return minutiPrimaDiDimenticare(s.security && s.security.cookies);
      case 'descriviImmagini.enabled': return !(s.descriviImmagini && s.descriviImmagini.enabled === false);
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    if (vuole('propostaEmail.attiva')) $('propostaEmailAttiva').checked = !(settings.propostaEmail && settings.propostaEmail.attiva === false);
    if (vuole('propostaEmail.incognito')) $('propostaEmailIncognito').checked = !!(settings.propostaEmail && settings.propostaEmail.incognito === true);
    $('propostaEmailIncognito').disabled = !$('propostaEmailAttiva').checked;
    for (const [id, k] of [['compilaPassword', 'password'], ['compilaIndirizzi', 'indirizzi'], ['compilaCarte', 'carte'], ['compilaSalva', 'salva'], ['compilaPorta', 'porta']]) {
      if (vuole(`compilazione.${k}`)) $(id).checked = !(settings.compilazione && settings.compilazione[k] === false);
    }
    const testoCampi = window.SN_TESTO_CAMPI.opzioni(settings);
    if (vuole('testoDeiCampi.attivo')) $('testoCampiAttivo').checked = testoCampi.attivo;
    if (vuole('testoDeiCampi.giorni')) $('testoCampiGiorni').value = String(testoCampi.giorni);
    $('testoCampiGiorni').disabled = !$('testoCampiAttivo').checked;
    window.SN_PREF_TESTO_CAMPI?.aggiorna();
    if (vuole('schedePagine.giudizio')) $('schedePagineGiudizio').checked = !(settings.schedePagine && settings.schedePagine.giudizio === false);
    if (vuole('aiutoCommenti.enabled')) $('aiutoCommenti').checked = !(settings.aiutoCommenti && settings.aiutoCommenti.enabled === false);
    if (vuole('traduzionePagina.nascoste')) $('traduzioneNascoste').value = nascosteDellaTraduzione(settings);
    if (vuole('letturaPagineAccessi')) $('letturaPagineAccessi').value = accessiLettura(settings.letturaPagineAccessi);
    if (vuole('commentiTutti.modo')) $('commentiTutti').value = modoCommentiTutti(settings.commentiTutti && settings.commentiTutti.modo);
    if (vuole('security.cookies.dimenticaDopoMin')) $('dimenticaSitoDopo').value = String(minutiPrimaDiDimenticare(settings.security && settings.security.cookies));
    if (vuole('descriviImmagini.enabled')) $('descriviImmagini').checked = !(settings.descriviImmagini && settings.descriviImmagini.enabled === false);
  }

  function disegna(settings) {
    disegnaSitiMenu(settings.menuDelSito && settings.menuDelSito.siti);
  }

  function riallinea(settings) {
    const sitiMenu = settings.menuDelSito && settings.menuDelSito.siti;
    if (JSON.stringify(sitiMenu || []) !== JSON.stringify(sitiMenuSalvati || [])) disegnaSitiMenu(sitiMenu);
  }

  function preparaTendine() {
    // I valori della tendina li scrive constants.js: la pagina nomina solo quale dei due (#1290.2).
    for (const o of $('traduzioneNascoste').options) o.value = NASCOSTE_TRADUZIONE[o.dataset.modo];
    for (const o of $('letturaPagineAccessi').options) o.value = ACCESSI_LETTURA[o.dataset.modo];
    for (const o of $('commentiTutti').options) o.value = COMMENTI_TUTTI[o.dataset.modo];
  }

  function ascolta() {
    // Spenta la proposta, «anche in incognito» non ha niente da aggiungere.
    $('propostaEmailAttiva').addEventListener('change', () => {
      $('propostaEmailIncognito').disabled = !$('propostaEmailAttiva').checked;
      persist();
    });
    $('propostaEmailIncognito').addEventListener('change', persist);
    for (const id of ['compilaPassword', 'compilaIndirizzi', 'compilaCarte', 'compilaSalva', 'compilaPorta']) $(id).addEventListener('change', persist);
    // Spento, quello già tenuto se ne va (lo cancella il main): il conto accanto al tasto lo deve dire.
    for (const id of ['testoCampiAttivo', 'testoCampiGiorni']) {
      $(id).addEventListener('change', async () => {
        $('testoCampiGiorni').disabled = !$('testoCampiAttivo').checked;
        await persist();
        setTimeout(() => window.SN_PREF_TESTO_CAMPI?.aggiorna(), 300);
      });
    }
    $('schedePagineGiudizio').addEventListener('change', persist);
    $('aiutoCommenti').addEventListener('change', persist);
    $('traduzioneNascoste').addEventListener('change', persist);
    $('letturaPagineAccessi').addEventListener('change', persist);
    $('commentiTutti').addEventListener('change', persist);
    $('dimenticaSitoDopo').addEventListener('change', persist);
    $('descriviImmagini').addEventListener('change', persist);
  }

  window.SN_PREF_SITI = {
    init(deps) { ({ $, MSG, righeConCrocetta, flashSaved, persist } = deps); },
    preparaTendine, disegna, riallinea, valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
