// Pagina Sicurezza, «Cosa poteva fare Filo» (#533): per ogni richiesta che ha letto testo di altri, cosa poteva fare,
// cosa ha letto, cosa ha chiesto o non ha fatto. Mostra soltanto: il registro lo scrive src/main/services/perimetroCompiti.js.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const I18n = window.SN_I18N;
  const P = window.SN_PERIMETRO;
  const $ = (id) => document.getElementById(id);
  let righe = [];

  function riga(etichetta, voci) {
    const d = document.createElement('div');
    d.className = 'sn-muted';
    d.textContent = `${etichetta}: ${voci.join('; ')}`;
    return d;
  }

  function voce(c) {
    const li = document.createElement('li');
    li.className = 'sec-compito';
    const testa = document.createElement('div');
    const quando = document.createElement('span');
    quando.className = 'sn-muted';
    quando.textContent = new Date(c.ts).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
    const cosa = document.createElement('strong');
    const testo = c.superficie === 'aiuto' ? `${I18n.t('security_compiti_aiuto')} ${c.richiesta}` : (c.richiesta || I18n.t('security_compiti_seguito'));
    // Una richiesta lunga si accorcia a vista e si legge intera all'hover.
    cosa.textContent = testo.length > P.MAX_RICHIESTA ? `${testo.slice(0, P.MAX_RICHIESTA - 1)}…` : testo;
    if (testo.length > P.MAX_RICHIESTA) cosa.title = testo;
    testa.append(quando, ' · ', cosa);
    li.append(testa);
    if (c.letto && c.letto.length) li.append(riga(I18n.t('security_compiti_letto'), c.letto));
    if (c.siti && c.siti.length) li.append(riga(I18n.t('security_compiti_siti'), c.siti));
    const cose = Array.isArray(c.cose) ? c.cose : [];
    if (cose.length) {
      const altre = (Number(c.fatte) || 0) - cose.length;
      li.append(riga(I18n.t('security_compiti_fatto'), altre > 0 ? [...cose, I18n.t('security_compiti_altre', altre)] : cose));
    }
    const poteva = [...new Set([...(c.perimetro || []), ...(c.sempre || []), ...(c.dalMessaggio || [])])].map(P.etichetta);
    li.append(riga(I18n.t('security_compiti_poteva'), poteva.length ? poteva : [I18n.t('security_compiti_solo_chat')]));
    const si = (c.allargamenti || []);
    if (si.length) li.append(riga(I18n.t('security_compiti_si'), si.map(P.etichetta)));
    const chieste = (c.chieste || []).filter((f) => !si.includes(f));
    if (chieste.length) li.append(riga(I18n.t('security_compiti_chiesto'), chieste.map(P.etichetta)));
    if (c.fermate && c.fermate.length) li.append(riga(I18n.t('security_compiti_fermato'), c.fermate.map(P.etichetta)));
    return li;
  }

  async function carica() {
    let res = null;
    try { res = await chrome.runtime.sendMessage({ type: MSG.FILO_COMPITI_RECENTI, max: 1000 }); } catch (_) { res = null; }
    righe = res && res.ok && Array.isArray(res.compiti) ? res.compiti : [];
    const lista = $('sec-compiti-list');
    const ul = document.createElement('ul');
    ul.style.cssText = 'list-style:none;padding:0;margin:0';
    if (!righe.length) {
      const vuoto = document.createElement('li');
      vuoto.className = 'sn-muted';
      vuoto.textContent = I18n.t('security_compiti_vuoto');
      ul.append(vuoto);
    }
    for (const c of righe) ul.append(voce(c));
    lista.replaceChildren(ul);
    // Lo stile del bottone vince sull'attributo hidden: si nasconde con display.
    $('sec-compiti-svuota').style.display = righe.length ? '' : 'none';
  }

  async function svuota() {
    const btn = $('sec-compiti-svuota');
    const ok = window.SN_CONFIRM_UI
      ? await window.SN_CONFIRM_UI.confirm({ title: I18n.t('security_compiti_svuota'), text: I18n.t('security_compiti_svuota_testo'), okLabel: I18n.t('security_compiti_svuota') })
      : window.confirm(I18n.t('security_compiti_svuota_testo'));
    if (!ok) return;
    btn.disabled = true;
    try {
      const res = await chrome.runtime.sendMessage({ type: MSG.FILO_COMPITI_SVUOTA });
      if (res && res.ok) {
        const hint = $('sec-compiti-hint');
        hint.textContent = I18n.t('security_compiti_svuotato');
        hint.classList.add('sn-show');
        hint._avviso = window.SN_AVVISI.aTempo(hint, 1500, () => hint.classList.remove('sn-show'));
      }
    } catch (_) {}
    btn.disabled = false;
    carica();
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('sec-compiti-title').textContent = I18n.t('security_compiti_title');
    $('sec-compiti-desc').textContent = I18n.t('security_compiti_desc');
    $('sec-compiti-svuota').textContent = I18n.t('security_compiti_svuota');
    $('sec-compiti-svuota').addEventListener('click', svuota);
    // L'elenco cresce mentre Filo lavora in un'altra scheda: il main avvisa, e qui si rilegge.
    chrome.runtime.onMessage.addListener((msg) => { if (msg && msg.type === MSG.FILO_COMPITI_AGGIORNATI) carica(); });
    carica();
  });
})();
