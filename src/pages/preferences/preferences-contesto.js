// Preferenze → quanto Filo ricorda in chat e quanto risponde: tetti del contesto (#868), lunghezza delle risposte
// (#1097.3), soglia della corsia veloce (#3178), con le stime di costo. Gli aiuti li passa preferences.js.
(function () {
  'use strict';

  let $ = null;
  let MSG = null;
  let caselle = null;
  let persist = null;

  // Quanto ricorda la chat (#868): vuoto = come i predefiniti; fuori scala si riporta dentro come fa il main.
  const tettoContesto = (k, v) => window.SN_FILO_CONTESTO.numeroDelTetto(k, v);
  function canonContesto() {
    const FC = window.SN_FILO_CONTESTO;
    for (const k of FC.NUMERI_DEI_TETTI) {
      const id = FC.campoDelTetto(k);
      const v = tettoContesto(k, $(id).value);
      $(id).value = v == null ? '' : String(v);
    }
  }
  // Quanto può essere lunga una risposta (#1097.3): vuoto = come i predefiniti; fuori scala torna dentro come nel main.
  const CAMPI_LUNGHEZZA = [['conversazioni', 'lunghezzaConversazioni'], ['testi', 'lunghezzaTesti'], ['brevi', 'lunghezzaBrevi']];
  const tettoRisposte = (v) => window.SN_LUNGHEZZA_RISPOSTE.numeroIn(v);
  function canonLunghezza() {
    for (const [, id] of CAMPI_LUNGHEZZA) {
      const v = tettoRisposte($(id).value);
      $(id).value = v == null ? '' : String(v);
    }
  }

  // La sicurezza della corsia veloce (#3178): salvata fra 0,5 e 1, nel campo in percento; vuoto = come i predefiniti.
  const sogliaCorsia = (v) => window.SN_CORSIA_VELOCE.sogliaIn(v);
  const percentoCorsia = (v) => { const n = sogliaCorsia(v); return n == null ? '' : String(Math.round(n * 100)); };
  const canonCorsia = () => { $('corsiaSoglia').value = percentoCorsia($('corsiaSoglia').value); };

  let stimaSoglia = null;
  let stimaBudget = null;
  let stimaMemoria = null;
  function preparaStime() {
    // Accanto alla soglia di compattazione, la sua stima: costo al mese e attesa, coi prezzi di adesso (filo_design.txt).
    stimaSoglia = window.SN_FILO_CONTESTO.stimatoreSoglia({
      campo: () => $('contestoSoglia'), uscita: () => $('contestoSogliaStima'),
      chiedi: (soglia) => chrome.runtime.sendMessage({ type: MSG.FILO_STIMA_SOGLIA, soglia }),
    });
    stimaBudget = window.SN_FILO_CONTESTO.stimatoreBudget({
      trova: $, chiedi: (q) => chrome.runtime.sendMessage({ type: MSG.FILO_STIMA_SOGLIA, ...q }),
    });
    stimaMemoria = window.SN_FILO_CONTESTO.stimatoreMemoria({
      trova: $, chiedi: (q) => chrome.runtime.sendMessage({ type: MSG.FILO_STIMA_SOGLIA, ...q }),
    });
    window.SN_FILO_CONTESTO.limitiAiCampi($);
  }

  // I segnaposto dicono il valore che vale quando il campo è vuoto: quello dei Modelli predefiniti, o del codice.
  async function segnapostiContesto() {
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.DEFAULT_MODELS_PUBLIC });
      const d = { ...((r && r.contestoFiloDiSerie) || {}), ...((r && r.contestoFilo) || {}) };
      const FC = window.SN_FILO_CONTESTO;
      for (const k of FC.NUMERI_DEI_TETTI) if (d[k] != null) $(FC.campoDelTetto(k)).placeholder = String(d[k]);
      stimaSoglia();
      stimaBudget();
      stimaMemoria();
      if (d.cache) $('contestoCachePredefinita').textContent = `Come i predefiniti (${d.cache === '1h' ? 'un\'ora' : '5 minuti'})`;
      const l = { ...((r && r.lunghezzaRisposteDiSerie) || {}), ...((r && r.lunghezzaRisposte) || {}) };
      for (const [f, id] of CAMPI_LUNGHEZZA) if (l[f] != null) $(id).placeholder = String(l[f]);
      if (r && r.corsiaSogliaPredefinita != null) $('corsiaSoglia').placeholder = percentoCorsia(r.corsiaSogliaPredefinita);
    } catch (_) {}
  }

  function valoreDelCampo(k) {
    switch (k) {
      case 'pagineAlModello.enabled': return $('pagineAlModello').checked;
      case 'contestoFilo.giorni': return tettoContesto('giorni', $('contestoGiorni').value);
      case 'contestoFilo.token': return tettoContesto('token', $('contestoToken').value);
      case 'contestoFilo.soglia': return tettoContesto('soglia', $('contestoSoglia').value);
      case 'contestoFilo.esito': return tettoContesto('esito', $('contestoEsito').value);
      case 'contestoFilo.budget': return tettoContesto('budget', $('contestoBudget').value);
      case 'contestoFilo.memoria': return tettoContesto('memoria', $('contestoMemoria').value);
      case 'contestoFilo.indice': return tettoContesto('indice', $('contestoIndice').value);
      case 'contestoFilo.cache': return window.SN_FILO_CONTESTO.durataIn($('contestoCache').value);
      case 'lunghezzaRisposte.conversazioni': return tettoRisposte($('lunghezzaConversazioni').value);
      case 'lunghezzaRisposte.testi': return tettoRisposte($('lunghezzaTesti').value);
      case 'lunghezzaRisposte.brevi': return tettoRisposte($('lunghezzaBrevi').value);
      case 'corsiaVeloce.soglia': return sogliaCorsia($('corsiaSoglia').value);
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    switch (k) {
      case 'pagineAlModello.enabled': return window.SN_FILO_CONTESTO.pagineAlModello(s);
      case 'contestoFilo.giorni': return tettoContesto('giorni', s.contestoFilo && s.contestoFilo.giorni);
      case 'contestoFilo.token': return tettoContesto('token', s.contestoFilo && s.contestoFilo.token);
      case 'contestoFilo.soglia': return tettoContesto('soglia', s.contestoFilo && s.contestoFilo.soglia);
      case 'contestoFilo.esito': return tettoContesto('esito', s.contestoFilo && s.contestoFilo.esito);
      case 'contestoFilo.budget': return tettoContesto('budget', s.contestoFilo && s.contestoFilo.budget);
      case 'contestoFilo.memoria': return tettoContesto('memoria', s.contestoFilo && s.contestoFilo.memoria);
      case 'contestoFilo.indice': return tettoContesto('indice', s.contestoFilo && s.contestoFilo.indice);
      case 'contestoFilo.cache': return window.SN_FILO_CONTESTO.durataIn(s.contestoFilo && s.contestoFilo.cache);
      case 'lunghezzaRisposte.conversazioni':
      case 'lunghezzaRisposte.testi':
      case 'lunghezzaRisposte.brevi': return tettoRisposte(s.lunghezzaRisposte && s.lunghezzaRisposte[k.split('.')[1]]);
      case 'corsiaVeloce.soglia': return sogliaCorsia(s.corsiaVeloce && s.corsiaVeloce.soglia);
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    if (vuole('pagineAlModello.enabled')) $('pagineAlModello').checked = window.SN_FILO_CONTESTO.pagineAlModello(settings);
    const cf = settings.contestoFilo || {};
    if (vuole('contestoFilo.giorni')) $('contestoGiorni').value = cf.giorni == null ? '' : String(cf.giorni);
    if (vuole('contestoFilo.token')) $('contestoToken').value = cf.token == null ? '' : String(cf.token);
    if (vuole('contestoFilo.soglia')) $('contestoSoglia').value = cf.soglia == null ? '' : String(cf.soglia);
    if (vuole('contestoFilo.esito')) $('contestoEsito').value = cf.esito == null ? '' : String(cf.esito);
    if (vuole('contestoFilo.budget')) $('contestoBudget').value = cf.budget == null ? '' : String(cf.budget);
    if (vuole('contestoFilo.memoria')) $('contestoMemoria').value = cf.memoria == null ? '' : String(cf.memoria);
    if (vuole('contestoFilo.indice')) $('contestoIndice').value = cf.indice == null ? '' : String(cf.indice);
    if (vuole('contestoFilo.cache')) $('contestoCache').value = window.SN_FILO_CONTESTO.durataIn(cf.cache) || '';
    const lr = settings.lunghezzaRisposte || {};
    for (const [f, id] of CAMPI_LUNGHEZZA) {
      if (vuole(`lunghezzaRisposte.${f}`)) $(id).value = lr[f] == null ? '' : String(lr[f]);
    }
    if (vuole('corsiaVeloce.soglia')) $('corsiaSoglia').value = percentoCorsia(settings.corsiaVeloce && settings.corsiaVeloce.soglia);
  }

  function ascolta() {
    $('pagineAlModello').addEventListener('change', persist);
    $('contestoSoglia').addEventListener('input', stimaSoglia);
    for (const id of ['contestoBudget', 'contestoEsito']) $(id).addEventListener('input', stimaBudget);
    for (const id of ['contestoMemoria', 'contestoIndice']) $(id).addEventListener('input', stimaMemoria);
    for (const id of window.SN_FILO_CONTESTO.NUMERI_DEI_TETTI.map(window.SN_FILO_CONTESTO.campoDelTetto)) {
      $(id).addEventListener('change', persist);
      $(id).addEventListener('input', (e) => caselle.cambiato('pref', e));
      $(id).addEventListener('blur', canonContesto);
    }
    $('contestoCache').addEventListener('change', persist);
    for (const [, id] of CAMPI_LUNGHEZZA) {
      $(id).addEventListener('change', persist);
      $(id).addEventListener('input', (e) => caselle.cambiato('pref', e));
      $(id).addEventListener('blur', canonLunghezza);
    }
    $('corsiaSoglia').addEventListener('change', persist);
    $('corsiaSoglia').addEventListener('input', (e) => caselle.cambiato('pref', e));
    $('corsiaSoglia').addEventListener('blur', canonCorsia);
    segnapostiContesto();
  }

  window.SN_PREF_CONTESTO = {
    init(deps) { ({ $, MSG, caselle, persist } = deps); preparaStime(); },
    valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
