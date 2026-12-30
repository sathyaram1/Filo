// Le schede dentro una risposta (dashboard-attivita.js): il riordino e la sua domanda, il pannello che le elimina
// dall'archivio, la carta di una pagina che non c'è più.

(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const { Conferme, voceDellaConferma, segnaConfermata, pannelloSenzaEsito } = global.SN_DASH_ATT_ESITI;
  const { pulito } = global.SN_RIGHE_ATTIVITA;

  let send = null;
  let paroleUtente = () => [];
  let proseguiQuandoLibero = () => {};
  let paginaMia = () => '';

  // Perché il riordino non è riuscito, o '' se è andato: la frase del main, o la stessa regola quando arriva senza
  // (#1626). I doppioni chiusi li dice già il titolo dell'esito.
  function motivoRiordinoMancato(r) {
    if (r && r.ok !== false && r.error) return `${String(r.error).trim().replace(/\.+$/, '')}.`;
    return global.SN_TAB_TRIAGE.riordinoNonRiuscito(r && { ...r, archived: 0 });
  }

  // L'esito del riordino come lo legge l'utente. Una frase sola per le tre
  // strade che lo chiedono (bottone in chat, suggerimento della home,
  // «/pulisci»): tre copie divergono, e il caso mai partito torna a somigliare
  // a quello riuscito su due strade su tre.
  function esitoRiordino(r) {
    const n = (r && r.archived) || 0;
    const motivo = motivoRiordinoMancato(r);
    if (motivo) {
      const testo = n ? `Chiusi solo ${n === 1 ? 'un doppione' : `${n} doppioni`}` : 'Riordino non riuscito';
      return { ok: false, testo, motivo };
    }
    return {
      ok: true,
      motivo: '',
      testo: n > 0 ? `Archiviate ${n} ${n === 1 ? 'scheda' : 'schede'}` : 'Nessuna scheda da archiviare',
    };
  }

  // #884 — una scheda riaperta la cui pagina non c'è più: resta quello che Filo ne aveva salvato. Testo del sito e del
  // modello che l'ha riassunto: solo come testo, mai come markup.
  function cartaRiassunto(o) {
    const carta = document.createElement('div');
    carta.className = 'dash-riassunto-chiusa';
    const titolo = document.createElement('div');
    titolo.className = 'dash-riassunto-chiusa-titolo';
    titolo.textContent = pulito(o.titolo) || 'Pagina chiusa';
    carta.appendChild(titolo);
    const quando = Date.parse(o.chiusa || '');
    const sotto = document.createElement('div');
    sotto.className = 'dash-riassunto-chiusa-quando';
    const sito = (() => { try { return new URL(o.url || '').hostname.replace(/^www\./, ''); } catch (_) { return ''; } })();
    const data = Number.isFinite(quando) ? new Date(quando).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    const perche = o.tagliato ? 'indirizzo troppo lungo per riaprirla' : 'la pagina non risponde più';
    sotto.textContent = [sito, data ? `chiusa il ${data}` : '', perche].filter(Boolean).join(' · ');
    carta.appendChild(sotto);
    const testo = document.createElement('div');
    testo.className = 'dash-riassunto-chiusa-testo';
    testo.textContent = String(o.riassunto || '').trim() || 'Di questa pagina Filo non aveva salvato un riassunto.';
    carta.appendChild(testo);
    return carta;
  }

  // Il riordino che la regola non fa partire da solo parte al clic, e chiede come dice `_domanda` (#530).
  function renderBottoneRiordino(a, activity, chat = '', gruppo = null) {
    const btn = document.createElement('button');
    btn.className = 'dash-action-btn dash-action-btn-primary';
    btn.type = 'button';
    btn.textContent = '🧹 Riordina e archivia le schede';
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      const si = await chiediSecondoRegola(a._domanda, { title: 'Riordino delle schede', text: TESTO_RIORDINO, okLabel: 'Procedi' }, a._perche, 'PULISCI_TAB');
      if (btn.disabled) return;
      if (!si) {
        pannelloSenzaEsito(a, chat, { no: true, gruppo, activity });
        return;
      }
      btn.disabled = true;
      btn.textContent = '🧹 Riordino in corso…';
      const r = await send({ type: MSG.RUN_TAB_TRIAGE, da: 'chat', alla: Conferme()?.nome(a) || '', pagina: paginaMia() });
      if (r && r.giaRisposta) return;
      const e = esitoRiordino(r);
      let nota = btn.nextElementSibling && btn.nextElementSibling.classList.contains('dash-riordino-motivo') ? btn.nextElementSibling : null;
      if (!e.ok) {
        btn.disabled = false;
        btn.textContent = `🧹 ${e.testo} · riprova`;
        btn.title = e.motivo;
        // Il perché si legge senza cercarlo sotto il puntatore: dice cosa fare prima di riprovare.
        if (!nota) {
          nota = document.createElement('div');
          nota.className = 'dash-bubble-note dash-riordino-motivo';
          btn.after(nota);
        }
        nota.textContent = e.motivo;
        pannelloSenzaEsito(a, chat, { motivo: e.motivo, gruppo, activity });
        return;
      }
      if (nota) nota.remove();
      btn.textContent = `✓ ${e.testo}`;
      segnaConfermata(a, { archived: r.archived || 0 }, activity, null, { chat });
      proseguiQuandoLibero(chat, voceDellaConferma(a), gruppo, a);
    });
    return btn;
  }

  // Come chiedere lo dice la regola di autonomia del main (#530), mai il pannello. Senza risposta: la parola.
  // `perche`: la frase della regola quando a far chiedere è ciò che il compito ha letto.
  // `tipo`: l'azione del pannello, perché i contatori sappiano cosa ha scelto la persona (#1461).
  async function chiediSecondoRegola(domanda, opts, perche = '', tipo = '') {
    if (domanda === 'si') return true;
    if (perche) opts = { ...opts, text: `${opts.text}\n\n${perche}` };
    const Ui = window.SN_CONFIRM_UI;
    const ok = Ui ? await (domanda === 'chiede' ? Ui.confirm(opts) : Ui.confirmTyped(opts)) : window.confirm(opts.text);
    if (tipo) Promise.resolve(send({ type: MSG.CONTATORI_EVENTO, misura: 'conferma', chiave: `pannello:${tipo}`, esito: ok ? 'approvata' : 'rifiutata' })).catch(() => {});
    return ok;
  }

  const TESTO_RIORDINO = 'Filo valuterà tutte le schede aperte e archivierà quelle non più utili. '
    + 'Le schede archiviate restano nel filo della home, e le ritrovi cercandole lì.';
  // Il riordino chiesto fuori dalla chat (/pulisci, il suggerimento della home) passa dalla stessa regola della
  // chat: parte nel main, o torna la domanda da fare. `{ annullato }`, o l'esito come lo legge l'utente (`esitoRiordino`).
  async function riordinaSchede() {
    const r = await send({ type: MSG.FILO_RUN_ACTION, action: { type: 'PULISCI_TAB' }, parole: paroleUtente(), interfaccia: true });
    if (r && r.executed) return esitoRiordino({ ok: true, ...(r.output || {}) });
    if (!r || !r.kept) {
      const o = (r && r.output) || {};
      if (o.giaInCorso || o.giudizioMancato || o.incognito) return esitoRiordino(o);
      return { ok: false, testo: 'Riordino non riuscito', motivo: `${String(o.error || 'non è partito').replace(/\.+$/, '')}.` };
    }
    // Chiesto come assistente (#825.3) torna dal popup generico, che dice `needsConfirm` invece di `domanda`.
    const domanda = r.domanda || (r.needsConfirm === 3 ? 'conferma' : 'chiede');
    if (!(await chiediSecondoRegola(domanda, { title: 'Riordino delle schede', text: TESTO_RIORDINO, okLabel: 'Procedi' }, r.perche, 'PULISCI_TAB'))) return { annullato: true };
    return esitoRiordino(await send({ type: MSG.RUN_TAB_TRIAGE }));
  }

  // §5 — pannello di cancellazione retroattiva: propone TUTTE e SOLE le schede
  // archiviate pertinenti (le sceglie il main) e le elimina DEFINITIVAMENTE
  // dopo conferma esplicita.
  // Quando è stata chiusa una scheda, per l'hover della conferma: chi cancella «quelle di ieri» controlla il giorno.
  function chiusaIl(iso) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return '';
    return `chiusa ${new Date(t).toLocaleString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}`;
  }
  const PERIODI_DETTI = { oggi: 'Le schede chiuse oggi', ieri: 'Le schede chiuse ieri', ultima_ora: 'Le schede chiuse nell’ultima ora' };
  function descriviPeriodo(p) {
    if (!p) return '';
    if (PERIODI_DETTI[p.periodo] && !p.da && !p.a) return PERIODI_DETTI[p.periodo];
    // Un giorno AAAA-MM-GG è un giorno locale, non la mezzanotte di Greenwich.
    const giorno = (x) => {
      if (typeof x !== 'string' || !Number.isFinite(Date.parse(x))) return '';
      const g = /^(\d{4})-(\d{2})-(\d{2})$/.exec(x.trim());
      const d = g ? new Date(Number(g[1]), Number(g[2]) - 1, Number(g[3])) : new Date(Date.parse(x));
      return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
    };
    const da = giorno(p.da);
    const a = giorno(p.a);
    if (da && a) return da === a ? `Le schede chiuse il ${da}` : `Le schede chiuse dal ${da} al ${a}`;
    if (da) return `Le schede chiuse dal ${da}`;
    if (a) return `Le schede chiuse fino al ${a}`;
    return 'Le schede chiuse nel periodo chiesto';
  }

  function renderDeleteArchivePanel(a, activity, chat = '', gruppo = null) {
    // Un pannello che non ha niente da chiedere non tiene ferma la ripresa delle altre conferme.
    const senzaDomanda = () => proseguiQuandoLibero(chat, null, gruppo, a);
    // «Svuota l'archivio» (#1294): lo dice il modello con `tutto`, e il pannello propone tutte le schede senza cercare.
    const tutto = a.tutto === true;
    // Quando sono state chiuse (#825.5): la finestra la legge il main, qui viaggia com'è arrivata.
    const periodo = ['periodo', 'da', 'a'].some((k) => typeof a[k] === 'string' && a[k].trim())
      ? { periodo: a.periodo, da: a.da, a: a.a } : null;
    const tuttoArchivio = tutto && !periodo;
    const query = tutto ? '' : String(a.query || a.testo || '').trim();
    const panel = document.createElement('div');
    panel.className = 'dash-delete-panel';
    // La richiesta la scrive il modello: sta nel suo riquadro, sopra le parole di Filo, dove non
    // può chiudere le virgolette e continuare con la voce di Filo (#592.7).
    if (query || tutto || periodo) {
      const chiesta = document.createElement('div');
      chiesta.className = 'dash-delete-query';
      chiesta.textContent = tutto && !periodo ? 'Tutto l’archivio' : (query || descriviPeriodo(periodo));
      panel.appendChild(chiesta);
    }
    const note = document.createElement('div');
    note.className = 'dash-delete-note';
    panel.appendChild(note);

    async function cerca() {
      panel.querySelectorAll('.dash-delete-list, .dash-action-btn').forEach((el) => el.remove());
      if (!query && !tutto && !periodo) {
        note.textContent = 'Non so quali schede eliminare: dimmi di cosa parlano.';
        senzaDomanda();
        return;
      }
      note.dataset.cerco = '1';
      const cercoTesto = tuttoArchivio ? 'Leggo l’archivio…' : 'Cerco nell’archivio le schede su questa richiesta…';
      note.textContent = cercoTesto;
      // Con un archivio grande il giudizio dura: il main dice quante schede ha già guardato.
      const richiesta = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const suAvanzamento = (m) => {
        if (!m || m.type !== MSG.ARCHIVIO_DA_CANCELLARE_AVANZAMENTO || m.richiesta !== richiesta) return;
        if (note.dataset.cerco !== '1') return;
        note.textContent = `${cercoTesto} ${m.fatte} di ${m.totali} schede guardate`;
      };
      try { chrome.runtime.onMessage.addListener(suAvanzamento); } catch (_) {}
      let r = null;
      try {
        r = await send({ type: MSG.ARCHIVIO_DA_CANCELLARE, query, ...(tutto ? { tutto: true } : {}), ...(periodo ? { periodo } : {}), richiesta });
      } finally {
        try { chrome.runtime.onMessage.removeListener(suAvanzamento); } catch (_) {}
        delete note.dataset.cerco;
      }
      const results = (r && r.ok && Array.isArray(r.results)) ? r.results : null;
      if (!results) {
        // Senza un giudizio completo non si propone niente: un elenco a metà
        // farebbe credere di aver tolto tutto.
        note.textContent = 'Non sono riuscito a capire quali schede riguardano questa richiesta.';
        const again = document.createElement('button');
        again.className = 'dash-action-btn';
        again.type = 'button';
        again.textContent = 'Riprova';
        again.addEventListener('click', () => { cerca(); });
        panel.appendChild(again);
        senzaDomanda();
        return;
      }
      if (!results.length) {
        note.textContent = tuttoArchivio ? 'L’archivio è già vuoto.' : 'Nessuna scheda archiviata riguarda questa richiesta.';
        senzaDomanda();
        return;
      }
      const quante = (n) => `${n} ${n === 1 ? 'scheda' : 'schede'}`;
      if (tuttoArchivio) {
        note.textContent = results.length === 1
          ? 'Nell’archivio c’è 1 scheda. Verrà eliminata DEFINITIVAMENTE:'
          : `Nell’archivio ci sono ${results.length} schede. Verranno eliminate DEFINITIVAMENTE:`;
      } else {
        note.textContent = results.length === 1
          ? 'Trovata 1 scheda pertinente a questa richiesta. Verrà eliminata DEFINITIVAMENTE:'
          : `Trovate ${results.length} schede pertinenti a questa richiesta. Verranno eliminate DEFINITIVAMENTE:`;
      }
      // Le sceglie un modello: chi conferma deve poter togliere quella presa per sbaglio.
      const ul = document.createElement('ul');
      ul.className = 'dash-delete-list';
      const scelte = [];
      for (const it of results) {
        const li = document.createElement('li');
        const label = document.createElement('label');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = true;
        const titolo = document.createElement('span');
        titolo.textContent = it.title || it.url || '(senza titolo)';
        li.title = [it.title, it.url, chiusaIl(it.closedAt)].filter(Boolean).join('\n');
        label.append(box, titolo);
        li.appendChild(label);
        ul.appendChild(li);
        scelte.push({ it, box });
      }
      panel.appendChild(ul);

      const del = document.createElement('button');
      del.className = 'dash-action-btn dash-action-btn-danger';
      del.type = 'button';
      const spuntate = () => scelte.filter((x) => x.box.checked).map((x) => x.it);
      const etichetta = () => {
        const n = spuntate().length;
        del.textContent = `🗑 Elimina definitivamente ${quante(n)}`;
        del.disabled = n === 0;
      };
      ul.addEventListener('change', etichetta);
      etichetta();
      del.addEventListener('click', async () => {
        if (del.disabled) return;
        const scelta = spuntate();
        if (!scelta.length) return;
        const text = `Eliminare definitivamente ${quante(scelta.length)} dall’archivio.`;
        const ok = await chiediSecondoRegola(a._domanda, { title: 'Eliminazione definitiva', text, okLabel: 'Elimina' }, a._perche, 'CANCELLA_ARCHIVIO');
        if (del.disabled) return;
        if (!ok) { pannelloSenzaEsito(a, chat, { no: true, gruppo, activity }); return; }
        del.disabled = true;
        scelte.forEach((x) => { x.box.disabled = true; });
        del.textContent = 'Elimino…';
        const res = await send({ type: MSG.DELETE_ARCHIVED_TABS, ids: scelta.map((x) => x.id) });
        if (!res || !res.ok) {
          scelte.forEach((x) => { x.box.disabled = false; });
          etichetta();
          note.textContent = 'Eliminazione non riuscita: l’archivio è com’era. Riprova.';
          pannelloSenzaEsito(a, chat, { motivo: 'l’archivio è rimasto com’era', gruppo, activity });
          return;
        }
        const removed = res.removed || 0;
        del.remove();
        ul.remove();
        note.textContent = removed === 1
          ? '✓ Eliminata definitivamente 1 scheda.'
          : `✓ Eliminate definitivamente ${quante(removed)}.`;
        segnaConfermata(a, { eliminate: removed }, activity, null, { chat });
        proseguiQuandoLibero(chat, voceDellaConferma(a), gruppo, a);
      });
      panel.appendChild(del);
    }
    cerca();
    return panel;
  }

  function init(deps) {
    send = deps.send;
    if (deps.paroleUtente) paroleUtente = deps.paroleUtente;
    if (deps.proseguiQuandoLibero) proseguiQuandoLibero = deps.proseguiQuandoLibero;
    if (deps.pagina) paginaMia = deps.pagina;
  }

  global.SN_DASH_ATT_SCHEDE = { init, esitoRiordino, cartaRiassunto, renderBottoneRiordino, riordinaSchede, renderDeleteArchivePanel };
})(typeof globalThis !== 'undefined' ? globalThis : window);
