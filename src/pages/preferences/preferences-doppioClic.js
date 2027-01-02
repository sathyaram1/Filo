// Preferenze → «Apri i file con Filo» (#4487): una riga per famiglia, con chi apre adesso quei file. Il clic cambia il
// programma, o su Windows porta alla pagina dove si sceglie. Chi comanda: src/main/services/doppioClic.js. «Testo e
// codice» è un'impostazione vera: il suo interruttore lo riempie preferences-lettore.js.
(function () {
  'use strict';

  const T = window.SN_TIPI_DI_FILE;
  const { MSG } = window.SN_MSG;
  const $ = (id) => document.getElementById(id);
  const manda = async (msg) => { try { return await chrome.runtime.sendMessage(msg); } catch (_) { return null; } };
  const tutte = (r) => r.ext.map((e) => `.${e}`).join(' ');

  let stato = null;
  const righe = new Map();

  function disegna() {
    for (const r of T.RIGHE) {
      const { el, chi } = righe.get(r.id);
      const s = stato && stato.righe.find((x) => x.id === r.id);
      chi.textContent = stato ? T.inParole(s && s.chi) || '–' : '';
      const sistema = stato && stato.dalSistema && r.id !== 'testi';
      const cosa = soloFilo(r.id) ? `scegli ${s.prima || 'un altro programma'} al posto di Filo` : 'scegli Filo accanto alle estensioni che vuoi';
      el.title = `${sistema ? `Si apre una pagina di Windows: ${cosa}.\n` : ''}${tutte(r)}`;
    }
  }
  const soloFilo =(id) => { const s = stato && stato.righe.find((x) => x.id === id); return !!(s && s.chi && s.chi.length === 1 && s.chi[0].filo); };

  let giro = 0;
  async function carica() {
    const mio = (giro += 1);
    const r = await manda({ type: MSG.DOPPIO_CLIC_STATO });
    if (mio !== giro || !r || !r.ok) return;
    stato = r;
    disegna();
  }

  async function cambia(id, fai) {
    const { el } = righe.get(id);
    // «Testo e codice» non è un pulsante: un doppio clic arriverebbe due volte.
    if (el.disabled) return;
    el.disabled = true;
    await manda({ type: MSG.DOPPIO_CLIC_SCEGLI, famiglia: id, fai });
    el.disabled = false;
    carica();
  }

  const box = $('doppioClicRighe');
  const diTesti = $('doppioClicTesti');
  for (const r of T.RIGHE) {
    const testi = r.id === 'testi';
    const el = testi ? diTesti : document.createElement('button');
    if (!testi) {
      el.type = 'button';
      el.className = 'mem-riga dc-riga';
      el.addEventListener('click', () => cambia(r.id, soloFilo(r.id) ? 'rimetti' : 'scegli'));
      box.insertBefore(el, diTesti);
    } else {
      // Il cambio lo fa il sistema, con la conferma e «Annulla» delle altre righe; l'interruttore segue l'impostazione.
      // Dalla tastiera il clic arriva sull'interruttore, già girato.
      el.addEventListener('click', (e) => {
        const i = $('editorCodicePredefinito');
        const acceso = e.target === i ? !i.checked : i.checked;
        e.preventDefault();
        cambia('testi', acceso ? 'rimetti' : 'scegli');
      });
    }
    el.dataset.tipo = r.id;
    const nome = document.createElement('span');
    nome.className = 'mem-testo';
    nome.textContent = r.nome;
    const chi = document.createElement('span');
    chi.className = 'dc-chi';
    el.append(nome, chi);
    righe.set(r.id, { el, chi });
  }
  disegna();
  carica();

  // Dalla finestra del sistema si torna qui: ciò che l'utente ha scelto lì si legge subito.
  window.addEventListener('focus', () => carica());
  chrome.runtime.onMessage.addListener((m) => { if (m && m.type === MSG.DOPPIO_CLIC_CAMBIATO) carica(); });

  // «Testo e codice» ha già il menu delle impostazioni.
  function vociRiga(target) {
    const el = target && target.closest && target.closest('#doppioClicRighe .dc-riga');
    const r = el && el.dataset.tipo !== 'testi' && T.riga(el.dataset.tipo);
    if (!r) return [];
    const s = stato && stato.righe.find((x) => x.id === r.id);
    const mio = !!(s && s.chi && s.chi.some((c) => c.filo));
    const A = window.SN_SIDEBAR;
    const aiuto = window.SN_MENU_IMPOSTAZIONI.aiutoAcceso() && A && typeof A.chiediDaPagina === 'function';
    return [
      ...(soloFilo(r.id) ? [] : [{ type: 'item', label: 'Apri con Filo', onClick: () => cambia(r.id, 'scegli') }]),
      ...(mio ? [{ type: 'item', verbo: 'undo', label: 'Rimetti il programma di prima', onClick: () => cambia(r.id, 'rimetti') }] : []),
      ...(aiuto ? [{ type: 'item', label: 'Spiega cosa fa', onClick: () => A.chiediDaPagina(`In Preferenze, «Apri i file con Filo»: cosa cambia scegliendo Filo per «${r.nome}»?`, { invia: true }) }] : []),
    ];
  }
  window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
  window.SN_VOCI_PAGINA.push(vociRiga);
})();
