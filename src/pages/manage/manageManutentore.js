// Gestione → Automazioni: il recap del manutentore, un foglio al giorno, la sua N accanto al freno d'emergenza e il
// taccuino che lui non legge (SPEC-MANUTENTORE § 5, § 9). Solo owner, attraverso il main (ownerManutentore); i testi
// entrano solo come textContent. Prove: tests/manage-recap.spec.mjs, tests/manage-taccuino.spec.mjs.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const GET = MSG.MANUTENTORE_RECAP_GET || 'manutentore_recap_get';
  const $ = (id) => document.getElementById(id);
  const blocco = $('mgRecap');
  if (!blocco) return;
  const testo = $('mgRecapTesto');
  const giorno = $('mgRecapGiorno');
  const prima = $('mgRecapPrima');
  const dopo = $('mgRecapDopo');
  const msg = $('mgRecapMsg');
  const nRiga = $('mgManutentoreN');
  const tacBox = $('mgTaccuino');
  const tacMsg = $('mgTaccuinoMsg');
  const T_GET = MSG.MANUTENTORE_TACCUINO_GET || 'manutentore_taccuino_get';
  const T_RIMETTI = MSG.MANUTENTORE_TACCUINO_RIMETTI || 'manutentore_taccuino_rimetti';
  const T_SCARTA = MSG.MANUTENTORE_INDICAZIONI_SCARTA || 'manutentore_indicazioni_scarta';

  let owner = false;
  // Dal più nuovo: l'indice 0 è l'ultimo foglio, quello che si apre.
  let fogli = [];
  let qui = 0;
  let errore = '';
  let tick = 0;

  function send(m) {
    if (window.filo && window.filo.message) return window.filo.message(m);
    if (window.chrome && chrome.runtime && chrome.runtime.sendMessage) return chrome.runtime.sendMessage(m);
    return Promise.reject(new Error('canale main non disponibile'));
  }

  const FMT = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  function nomeGiorno(g) {
    const ms = Date.parse(`${g}T12:00:00Z`);
    if (!Number.isFinite(ms)) return g;
    const oggi = new Date();
    const chiave = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (g === chiave(oggi)) return 'oggi';
    const ieri = new Date(oggi); ieri.setDate(ieri.getDate() - 1);
    if (g === chiave(ieri)) return 'ieri';
    return FMT.format(new Date(ms));
  }

  function rifletti() {
    blocco.hidden = !owner;
    if (!owner) { if (nRiga) nRiga.textContent = ''; return; }
    const f = fogli[qui] || null;
    testo.textContent = f ? f.testo : '';
    giorno.textContent = f ? nomeGiorno(f.giorno) : '';
    giorno.title = f ? f.giorno : '';
    prima.disabled = qui >= fogli.length - 1;
    dopo.disabled = qui <= 0;
    msg.textContent = errore ? `Non ho potuto leggere il recap: ${errore}` : (fogli.length ? '' : 'Nessun recap ancora: il manutentore lo scrive ogni mattina.');
    msg.classList.toggle('is-error', !!errore);
  }

  // ── Il taccuino che il manutentore fidato non legge (#3016) ──
  let taccuino = null;
  const aperte = new Set();
  const GIORNO_MS = 24 * 60 * 60 * 1000;
  const FMT_IL = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long' });
  const il = (iso) => { const ms = Date.parse(iso || ''); return Number.isFinite(ms) ? FMT_IL.format(new Date(ms)) : '–'; };

  /** Le righe da mostrare: ognuna una cosa da recuperare, col testo da leggere e cosa rimettere. */
  function righeTaccuino(t) {
    if (!t) return [];
    const out = [];
    // `rimetti` porta quello che la riga mostra (versione, segno, id): il server rende fidato solo quello.
    if (t.attuale) out.push({ chiave: 'attuale', cosa: `Taccuino non fidato dal ${il(t.attuale.at)}: il manutentore lo riceve vuoto`, quando: t.attuale.at, corpo: t.attuale.testo, rimetti: { quale: 'attuale', versione: t.attuale.versione } });
    // Quello messo da parte resta in vista se è da recuperare (non fidato), o per un giorno dopo una rimessa, per annullarla.
    const m = t.messoDaParte;
    if (m && (m.fiducia !== 'fidato' || Date.now() - Date.parse(m.il || '') < GIORNO_MS)) {
      out.push({ chiave: 'messoDaParte', cosa: `Taccuino messo da parte il ${il(m.il)}`, quando: m.il, corpo: m.testo, rimetti: { quale: 'messoDaParte', segno: m.segno } });
    }
    const nf = Array.isArray(t.indicazioniNonFidate) ? t.indicazioniNonFidate : [];
    if (nf.length) {
      const ids = nf.map((x) => x.id);
      out.push({
        chiave: 'indicazioni', cosa: nf.length === 1 ? 'Un’indicazione non fidata: il manutentore non la vede' : `${nf.length} indicazioni non fidate: il manutentore non le vede`,
        corpo: nf.map((x) => `${x.id} (${x.giorno || '–'}): ${x.testo}`).join('\n'), rimetti: { quale: 'indicazioni', ids }, scarta: ids,
      });
    }
    return out;
  }

  function messaggioTaccuino(testo, errore = false) {
    if (!tacMsg) return;
    tacMsg.textContent = testo;
    tacMsg.classList.toggle('is-error', errore);
  }

  // Il secondo clic della conferma cade sullo stesso bottone; senza, dopo 4 s torna com'era.
  function conConferma(b, etichetta, azione) {
    let armato = 0;
    b.addEventListener('click', () => {
      if (!armato) {
        b.textContent = 'Conferma';
        armato = setTimeout(() => { armato = 0; b.textContent = etichetta; }, 4000);
        return;
      }
      clearTimeout(armato); armato = 0;
      b.textContent = etichetta;
      azione();
    });
  }

  function bottone(etichetta, titolo) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sn-btn sn-btn-secondary';
    b.textContent = etichetta;
    b.title = titolo;
    return b;
  }

  async function scriviTaccuino(richiesta, fatto) {
    for (const b of tacBox.querySelectorAll('button')) b.disabled = true;
    let r = null;
    try { r = await send(richiesta); } catch (e) { r = { ok: false, error: (e && e.message) || 'canale giù' }; }
    if (r && r.ok) { taccuino = r; messaggioTaccuino(fatto); } else {
      if (r && r.taccuino && r.taccuino.ok) taccuino = r.taccuino;
      messaggioTaccuino(`Non riuscito: ${String((r && r.error) || 'nessuna risposta')}`, true);
    }
    disegnaTaccuino();
  }

  function disegnaTaccuino() {
    if (!tacBox) return;
    tacBox.textContent = '';
    if (!owner) return;
    for (const riga of righeTaccuino(taccuino)) {
      const el = document.createElement('div');
      el.className = 'mg-taccuino-riga';
      el.dataset.chiave = riga.chiave;
      const cosa = document.createElement('span');
      cosa.className = 'mg-taccuino-cosa';
      cosa.textContent = riga.cosa;
      if (riga.quando) cosa.title = riga.quando;
      const corpo = document.createElement('div');
      corpo.className = 'mg-recap-testo mg-taccuino-corpo';
      corpo.setAttribute('role', 'document');
      corpo.textContent = riga.corpo || '';
      corpo.hidden = !aperte.has(riga.chiave);
      const leggi = bottone(corpo.hidden ? 'Leggi' : 'Chiudi', 'Il testo che il manutentore non legge');
      leggi.addEventListener('click', () => {
        corpo.hidden = !corpo.hidden;
        if (corpo.hidden) aperte.delete(riga.chiave); else aperte.add(riga.chiave);
        leggi.textContent = corpo.hidden ? 'Leggi' : 'Chiudi';
      });
      const rimetti = bottone('Rimetti', riga.chiave === 'indicazioni' ? 'Le rimanda dal tuo canale: il manutentore le vede' : 'Lo riscrive dal tuo canale: il manutentore lo legge');
      conConferma(rimetti, 'Rimetti', () => scriviTaccuino({ type: T_RIMETTI, ...riga.rimetti }, riga.chiave === 'indicazioni'
        ? 'Rimesse: il manutentore le vede dalla prossima accensione.'
        : riga.chiave === 'messoDaParte' ? 'Rimesso. Il testo che c’era è messo da parte: «Rimetti» lo riporta.' : 'Rimesso: il manutentore lo legge dalla prossima accensione.'));
      el.append(cosa, leggi, rimetti);
      if (riga.scarta) {
        const scarta = bottone('Scarta', 'Le toglie: il manutentore non le vedrà');
        conConferma(scarta, 'Scarta', () => scriviTaccuino({ type: T_SCARTA, ids: riga.scarta }, 'Scartate.'));
        el.append(scarta);
      }
      el.append(corpo);
      el.addEventListener('contextmenu', (e) => {
        const menu = window.SN_MANAGE_MENU;
        if (!menu) return;
        e.preventDefault();
        e.stopPropagation();
        menu.apri(e.clientX, e.clientY, [
          { testo: corpo.hidden ? 'Leggi' : 'Chiudi', azione: () => leggi.click() },
          { testo: 'Copia il testo', azione: () => { navigator.clipboard?.writeText(riga.corpo || '').catch(() => {}); } },
          { testo: 'Rileggi dal server', azione: () => { carica(); } },
        ]);
      });
      tacBox.append(el);
    }
  }

  async function caricaTaccuino(nato) {
    let r = null;
    try { r = await send({ type: T_GET }); } catch (e) { r = { ok: false, error: (e && e.message) || 'canale giù' }; }
    if (nato !== tick) return;
    if (r && r.ok) { taccuino = r; if (tacMsg && tacMsg.classList.contains('is-error')) messaggioTaccuino(''); } else {
      taccuino = null;
      messaggioTaccuino(`Non ho potuto leggere il taccuino messo da parte: ${String((r && r.error) || 'nessuna risposta')}`, true);
    }
    disegnaTaccuino();
  }

  function rigaN(stato) {
    if (!nRiga) return;
    if (!owner || !stato) { nRiga.textContent = ''; return; }
    const n = stato.parallelismoEffettivo;
    nRiga.textContent = Number.isInteger(stato.parallelismo)
      ? `Il manutentore ne fa lavorare ${n} insieme.`
      : `Il manutentore non ha scelto quante: ne lavorano fino a ${n}.`;
  }

  async function carica() {
    try {
      const a = await send({ type: 'auth_status' });
      owner = !!(a && a.isAdmin);
    } catch (_) { owner = false; }
    if (!owner) { fogli = []; errore = ''; taccuino = null; rifletti(); disegnaTaccuino(); return; }
    const nato = ++tick;
    caricaTaccuino(nato);
    let r = null;
    try { r = await send({ type: GET }); } catch (e) { r = { ok: false, error: (e && e.message) || 'canale giù' }; }
    if (nato !== tick) return;
    if (!r || !r.ok) {
      errore = String((r && r.error) || 'nessuna risposta');
      rigaN(null);
    } else {
      const giornoAperto = fogli[qui] && fogli[qui].giorno;
      errore = '';
      fogli = (Array.isArray(r.recap) ? r.recap : []).filter((f) => f && typeof f.testo === 'string' && f.giorno)
        .sort((x, y) => String(y.giorno).localeCompare(String(x.giorno)));
      // Una rilettura resta sul giorno che si stava leggendo.
      const i = giornoAperto ? fogli.findIndex((f) => f.giorno === giornoAperto) : -1;
      qui = i >= 0 ? i : 0;
      rigaN(r.stato || null);
    }
    rifletti();
  }

  prima.addEventListener('click', () => { if (qui < fogli.length - 1) { qui += 1; rifletti(); } });
  dopo.addEventListener('click', () => { if (qui > 0) { qui -= 1; rifletti(); } });

  blocco.addEventListener('contextmenu', (e) => {
    const menu = window.SN_MANAGE_MENU;
    if (!menu || !owner) return;
    e.preventDefault();
    const f = fogli[qui];
    const voci = [];
    if (f) {
      voci.push({ testo: 'Copia il recap', azione: () => { navigator.clipboard?.writeText(`${f.giorno}\n\n${f.testo}`).catch(() => {}); } });
      // La selezione vince sul foglio intero: si copia quello che si è scelto.
      const sel = String(window.getSelection ? window.getSelection() : '').trim();
      if (sel) voci.unshift({ testo: 'Copia la selezione', azione: () => { navigator.clipboard?.writeText(sel).catch(() => {}); } });
    }
    if (qui !== 0 && fogli.length) voci.push({ testo: 'Torna all’ultimo', azione: () => { qui = 0; rifletti(); } });
    voci.push({ testo: 'Rileggi dal server', azione: () => { carica(); } });
    menu.apri(e.clientX, e.clientY, voci);
  });

  document.addEventListener('mg-scheda', (e) => { if (e.detail && e.detail.tab === 'automation') carica(); });
  if (window.filo && window.filo.onBroadcast) {
    window.filo.onBroadcast((m) => { if (m && m.type === (MSG.AUTH_CHANGED || 'auth_changed')) carica(); });
  }

  window.__mgManutentore = { carica, nomeGiorno };
  rifletti();
  if (document.querySelector('.mg-tab[data-tab="automation"].mg-tab--active')) carica();
})();
