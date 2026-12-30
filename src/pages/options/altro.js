// Logica pagina "Altro" — opzioni secondarie spostate qui da Opzioni: i siti dove Filo è spento (blocklist,
// #843), più le scorciatoie alle app. Niente «Salva»: le caselle passano da SN_CASELLE.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const I18n = window.SN_I18N;
  const Storage = window.SN_STORAGE;
  // Quello che si incolla («https://www.Sito.it/x») si riduce come in Sicurezza, e si mostra ridotto.
  const Siti = window.SN_NOMI_SITO;

  function $(id) { return document.getElementById(id); }

  function fillStaticText() {
    document.title = I18n.t('options_title') + ' — ' + I18n.t('options_other');
    $('title').textContent = I18n.t('options_other');
    $('backToModels').textContent = I18n.t('options_back_to_models');
    $('h-correttore').textContent = 'Correttore';
    for (const [id, chiave] of [['spellcheckErrori', 'spell_switch_errori'], ['spellcheckSuggerimenti', 'spell_switch_suggerimenti'], ['spellcheckAutomatica', 'spell_switch_automatica'], ['spellcheckSegnaposti', 'spell_switch_segnaposti']]) {
      $(`${id}-label`).textContent = I18n.t(chiave);
      $(`${id}-desc`).textContent = I18n.t(`${chiave}_desc`);
    }
    $('h-blocklist').textContent = I18n.t('options_blocklist');
    $('blocklistDesc').textContent = I18n.t('options_blocklist_desc');
    $('h-shortcuts').textContent = I18n.t('options_shortcuts');
    $('savedHint').textContent = I18n.t('options_saved');
    $('openHome').textContent = 'Aperti per dopo';
    $('openHistory').textContent = 'Cronologia AI';
    $('openSpellcheck').textContent = 'Gestisci correttore';
  }

  // Le scorciatoie come valgono adesso: le quattro di Filo le sceglie l'utente in Preferenze (#842), e su Mac
  // si premono con altri tasti: i nomi si chiedono a SN_TASTI, mai scritti qui.
  function disegnaScorciatoie(settings) {
    const sc = $('shortcutsList');
    const T = window.SN_TASTI;
    const combinazioni = (settings && settings.combinazioni) || {};
    T.usaScorciatoieFilo(settings && settings.scorciatoie, combinazioni);
    sc.textContent = '';
    // Ctrl+Tab come l'ha scelto l'utente (#2376); l'ordine della barra resta su Ctrl+PagGiù e Ctrl+PagSu.
    const { modo } = window.SN_CONST.ctrlTab(settings && settings.ctrlTab);
    const ctrlTab = {
      recenti: [[T.etichettaSchedaVicina('dopo'), 'Torna alla scheda usata prima; tenendo premuto scegli fra le recenti'],
        [T.etichettaSchedaVicina('prima'), 'Scorri le schede recenti dalla meno recente']],
      barra: [[T.etichettaSchedaVicina('dopo'), 'Vai alla scheda successiva'], [T.etichettaSchedaVicina('prima'), 'Vai alla scheda precedente']],
      spento: [],
    }[modo];
    const righe = [
      ...T.scorciatoieFilo().map((s) => [s.etichetta, s.nome]),
      [T.etichettaSaltoScheda(), T.descrizioneSaltoScheda()],
      ...ctrlTab,
      [T.etichettaSchedaInBarra('dopo'), 'Vai alla scheda a destra nella barra'],
      [T.etichettaSchedaInBarra('prima'), 'Vai alla scheda a sinistra nella barra'],
      [T.etichettaIndietro(), 'Torna alla pagina precedente'],
      [T.etichettaAvanti(), 'Vai alla pagina successiva'],
      [T.etichettaBarra(), 'Apri e chiudi la barra laterale'],
      [T.etichettaSchermoIntero(), 'Metti e togli lo schermo intero'],
      ...window.SN_COMBINAZIONI.lista(combinazioni).map((c) => [c.etichetta, `${c.nome}, sull'elemento sotto il puntatore`]),
    ];
    for (const [k, v] of righe) {
      const li = document.createElement('li');
      li.textContent = `${k} — ${v}`;
      sc.appendChild(li);
    }
  }

  async function load() {
    fillStaticText();
    const settings = await Storage.getSettings();
    window.SN_PAGE_THEME = settings.theme;
    window.SN_PAGE_BOOTSTRAP.applyTheme(settings.theme);
    disegnaScorciatoie(settings);
    $('blocklist').value = Siti.testoDaElenco(settings.blocklist);
    mostrato = $('blocklist').value;
    for (const [id, percorso] of INTERRUTTORI) $(id).checked = valoreDi(settings, percorso) !== false;
    $('spellcheckAutomatica').checked = settings.correttore?.automatica !== false;
  }

  function mostraSalvato() {
    const hint = $('savedHint');
    hint.classList.add('sn-show');
    window.SN_AVVISI.aTempo(hint, 1500, () => hint.classList.remove('sn-show'));
  }

  // I due segni del correttore e i segnaposti (#1448) stanno insieme qui e nella chat (#1115): ognuno si spegne da solo.
  const INTERRUTTORI = [['spellcheckErrori', 'featureFlags.spellcheck'], ['spellcheckSuggerimenti', 'featureFlags.spellcheckContext'],
    ['spellcheckSegnaposti', 'correttore.segnaposti']];
  const valoreDi = (s, percorso) => percorso.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), s);
  async function salvaInterruttore(id, percorso) {
    const [sezione, voce] = percorso.split('.');
    await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { [sezione]: { [voce]: $(id).checked } } });
    mostraSalvato();
  }

  // L'elenco come la pagina l'ha letto o scritto l'ultima volta: un cambio arrivato da altrove (la chat, il tasto
  // destro) si mostra solo se qui non si sta scrivendo (#949). Le righe che non sono siti restano al loro posto.
  let mostrato = null;
  let scartate = [];

  function avvisoRighe(righe) {
    const el = $('blocklistError');
    el.textContent = righe.length ? I18n.t('options_blocklist_invalid', righe.join(', ')) : '';
    el.hidden = !righe.length;
  }

  // `riscrivi`: a gesto finito (uscita, incolla) la casella mostra i siti ridotti e dice le righe scartate; mentre
  // si scrive no, perché «faceb» è una riga a metà e il cursore non deve saltare.
  async function save({ riscrivi = false } = {}) {
    const biglietto = caselle.spedita('blocklist');
    const el = $('blocklist');
    const letto = Siti.elencoDaTesto(el.value);
    scartate = letto.scartate;
    if (riscrivi) {
      const testo = Siti.testoDaElenco(letto.valid, letto.scartate);
      if (el.value !== testo) {
        const inFondo = el.selectionEnd === el.value.length;
        el.value = testo;
        if (inFondo || document.activeElement === el) el.setSelectionRange(testo.length, testo.length);
      }
      avvisoRighe(letto.invalid);
    } else if (!letto.invalid.length) {
      avvisoRighe([]);
    }
    mostrato = el.value;
    await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { blocklist: letto.valid }, mentreScrive: !riscrivi });
    if (caselle.aggiornata('blocklist', biglietto)) mostraSalvato();
  }

  // I domini esclusi non hanno un «Salva», e chiudere la scheda non avvisa la pagina (#590.5).
  const caselle = window.SN_CASELLE.crea({
    spegni: () => $('savedHint').classList.remove('sn-show'),
    avvisi: () => avvisoRighe(Siti.elencoDaTesto($('blocklist').value).invalid),
  });
  caselle.registra('blocklist', (avvisi) => save({ riscrivi: avvisi === true }));

  if (chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === MSG.SETTINGS_UPDATED && msg.settings) disegnaScorciatoie(msg.settings);
      if (!msg || msg.type !== MSG.SETTINGS_UPDATED || !msg.settings || mostrato === null) return;
      const el = $('blocklist');
      const scritti = Siti.elencoDaTesto(el.value).valid;
      // Uno stesso elenco con altre righe vuote non si riscrive: chi scrive perderebbe l'a capo appena battuto.
      const tieniElenco = el.value !== mostrato || JSON.stringify(scritti) === JSON.stringify(msg.settings.blocklist || []);
      const toccati = window.SN_VOCI_IMPOSTAZIONI.riallineaPagina('altro', msg.settings, {
        salta: (id) => id === 'blocklist' && tieniElenco,
        elenco: (_id, lista) => Siti.testoDaElenco(lista, scartate),
      });
      if (toccati.includes('blocklist')) mostrato = el.value;
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    load();
    // Un indirizzo incollato è un gesto finito: si riduce subito, come all'uscita.
    $('blocklist').addEventListener('input', (e) => {
      if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') { save({ riscrivi: true }); return; }
      caselle.cambiato('blocklist', e);
    });
    $('blocklist').addEventListener('change', () => save({ riscrivi: true }));
    for (const [id, percorso] of INTERRUTTORI) $(id).addEventListener('change', () => salvaInterruttore(id, percorso));
    // La correzione automatica a fine parola (#1447): accesa di serie, si spegne da sola.
    $('spellcheckAutomatica').addEventListener('change', async () => {
      await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { correttore: { automatica: $('spellcheckAutomatica').checked } } });
      mostraSalvato();
    });
    // #252 — indirizzo canonico filo://<page>/<file> (non la forma legacy
    // filo://src/pages/…): un solo URL per pagina, e la scheda già aperta viene
    // riportata a fuoco invece di duplicarla.
    $('openHome').addEventListener('click', () => {
      chrome.tabs.create({ url: 'filo://home/home.html' });
    });
    $('openHistory').addEventListener('click', () => {
      chrome.tabs.create({ url: 'filo://history/history.html' });
    });
    $('openArchive').addEventListener('click', () => {
      chrome.tabs.create({ url: 'filo://quaderno/quaderno.html' });
    });
    $('openSpellcheck').addEventListener('click', () => {
      chrome.tabs.create({ url: 'filo://spellcheck/spellcheck.html' });
    });
    $('cambiaScorciatoie').addEventListener('click', () => {
      chrome.tabs.create({ url: 'filo://preferences/preferences.html#sec-scorciatoie' });
    });
  });
})();
