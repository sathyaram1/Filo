// Pagina dell'uso (#3148): la settimana in percentuale, quando si azzera, lo stato, il codice salta-fila solo senza posto
// e la chiave propria. Mai dollari né crediti, e un numero ignoto è un trattino. Lo stato lo calcola il main con
// SN_LIMITE_SETTIMANALE; prova: tests/pagina-uso.spec.mjs.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const Storage = window.SN_STORAGE;
  const W = window.SN_WALLET;
  const L = window.SN_LIMITE_SETTIMANALE;
  const I = window.SN_INGRESSO_LIBERO;

  function $(id) { return document.getElementById(id); }

  let limite = null; // perLePagine() del main; null = lettura non riuscita
  let posto = null;  // { stato: 'ok'|'attesa'|'prepara'|'fermo', posizione?, ritorno? }
  let wallet = null; // WALLET_STATE: chiave propria e codice anonimo

  async function load({ forza = false } = {}) {
    const [l, w] = await Promise.all([
      chrome.runtime.sendMessage({ type: MSG.LIMITE_SETTIMANALE_STATO, forza }).catch(() => null),
      chrome.runtime.sendMessage({ type: MSG.WALLET_STATE }).catch(() => null),
    ]);
    limite = l && l.ok ? l : null;
    if (l && l.ok) posto = l.posto || null;
    wallet = w && w.ok ? w : null;
    render();
    seguiAncora();
  }

  function render() {
    renderSettimana();
    renderStato();
    renderCodice();
    renderNotice();
    renderOwnKey(wallet);
  }

  const conChiavePersonale = () => Boolean(limite && limite.personale);
  const percentuale = () => {
    const p = limite && conChiavePersonale() ? limite.percentuale : null;
    return p != null && Number.isFinite(p) ? Math.max(0, Math.min(100, p)) : null;
  };
  const oraMinuti = (ms) => new Date(ms).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });

  // Giorno e ora locali: lunedì 00:00 UTC è «lunedì alle 01:00» a Roma e ancora domenica a ovest di Greenwich.
  function testoAzzeramento() {
    if (!limite || !conChiavePersonale() || !Number.isFinite(limite.azzeraIl)) return '';
    const q = L.quando(limite.azzeraIl, Date.now());
    if (!q) return '';
    return q.testo.startsWith('alle ') ? `Si azzera oggi ${q.testo}` : `Si azzera ${q.testo} alle ${oraMinuti(limite.azzeraIl)}`;
  }

  function renderSettimana() {
    const p = percentuale();
    const testo = L.testoPercentuale(p);
    $('percentuale').textContent = testo;
    $('barraPiena').style.width = p == null ? '0%' : `${Math.round(p * 10) / 10}%`;
    const barra = $('barra');
    const stato = limite ? limite.stato : '';
    barra.dataset.stato = stato || 'sconosciuto';
    if (p == null) barra.removeAttribute('aria-valuenow');
    else barra.setAttribute('aria-valuenow', String(Math.floor(p + 1e-9)));
    barra.setAttribute('aria-valuetext', p == null ? 'non si sa' : testo);
    $('azzera').textContent = testoAzzeramento();
    // L'hover dice quello che la riga non dice: la cifra col decimale e quando OpenRouter l'ha data.
    const letto = limite && Number.isFinite(limite.lettoIl) ? `\nLetto alle ${oraMinuti(limite.lettoIl)}` : '';
    $('misura').title = p == null
      ? 'Non so ancora quanto hai usato'
      : `${p.toLocaleString('it-IT', { maximumFractionDigits: 1, useGrouping: true })}% della settimana${letto}`;
  }

  // Senza chiave personale la frase della lista vale anche con la chiave propria, che però intanto risponde già.
  function senzaPosto(frase, propria) {
    return propria ? `${frase.split(' Intanto ')[0]} Intanto rispondo con la tua chiave OpenRouter.` : frase;
  }

  function fraseStato() {
    const propria = Boolean((wallet && wallet.usingOwnKey) || (limite && limite.chiavePropria));
    const p = posto && posto.stato;
    if (p === 'attesa' || p === 'fermo') return senzaPosto(I.fraseSenzaChiave(posto), propria);
    if (!limite) return 'Non riesco a leggere l’uso della settimana adesso.';
    if (!conChiavePersonale()) return senzaPosto(I.FRASE_PREPARA, propria);
    const giorno = L.quando(limite.azzeraIl, Date.now());
    if (propria) {
      return limite.limite
        ? `Rispondo con la tua chiave OpenRouter. La settimana di Filo è finita: se OpenRouter rifiuta la tua chiave, si riparte ${giorno ? giorno.testo : 'lunedì'}.`
        : 'Rispondo con la tua chiave OpenRouter: la settimana di Filo conta solo se OpenRouter la rifiuta, e la modalità leggera non si applica.';
    }
    if (limite.stato === 'limite') {
      const f = L.fraseLimite({ azzeraIl: limite.azzeraIl });
      return f.charAt(0).toUpperCase() + f.slice(1);
    }
    if (limite.stato === 'leggera') {
      const lg = limite.leggera || {};
      const perche = lg.perche === 'freno'
        ? 'Vale per tutti: questo mese Filo ha quasi finito il suo budget per i modelli.'
        : `Hai usato più del ${limite.sogliaLeggera || L.SOGLIA_LEGGERA}% della settimana.`;
      return `${L.fraseLeggera({ fino: lg.fino })} ${perche}`;
    }
    if (percentuale() == null) {
      return limite.errore ? 'Non riesco a leggere l’uso della settimana adesso.' : 'OpenRouter non mi ha detto quanto hai usato questa settimana.';
    }
    return 'Rispondo coi modelli di sempre.';
  }

  function renderStato() {
    const el = $('stato');
    el.textContent = fraseStato();
    el.dataset.stato = (posto && ['attesa', 'fermo'].includes(posto.stato)) ? posto.stato : (limite ? limite.stato : 'sconosciuto');
    // Ogni lettura che non ha detto il numero ha il suo Riprova accanto.
    $('riprova').hidden = settimanaFerma() || !(!limite || (conChiavePersonale() && percentuale() == null));
  }

  // Chi usa la chiave propria e ha perso il posto stando fermo (#3460): lo richiede il ripiego, qui non c'è un numero da
  // rileggere.
  const settimanaFerma = () => Boolean(limite && limite.rifiutata && limite.chiavePropria);

  // Il codice salta-fila serve solo senza posto: con un posto non può fare niente, e nemmeno con l'accesso sospeso.
  function renderCodice() {
    const nessunPosto = posto ? posto.stato !== 'ok' : Boolean(wallet && !wallet.hasPersonalKey);
    $('redeemForm').hidden = !nessunPosto || Boolean(posto && posto.stato === 'fermo');
    // Senza posto non c'è una settimana da misurare: la barra vuota col trattino direbbe un numero che non esiste.
    $('misura').hidden = nessunPosto || settimanaFerma();
  }

  // Una conferma (il codice riscattato, il posto arrivato) resta leggibile finché non si fa altro, anche se la pagina
  // si ridisegna; un avviso arrivato da fuori la pagina lo dice una volta, poi il main se lo segna.
  let conferma = null;
  function renderNotice() {
    const w = wallet;
    if (w && w.notice && w.notice.text && !w.notice.seenCredits) {
      // La frase della lista è già la riga dello stato: due volte la stessa no.
      if (w.notice.text !== $('stato').textContent) conferma = w.notice.text;
      w.notice.seenCredits = true;
      Promise.resolve(chrome.runtime.sendMessage({ type: MSG.WALLET_NOTICE_SEEN, where: 'credits' })).catch(() => {});
    }
    $('walletNote').textContent = conferma || '';
    $('walletNote').hidden = !conferma;
  }

  async function riprova() {
    const btn = $('riprova');
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      await chrome.runtime.sendMessage({ type: MSG.WALLET_STATE, riprova: true }).catch(() => null);
      await load({ forza: true });
    } finally { btn.disabled = false; }
  }

  // ── Il tasto destro della barra: il codice anonimo e la rilettura ──────────
  function codiceAnonimo() {
    const w = wallet;
    if (!w) return '';
    return String((w.server && w.server.pseudonym) || w.pseudonym || '');
  }

  async function copiaCodice() {
    const c = codiceAnonimo();
    if (!c) return;
    let ok = true;
    try { await navigator.clipboard.writeText(c); } catch (_) { ok = false; }
    const el = $('copiato');
    el.textContent = ok ? 'Codice anonimo copiato' : 'Non copiato: riprova';
    el.hidden = false;
    window.SN_AVVISI.conferma(el, () => { el.hidden = true; });
  }

  function apriMenu(x, y) {
    const c = codiceAnonimo();
    const voci = [{ label: 'Rileggi adesso', onClick: () => { load({ forza: true }).catch(() => {}); } }];
    if (c) voci.unshift({ label: 'Copia il codice anonimo', onClick: () => { copiaCodice().catch(() => {}); } });
    const I2 = window.SN_MENU_ICONS;
    return Boolean(I2 && I2.apriVoci && I2.apriVoci({
      x, y, elemento: $('barra'), voci,
      spiegazione: c
        ? `Il codice anonimo (${c}) è come ti vede chi gestisce Filo, senza email né nome: daglielo se ti serve aiuto col tuo limite.`
        : 'La parte della settimana che hai usato con la chiave di Filo.',
    }));
  }

  // Trascinata in una chat, la barra porta quello che dice.
  function riassunto() {
    return [`Uso di Filo: ${$('percentuale').textContent} della settimana`, $('azzera').textContent, $('stato').textContent]
      .filter(Boolean).join('. ');
  }

  // ── La chiave OpenRouter propria (#629) ────────────────────────────────────
  // È lo stesso campo delle Impostazioni: metterla o toglierla da qui si vede subito di là, e viceversa.
  let ownKeyInfoFor = ''; // la coda della chiave per cui spesa e residuo sono già stati chiesti
  let ownKeyRefusalFor = ''; // …e il rifiuto che c'era allora: uno nuovo cambia anche spesa e residuo
  function renderOwnKey(w) {
    const section = $('ownKeySection');
    if (!w) { section.hidden = true; return; }
    section.hidden = false;
    const has = Boolean(w.usingOwnKey);
    const personale = Boolean(w.hasPersonalKey);
    $('ownKeyForm').hidden = has;
    $('ownKeyHave').hidden = !has;
    if (!has) {
      ownKeyInfoFor = '';
      ownKeyRefusalFor = '';
      return;
    }
    $('ownKeyTail').textContent = `…${w.ownKeyTail || ''}`;
    $('ownKeyTail').title = 'Gli ultimi sei caratteri della chiave';
    const refusal = $('ownKeyRefusal');
    refusal.textContent = w.ownKeyRefusal ? W.ownKeyRefusalNote(w.ownKeyRefusal) : '';
    refusal.hidden = !w.ownKeyRefusal;
    $('ownKeyRule').textContent = personale
      ? (w.ownKeyRefusal ? '' : 'Ogni chiamata prova prima lei; se OpenRouter la rifiuta, Filo usa la tua settimana.')
      : 'Paghi tu, sul tuo conto OpenRouter.';
    $('ownKeyRule').hidden = !$('ownKeyRule').textContent;
    // La domanda del «Togli» dice cosa succede DOPO.
    $('ownKeyConfirmText').textContent = personale
      ? 'Da qui in poi Filo usa la tua settimana. Confermi?'
      : 'Senza una chiave Filo non può usare i modelli finché non hai un posto. Confermi?';
    $('ownKeyConfirm').hidden = true;
    $('ownKeyRemoveBtn').hidden = false;
    // Spesa e residuo li dice OpenRouter: una volta per chiave, e di nuovo, senza svuotare la riga, a un rifiuto nuovo
    // (#662: «restano 8,77 $» sotto «il suo credito è finito» si contraddicevano).
    const refusalAt = (w.ownKeyRefusal && w.ownKeyRefusal.at) || '';
    if (ownKeyInfoFor !== w.ownKeyTail) {
      ownKeyInfoFor = w.ownKeyTail;
      ownKeyRefusalFor = refusalAt;
      loadOwnKeyInfo().catch(() => {});
    } else if (ownKeyRefusalFor !== refusalAt) {
      ownKeyRefusalFor = refusalAt;
      if (refusalAt) loadOwnKeyInfo({ quiet: true }).catch(() => {});
    }
  }

  // `quiet`: la riga resta com'è finché non arriva la nuova.
  async function loadOwnKeyInfo({ quiet = false } = {}) {
    const el = $('ownKeyBalance');
    if (!quiet) el.textContent = 'Chiedo a OpenRouter…';
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.WALLET_OWN_KEY_INFO }); } catch (_) { r = null; }
    if (!$('ownKeyHave').hidden) {
      el.textContent = r && r.ok ? (r.line || '') : ((r && r.message) || 'OpenRouter non ha risposto: riprova fra poco.');
    }
  }

  async function saveOwnKey(ev) {
    ev.preventDefault();
    const input = $('ownKeyInput');
    const msg = $('ownKeyMsg');
    const key = String(input.value || '').trim();
    msg.classList.remove('is-error', 'is-ok');
    if (!key) {
      msg.textContent = 'Incolla la chiave: comincia con sk-or-.';
      msg.classList.add('is-error');
      msg.hidden = false;
      input.focus();
      return;
    }
    $('ownKeySaveBtn').disabled = true;
    try {
      await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { apiKeys: { openrouter: key } } });
      input.value = '';
      msg.hidden = true;
      conferma = null;
      await load();
    } catch (_) {
      msg.textContent = 'Non sono riuscito a salvarla: riprova.';
      msg.classList.add('is-error');
      msg.hidden = false;
    } finally {
      $('ownKeySaveBtn').disabled = false;
    }
  }

  async function removeOwnKey() {
    $('ownKeyRemoveYes').disabled = true;
    try {
      // Stringa vuota, non campo assente: è così che le Impostazioni tolgono una chiave.
      await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { apiKeys: { openrouter: '' } } });
      conferma = null;
      await load();
    } finally {
      $('ownKeyRemoveYes').disabled = false;
      $('ownKeyConfirm').hidden = true;
      $('ownKeyRemoveBtn').hidden = false;
    }
  }

  // «Metti la chiave» in chat porta qui con #chiave: il campo, col cursore dentro, una volta.
  let ancora = String(location.hash || '').slice(1);
  function seguiAncora() {
    if (ancora !== 'chiave') return;
    const sez = $('ownKeySection');
    if (sez.hidden || $('ownKeyForm').hidden) return;
    ancora = '';
    sez.scrollIntoView({ block: 'center', behavior: window.SN_THEME_TOKENS?.scrollBehavior(document) || 'smooth' });
    $('ownKeyInput').focus();
  }

  async function redeem(ev) {
    ev.preventDefault();
    const input = $('inviteCode');
    const btn = $('redeemBtn');
    const msg = $('redeemMsg');
    const code = String(input.value || '').trim();
    if (!code) { input.focus(); return; }
    conferma = null;
    btn.disabled = true;
    input.disabled = true;
    msg.hidden = false;
    msg.classList.remove('is-error', 'is-ok');
    msg.textContent = 'Un attimo…';
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.WALLET_REDEEM, code }); } catch (_) { r = null; }
    btn.disabled = false;
    input.disabled = false;
    if (r && r.ok) {
      msg.textContent = r.message || 'Fatto.';
      msg.classList.add('is-ok');
      // Il modulo sparisce col posto: la frase resta nella nota, fuori dal modulo.
      conferma = r.message || 'Fatto.';
      await load({ forza: true });
      return;
    }
    msg.textContent = (r && r.message) || 'Non ci sono riuscito: riprova.';
    msg.classList.add('is-error');
    input.focus();
    input.select();
  }

  $('redeemForm').addEventListener('submit', (ev) => { redeem(ev).catch(() => {}); });
  $('ownKeyForm').addEventListener('submit', (ev) => { saveOwnKey(ev).catch(() => {}); });
  // Togliere la chiave chiede una conferma sul posto: il pulsante lascia il posto alla domanda, «Annulla» lo rimette.
  $('ownKeyRemoveBtn').addEventListener('click', () => {
    $('ownKeyRemoveBtn').hidden = true;
    $('ownKeyConfirm').hidden = false;
    $('ownKeyRemoveYes').focus();
  });
  $('ownKeyRemoveNo').addEventListener('click', () => {
    $('ownKeyConfirm').hidden = true;
    $('ownKeyRemoveBtn').hidden = false;
  });
  $('ownKeyRemoveYes').addEventListener('click', () => { removeOwnKey().catch(() => {}); });
  $('riprova').addEventListener('click', () => { riprova().catch(() => {}); });
  // Menu proprio della pagina (pattern «menu contestuale proprio nelle pagine filo://»): basta preventDefault.
  $('misura').addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    apriMenu(ev.clientX, ev.clientY);
  });
  $('misura').addEventListener('keydown', (ev) => {
    if (ev.key !== 'ContextMenu' && !(ev.shiftKey && ev.key === 'F10')) return;
    ev.preventDefault();
    const r = $('barra').getBoundingClientRect();
    apriMenu(r.left + 12, r.bottom);
  });
  $('misura').addEventListener('dragstart', (ev) => {
    ev.dataTransfer.setData('text/plain', riassunto());
    ev.dataTransfer.effectAllowed = 'copy';
  });

  // La settimana cambia da sola (il main la spinge a ogni lettura); il resto si rilegge quando il main avvisa, solo con
  // la pagina davanti: dietro si segna vecchia e si rilegge al ritorno.
  let paginaInVista = true;
  let spesaChiaveVecchia = false;
  const rilettura = W.rilettoreVista({
    leggi: () => {
      const chiave = spesaChiaveVecchia && !$('ownKeyHave').hidden;
      spesaChiaveVecchia = false;
      return Promise.all([load(), chiave ? loadOwnKeyInfo({ quiet: true }) : null]);
    },
    inVista: () => paginaInVista,
  });
  if (chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg) return;
      if (msg.type === MSG.LIMITE_SETTIMANALE_CAMBIATO && msg.stato) {
        limite = { ok: true, ...msg.stato };
        render();
        return;
      }
      if (msg.type === MSG.TAB_IN_VISTA) {
        paginaInVista = msg.inVista !== false;
        rilettura.mostrata();
        return;
      }
      if (msg.type !== MSG.CREDITS_CHANGED) return;
      if (msg.ownKeyUsed) spesaChiaveVecchia = true;
      rilettura.cambiato();
    });
    Promise.resolve(chrome.runtime.sendMessage({ type: MSG.TAB_IN_VISTA_GET }))
      .then((r) => { if (r && r.ok) paginaInVista = r.inVista !== false; }, () => {});
  }

  Storage.getSettings().then((settings) => {
    window.SN_PAGE_THEME = settings.theme;
    window.SN_PAGE_BOOTSTRAP.applyTheme(settings.theme);
  }).catch(() => {});
  load({ forza: true }).catch((e) => { console.error('[uso] load fallito', e); });
})();
