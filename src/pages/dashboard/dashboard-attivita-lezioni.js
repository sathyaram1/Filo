// Ciò che Filo impara, detto in chat col modo di toglierlo (dashboard-attivita.js): lo stile e le lezioni del benvenuto, e
// le lezioni che Filo si scrive da solo.

(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const { makeActivityRow } = global.SN_DASH_ATT_RIGHE;
  const { firmaDelBottone, ricordaIlBottone } = global.SN_DASH_ATT_ESITI;
  const RA = global.SN_RIGHE_ATTIVITA;

  let send = null;

  // Lo stile proposto nell'intervista di benvenuto: la chat lo dice in una riga col suo Annulla, fuori dal blocco di attività.
  function rigaStileAccoglienza(a, chat = '') {
    const o = a._output;
    const cambio = (Array.isArray(a._cambi) ? a._cambi : []).find((c) => c && c.id);
    const riga = document.createElement('div');
    riga.className = 'dash-stile-accoglienza';
    const testo = document.createElement('span');
    testo.className = 'dash-stile-accoglienza-testo';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dash-action-btn';
    btn.textContent = 'Annulla';
    btn.title = 'Torna a come scrivevo prima';
    const mostra = () => {
      testo.textContent = o.annullato ? 'Stile annullato: scrivo come prima.' : `Userò questo stile: «${o.stile.trim()}»`;
      // Senza un cambio (lo stile era già quello) non c'è niente da rimettere.
      btn.hidden = !!o.annullato || !cambio;
    };
    btn.addEventListener('click', async () => {
      if (btn.disabled || !cambio) return;
      btn.disabled = true;
      const prima = firmaDelBottone(a);
      let r = null;
      try { r = await global.SN_DASH_CAMBI.annulla(cambio.id); } catch (_) { r = null; }
      btn.disabled = false;
      if (r && r.rinuncia) return;
      // Già annullato dal segno sul messaggio: il risultato è quello voluto.
      if (r && (r.ok || r.error === 'già annullato')) { o.annullato = true; mostra(); ricordaIlBottone(a, chat, prima); return; }
      btn.textContent = 'Annulla non riuscito: riprova';
      btn.title = (r && r.error) || '';
    });
    mostra();
    riga.append(testo, btn);
    return riga;
  }

  // #1297 — quello che Filo impara nel benvenuto: Annulla la toglie dalla memoria come «dimentica» (resta fra le nascoste
  // del quaderno, da dove si rimette).
  function rigaLezioneAccoglienza(a, chat = '') {
    const o = a._output;
    const riga = document.createElement('div');
    riga.className = 'dash-stile-accoglienza dash-lezione-accoglienza';
    const testo = document.createElement('span');
    testo.className = 'dash-stile-accoglienza-testo';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dash-action-btn';
    btn.textContent = 'Annulla';
    btn.title = 'Non ricordarlo';
    const lezione = { ts: o.ricordo.ts, text: o.ricordo.text };
    const dopo = dopoLaLezioneTolta(a, chat, lezione, 'dimenticato', () => { mostra(); btn.focus(); });
    const mostra = () => {
      testo.textContent = o.dimenticato === 'si' ? 'Non me lo ricordo più.'
        : (o.dimenticato === 'tardi' ? `${RA.LEZIONE_UNITA}.`
          : `Mi ricorderò: «${o.ricordo.text.trim()}»`);
      btn.hidden = !!o.dimenticato;
      dopo.mostra();
    };
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      const prima = firmaDelBottone(a);
      let r = null;
      try { r = await send({ type: MSG.FILO_MEMORY_FORGET, lezione, da: 'chat' }); } catch (_) { r = null; }
      btn.disabled = false;
      if (r && r.ok) { dopo.tolta(r); mostra(); ricordaIlBottone(a, chat, prima); dopo.fuoco(); return; }
      btn.textContent = 'Annulla non riuscito: riprova';
      btn.title = (r && r.error) || '';
    });
    mostra();
    riga.append(testo, btn, ...dopo.bottoni);
    return riga;
  }

  // #1835.1 — tolta dalla chat, la lezione si rimette da lì («Rimetti» al posto del bottone, col fuoco); unita ad altro
  // da un riordino di prima, «Apri il quaderno». `campo`: lo stato in `_output`; `ids`: le nascoste da rimettere;
  // `fonti`: quelle date alla ×, perché il main ritrovi la lezione negli stessi posti.
  function dopoLaLezioneTolta(a, chat, lezione, campo, rimessa, fonti = null) {
    const o = a._output;
    const rimetti = document.createElement('button');
    rimetti.type = 'button';
    rimetti.className = 'dash-action-btn';
    rimetti.textContent = 'Rimetti';
    rimetti.title = 'Ricordalo di nuovo';
    const quaderno = document.createElement('button');
    quaderno.type = 'button';
    quaderno.className = 'dash-action-btn';
    quaderno.textContent = 'Apri il quaderno';
    quaderno.title = 'Il quaderno delle memorie';
    quaderno.addEventListener('click', () => { send({ type: MSG.OPEN_URL, url: 'filo://quaderno/quaderno.html', via: 'chat' }).catch(() => {}); });
    const ids = () => (Array.isArray(o.ids) ? o.ids.filter((x) => typeof x === 'string' && x) : []);
    rimetti.addEventListener('click', async () => {
      if (rimetti.disabled) return;
      rimetti.disabled = true;
      const prima = firmaDelBottone(a);
      let ok = true;
      let ricordata = false;
      for (const id of ids()) {
        let r = null;
        try { r = await send({ type: MSG.FILO_MEMORY_RESTORE, id, lezione, ...(Array.isArray(fonti) ? { fonti } : {}), da: 'chat' }); } catch (_) { r = null; }
        if (!r || !r.ok) { ok = false; break; }
        if (r.ricordata) ricordata = true;
      }
      rimetti.disabled = false;
      if (!ok) {
        rimetti.textContent = 'Non riuscito: riprova';
        return;
      }
      rimetti.textContent = 'Rimetti';
      // La riga dice quello che la memoria tiene (#1835.3): tornata da un posto qualunque è di nuovo «Ho imparato», con la
      // sua ×; da nessuno (cancellata per sempre dal quaderno) non c'è più niente da rimettere, e la riga non lo promette.
      if (ricordata) { delete o[campo]; delete o.ids; delete o.perSempre; } else o.perSempre = true;
      ricordaIlBottone(a, chat, prima);
      rimessa();
    });
    return {
      bottoni: [rimetti, quaderno],
      tolta(r) {
        o[campo] = r.tolta || r.giaTolta ? 'si' : 'tardi';
        const nuovi = Array.isArray(r.ids) ? r.ids.filter((x) => typeof x === 'string' && x).slice(0, 20) : [];
        if (nuovi.length) o.ids = nuovi; else delete o.ids;
        delete o.perSempre;
      },
      mostra() {
        rimetti.hidden = !(o[campo] === 'si' && ids().length && !o.perSempre);
        quaderno.hidden = o[campo] !== 'tardi';
      },
      fuoco() { if (!rimetti.hidden) rimetti.focus(); },
    };
  }

  function init(deps) {
    send = deps.send;
  }

  global.SN_DASH_ATT_LEZIONI = { init, rigaStileAccoglienza, rigaLezioneAccoglienza };
})(typeof globalThis !== 'undefined' ? globalThis : window);
