// Come si entra in Filo (#598, #651, #3148): il posto chiesto da solo senza invito, la lista d'attesa e il suo ricontrollo,
// il codice dell'owner (salta-fila) da campo, chat, link e primo avvio, e l'avviso che racconta l'esito.
// Decisioni e frasi: SN_INGRESSO_LIBERO; regole in tests/unit/ingressoLibero.test.mjs e tests/limite-ingresso-libero.spec.mjs.

const walletStore = require('../auth/wallet-store');
const Disco = require('../shim/storage');

module.exports = function creaIngresso({ on, ctx, callable, filoOnly, readState, rinfrescaHome, erroreChiamata, identityProblem }) {
  const { MSG, broadcastToFiloPages } = ctx;
  const W = globalThis.SN_WALLET;
  const I = globalThis.SN_INGRESSO_LIBERO;
  const misura = (...a) => { try { require('./contatoriServizio').misura(...a); } catch (_) {} };
  const getRaw = async (k, d) => { try { return await globalThis.SN_STORAGE.getRaw(k, d); } catch (_) { return d; } };
  const setRaw = async (k, v) => { try { await globalThis.SN_STORAGE.setRaw(k, v); } catch (_) {} };
  const cambiato = () => { try { broadcastToFiloPages({ type: MSG.USO_CAMBIATO }); } catch (_) {} };

  // Nelle prove l'app non chiede posti al server vero: solo chi finge il server accende l'ingresso libero.
  const attivo = () => process.env.NODE_ENV !== 'test' || process.env.FILO_TEST_INGRESSO_LIBERO === '1';

  // ── Il posto: { stato: 'ok'|'attesa'|'prepara'|'fermo', posizione?, motivo?, riapreIl?, detta?, ritorno?, errore? } ──
  // 'fermo' (la chiave l'ha spenta chi gestisce Filo) convive con la chiave: riaccesa, la stessa chiave risponde.
  const POSTO_KEY = 'walletPosto';
  let posto = null;
  const caricamento = getRaw(POSTO_KEY, null).then((p) => { if (!posto && p && p.stato) posto = p; });
  async function salvaPosto(p) {
    posto = { ...p, at: new Date().toISOString() };
    await Disco.runNormale(() => setRaw(POSTO_KEY, posto));
    try { globalThis.SN_LIMITE_MAIN?.aggiorna(); } catch (_) {}
  }
  function postoAdesso() {
    if (posto && posto.stato === 'fermo') return posto;
    if (walletStore.personalKey()) return { stato: 'ok' };
    return posto && posto.stato !== 'ok' ? posto : { stato: 'prepara' };
  }
  // Perché Filo non risponde senza chiave, per la chat e la home: in lista, o l'accesso non è ancora pronto.
  function fraseSenzaChiave() {
    return I.fraseSenzaChiave(postoAdesso());
  }

  // ── L'avviso dell'esito (#651) ────────────────────────────────────────────
  // Si scrive su disco e lo prende UNA home (e la pagina dell'uso): una spinta al primo avvio non trova nessuno in
  // ascolto, quindi chi apre lo chiede anche (WALLET_NOTICE_PENDING). Una lettura e scrittura alla volta (#664).
  // `kind`: 'entry' (invito riscattato), 'attesa' (in lista), 'posto' (il posto è arrivato), 'already_in', 'failed'.
  const NOTICE_KEY = 'walletNotice';
  const NOTICE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  let filaAvviso = Promise.resolve();
  function inFilaAvviso(fn) {
    const turno = filaAvviso.then(fn);
    filaAvviso = turno.catch(() => {});
    return turno;
  }
  async function setNotice(kind, text) {
    const rec = { kind, text: String(text || ''), at: new Date().toISOString(), seenHome: false, seenCredits: false };
    await inFilaAvviso(() => Disco.runNormale(() => setRaw(NOTICE_KEY, rec)));
    try { broadcastToFiloPages({ type: MSG.USO_CAMBIATO, walletNotice: { kind: rec.kind, text: rec.text } }); } catch (_) {}
    return rec;
  }
  // Sparisce quando l'hanno visto tutte e due le superfici, e comunque dopo una settimana.
  async function readNotice() {
    const r = await getRaw(NOTICE_KEY, null);
    if (!r || !r.text) return null;
    const at = Date.parse(String(r.at || ''));
    if (!Number.isFinite(at) || Date.now() - at > NOTICE_TTL_MS || (r.seenHome && r.seenCredits)) {
      await setRaw(NOTICE_KEY, null);
      return null;
    }
    return r;
  }
  async function segnaVisto(where) {
    const r = await getRaw(NOTICE_KEY, null);
    if (!r) return;
    if (where === 'home') r.seenHome = true;
    else r.seenCredits = true;
    await setRaw(NOTICE_KEY, r.seenHome && r.seenCredits ? null : r);
  }
  // `claim`: chi chiede lo prende, e alla domanda dopo (anche da un'altra home) non c'è più.
  on(MSG.WALLET_NOTICE_PENDING, filoOnly(async (msg) => {
    const where = String((msg && msg.where) || '');
    if (where !== 'home' && where !== 'credits') return { ok: false, error: 'bad_where' };
    const notice = await inFilaAvviso(async () => {
      const r = await readNotice();
      const visto = where === 'home' ? r && r.seenHome : r && r.seenCredits;
      if (!r || visto) return null;
      if (msg && msg.claim) await segnaVisto(where);
      return { kind: r.kind, text: r.text };
    });
    return { ok: true, notice };
  }));
  on(MSG.WALLET_NOTICE_SEEN, filoOnly(async (msg) => {
    const where = String((msg && msg.where) || '');
    if (where !== 'home' && where !== 'credits') return { ok: false, error: 'bad_where' };
    await inFilaAvviso(() => segnaVisto(where));
    return { ok: true };
  }));

  // ── Entrare ───────────────────────────────────────────────────────────────
  // La chiave arriva una volta: da qui Filo risponde, la home si rifà e la settimana si legge.
  async function entra(r) {
    walletStore.save({ key: r.key, pseudonym: r.pseudonym, redeemedAt: new Date().toISOString() });
    fermaRicontrollo();
    await salvaPosto({ stato: 'ok' });
    cambiato();
    rinfrescaHome();
    try { globalThis.SN_LIMITE_MAIN?.leggi({ forza: true }).catch(() => {}); } catch (_) {}
  }

  async function segnaAttesa(d) {
    const prima = posto && posto.stato === 'attesa' ? posto : null;
    const ritorno = d.ritorno === true || Boolean(prima && prima.ritorno);
    await salvaPosto({ stato: 'attesa', posizione: d.posizione, motivo: d.motivo, riapreIl: d.riapreIl, detta: true, ...(ritorno ? { ritorno } : {}) });
    // Una volta sola per tutta l'attesa: la posizione che scende non si ridice.
    if (!(prima && prima.detta)) await setNotice('attesa', I.fraseAttesa(d.posizione, { ritorno }));
    programma(d.ricontrollaTra);
    // La home si ridisegna solo se la frase cambia, non a ogni ricontrollo.
    if (!prima || prima.posizione !== d.posizione || prima.motivo !== d.motivo) {
      cambiato();
      rinfrescaHome();
    }
  }

  async function segnaFermo() {
    fermaRicontrollo();
    if (posto && posto.stato === 'fermo') return;
    await salvaPosto({ stato: 'fermo' });
    cambiato();
    rinfrescaHome();
  }

  // ── La chiave personale rifiutata da OpenRouter (#3460) ────────────────────
  // Chi torna dopo una pausa trova la chiave spenta e il posto liberato: lo si richiede subito, e la chiamata rifiutata
  // riparte con la chiave nuova. → { key } | { frase } (perché Filo non può rispondere) | null (l'ingresso è spento).
  // Le chiamate insieme fanno una richiesta sola, e una risposta del server vale un minuto; un guasto non si ricorda.
  const RIFIUTO_VALE_MS = 60 * 1000;
  let rifiuto = null; // { key, at, esito }
  let rifiutoInVolo = null;
  async function chiaveRifiutata(key) {
    let insieme = null;
    if (rifiutoInVolo) { try { insieme = await rifiutoInVolo; } catch (_) {} }
    const adesso = walletStore.personalKey();
    if (insieme && key === adesso) return insieme;
    if (key !== adesso) {
      // Una chiamata partita con la chiave di prima, mentre un'altra la cambiava.
      if (!rifiuto || rifiuto.key !== key) return null;
      return adesso ? { key: adesso } : { frase: fraseSenzaChiave() };
    }
    if (!key) return null;
    if (rifiuto && rifiuto.key === key && Date.now() - rifiuto.at < RIFIUTO_VALE_MS) return rifiuto.esito;
    if (!rifiutoInVolo) {
      rifiutoInVolo = rinnova().then((esito) => { rifiuto = esito && esito.guasto ? null : { key, at: Date.now(), esito }; return esito; })
        .finally(() => { rifiutoInVolo = null; });
    }
    return rifiutoInVolo;
  }
  async function rinnova() {
    await caricamento;
    if (!attivo()) return null;
    const guasto = (riprovaIl) => ({ frase: I.fraseNonAdesso(riprovaIl), guasto: true });
    let s = null;
    try { s = await callable('walletState'); } catch (_) { return guasto(); }
    try { globalThis.SN_LIMITE_MAIN?.dalServer(s); } catch (_) {}
    let d = I.dopoRifiuto(s);
    if (d.azione === 'riscatta') d = await chiediPosto();
    if (d.azione === 'ritira') d = await chiediChiave();
    if (d.azione === 'salva') { await entra(d.r); return { key: d.r.key }; }
    if (d.azione === 'attesa') {
      walletStore.metteDaParte();
      await segnaAttesa({ ...d, ritorno: true });
      return { frase: fraseSenzaChiave() };
    }
    if (d.azione === 'fermo') { await segnaFermo(); return { frase: I.FRASE_FERMO }; }
    return guasto(d.riprovaIl);
  }
  // OpenRouter accetta di nuovo la chiave: chi l'aveva spenta l'ha riaccesa.
  async function chiaveAccettata() {
    if (!posto || posto.stato !== 'fermo') return;
    rifiuto = null;
    await salvaPosto({ stato: 'ok' });
    cambiato();
    rinfrescaHome();
  }

  // ── Il codice (salta-fila): { code } → { ok, status, message, state? } ────
  // `code` è quello che l'utente ha incollato: il codice nudo, la riga intera o il link. Un saluto di otto lettere
  // davanti al codice (#664) non lo nasconde: a «non esiste» si prova il blocco dopo. Lettura lineare: gira nel main.
  async function doRedeem(rawCode) {
    const out = await riscatta(rawCode);
    misura('invito', (out && out.status) || 'internal');
    return out;
  }
  async function riscatta(rawCode) {
    const codes = W.codesFromInput(rawCode || '');
    if (!codes.length) return { ok: false, status: 'bad_code', message: W.redeemMessage('bad_code') };
    const idErr = await identityProblem();
    if (idErr) return { ok: false, status: 'no_identity', message: idErr };
    const daProvare = codes.slice(0, W.CODE_TRIES);
    let r = null;
    for (const code of daProvare) {
      try { r = await callable('walletRedeem', { code }); } catch (e) { return erroreChiamata(e); }
      if (!r || r.status !== 'invalid_code') break;
    }
    const status = (r && r.status) || 'internal';
    if (status === 'invalid_code' && codes.length > daProvare.length) {
      return { ok: false, status, message: W.tooManyCodesMessage(codes.length, daProvare.length) };
    }
    if (status === 'attesa') {
      const d = I.dopoRiscatto(r);
      await segnaAttesa(d);
      return { ok: false, status, message: fraseSenzaChiave() };
    }
    if (status === 'disabled') {
      await segnaFermo();
      return { ok: false, status, message: I.FRASE_FERMO };
    }
    if (status !== 'ok') return { ok: false, status, message: W.redeemMessage(status, r) };
    await entra(r);
    return { ok: true, status, message: W.redeemOkMessage(), state: await readState() };
  }
  on(MSG.WALLET_REDEEM, filoOnly(async (msg) => doRedeem((msg && msg.code) || '')));

  // ── L'invito che arriva da fuori (#651) ───────────────────────────────────
  // Il primo avvio dopo aver scaricato Filo dalla pagina del link (`walletPendingInvite`: il server ha segnato
  // l'apertura per un'ora), e `filo://invito/<codice>` per chi Filo ce l'ha già. Senza { since, done } un server muto
  // al primo avvio costerebbe l'invito: si richiede a ogni avvio per un giorno.
  const PENDING_KEY = 'walletPendingInvite';
  const PENDING_WINDOW_MS = 24 * 60 * 60 * 1000;
  async function markPending(patch) {
    const cur = await getRaw(PENDING_KEY, null);
    const rec = { since: (cur && cur.since) || new Date().toISOString(), done: false, ...(cur || {}), ...patch };
    await setRaw(PENDING_KEY, rec);
    return rec;
  }
  async function tryPendingInvite() {
    if (walletStore.personalKey()) return null;
    const mark = await getRaw(PENDING_KEY, null);
    if (mark && mark.done) return null;
    const since = mark && mark.since ? Date.parse(String(mark.since)) : NaN;
    if (Number.isFinite(since) && Date.now() - since > PENDING_WINDOW_MS) {
      await markPending({ done: true });
      return null;
    }
    await markPending({});
    let r = null;
    try { r = await callable('walletPendingInvite'); } catch (e) {
      console.info('[wallet] invito in attesa: il server non risponde, riprovo al prossimo avvio');
      return null;
    }
    if (!r || r.status !== 'ok' || !r.code) return null;
    const out = await doRedeem(r.code);
    if (out && out.ok) {
      await markPending({ done: true });
      await setNotice('entry', W.entryNoticeText());
    } else if (out && out.status === 'network_cap') {
      await setNotice('failed', out.message);
    }
    return out;
  }

  // Un doppio clic sul pulsante dell'invito porta qui due volte (#664): il secondo aspetta il primo.
  let invitoInCorso = null;
  function redeemFromInvite(code) {
    if (!invitoInCorso) invitoInCorso = riscattaInvito(code).finally(() => { invitoInCorso = null; });
    return invitoInCorso;
  }
  async function riscattaInvito(code) {
    if (walletStore.personalKey()) {
      const rec = await setNotice('already_in', 'Filo è già attivo su questo computer: questo invito puoi darlo a qualcun altro.');
      misura('invito', 'already_in');
      return { ok: false, status: 'already_in', message: rec.text };
    }
    const out = await doRedeem(code);
    if (out && out.ok) {
      await markPending({ done: true });
      await setNotice('entry', W.entryNoticeText());
    } else if (out && out.status !== 'attesa') {
      await setNotice('failed', (out && out.message) || W.redeemMessage('internal'));
    }
    return out;
  }

  // Stessa strada per il collegamento arrivato da fuori (main.js) e per quello cliccato dentro Filo (#664): si riscatta e
  // si apre la pagina dell'uso, dove l'esito si legge.
  function portaDentroInvito(code, win) {
    // Il posto è dell'installazione: da una finestra incognito si scrive sul disco lo stesso.
    Disco.runNormale(() => redeemFromInvite(code)).catch(() => {});
    // Una finestra appena nata riapre ancora le sue schede: la pagina dopo, o finisce dietro (#2191).
    let pronta;
    try { pronta = require('../window').quandoPronta(win); } catch (_) { pronta = Promise.resolve(win ? {} : null); }
    Promise.resolve(pronta).then((ok) => {
      if (!ok || !win || win.isDestroyed()) return;
      try { win._filoTabs?.openTab('filo://credits/credits.html', { activate: true }); } catch (_) {}
    }).catch(() => {});
  }
  // Anche dalle pagine web: lo manda il mondo isolato del preload, e solo su un gesto vero dell'utente.
  on(MSG.WALLET_INVITE_OPEN, async (msg, sender) => {
    const link = String((msg && msg.link) || '');
    const code = W.inviteCodeFromLink(link);
    if (!code && !W.isInviteDeepLink(link)) return { ok: false, error: 'not_invite' };
    portaDentroInvito(code, ctx.winOf(sender));
    return { ok: true };
  });

  // ── Il posto chiesto da solo (§ 4.1) ──────────────────────────────────────
  // Un passo alla volta: senza posto chiede walletRedeem {}; in lista rilegge walletState e, al posto arrivato, ritira
  // la chiave. Un errore si riprova più tardi (SN_INGRESSO_LIBERO.ritentaTra), mai a ogni chiamata.
  let tentativi = 0;
  let timer = null;
  let inCorso = null;
  function programma(ms) {
    if (timer) clearTimeout(timer);
    const tetto = Number(process.env.FILO_TEST_RICONTROLLO_MS) || 0;
    const tra = process.env.NODE_ENV === 'test' && tetto > 0 ? Math.min(ms, tetto) : ms;
    timer = setTimeout(() => { timer = null; ricontrolla().catch(() => {}); }, Math.max(1000, tra));
    timer.unref?.();
  }
  function fermaRicontrollo() {
    if (timer) clearTimeout(timer);
    timer = null;
    tentativi = 0;
  }
  function ricontrolla() {
    if (!inCorso) inCorso = passo().finally(() => { inCorso = null; });
    return inCorso;
  }
  async function passo() {
    await caricamento;
    if (!attivo()) return 'spento';
    if (walletStore.personalKey()) {
      fermaRicontrollo();
      if (!posto || !['ok', 'fermo'].includes(posto.stato)) await salvaPosto({ stato: 'ok' });
      return 'ok';
    }
    let d = { azione: 'riscatta' };
    if (posto && posto.stato === 'attesa') {
      let s = null;
      try { s = await callable('walletState'); } catch (e) { return ritenta('rete'); }
      try { globalThis.SN_LIMITE_MAIN?.dalServer(s); } catch (_) {}
      d = I.dopoStato(s, { tentativi });
    }
    if (d.azione === 'riscatta') d = await chiediPosto();
    return esegui(d);
  }
  async function chiediPosto() {
    let r = null;
    try { r = await callable('walletRedeem', {}); } catch (e) {
      return { azione: 'ritenta', ricontrollaTra: I.ritentaTra(tentativi), errore: 'rete' };
    }
    return { ...I.dopoRiscatto(r, { tentativi }), r };
  }
  async function esegui(d) {
    const eraInAttesa = Boolean(posto && posto.stato === 'attesa');
    if (d.azione === 'ritira') d = await chiediChiave();
    if (d.azione === 'salva') {
      await entra(d.r);
      if (eraInAttesa) await setNotice('posto', I.FRASE_POSTO);
      return 'ok';
    }
    if (d.azione === 'attesa') { tentativi = 0; await segnaAttesa(d); return 'attesa'; }
    if (d.azione === 'fermo') { await segnaFermo(); return 'fermo'; }
    return ritenta(d.errore, d.ricontrollaTra);
  }
  async function ritenta(errore, ms) {
    const tra = ms || I.ritentaTra(tentativi);
    tentativi += 1;
    if (!posto || posto.stato !== 'attesa') await salvaPosto({ stato: 'prepara', errore: String(errore || '') });
    programma(tra);
    return 'ritenta';
  }
  // Il server ha già dato una chiave a questa installazione, ma qui non c'è o è quella di prima, spenta: se ne chiede una
  // nuova, al più una al giorno. → { azione: 'salva'|'fermo'|'ritenta', … } come le altre risposte del server.
  const RITIRO_KEY = 'walletPostoRitiro';
  async function chiediChiave() {
    const nonPrima = (Number(await getRaw(RITIRO_KEY, 0)) || 0) + I.RITIRA_OGNI_MS;
    const ora = Date.now();
    if (nonPrima > ora) return { azione: 'ritenta', errore: 'ritiro', ricontrollaTra: nonPrima - ora, riprovaIl: nonPrima };
    let r = null;
    try { r = await callable('walletReissue', {}); } catch (e) { return { azione: 'ritenta', errore: 'rete' }; }
    const status = (r && r.status) || 'internal';
    if (status === 'disabled') return { azione: 'fermo' };
    const data = status === 'ok' && Boolean(r.key);
    if (data || status === 'too_many_reissues') await setRaw(RITIRO_KEY, ora);
    if (data) return { azione: 'salva', r };
    if (status === 'too_many_reissues') return { azione: 'ritenta', errore: status, ricontrollaTra: I.RITIRA_OGNI_MS, riprovaIl: ora + I.RITIRA_OGNI_MS };
    return { azione: 'ritenta', errore: status, ...(I.RITIRO_NON_ADESSO.includes(status) ? { ricontrollaTra: I.RICONTROLLO_MS } : {}) };
  }

  // All'avvio: un invito che aspetta questa installazione ha la precedenza, poi il posto si chiede da solo.
  // Nelle prove senza server finto resta solo l'invito in attesa, come prima.
  async function avvio() {
    await caricamento;
    if (walletStore.personalKey()) return passo();
    await tryPendingInvite().catch(() => null);
    if (!attivo() || walletStore.personalKey()) return passo();
    return ricontrolla();
  }

  globalThis.SN_INGRESSO_MAIN = { posto: postoAdesso, fraseSenzaChiave, ricontrolla, avvio };
  return {
    doRedeem, redeemFromInvite, tryPendingInvite, portaDentroInvito, readNotice, posto: postoAdesso, avvio,
    chiaveRifiutata, chiaveAccettata, segnaFermo,
  };
};
