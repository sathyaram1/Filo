// Chi vince fra partenza del codice, partenza dell'owner e scelta dell'utente (#3072). Logica pura.
// Una voce non toccata non si salva: assente vuol dire «segue la partenza». Le toccate stanno in `_toccate`.
// Quali voci si possono cambiare da remoto lo dice src/shared/elencoImpostazioni.js.

(function (global) {
  'use strict';

  const TOCCATE = '_toccate';
  const semplice = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  const uguale = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const elenco = () => global.SN_ELENCO_IMPOSTAZIONI;
  const aperte = () => (elenco() ? elenco().APERTE : []);

  let fonteOwner = () => null;
  // Le partenze dell'owner già validate. Le dà il main (services/partenze.js); altrove restano quelle del codice.
  function fonte(fn) { fonteOwner = typeof fn === 'function' ? fn : () => null; }
  function owner() { return fonteOwner() || {}; }
  // In una pagina di Filo: chiede al main le partenze di adesso. Dice se sono cambiate.
  async function dalMain() {
    const prima = JSON.stringify(owner());
    try {
      const r = await global.chrome.runtime.sendMessage({ type: global.SN_MSG.MSG.GET_SETTINGS });
      const lette = (r && r.partenze) || {};
      fonte(() => lette);
    } catch (_) { /* restano quelle di prima */ }
    return JSON.stringify(owner()) !== prima;
  }

  function leggi(o, percorso) {
    return String(percorso).split('.').reduce((x, k) => (semplice(x) ? x[k] : undefined), o);
  }
  // Copia lungo il percorso: i rami di DEFAULT_SETTINGS sono condivisi con ciò che esce da deepMerge.
  function scrivi(o, percorso, valore) {
    const [k, ...resto] = Array.isArray(percorso) ? percorso : String(percorso).split('.');
    const base = semplice(o) ? o : {};
    return { ...base, [k]: resto.length ? scrivi(base[k], resto, valore) : valore };
  }
  function togli(o, percorso) {
    const [k, ...resto] = Array.isArray(percorso) ? percorso : String(percorso).split('.');
    if (!semplice(o) || !(k in o)) return o;
    const { [k]: sotto, ...altri } = o;
    if (!resto.length) return altri;
    if (!semplice(sotto)) return o;
    const nuovo = togli(sotto, resto);
    return Object.keys(nuovo).length ? { ...altri, [k]: nuovo } : altri;
  }

  function valore(percorso) {
    const o = owner();
    return Object.prototype.hasOwnProperty.call(o, percorso) ? o[percorso] : leggi(global.SN_CONST.DEFAULT_SETTINGS, percorso);
  }
  // DEFAULT_SETTINGS con sopra le partenze dell'owner: ciò che vede chi non ha scelto niente.
  function diPartenza() {
    let s = global.SN_CONST.DEFAULT_SETTINGS;
    for (const [p, v] of Object.entries(owner())) s = scrivi(s, p, v);
    return s;
  }

  const lista = (salvate) => (salvate && Array.isArray(salvate[TOCCATE]) ? salvate[TOCCATE] : []);
  // Salvata uguale al codice e non segnata: chi usava Filo prima di #3072, o una versione vecchia che riscrive tutto.
  function toccata(salvate, percorso) {
    const v = leggi(salvate, percorso);
    if (v === undefined) return false;
    return lista(salvate).includes(percorso) || !uguale(v, leggi(global.SN_CONST.DEFAULT_SETTINGS, percorso));
  }
  const toccate = (salvate) => aperte().filter((p) => toccata(salvate, p));

  function senzaSegni(salvate) {
    if (!semplice(salvate) || !(TOCCATE in salvate)) return salvate;
    const { [TOCCATE]: _via, ...resto } = salvate;
    return resto;
  }

  // Sopra le impostazioni già fuse col codice, le partenze dell'owner nelle voci che `salvate` non ha toccato.
  function sovrapponi(fuse, salvate) {
    let out = fuse;
    for (const [p, v] of Object.entries(owner())) if (!toccata(salvate, p)) out = scrivi(out, p, v);
    return out;
  }

  function compatta(intere, segnate) {
    const tenute = new Set(segnate);
    let out = senzaSegni(intere);
    for (const p of aperte()) if (!tenute.has(p)) out = togli(out, p);
    return { ...out, [TOCCATE]: aperte().filter((p) => tenute.has(p) && leggi(out, p) !== undefined) };
  }

  // `prima` e `intere` sono fuse; `salvate` è ciò che sta su disco. `detti`: percorsi scelti per nome (la chat), toccati
  // anche se il valore è già quello. `partenza`: percorsi che tornano a seguire la partenza.
  function daSalvare(salvate, prima, intere, { detti = [], partenza = [] } = {}) {
    const segnate = new Set(toccate(salvate));
    for (const p of aperte()) if (!uguale(leggi(prima, p), leggi(intere, p))) segnate.add(p);
    for (const p of detti) segnate.add(p);
    for (const p of partenza) segnate.delete(p);
    return compatta(intere, segnate);
  }

  // Le voci aperte che un pezzo di impostazioni nomina.
  const nominate = (pezzo) => aperte().filter((p) => leggi(pezzo, p) !== undefined);

  // Senza segno un valore uguale a quello del codice segue la partenza: è la regola di chi c'era già prima di #3072.
  const seguivaSenzaSegno = (chiave, v) => uguale(v, leggi(global.SN_CONST.DEFAULT_SETTINGS, chiave));

  // Il registro dei cambi tiene anche se la voce seguiva la partenza, dove il valore da solo direbbe il contrario:
  // annullare la prima scelta torna a seguirla.
  function segnaCambi(cambi, prima, dopo) {
    const e = elenco();
    if (!e) return cambi;
    const segno = (campo, salvate, chiave, v) => {
      const seguiva = !toccata(salvate, chiave);
      return seguiva === seguivaSenzaSegno(chiave, v) ? {} : { [campo]: seguiva };
    };
    return cambi.map((c) => (e.aperta(c.chiave)
      ? { ...c, ...segno('seguivaPrima', prima, c.chiave, c.prima), ...segno('seguivaDopo', dopo, c.chiave, c.dopo) } : c));
  }
  // `parziale`: ciò che l'annullo riscrive.
  function scelteDellAnnullo(cambi, parziale) {
    const out = { detti: [], partenza: [] };
    for (const c of cambi || []) {
      if (!elenco() || !elenco().aperta(c.chiave)) continue;
      const seguiva = c.seguivaPrima ?? seguivaSenzaSegno(c.chiave, c.prima);
      out[seguiva && uguale(leggi(parziale, c.chiave), c.prima) ? 'partenza' : 'detti'].push(c.chiave);
    }
    return out;
  }

  global.SN_PARTENZE = {
    segnaCambi, scelteDellAnnullo, TOCCATE, fonte, dalMain, owner, valore, diPartenza, leggi, scrivi, togli, toccata, toccate, senzaSegni, sovrapponi, compatta, daSalvare, nominate,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
