// Giorno per giorno nelle Statistiche feedback di Gestione (#3115): aperti dentro e fuori dalla fila, priorità, arrivi per
// origine, fusioni e fermi sull'owner; un giorno di priorità e arrivi si apre nell'elenco della scheda (manageStatistiche.js).
// Finestra, filtro e lista li passa renderFs; le foto le chiede al main. Prove: tests/manage-statistiche-andamento.spec.mjs.

(function () {
  'use strict';

  const A = window.SN_FEEDBACK_ANDAMENTO;
  const { ORIGINI } = window.SN_MITTENTI;
  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const GET = MSG.STATISTICHE_GIORNI_GET || 'statistiche_giorni_get';
  const $ = (id) => document.getElementById(id);
  const root = $('mgAndRoot');
  if (!root || !A) return;
  const hint = $('mgAndHint');
  const grafici = $('mgAndGrafici');

  const PCT_KEY = 'filo_manage_andamento_pct';
  const LETTURA_KEY = 'filo_manage_andamento_lettura';
  // La scelta di ogni grafico si ricorda da sola. Le priorità partono dalle quote, che sono ciò che quel grafico mostra:
  // in `quote` e non nel vecchio `priorita`, dove un «no» poteva essere solo la partenza di allora.
  let pct = { quote: true, arrivi: false };
  let lettura = 'aperti';
  try {
    const s = JSON.parse(localStorage.getItem(PCT_KEY) || 'null');
    if (s && typeof s === 'object') pct = { quote: s.quote !== false, arrivi: s.arrivi === true };
    if (localStorage.getItem(LETTURA_KEY) === 'arrivati') lettura = 'arrivati';
  } catch (_) { /* senza memoria si parte da qui sopra */ }

  let ultimi = null;
  let foto = new Map();
  let lette = null;
  let caricando = false;
  let errore = '';
  const misura = { disegnoMs: null, letturaMs: null, letti: null };
  const attivi = {};   // grafico → il giorno che tiene la fermata del Tab

  // Il giorno scelto per ultimo, se conta ancora qualcosa; se no il più recente che lo fa.
  function tabDelGrafico(id, colonne) {
    const piene = colonne.filter((c) => !c.vuota && c.totale);
    if (!piene.length) return '';
    return piene.some((c) => c.giorno === attivi[id]) ? attivi[id] : piene[piene.length - 1].giorno;
  }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => (n == null ? '–' : Number(n).toLocaleString('it-IT', { useGrouping: true }));
  const data = A.etichettaGiorno;
  const ore = (h) => (h == null ? '–' : `${Number(h).toLocaleString('it-IT', { maximumFractionDigits: 1, useGrouping: true })} h`);

  function send(m) {
    if (window.filo && window.filo.message) return window.filo.message(m);
    return Promise.reject(new Error('canale col main assente'));
  }

  async function carica(dal, al) {
    caricando = true;
    const t0 = performance.now();
    try {
      const r = await send({ type: GET, dal, al });
      if (!r || r.ok === false) {
        console.error('[manage] giorno per giorno: fotografie non lette:', r && r.error);
        errore = r && r.code === 'not_admin' ? 'serve l\'accesso con l\'account dell\'owner' : 'il server non ha risposto';
        lette = { dal, al, fallita: true };
      } else {
        foto = new Map((Array.isArray(r.giorni) ? r.giorni : []).map((f) => [f.giorno, A.fotografiaDa(f)]).filter((x) => x[1]));
        lette = { dal, al };
        errore = '';
        misura.letti = Number.isFinite(r.letti) ? r.letti : foto.size;
      }
    } catch (e) {
      console.error('[manage] giorno per giorno: fotografie non lette:', e);
      errore = 'il server non ha risposto';
      lette = { dal, al, fallita: true };
    } finally {
      misura.letturaMs = Math.round(performance.now() - t0);
      caricando = false;
    }
    render();
  }

  function disegna(dati) {
    ultimi = dati || null;
    render();
  }

  function legenda(voci) {
    return `<ul class="mg-and-legenda">${voci.map((v) => `<li${v.spiega ? ` title="${esc(v.spiega)}"` : ''}><span class="mg-and-sw${v.linea ? ' mg-and-sw--linea' : ' mg-and-seg'}" data-voce="${esc(v.key)}"></span>${esc(v.label)}</li>`).join('')}</ul>`;
  }

  /**
   * Un grafico: `cols` da A.colonne, `extra(giorno, col)` la riga in più dell'hover, `chip` la scelta di `pct` che il suo
   * tasto cambia, `linea` i punti dell'età mediana ({ i, v }), `vuoto` la frase quando nessun giorno ha il dato, `apribile`
   * [una, tante]: le colonne si aprono sulle segnalazioni contate (l'elenco lo apre manageStatistiche.js da `data-and-apre`).
   * `comandi`, `nota` e `legendaVoci` cambiano la testa; `prima(giorno, voce)` il giorno prima; `finora` il giorno in corso.
   */
  function grafico({ id, titolo, nota = '', elenco, cols, percentuali = false, chip = '', comandi = '', extra = null, linea = null, vuoto = '', apribile = null, prima = null, finora = '', zero = 'Nessuno', hover = null, legendaVoci = null }) {
    const h = A.altezze(cols, percentuali);
    const pieni = h.colonne.filter((c) => !c.vuota);
    // Una sola fermata del Tab per grafico, le frecce fra i giorni: con mille giorni mille fermate non si attraversano.
    const fermata = apribile ? tabDelGrafico(id, h.colonne) : '';
    const barre = h.colonne.map((c, i) => {
      const inCorso = c.giorno === finora;
      const giorno = data(c.giorno) + (inCorso ? ', finora' : '');
      if (c.vuota) return `<span class="mg-and-col" data-giorno="${esc(c.giorno)}" data-vuota="1"></span>`;
      const riga = extra ? extra(c.giorno, cols[i]) : '';
      const ancora = (apribile ? ` data-and-apre="${esc(c.giorno)}"` : '') + (inCorso ? ' data-finora="1"' : '');
      if (!c.totale) {
        return `<span class="mg-and-col" data-giorno="${esc(c.giorno)}" data-totale="0"${ancora}><span class="mg-and-zero" title="${esc(`${giorno}\n${zero}${riga ? `\n${riga}` : ''}`)}"></span></span>`;
      }
      const seg = c.segmenti.map((s) => {
        const quota = elenco.length > 1 ? ` (${s.quota.toLocaleString('it-IT', { useGrouping: true })}%)` : '';
        // Il giorno in corso col giorno prima non si confronta: gli manca un pezzo.
        const ieri = prima && !inCorso ? `, il giorno prima ${num(prima(c.giorno, s.key))}` : '';
        const titoloSeg = hover ? `${giorno}\n${hover(c.giorno, c)}` : `${giorno}\n${s.label}: ${num(s.n)}${quota}${ieri}${riga ? `\n${riga}` : ''}`;
        return `<span class="mg-and-seg" data-voce="${esc(s.key)}" data-n="${s.n}" style="height:${(s.n / c.totale) * 100}%" title="${esc(titoloSeg)}"></span>`;
      }).join('');
      const tasto = apribile
        ? ` role="button" tabindex="${c.giorno === fermata ? 0 : -1}" aria-label="${esc(`${giorno}: ${num(c.totale)} ${apribile[c.totale === 1 ? 0 : 1]}`)}"`
        : '';
      return `<span class="mg-and-col" data-giorno="${esc(c.giorno)}" data-totale="${c.totale}"${ancora}${tasto}>`
        + `<span class="mg-and-pila" style="height:${c.altezza.toFixed(3)}%">${seg}</span></span>`;
    }).join('');
    let svg = '';
    let vociLegenda = legendaVoci || elenco;
    if (linea && linea.punti.length) {
      const max = Math.max(1, ...linea.punti.map((p) => p.v));
      const tratti = [];
      let tratto = [];
      linea.punti.forEach((p, k) => {
        if (k && p.i !== linea.punti[k - 1].i + 1) { tratti.push(tratto); tratto = []; }
        tratto.push(`${p.i + 0.5},${(100 - (p.v / max) * 100).toFixed(2)}`);
      });
      tratti.push(tratto);
      // Un giorno solo è un punto: la linea gli dà un trattino largo quanto la sua barra.
      svg = `<svg class="mg-and-eta" viewBox="0 0 ${cols.length} 100" preserveAspectRatio="none" aria-hidden="true">`
        + tratti.map((t) => `<polyline points="${t.length === 1 ? `${Number(t[0].split(',')[0]) - 0.4},${t[0].split(',')[1]} ${Number(t[0].split(',')[0]) + 0.4},${t[0].split(',')[1]}` : t.join(' ')}"></polyline>`).join('')
        + '</svg>';
      vociLegenda = elenco.concat([{ key: 'eta', label: `età mediana (punta ${ore(max)})`, linea: true }]);
    }
    const tasto = chip
      ? `<button type="button" class="mg-chip${percentuali ? ' mg-chip--on' : ''}" data-and-pct="${esc(chip)}" aria-pressed="${percentuali}"`
        + ` title="${percentuali ? 'Torna ai numeri' : 'Ogni barra a 100: solo le quote del giorno'}">percentuali</button>`
      : '';
    const primo = cols[0];
    const ultimo = cols[cols.length - 1];
    const asse = cols.length
      ? `<span>${esc(data(primo.giorno))}</span><span>${percentuali ? '100%' : `punta: ${num(h.max)}`}</span>`
        + `<span>${ultimo.giorno === primo.giorno ? '' : esc(data(ultimo.giorno))}</span>`
      : '';
    return `<div class="mg-and-grafico" data-and="${esc(id)}">`
      + `<div class="mg-and-testa"><h4>${nota ? window.SN_SPIEGAZIONI.testoCon(document, titolo, { parola: titolo, testo: nota }).outerHTML : esc(titolo)}</h4>`
      + (vociLegenda.length ? legenda(vociLegenda) : '')
      + `${comandi || tasto ? `<span class="mg-and-comandi">${comandi}${tasto}</span>` : ''}</div>`
      + `<div class="mg-and-barre">${barre}${svg}</div>`
      + `<div class="mg-and-asse">${asse}</div>`
      + (!pieni.length && vuoto ? `<p class="mg-and-vuoto">${esc(vuoto)}</p>` : '')
      + '</div>';
  }

  const LETTURE = [
    { key: 'arrivati', label: 'Arrivati', spiega: 'arrivati nel periodo' },
    { key: 'aperti', label: 'Aperti', spiega: 'aperti a fine periodo' },
  ];
  function interruttore() {
    return `<span class="mg-and-letture" role="group" aria-label="Quali feedback conta il grafico">${LETTURE.map((l) => `<button type="button" class="mg-chip${l.key === lettura ? ' mg-chip--on' : ''}"`
      + ` data-and-lettura="${l.key}" aria-pressed="${l.key === lettura}" title="${l.spiega}">${l.label}</button>`).join('')}</span>`;
  }

  // La barra degli aperti: divisa nei giorni a fila accesa (#3115.1). La fotografia ha i conti e non i nomi, quindi le
  // due parti non si aprono.
  function graficoAperti(giorni, fotoDi, vuoto) {
    const cols = A.colonne(giorni, A.APERTI, (g) => A.apertiDi(fotoDi(g)));
    const ha = (k) => cols.some((c) => c.voci && c.voci.some((v) => v.key === k && v.n));
    const spiega = {
      fila: 'La fila è l\'ordine in cui le routine prendono i lavori',
      fuori: 'Aperti che nell\'ordine delle routine non ci sono',
    };
    const divisi = giorni.some((g) => { const x = A.apertiDi(fotoDi(g)); return x && x.fila != null; });
    const voci = A.APERTI.filter((v) => v.key !== 'interi' || ha('interi'))
      .map((v) => ({ key: v.key, label: v.key === 'interi' ? 'A fila spenta' : v.label, spiega: spiega[v.key] }));
    return grafico({
      id: 'aperti', titolo: 'Aperti', elenco: A.APERTI, cols, vuoto, legendaVoci: divisi ? voci : [],
      hover: (g, c) => {
        const x = fotoDi(g);
        const d = A.apertiDi(x);
        const righe = [`Aperti: ${num(c.totale)}`];
        if (d.fila != null) righe.push(`Nella fila: ${num(d.fila)}`, `Fuori dalla fila: ${num(d.fuori)}`);
        else righe.push(x.fila.accesa ? 'La divisione fra dentro e fuori dalla fila quel giorno non è disponibile' : 'La fila era spenta');
        if (x.aperti.illeggibili) righe.push(`${num(x.aperti.illeggibili)} non si leggono`);
        return righe.join('\n');
      },
    });
  }

  function graficoPriorita(feedbacks, giorni, creatori) {
    const V = A.PRIORITA_VOCI;
    const per = A.prioritaIds(feedbacks, giorni, lettura, creatori);
    const p = giorni.length ? giorni[0].split('-').map(Number) : null;
    const ieri = p ? A.giornoDi(new Date(p[0], p[1] - 1, p[2] - 1)) : '';
    const primaDi = A.prioritaIds(feedbacks, p ? [ieri] : [], lettura, creatori);
    const posto = new Map(giorni.map((g, i) => [g, i]));
    const quanti = (x) => { const o = {}; for (const v of V) o[v.key] = (x && x[v.key] ? x[v.key].length : 0); return o; };
    const aperti = lettura === 'aperti';
    return grafico({
      id: 'priorita', titolo: 'Per priorità', nota: 'Con la priorità che hanno adesso: quella di allora non si conserva.',
      elenco: V, chip: 'quote', percentuali: pct.quote, comandi: interruttore(), zero: 'Nessun feedback',
      apribile: aperti ? ['aperta', 'aperte'] : ['arrivata', 'arrivate'], finora: A.giornoDi(Date.now()),
      cols: A.colonne(giorni, V, (g) => quanti(per[g])),
      prima: (g, k) => { const i = posto.get(g); return quanti(i ? per[giorni[i - 1]] : primaDi[ieri])[k]; },
      extra: (g, c) => (c.totale ? `${aperti ? 'Aperti a fine giornata' : 'Arrivati'}: ${num(c.totale)}` : ''),
    });
  }

  function render() {
    if (!ultimi || !grafici) return;
    const t0 = performance.now();
    const feedbacks = Array.isArray(ultimi.feedbacks) ? ultimi.feedbacks : [];
    const creatori = Array.isArray(ultimi.creatori) ? ultimi.creatori : [];
    const f = A.finestra(ultimi.range, Date.now(), A.primoGiorno(feedbacks));
    const frasi = [];
    if (f.troppi) {
      hint.textContent = `La finestra ha ${num(f.troppi)} giorni: i grafici giorno per giorno ne disegnano al più ${num(A.GIORNI_MAX)}. Scegli una finestra più corta.`;
      hint.hidden = false;
      grafici.innerHTML = '';
      return;
    }
    const daLeggere = f.giorni.length && (!lette || f.dal < lette.dal || f.al > lette.al);
    if (daLeggere && !caricando) carica(f.dal, f.al);
    if (caricando && !foto.size) frasi.push('Lettura delle fotografie del giorno…');
    if (errore) frasi.push(`Le fotografie del giorno non si sono lette (${esc(errore)}): aperti e fermi restano senza barre. <button type="button" class="mg-fs-quanti" data-and-riprova>Riprova</button>`);
    if (creatori.length) frasi.push('Il filtro per origine vale per priorità e arrivi: aperti, fusioni e fermi li contano tutti.');
    hint.innerHTML = frasi.join(' ');
    hint.hidden = !frasi.length;

    const giorni = f.giorni;
    const fotoDi = (g) => foto.get(g) || null;
    const arr = A.arrivi(feedbacks, giorni, creatori);
    const fu = A.fusioni(feedbacks, giorni);
    const FUSIONI = [{ key: 'fusioni_main', label: 'Fusioni su main' }];
    const colsFermi = A.colonne(giorni, A.FERMI, (g) => {
      const x = fotoDi(g);
      return x && x.fermi ? { domande: x.fermi.domande.n, sicurezza: x.fermi.sicurezza.n, fusioni: x.fermi.fusioni.n } : null;
    });
    const punti = [];
    giorni.forEach((g, i) => {
      const x = fotoDi(g);
      if (x && x.fermi && x.fermi.tutti.medianaOre != null) punti.push({ i, v: x.fermi.tutti.medianaOre });
    });
    const senzaFoto = 'Nessuna fotografia in questa finestra: il server ne scatta una al giorno, e prima della prima non ci sono barre.';
    // Il ridisegno (il giro di ogni minuto, l'arrivo delle fotografie) non porta via il fuoco da un giorno o da un tasto.
    const attivo = root.contains(document.activeElement) ? document.activeElement : null;
    const qui = attivo && attivo.closest('[data-and]');
    const tasto = attivo && ['and-apre', 'and-pct', 'and-lettura'].map((a) => `data-${a}`).find((a) => attivo.hasAttribute(a));
    const fuoco = qui && tasto ? `[data-and="${qui.dataset.and}"] [${tasto}="${attivo.getAttribute(tasto)}"]` : '';
    grafici.innerHTML = [
      graficoAperti(giorni, fotoDi, senzaFoto),
      graficoPriorita(feedbacks, giorni, creatori),
      grafico({
        id: 'arrivi', titolo: 'Arrivati, per origine', elenco: ORIGINI, chip: 'arrivi', percentuali: pct.arrivi, apribile: ['arrivata', 'arrivate'],
        cols: A.colonne(giorni, ORIGINI, (g) => arr[g] || null),
        extra: (g, c) => `Arrivati: ${num(c.totale)}`,
      }),
      grafico({
        id: 'fusioni', titolo: 'Fusioni su main', elenco: FUSIONI, vuoto: 'Nessuna fusione segnata in questa finestra.',
        cols: A.colonne(giorni, FUSIONI, (g) => (g in fu.perGiorno ? { fusioni_main: fu.perGiorno[g] } : null)),
      }),
      grafico({
        id: 'fermi', titolo: 'Fermi su di te', elenco: A.FERMI, cols: colsFermi, vuoto: senzaFoto, linea: { punti },
        extra: (g) => {
          const t = fotoDi(g).fermi.tutti;
          return `Fermi: ${num(t.n)} · età mediana ${ore(t.medianaOre)}, massima ${ore(t.massimaOre)}`;
        },
      }),
    ].join('');
    if (fuoco) {
      const n = grafici.querySelector(fuoco);
      if (n) n.focus({ preventScroll: true });
    }
    misura.disegnoMs = Math.round((performance.now() - t0) * 10) / 10;
  }

  function scegliGiorno(n) {
    if (!n) return;
    const g = n.closest('[data-and]');
    for (const c of g.querySelectorAll('[data-and-apre][tabindex="0"]')) c.tabIndex = -1;
    n.tabIndex = 0;
    attivi[g.dataset.and] = n.dataset.andApre;
    n.focus();
  }

  root.addEventListener('focusin', (e) => {
    const c = e.target.closest && e.target.closest('[data-and-apre][tabindex]');
    if (c && c.tabIndex !== 0) scegliGiorno(c);
    else if (c) attivi[c.closest('[data-and]').dataset.and] = c.dataset.andApre;
  });

  // Frecce, Inizio e Fine fra i giorni pieni; Invio e Spazio li apre manageStatistiche.js, come le altre colonne.
  root.addEventListener('keydown', (e) => {
    const c = e.target.closest && e.target.closest('[data-and-apre][tabindex]');
    if (!c) return;
    const tutte = [...c.closest('[data-and]').querySelectorAll('[data-and-apre][tabindex]')];
    const i = tutte.indexOf(c);
    const dove = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tutte.length - 1 }[e.key];
    if (dove == null || !tutte[dove]) return;
    e.preventDefault();
    scegliGiorno(tutte[dove]);
  });

  root.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-and-pct]');
    if (chip) {
      const k = chip.dataset.andPct;
      pct = { ...pct, [k]: !pct[k] };
      try { localStorage.setItem(PCT_KEY, JSON.stringify(pct)); } catch (_) { /* vale per questa volta */ }
      render();
      return;
    }
    const scelta = e.target.closest('[data-and-lettura]');
    if (scelta) {
      if (scelta.dataset.andLettura === lettura) return;
      lettura = scelta.dataset.andLettura;
      try { localStorage.setItem(LETTURA_KEY, lettura); } catch (_) { /* vale per questa volta */ }
      render();
      // L'elenco aperto su una fascia dell'altra lettura direbbe un numero che il grafico non mostra più.
      document.dispatchEvent(new CustomEvent('mg-and-lettura'));
      return;
    }
    if (e.target.closest('[data-and-riprova]')) {
      lette = null;
      errore = '';
      render();
    }
  });

  // Ogni apertura della scheda rilegge: una fotografia nuova può essere nata da allora.
  document.addEventListener('mg-scheda', (e) => {
    if (e.detail && e.detail.tab === 'fbstats') { lette = null; foto = new Map(); }
  });

  window.__mgAndamento = { disegna, misura: () => ({ ...misura }), percentuali: () => ({ ...pct }), lettura: () => lettura };
})();
