// Preferenze → avvisi al centro dello schermo (#4306): gli interruttori in Notifiche e i valori in Avanzate. Muovendo un
// cursore l'avviso compare dal vero con quel valore; l'esempio lo sceglie e lo mostra il main. Limiti: avvisiCentro.js.
(function () {
  'use strict';

  let $ = null;
  let MSG = null;
  let persist = null;
  let caselle = null;
  let cifre = null;
  let salvate = null;

  const R = window.SN_AVVISI_CENTRO;
  const secondi = (ms) => `${cifre(ms / 1000)} s`;
  const perCento = (n) => `${cifre(n)}%`;
  const INTERRUTTORI = { batteria: 'centroBatteria', dispositivi: 'centroDispositivi', rete: 'centroRete', download: 'centroDownload', avvisoWindows: 'centroAvvisoWindows', suono: 'centroSuono' };
  const CURSORI = {
    ogniUno: { id: 'centroOgniUno', passo: 1, detto: (n) => (n ? `dal ${n}% in giù` : 'mai') },
    suonoVolume: { id: 'centroSuonoVolume', passo: 10, detto: perCento },
    opacita: { id: 'centroOpacita', passo: 5, detto: perCento },
    grandezza: { id: 'centroGrandezza', passo: 5, detto: perCento },
    altezza: { id: 'centroAltezza', passo: 1, detto: perCento },
    comparsaMs: { id: 'centroComparsaMs', passo: 50, detto: secondi },
    restaMs: { id: 'centroRestaMs', passo: 100, detto: secondi },
    restaTestoMs: { id: 'centroRestaTestoMs', passo: 100, detto: secondi },
    svanisceMs: { id: 'centroSvanisceMs', passo: 100, detto: secondi },
  };
  const sua = (k) => (String(k).startsWith('avvisiCentro.') ? k.slice('avvisiCentro.'.length) : null);

  // Un elenco vuoto è una scelta (nessuna soglia); un testo senza numeri no, e restano quelle di prima.
  function soglieScritte() {
    const t = $('centroSoglie').value;
    if (!t.trim()) return [];
    const v = R.soglieValide(t.split(/[^\d]+/).filter(Boolean));
    return v.length ? v : salvate.soglie;
  }
  function valoreDelCampo(k) {
    const c = sua(k);
    if (!c) return undefined;
    if (INTERRUTTORI[c]) return $(INTERRUTTORI[c]).checked;
    if (CURSORI[c]) return Number($(CURSORI[c].id).value);
    return c === 'soglie' ? soglieScritte() : undefined;
  }
  function valoreSalvato(s, k) {
    const c = sua(k);
    return c ? R.normalizza(s.avvisiCentro)[c] : undefined;
  }
  function mostraValore(c) { $(`${CURSORI[c].id}Val`).textContent = CURSORI[c].detto(Number($(CURSORI[c].id).value)); }

  function riempi(settings, vuole) {
    salvate = R.normalizza(settings.avvisiCentro);
    for (const [c, id] of Object.entries(INTERRUTTORI)) if (vuole(`avvisiCentro.${c}`)) $(id).checked = salvate[c];
    for (const [c, { id }] of Object.entries(CURSORI)) if (vuole(`avvisiCentro.${c}`)) { $(id).value = String(salvate[c]); mostraValore(c); }
    if (vuole('avvisiCentro.soglie')) $('centroSoglie').value = salvate.soglie.join(', ');
  }

  // Un avviso che questo computer non può dare non si sceglie.
  function togliImpossibili() {
    chrome.runtime.sendMessage({ type: MSG.AVVISI_CENTRO_VOCI }).then((r) => {
      for (const el of document.querySelectorAll('[data-centro]')) el.hidden = !!(r && r.ok && r.voci[el.dataset.centro] === false);
    }).catch(() => {});
  }

  let ultimo = 0;
  let inAttesa = null;
  // Mentre il cursore si muove: un esempio ogni tanto, e sempre quello dell'ultimo valore.
  function mostra(c) {
    clearTimeout(inAttesa);
    const manda = () => { ultimo = Date.now(); chrome.runtime.sendMessage({ type: MSG.AVVISI_CENTRO_ESEMPIO, campo: c, valore: valoreDelCampo(`avvisiCentro.${c}`) }).catch(() => {}); };
    const manca = 120 - (Date.now() - ultimo);
    if (manca <= 0) manda(); else inAttesa = setTimeout(manda, manca);
  }

  function ascolta() {
    for (const id of Object.values(INTERRUTTORI)) $(id).addEventListener('change', persist);
    for (const [c, { id }] of Object.entries(CURSORI)) {
      $(id).addEventListener('input', () => { mostraValore(c); if (c !== 'suonoVolume') mostra(c); });
      $(id).addEventListener('change', persist);
    }
    $('centroSoglie').addEventListener('input', (e) => caselle.cambiato('pref', e));
    $('centroSoglie').addEventListener('change', persist);
    $('centroSoglie').addEventListener('blur', () => { $('centroSoglie').value = soglieScritte().join(', '); });
  }

  window.SN_PREF_AVVISI_CENTRO = {
    init(deps) {
      ({ $, MSG, persist, caselle, cifre } = deps);
      salvate = R.normalizza(null);
      for (const [c, { id, passo }] of Object.entries(CURSORI)) {
        const [min, max] = R.LIMITI[c];
        Object.assign($(id), { min: String(min), max: String(max), step: String(passo) });
      }
      togliImpossibili();
    },
    valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
