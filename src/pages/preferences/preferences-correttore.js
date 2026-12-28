// Preferenze → il correttore e gli altri interruttori di funzione (featureFlags): cosa segna, i suoi tempi (#1446),
// quante volte serve per imparare (#1447). Gli aiuti (`$`, `persist`) li passa preferences.js.
(function () {
  'use strict';

  const { tempiCorrettore, soglieCorrettore } = window.SN_CONST;

  let $ = null;
  let persist = null;

  // Gli interruttori di funzione con il loro valore di serie: acceso finché non è `false`, o spento finché non è `true`.
  const INTERRUTTORI = [['help', 'aiutoAcceso', true], ['spellcheck', 'correttoreAcceso', true], ['spellcheckContext', 'correttoreSuggerimenti', true]];
  // I tempi del correttore (#1446): campo per chiave; limiti e predefiniti in SN_CONST.CORRETTORE_TEMPI.
  const CAMPI_TEMPI_CORRETTORE = { pausaRapidoMs: 'correttorePausaRapido', ogniRapidoMs: 'correttoreOgniRapido', pausaRagionatoMs: 'correttorePausaRagionato' };
  const tempoCorrettoreDelCampo = (campo) => tempiCorrettore({ correttore: { [campo]: $(CAMPI_TEMPI_CORRETTORE[campo]).value } })[campo];
  // Quante volte serve per imparare (#1447): limiti e predefiniti in SN_CONST.CORRETTORE_SOGLIE.
  const CAMPI_SOGLIE_CORRETTORE = { accettiPerImparare: 'correttoreAccetti', annulliPerImparare: 'correttoreAnnulli', riscrittePerImparare: 'correttoreRiscritte' };
  const sogliaCorrettoreDelCampo = (campo) => soglieCorrettore({ correttore: { [campo]: $(CAMPI_SOGLIE_CORRETTORE[campo]).value } })[campo];
  const interruttore = (s, nome, diSerie) => {
    const v = s.featureFlags && s.featureFlags[nome];
    return diSerie ? v !== false : v === true;
  };

  function valoreDelCampo(k) {
    switch (k) {
      case 'featureFlags.help': return $('aiutoAcceso').checked;
      case 'featureFlags.spellcheck': return $('correttoreAcceso').checked;
      case 'featureFlags.spellcheckContext': return $('correttoreSuggerimenti').checked;
      case 'correttore.modelloErrori': return $('correttoreModello').checked;
      case 'correttore.ripetizioni': return $('correttoreRipetizioni').checked;
      case 'correttore.segnaposti': return $('correttoreSegnaposti').checked;
      case 'correttore.segnapostiWeb': return $('correttoreSegnapostiWeb').checked;
      case 'correttore.pausaRapidoMs': return tempoCorrettoreDelCampo('pausaRapidoMs');
      case 'correttore.ogniRapidoMs': return tempoCorrettoreDelCampo('ogniRapidoMs');
      case 'correttore.pausaRagionatoMs': return tempoCorrettoreDelCampo('pausaRagionatoMs');
      case 'correttore.automatica': return $('correttoreAutomatica').checked;
      case 'correttore.accettiPerImparare': return sogliaCorrettoreDelCampo('accettiPerImparare');
      case 'correttore.annulliPerImparare': return sogliaCorrettoreDelCampo('annulliPerImparare');
      case 'correttore.riscrittePerImparare': return sogliaCorrettoreDelCampo('riscrittePerImparare');
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    switch (k) {
      case 'correttore.modelloErrori': return !(s.correttore && s.correttore.modelloErrori === false);
      case 'correttore.ripetizioni': return !(s.correttore && s.correttore.ripetizioni === false);
      case 'correttore.segnaposti': return !(s.correttore && s.correttore.segnaposti === false);
      case 'correttore.segnapostiWeb': return !(s.correttore && s.correttore.segnapostiWeb === false);
      case 'correttore.pausaRapidoMs':
      case 'correttore.ogniRapidoMs':
      case 'correttore.pausaRagionatoMs': return tempiCorrettore(s)[k.split('.')[1]];
      case 'correttore.automatica': return !(s.correttore && s.correttore.automatica === false);
      case 'correttore.accettiPerImparare':
      case 'correttore.annulliPerImparare':
      case 'correttore.riscrittePerImparare': return soglieCorrettore(s)[k.split('.')[1]];
      case 'featureFlags.help':
      case 'featureFlags.spellcheck':
      case 'featureFlags.spellcheckContext': {
        const [nome, , diSerie] = INTERRUTTORI.find(([n]) => k === `featureFlags.${n}`);
        return interruttore(s, nome, diSerie);
      }
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    for (const [nome, id, diSerie] of INTERRUTTORI) {
      if (vuole(`featureFlags.${nome}`)) $(id).checked = interruttore(settings, nome, diSerie);
    }
    const corr = settings.correttore || {};
    if (vuole('correttore.modelloErrori')) $('correttoreModello').checked = corr.modelloErrori !== false;
    if (vuole('correttore.ripetizioni')) $('correttoreRipetizioni').checked = corr.ripetizioni !== false;
    if (vuole('correttore.segnaposti')) $('correttoreSegnaposti').checked = corr.segnaposti !== false;
    if (vuole('correttore.segnapostiWeb')) $('correttoreSegnapostiWeb').checked = corr.segnapostiWeb !== false;
    const tempiCorr = tempiCorrettore(settings);
    for (const [campo, id] of Object.entries(CAMPI_TEMPI_CORRETTORE)) {
      if (vuole(`correttore.${campo}`)) $(id).value = String(tempiCorr[campo]);
    }
    if (vuole('correttore.automatica')) $('correttoreAutomatica').checked = corr.automatica !== false;
    const soglieCorr = soglieCorrettore(settings);
    for (const [campo, id] of Object.entries(CAMPI_SOGLIE_CORRETTORE)) {
      if (vuole(`correttore.${campo}`)) $(id).value = String(soglieCorr[campo]);
    }
  }

  function ascolta() {
    for (const [, id] of INTERRUTTORI) $(id).addEventListener('change', persist);
    $('correttoreModello').addEventListener('change', persist);
    $('correttoreRipetizioni').addEventListener('change', persist);
    $('correttoreSegnaposti').addEventListener('change', persist);
    $('correttoreSegnapostiWeb').addEventListener('change', persist);
    for (const [campo, id] of Object.entries(CAMPI_TEMPI_CORRETTORE)) {
      $(id).addEventListener('change', persist);
      // Al blur il campo mostra il valore davvero in uso: uno fuori dai limiti torna dentro, a vista.
      $(id).addEventListener('blur', () => { $(id).value = String(tempiCorrettore({ correttore: { [campo]: $(id).value } })[campo]); });
    }
    $('correttoreAutomatica').addEventListener('change', persist);
    for (const [campo, id] of Object.entries(CAMPI_SOGLIE_CORRETTORE)) {
      $(id).addEventListener('change', persist);
      $(id).addEventListener('blur', () => { $(id).value = String(soglieCorrettore({ correttore: { [campo]: $(id).value } })[campo]); });
    }
  }

  window.SN_PREF_CORRETTORE = {
    init(deps) { ({ $, persist } = deps); },
    valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
