// La griglia di app di Gestione (#4302): com'è fatta ogni app, le viste «Oggi» e «Fusioni», Ctrl+Z, e quando si accende.
// Il componente è quello della barra destra (pannelloDestro.js). Tocca il DOM solo dentro init(pagina), che manage.js
// chiama. Prove: tests/manage-griglia.spec.mjs.

(function () {
  'use strict';

  const APP = 'gestione';
  const CHIAVE_PASSO = 'filo_manage_passo_fusioni';
  // I conti che chiedono una lettura loro non si rifanno più spesso di così.
  const RILEGGI_MS = 10 * 60 * 1000;
  // Le fusioni che l'elenco disegna per volta: due anni sono migliaia di righe.
  const RIGHE_PER_VOLTA = 200;
  const ANNULLI = 50;
  // Lista, dettaglio e mittente ai loro minimi: con meno spazio la griglia esce dal bordo invece di stare ferma.
  const MIN_PAGINA = 720;
  const ICONE = Object.freeze({
    domande: 'question', 'domande-smistamento': 'sort', 'domande-lavoro': 'hourglass', 'domande-automatiche': 'sparkles', 'domande-archivio': 'folder',
    cerca: 'search', waiting: 'bell', inbox: 'mailOpen', priorita: 'sliders', oggi: 'calendar', fusioni: 'checklist', aggiornato: 'reload', queue: 'list',
    resolved: 'checkAll', archived: 'archive', fbstats: 'target', stats: 'pause', automation: 'repeat', compiti: 'note', ricorrenti: 'alarm', crediti: 'credits',
    log: 'history', utenti: 'user', contatori: 'timer', predefiniti: 'models', partenze: 'options',
  });
  // I filtri dei feedback letti dicono a quando risalgono: queste app contano la lista.
  const DELLA_LISTA = Object.freeze(['waiting', 'inbox', 'queue', 'resolved', 'archived', 'priorita', 'oggi', 'fusioni']);

  function init(pagina) {
    const {
      MR, toast, sendToMain, selectTab, mostraElenco, apriOTorna, indietro, refreshFromRemote, live, opzSezioni, sezioniAttendibili, loadHitCap,
      leggiScritte, annullaScritta, vociScritta, spiegaScritta, righeDi, dellaScheda, disegnaEliminate, testaNuova, codaEliminate, dimenticaScritte,
    } = pagina;
    const S = window.SN_MANAGE_SCHEDA;
    const D = window.SN_MANAGE_APP_DISEGNI;
    const C = window.SN_CONTI_GESTIONE;
    const P = window.SN_PANNELLI_APP;
    const M = window.SN_MSG.MSG;
    const BOX = window.SN_FOTO_BOX;
    const { nodo } = D;
    const cat = P.catalogo(APP);
    const pannello = document.getElementById('panel-app');

    let acceso = false;
    let avanzamento = '';
    let aggiorno = false;
    const contoDi = (id) => S.conto(id) || {};
    const griglia = () => (acceso && barra ? barra.griglia() : null);
    const aggiorna = () => { const g = griglia(); if (g) g.aggiorna(); };

    // ── com'è fatta ogni app ──
    const definizioni = {};
    const aperta = (id) => S.attiva() === id;
    const senzaRete = () => !navigator.onLine || (!pagina.inLettura && live.ferma());
    const lettoAlle = () => (pagina.dataLoaded && live.okAt() ? ` · letto alle ${D.quando(live.okAt())}` : '');
    function usa(id) {
      const g = griglia();
      if (g && g.elencoAperto()) g.mostraElenco(false);
      if (id === 'aggiornato') aggiornaOra(); else apriOTorna(id);
    }
    // La cella si rifà solo se cambia ciò che mostra: un ridisegno sotto il puntatore farebbe sparire il clic.
    function cellaViva(host, firma, disegna) {
      let era = null;
      return () => {
        const f = JSON.stringify(firma());
        if (f === era) return;
        era = f;
        for (const n of [...host.children]) if (!n.classList.contains('gp-angolo')) n.remove();
        host.prepend(disegna());
      };
    }
    function spiega(e) {
      const c = contoDi(e.id);
      if (e.id === 'aggiornato') return spiegaAggiornato();
      return `${e.nome}: ${c.titolo || e.cosa}${c.arrivi ? ' · ne sono arrivati di nuovi' : ''}${DELLA_LISTA.includes(e.id) ? lettoAlle() : ''}`;
    }
    for (const e of cat.elementi) {
      definizioni[e.id] = {
        fuori: true,
        icona: ICONE[e.id],
        nome: () => spiega(e),
        usa: () => usa(e.id),
        acceso: () => aperta(e.id),
        // Quattro numeri in una voce dell'elenco manderebbero a capo il nome: lì li dice l'hover.
        conto: () => (e.id === 'aggiornato' ? testoAggiornato() : e.id === 'priorita' ? '' : contoDi(e.id).testo || ''),
        voci: () => [[{ nome: e.id === 'aggiornato' ? 'Aggiorna adesso' : 'Apri', icona: e.id === 'aggiornato' ? 'reload' : 'openTab', fa: () => (e.id === 'aggiornato' ? aggiornaOra() : selectTab(e.id)) }]],
        disegna: (host, misura, aiuti) => (SPECIALI[e.id] ? SPECIALI[e.id](host, misura, aiuti) : cellaNormale(host, e, misura)),
      };
    }
    function cellaNormale(host, e, misura) {
      const grande = misura !== '1x1';
      return cellaViva(host, () => [contoDi(e.id), pagina.dataLoaded], () => {
        const c = contoDi(e.id);
        // Zero è una risposta: nell'app che conta ciò che aspetta te la dice una frase.
        if (e.id === 'waiting' && grande && c.testo === '0') return D.cella({ nome: e.nome, grande, vuoto: 'Niente ti aspetta' });
        const senzaNumero = grande || DELLA_LISTA.includes(e.id) ? '—' : '';
        return D.cella({ numero: c.testo || senzaNumero, nome: e.nome, icona: BOX.icona(ICONE[e.id], 26), urgente: !!c.urgente, arrivi: !!c.arrivi, grande });
      });
    }

    const SPECIALI = {
      cerca: (host, misura) => {
        if (misura !== '1x1') host.classList.add('ga-cerca');
        return cellaViva(host, () => 1, () => {
          if (misura === '1x1') return D.cella({ nome: 'Cerca', icona: BOX.icona('search', 26) });
          const c = nodo('span', 'ga-cella ga-cella--cerca');
          c.innerHTML = BOX.icona('search', 18);
          c.append(nodo('span', '', 'Numero o parole'));
          return c;
        });
      },
      aggiornato: (host) => cellaViva(host, () => testoAggiornato(), () => D.cella({ numero: testoAggiornato(), nome: 'Aggiornato' })),
      priorita: cellaPriorita,
      oggi: (host, misura) => cellaViva(host, () => contoDi('oggi').dati || null, () => {
        const d = contoDi('oggi').dati || {};
        if (misura === '1x1') return D.cella({ numero: D.cifra(d.arrivati), nome: 'arrivati oggi' });
        const c = nodo('span', 'ga-cella ga-cella--tre');
        for (const [k, nome] of OGGI) { const t = nodo('span', 'ga-terzo'); t.append(nodo('span', 'ga-numero', D.cifra(d[k])), nodo('span', 'ga-nome', nome)); c.append(t); }
        return c;
      }),
      fusioni: (host, misura) => cellaViva(host, () => contoDi('fusioni').dati || null, () => {
        const v = contoDi('fusioni').dati;
        if (!v) return D.cella({ nome: 'Fusioni', numero: '—', grande: misura !== '1x1' });
        const voci = v.map((valore, i) => ({ valore, parziale: i === v.length - 1 }));
        return D.conGrafico('Fusioni', D.colonne(misura === '1x1' ? voci.slice(-7) : voci, { piccolo: true }), misura === '1x1' ? '' : D.cifra(v[v.length - 1]));
      }),
    };

    // ── le code per priorità: ogni numero apre i suoi ──
    function fila() { return sezioniAttendibili() ? MR.listForManageTab(pagina.allFeedbacks, 'queue', opzSezioni({ livelli: [] })) : []; }
    const daQuanto = (t) => { const g = Math.floor((Date.now() - t) / 86400000); return g >= 1 ? `${g} giorn${g === 1 ? 'o' : 'i'}` : 'meno di un giorno'; };
    const apriCoda = (p) => mostraElenco('queue', `Fila, priorità ${p}`, () => C.code(fila())[p].ids);
    function cellaPriorita(host, misura, aiuti) {
      const piccola = misura === '1x1';
      const c = nodo('span', `ga-cella ga-cella--code${piccola ? ' ga-cella--code-piccola' : ''}`);
      const pezzi = C.PRIORITA.map((p) => {
        // In una cella sola quattro bersagli sarebbero troppo piccoli: lì il clic apre la Fila.
        const b = nodo(piccola ? 'span' : 'button', 'ga-coda');
        b.dataset.prio = String(p);
        const n = nodo('span', 'ga-coda-numero');
        const punti = nodo('span', 'ga-punti');
        for (let i = 0; i < Math.max(1, p); i += 1) punti.append(nodo('i'));
        b.append(n, punti);
        if (!piccola) {
          b.addEventListener('click', () => { const g = griglia(); if (g) g.mostraElenco(false); apriCoda(p); });
          aiuti.nomina(b, () => detto(p));
        }
        c.append(b);
        return [p, b, n];
      });
      const detto = (p) => {
        const d = (contoDi('priorita').dati || {})[p];
        return d ? `Priorità ${p}: ${d.n}${d.dal ? `, il più vecchio aspetta da ${daQuanto(d.dal)}` : ''}` : `Priorità ${p}: non si sa`;
      };
      host.prepend(c);
      return () => {
        const d = contoDi('priorita').dati || {};
        for (const [p, b, n] of pezzi) {
          n.textContent = d[p] ? D.cifra(d[p].n) : '—';
          if (!piccola) { b.disabled = !d[p] || !d[p].n; b.setAttribute('aria-label', detto(p)); }
        }
      };
    }

    // ── a quando risale ciò che si vede ──
    function testoAggiornato() {
      if (avanzamento) return avanzamento;
      if (aggiorno) return '…';
      if (senzaRete()) return 'senza rete';
      return pagina.dataLoaded && live.okAt() ? D.quandoBreve(live.okAt()) : '—';
    }
    function spiegaAggiornato() {
      const k = pagina.copiaSulPc;
      const mb = k.byte ? `, ${Math.max(1, Math.round(k.byte / 1048576))} MB` : '';
      return [`Aggiornato${pagina.dataLoaded && live.okAt() ? ` alle ${D.quando(live.okAt())}` : ''}`, `${D.cifra(pagina.dataLoaded ? pagina.allFeedbacks.length : k.n || null)} feedback sul PC${mb}`].join(' · ');
    }
    async function aggiornaOra() {
      if (aggiorno) return;
      aggiorno = true;
      aggiorna();
      const r = await refreshFromRemote({ force: true }).catch(() => null);
      aggiorno = false;
      aggiorna();
      if (!r || senzaRete()) toast('Non riesco ad aggiornare: controlla la rete e riprova.', 'err', 6000, { testo: 'Riprova', fai: aggiornaOra });
    }
    let spegniAvanzamento = null;
    window.filo?.onBroadcast?.((m) => {
      if (!m || m.type !== (M.FEEDBACK_LISTA_AVANZAMENTO || 'feedback_lista_avanzamento') || !(m.di > 0)) return;
      avanzamento = m.fatte >= m.di ? '' : `${Math.floor(m.fatte / m.di * 100)}%`;
      clearTimeout(spegniAvanzamento);
      spegniAvanzamento = setTimeout(() => { avanzamento = ''; aggiorna(); }, 5000);
      aggiorna();
    });
    for (const ev of ['online', 'offline']) window.addEventListener(ev, aggiorna);

    // ── i conti delle app nuove, dalla lista che è già nella pagina ──
    const OGGI = [['arrivati', 'arrivati'], ['risolti', 'risolti'], ['fusi', 'fusi']];
    let timerConti = null;
    // Un giro dal vivo ridisegna più volte di fila: i conti si rifanno una volta sola, dopo.
    function contiCambiati() {
      if (timerConti || !acceso) return;
      timerConti = setTimeout(() => { timerConti = null; rifaiConti(); }, 60);
    }
    function rifaiConti() {
      if (!acceso || !pagina.dataLoaded) return;
      const adesso = Date.now();
      const incompleto = loadHitCap();
      if (sezioniAttendibili() && !incompleto) {
        const k = C.code(fila());
        S.scriviConto('priorita', {
          testo: C.PRIORITA.map((p) => k[p].n).join(' · '),
          titolo: `priorità ${C.PRIORITA.map((p) => `${p}: ${k[p].n}`).join(', ')}`,
          dati: Object.fromEntries(C.PRIORITA.map((p) => [p, { n: k[p].n, dal: k[p].dal }])),
        });
        const o = C.oggi(pagina.allFeedbacks, adesso);
        S.scriviConto('oggi', {
          testo: D.cifra(o.arrivati.n), titolo: `${OGGI.map(([c, nome]) => `${o[c].n} ${nome}`).join(', ')}`,
          dati: Object.fromEntries(OGGI.map(([c]) => [c, o[c].n])),
        });
        const f = C.fusioni(pagina.allFeedbacks, { passo: 'giorno', quanti: C.GIORNI_IN_PICCOLO, adesso });
        const ultima = f[f.length - 1].valore;
        S.scriviConto('fusioni', { testo: D.cifra(ultima), titolo: ultima === null ? 'le fusioni degli ultimi 14 giorni' : `${ultima} oggi, le barre sono gli ultimi 14 giorni`, dati: f.map((v) => v.valore) });
      } else for (const id of ['priorita', 'oggi', 'fusioni']) S.scriviConto(id, null);
      diAmbiente();
      if (aperta('oggi') && !pagina.elenco) disegnaOggi();
      if (aperta('fusioni') && !pagina.elenco) disegnaFusioni();
    }

    // Le app scritte da Filo contano nel main: senza ciò che le liste sanno di versioni, fusioni e lavori locali
    // darebbero numeri diversi da quelli di Fila e Ricevuti.
    let ambienteDetto = '';
    async function diAmbiente() {
      const { releasedVersion, fusioni, fusioniLette, locali, lavoriServer } = opzSezioni();
      if (!fusioniLette) return;
      const dati = { releasedVersion, fusioni: { pending: fusioni.pending, failed: fusioni.failed, recent: fusioni.recent }, locali, lavoriServer };
      const firma = JSON.stringify(dati);
      if (firma === ambienteDetto) return;
      ambienteDetto = firma;
      const r = await sendToMain({ type: M.GESTIONE_APP, op: 'ambiente', ...dati }).catch(() => null);
      if (!(r && r.ok) && ambienteDetto === firma) ambienteDetto = '';
    }

    // I numeri che hanno una lettura loro si chiedono solo se qualcuno li guarda.
    const PIGRI = { crediti: () => window.__mgCrediti, compiti: () => window.__mgCompiti, utenti: () => window.__mgUtenti };
    const chiesti = {};
    function chiediPigri() {
      const g = griglia();
      if (!g || document.hidden) return;
      const nella = new Set(barra.stato().griglia.map((p) => p.id));
      for (const [id, di] of Object.entries(PIGRI)) {
        if (!(nella.has(id) || g.elencoAperto()) || Date.now() - (chiesti[id] || 0) < RILEGGI_MS) continue;
        const parte = di();
        if (!parte || !parte.carica) continue;
        chiesti[id] = Date.now();
        Promise.resolve().then(() => parte.carica()).catch(() => {});
      }
    }
    setInterval(() => { if (!acceso || document.hidden) return; chiediPigri(); contiCambiati(); aggiorna(); }, 60 * 1000);

    // ── le app scritte da Filo ──
    function definizioneScritta(id) {
      const a = () => dellaScheda(id) || { nome: '', risultato: null };
      return {
        fuori: true,
        icona: 'sparkles',
        titolo: () => a().nome,
        nome: () => spiegaScritta(a()),
        usa: () => usa(id),
        acceso: () => aperta(id),
        conto: () => { const r = a().risultato; return r && r.numero ? D.conUnita(r.numero.valore, r.numero.unita) : ''; },
        voci: () => vociScritta(id),
        disegna: (host, misura) => cellaViva(host, () => [a().nome, a().risultato, percento(a()), vecchio(a()), !!a().errore], () => {
          const v = a();
          const p = percento(v);
          if (p) return D.cella({ numero: p, nome: v.nome, grande: misura !== '1x1' });
          return D.inPiccolo(v.risultato, { nome: v.nome, misura, icona: v.errore && !v.risultato ? '' : BOX.icona('sparkles', 26), vecchio: vecchio(v) });
        }),
      };
    }
    // Mentre Filo legge lo storico per la prima volta il risultato non c'è ancora, e si vede a che punto è. Dopo no: un
    // feedback nuovo da classificare non toglie la risposta che c'è.
    function percento(a) {
      const v = a.avanza;
      return v && !a.intero && !v.nuova && !v.ferma && !v.errore && !a.errore ? `${Math.floor(v.fatti / Math.max(1, v.di) * 100)}%` : '';
    }
    // Perché il numero non è quello di adesso, in due parole: di quando è, o su quanti feedback è fatto. '' se è buono.
    function vecchio(a) {
      if (a.errore) return a.risultato && a.al ? D.quandoBreve(a.al) : 'non riesce';
      const v = a.avanza;
      return v && !a.intero && !v.nuova && (v.ferma || v.errore) ? `${D.cifra(v.fatti)} di ${D.cifra(v.di)}` : '';
    }
    function scritteCambiate() {
      const ids = pagina.scritte.map((a) => a.id);
      for (const id of Object.keys(definizioni)) if (P.eScritta(id) && !ids.includes(id)) delete definizioni[id];
      for (const id of ids) if (!definizioni[id]) definizioni[id] = definizioneScritta(id);
      disegnaEliminate();
      const g = griglia();
      // I posti di un'app arrivata adesso c'erano già nello stato: si ridisegna da lì.
      if (g) g.disegna(barra.stato().griglia);
    }
    pagina.alCambioScritte = scritteCambiate;

    // ── Ctrl+Z: una pila sola, per la griglia e per le app scritte ──
    const mosse = [];
    let ultima = null;
    let annullando = false;
    // Dalla prima mossa Ctrl+Z è di questa pagina: senza il segno il content script tornerebbe alla pagina di prima.
    const ricordaMossa = (m) => { mosse.push(m); if (mosse.length > ANNULLI) mosse.shift(); document.documentElement.dataset.filoCtrlZ = 'pagina'; };
    const mostraTutteLeApp = (si = true) => { const g = griglia(); if (g) g.mostraElenco(si); };
    function grigliaCambiata() {
      const ora = barra.stato().griglia;
      const testo = JSON.stringify(ora);
      if (ultima !== null && ultima !== testo && !annullando && !pagina.mosseInVolo) ricordaMossa({ griglia: JSON.parse(ultima) });
      ultima = testo;
    }
    async function annulla() {
      const m = mosse.pop();
      if (!m) return;
      annullando = true;
      try {
        if (m.griglia) await barra.mossa({ op: 'disponi', griglia: m.griglia }); else await annullaScritta(m.n);
      } finally { annullando = false; }
      toast('Annullato', '', 2000);
    }
    window.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || String(e.key).toLowerCase() !== 'z' || e.defaultPrevented || !acceso || !mosse.length) return;
      const el = document.activeElement;
      // In un campo con del testo Ctrl+Z è del campo.
      if (el && (el.isContentEditable || (/^(INPUT|TEXTAREA)$/.test(el.tagName) && el.value))) return;
      e.preventDefault();
      annulla();
    });

    // ── la vista «Oggi» ──
    let vistaOggi = null;
    function disegnaOggi() {
      const o = pagina.dataLoaded ? C.oggi(pagina.allFeedbacks, Date.now()) : null;
      const sapute = (contoDi('oggi').dati) || {};
      if (!vistaOggi) {
        const el = nodo('article', 'ga-vista ga-vista--oggi');
        el.append(nodo('h2', 'ga-titolo', 'Oggi'));
        const tre = nodo('div', 'ga-tre');
        vistaOggi = { el, pezzi: OGGI.map(([k, nome]) => {
          const b = nodo('button', 'ga-grande');
          const n = nodo('span', 'ga-gigante');
          const ieri = nodo('span', 'ga-ieri');
          b.append(n, nodo('span', 'ga-grande-nome', nome), ieri);
          b.addEventListener('click', () => mostraElenco('oggi', `${nome.charAt(0).toUpperCase()}${nome.slice(1)} oggi`, () => C.oggi(pagina.allFeedbacks, Date.now())[k].ids));
          tre.append(b);
          return [k, b, n, ieri];
        }) };
        el.append(tre);
      }
      for (const [k, b, n, ieri] of vistaOggi.pezzi) {
        n.textContent = D.cifra(o ? o[k].n : sapute[k]);
        ieri.textContent = `ieri a quest’ora ${o ? o[k].ieri : '—'}`;
        b.disabled = !o || !o[k].n;
      }
      if (pannello.firstChild !== vistaOggi.el) pannello.replaceChildren(vistaOggi.el);
    }

    // ── la vista «Fusioni» ──
    const PASSI = [['giorno', 'Giorno'], ['settimana', 'Settimana'], ['mese', 'Mese']];
    let passo = (() => { try { const p = localStorage.getItem(CHIAVE_PASSO); return C.PASSI[p] ? p : 'giorno'; } catch (_) { return 'giorno'; } })();
    let vistaFusioni = null;
    let quante = RIGHE_PER_VOLTA;
    const fusioniDi = (p) => C.fusioni(pagina.allFeedbacks, { passo: p, adesso: Date.now() });
    function disegnaFusioni() {
      if (!vistaFusioni) {
        const el = nodo('article', 'ga-vista ga-vista--fusioni');
        const testa = nodo('div', 'ga-vista-testa');
        const scelte = nodo('div', 'ga-scelte');
        scelte.setAttribute('role', 'group');
        scelte.setAttribute('aria-label', 'Un conto per');
        const tasti = PASSI.map(([p, nome]) => {
          const b = nodo('button', 'mg-chip', nome);
          b.addEventListener('click', () => { passo = p; quante = RIGHE_PER_VOLTA; try { localStorage.setItem(CHIAVE_PASSO, p); } catch (_) {} disegnaFusioni(); });
          scelte.append(b);
          return [p, b];
        });
        testa.append(nodo('h2', 'ga-titolo', 'Fusioni'), scelte);
        vistaFusioni = { el, tasti, grafico: nodo('div'), elenco: nodo('div'), firma: '' };
        el.append(testa, vistaFusioni.grafico, vistaFusioni.elenco);
      }
      for (const [p, b] of vistaFusioni.tasti) { b.classList.toggle('mg-chip--on', p === passo); b.setAttribute('aria-pressed', String(p === passo)); }
      if (pannello.firstChild !== vistaFusioni.el) pannello.replaceChildren(vistaFusioni.el);
      if (!pagina.dataLoaded) { vistaFusioni.firma = ''; vistaFusioni.grafico.replaceChildren(nodo('p', 'ga-nota', 'I feedback non sono ancora arrivati.')); vistaFusioni.elenco.replaceChildren(); return; }
      const voci = fusioniDi(passo);
      const firma = JSON.stringify([passo, quante, voci.map((v) => [v.nome, v.valore])]);
      if (firma === vistaFusioni.firma) return;
      vistaFusioni.firma = firma;
      const scelto = passo;
      vistaFusioni.grafico.replaceChildren(D.grafico(voci, {
        alClic: (v) => mostraElenco('fusioni', `Fusioni, ${v.nome}`, () => (fusioniDi(scelto).find((x) => x.nome === v.nome) || v).ids),
      }));
      const tutte = voci.flatMap((v) => v.fusioni).sort((a, b) => b.t - a.t);
      const oraDi = new Map();
      for (const x of tutte.slice(0, quante)) for (const id of x.ids) if (!oraDi.has(id)) oraDi.set(id, x.t);
      const altre = tutte.length - quante;
      const b = altre > 0 ? nodo('button', 'sn-btn sn-btn-secondary', `Mostra altre ${Math.min(altre, RIGHE_PER_VOLTA)}`) : null;
      if (b) b.addEventListener('click', () => { quante += RIGHE_PER_VOLTA; disegnaFusioni(); });
      vistaFusioni.elenco.replaceChildren(...(tutte.length ? [righeDi([...oraDi.keys()], { prima: (id) => D.quando(oraDi.get(id)) }), ...(b ? [b] : [])] : []));
    }
    document.addEventListener('mg-scheda', (e) => {
      if (e.detail.tab === 'oggi') disegnaOggi();
      if (e.detail.tab === 'fusioni') disegnaFusioni();
      aggiorna();
    });

    // ── accesa solo per chi gestisce Filo ──
    let spinta = 0;
    const barra = window.SN_PANNELLO_DESTRO.crea({
      app: APP,
      spento: true,
      minimo: MIN_PAGINA,
      elementi: definizioni,
      menu: { apri: BOX.apri, aperto: BOX.aperto, icona: BOX.icona },
      avviso: (t, o) => toast(t, '', 8000, o && o.azione && { testo: o.azione.etichetta, fai: o.azione.fa }),
      elenco: { testa: testaNuova, coda: codaEliminate, altre: () => pagina.scritte.map((a) => ({ id: a.id, gruppo: 'mie', nome: a.nome })) },
      suCambio: (b) => {
        if (!acceso || !b || !b.app) return;
        if (b.griglia()) { grigliaCambiata(); chiediPigri(); }
        // Le colonne della lista si rimisurano: lo spazio è cambiato senza che cambiasse la finestra.
        if (b.spinta() !== spinta) { spinta = b.spinta(); requestAnimationFrame(() => window.dispatchEvent(new Event('resize'))); }
      },
    });
    /** Accende o spegne la griglia: chi non gestisce Filo non ne vede i numeri. */
    async function accendiGriglia(si) {
      if (si === acceso) return;
      if (!si) {
        acceso = false;
        barra.cambiaApp('');
        S.dimenticaConti();
        dimenticaScritte();
        mosse.length = 0;
        delete document.documentElement.dataset.filoCtrlZ;
        ultima = null;
        return;
      }
      S.riprendiConti();
      // I posti e le app scritte arrivano insieme, così la griglia nasce intera. Il main li ha già in mano.
      const [posti] = await Promise.all([sendToMain({ type: M.PANNELLO_APP_LEGGI, app: APP }).catch(() => null), leggiScritte()]);
      if (!pagina.isAdmin || acceso) return;
      acceso = true;
      barra.cambiaApp(APP, definizioni, { prima: posti && posti.stato });
      ultima = JSON.stringify(barra.stato().griglia);
      scritteCambiate();
      contiCambiati();
      chiediPigri();
    }
    S.collega({ avvisa: () => { if (!acceso) return; S.tieniConti(); aggiorna(); } });

    // La chat apre un'app nella pagina già aperta.
    window.filo?.onBroadcast?.((m) => {
      if (!m || m.type !== M.GESTIONE_APP_APRI || !acceso || !m.id) return;
      mostraTutteLeApp(false);
      if (m.id === 'aggiornato') aggiornaOra(); else selectTab(String(m.id));
    });

    return {
      contiCambiati, accendiGriglia, ricordaMossa, mostraTutteLeApp,
      get appBarra() { return barra; },
    };
  }

  window.SN_MANAGE_APP = { init };
})();
