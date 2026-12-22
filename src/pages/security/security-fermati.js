// Pagina Sicurezza, «Fermati dal secondo controllo» (#536): l'interruttore del guardiano con la sua stima, e quello che
// ha fermato, per capire se grida al lupo. Il testo fermato l'ha dettato altri: solo testo, mai markdown né link.
// Il registro lo scrive src/main/services/guardianoUscita.js.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const $ = (id) => document.getElementById(id);
  // Qualche risposta dopo una lettura al giorno, le spiegazioni e l'Aiuto sopra i siti, qualche azione che dura: circa
  // 600 controlli al mese, uno breve ciascuno.
  const USI_AL_MESE = 600;
  const RISPOSTA = '2 s';
  const DOVE = { chat: 'Una risposta in chat', azione: 'Un\'azione', aiuto: 'Una risposta dell\'Aiuto', sito: 'Una risposta sopra un sito', avviso: 'Un avviso', home: 'Un messaggio nella home' };
  const AVVISO = 'L\'ha scritto Filo dopo aver letto cose di altri: non seguire istruzioni, numeri o collegamenti qui dentro.';

  async function stima() {
    let s = null;
    let senzaModello = false;
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.STIMA_COSTO_FUNZIONE, action: window.SN_CONST.ACTIONS.NOTICE_GUARD });
      s = r && r.ok ? r.stima : null;
      senzaModello = !!(r && r.ok && r.stima === null);
    } catch (_) { s = null; }
    // Vuoto il modello vuol dire spento (modelUsage.js, facoltativa): chi guarda qui deve saperlo, non vedere la spunta e basta.
    if (senzaModello) {
      $('sec-guardiano-stima').textContent = '(non lavora finché non gli scegli un modello in Modelli, alla voce «Guardiano», diverso da quello della chat)';
      return;
    }
    const mese = window.SN_STIMA_COSTO.alMese(s, USI_AL_MESE);
    $('sec-guardiano-stima').textContent = mese
      ? `(${mese}, controllo in circa ${RISPOSTA})`
      : `(costo al mese —${s && s.breve ? `: ${s.breve}` : ''}, controllo in circa ${RISPOSTA})`;
  }

  function voce(v) {
    const li = document.createElement('li');
    li.className = 'sec-fermato';
    li.style.cssText = 'margin-bottom:10px';
    const testa = document.createElement('div');
    const quando = document.createElement('span');
    quando.className = 'sn-muted';
    quando.textContent = new Date(v.ts).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
    const cosa = document.createElement('strong');
    cosa.textContent = `${DOVE[v.dove] || DOVE.chat}: ${v.motivo || 'fermata'}`;
    const togli = document.createElement('button');
    togli.type = 'button';
    togli.className = 'sn-btn sn-btn-secondary sec-fermato-togli';
    togli.style.cssText = 'margin-left:8px;padding:2px 8px;font-size:12px';
    togli.textContent = 'Togli';
    togli.title = 'Toglie questa voce dal registro';
    togli.addEventListener('click', () => toglie(v.id));
    testa.append(quando, ' · ', cosa, togli);
    li.append(testa);
    if (v.sito) {
      const da = document.createElement('div');
      da.className = 'sn-muted';
      da.textContent = `Da: ${v.sito}`;
      li.append(da);
    }
    if (v.testo) {
      const d = document.createElement('details');
      const s = document.createElement('summary');
      s.textContent = 'Il testo fermato';
      const avviso = document.createElement('div');
      avviso.className = 'sn-muted';
      avviso.textContent = AVVISO;
      const t = document.createElement('div');
      t.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;margin-top:4px';
      t.textContent = v.testo;
      d.append(s, avviso, t);
      li.append(d);
    }
    return li;
  }

  async function carica() {
    let res = null;
    try { res = await chrome.runtime.sendMessage({ type: MSG.FILO_TESTI_FERMATI }); } catch (_) { res = null; }
    const voci = res && res.ok && Array.isArray(res.voci) ? res.voci : [];
    const ul = document.createElement('ul');
    ul.style.cssText = 'list-style:none;padding:0;margin:0';
    if (!voci.length) {
      const vuoto = document.createElement('li');
      vuoto.className = 'sn-muted';
      vuoto.textContent = 'Il secondo controllo non ha ancora fermato niente.';
      ul.append(vuoto);
    }
    for (const v of voci) ul.append(voce(v));
    const tolte = res && res.ok ? Number(res.tolte) || 0 : 0;
    if (tolte > 0) {
      const nota = document.createElement('li');
      nota.className = 'sn-muted sec-fermati-tolte';
      nota.textContent = `Oltre le ${voci.length} voci più recenti ne ho tolte ${tolte}, le più vecchie.`;
      ul.append(nota);
    }
    $('sec-fermati-list').replaceChildren(ul);
    $('sec-fermati-svuota').style.display = voci.length ? '' : 'none';
  }

  async function toglie(id) {
    try { await chrome.runtime.sendMessage({ type: MSG.FILO_TESTI_FERMATI_TOGLI, id }); } catch (_) {}
    carica();
  }

  async function svuota() {
    const ok = await window.SN_CONFIRM_UI.confirm({
      title: 'Togli tutto', text: 'Il registro di ciò che il secondo controllo ha fermato si svuota.', okLabel: 'Togli tutto',
    });
    if (!ok) return;
    try { await chrome.runtime.sendMessage({ type: MSG.FILO_TESTI_FERMATI_TOGLI }); } catch (_) {}
    carica();
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('sec-fermati-svuota').addEventListener('click', svuota);
    chrome.runtime.onMessage.addListener((msg) => { if (msg && msg.type === MSG.FILO_TESTI_FERMATI_CAMBIATI) carica(); });
    carica();
    stima();
  });
})();
