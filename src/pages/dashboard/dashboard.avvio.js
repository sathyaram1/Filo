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
// Popup all'avvio dopo un update: il main (che ha sia app.getVersion() sia le
// note curate in src/shared/patchNotes.js) calcola quali versioni l'utente ha
// saltato dall'ultima volta. Se ce ne sono, mostriamo un recap con le novità
// in alto, le correzioni in basso e un pulsante per condividerlo/copiarlo.
// Ritorna true se ha mostrato il popup (e chiamerà onClose alla chiusura),
// false altrimenti — così l'avvio può incatenare il ringraziamento feedback
// (C5) DOPO il recap, senza sovrapporre due popup.
async function maybeShowUpdateRecap(onClose) {
  let recap;
  try { recap = await send({ type: MSG.GET_UPDATE_RECAP }); } catch (_) { return false; }
  if (!recap || !recap.ok) return false;
  // Nessuna versione vista prima (primo avvio) o nessuna nota da mostrare → niente popup.
  if (!recap.lastSeen || !Array.isArray(recap.notes) || !recap.notes.length) return false;
  renderUpdateRecap(recap, onClose);
  return true;
}

function buildRecapText({ lastSeen, current, features, fixes }) {
  const lines = [`Filo ${lastSeen} → ${current}`];
  if (features.length) { lines.push('', 'Novità:'); for (const f of features) lines.push(`• ${f}`); }
  if (fixes.length) { lines.push('', 'Correzioni:'); for (const f of fixes) lines.push(`• ${f}`); }
  return lines.join('\n');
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

function renderUpdateRecap({ lastSeen, current, notes }, onClose) {
  // notes è già ordinato dalla più recente: novità in un blocco, correzioni nell'altro.
  const features = [];
  const fixes = [];
  for (const n of notes) {
    for (const f of (n.features || [])) features.push(f);
    for (const f of (n.fixes || [])) fixes.push(f);
  }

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
    if (typeof onClose === 'function') { try { onClose(); } catch (_) {} }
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
  title.textContent = 'Filo si è aggiornato';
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

  function section(label, items, kind) {
    if (!items.length) return;
    const sec = document.createElement('div');
    sec.className = `dash-recap-section dash-recap-${kind}`;
    sec.dataset.kind = kind;
    const h = document.createElement('div');
    h.className = 'dash-recap-section-title';
    h.textContent = label;
    sec.appendChild(h);
    const ul = document.createElement('ul');
    ul.className = 'dash-recap-list';
    for (const it of items) {
      const li = document.createElement('li');
      li.textContent = it;
      ul.appendChild(li);
    }
    sec.appendChild(ul);
    bodyEl.appendChild(sec);
  }
  // Novità in alto, correzioni in basso (come da spec).
  section('Novità', features, 'features');
  section('Correzioni', fixes, 'fixes');

  const footer = document.createElement('div');
  footer.className = 'dash-recap-footer';
  const shareBtn = document.createElement('button');
  shareBtn.type = 'button';
  shareBtn.className = 'dash-recap-btn dash-recap-share';
  shareBtn.id = 'recapShare';
  const shareIcon = self.SN_ICONS?.share?.(15) || '';
  shareBtn.innerHTML = `${shareIcon}<span>Condividi</span>`;
  shareBtn.addEventListener('click', () => shareRecap(shareBtn, { lastSeen, current, features, fixes }));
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

// ===== Ringraziamento feedback risolto (C5) =====
// All'avvio chiediamo al main se qualche feedback INVIATO DA QUESTO UTENTE è
// passato a "risolto" da quando non guardava. Per ognuno il main ha già
// accreditato la ricompensa per priorità (50/100/200/300, una volta sola) e
// ci ritorna il testo da mostrare. Qui ringraziamo, spieghiamo cosa è cambiato
// (testo non tecnico preso dalle note) e animiamo i crediti verso il profilo.
// Sei appena entrato con un invito (#651): il collegamento aperto da fuori,
// o il primo avvio dopo aver scaricato Filo dalla pagina dell'invito. I
// crediti arrivano senza che tu chieda niente, e mentre guardi la home: il
// main spinge l'avviso appena il riscatto è andato, e la home lo racconta
// una volta sola (il segno «già visto» lo tiene il main).
async function showInviteWelcome(n) {
  if (!n || !n.text || !window.SN_CONFIRM_UI?.notify) return false;
  const entrato = n.kind === 'entry';
  await window.SN_CONFIRM_UI.notify({
    title: entrato ? 'Ti do il benvenuto in Filo' : 'Il tuo invito',
    text: entrato
      ? (n.invitesLocked === 'need_google'
        ? `${n.text} Li trovi nella pagina Crediti, dove colleghi Google per avere anche inviti da dare.`
        : (n.invitesLocked
          ? `${n.text} Li trovi nella pagina Crediti.`
          : `${n.text} Li trovi nella pagina Crediti, insieme ai tuoi inviti da dare.`))
      : n.text,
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
  // Recap e ringraziamento non tengono la coda fino alla chiusura: si aspetta che se ne vadano, mai sopra di loro.
  await ricompenseAvvio;
  await finoAChiusura('recapOverlay');
  await finoAChiusura('thanksOverlay');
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
  codaPopup = codaPopup.then(fn, fn);
  return codaPopup;
}

async function maybeShowFeedbackRewards() {
  try {
    let res;
    try { res = await send({ type: MSG.GET_FEEDBACK_REWARDS }); } catch (_) { return; }
    if (!res || !res.ok || !Array.isArray(res.rewards) || !res.rewards.length) return;
    renderFeedbackRewards(res.rewards, res.totalCredits || 0);
  } finally { fineRicompenseAvvio(); }
}

// Anima alcune "monete credito" dorate dal centro dello schermo verso l'icona
// profilo in alto a destra. Decorativa, best-effort, rispetta prefers-reduced-motion.
function flyCreditsToAccount(amount) {
  try {
    const reduce = !!(window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    // Token `motion`: moltiplica le durate; a 0 il volo non parte, come col movimento ridotto del sistema.
    const k = self.SN_THEME_TOKENS ? self.SN_THEME_TOKENS.motionFactor(document) : 1;
    if (reduce || !k) return;
    const n = Math.max(1, Math.round(Number(amount) || 0));
    // Il profilo nel «+» chiuso non si vede: i crediti volano lì.
    const visibile = (n) => { const r = n && n.isConnected ? n.getBoundingClientRect() : null; return r && r.width ? r : null; };
    const target = visibile(accountCtrlBtn) || visibile($('altroPiu'));
    const tx = target ? target.left + target.width / 2 : Math.max(24, window.innerWidth - 26);
    const ty = target ? target.top + target.height / 2 : 26;
    const ox = window.innerWidth / 2;
    const oy = window.innerHeight / 2;
    const GOLD = '#e0a93f';

    const layer = document.createElement('div');
    layer.className = 'dash-credit-fly';
    layer.setAttribute('aria-hidden', 'true');
    Object.assign(layer.style, {
      position: 'fixed', inset: '0', zIndex: '2147483647',
      pointerEvents: 'none', overflow: 'hidden',
    });
    document.body.appendChild(layer);
    // Bersaglio e partenza sono punti della finestra; col testo ingrandito i px delle monete valgono z volte tanto.
    const z = Number(layer.currentCSSZoom) > 0 ? Number(layer.currentCSSZoom) : 1;

    const coinSvg = (self.SN_ICONS?.credits?.(22)) || '●';
    const count = Math.min(9, Math.max(5, Math.round(n / 40) + 4));
    let maxEnd = 1000 * k;
    for (let i = 0; i < count; i++) {
      const c = document.createElement('div');
      c.innerHTML = coinSvg;
      Object.assign(c.style, {
        position: 'fixed', left: '0', top: '0', width: '22px', height: '22px',
        color: GOLD, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.4))',
        willChange: 'transform, opacity',
      });
      layer.appendChild(c);
      const sx = ox + (Math.random() - 0.5) * 120;
      const sy = oy + (Math.random() - 0.5) * 80;
      const mx = (sx + tx) / 2 + (Math.random() - 0.5) * 80;
      const my = Math.min(sy, ty) - 50 - Math.random() * 50;
      const delay = i * 45 * k;
      const dur = (700 + i * 50 + Math.random() * 140) * k;
      maxEnd = Math.max(maxEnd, delay + dur);
      try {
        c.animate([
          { transform: `translate(${sx / z}px,${sy / z}px) scale(.6)`, opacity: 0 },
          { transform: `translate(${mx / z}px,${my / z}px) scale(1.05)`, opacity: 1, offset: 0.5 },
          { transform: `translate(${tx / z}px,${ty / z}px) scale(.45)`, opacity: 0 },
        ], { duration: dur, delay, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
      } catch (_) {}
    }
    setTimeout(() => { try { layer.remove(); } catch (_) {} }, maxEnd + 200);
  } catch (_) {}
}

function renderFeedbackRewards(rewards, totalCredits) {
  const overlay = document.createElement('div');
  overlay.className = 'dash-recap-overlay dash-thanks-overlay';
  overlay.id = 'thanksOverlay';
  const box = document.createElement('div');
  box.className = 'dash-recap-box dash-thanks-box';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  const nessunaRisolta = rewards.every((r) => r.status === 'closed');
  box.setAttribute('aria-label', nessunaRisolta ? 'Feedback chiuso' : 'Feedback risolto');
  overlay.appendChild(box);

  let settled = false;
  function close() {
    if (settled) return;
    settled = true;
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  }
  document.addEventListener('keydown', onKey, true);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });

  const header = document.createElement('div');
  header.className = 'dash-recap-header dash-thanks-header';
  const title = document.createElement('div');
  title.className = 'dash-recap-title';
  // Una segnalazione archiviata o doppia è chiusa, non risolta (#816).
  const tuttiRisolti = rewards.every((r) => r.status !== 'closed');
  title.textContent = rewards.length > 1
    ? (tuttiRisolti ? 'Grazie! I tuoi feedback sono stati risolti' : 'Grazie! I tuoi feedback sono stati chiusi')
    : (tuttiRisolti ? 'Grazie! Il tuo feedback è stato risolto' : 'Grazie! Il tuo feedback è stato chiuso');
  header.appendChild(title);
  if (totalCredits > 0) {
    const badge = document.createElement('div');
    badge.className = 'dash-thanks-total';
    const coin = self.SN_ICONS?.credits?.(18) || '';
    badge.innerHTML = `${coin}<span>+${totalCredits} crediti</span>`;
    header.appendChild(badge);
  }
  box.appendChild(header);

  box.appendChild(crocettaDelRiquadro(close));

  const bodyEl = document.createElement('div');
  bodyEl.className = 'dash-recap-body dash-thanks-body';
  box.appendChild(bodyEl);

  for (const r of rewards) {
    const item = document.createElement('div');
    item.className = 'dash-thanks-item';

    const head = document.createElement('div');
    head.className = 'dash-thanks-item-head';
    const name = document.createElement('div');
    name.className = 'dash-thanks-item-title';
    const numTxt = r.num ? `#${r.num} ` : '';
    name.textContent = `${numTxt}${r.name || 'Feedback risolto'}`;
    head.appendChild(name);
    if (Number(r.credits) > 0) {
      const cr = document.createElement('div');
      cr.className = 'dash-thanks-item-credits';
      const coin = self.SN_ICONS?.credits?.(14) || '';
      cr.innerHTML = `${coin}<span>+${r.credits}</span>`;
      head.appendChild(cr);
    }
    item.appendChild(head);

    const expl = document.createElement('div');
    expl.className = 'dash-thanks-item-body';
    expl.textContent = (r.explanation && String(r.explanation).trim())
      || (r.status === 'closed' ? 'L’abbiamo chiuso senza modifiche.' : 'È stato sistemato: provalo e dicci com’è andata.');
    item.appendChild(expl);

    bodyEl.appendChild(item);
  }

  const footer = document.createElement('div');
  footer.className = 'dash-recap-footer';
  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'dash-recap-btn dash-recap-done';
  // Archiviate e doppioni soltanto: il congedo non festeggia.
  doneBtn.textContent = nessunaRisolta ? 'Va bene' : 'Fantastico!';
  doneBtn.addEventListener('click', close);
  footer.append(doneBtn);
  box.appendChild(footer);

  document.body.appendChild(overlay);
  doneBtn.focus();
  // Anima i crediti verso il profilo dopo un attimo (il box è già su schermo).
  // Senza una cifra non vola niente: nessun credito è arrivato.
  if (totalCredits > 0) setTimeout(() => flyCreditsToAccount(totalCredits), 250);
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
