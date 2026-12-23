// La home: il profilo dell'account e i riquadri d'avvio in fila (recap dell'aggiornamento, benvenuto, regali, premi).
// Fetta di dashboard.js: solo dichiarazioni, lo stato e il cablaggio restano lì (patterns/una-pagina-divisa-in-parti-la-pagina-possiede-lo-stato.md).

'use strict';

// ===== Bootstrap =====
// ===== Il tasto del Profilo =====
// È un tasto di «altro» come gli altri (#2372): lo disegna dashboard-carte.js, qui gli si mette la foto. Il clic
// aziona il comando REALE della shell via MSG.SHELL_ACTION, che apre il suo menu nativo.
let accountCtrlBtn = null; // il tasto del profilo, se è disegnato (anche nel «+»)
let accountIco = null;
let ultimoProfilo;
function decoraProfilo(btn, ic) {
  accountCtrlBtn = btn;
  accountIco = ic;
  if (ultimoProfilo !== undefined) applyAccountProfile(ultimoProfilo);
}

// L'icona profilo mostra la foto Google quando sei loggato, con fallback all'icona utente. Lo
// stato auth vive nel main: ci si iscrive a `auth_changed` per aggiornarla dal vivo.
function applyAccountProfile(profile) {
  ultimoProfilo = profile || null;
  // Il tasto ridisegnato arriva qui prima di entrare nella pagina: la foto la prende lo stesso.
  if (!accountCtrlBtn || !accountIco) return;
  const btn = accountCtrlBtn;
  const ico = accountIco;
  const ICONS = self.SN_ICONS || {};
  const userIcon = typeof ICONS.user === 'function' ? ICONS.user(20) : '';
  // La foto è la copia che il main tiene nella cartella dati (#1273): un indirizzo di rete qui non si carica.
  if (profile && /^filo:\/\/icone\//.test(profile.picture || '')) {
    const name = profile.name || (profile.email || '').split('@')[0] || 'Account';
    const img = document.createElement('img');
    img.className = 'account-avatar';
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    // Se la copia non si legge ripieghiamo sull'icona utente.
    img.onerror = () => { ico.innerHTML = userIcon; };
    img.src = profile.picture;
    ico.replaceChildren(img);
    btn.classList.add('signed-in');
    btn.title = profile.email ? `${name} — ${profile.email}` : name;
    btn.setAttribute('aria-label', `Profilo: ${name}`);
  } else {
    ico.innerHTML = userIcon;
    btn.classList.remove('signed-in');
    btn.title = profile ? 'Profilo' : 'Accedi';
    btn.setAttribute('aria-label', profile ? 'Profilo' : 'Accedi');
  }
}

async function refreshAccountControl() {
  try {
    const r = await send({ type: MSG.AUTH_STATUS });
    Comandi.setOwner(r && r.signedIn && r.isAdmin);
    if (r && r.signedIn && r.profile) applyAccountProfile(r.profile);
  } catch (_) {
    Comandi.setOwner(false);
  }
}

// Le fusioni in attesa del via libera dell'owner NON compaiono qui: la
// decisione vive in Gestione (scelta owner 2026-08-26), dove stanno le altre.

// ===== Recap aggiornamento (C4) =====
// Quali punti, e se ce ne sono, lo decide `riquadro()` in src/shared/patchNotes.js: qui si disegna. True se è comparso.
async function maybeShowUpdateRecap() {
  let recap;
  try { recap = await send({ type: MSG.GET_UPDATE_RECAP }); } catch (_) { return false; }
  if (!recap || !recap.ok || !recap.lastSeen || !Array.isArray(recap.punti) || !recap.punti.length) return false;
  renderUpdateRecap(recap);
  return true;
}

function buildRecapText({ lastSeen, current, punti }) {
  return [`Filo ${lastSeen} → ${current}`, '', ...punti.map((p) => `• ${p}`)].join('\n');
}

function flashCopied(btn) {
  const span = btn.querySelector('span');
  if (!span) return;
  const prev = span.dataset.label || span.textContent;
  span.dataset.label = prev;
  span.textContent = 'Copiato!';
  btn.classList.add('is-copied');
  window.SN_AVVISI.conferma(btn, () => { span.textContent = prev; btn.classList.remove('is-copied'); });
}

async function shareRecap(btn, data) {
  const text = buildRecapText(data);
  // Su desktop navigator.share di solito non esiste: ripieghiamo sulla copia.
  try {
    if (navigator.share) { await navigator.share({ title: 'Novità di Filo', text }); return; }
  } catch (_) { /* l'utente ha annullato la share nativa: copia comunque */ }
  try {
    await navigator.clipboard.writeText(text);
    flashCopied(btn);
    return;
  } catch (_) { /* fallback estremo sotto */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    flashCopied(btn);
  } catch (_) {}
}

// La X dei riquadri Novità e Feedback risolto: una sola, così il suo nome e il suo fumetto non si perdono in una copia.
function crocettaDelRiquadro(close) {
  const xBtn = document.createElement('button');
  xBtn.type = 'button';
  xBtn.className = 'dash-recap-x';
  xBtn.setAttribute('aria-label', 'Chiudi');
  xBtn.title = 'Chiudi';
  xBtn.innerHTML = self.SN_ICONS?.close?.(16) || '✕';
  xBtn.addEventListener('click', close);
  return xBtn;
}

function renderUpdateRecap({ lastSeen, current, punti, mese }) {
  const overlay = document.createElement('div');
  overlay.className = 'dash-recap-overlay';
  overlay.id = 'recapOverlay';
  const box = document.createElement('div');
  box.className = 'dash-recap-box';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Novità di Filo');
  overlay.appendChild(box);

  let settled = false;
  function close() {
    if (settled) return;
    settled = true;
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
    // Salva la versione corrente come «vista»: il recap non riapparirà fino al prossimo update.
    send({ type: MSG.MARK_UPDATE_SEEN });
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  }
  document.addEventListener('keydown', onKey, true);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });

  const header = document.createElement('div');
  header.className = 'dash-recap-header';
  const title = document.createElement('div');
  title.className = 'dash-recap-title';
  title.textContent = mese ? `Le novità di ${mese}` : 'Filo si è aggiornato';
  const ver = document.createElement('div');
  ver.className = 'dash-recap-ver';
  ver.id = 'recapVer';
  const oldV = document.createElement('span'); oldV.className = 'dash-recap-old'; oldV.textContent = lastSeen;
  const arrow = document.createElement('span'); arrow.className = 'dash-recap-arrow'; arrow.textContent = '→';
  const newV = document.createElement('span'); newV.className = 'dash-recap-new'; newV.textContent = current;
  ver.append(oldV, arrow, newV);
  header.append(title, ver);
  box.appendChild(header);

  box.appendChild(crocettaDelRiquadro(close));

  const bodyEl = document.createElement('div');
  bodyEl.className = 'dash-recap-body';
  box.appendChild(bodyEl);

  const ul = document.createElement('ul');
  ul.className = 'dash-recap-list';
  for (const p of punti) {
    const li = document.createElement('li');
    li.textContent = p;
    ul.appendChild(li);
  }
  bodyEl.appendChild(ul);

  const footer = document.createElement('div');
  footer.className = 'dash-recap-footer';
  const shareBtn = document.createElement('button');
  shareBtn.type = 'button';
  shareBtn.className = 'dash-recap-btn dash-recap-share';
  shareBtn.id = 'recapShare';
  const shareIcon = self.SN_ICONS?.share?.(15) || '';
  shareBtn.innerHTML = `${shareIcon}<span>Condividi</span>`;
  shareBtn.addEventListener('click', () => shareRecap(shareBtn, { lastSeen, current, punti }));
  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'dash-recap-btn dash-recap-done';
  doneBtn.textContent = 'Fatto';
  doneBtn.addEventListener('click', close);
  // Il recap dice solo cosa è arrivato adesso: le versioni di prima stanno nella pagina Novità.
  const tutteBtn = document.createElement('button');
  tutteBtn.type = 'button';
  tutteBtn.className = 'dash-recap-btn dash-recap-tutte';
  tutteBtn.id = 'recapTutte';
  tutteBtn.textContent = 'Tutte le novità';
  tutteBtn.title = 'Le novità di tutte le versioni, da cercare';
  tutteBtn.addEventListener('click', () => {
    send({ type: MSG.OPEN_URL, url: 'filo://novita/novita.html' });
    close();
  });
  footer.append(shareBtn, tutteBtn, doneBtn);
  box.appendChild(footer);

  document.body.appendChild(overlay);
  doneBtn.focus();
}

// L'esito dell'ingresso arrivato senza che tu chiedessi niente (#651, #3148): l'invito riscattato da fuori, la lista
// d'attesa, il posto che arriva. Il main lo scrive, e la home lo racconta una volta sola (il «già visto» lo tiene lui).
async function showInviteWelcome(n) {
  const UI = window.SN_CONFIRM_UI;
  if (!n || !n.text || !UI?.notify) return false;
  // In lista la home lo dice già, nel suo messaggio e con la carta per la chiave propria: un riquadro sopra ripeterebbe la frase.
  if (n.kind === 'attesa') return true;
  const entrato = n.kind === 'entry' || n.kind === 'posto';
  await UI.notify({
    title: entrato ? 'Ti do il benvenuto in Filo' : 'Il tuo invito',
    text: n.text,
    okLabel: entrato ? 'Evviva!' : 'Va bene',
  });
  return true;
}
const attesiConsegna = [];
function nonPiuRiserva() {
  const era = inRiserva === true;
  inRiserva = false;
  for (const ok of attesiConsegna.splice(0)) ok();
  if (era) allaComparsa();
}
// I contatori contano una home quando la persona la vede la prima volta, non quando si carica (#1467): la home pronta
// dietro e quelle di una sessione riaperta rimaste dietro si contano arrivando davanti, con lo stato di quel momento.
// Si guarda da subito, perché una scheda resta davanti anche solo un attimo; si conta quando `init` sa che è la home.
let homeVista = false;
let contaHomeQuandoVista = null;
function segnaHomeVista() {
  if (homeVista) return;
  homeVista = true;
  if (contaHomeQuandoVista) contaHomeQuandoVista();
}
function contaQuandoVista() {
  let contata = false;
  contaHomeQuandoVista = () => {
    if (contata) return;
    contata = true;
    Promise.resolve(send({ type: MSG.FILO_HOME_VISTA })).catch(() => {});
  };
  if (homeVista) contaHomeQuandoVista();
}
async function quandoVisibile() {
  if (inRiserva !== false) await new Promise((ok) => attesiConsegna.push(ok));
  if (document.visibilityState !== 'hidden') return;
  await new Promise((ok) => {
    const guarda = () => {
      if (document.visibilityState === 'hidden') return;
      document.removeEventListener('visibilitychange', guarda);
      ok();
    };
    document.addEventListener('visibilitychange', guarda);
  });
}
async function chiediRegalo() {
  await quandoVisibile();
  let r = null;
  try { r = await send({ type: MSG.GIFT_NOTICE_CLAIM }); } catch (_) { r = null; }
  const n = Math.round(Number(r && r.amount) || 0);
  if (n <= 0 || !window.SN_CONFIRM_UI?.notify) return;
  await window.SN_CONFIRM_UI.notify({
    title: 'Crediti in regalo 🎁',
    text: `Ti sono stati regalati ${n} crediti! Sono già sul tuo saldo.`,
    okLabel: 'Evviva!',
  });
}
// Il conto OpenRouter che non regge i crediti vivi o il tetto (#820): l'owner lo sa all'avvio senza aprire la sua
// pagina. Per chi non è owner il main risponde null senza chiedere niente al server.
function finoAChiusura(id) {
  return new Promise((ok) => {
    if (!document.getElementById(id)) { ok(); return; }
    const obs = new MutationObserver(() => { if (!document.getElementById(id)) { obs.disconnect(); ok(); } });
    obs.observe(document.body, { childList: true, subtree: true });
  });
}
async function chiediAllarmeOwner() {
  await quandoVisibile();
  // Ringraziamento e novità non tengono la coda fino alla chiusura: si aspetta che se ne vadano, mai sopra di loro.
  await filaAvvio;
  let r = null;
  try { r = await send({ type: MSG.WALLET_OWNER_ALARM_PENDING }); } catch (_) { r = null; }
  fineAllarmeOwner();
  const a = r && r.ok && r.alarm;
  if (!a || !window.SN_CONFIRM_UI?.confirm) return;
  const apri = await window.SN_CONFIRM_UI.confirm({
    title: a.title, text: a.text, okLabel: 'Apri Inviti e utenti', cancelLabel: 'Più tardi',
  });
  if (apri) send({ type: MSG.OPEN_URL, url: 'filo://manage/manage.html#utenti' });
}
async function chiediBenvenuto() {
  await quandoVisibile();
  try {
    const r = await send({ type: MSG.WALLET_NOTICE_PENDING, where: 'home', claim: true });
    if (r && r.ok && r.notice) await showInviteWelcome(r.notice);
  } catch (_) {}
}
function inCodaPopup(fn) {
  // Benvenuto, regalo e recap si raccontano nella home, non nella chat stretta accanto a una pagina (#2259).
  if (ACCANTO) return codaPopup;
  codaPopup = codaPopup.then(fn, fn);
  return codaPopup;
}

// Le segnalazioni di questa installazione risolte da quando non guardava.
async function chiediRisolte() {
  try {
    const res = await send({ type: MSG.GET_FEEDBACK_REWARDS });
    return res && res.ok && Array.isArray(res.rewards) ? res.rewards : [];
  } catch (_) { return []; }
}

// La fila dell'avvio: prima chi ha segnalato, poi le novità. Le risolte passano dalla rete: se tardano le novità non
// aspettano, e loro compaiono alla chiusura.
const ATTESA_RISOLTE_MS = 3000;
async function raccontaAvvio() {
  const risolte = chiediRisolte();
  const subito = await Promise.race([risolte, new Promise((ok) => setTimeout(() => ok(null), ATTESA_RISOLTE_MS))]);
  const ringrazia = (r) => { if (r.length) renderFeedbackRewards(r); fineRicompenseAvvio(); };
  if (subito) ringrazia(subito);
  (async () => {
    await finoAChiusura('thanksOverlay');
    await maybeShowUpdateRecap();
    await finoAChiusura('recapOverlay');
    if (!subito) ringrazia(await risolte);
    await finoAChiusura('thanksOverlay');
  })().catch(() => {}).finally(fineFilaAvvio);
}

// «Non mi convince»: la segnalazione figlia. Prima la strada della Bacheca, che rimette in lavorazione la cosa; dove non
// si può (niente accesso, già riaperta, senza rete) parte come una segnalazione qualunque, collegata alla madre.
async function mandaNonConvince(r, testo) {
  try {
    const b = await send({ type: MSG.BOARD_REOPEN, id: r.id, text: testo });
    if (b && b.ok) return { ok: true, partita: true };
  } catch (_) {}
  try {
    const f = await send({
      type: MSG.SUBMIT_FEEDBACK,
      payload: { text: `[Riapertura #${r.num || r.id}] ${testo}`, parentId: r.id, url: '', title: '' },
    });
    if (f && f.ok) return { ok: true, partita: !f.queued };
    return { ok: false, error: f && f.frase ? f.error : '' };
  } catch (_) { return { ok: false }; }
}

// Una segnalazione che ha scritto Filo per conto dell'utente non è un feedback da ringraziare: era una sua richiesta.
function titoloRisolte(rewards) {
  const una = rewards.length === 1;
  if (rewards.every((r) => r.daFilo)) return una ? avevaChiesto(rewards[0]) : 'Quello che avevi chiesto adesso si può';
  return una ? 'Grazie! Il tuo feedback è stato risolto' : 'Grazie! I tuoi feedback sono stati risolti';
}
function avevaChiesto(r) { return r.name ? `Avevi chiesto «${r.name}»: adesso si può` : 'Quello che avevi chiesto adesso si può'; }

// Una voce del riquadro: la segnalazione, cosa è cambiato, «Provalo» e «Non mi convince».
function voceRisolta(r, { sola, cambiata, finita }) {
  const item = document.createElement('div');
  item.className = 'dash-thanks-item';

  // Da sola e scritta da Filo, la sua frase è già il titolo del riquadro.
  const testata = !r.daFilo ? (r.name || 'Feedback risolto') : (sola ? '' : avevaChiesto(r));
  if (testata) {
    const name = document.createElement('div');
    name.className = 'dash-thanks-item-title';
    if (r.num && !r.daFilo) {
      const num = document.createElement('span');
      num.textContent = `#${r.num}`;
      num.title = r.name || '';
      name.append(num, ' ');
    }
    name.append(testata);
    item.appendChild(name);
  }

  const expl = document.createElement('div');
  expl.className = 'dash-thanks-item-body';
  expl.textContent = String(r.explanation || '').trim() || 'È stato sistemato: provalo e dicci com’è andata.';
  item.appendChild(expl);

  const tasto = (testo, classe, fai) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `dash-recap-btn ${classe}`;
    b.textContent = testo;
    b.addEventListener('click', fai);
    return b;
  };
  const azioni = document.createElement('div');
  azioni.className = 'dash-thanks-azioni';
  item.appendChild(azioni);

  const campo = document.createElement('textarea');
  campo.className = 'dash-thanks-campo';
  campo.rows = 3;
  campo.maxLength = 2000;
  campo.placeholder = 'Cosa non va?';
  campo.setAttribute('aria-label', 'Cosa non va?');
  const errore = document.createElement('div');
  errore.className = 'dash-thanks-errore';
  errore.setAttribute('role', 'alert');

  function riposo() {
    campo.remove();
    errore.remove();
    azioni.replaceChildren(tasto('Non mi convince', 'dash-thanks-no', scrivi));
    if (r.prova) {
      azioni.append(tasto('Provalo', 'dash-recap-done dash-thanks-prova', () => {
        send({ type: MSG.OPEN_URL, url: r.prova });
        item.remove();
        finita();
      }));
    }
    cambiata();
  }
  function scrivi() {
    errore.textContent = '';
    azioni.before(campo, errore);
    const annulla = tasto('Annulla', 'dash-thanks-no', riposo);
    const invia = tasto('Invia', 'dash-recap-done dash-thanks-invia', manda);
    azioni.replaceChildren(annulla, invia);
    cambiata();
    campo.focus();
    async function manda() {
      const testo = campo.value.trim();
      if (!testo) { errore.textContent = 'Scrivi cosa non va.'; campo.focus(); return; }
      errore.textContent = '';
      for (const x of [campo, annulla, invia]) x.disabled = true;
      invia.textContent = 'Invio…';
      const esito = await mandaNonConvince(r, testo);
      if (!esito.ok) {
        for (const x of [campo, annulla, invia]) x.disabled = false;
        invia.textContent = 'Invia';
        errore.textContent = esito.error || 'Non è partita. Riprova: il testo è ancora qui.';
        return;
      }
      campo.remove();
      errore.remove();
      azioni.remove();
      const madre = r.num ? `alla #${r.num}` : 'a questa';
      expl.setAttribute('role', 'status');
      expl.textContent = esito.partita ? `Inviata, collegata ${madre}.` : `Parte appena c’è rete, collegata ${madre}.`;
      cambiata();
    }
  }
  campo.addEventListener('input', () => { errore.textContent = ''; });
  campo.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    azioni.querySelector('.dash-thanks-invia')?.click();
  });
  riposo();

  item.apriMenu = (x, y) => self.SN_DASH_CARTE?.apriMenu?.(x, y, [
    {
      etichetta: 'Apri la segnalazione',
      fai: () => send({
        type: MSG.OPEN_URL,
        url: `filo://board/board.html#${/^\d+$/.test(r.num || '') ? `segnalazione=${r.num}` : 'segnalazioni'}`,
      }),
    },
    {
      etichetta: 'Copia',
      fai: () => navigator.clipboard.writeText([
        r.daFilo ? avevaChiesto(r) : `${r.num ? `#${r.num} ` : ''}${r.name || ''}`.trim(), expl.textContent,
      ].filter(Boolean).join('\n')).catch(() => {}),
    },
  ]);
  return item;
}

function renderFeedbackRewards(rewards) {
  const overlay = document.createElement('div');
  overlay.className = 'dash-recap-overlay dash-thanks-overlay';
  overlay.id = 'thanksOverlay';
  const box = document.createElement('div');
  box.className = 'dash-recap-box dash-thanks-box';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'Feedback risolto');
  overlay.appendChild(box);

  let settled = false;
  function close() {
    if (settled) return;
    settled = true;
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
  }
  // Esc e il clic fuori scappano di mano: con un testo scritto a metà non chiudono, lo fa la X.
  function chiudiSeVuoto() {
    const scritto = [...overlay.querySelectorAll('.dash-thanks-campo')].find((c) => c.value.trim());
    if (scritto) scritto.focus();
    else close();
  }
  // Il menu del tasto destro sta in uno strato fuori da questo documento, e a questo punto può averlo già chiuso lui.
  const presoDalMenu = (e) => e.defaultPrevented || !!self.SN_MENU?.isOpen?.() || !!document.querySelector('.dash-menu');
  function onKey(e) {
    if (e.key !== 'Escape' || presoDalMenu(e)) return;
    e.preventDefault();
    e.stopPropagation();
    chiudiSeVuoto();
  }
  document.addEventListener('keydown', onKey, true);
  overlay.addEventListener('mousedown', (e) => {
    if (e.target !== overlay || presoDalMenu(e)) return;
    e.preventDefault();
    chiudiSeVuoto();
  });

  const header = document.createElement('div');
  header.className = 'dash-recap-header';
  const title = document.createElement('div');
  title.className = 'dash-recap-title';
  title.textContent = titoloRisolte(rewards);
  header.appendChild(title);
  box.appendChild(header);

  box.appendChild(crocettaDelRiquadro(close));

  const bodyEl = document.createElement('div');
  bodyEl.className = 'dash-recap-body dash-thanks-body';
  box.appendChild(bodyEl);

  const footer = document.createElement('div');
  footer.className = 'dash-recap-footer';
  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'dash-recap-btn dash-recap-done';
  doneBtn.textContent = 'Fatto';
  doneBtn.addEventListener('click', close);
  footer.append(doneBtn);

  // Un tasto pieno per volta: dove c'è «Provalo» o «Invia» il congedo è la X.
  const cambiata = () => { footer.hidden = !!bodyEl.querySelector('.dash-recap-done'); };
  const finita = () => { if (bodyEl.children.length) cambiata(); else close(); };
  for (const r of rewards) bodyEl.appendChild(voceRisolta(r, { sola: rewards.length === 1, cambiata, finita }));
  cambiata();
  box.appendChild(footer);

  box.addEventListener('contextmenu', (e) => {
    if (e.target.closest('textarea')) return;
    const item = e.target.closest('.dash-thanks-item') || (bodyEl.children.length === 1 ? bodyEl.firstElementChild : null);
    if (!item) return;
    e.preventDefault();
    e.stopPropagation();
    item.apriMenu(e.clientX, e.clientY);
  });

  document.body.appendChild(overlay);
  (footer.hidden ? bodyEl.querySelector('.dash-recap-done') : doneBtn).focus();
}

// Aperta dal tasto destro sull'avviso di un sito pericoloso (#813.5): la domanda su quel sito parte da sola, il falso
// allarme apre «Invia feedback» già scritto. Durante l'intervista di benvenuto la domanda resta scritta e la manda l'utente.
async function richiestaDellAvviso(inAccoglienza) {
  const r = await send({ type: MSG.CASA_RICHIESTA });
  const q = r && r.ok && r.richiesta;
  if (!q || typeof q.testo !== 'string' || !q.testo) return;
  if (q.tipo === 'segnala') {
    const fine = Date.now() + 5000;
    while (!self.SN_FEEDBACK_UI && Date.now() < fine) await new Promise((ok) => setTimeout(ok, 50));
    self.SN_FEEDBACK_UI?.open({ testo: q.testo });
  } else if (q.tipo === 'chiedi') {
    // Porta l'indirizzo scelto dal sito: è testo di altri, come un incollato (#1840).
    if (!inAccoglienza) { if (!sending) { testoDaFuori = true; submitMessage(q.testo); } return; }
    inputEl.value = q.testo;
    testoDaFuori = true;
    autoGrowInput();
    inputEl.focus();
  }
}

// La home pronta (#1128) arriva davanti con quello che gli annunci le hanno portato: rilegge solo ciò che una home
// nuova chiede aprendosi e che nessun annuncio porta.
function allaComparsa() {
  richiestaDellAvviso(Accoglienza.isActive()).catch(() => {});
  if (Accoglienza.isActive()) Accoglienza.riprendiAllaComparsa().catch(() => {});
  else {
    aggiornaDashboardInSilenzio().catch(() => {});
    // Arrivata davanti è una home che si apre: l'ultimo messaggio in cima (#1487).
    Coda.allinea({ daAltrove: true }).catch(() => {}).then(() => Coda.daCapo());
  }
}
