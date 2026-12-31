// Preferenze: il lettore audio (#3492). Quale casella è quale scelta sta qui; il salvataggio resta quello di tutti
// (preferences.js), e valori ammessi e di serie li dà SN_LETTORE_AUDIO.opzioni.
(function () {
  'use strict';

  const L = window.SN_LETTORE_AUDIO;
  const $ = (id) => document.getElementById(id);
  const CASELLE = { attivo: 'lettoreAttivo', coda: 'lettoreCoda', pausaConAltri: 'lettorePausa', trascriviDaSolo: 'lettoreTrascrivi' };
  const PROPOSTE = { trascrivi: 'lettoreProponiTrascrivi', ripeti: 'lettoreProponiRipeti' };
  const PREFISSO = 'lettoreAudio.';
  let persist = null;

  function valoreDelCampo(k) {
    switch (k) {
      case 'lettoreAudio.attivo': return $(CASELLE.attivo).checked;
      case 'lettoreAudio.partenza': return L.opzioni({ partenza: $('lettorePartenza').value }).partenza;
      case 'lettoreAudio.coda': return $(CASELLE.coda).checked;
      case 'lettoreAudio.pausaConAltri': return $(CASELLE.pausaConAltri).checked;
      case 'lettoreAudio.trascriviDaSolo': return $(CASELLE.trascriviDaSolo).checked;
      case 'lettoreAudio.spente': return L.opzioni({ spente: L.PROPOSTE.filter((p) => !$(PROPOSTE[p]).checked) }).spente;
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    return k.startsWith(PREFISSO) ? L.opzioni(s.lettoreAudio)[k.slice(PREFISSO.length)] : undefined;
  }

  // Senza il lettore le altre scelte non fanno niente: restano leggibili, ma spente.
  function spegni() {
    const acceso = $('lettoreAttivo').checked;
    for (const id of [...Object.values(CASELLE), ...Object.values(PROPOSTE), 'lettorePartenza']) if (id !== 'lettoreAttivo') $(id).disabled = !acceso;
  }

  function riempi(settings, vuole) {
    const o = L.opzioni(settings.lettoreAudio);
    for (const [n, id] of Object.entries(CASELLE)) if (vuole(PREFISSO + n)) $(id).checked = o[n];
    if (vuole(`${PREFISSO}partenza`)) $('lettorePartenza').value = o.partenza;
    if (vuole(`${PREFISSO}spente`)) for (const [p, id] of Object.entries(PROPOSTE)) $(id).checked = !o.spente.includes(p);
    spegni();
  }

  function ascolta() {
    for (const id of [...Object.values(CASELLE), ...Object.values(PROPOSTE), 'lettorePartenza']) $(id).addEventListener('change', () => { spegni(); persist(); });
    const T = window.SN_TASTI;
    $('lettoreRiga').title = `Un audio aperto in Filo mostra l'onda del suono, e se è parlato il testo. Mentre scrivi in una pagina di Filo, ${T.etichettaAscolto('alterna')} ferma e riprende l'audio e ${T.etichettaAscolto('indietro3')} torna indietro di 3 secondi. Spento, un audio si apre con la barra semplice.`;
  }

  window.SN_PREF_LETTORE_AUDIO = {
    init(deps) { ({ persist } = deps); },
    valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
