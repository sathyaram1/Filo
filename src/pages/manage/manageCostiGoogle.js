// Gestione → Automazioni: la riga del conto Google, ieri e gli ultimi 30 giorni (#2824). La stima la fa il server ogni
// mattina, qui si legge soltanto; la soglia la salva manageAutomazioni.js, che la dice qui. Solo owner, solo textContent.
// Un numero che manca è un trattino, mai zero. Prove: tests/manage-costi-google.spec.mjs.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const GET = MSG.COSTI_GOOGLE_GET || 'costi_google_get';
  const riga = document.getElementById('mgGoogleRiga');
  const guai = document.getElementById('mgGoogleErrori');
  if (!riga || !guai) return;

  // null = non ancora letta; { ok:false, error } = il server non ha risposto.
  let letta = null;
  // undefined = la soglia non si sa: la riga non dice che manca.
  let soglia;
  let tick = 0;

  const send = (m) => (window.filo && window.filo.message ? window.filo.message(m) : Promise.reject(new Error('canale main non disponibile')));
  const euro = (v) => (typeof v === 'number' && Number.isFinite(v)
    ? v > 0 && v < 0.005 ? 'meno di 0,01 €' : `${v.toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: 2, maximumFractionDigits: 2 })} €` : '–');
  const nomeGiorno = (g) => {
    const f = window.__mgManutentore && window.__mgManutentore.nomeGiorno;
    return f ? f(g) : g;
  };

  // Una frase per motivo del server: con un comando la cura è dell'owner, senza il server riprova da sé.
  const COSA = { consumi: 'i consumi', prezzi: 'i prezzi' };
  function frase(e) {
    const cosa = COSA[e.cosa] || 'i dati';
    if (e.motivo === 'permesso') return `Il server non ha il permesso di leggere ${cosa} da Google. Lancia questo comando, e la stima arriva la mattina dopo:`;
    if (e.motivo === 'api_spenta') return `Nel progetto Google è spento il servizio che dà ${cosa}. Accendilo con questo comando, e la stima arriva la mattina dopo:`;
    if (e.motivo === 'giorno_vuoto') return 'Google non ha ancora dato i consumi di ieri: il server riprova domattina.';
    if (e.motivo === 'prezzo_assente') return 'Nel listino di Google non si trova più un prezzo che serve alla stima: va corretto il server.';
    return `Google non ha risposto alla lettura: ${cosa} mancano, il server riprova domattina.`;
  }

  function errori() {
    if (!letta) return [];
    if (!letta.ok) return [{ testo: `Non ho potuto leggere la stima del conto Google: ${String(letta.error || 'nessuna risposta')}` }];
    const s = letta.stima;
    const elenco = (Array.isArray(s.errori) ? s.errori : []).map((e) => ({ testo: frase(e || {}), comando: String((e && e.comando) || '') }));
    if (elenco.length || typeof s.euro === 'number') return elenco;
    return [{ testo: s.raccoltaMs ? 'Il server non ha ancora fatto la stima di ieri: di solito la scrive entro le 10.' : 'La prima stima arriva domattina, entro le 10.' }];
  }

  function disegna() {
    riga.hidden = !letta;
    const elenco = errori();
    guai.hidden = !elenco.length;
    guai.replaceChildren(...elenco.map((e) => {
      const p = document.createElement('p');
      p.textContent = e.testo;
      if (e.comando) {
        const c = document.createElement('code');
        c.textContent = e.comando;
        p.append(c);
      }
      return p;
    }));
    if (!letta) { riga.textContent = ''; return; }
    const s = letta.ok ? letta.stima : {};
    const t = s.trenta || {};
    const giorni = Number(t.giorni) || 0;
    riga.textContent = [
      `Conto Google, ${s.giorno ? nomeGiorno(s.giorno) : 'ieri'} ${euro(s.euro)}`,
      // Meno giorni letti di trenta: il totale non passa per quello del mese intero.
      `ultimi 30 giorni ${euro(t.euro)}${giorni > 0 && giorni < 30 ? ` (${giorni === 1 ? 'un giorno misurato' : `${giorni} misurati`})` : ''}`,
      ...(soglia === null ? ['senza soglia, nessun allarme'] : []),
    ].join(' · ');
    riga.title = 'Stima del server: i consumi misurati da Google per i prezzi del suo listino, tolte le quote gratuite. Tasto destro: le funzioni più care.';
  }

  async function carica() {
    const nato = ++tick;
    let owner = false;
    try { const a = await send({ type: 'auth_status' }); owner = !!(a && a.isAdmin); } catch (_) { /* senza accesso la riga non c'è */ }
    let r = null;
    if (owner) {
      try { r = await send({ type: GET }); } catch (e) { r = { ok: false, error: (e && e.message) || 'canale giù' }; }
      if (!r || (r.ok && (!r.stima || typeof r.stima !== 'object'))) r = { ok: false, error: 'risposta vuota' };
    }
    if (nato !== tick) return;
    letta = r;
    disegna();
  }

  function piuCare() {
    const s = letta && letta.ok ? letta.stima : null;
    const lista = s && Array.isArray(s.piuCare) ? s.piuCare : [];
    const quando = s && s.giorno ? nomeGiorno(s.giorno) : 'ieri';
    if (!lista.length) return `Le funzioni più care, ${quando}: –`;
    return [`Le funzioni più care, ${quando} (prima delle quote gratuite):`, ...lista.map((f) => `${String(f.nome)}  ${euro(f.euro)}`)].join('\n');
  }

  const copia = (testo) => { navigator.clipboard?.writeText(testo).catch(() => {}); };
  function menu(e) {
    const m = window.SN_MANAGE_MENU;
    if (!m || !letta) return;
    e.preventDefault();
    e.stopPropagation();
    const comandi = errori().map((x) => x.comando).filter(Boolean);
    m.apri(e.clientX, e.clientY, [
      ...(comandi.length ? [{ testo: comandi.length === 1 ? 'Copia il comando' : 'Copia i comandi', azione: () => copia(comandi.join('\n')) }] : []),
      { testo: 'Copia', azione: () => copia(`${riga.textContent}\n${piuCare()}`) },
      { testo: 'Rileggi dal server', azione: () => { carica(); } },
    ], { spiegazione: piuCare() });
  }
  riga.addEventListener('contextmenu', menu);
  guai.addEventListener('contextmenu', menu);

  document.addEventListener('mg-scheda', (e) => { if (e.detail && e.detail.tab === 'automation') carica(); });
  if (window.filo && window.filo.onBroadcast) {
    window.filo.onBroadcast((m) => { if (m && m.type === (MSG.AUTH_CHANGED || 'auth_changed')) carica(); });
  }
  document.addEventListener('DOMContentLoaded', () => { if (document.querySelector('.mg-tab[data-tab="automation"].mg-tab--active')) carica(); });

  window.SN_MANAGE_COSTI_GOOGLE = { carica, soglia: (v) => { soglia = v; disegna(); } };
})();
