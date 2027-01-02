// Le app di Gestione scritte da Filo (#4302) viste dalla pagina: la loro vista aperta, il campo che ne chiede una nuova, le
// mosse sul motore (services/appGestione.js). Tocca il DOM solo dentro init(pagina). Prove: tests/manage-griglia.spec.mjs.

(function () {
  'use strict';

  const CHIAVE_CONTROLLATE = 'filo_manage_controllate';
  const DA_CONTROLLARE = 10;
  const scritta = (tab) => window.SN_PANNELLI_APP.eScritta(tab);

  function init(pagina) {
    const {
      toast, sendToMain, selectTab, mostraElenco, apriFeedbackDi, feedbackConId, renderList, menuRiga, formatDate, ricordaMossa,
      mostraTutteLeApp, FB,
    } = pagina;
    const S = window.SN_MANAGE_SCHEDA;
    const D = window.SN_MANAGE_APP_DISEGNI;
    const OP = window.SN_MSG.MSG.GESTIONE_APP;
    const NON_CLASSIFICATO = window.SN_APP_GESTIONE.NON_CLASSIFICATO;
    const { nodo } = D;
    const BOX = window.SN_FOTO_BOX;
    const pannello = document.getElementById('panel-app');

    let app = [];
    let copia = { n: 0, byte: 0 };
    let alCambio = () => {};
    // Le mosse in volo: la griglia che cambia intanto l'ha cambiata il motore, non una mano.
    let inVolo = 0;
    const dellaScheda = (id) => app.find((a) => a.id === id && !a.eliminata) || null;
    const vive = () => app.filter((a) => !a.eliminata);

    async function chiedi(op, dati = {}) {
      try { return (await sendToMain({ type: OP, op, ...dati })) || { ok: false, error: 'Filo non ha risposto. Riprova.' }; } catch (_) { return { ok: false, error: 'Filo non ha risposto. Riprova.' }; }
    }
    let letture = 0;
    async function leggiScritte() {
      const mia = (letture += 1);
      const r = await chiedi('elenco');
      if (!r.ok || mia !== letture) return;
      app = Array.isArray(r.app) ? r.app : [];
      copia = r.copia || copia;
      if (scritta(S.attiva())) {
        // L'app aperta non c'è più (tolta da un'altra parte): si torna a una che c'è.
        if (!dellaScheda(S.attiva())) { if (!pagina.indietro()) selectTab('waiting'); } else aggiornaVista();
      }
      alCambio();
    }
    /** Una mossa sul motore, che Ctrl+Z annulla. */
    async function muovi(op, dati, { muta = false } = {}) {
      inVolo += 1;
      let r;
      try { r = await chiedi(op, dati); } finally { inVolo -= 1; }
      if (r.ok && Number.isInteger(r.annulla)) ricordaMossa({ n: r.annulla });
      if (!r.ok && !muta) toast(r.error, 'err');
      await leggiScritte();
      return r;
    }
    async function annullaScritta(n) {
      inVolo += 1;
      try { const r = await chiedi('annulla', { n }); await leggiScritte(); if (pagina.elenco && pagina.elenco.categorie) leggiCategorie(pagina.elenco); return r; } finally { inVolo -= 1; }
    }

    async function elimina(a) {
      const r = await muovi('elimina', { id: a.id });
      if (r.ok) toast(`«${a.nome}» è eliminata`, '', 8000, { testo: 'Rimetti', fai: () => muovi('rimetti', { id: a.id }) });
    }
    function vociScritta(id) {
      const a = dellaScheda(id);
      if (!a) return [];
      const apri = () => { if (S.attiva() !== id || pagina.elenco) selectTab(id); };
      return [[
        { nome: 'Apri', icona: 'openTab', fa: apri },
        { nome: 'Cambia…', icona: 'pencil', fa: () => { apri(); vista.cambia.focus(); } },
        ...(a.versioni > 1 || a.proposta ? [{ nome: 'Torna alla versione di prima', icona: 'history', fa: () => muovi('versione', { id }) }] : []),
        { nome: 'Rinomina', icona: 'rename', fa: () => { apri(); rinomina(); } },
        ...(a.avanza ? [{ nome: a.avanza.ferma ? 'Riprendi la lettura' : 'Ferma la lettura', icona: a.avanza.ferma ? 'play' : 'pause', fa: () => muovi('ferma', { id, si: !a.avanza.ferma }) }] : []),
        { nome: 'Elimina', icona: 'togli', fa: () => elimina(a) },
      ]];
    }
    const spiegaScritta = (a) => [`${a.nome}: ${a.capito || a.domanda}`, a.errore ? `adesso non riesce a contare${a.risultato && a.al ? `, il risultato è delle ${D.quando(a.al)}` : ''}` : '',
      a.avanza && !a.intero && !a.avanza.nuova ? `letti ${D.cifra(a.avanza.fatti)} feedback su ${D.cifra(a.avanza.di)}` : '', `scritta da Filo il ${formatDate(a.creata)}`].filter(Boolean).join(' · ');

    // ── le righe dei feedback dentro una vista ──
    function righeDi(ids, { prima = () => '' } = {}) {
      const box = nodo('div', 'ga-righe');
      for (const id of ids) {
        const fb = feedbackConId(id);
        if (!fb) continue;
        const r = nodo('button', 'mg-item ga-riga');
        r.dataset.id = id;
        const num = FB.formatNum(fb.seq, fb.subSeq);
        const titolo = fb.name || FB.fallbackName(fb.text) || '(senza titolo)';
        const inizio = prima(id);
        if (inizio) r.append(nodo('span', 'ga-riga-ora', inizio));
        if (num) r.append(nodo('span', 'mg-item-num', `#${num}`));
        r.append(nodo('span', 'mg-item-title', titolo));
        r.title = `${num ? `#${num} · ` : ''}${titolo}`;
        r.addEventListener('click', () => apriFeedbackDi(id, num));
        r.addEventListener('contextmenu', (e) => menuRiga(e));
        box.append(r);
      }
      return box;
    }

    // ── i feedback dietro un numero, con la loro categoria ──
    function apriElenco(a, { nome, ids }) {
      const elenco = a.giudizio ? { categorie: {}, app: a.id, voci: (fb) => vociCategoria(a, fb) } : {};
      mostraElenco(a.id, `${a.nome}, ${nome}`, () => ids, elenco);
      if (a.giudizio) leggiCategorie(pagina.elenco);
    }
    async function leggiCategorie(elenco) {
      const r = await chiedi('categorie', { id: elenco.app, ids: elenco.ids() });
      if (!r.ok || pagina.elenco !== elenco) return;
      elenco.categorie = r.categorie || {};
      renderList();
    }
    function vociCategoria(a, fb) {
      const ora = ((pagina.elenco && pagina.elenco.categorie && pagina.elenco.categorie[fb._id]) || {}).c;
      return a.giudizio.categorie.map((c) => c.nome).filter((c) => c !== ora).map((c) => ({
        testo: `È «${c}»`, icona: 'rename', titolo: 'La tua scelta vince su quella del modello.',
        azione: async () => {
          const r = await muovi('categoria', { id: a.id, feedbackId: fb._id, categoria: c });
          if (r.ok && pagina.elenco && pagina.elenco.app === a.id) leggiCategorie(pagina.elenco);
        },
      }));
    }

    // ── la vista aperta ──
    // I pezzi sono sempre gli stessi e cambiano di contenuto: chi sta scrivendo nel campo non perde il cursore.
    const vista = {};
    function costruisci() {
      const el = nodo('article', 'ga-vista ga-vista--scritta');
      vista.el = el;
      vista.titolo = nodo('h2', 'ga-titolo');
      vista.titolo.addEventListener('contextmenu', (e) => { e.preventDefault(); BOX.apri({ x: e.clientX, y: e.clientY, righe: vociScritta(S.attiva()) }); });
      vista.titolo.addEventListener('dblclick', () => rinomina());
      vista.capito = nodo('p', 'ga-capito');
      vista.capito.addEventListener('contextmenu', (e) => { e.preventDefault(); BOX.apri({ x: e.clientX, y: e.clientY, righe: vociScritta(S.attiva()) }); });
      vista.stato = nodo('div', 'ga-stato');
      vista.stato.setAttribute('role', 'status');
      vista.corpo = nodo('div', 'ga-corpo');
      const form = nodo('form', 'ga-campo');
      vista.cambia = nodo('input');
      Object.assign(vista.cambia, { type: 'text', placeholder: 'Cambia…', autocomplete: 'off' });
      vista.cambia.setAttribute('aria-label', 'Cosa cambiare in quest’app');
      vista.esito = nodo('p', 'ga-esito');
      form.append(vista.cambia, tastoInvia('Cambia'));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = S.attiva();
        const frase = vista.cambia.value.trim();
        if (!frase) return;
        vista.esito.textContent = '';
        const r = await muovi('cambia', { id, frase }, { muta: true });
        if (r.ok) { bozze.delete(id); if (S.attiva() === id) vista.cambia.value = ''; else toast(`«${r.nome}» è cambiata`, '', 6000, { testo: 'Apri', fai: () => selectTab(id) }); return; }
        // La frase resta dov'era: riprovare è premere di nuovo Invio.
        if (S.attiva() === id) vista.esito.textContent = r.error; else toast(r.error, 'err');
      });
      vista.cambia.addEventListener('input', () => { bozze.set(S.attiva(), vista.cambia.value); vista.esito.textContent = ''; });
      el.append(vista.titolo, vista.capito, vista.stato, vista.corpo, form, vista.esito);
    }
    const bozze = new Map();
    function tastoInvia(nome) {
      const b = nodo('button', 'ga-invia');
      b.type = 'submit';
      b.innerHTML = BOX.icona('invia', 18);
      b.title = nome;
      b.setAttribute('aria-label', nome);
      return b;
    }
    function mostraScritta(id) {
      if (!vista.el) costruisci();
      if (vista.id !== id) {
        vista.id = id;
        vista.firma = '';
        vista.firmaStato = '';
        vista.cambia.value = bozze.get(id) || '';
        vista.esito.textContent = '';
      }
      if (pannello.firstChild !== vista.el) pannello.replaceChildren(vista.el);
      aggiornaVista();
    }
    function aggiornaVista() {
      const a = dellaScheda(vista.id);
      if (!a || !vista.el || !vista.el.isConnected) return;
      if (!vista.titolo.querySelector('input') && vista.titolo.textContent !== a.nome) vista.titolo.textContent = a.nome;
      vista.capito.textContent = a.capito || a.domanda;
      vista.capito.title = `Hai chiesto: «${a.domanda}». L’ha scritta Filo il ${formatDate(a.creata)}.`;
      const firmaStato = JSON.stringify([a.scrive, a.proposta, a.errore, a.avanza, a.su, a.di, a.giudizio, a.al, controllata(a)]);
      if (firmaStato !== vista.firmaStato) { vista.firmaStato = firmaStato; vista.stato.replaceChildren(...stato(a)); }
      const firma = JSON.stringify(a.risultato);
      if (firma !== vista.firma) {
        vista.firma = firma;
        vista.corpo.replaceChildren(...(a.risultato ? D.risultato(a.risultato, { apri: (v) => apriElenco(a, v), righe: righeDi }) : a.errore ? [] : [nodo('p', 'ga-nota', 'Sta contando…')]));
      }
    }
    const tasto = (testo, fai, classe = 'sn-btn sn-btn-secondary') => { const b = nodo('button', classe, testo); b.addEventListener('click', fai); return b; };
    const conta = (n) => D.cifra(n);
    const dollari = (v) => window.SN_NUMERI.dollari(v);
    const riga = (...pezzi) => { const r = nodo('div', 'ga-stato-riga'); r.append(...pezzi.filter(Boolean)); return r; };

    const puntini = () => { const p = nodo('span', 'mg-eval-dots'); p.append(nodo('i'), nodo('i'), nodo('i')); return p; };

    function stato(a) {
      const out = [];
      if (a.scrive) out.push(riga(puntini(),nodo('span', '', 'Filo la sta riscrivendo…')));
      if (a.errore) {
        const t = nodo('span', 'ga-errore', `Non riesce a contare: ${a.errore}${a.risultato && a.al ? ` I numeri qui sotto sono delle ${D.quando(a.al)}.` : ''}`);
        if (a.dettaglio) t.title = a.dettaglio;
        out.push(riga(t, a.scrive ? null : tasto('Correggila', async (e) => { e.target.disabled = true; await muovi('correggi', { id: a.id }); })));
      }
      if (a.proposta) {
        out.push(riga(nodo('span', '', `Con queste categorie vanno riletti ${conta(a.proposta.n)} feedback${a.proposta.usd == null ? '' : `, circa ${dollari(a.proposta.usd)}`}.`),
          tasto('Rileggili', () => muovi('accetta', { id: a.id, si: true })), tasto('Lascia com’era', () => muovi('accetta', { id: a.id, si: false }))));
      }
      if (a.avanza) {
        const v = a.avanza;
        const b = nodo('div', 'ga-avanza');
        b.setAttribute('role', 'progressbar');
        b.setAttribute('aria-valuemax', String(v.di));
        b.setAttribute('aria-valuenow', String(v.fatti));
        b.style.setProperty('--ga-quota', `${v.di ? v.fatti / v.di * 100 : 0}%`);
        out.push(b, riga(nodo('span', 'ga-conta', `${conta(v.fatti)} di ${conta(v.di)}${v.usd == null ? '' : ` · circa ${dollari(v.usd)}`}${v.errore ? ` · ${v.errore}` : ''}`),
          tasto(v.ferma || v.errore ? 'Riprendi' : 'Ferma', () => muovi('ferma', { id: a.id, si: !(v.ferma || v.errore) }))));
      } else if (a.giudizio && a.su && !controllata(a)) {
        out.push(riga(nodo('span', '', 'Ha letto tutti i feedback. Ne controlli dieci?'), tasto('Controllane dieci', () => { segnaControllata(a); controlla(a); }), tasto('No', () => { segnaControllata(a); aggiornaVista(); })));
      }
      if (a.giudizio) {
        const c = nodo('div', 'ga-categorie');
        for (const k of a.giudizio.categorie) c.append(window.SN_SPIEGAZIONI.testoCon(document, k.nome, { parola: k.nome, testo: k.definizione }));
        if (a.di != null) c.append(nodo('span', 'ga-conta', `su ${conta(a.su)} di ${conta(a.di)} feedback${a.incerti ? `, ${conta(a.incerti)} non classificati` : ''}`));
        out.push(c);
      }
      return out;
    }

    // «Controllane dieci» si chiede una volta per giudizio: rifarlo a ogni apertura sarebbe un richiamo.
    const controllate = () => { try { return JSON.parse(localStorage.getItem(CHIAVE_CONTROLLATE)) || []; } catch (_) { return []; } };
    const controllata = (a) => !a.giudizio || controllate().includes(a.giudizio.id);
    function segnaControllata(a) { try { localStorage.setItem(CHIAVE_CONTROLLATE, JSON.stringify([...controllate(), a.giudizio.id])); } catch (_) {} }
    async function controlla(a) {
      const ids = pagina.allFeedbacks.map((f) => f._id);
      const r = await chiedi('categorie', { id: a.id, ids });
      const letti = ids.filter((id) => r.ok && r.categorie[id] && !r.categorie[id].m && r.categorie[id].c !== NON_CLASSIFICATO);
      // Presi lungo tutto lo storico, così dicono anche dei vecchi.
      const passo = Math.max(1, letti.length / DA_CONTROLLARE);
      const dieci = Array.from({ length: Math.min(DA_CONTROLLARE, letti.length) }, (_, i) => letti[Math.floor(i * passo)]);
      apriElenco(a, { nome: 'da controllare', ids: dieci });
    }

    function rinomina() {
      const a = dellaScheda(vista.id);
      if (!a || vista.titolo.querySelector('input')) return;
      const campo = nodo('input');
      Object.assign(campo, { type: 'text', value: a.nome });
      campo.setAttribute('aria-label', 'Nome dell’app');
      vista.titolo.replaceChildren(campo);
      campo.focus();
      campo.select();
      let fatto = false;
      const chiudi = (salva) => {
        if (fatto) return;
        fatto = true;
        const nome = campo.value.trim();
        vista.titolo.textContent = salva && nome ? nome : a.nome;
        if (salva && nome && nome !== a.nome) muovi('rinomina', { id: a.id, nome });
      };
      campo.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); chiudi(true); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); chiudi(false); }
      });
      campo.addEventListener('blur', () => chiudi(true));
    }

    // ── «Cosa vuoi sapere?», in cima all'elenco di tutte le app ──
    const testaNuova = nodo('form', 'ga-nuova');
    const domanda = nodo('input');
    Object.assign(domanda, { type: 'text', placeholder: 'Cosa vuoi sapere?', autocomplete: 'off' });
    domanda.setAttribute('aria-label', 'Cosa vuoi sapere? Filo ne fa un’app');
    const esito = nodo('div', 'ga-esito');
    esito.setAttribute('role', 'status');
    const campo = nodo('div', 'ga-campo');
    campo.append(domanda, tastoInvia('Fanne un’app'));
    testaNuova.append(campo, esito);
    let scrivendo = false;
    testaNuova.addEventListener('submit', (e) => { e.preventDefault(); nuovaApp(domanda.value, false); });
    domanda.addEventListener('input', () => { if (!scrivendo) esito.replaceChildren(); });
    async function nuovaApp(frase, comunque) {
      if (scrivendo || !String(frase).trim()) return;
      scrivendo = true;
      const tempo = Date.now();
      const attesa = nodo('span', 'ga-conta');
      const dici = () => { attesa.textContent = `Filo la sta scrivendo… ${Math.round((Date.now() - tempo) / 1000)} s`; };
      dici();
      const orologio = setInterval(dici, 1000);
      esito.replaceChildren(attesa);
      const r = await muovi('nuova', { frase, nuova: comunque }, { muta: true });
      clearInterval(orologio);
      scrivendo = false;
      const aperto = testaNuova.isConnected && testaNuova.getClientRects().length > 0;
      if (!r.ok) {
        // La frase resta nel campo: riprovare non costringe a riscriverla.
        esito.replaceChildren(nodo('span', 'ga-errore', r.error), tasto('Riprova', () => nuovaApp(domanda.value, comunque)));
        if (!aperto) toast(r.error, 'err', 8000, { testo: 'Riprova', fai: () => mostraTutteLeApp() });
        return;
      }
      if (r.gia) {
        const apri = () => { esito.replaceChildren(); mostraTutteLeApp(false); selectTab(r.gia); };
        esito.replaceChildren(nodo('span', '', `C’è già: ${r.nome}`), tasto('Apri', apri), tasto('Fanne una nuova', () => nuovaApp(frase, true)));
        if (!aperto) toast(`C’è già: ${r.nome}`, '', 8000, { testo: 'Apri', fai: apri });
        return;
      }
      esito.replaceChildren();
      domanda.value = '';
      if (aperto) { mostraTutteLeApp(false); selectTab(r.id); } else toast(`«${r.nome}» è nella barra`, '', 8000, { testo: 'Apri', fai: () => selectTab(r.id) });
    }

    // ── le eliminate, in fondo all'elenco ──
    const codaEliminate = nodo('div', 'gp-gruppo ga-eliminate');
    let eliminateDisegnate = '';
    function disegnaEliminate() {
      const via = app.filter((a) => a.eliminata).sort((x, y) => y.eliminata - x.eliminata);
      codaEliminate.hidden = !via.length;
      const firma = JSON.stringify(via.map((a) => [a.id, a.nome]));
      if (firma === eliminateDisegnate) return;
      eliminateDisegnate = firma;
      const voci = nodo('div', 'ev-griglia');
      for (const a of via) {
        const b = nodo('button', 'gp-voce ev-voce');
        b.append(nodo('span', 'ev-nome', a.nome), nodo('span', 'gp-voce-conto', 'Rimetti'));
        b.title = a.capito || a.domanda;
        b.addEventListener('click', () => muovi('rimetti', { id: a.id }));
        voci.append(b);
      }
      codaEliminate.replaceChildren(nodo('h2', 'ev-titolo', 'Eliminate'), voci);
    }

    document.addEventListener('mg-scheda', (e) => { if (scritta(e.detail.tab)) mostraScritta(e.detail.tab); });
    window.filo?.onBroadcast?.((m) => { if (m && m.type === window.SN_MSG.MSG.GESTIONE_APP_CAMBIATA && pagina.isAdmin) leggiScritte(); });

    function dimenticaScritte() { app = []; letture += 1; if (scritta(S.attiva())) pannello.replaceChildren(); }

    return {
      leggiScritte, annullaScritta, vociScritta, spiegaScritta, righeDi, dellaScheda, disegnaEliminate, testaNuova, codaEliminate, dimenticaScritte,
      get scritte() { return vive(); },
      get copiaSulPc() { return copia; },
      get mosseInVolo() { return inVolo; },
      get alCambioScritte() { return alCambio; },
      set alCambioScritte(v) { alCambio = v; },
    };
  }

  window.SN_MANAGE_APP_SCRITTE = { init };
})();
