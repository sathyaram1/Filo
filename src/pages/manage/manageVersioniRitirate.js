// Scheda «In pausa» di Gestione (#2120): le versioni di Filo ritirate, da aggiungere e da rimettere.
// Legge e scrive solo attraverso il main, solo da owner. Prove: tests/versioni-ritirate.spec.mjs.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const GET = MSG.VERSIONI_RITIRATE_GET || 'versioni_ritirate_get';
  const SET = MSG.VERSIONI_RITIRATE_SET || 'versioni_ritirate_set';
  const el = (id) => document.getElementById(id);
  const blocco = el('mgVrBlocco');
  if (!blocco) return;
  const campo = el('mgVrNumero');
  const ritira = el('mgVrRitira');
  const riprova = el('mgVrRiprova');
  const elenco = el('mgVrElenco');
  const msg = el('mgVrMsg');

  // Dalla più nuova. Una riga rimessa resta qui, sbarrata, finché la scheda non si riapre.
  const righe = new Map();
  let salva = false;
  let giro = 0;

  function send(m) {
    if (window.filo && window.filo.message) return window.filo.message(m);
    if (window.chrome && chrome.runtime && chrome.runtime.sendMessage) return chrome.runtime.sendMessage(m);
    return Promise.reject(new Error('canale main non disponibile'));
  }

  function dici(testo, tipo) {
    msg.textContent = testo || '';
    msg.classList.toggle('mg-err', tipo === 'err');
  }

  function occupato(si) {
    salva = si;
    for (const b of blocco.querySelectorAll('button')) b.disabled = si;
  }

  const nuovaPrima = (a, b) => window.SN_MANAGE_REVIEW.cmpVersion(b, a);
  // L'intervallo di serie: quello scelto da ogni utente qui non si sa.
  const entroQuanto = () => {
    const ore = window.SN_CONST.oreControlloAggiornamenti();
    return ore === 1 ? 'entro un’ora' : `entro ${ore} ore`;
  };

  function riga(v) {
    const nodo = document.createElement('div');
    nodo.className = 'mg-vr-riga';
    nodo.dataset.versione = v;
    const nome = document.createElement('span');
    nome.textContent = v;
    const tasto = document.createElement('button');
    tasto.type = 'button';
    tasto.className = 'sn-btn sn-btn-secondary';
    tasto.addEventListener('click', () => imposta(v, nodo.classList.contains('is-buona')));
    nodo.append(nome, tasto);
    nodo.addEventListener('contextmenu', (e) => {
      const menu = window.SN_MANAGE_MENU;
      if (!menu) return;
      e.preventDefault();
      e.stopPropagation();
      menu.apri(e.clientX, e.clientY, [
        { testo: tasto.textContent, azione: () => tasto.click() },
        { testo: 'Copia il numero', azione: () => { navigator.clipboard.writeText(v).catch(() => {}); } },
      ]);
    });
    return nodo;
  }

  function disegna(ritirate, { daCapo = false } = {}) {
    if (daCapo) for (const [v, n] of righe) if (!ritirate.includes(v)) { n.remove(); righe.delete(v); }
    for (const v of ritirate) if (!righe.has(v)) righe.set(v, riga(v));
    for (const v of [...righe.keys()].sort(nuovaPrima)) {
      const n = righe.get(v);
      const buona = !ritirate.includes(v);
      n.classList.toggle('is-buona', buona);
      const t = n.querySelector('button');
      t.textContent = buona ? 'Ritira' : 'Rimetti';
      t.title = buona ? 'Ritirala di nuovo' : 'Filo torna a installarla';
    }
    // Si sposta solo una riga fuori posto: quella sotto il cursore resta lo stesso nodo.
    [...righe.keys()].sort(nuovaPrima).forEach((v, i) => {
      if (elenco.children[i] !== righe.get(v)) elenco.insertBefore(righe.get(v), elenco.children[i] || null);
    });
  }

  function suggerisci(pubblicate) {
    el('mgVrPubblicate').replaceChildren(...(pubblicate || []).filter((v) => !righe.has(v)).map((v) => {
      const o = document.createElement('option');
      o.value = v;
      return o;
    }));
  }

  async function carica() {
    const mio = ++giro;
    let owner = false;
    try { const a = await send({ type: 'auth_status' }); owner = !!(a && a.isAdmin); } catch (_) {}
    if (mio !== giro) return;
    blocco.hidden = !owner;
    if (!owner || salva) return;
    let r = null;
    try { r = await send({ type: GET }); } catch (_) {}
    if (mio !== giro || salva) return;
    const letto = !!(r && r.ok);
    // Senza l'elenco vero davanti non si scrive.
    ritira.hidden = !letto;
    riprova.hidden = letto;
    if (!letto) { dici((r && r.error) || 'Adesso non riesco a leggere l’elenco.', 'err'); return; }
    disegna(r.ritirate, { daCapo: true });
    suggerisci(r.pubblicate);
    dici(r.ritirate.length ? '' : 'Nessuna versione ritirata.');
  }

  async function imposta(versione, ritirata) {
    if (salva) return;
    if (!String(versione || '').trim()) { campo.focus(); return; }
    occupato(true);
    dici('Salvo…');
    try {
      const r = await send({ type: SET, versione, ritirata });
      if (!r || r.ok === false) throw new Error((r && r.error) || 'Non sono riuscito a salvarlo. Riprova.');
      disegna(r.ritirate);
      if (ritirata) {
        campo.value = '';
        dici(`La ${r.versione} è ritirata: chi usa Filo lo sa dal prossimo controllo, di solito ${entroQuanto()}.`
          + (r.ultima ? ' È l’ultima pubblicata: da filo.red si scarica ancora, finché non la togli anche da GitHub.' : ''));
      } else dici(`La ${r.versione} torna buona dal prossimo controllo di chi usa Filo.`);
    } catch (e) {
      dici(e.message, 'err');
    } finally {
      occupato(false);
    }
  }

  el('mgVrForm').addEventListener('submit', (e) => { e.preventDefault(); if (!ritira.hidden) imposta(campo.value, true); });
  riprova.addEventListener('click', carica);
  blocco.addEventListener('contextmenu', (e) => {
    const menu = window.SN_MANAGE_MENU;
    if (!menu || e.target === campo) return;
    e.preventDefault();
    menu.apri(e.clientX, e.clientY, [{ testo: 'Rileggi dal server', titolo: 'Se l’hai cambiato da un’altra installazione', azione: () => { carica(); } }]);
  });

  document.addEventListener('mg-scheda', (e) => { if (e.detail && e.detail.tab === 'stats') carica(); });
  if (window.filo && window.filo.onBroadcast) {
    window.filo.onBroadcast((m) => { if (m && m.type === (MSG.AUTH_CHANGED || 'auth_changed')) carica(); });
  }
})();
