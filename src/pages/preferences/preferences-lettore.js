// Preferenze → «File di testo e di codice» (#3493): i controlli del lettore dei file e dei tipi che si aprono con Filo.
// Salva preferences.js, che chiede qui valori e campi; voci e valori di serie: src/shared/preferenzeLettore.js.
(function () {
  'use strict';

  const P = window.SN_PREFERENZE_LETTORE;
  const $ = (id) => document.getElementById(id);
  const CAMPI = [{ k: 'lettore.spiega', id: 'lettoreSpiega', scelta: true }, ...P.VOCI];
  // Senza Filo come programma i tipi accanto non fanno niente: non compaiono.
  const mostraTipi = () => { $('editorCodiceTipi').hidden = !$('editorCodicePredefinito').checked; };

  let persist = null;

  window.SN_PREF_LETTORE = {
    init(deps) { ({ persist } = deps); },
    valoreDelCampo(k) {
      const c = CAMPI.find((x) => x.k === k);
      return !c ? undefined : c.scelta ? $(c.id).value : $(c.id).checked;
    },
    valoreSalvato: P.salvato,
    riempi(settings, vuole) {
      for (const c of CAMPI) {
        if (!vuole(c.k)) continue;
        if (c.scelta) $(c.id).value = P.salvato(settings, c.k);
        else $(c.id).checked = P.salvato(settings, c.k);
      }
      mostraTipi();
    },
    ascolta() {
      for (const c of CAMPI) $(c.id).addEventListener('change', persist);
      $('editorCodicePredefinito').addEventListener('change', mostraTipi);
    },
  };
})();
