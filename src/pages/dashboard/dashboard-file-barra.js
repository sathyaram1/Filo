// La barra della home quando l'app File (#4486) è aperta: le parole che si scrivono cercano fra i file, e il tasto
// d'invio dice prima cosa farà Invio, una lente se porta a un file o l'aeroplanino se parla a Filo. Sopra la barra la
// proposta di un nome leggibile. Prove: tests/file-app.spec.mjs.
(function (global) {
  'use strict';

  const MSG = () => global.SN_MSG.MSG;
  const A = () => global.SN_FILE_APP;
  // Sotto questo tempo fra un tasto e l'altro si sta ancora scrivendo la stessa parola.
  const PAUSA_MS = 110;
  const ANCORA_MS = 500;

  let f = null;
  let giro = 0;
  let timer = 0;
  let cercate = '';
  let ultimo = '';

  const campo = () => f.campo();
  const trovati = () => { const r = f.ricerca(); return !!(r && r.voci.length); };
  /** Invio porta a un file. */
  const lente = () => !!f && f.aperta() && trovati() && !!campo().value.trim();

  function svuota() {
    giro += 1;
    clearTimeout(timer);
    cercate = '';
    if (f.ricerca()) f.ricerca(null);
    f.d.aggiornaTasto();
  }
  function cambiato() {
    if (!f || !f.aperta()) return;
    const t = campo().value;
    if (t === ultimo) return;
    ultimo = t;
    segnaposto();
    const q = f.d.siCerca() && f.pref('cercaScrivendo') ? A().parole(t) : [];
    const k = q.join(' ');
    if (!q.length) { if (cercate || f.ricerca()) svuota(); return; }
    if (k === cercate) return;
    cercate = k;
    clearTimeout(timer);
    timer = setTimeout(() => cerca(t), PAUSA_MS);
  }
  async function cerca(t) {
    const io = ++giro;
    let seguito = false;
    for (;;) {
      let r = null;
      try { r = await f.send({ type: MSG().CARTELLE_CERCA, parole: t, qui: f.qui(), seguito }); } catch (_) {}
      if (io !== giro || !f.aperta()) return;
      if (!r || !r.ok) { if (!r || !r.superata) svuota(); return; }
      const continua = !!(r.cerco || r.resta);
      // Le parole di una domanda a Filo non spostano niente finché un file non c'è davvero.
      if (r.voci.length) f.ricerca({ voci: r.voci, altri: r.altri || 0, cerco: continua, testo: t });
      else if (!continua) f.ricerca(null);
      f.d.aggiornaTasto();
      if (!continua || (seguito && !r.cerco)) { const ora = f.ricerca(); if (ora && ora.cerco) f.ricerca({ ...ora, cerco: false }); return; }
      if (seguito) await new Promise((ok) => { setTimeout(ok, ANCORA_MS); });
      if (io !== giro) return;
      seguito = true;
    }
  }
  /** Le parole tolte come le toglierebbe chi scrive: Ctrl+Z le rimette. */
  function pulisci() {
    const c = campo();
    if (!c.value) return false;
    c.focus({ preventScroll: true });
    c.select();
    if (!document.execCommand('delete')) { c.value = ''; c.dispatchEvent(new Event('input', { bubbles: true })); }
    return true;
  }
  function vaiAlFile() {
    const r = f.ricerca();
    const v = f.elenco().scelti().find((x) => r.voci.some((y) => y.p === x.p)) || r.voci[0];
    f.alRisultato(v);
  }

  function segnaposto() {
    const c = campo();
    if (!f.aperta() || !f.d.siCerca()) return;
    const n = f.ricerca() ? 0 : f.elenco().scelti().length;
    const t = n > 1 ? `Chiedi di questi ${n} file, o cercane un altro` : n === 1 ? 'Chiedi di questo file, o cercane un altro' : 'Chiedi, o cerca un file';
    if (c.placeholder !== t) c.placeholder = t;
  }

  // ── La proposta del nome ──
  let daNominare = [];
  function proposta() {
    const n = f.proposta();
    daNominare = f.inScheda() && !f.ricerca() && f.pref('nomi') && !campo().value.trim() ? A().daNominare(f.elenco().scelti()) : [];
    n.hidden = !daNominare.length;
    if (!daNominare.length) return;
    const t = daNominare.length === 1 ? 'Dagli un nome che si capisce' : `Dai un nome a questi ${daNominare.length} file`;
    let b = n.firstChild;
    if (!b) {
      b = document.createElement('button');
      b.type = 'button';
      b.addEventListener('click', () => { const v = daNominare; n.hidden = true; f.nomeSensato(v); });
      n.appendChild(b);
    }
    if (b.textContent !== t) b.textContent = t;
  }

  function init(app) {
    f = app;
    const c = campo();
    c.addEventListener('input', cambiato);
    // Prima della home, che manderebbe il messaggio. Invio fa ciò che il tasto mostra adesso.
    c.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || !f.aperta()) return;
      if (lente() && !(e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) vaiAlFile(); return; }
      if (!c.value.trim() && f.d.siCerca() && f.inScheda() && !f.d.aspetta() && !f.d.invioOccupato()) {
        const s = f.elenco().scelti();
        if (s.length !== 1) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (!e.repeat) f.apri(s[0]);
      }
    }, true);
    f.d.tasto.addEventListener('click', (e) => {
      if (!lente()) return;
      e.preventDefault(); e.stopImmediatePropagation();
      vaiAlFile();
    }, true);
  }

  global.SN_DASH_FILE_BARRA = {
    init, lente, svuota, pulisci, segnaposto, proposta, cambiato, vaiAlFile,
    // Il messaggio è partito: la barra è vuota e l'elenco torna dov'era.
    partito() { ultimo = campo().value; if (cercate || f.ricerca()) svuota(); segnaposto(); proposta(); },
    // Uscendo da File la frase a metà resta nella barra, i risultati no.
    esci() { giro += 1; clearTimeout(timer); cercate = ''; ultimo = ''; },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
