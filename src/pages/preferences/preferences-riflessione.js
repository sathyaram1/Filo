// Preferenze: la riflessione (quando parte, argomenti, costo) e le parole che la barra della home ha imparato (#3450).
// Gli argomenti li dice il processo principale, che legge i testi; gli aiuti della pagina li passa preferences.js.
(function () {
  'use strict';

  let $ = null;
  let MSG = null;
  let righeConCrocetta = null;
  let flashSaved = null;
  let persist = null;
  let salvaERiscrivi = null;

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
      const salva = async (acceso) => {
        casella.checked = acceso;
        scelte = { ...scelte, [a.id]: acceso };
        await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { riflessione: { argomenti: { [a.id]: acceso } } } });
        flashSaved('riflessioneHint');
      };
      casella.addEventListener('change', () => salva(casella.checked));
      // Di partenza un argomento si guarda.
      window.SN_MENU_IMPOSTAZIONI.segna(riga, `riflessione.argomenti.${a.id}`, () => salva(true), a.titolo);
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
      testo: (k) => { const v = voci.get(k); return `${v.nome} → ${v.a}`; },
      titolo: 'Dimentica',
      aria: (t) => `Dimentica ${t}`,
      togli: async (k) => {
        parole = P.senza(parole, k);
        disegnaParole();
        await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { paroleBarra: parole } });
        flashSaved('riflessioneHint');
      },
    });
  }

  async function leggi() {
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.FILO_RIFLESSIONE, cosa: 'stato' }); } catch (_) { r = null; }
    argomenti = r && r.ok && Array.isArray(r.argomenti) ? r.argomenti : [];
    disegnaArgomenti();
    ultimaVolta = (r && r.ok && r) || {};
    scriviStima();
  }

  async function stima() {
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.STIMA_COSTO_FUNZIONE, action: window.SN_CONST.ACTIONS.RIFLESSIONE }); } catch (_) { r = null; }
    costo = { stima: (r && r.ok && r.stima) || null };
    scriviStima();
  }

  function durata() {
    const s = (ultimaVolta.durataMs || DURATA_ATTESA) / 1000;
    if (s < 55) return `${Math.max(5, Math.round(s / 5) * 5)} secondi`;
    const m = Math.round(s / 60);
    return m <= 1 ? '1 minuto' : `${m} minuti`;
  }
  // Un tetto che non basta per una chiamata chiude la giornata senza leggerla: chi lo sceglie lo legge qui. Col prezzo noto
  // è un «può»: una giornata corta costa meno della media.
  function sulTetto(s) {
    const R = window.SN_RIFLESSIONE;
    const una = s && s.usd > 0 ? s.usd : R.COSTO_IGNOTO;
    if (!R.entroIlTetto({ spesaMax: parseFloat($('riflessioneSpesa').value) }, 0, una)) {
      const cifra = window.SN_STIMA_COSTO.cifraDollari(una).testo;
      return s && s.usd > 0 ? ` Questo tetto può non bastare: una lettura costa di solito circa ${cifra}.`
        : ` Con questo tetto non parte: il prezzo del modello non si sa, e Filo mette in conto ${cifra} a lettura.`;
    }
    return ultimaVolta.alTetto ? ' L\'ultima volta si è fermata al tetto.' : '';
  }
  function scriviStima() {
    if (!costo) return;
    const s = costo.stima;
    const mese = window.SN_STIMA_COSTO.alMese(s, PASSI_AL_MESE);
    const quanto = mese ? `Adesso ${mese}` : `Costo al mese —${s && s.breve ? `: ${s.breve}` : ''}`;
    $('riflessioneStima').textContent = `${quanto}, circa ${durata()} a riflessione, mentre non usi il computer.${sulTetto(s)}`;
  }

  const mappa = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  function aggiorna(settings) {
    const nuove = mappa(settings.riflessione && settings.riflessione.argomenti);
    if (JSON.stringify(nuove) !== JSON.stringify(scelte)) { scelte = { ...nuove }; disegnaArgomenti(); }
    const note = mappa(settings.paroleBarra);
    if (JSON.stringify(note) !== JSON.stringify(parole)) { parole = { ...note }; disegnaParole(); }
    scriviStima();
  }

  function valoreDelCampo(k) {
    switch (k) {
      case 'riflessione.acceso': return $('riflessioneAccesa').checked;
      case 'riflessione.ora': return window.SN_RIFLESSIONE.normalizza({ ora: $('riflessioneOra').value }).ora;
      case 'riflessione.pausaMin': return window.SN_RIFLESSIONE.normalizza({ pausaMin: parseFloat($('riflessionePausa').value) }).pausaMin;
      case 'riflessione.batteriaMin': return window.SN_RIFLESSIONE.normalizza({ batteriaMin: parseFloat($('riflessioneBatteria').value) }).batteriaMin;
      case 'riflessione.spesaMax': return window.SN_RIFLESSIONE.normalizza({ spesaMax: parseFloat($('riflessioneSpesa').value) }).spesaMax;
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    switch (k) {
      case 'riflessione.acceso': case 'riflessione.ora': case 'riflessione.pausaMin': case 'riflessione.batteriaMin': case 'riflessione.spesaMax':
        return window.SN_RIFLESSIONE.normalizza(s.riflessione)[k.slice('riflessione.'.length)];
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    const riflessione = window.SN_RIFLESSIONE.normalizza(settings.riflessione);
    if (vuole('riflessione.acceso')) $('riflessioneAccesa').checked = riflessione.acceso;
    if (vuole('riflessione.ora')) $('riflessioneOra').value = riflessione.ora;
    if (vuole('riflessione.pausaMin')) $('riflessionePausa').value = String(riflessione.pausaMin);
    if (vuole('riflessione.batteriaMin')) $('riflessioneBatteria').value = String(riflessione.batteriaMin);
    if (vuole('riflessione.spesaMax')) $('riflessioneSpesa').value = String(riflessione.spesaMax);
  }

  function ascolta() {
    $('riflessioneAccesa').addEventListener('change', persist);
    salvaERiscrivi(['riflessioneOra', 'riflessionePausa', 'riflessioneBatteria', 'riflessioneSpesa']);
  }

  window.SN_PREF_RIFLESSIONE = {
    valoreDelCampo, valoreSalvato, riempi, ascolta,
    init(deps) {
      ({ $, MSG, righeConCrocetta, flashSaved, persist, salvaERiscrivi } = deps);
      $('riflessioneSpesa').addEventListener('input', scriviStima);
    },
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
