// Le combinazioni di tasti delle icone del tasto destro (#2556), dal lato della pagina: dice al main dove stanno fuoco e
// puntatore, e quando il main vede una combinazione fa quello che farebbe il tasto destro qui più il clic sull'icona.
// Chi ascolta i tasti: src/main/combinazioni.js. Regole: patterns/il-tasto-destro-e-a-icone.md

(function (global) {
  'use strict';

  const MSG = global.SN_MSG && global.SN_MSG.MSG;
  const MenuIcons = global.SN_MENU_ICONS;
  const Menu = global.SN_MENU;
  if (!MSG || !MenuIcons || !Menu || typeof chrome === 'undefined' || !chrome.runtime) return;

  // Meno di RISPOSTA_MS nel main: scaduta quella il cenno l'ha già dato lui, e l'azione non deve partire dopo.
  const ATTESA_MENU_MS = 1500;

  let deps = {};
  let acceso = false;
  let ultimoFuoco = '';
  // In un riquadro appena svegliato il puntatore l'ha già visto src/preload/puntatore-nel-riquadro.js.
  const mouse = global.__snPuntatoreNelRiquadro || { dentro: false, x: 0, y: 0 };

  function invia(tipo, dati) {
    try { return Promise.resolve(chrome.runtime.sendMessage({ type: tipo, ...dati })).catch(() => null); } catch (_) { return Promise.resolve(null); }
  }
  const manda = (dati) => { if (acceso) invia(MSG.COMBINAZIONI_STATO, dati); };

  // Dov'è il fuoco: 'campo' si scrive, 'altrove' in un riquadro che da qui non si legge, 'libero', 'via' fuori di qui.
  function fuoco() {
    try {
      if (!document.hasFocus()) return 'via';
      const s = global.SN_CAMPO_TESTO.scriveQui(document);
      return s === null ? 'altrove' : s ? 'campo' : 'libero';
    } catch (_) { return 'campo'; }
  }
  function guardaIlFuoco() {
    if (!acceso) return;
    const f = fuoco();
    if (f === ultimoFuoco) return;
    ultimoFuoco = f;
    manda({ fuoco: f });
  }
  function annuncia(inizio) {
    ultimoFuoco = fuoco();
    manda({ ...(inizio ? { inizio: true } : {}), fuoco: ultimoFuoco, ...(mouse.dentro ? { puntatore: true } : {}) });
  }

  // Entrato in un riquadro incorporato il puntatore è suo: lo dice lui. Conta solo il mouse vero: chi fingesse un
  // movimento si prenderebbe l'azione, e con «Incolla» gli appunti. Vale anche in src/preload/puntatore-nel-riquadro.js.
  function passa(e) {
    if (!e.isTrusted) return;
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    const suUnRiquadro = !!e.target && /^i?frame$/i.test(e.target.tagName || '');
    if (mouse.dentro === !suUnRiquadro) return;
    mouse.dentro = !suUnRiquadro;
    if (mouse.dentro) manda({ puntatore: true });
  }
  function esce(e) {
    if (!e.isTrusted || e.relatedTarget || !mouse.dentro) return;
    mouse.dentro = false;
    manda({ puntatore: false });
  }

  // Il cammino di un clic vero, dall'elemento più interno alla finestra, attraverso i componenti.
  function cammino(el) {
    const out = [];
    for (let n = el; n; n = n.parentNode || n.host || null) out.push(n);
    out.push(window);
    return out;
  }

  // Le voci che avrebbe il menu del tasto destro lì, senza aprirlo. Sulle pagine di Filo passa anche dai menu loro.
  function vociDelMenu(x, y) {
    const el = deps.sotto(x, y) || document.elementFromPoint(x, y) || document.body;
    return new Promise((fatto) => {
      MenuIcons.cattura(fatto, ATTESA_MENU_MS);
      const dati = { bubbles: true, cancelable: true, composed: true, view: window, button: 2, clientX: x, clientY: y, screenX: window.screenX + x, screenY: window.screenY + y };
      if (location.protocol === 'filo:') { el.dispatchEvent(new MouseEvent('contextmenu', dati)); return; }
      const path = cammino(el);
      Promise.resolve(deps.tastoDestro({
        ...dati, type: 'contextmenu', target: el, composedPath: () => path, isTrusted: false, detail: 0,
        shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, defaultPrevented: false,
        preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {},
      })).catch((e) => { console.error('[SN] combinazione di tasti', e); });
    });
  }

  async function esegui(msg) {
    const n = msg.n;
    const x = Number.isFinite(msg.x) ? msg.x : mouse.x;
    const y = Number.isFinite(msg.y) ? msg.y : mouse.y;
    const manca = () => invia(MSG.COMBINAZIONI_STATO, { presa: n, manca: true });
    if (deps.bloccato()) { manca(); return; }
    let menu = null;
    try { menu = await vociDelMenu(x, y); } catch (e) { MenuIcons.cattura(null); console.error('[SN] combinazione di tasti', e); }
    // Chi apre un menu sa anche quando si chiude: qui non si è mai aperto.
    const chiuso = () => { try { menu.alChiudere && menu.alChiudere(); } catch (_) {} };
    let riga = null;
    let voce = null;
    for (const r of (menu && menu.items) || []) {
      if (!r || r.type !== 'row') continue;
      voce = [...(r.items || []), ...((r.altro && r.altro.items) || [])].find((v) => v && v.verbo === msg.azione);
      if (voce) { riga = r; break; }
    }
    if (!voce || voce.disabled) { if (menu) chiuso(); manca(); return; }
    // Alla ricevuta di Incolla il main risponde con gli appunti, nella forma di questo campo: un sito resta senza il permesso.
    const presa = invia(MSG.COMBINAZIONI_STATO, { presa: n, ...(voce.cronologia ? { campo: voce.cronologia.campo } : {}) });
    // Un'icona che apre una scelta (la velocità, il campo del collegamento) ha bisogno del menu: si apre già su di lei.
    if (voce.tieneAperto || (voce.valore && Array.isArray(voce.valore.valori) && voce.valore.valori.length)) {
      Menu.open({ ...menu, premi: msg.azione });
      return;
    }
    chiuso();
    if (riga.contesto && voce.id) invia(MSG.ICONA_USATA, { contesto: riga.contesto, id: voce.id });
    try {
      if (voce.cronologia) {
        const r = await presa;
        await global.SN_ACTIONS.pasteFromClipboard((r && r.letti) || { ok: false });
      } else await voce.onClick();
    } catch (e) { console.error('[SN] combinazione di tasti', e); }
  }

  function impostazioni(settings) {
    const c = settings && settings.combinazioni;
    const ora = !!c && typeof c === 'object' && Object.keys(c).length > 0;
    if (ora === acceso) return;
    acceso = ora;
    if (acceso) annuncia(false);
  }

  // `bloccato()`: Filo qui non c'è. `sotto(x, y)`: l'elemento vero sotto un punto. `tastoDestro(e)`: il gestore del menu.
  function init(d, settings) {
    deps = d;
    const c = settings && settings.combinazioni;
    acceso = !!c && typeof c === 'object' && Object.keys(c).length > 0;
    annuncia(true);
    for (const t of ['mousemove', 'mouseover']) window.addEventListener(t, passa, { capture: true, passive: true });
    window.addEventListener('mouseout', esce, { capture: true, passive: true });
    window.addEventListener('focusin', guardaIlFuoco, true);
    // Dopo: durante l'uscita dal campo il fuoco non è ancora da nessuna parte.
    for (const t of ['focusout', 'mouseup']) window.addEventListener(t, () => setTimeout(guardaIlFuoco, 0), true);
    for (const t of ['focus', 'blur']) window.addEventListener(t, () => setTimeout(guardaIlFuoco, 0));
    window.addEventListener('pageshow', (e) => { if (e.persisted) annuncia(true); });
    // Un tasto destro vero mentre si raccolgono le voci: il menu che si apre è il suo.
    window.addEventListener('contextmenu', (e) => { if (e.isTrusted) MenuIcons.cattura(null); }, true);
  }

  global.SN_COMBINAZIONI_PAGINA = { init, impostazioni, esegui };
})(typeof globalThis !== 'undefined' ? globalThis : self);
