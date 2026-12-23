// Preferenze: gli argomenti della riflessione, quanto costa e le parole che la barra della home ha imparato (#3450).
// Gli argomenti li dice il processo principale, che legge i testi; gli aiuti della pagina li passa preferences.js.
(function () {
  'use strict';

  let $ = null;
  let MSG = null;
  let righeConCrocetta = null;
  let flashSaved = null;

  // Un argomento al giorno, due chiamate: la lettura e l'esito di ciò che ha scritto.
  const PASSI_AL_MESE = 60;
  // Prima della prima misura: un modello che ragiona a lungo su una giornata.
  const DURATA_ATTESA = 60 * 1000;

  let argomenti = [];
  let scelte = {};
  let parole = {};
  let ultimaVolta = {};
  let costo = null;

  function disegnaArgomenti() {
    const box = $('riflessioneArgomenti');
    box.textContent = '';
    for (const a of argomenti) {
      const riga = document.createElement('div');
      riga.className = 'sn-toggle-row';
      const label = document.createElement('label');
      const casella = document.createElement('input');
      casella.type = 'checkbox';
      casella.dataset.argomento = a.id;
      casella.checked = scelte[a.id] !== false;
      casella.addEventListener('change', async () => {
        scelte = { ...scelte, [a.id]: casella.checked };
        await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { riflessione: { argomenti: { [a.id]: casella.checked } } } });
        flashSaved('riflessioneHint');
      });
      const nome = document.createElement('span');
      nome.textContent = a.titolo;
      label.append(casella, nome);
      riga.appendChild(label);
      box.appendChild(riga);
    }
  }

  function disegnaParole() {
    const P = window.SN_PAROLE_BARRA;
    const voci = new Map(P.voci(parole).map((v) => [v.chiave, v]));
    $('paroleBarraBlocco').hidden = !voci.size;
    righeConCrocetta($('paroleBarra'), [...voci.keys()], {
      vuoto: '',
      chiave: 'parola',
      testo: (k) => { const v = voci.get(k); return v.a.startsWith('/') ? `/${v.parola} → ${v.a}` : `${v.parola} → ${v.a}`; },
      titolo: 'Dimentica',
      aria: (t) => `Dimentica ${t}`,
      togli: async (k) => {
        const dopo = { ...parole };
        delete dopo[k];
        parole = dopo;
        disegnaParole();
        await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { paroleBarra: dopo } });
        flashSaved('riflessioneHint');
      },
    });
  }

  async function leggi() {
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.FILO_RIFLESSIONE, cosa: 'stato' }); } catch (_) { r = null; }
    argomenti = r && r.ok && Array.isArray(r.argomenti) ? r.argomenti : [];
    disegnaArgomenti();
  }

  async function stima() {
    let s = null;
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.STIMA_COSTO_FUNZIONE, action: window.SN_CONST.ACTIONS.RIFLESSIONE });
      s = r && r.ok ? r.stima : null;
    } catch (_) { s = null; }
    const mese = window.SN_STIMA_COSTO.alMese(s, PASSI_AL_MESE);
    $('riflessioneStima').textContent = mese
      ? `Adesso ${mese}, circa ${RISPOSTA} a riflessione, mentre non usi il computer.`
      : `Costo al mese —${s && s.breve ? `: ${s.breve}` : ''}, circa ${RISPOSTA} a riflessione, mentre non usi il computer.`;
  }

  const mappa = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  function aggiorna(settings) {
    const nuove = mappa(settings.riflessione && settings.riflessione.argomenti);
    if (JSON.stringify(nuove) !== JSON.stringify(scelte)) { scelte = { ...nuove }; disegnaArgomenti(); }
    const note = mappa(settings.paroleBarra);
    if (JSON.stringify(note) !== JSON.stringify(parole)) { parole = { ...note }; disegnaParole(); }
  }

  window.SN_PREF_RIFLESSIONE = {
    init(deps) { ({ $, MSG, righeConCrocetta, flashSaved } = deps); },
    disegna(settings) {
      scelte = { ...mappa(settings.riflessione && settings.riflessione.argomenti) };
      parole = { ...mappa(settings.paroleBarra) };
      disegnaParole();
      leggi();
      stima();
    },
    aggiorna,
  };
})();
