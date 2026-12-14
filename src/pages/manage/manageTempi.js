// Scheda Contatori di Gestione, tempi di risposta (#3181): gli elementi di Filo e le attese fra più viste dal più pesante
// (quante volte per la quota sopra la soglia del lento), con la classe del computer e il confronto fra due versioni. Legge con la
// scelta di manageContatori.js; somme e soglia: src/main/services/contatoriTempiSomme.js. Prove: tests/manage-tempi.spec.mjs.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const TEMPI = MSG.CONTATORI_TEMPI || 'contatori_tempi';
  const $ = (id) => document.getElementById(id);
  const sez = $('mgCtTempi');
  if (!sez) return;
  const el = { classe: $('mgCtTempiClasse'), confronto: $('mgCtTempiConfronto'), guasto: $('mgCtTempiGuasto'), tabella: $('mgCtTempiTabella') };

  const SCELTA_KEY = 'filo_manage_tempi_scelta';
  const SOTTO = 'meno di 5';
  const SPIEGA_SOTTO = 'Contato su meno di cinque copie di Filo: il numero non si mostra, per non leggere il comportamento di un tester.';
  // Fasce e classi vengono dagli elenchi dei contatori: qui solo come si leggono.
  const T = window.SN_CONTATORI_TEMPI;
  const durata = (ms) => (ms < 1000 ? `${ms} ms` : `${String(ms / 1000).replace('.', ',')} s`);
  const FASCE = T.FASCE.map(([, fino], i) => (Number.isFinite(fino) ? `fino a ${durata(fino)}` : `oltre ${durata(T.FASCE[i - 1][1])}`));
  const classi = (campo, fasce, nome, oltre, ignota) => [
    ...fasce.map(([k, fino]) => [`${campo}:${k}`, Number.isFinite(fino) ? nome(fino) : oltre(fasce[fasce.length - 2][1])]),
    [`${campo}:${T.IGNOTA}`, ignota],
  ];
  const CLASSI = [
    ['', 'Tutti i computer'],
    ...classi('ram', T.RAM, (n) => `Memoria fino a ${n} GB`, (n) => `Memoria oltre ${n} GB`, 'Memoria non nota'),
    ...classi('core', T.CORE, (n) => `Fino a ${n} processori`, (n) => `Oltre ${n} processori`, 'Processori non noti'),
  ];
  const GESTI = { clic: 'clic', destro: 'tasto destro', tasto: 'tasto', rilascio: 'trascinamento rilasciato' };
  const ETA = { m1: 'ferma da meno di un minuto', m10: 'ferma fino a 10 minuti', h1: 'ferma fino a un’ora', h6: 'ferma fino a 6 ore', g1: 'ferma fino a un giorno', oltre: 'ferma da più di un giorno' };
  const VERSI = { apri: 'apertura', chiudi: 'chiusura' };

  let scelta = leggiScelta();
  let tempi = null;
  let lettura = 0;
  let espansi = false;

  function leggiScelta() {
    try {
      const v = JSON.parse(localStorage.getItem(SCELTA_KEY) || 'null');
      const classe = v && CLASSI.some(([k]) => k === v.classe) ? v.classe : '';
      const confronto = v && typeof v.confronto === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,6}$/.test(v.confronto) ? v.confronto : '';
      return { classe, confronto };
    } catch (_) { return { classe: '', confronto: '' }; }
  }
  function salvaScelta() { try { localStorage.setItem(SCELTA_KEY, JSON.stringify(scelta)); } catch (_) {} }

  function send(m) {
    if (window.filo && window.filo.message) return window.filo.message(m);
    if (window.chrome && chrome.runtime && chrome.runtime.sendMessage) return chrome.runtime.sendMessage(m);
    return Promise.reject(new Error('canale main non disponibile'));
  }

  // ── Nomi ────────────────────────────────────────────────────────────────────
  // Il nome dell'elemento è quello del codice: si mostra com'è, perché è quello che si cerca nel codice.
  function nomi(r) {
    const p = r.chiave.split(':');
    if (r.tipo === 'gesto') return { elemento: p[0], cosa: GESTI[p[1]] || p[1] || '' };
    if (p[0] === 'pagina') {
      return {
        elemento: `apertura di ${p[1]}`,
        cosa: [p[2] === 'prima' ? 'prima volta dall’avvio' : 'volte dopo', p[3] === 'riserva' ? 'già pronta' : 'vista nuova',
          p[4] === 'disegno' ? 'fino al primo disegno' : 'fino a quando si usa'].join(', '),
      };
    }
    if (p[0] === 'menu') return { elemento: 'menu del tasto destro', cosa: VERSI[p[1]] || p[1] };
    if (p[0] === 'riquadro') return { elemento: 'riquadro', cosa: VERSI[p[1]] || p[1] };
    if (p[0] === 'scheda_nuova') return { elemento: 'scheda nuova', cosa: p[1] === 'riserva' ? 'già pronta' : 'vista nuova' };
    if (p[0] === 'cambio_scheda') return { elemento: 'ritorno su una scheda', cosa: ETA[p[1]] || p[1] };
    if (p[0] === 'barra_home') return { elemento: 'Cerca nel filo', cosa: 'dal tasto ai risultati' };
    return { elemento: r.chiave, cosa: '' };
  }

  // ── Lettura ─────────────────────────────────────────────────────────────────
  async function carica({ forza = false } = {}) {
    const mc = window.__mgContatori;
    if (!mc) return;
    const mia = ++lettura;
    const { dal, al } = mc.intervallo();
    const base = mc.scelta();
    // Le tendine si riempiono subito: anche con una lettura non riuscita si vede cosa è scelto.
    disegnaFiltri();
    let r;
    try {
      r = await send({ type: TEMPI, dal, al, app: base.app, os: base.os, classe: scelta.classe, confronto: scelta.confronto, forza });
    } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    if (mia !== lettura) return;
    if (!r || !r.ok || !r.tempi) {
      tempi = null;
      el.tabella.replaceChildren();
      el.guasto.hidden = false;
      const err = String((r && r.error) || '');
      const frase = typeof window.SN_MG_FRASE_CONTATORI === 'function' ? window.SN_MG_FRASE_CONTATORI(err) : 'il server non risponde';
      el.guasto.textContent = /^(Intervallo|Versione|Sistema|Classe)/.test(err) ? err : `I tempi di risposta non si sono letti: ${frase}.`;
      return;
    }
    tempi = r.tempi;
    el.guasto.hidden = true;
    disegna();
  }

  // ── Filtri ──────────────────────────────────────────────────────────────────
  function opzioni(sel, voci, valore) {
    const prima = [...sel.options].map((o) => `${o.value}=${o.textContent}`).join('|');
    if (prima !== voci.map(([v, t]) => `${v}=${t}`).join('|')) {
      sel.replaceChildren(...voci.map(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; }));
    }
    sel.value = valore;
  }
  function disegnaFiltri() {
    opzioni(el.classe, CLASSI, scelta.classe);
    const app = window.__mgContatori ? window.__mgContatori.scelta().app : '';
    // Una versione scelta resta nell'elenco anche se nell'intervallo nuovo non c'è: sparire la cambierebbe di nascosto.
    const l = (tempi && Array.isArray(tempi.versioni) ? tempi.versioni : []).filter((v) => v !== app);
    if (scelta.confronto && !l.includes(scelta.confronto)) l.unshift(scelta.confronto);
    opzioni(el.confronto, [['', 'Nessun confronto'], ...l.map((v) => [v, `Confronta con Filo ${v}`])], scelta.confronto);
  }
  el.classe.addEventListener('change', () => { scelta = { ...scelta, classe: el.classe.value }; salvaScelta(); carica().catch(() => {}); });
  el.confronto.addEventListener('change', () => { scelta = { ...scelta, confronto: el.confronto.value }; salvaScelta(); carica().catch(() => {}); });

  // ── Disegno ─────────────────────────────────────────────────────────────────
  const intero = (n) => new Intl.NumberFormat('it-IT', { useGrouping: true }).format(Math.round(Number(n) || 0));
  // Sotto le cinque copie, zero compreso, «meno di 5»; la quota e il peso anche quando lo sono le sole volte lente.
  const sotto = (c) => !!c && c.sotto === true;
  const conta = (c) => !!c && !c.sotto;
  const quota = (c) => (conta(c) && c.quota != null ? c.quota : null);
  const pct = (q) => (q == null ? '—' : `${Math.round(q * 100)}%`);
  const cella = (c, fn) => (c == null ? '—' : sotto(c) ? SOTTO : fn(c));
  const lenta = (c, fn) => cella(c, (x) => (x.lentiSotto ? SOTTO : fn(x)));
  const versioneA = () => {
    const app = window.__mgContatori ? window.__mgContatori.scelta().app : '';
    return app ? `Filo ${app}` : 'tutte le versioni';
  };

  // La soglia del lento è quella con cui il main ha contato il peso: arriva con la risposta.
  const soglia = () => durata(tempi && Number(tempi.lentoMs) > 0 ? Number(tempi.lentoMs) : T.LENTO_MS);
  const sopra = () => `sopra ${soglia()}`;
  const Sopra = () => sopra().replace(/^s/, 'S');
  function colonne() {
    const conf = tempi && tempi.confronto;
    return [
      { titolo: 'Elemento o attesa', di: (r) => nomi(r).elemento, classe: 'mg-ct-nome' },
      { titolo: 'Gesto', di: (r) => nomi(r).cosa, testo: true },
      { titolo: 'Volte', piccolo: conf ? versioneA() : '', di: (r) => cella(r.a, (c) => intero(c.n)) },
      { titolo: Sopra(), piccolo: conf ? versioneA() : 'quota delle volte', di: (r) => lenta(r.a, (c) => pct(quota(c))) },
      ...(conf ? [
        { titolo: Sopra(), piccolo: `Filo ${conf}`, di: (r) => lenta(r.b, (c) => pct(quota(c))) },
        { titolo: 'Differenza', piccolo: 'in punti', di: (r) => differenza(r), delta: true },
      ] : [
        { titolo: 'Fasce', piccolo: `${FASCE[0].replace(/^fino a /, '')} → ${FASCE[FASCE.length - 1]}`, fasce: true },
        { titolo: 'Peso', piccolo: `volte ${sopra()}`, di: (r) => lenta(r.a, (c) => intero(c.peso)) },
      ]),
    ];
  }
  // In punti percentuali, dalla versione di confronto a quella scelta: un numero che manca da un lato è un trattino.
  function differenza(r) {
    const a = quota(r.a);
    const b = quota(r.b);
    if (a == null || b == null) return '—';
    const d = Math.round((a - b) * 100);
    return d === 0 ? '0' : `${d > 0 ? '+' : '−'}${Math.abs(d)}`;
  }

  function disegna() {
    if (!tempi) return;
    disegnaFiltri();
    const righe = Array.isArray(tempi.righe) ? tempi.righe : [];
    const visibili = righe.filter((r) => conta(r.a) || conta(r.b));
    const nascoste = righe.filter((r) => !conta(r.a) && !conta(r.b));
    if (!righe.length) {
      const p = document.createElement('p');
      p.className = 'mg-ct-vuoto';
      p.textContent = 'Nessun tempo di risposta nell’intervallo.';
      el.tabella.replaceChildren(p);
      return;
    }
    const cols = colonne();
    const wrap = document.createElement('div');
    wrap.className = 'mg-ct-tabwrap';
    const tab = document.createElement('table');
    tab.className = 'mg-ct-tab';
    const trh = document.createElement('tr');
    for (const c of cols) {
      const th = document.createElement('th');
      th.textContent = c.titolo;
      if (c.piccolo) { const s = document.createElement('small'); s.textContent = c.piccolo; th.appendChild(s); }
      trh.appendChild(th);
    }
    const thead = document.createElement('thead');
    thead.appendChild(trh);
    const tbody = document.createElement('tbody');
    for (const r of visibili) tbody.appendChild(riga(r, cols));
    if (nascoste.length) {
      const tr = document.createElement('tr');
      tr.className = 'mg-ct-altre';
      const td = document.createElement('td');
      td.colSpan = cols.length;
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-expanded', espansi ? 'true' : 'false');
      const quante = `${intero(nascoste.length)} ${nascoste.length === 1 ? 'voce' : 'voci'}`;
      b.textContent = espansi ? `Nascondi le ${quante} contate su meno di cinque copie`
        : (visibili.length ? `Altre ${quante}, ognuna contata su meno di cinque copie` : `${quante}, tutte contate su meno di cinque copie`);
      b.addEventListener('click', () => { espansi = !espansi; disegna(); const x = el.tabella.querySelector('.mg-ct-altre button'); if (x) x.focus(); });
      td.appendChild(b);
      tr.appendChild(td);
      tbody.appendChild(tr);
      if (espansi) for (const r of nascoste) tbody.appendChild(riga(r, cols, true));
    }
    tab.append(thead, tbody);
    wrap.appendChild(tab);
    el.tabella.replaceChildren(wrap);
  }

  function riga(r, cols, sottoSoglia = false) {
    const tr = document.createElement('tr');
    tr.className = 'mg-ct-riga';
    tr.dataset.id = r.id;
    tr.dataset.misura = 'contatori.tempi_riga';
    if (sottoSoglia) tr.classList.add('mg-ct-riga--sotto');
    for (const c of cols) {
      const td = document.createElement('td');
      if (c.fasce) td.appendChild(fasce(r.a));
      else {
        const v = c.di(r);
        if (v === SOTTO) { td.title = SPIEGA_SOTTO; const s = document.createElement('span'); s.className = 'mg-ct-sotto'; s.textContent = SOTTO; td.appendChild(s); } else td.textContent = v;
        if (c.classe) td.className = c.classe;
        if (c.delta && /^[+−]/.test(v)) td.className = v[0] === '+' ? 'mg-ct-peggio' : 'mg-ct-meglio';
      }
      tr.appendChild(td);
    }
    if (conta(r.a)) tr.title = r.a.fasce.map((f, i) => `${FASCE[i]}: ${sotto(f) ? SOTTO : intero(f.n)}`).join('\n');
    // Trascinata in una chat porta la riga in testo, coi suoi numeri.
    tr.draggable = true;
    tr.addEventListener('dragstart', (ev) => { try { ev.dataTransfer.setData('text/plain', testoRiga(r)); } catch (_) {} });
    tr.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const menu = window.SN_MANAGE_MENU;
      if (!menu) return;
      menu.apri(ev.clientX, ev.clientY, [
        { testo: 'Apri una segnalazione su questo elemento', azione: () => segnala(r) },
        { testo: 'Copia la riga', azione: () => copia(testoRiga(r)) },
        { testo: 'Copia la tabella', azione: () => copia(testoTabella()) },
        { testo: 'Rileggi', azione: () => { if (window.__mgContatori) window.__mgContatori.carica({ forza: true }).catch(() => {}); } },
      ]);
    });
    return tr;
  }

  function fasce(c) {
    const box = document.createElement('span');
    if (c == null) { box.textContent = '—'; return box; }
    if (sotto(c)) { box.className = 'mg-ct-sotto'; box.textContent = SOTTO; box.title = SPIEGA_SOTTO; return box; }
    box.className = 'mg-ct-fasce';
    box.setAttribute('role', 'img');
    const max = Math.max(1, ...c.fasce.filter((f) => !sotto(f)).map((f) => f.n));
    const detti = [];
    c.fasce.forEach((f, i) => {
      const s = document.createElement('span');
      s.className = 'mg-ct-fascia';
      if (sotto(f)) { s.classList.add('mg-ct-fascia--sotto'); s.title = `${FASCE[i]}: ${SOTTO}`; } else {
        s.style.height = `${Math.max(2, Math.round((f.n / max) * 22))}px`;
        s.title = `${FASCE[i]}: ${intero(f.n)}`;
      }
      detti.push(s.title);
      box.appendChild(s);
    });
    box.setAttribute('aria-label', detti.join(', '));
    return box;
  }

  // ── Testi, menu ─────────────────────────────────────────────────────────────
  function testoRiga(r) {
    return colonne().map((c) => (c.fasce
      ? cella(r.a, (x) => x.fasce.map((f, i) => `${FASCE[i]}: ${sotto(f) ? SOTTO : f.n}`).join(', '))
      : c.di(r))).join('\t');
  }
  function testoTabella() {
    const righe = (tempi && tempi.righe || []).filter((r) => espansi || conta(r.a) || conta(r.b));
    return [colonne().map((c) => c.titolo).join('\t'), ...righe.map(testoRiga)].join('\n');
  }
  function copia(t) { try { navigator.clipboard.writeText(t); } catch (_) {} }

  // La segnalazione esce già scritta, col nome dal codice e i numeri della riga: chi la riceve sa dove guardare.
  function segnala(r) {
    const n = nomi(r);
    const mc = window.__mgContatori;
    const { dal, al } = mc ? mc.intervallo() : { dal: '', al: '' };
    const classe = (CLASSI.find(([k]) => k === scelta.classe) || CLASSI[0])[1].toLowerCase();
    const numeri = cella(r.a, (c) => `${intero(c.n)} volte, ${lenta(c, (x) => pct(quota(x)))} sopra i ${soglia()} (${c.fasce.map((f, i) => `${FASCE[i]}: ${sotto(f) ? SOTTO : f.n}`).join(', ')})`);
    const conf = tempi && tempi.confronto ? `; con Filo ${tempi.confronto}: ${lenta(r.b, (c) => pct(quota(c)))} sopra i ${soglia()}` : '';
    const testo = `Tempo di risposta lento: ${n.elemento}${n.cosa ? ` (${n.cosa})` : ''}.\n`
      + `Dal ${dal} al ${al}, ${versioneA()}, ${classe}: ${numeri}${conf}.`;
    if (window.SN_FEEDBACK_UI && typeof window.SN_FEEDBACK_UI.open === 'function') window.SN_FEEDBACK_UI.open({ testo });
    else copia(testo);
  }

  document.addEventListener('mg-contatori-letti', (e) => { carica({ forza: !!(e.detail && e.detail.forza) }).catch(() => {}); });
  window.__mgTempi = { carica, scelta: () => ({ ...scelta }), segnala: (id) => { const r = tempi && tempi.righe.find((x) => x.id === id); if (r) segnala(r); } };
})();
