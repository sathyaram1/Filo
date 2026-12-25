// Modelli predefiniti: il modello della modalità leggera sotto la catena di ogni funzione (#3148 § 6).
// Scrive solo config/models.profiloLeggero, con slug OpenRouter veri (il server ne legge la lista); il dato e la
// risoluzione stanno in src/shared/profiloLeggero.js.

(function () {
  'use strict';

  const P = () => window.SN_PROFILO_LEGGERO;
  let profilo = {};
  const righe = new Map(); // action → { sel, stima, aggiorna }

  const nomeDi = (v) => P().nomeDi(v);

  // Il perché della scelta di partenza: lo dice il tasto destro e l'hover del select.
  function perche(action) {
    const v = P() ? P().sceltaDi(P().PARTENZA, action) : '';
    if (v === 'spenta') return 'Di partenza spenta: parte da sola e non serve a rispondere. Vicino al limite si risparmia lei per prima.';
    if (v === 'meno') return 'Di partenza lo stesso modello col ragionamento più basso: è già un modello piccolo, cambiarlo non farebbe risparmiare.';
    if (v) return 'Di partenza Haiku: la chiedi tu, quindi resta accesa, con un modello che costa circa un quinto.';
    return 'Di partenza come il normale: protegge te o i tuoi dati, o serve un modello speciale (voce, immagini).';
  }

  // Un profilo mai scritto dall'owner resta assente finché non tocca una riga: salvato intero, congelerebbe la
  // partenza del codice e le funzioni aggiunte dopo resterebbero «come il normale» (come i fornitori esclusi).
  let scritto = false;
  let toccato = false;
  function carica(p) {
    profilo = P() ? P().profiloDa(p) : {};
    scritto = Boolean(p && typeof p === 'object' && !Array.isArray(p));
    toccato = false;
    righe.clear();
  }

  // `ctx`: { slugs() → [slug], costoDi(action, ref), primoDi(action) }.
  function cella(action, ctx) {
    if (!P()) return null;
    const riga = document.createElement('div');
    riga.className = 'mg-leggera';
    riga.style.cssText = 'display:flex;align-items:center;gap:8px;margin-top:6px';
    const etichetta = document.createElement('span');
    etichetta.className = 'mg-leggera-nome';
    etichetta.textContent = 'Leggera';
    const sel = document.createElement('select');
    sel.className = 'sn-select mg-leggera-scelta';
    sel.dataset.action = action;
    sel.title = perche(action);
    const stima = document.createElement('span');
    stima.className = 'sn-muted mg-leggera-stima';
    stima.style.whiteSpace = 'nowrap';
    const attuale = P().sceltaDi(profilo, action);
    const scelte = ['', 'meno', 'spenta', P().HAIKU, ...(ctx.slugs ? ctx.slugs() : [])];
    if (attuale && !scelte.includes(attuale)) scelte.push(attuale);
    for (const v of [...new Set(scelte)]) {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = nomeDi(v);
      sel.appendChild(o);
    }
    sel.value = attuale;
    const aggiorna = () => {
      const v = sel.value;
      let s = null;
      if (v === 'spenta') s = { breve: '0 $', testo: 'Spenta: nessuna chiamata, nessun costo.' };
      else if (ctx.costoDi) s = ctx.costoDi(action, v && v !== 'meno' ? v : ctx.primoDi(action));
      stima.textContent = s && s.breve ? s.breve : '–';
      stima.title = s && s.testo ? s.testo : 'Costo non stimabile adesso.';
    };
    sel.addEventListener('change', () => { toccato = true; aggiorna(); });
    riga.addEventListener('contextmenu', (e) => {
      const menu = window.SN_MANAGE_MENU;
      if (!menu) return;
      e.preventDefault();
      const voci = ['', P().HAIKU, 'meno', 'spenta'].map((v) => ({
        radio: true, acceso: sel.value === v, testo: nomeDi(v), titolo: perche(action),
        azione: () => { sel.value = v; toccato = true; aggiorna(); },
      }));
      // Chi l'ha cambiata e «Torna a prima» (#3180).
      const C = window.SN_PREDEFINITI_CAMBI;
      if (C) C.apri(e, `profiloLeggero.${action}`, (v) => imposta(action, v), voci);
      else menu.apri(e.clientX, e.clientY, voci);
    });
    riga.append(etichetta, sel, stima);
    righe.set(action, { sel, aggiorna });
    aggiorna();
    return riga;
  }

  function aggiornaStime() { for (const r of righe.values()) r.aggiorna(); }

  // Il valore che il server ha rimesso con «Torna a prima»: già salvato, quindi la riga non conta come toccata.
  function imposta(action, v) {
    const n = P().normalizza({ [action]: v })[action];
    if (n) profilo[action] = n; else delete profilo[action];
    scritto = true;
    mostraRiga(action);
  }

  /** Il profilo cambiato altrove: una riga toccata qui resta com'è. Torna le azioni toccate. */
  function rileggi(p) {
    const bozze = [...righe].filter(([a, r]) => r.sel.value !== P().sceltaDi(profilo, a)).map(([a]) => a);
    profilo = P().profiloDa(p);
    for (const a of righe.keys()) if (!bozze.includes(a)) mostraRiga(a);
    return bozze;
  }

  function mostraRiga(action) {
    const r = righe.get(action);
    if (!r) return;
    const s = P().sceltaDi(profilo, action);
    if (![...r.sel.options].some((o) => o.value === s)) {
      const o = document.createElement('option');
      o.value = s;
      o.textContent = nomeDi(s);
      r.sel.appendChild(o);
    }
    r.sel.value = s;
    r.aggiorna();
  }

  // Le righe non nella griglia (funzioni nascoste) restano come erano: si salva solo ciò che la pagina mostra.
  // undefined = da non scrivere: l'owner non ha mai scritto un profilo e qui non ha toccato niente.
  function collect() {
    if (!scritto && !toccato) return undefined;
    const out = { ...profilo };
    for (const [action, r] of righe) {
      const v = P().daScelta(r.sel.value);
      if (v) out[action] = v; else delete out[action];
    }
    return P().normalizza(out);
  }

  window.SN_PREDEFINITI_LEGGERO = { carica, cella, collect, aggiornaStime, perche, imposta, rileggi };
})();
