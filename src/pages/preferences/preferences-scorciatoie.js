// Preferenze → le scorciatoie di Filo: si cambiano premendo i tasti nuovi (#842, #1265).
// Gli aiuti (`$`, «Salvato») li passa preferences.js.
(function () {
  'use strict';

  let $ = null;
  let MSG = null;
  let flashSaved = null;

  // ── Scorciatoie di Spiega, Traduci, Salva per dopo e Aiuto (#842) ────────
  // Si cambiano premendo i tasti nuovi; lettura e controlli stanno in SN_TASTI, gli stessi della chat. Mentre si
  // registra, il main lascia arrivare qui anche i tasti che prende prima della pagina: Ctrl+T si rifiuta col perché.
  let scorciatoieSalvate = {};
  let registrando = null;

  // Gli elementi dei pannelli delle app tengono le loro combinazioni (#1433): una delle quattro sopra le spegnerebbe.
  const PANNELLI = 'sn_pannelli_app';
  async function caricaModuliEditor() {
    try {
      const r = await chrome.storage.local.get(PANNELLI);
      window.SN_TASTI?.usaScorciatoiePannelli(r && r[PANNELLI]);
    } catch (_) {}
  }

  // Le combinazioni delle icone del tasto destro (#2556) stanno nello stesso elenco, sotto le quattro.
  const Combinazioni = window.SN_PREF_COMBINAZIONI;

  function rigaScorciatoia(id) {
    return document.querySelector(`#scorciatoieFilo .sc-riga[data-azione="${id}"]`);
  }

  // I tasti di una combinazione come tasti veri, uno per pezzo.
  function mostraTasti(el, etichetta) {
    el.textContent = '';
    String(etichetta).split('+').forEach((pezzo, i) => {
      if (i) {
        const piu = document.createElement('span');
        piu.className = 'sc-piu';
        piu.textContent = '+';
        el.appendChild(piu);
      }
      const k = document.createElement('kbd');
      k.className = 'sc-kbd';
      k.textContent = pezzo;
      el.appendChild(k);
    });
  }

  function mostraErroreScorciatoia(id, testo) {
    const riga = rigaScorciatoia(id);
    const err = riga && riga.querySelector('.sc-errore');
    if (!err) return;
    err.textContent = testo || '';
    err.hidden = !testo;
  }

  function disegnaScorciatoie(mappa, combinazioni = Combinazioni.salvate()) {
    const box = $('scorciatoieFilo');
    const T = window.SN_TASTI;
    if (!box || !T) return;
    scorciatoieSalvate = { ...((mappa && typeof mappa === 'object') ? mappa : {}) };
    T.usaScorciatoieFilo(scorciatoieSalvate, combinazioni || {});
    // Le righe nascono una volta e si aggiornano sul posto: ricreate sotto il mouse, il clic che chiudeva l'ascolto
    // di un'altra riga andava perso (#1265). La riga in ascolto la ridisegna chi chiude l'ascolto.
    for (const s of T.scorciatoieFilo()) {
      if (registrando && registrando.id === s.id) continue;
      const riga = rigaScorciatoia(s.id) || creaRigaScorciatoia(box, s);
      riga.classList.toggle('sc-cambiata', !s.diSerie);
      riga.classList.remove('sc-registra');
      const tasti = riga.querySelector('.sc-tasti');
      tasti.setAttribute('aria-label', `${s.nome}: ${s.etichetta}. Premi per cambiarla`);
      // Anche i tasti disegnati restano quelli: il clic può essere cominciato su uno di loro.
      if (tasti.dataset.etichetta !== s.etichetta) { mostraTasti(tasti, s.etichetta); tasti.dataset.etichetta = s.etichetta; }
      const serie = T.etichettaFilo(s.serie);
      const rip = riga.querySelector('.sc-ripristina');
      rip.title = `Rimetti ${serie}`;
      rip.setAttribute('aria-label', `Rimetti ${serie} per ${s.nome}`);
      rip.hidden = s.diSerie;
      mostraErroreScorciatoia(s.id, '');
    }
    // La colonna dei tasti è larga almeno quanto l'attesa più larga (#1265.1), «Premi i tasti…» o tutti i modificatori
    // tenuti: una riga che ascolta non la allarga, e i ↺ non scivolano via da sotto il puntatore.
    let misura = box.querySelector('.sc-misura');
    if (!misura) {
      misura = document.createElement('span');
      misura.className = 'sc-tasti sc-misura';
      misura.setAttribute('aria-hidden', 'true');
      const tuttiTenuti = document.createElement('span');
      mostraTasti(tuttiTenuti, [...modificatoriPremuti({ metaKey: true, ctrlKey: true, altKey: true, shiftKey: true }), '…'].join('+'));
      misura.append(creaAttesa(document.createElement('span')), tuttiTenuti);
    }
    box.appendChild(misura);
  }

  function creaAttesa(el) {
    el.textContent = '';
    const s = document.createElement('span');
    s.className = 'sc-attesa';
    s.textContent = 'Premi i tasti…';
    el.appendChild(s);
    return el;
  }

  function creaRigaScorciatoia(box, s) {
    const riga = document.createElement('div');
    riga.className = 'sc-riga';
    riga.dataset.azione = s.id;
    window.SN_MENU_IMPOSTAZIONI.segna(riga, `scorciatoie.${s.id}`, () => salvaScorciatoia(s.id, s.serie), `Scorciatoia di ${s.nome}`);

    const nome = document.createElement('span');
    nome.className = 'sc-nome';
    nome.textContent = s.nome;

    const tasti = document.createElement('button');
    tasti.type = 'button';
    tasti.className = 'sc-tasti';
    tasti.title = 'Cambia';
    tasti.addEventListener('click', () => avviaRegistrazione(s.id));
    tasti.addEventListener('blur', () => { if (registrando && registrando.id === s.id) fermaRegistrazione(); });

    const rip = document.createElement('button');
    rip.type = 'button';
    rip.className = 'sc-ripristina';
    rip.textContent = '↺';
    rip.addEventListener('click', () => salvaScorciatoia(s.id, s.serie));

    const err = document.createElement('span');
    err.className = 'sc-errore';
    err.setAttribute('role', 'alert');
    err.hidden = true;

    riga.append(nome, tasti, rip, err);
    box.appendChild(riga);
    return riga;
  }

  function chiediTasti(attivo) {
    try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.REGISTRA_TASTI, attivo })).catch(() => {}); } catch (_) {}
  }

  function avviaRegistrazione(id) {
    if (registrando && registrando.id === id) return;
    fermaRegistrazione();
    Combinazioni.ferma();
    const riga = rigaScorciatoia(id);
    if (!riga) return;
    const tasti = riga.querySelector('.sc-tasti');
    registrando = {
      id, tasti,
      chiudi: window.SN_ASCOLTO_TASTI.apri({
        chiedi: chiediTasti, tasto: tastoRegistrato, rilascio: (e) => attesaTasti(modificatoriPremuti(e)),
        esci: fermaRegistrazione, fuori: fermaRegistrazione,
      }),
    };
    caricaModuliEditor();
    // Ascoltando la riga non si stringe (#1265.1): la colonna resterebbe senza la sua combinazione lunga, e il ↺ scivolerebbe
    // via da sotto il puntatore, al primo clic come alla fine dell'ascolto.
    tasti.style.minWidth = `${tasti.getBoundingClientRect().width}px`;
    riga.classList.add('sc-registra');
    mostraErroreScorciatoia(id, '');
    attesaTasti();
    tasti.focus();
  }

  function attesaTasti(mods) {
    if (!registrando) return;
    const el = registrando.tasti;
    delete el.dataset.etichetta;
    if (mods && mods.length) { mostraTasti(el, [...mods, '…'].join('+')); return; }
    creaAttesa(el);
  }

  function fermaRegistrazione() {
    if (!registrando) return;
    const r = registrando;
    registrando = null;
    r.chiudi();
    r.tasti.style.minWidth = '';
    const tornaIlFuoco = document.activeElement === r.tasti;
    disegnaScorciatoie(scorciatoieSalvate);
    if (tornaIlFuoco) { const t = rigaScorciatoia(r.id)?.querySelector('.sc-tasti'); if (t) t.focus(); }
  }

  // I modificatori tenuti premuti, coi nomi di questa tastiera.
  function modificatoriPremuti(e) {
    const mac = window.SN_TASTI.suMac();
    const [meta, ctrl] = [e.metaKey, e.ctrlKey];
    const out = [];
    if (meta) out.push(mac ? 'Cmd' : 'Win');
    if (ctrl) out.push('Ctrl');
    if (e.altKey) out.push(mac ? 'Opzione' : 'Alt');
    if (e.shiftKey) out.push('Shift');
    return out;
  }

  function tastoRegistrato(e) {
    if (!registrando || e.repeat) return;
    const T = window.SN_TASTI;
    const r = T.scorciatoiaDaEvento(e);
    if (!r) return;
    if (r.attesa) { attesaTasti(modificatoriPremuti(e)); return; }
    const no = r.rifiuto || T.rifiutoScorciatoiaFilo(registrando.id, r.accel);
    if (no) {
      attesaTasti();
      mostraErroreScorciatoia(registrando.id, T.testoRifiutoFilo(no));
      return;
    }
    salvaScorciatoia(registrando.id, r.accel);
  }

  async function salvaScorciatoia(id, accel) {
    await salvaMappaScorciatoie({ [id]: window.SN_TASTI.valoreDaSalvare(id, accel) }, id);
  }

  async function salvaMappaScorciatoie(richiesto, id) {
    const T = window.SN_TASTI;
    await caricaModuliEditor();
    // «Ripristina» ne tocca quattro: quella che non può tornare di serie resta com'è, col perché sulla sua riga.
    const esito = T.applicaScorciatoieFilo(richiesto);
    const cambio = esito.valori;
    const rifiutate = esito.rifiutate.map(([x, no]) => [x, T.testoRifiutoFilo(no)]);
    const mostraRifiutate = () => { for (const [x, testo] of rifiutate) mostraErroreScorciatoia(x, testo); };
    // «Salvato» solo se qualcosa cambia davvero: rimettere di serie chi lo è già non è un salvataggio.
    if (!Object.keys(cambio).some((x) => (scorciatoieSalvate[x] || '') !== cambio[x])) {
      if (registrando) fermaRegistrazione();
      mostraRifiutate();
      return;
    }
    scorciatoieSalvate = { ...scorciatoieSalvate, ...cambio };
    if (registrando) fermaRegistrazione();
    else disegnaScorciatoie(scorciatoieSalvate);
    const r = await Promise.resolve(chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { scorciatoie: cambio } })).catch(() => null);
    if (r && r.ok) {
      flashSaved('scorciatoieHint');
      disegnaScorciatoie(r.settings && r.settings.scorciatoie);
      mostraRifiutate();
    } else if (id) {
      mostraErroreScorciatoia(id, 'Non sono riuscito a salvarla: riprova.');
    }
  }

  function vociScorciatoia(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    const diUnIcona = Combinazioni.voci(el);
    if (diUnIcona.length) return diUnIcona;
    const riga = el && el.closest ? el.closest('#scorciatoieFilo .sc-riga') : null;
    const T = window.SN_TASTI;
    const s = riga && T ? T.scorciatoieFilo().find((x) => x.id === riga.dataset.azione) : null;
    if (!s) return [];
    return [{ type: 'item', label: `Cambia la scorciatoia di «${s.nome}»`, onClick: () => avviaRegistrazione(s.id) }];
  }

  function disegna(settings) {
    disegnaScorciatoie(settings.scorciatoie, settings.combinazioni);
    Combinazioni.disegna(settings.combinazioni);
  }

  function riallinea(settings) {
    if (JSON.stringify([settings.scorciatoie || {}, settings.combinazioni || {}]) !== JSON.stringify([scorciatoieSalvate, Combinazioni.salvate()])) disegna(settings);
  }

  function ascolta() {
    Combinazioni.init({
      box: $('scorciatoieFilo'), mostraTasti, creaAttesa, chiediTasti, prepara: caricaModuliEditor, altroAscolto: fermaRegistrazione,
      // La mappa salvata, o null se non si è potuta scrivere.
      async salva(cambio) {
        const r = await Promise.resolve(chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { combinazioni: cambio } })).catch(() => null);
        if (!r || !r.ok || !r.settings) return null;
        const dopo = r.settings.combinazioni || {};
        // «Salvato» solo se è entrata davvero.
        if (Object.keys(cambio).every((id) => (dopo[id] || '') === cambio[id])) flashSaved('scorciatoieHint');
        return dopo;
      },
    });
    $('scorciatoieRipristina').addEventListener('click', () => {
      salvaMappaScorciatoie(Object.fromEntries(window.SN_TASTI.AZIONI_FILO.map((a) => [a.id, ''])));
    });
  }

  window.SN_PREF_SCORCIATOIE = {
    init(deps) {
      ({ $, MSG, flashSaved } = deps);
      window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
      if (!window.SN_VOCI_PAGINA.includes(vociScorciatoia)) window.SN_VOCI_PAGINA.push(vociScorciatoia);
    },
    disegna, riallinea, ascolta,
  };
})();
