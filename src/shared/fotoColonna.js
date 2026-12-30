// La colonna stretta degli strumenti di una foto (#3489), sul bordo destro: gli strumenti in vista, il «+» che si allarga
// sopra la foto, in fondo Annulla e Copia. Segue la sessione attiva di fotoRitocco.js; quali strumenti sono in vista lo
// conserva il main come per gli altri pannelli (app `foto`, src/shared/pannelliApp.js).

(function (global) {
  'use strict';

  const APP = 'foto';
  const LARGHEZZA = 52;
  const SOGLIA_TRASCINA = 5;
  const F = () => global.SN_FOTO_MODIFICHE;
  const FR = () => global.SN_FOTO_RITOCCO;
  const B = () => global.SN_FOTO_BOX;
  const P = () => global.SN_PANNELLI_APP;
  const MSG = () => (global.SN_MSG && global.SN_MSG.MSG) || {};
  const manda = (msg) => { try { return Promise.resolve(chrome.runtime.sendMessage(msg)).catch(() => null); } catch (_) { return Promise.resolve(null); } };
  const nodo = (tag, classe, testo) => { const n = document.createElement(tag); if (classe) n.className = classe; if (testo) n.textContent = testo; return n; };
  const tasto = (combo) => (global.SN_TASTI && global.SN_TASTI.etichetta ? global.SN_TASTI.etichetta(combo) : '');

  // «2026:12:20 10:00:00» come la scrive la macchina → «20 dicembre 2026, 10:00». Una data mai impostata non si mostra.
  function dataLetta(t) {
    const m = /^(\d{4})\D(\d\d)\D(\d\d)(?:\D(\d\d)\D(\d\d))?/.exec(t || '');
    if (!m || !Number(m[1]) || !Number(m[2]) || !Number(m[3])) return /[1-9]/.test(t || '') ? t : '';
    const giorno = new Intl.DateTimeFormat('it-IT', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(m[1], m[2] - 1, m[3])));
    return m[4] ? `${giorno}, ${m[4]}:${m[5]}` : giorno;
  }
  const puntoLetto = ({ lat, lon }) => [[lat, 'N', 'S'], [lon, 'E', 'O']].map(([v, piu, meno]) => `${global.SN_NUMERI.cifra(Math.abs(v), { max: 5 })}° ${v < 0 ? meno : piu}`).join(', ');

  // opts: { host, chiudi?() (la home: rimette via la foto), voci?() → [{ nome, icona, fa }] in più nel tasto destro di Copia,
  //         cercaDati?() → la funzione di «Cerca i dati da coprire» quando serve, suCambio?() }. Nasce spenta: accendi(true).
  function crea(opts) {
    const host = opts.host || document.body;
    let stato = P().normalizza(APP, null);
    let aperto = false;
    let volo = null;
    let sess = null;
    let spento = true;

    const colonna = nodo('aside', 'fc-colonna');
    colonna.hidden = true;
    colonna.setAttribute('aria-label', P().catalogo(APP).etichetta);
    colonna.style.setProperty('--fc-larghezza', `${LARGHEZZA}px`);
    const strumenti = nodo('div', 'fc-strumenti');
    strumenti.setAttribute('role', 'toolbar');
    const fondo = nodo('div', 'fc-fondo');
    fondo.dataset.filoSopraAvvisi = 'spinge';
    const altro = nodo('section', 'fc-altro');
    altro.hidden = true;
    altro.setAttribute('aria-label', 'Altri strumenti della foto');

    function bottone(id, nome, fa) {
      const b = nodo('button', 'fc-tasto');
      b.type = 'button';
      b.dataset.id = id;
      b.innerHTML = B().icona(id, 20);
      b.setAttribute('aria-label', nome);
      b.dataset.tip = nome;
      b.addEventListener('click', () => { if (!volo && !b.disabled) fa(b); });
      return b;
    }
    const etichetta = (b, nome) => { if (b.dataset.tip !== nome) { b.dataset.tip = nome; b.setAttribute('aria-label', nome); } };
    const destro = (b, righe) => b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!sess || !sess.pronta()) return;
      const r = b.getBoundingClientRect();
      B().apri({ x: r.left - 8, y: r.top, sinistra: true, righe: righe(b) });
    });

    if (opts.chiudi) {
      const c = bottone('chiudi', 'Chiudi la foto', () => opts.chiudi());
      c.classList.add('fc-chiudi');
      colonna.appendChild(c);
    }
    const piu = bottone('piu', 'Altro', () => mostraAltro(!aperto));
    piu.setAttribute('aria-expanded', 'false');
    const annulla = bottone('annulla', 'Annulla', () => sess && sess.indietro());
    const copia = bottone('copia', 'Copia', () => sess && sess.copia());
    fondo.append(annulla, copia);
    colonna.append(strumenti, piu, fondo);
    // Un clic qui non toglie il cursore al testo dell'Editor né la scelta alla foto.
    for (const n of [colonna, altro]) n.addEventListener('mousedown', (e) => { if (!e.target.closest('input') && !copia.contains(e.target)) e.preventDefault(); });
    // Copia si trascina, e per partire tiene il fuoco finché il mouse è giù: poi torna a chi l'aveva.
    let aChi = null;
    copia.addEventListener('focus', (e) => { aChi = copia.matches(':focus-visible') ? null : e.relatedTarget || document.body; });
    const ridai = () => {
      if (!aChi || document.activeElement !== copia) return;
      if (aChi !== document.body && aChi.isConnected) aChi.focus({ preventScroll: true }); else copia.blur();
      aChi = null;
    };
    copia.addEventListener('pointerup', ridai);
    copia.addEventListener('dragstart', () => setTimeout(ridai, 0));
    host.append(altro, colonna);

    // ── gli strumenti in vista ──
    const fa = {
      copri: () => commuta('copri'),
      segna: () => commuta('segna'),
      ritaglia: () => commuta('ritaglia'),
      ruota: () => sess.trasforma((s) => F().ruota(s, 1), 'Ruota'),
    };
    function commuta(id) { if (acceso(id)) sess.lasciaStrumento(); else sess.usa(id); }
    const acceso = (id) => !!sess && (sess.strumento() === id || (id === 'ritaglia' && sess.strumento() === 'linea'));
    const nomeDi = (id) => {
      const n = P().nome(APP, id);
      if (id !== 'segna') return n;
      const f = F().FORME.find((x) => x.id === FR().ricordo().forma);
      return `${n}: ${f.nome.toLowerCase()}`;
    };
    const via = (id) => [{ nome: 'Metti dietro il «+»', icona: 'viaDallaColonna', fa: () => mossa('togli', id) }];
    const righe = {
      copri: () => [
        B().colori(FR().ricordo().tinta, ({ colore }) => { FR().ricorda({ tinta: colore }); sess.usa('copri'); }),
        [...(opts.cercaDati && opts.cercaDati() ? [{ nome: 'Cerca i dati da coprire', icona: 'cerca', fa: opts.cercaDati() }] : []), ...via('copri')],
      ],
      segna: () => {
        const r = FR().ricordo();
        const usa = (parti) => { FR().ricorda(parti); sess.usa('segna'); };
        return [B().forme(r.forma, usa), B().spessori(r.spessore, usa), B().colori(r.colore, usa), via('segna')];
      },
      ritaglia: () => {
        const b = sess.ritaglio();
        return [
          F().PROPORZIONI.map((p) => ({ nome: p.nome, icona: p.id, acceso: !!b && b.prop === p.r, fa: () => { sess.usa('ritaglia'); sess.bozzaRitaglio({ prop: p.r }); } })),
          [
            { nome: 'Raddrizza su una linea', icona: 'linea', fa: () => { sess.usa('linea'); FR().avviso('Traccia una linea lungo un bordo che deve stare dritto'); } },
            ...(sess.stato().ritaglio || sess.stato().angolo ? [{ nome: 'Foto intera', icona: 'originale', fa: () => { sess.lasciaStrumento(); sess.metti({ ...sess.stato(), ritaglio: null, angolo: 0 }, 'Foto intera'); } }] : []),
            ...via('ritaglia'),
          ],
        ];
      },
      ruota: () => [[
        { nome: 'Ruota a sinistra', icona: 'ruotaSx', fa: () => sess.trasforma((s) => F().ruota(s, -1), 'Ruota') },
        { nome: 'Specchia in orizzontale', icona: 'specchiaH', fa: () => sess.trasforma((s) => F().capovolgi(s, 'h'), 'Specchia') },
        { nome: 'Specchia in verticale', icona: 'specchiaV', fa: () => sess.trasforma((s) => F().capovolgi(s, 'v'), 'Specchia') },
        ...via('ruota'),
      ]],
    };
    const nodi = new Map();
    function strumento(id) {
      if (nodi.has(id)) return nodi.get(id);
      const b = bottone(id, nomeDi(id), () => (fa[id] ? fa[id]() : mostraAltro(!(aperto && altro.dataset.da === id), id)));
      destro(b, () => (righe[id] ? righe[id]() : [via(id)]));
      b.addEventListener('pointerdown', (e) => trascina(e, id, b, 'colonna'));
      nodi.set(id, b);
      return b;
    }
    function disegnaColonna() {
      const voluti = stato.elementi.filter((id) => id !== 'dati' || haDati());
      for (const [id, n] of nodi) if (!voluti.includes(id)) { n.remove(); nodi.delete(id); }
      voluti.forEach((id, i) => { const n = strumento(id); if (strumenti.children[i] !== n) strumenti.insertBefore(n, strumenti.children[i] || null); });
      disegnaRiposti();
    }

    // ── spostare: su un altro strumento si scambiano, sul «+» si mette via, dal «+» si riporta fuori ──
    function mossa(op, id, primaDi = null) {
      return manda({ type: MSG().PANNELLO_APP_MODIFICA, app: APP, op, id, primaDi }).then((r) => {
        if (r && r.ok && r.stato) { stato = P().normalizza(APP, r.stato); disegnaColonna(); aggiorna(sess); }
      });
    }
    function trascina(e, id, n, da) {
      if (e.button !== 0) return;
      const [x0, y0] = [e.clientX, e.clientY];
      let fantasma = null;
      let mira = null;
      const muovi = (ev) => {
        if (!fantasma) {
          if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < SOGLIA_TRASCINA) return;
          volo = id;
          fantasma = nodo('div', 'fc-fantasma');
          fantasma.innerHTML = B().icona(id, 20);
          document.body.appendChild(fantasma);
          global.SN_PUNTI_FINESTRA.annulla(fantasma);
          n.classList.add('fc-in-volo');
        }
        fantasma.style.left = `${ev.clientX - 18}px`;
        fantasma.style.top = `${ev.clientY - 18}px`;
        const sotto = document.elementFromPoint(ev.clientX, ev.clientY);
        const t = sotto && sotto.closest ? sotto.closest('.fc-strumenti .fc-tasto, [data-id="piu"].fc-tasto, .fc-colonna') : null;
        if (mira) mira.classList.remove('fc-mira');
        mira = t && t !== n && colonna.contains(t) ? t : null;
        if (mira) mira.classList.add('fc-mira');
      };
      const fine = (ev) => {
        document.removeEventListener('pointermove', muovi, true);
        document.removeEventListener('pointerup', fine, true);
        document.removeEventListener('pointercancel', fine, true);
        if (!fantasma) return;
        fantasma.remove();
        n.classList.remove('fc-in-volo');
        if (mira) mira.classList.remove('fc-mira');
        // Il clic che segue il rilascio non usa lo strumento appena spostato.
        setTimeout(() => { volo = null; }, 0);
        if (ev.type === 'pointercancel' || !mira) return;
        const su = mira.dataset.id || '';
        if (su === 'piu') { if (da === 'colonna') mossa('togli', id); } else if (su && da === 'colonna') mossa('scambia', id, su);
        else if (da === 'altro') mossa('posa', id, su || null);
      };
      document.addEventListener('pointermove', muovi, true);
      document.addEventListener('pointerup', fine, true);
      document.addEventListener('pointercancel', fine, true);
    }
    destro(piu, () => [[{ nome: 'Rimetti gli strumenti di partenza', icona: 'rimetti', fa: () => mossa('rimetti', '') }]]);

    // ── dietro il «+» ──
    const riposti = nodo('div', 'fc-riposti');
    altro.appendChild(riposti);
    function disegnaRiposti() {
      const fuori = P().catalogo(APP).elementi.map((x) => x.id).filter((id) => fa[id] && !stato.elementi.includes(id));
      riposti.hidden = !fuori.length;
      if (riposti.dataset.chi === fuori.join()) return;
      riposti.dataset.chi = fuori.join();
      riposti.replaceChildren(...fuori.map((id) => {
        const b = bottone(id, nomeDi(id), () => fa[id]());
        destro(b, () => [...righe[id]().slice(0, -1), [{ nome: 'Riporta nella colonna', icona: 'originale', fa: () => mossa('posa', id) }]]);
        b.addEventListener('pointerdown', (e) => trascina(e, id, b, 'altro'));
        return b;
      }));
    }
    const aggiornamenti = [];
    function sezione(id, nome) {
      const s = nodo('div', 'fc-sezione');
      s.dataset.sezione = id;
      const t = nodo('div', 'fc-titolo', nome);
      t.addEventListener('pointerdown', (e) => trascina(e, id, t, 'altro'));
      t.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const dentro = stato.elementi.includes(id);
        B().apri({ x: e.clientX, y: e.clientY, righe: [[dentro ? via(id)[0] : { nome: 'Metti nella colonna', icona: 'originale', fa: () => mossa('posa', id) }]] });
      });
      s.appendChild(t);
      altro.appendChild(s);
      return s;
    }
    const vivo = (s) => s && s.pronta();

    // Peso, formato e dimensioni: chi manda una foto pensa ai megabyte, non alla qualità.
    {
      const s = sezione('peso', P().nome(APP, 'peso'));
      const riga = (testo, unita, scrivi, leggi) => {
        const l = nodo('label', 'fc-campo');
        l.append(nodo('span', '', testo));
        const i = document.createElement('input');
        i.type = 'text';
        i.inputMode = 'decimal';
        i.placeholder = '–';
        l.append(i, nodo('span', 'fc-unita', unita));
        const manda1 = () => { if (vivo(sess)) scrivi(Number(String(i.value).replace(/\s/g, '').replace(',', '.')) || 0); };
        i.addEventListener('change', manda1);
        i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); manda1(); } });
        l.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); B().apri({ x: e.clientX, y: e.clientY, righe: [[{ nome: 'Togli il limite', icona: 'azzera', fa: () => { i.value = ''; manda1(); } }]] }); });
        aggiornamenti.push((x) => { if (document.activeElement !== i) i.value = leggi(x.stato().uscita); });
        s.appendChild(l);
      };
      const metti = (parti) => sess.metti(F().esci(sess.stato(), parti), 'Peso e formato');
      riga('Massimo', 'MB', (v) => metti({ maxByte: v * 1e6 }), (u) => (u.maxByte ? String(Math.round(u.maxByte / 1e4) / 100).replace('.', ',') : ''));
      riga('Lato lungo', 'px', (v) => metti({ lato: v }), (u) => (u.lato ? String(u.lato) : ''));
      const chips = nodo('div', 'fc-scelte');
      for (const f of F().FORMATI) {
        const c = nodo('button', 'fc-scelta', f.nome);
        c.type = 'button';
        c.addEventListener('click', () => { if (vivo(sess)) metti({ formato: sess.stato().uscita.formato === f.id ? '' : f.id }); });
        aggiornamenti.push((x) => {
          const adesso = F().tipoUscita(x.foto().tipo, x.stato()) === f.id;
          c.classList.toggle('fc-acceso', adesso);
          c.setAttribute('aria-pressed', String(adesso));
        });
        chips.appendChild(c);
      }
      chips.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); B().apri({ x: e.clientX, y: e.clientY, righe: [[{ nome: 'Formato di partenza', icona: 'azzera', fa: () => metti({ formato: '' }) }]] }); });
      const conto = nodo('div', 'fc-conto');
      conto.setAttribute('aria-live', 'polite');
      aggiornamenti.push((x) => {
        const p = x.peso();
        const m = x.misure();
        conto.textContent = p ? `${global.SN_FOTO_USCITA.peso(p.byte)}, ${p.w} × ${p.h}` : `–, ${m.w} × ${m.h}`;
        const male = p && (!p.dentro ? 'Sotto questo peso la foto non ci sta' : !p.leggibile ? 'A questo peso le scritte piccole non si leggono più' : '');
        if (male) conto.appendChild(nodo('span', 'fc-attento', male));
      });
      s.append(chips, conto);
    }
    // Luce e colore: il valore si vede passando sopra o quando non è zero.
    {
      const s = sezione('luce', P().nome(APP, 'luce'));
      for (const [campo, nome] of [['luce', 'Luminosità'], ['contrasto', 'Contrasto'], ['saturazione', 'Saturazione'], ['calore', 'Calore']]) {
        s.appendChild(cursore(nome, { min: -100, leggi: (x) => x.stato()[campo], fai: (x, v) => F().regola(x.stato(), campo, v), zero: 0 }));
      }
    }
    {
      const s = sezione('filtri', P().nome(APP, 'filtri'));
      const chips = nodo('div', 'fc-scelte');
      let intensita = false;
      for (const f of F().FILTRI.filter((x) => x.id !== 'nessuno')) {
        const c = nodo('button', 'fc-scelta', f.nome);
        c.type = 'button';
        c.dataset.filtro = f.id;
        const con = () => F().filtra(sess.stato(), sess.stato().filtro === f.id ? 'nessuno' : f.id);
        c.addEventListener('pointerenter', () => { if (vivo(sess) && sess.stato().filtro !== f.id) sess.anteprima(F().filtra(sess.stato(), f.id)); });
        c.addEventListener('pointerleave', () => { if (vivo(sess)) sess.anteprima(null); });
        c.addEventListener('click', () => { if (vivo(sess)) sess.metti(con(), 'Filtro'); });
        c.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!vivo(sess)) return;
          intensita = true;
          if (sess.stato().filtro !== f.id) sess.metti(F().filtra(sess.stato(), f.id), 'Filtro'); else aggiorna(sess);
        });
        aggiornamenti.push((x) => { const si = x.stato().filtro === f.id; c.classList.toggle('fc-acceso', si); c.setAttribute('aria-pressed', String(si)); });
        chips.appendChild(c);
      }
      const forza = cursore('Intensità', { min: 5, leggi: (x) => x.stato().forza, fai: (x, v) => F().filtra(x.stato(), x.stato().filtro, v), zero: 100 });
      aggiornamenti.push((x) => { if (x.stato().filtro === 'nessuno') intensita = false; forza.hidden = !(intensita || x.stato().forza !== 100); });
      s.append(chips, forza);
    }
    // Quello che la foto racconta di sé. Senza dati la sezione non c'è.
    const haDati = () => { const m = vivo(sess) && sess.foto().meta; return !!m && !!(m.gps || m.data || m.macchina || m.ai); };
    {
      const s = sezione('dati', P().nome(APP, 'dati'));
      const elenco = nodo('div', 'fc-dati');
      const lascia = nodo('label', 'fc-interruttore');
      const si = document.createElement('input');
      si.type = 'checkbox';
      lascia.append(si, nodo('span', '', 'Lascia la posizione'));
      lascia.title = 'Chi riceve la foto vede sulla mappa dove è stata scattata';
      si.addEventListener('change', () => { if (vivo(sess)) sess.metti({ ...sess.stato(), posizione: si.checked }, 'Posizione dello scatto'); });
      s.append(elenco, lascia);
      let visto = null;
      aggiornamenti.push((x) => {
        const m = x.foto().meta;
        s.hidden = !haDati();
        lascia.hidden = !m.gps;
        si.checked = x.stato().posizione;
        if (visto === m) return;
        visto = m;
        const dove = m.gps ? puntoLetto(m.gps) : '';
        // Due numeri non dicono che luogo è: lo dice la mappa, che si apre solo col clic.
        const mappa = () => {
          const [lat, lon] = [m.gps.lat, m.gps.lon].map((v) => Math.round(v * 1e5) / 1e5);
          manda({ type: MSG().OPEN_URL, url: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}` });
        };
        elenco.replaceChildren(...[dataLetta(m.data), m.macchina, dove, m.ai ? 'Dichiara di essere fatta con l\'AI' : ''].filter(Boolean).map((v) => {
          const r = nodo(v === dove ? 'button' : 'div', 'fc-dato', v);
          if (v === dove) { r.type = 'button'; r.classList.add('fc-mappa'); r.dataset.tip = 'Vedi sulla mappa'; r.addEventListener('click', mappa); }
          r.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            B().apri({ x: e.clientX, y: e.clientY, righe: [[...(v === dove ? [{ nome: 'Vedi sulla mappa', icona: 'dati', fa: mappa }] : []), { nome: 'Copia', icona: 'copia', fa: () => navigator.clipboard.writeText(v).catch(() => {}) }]] });
          });
          return r;
        }));
      });
    }

    function cursore(nome, { min, leggi, fai, zero }) {
      const w = nodo('label', 'fc-cursore');
      const testa = nodo('span', 'fc-cursore-testa');
      const valore = nodo('output', '');
      testa.append(nodo('span', '', nome), valore);
      const i = document.createElement('input');
      Object.assign(i, { type: 'range', min: String(min), max: '100', step: '1' });
      i.setAttribute('aria-label', nome);
      w.append(testa, i);
      const scrivi = (v) => { valore.textContent = v > 0 && min < 0 ? `+${v}` : String(v); w.classList.toggle('fc-mosso', v !== zero); };
      let rotella = null;
      const muovi = (v) => { if (vivo(sess)) sess.prova(fai(sess, v)); scrivi(v); };
      const ferma = (v) => { if (vivo(sess)) sess.metti(fai(sess, v)); };
      i.addEventListener('input', () => muovi(Number(i.value)));
      i.addEventListener('change', () => ferma(Number(i.value)));
      w.addEventListener('dblclick', (e) => { e.preventDefault(); i.value = String(zero); ferma(zero); });
      w.addEventListener('wheel', (e) => {
        if (!vivo(sess)) return;
        e.preventDefault();
        i.value = String(Number(i.value) + (e.deltaY < 0 ? 2 : -2));
        muovi(Number(i.value));
        clearTimeout(rotella);
        rotella = setTimeout(() => ferma(Number(i.value)), 350);
      }, { passive: false });
      w.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!vivo(sess)) return;
        B().apri({ x: e.clientX, y: e.clientY, righe: [[
          { nome: 'Azzera', icona: 'azzera', fa: () => ferma(zero) },
          { nome: 'Scrivi il numero', icona: 'numero', fa: () => scriviNumero() },
        ]] });
      });
      function scriviNumero() {
        const c = document.createElement('input');
        Object.assign(c, { type: 'text', inputMode: 'numeric', value: i.value, className: 'fc-numero' });
        c.setAttribute('aria-label', nome);
        valore.replaceWith(c);
        let chiuso = false;
        const fine = (tieni) => {
          if (chiuso) return;
          chiuso = true;
          c.replaceWith(valore);
          const v = Math.round(Number(c.value.replace(',', '.')));
          if (tieni && Number.isFinite(v)) ferma(Math.max(min, Math.min(100, v)));
        };
        c.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fine(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fine(false); } });
        c.addEventListener('blur', () => fine(true));
        c.focus();
        c.select();
      }
      aggiornamenti.push((x) => { const v = leggi(x); if (!i.matches(':active') && !rotella) i.value = String(v); scrivi(v); rotella = null; });
      return w;
    }

    function mostraAltro(si, da = '') {
      aperto = !!si && !spento;
      altro.hidden = !aperto;
      altro.dataset.da = da;
      piu.setAttribute('aria-expanded', String(aperto));
      piu.classList.toggle('fc-acceso', aperto);
      if (aperto && da) {
        const s = altro.querySelector(`[data-sezione="${da}"]`);
        if (s) s.scrollIntoView({ block: 'nearest' });
      }
      riferisci();
      if (opts.suCambio) opts.suCambio();
    }

    // ── Annulla e Copia ──
    destro(annulla, () => {
      const st = sess.storia();
      const passi = st.nomi.map((n, i) => ({ nome: i ? n || 'Modifica' : 'Foto di partenza', acceso: i === st.i, fa: () => sess.vai(i) })).reverse();
      return [...(sess.puoAvanti() ? [[{ nome: `Rifai${tasto('Ctrl+Y') ? ` (${tasto('Ctrl+Y')})` : ''}`, icona: 'rifai', fa: () => sess.avanti() }]] : []), { elenco: passi }];
    });
    destro(copia, () => [[
      { nome: 'Salva una copia', icona: 'salva', fa: () => sess.salvaCopia() },
      ...((opts.voci && opts.voci()) || []),
      ...(sess.modificata() ? [{ nome: 'Togli tutte le modifiche', icona: 'originale', fa: () => sess.ripristina() }] : []),
    ]]);
    copia.draggable = true;
    copia.addEventListener('pointerenter', () => { if (vivo(sess)) sess.preparaFuori(); });
    copia.addEventListener('dragstart', (e) => { if (vivo(sess)) sess.portaFuori(e); else e.preventDefault(); });

    function aggiorna(s) {
      sess = s && !s.chiusa() ? s : null;
      const ok = vivo(sess);
      colonna.classList.toggle('fc-spenta', !ok);
      for (const b of colonna.querySelectorAll('.fc-tasto')) if (b.dataset.id !== 'chiudi') b.disabled = !ok;
      altro.inert = !ok;
      if (!ok) return;
      const chi = stato.elementi.join() + haDati();
      if (strumenti.dataset.chi !== chi) { strumenti.dataset.chi = chi; disegnaColonna(); }
      for (const [id, b] of nodi) {
        b.classList.toggle('fc-acceso', acceso(id));
        b.setAttribute('aria-pressed', String(acceso(id)));
        if (id === 'segna') etichetta(b, nomeDi(id));
      }
      for (const b of riposti.children) b.classList.toggle('fc-acceso', acceso(b.dataset.id));
      annulla.disabled = !sess.puoIndietro();
      const passo = F().nomePasso(sess.storia());
      etichetta(annulla, passo && sess.puoIndietro() ? `Annulla: ${passo.toLowerCase()}` : 'Annulla');
      const p = sess.peso();
      etichetta(copia, p ? `Copia, ${global.SN_FOTO_USCITA.peso(p.byte)}` : 'Copia');
      for (const f of aggiornamenti) f(sess);
    }
    const smetti = FR().ascolta(aggiorna);

    // Il tasto degli strumenti e la chat aprono il «+»: la colonna è già lì. Spingere sul bordo no, ci si passa di continuo.
    function riferisci() { manda({ type: MSG().PANNELLO_APP_STATO, app: spento ? '' : APP, aperto, dentro: false, motivo: aperto ? 'clic' : '', transito: 0 }); }
    chrome.runtime.onMessage.addListener((m) => {
      if (!m || typeof m !== 'object') return;
      if (m.type === MSG().PANNELLO_APP_CAMBIATO && m.app === APP && m.stato) { stato = P().normalizza(APP, m.stato); disegnaColonna(); aggiorna(sess); }
      else if (m.type === MSG().PANNELLO_APP_COMANDO && !spento) {
        if (m.motivo !== 'tasto' && m.motivo !== 'chat') return;
        if (m.azione === 'commuta') mostraAltro(!aperto);
        else if (m.azione === 'apri') mostraAltro(true);
        else if (m.azione === 'chiudi') mostraAltro(false);
      }
    });
    disegnaColonna();
    aggiorna(FR().attiva());
    manda({ type: MSG().PANNELLO_APP_LEGGI, app: APP }).then((r) => { if (r && r.ok && r.stato) { stato = P().normalizza(APP, r.stato); disegnaColonna(); aggiorna(sess); } });

    return {
      nodo: colonna, altro, LARGHEZZA,
      aperto: () => aperto,
      apri: (da) => mostraAltro(true, da),
      chiudi: () => mostraAltro(false),
      accendi(si) {
        // Ripeterlo a vuoto direbbe al main che l'Editor non ha più il suo pannello.
        if (spento === !si) return;
        spento = !si;
        colonna.hidden = spento;
        if (spento && aperto) mostraAltro(false); else riferisci();
      },
      via() { smetti(); colonna.remove(); altro.remove(); },
    };
  }

  global.SN_FOTO_COLONNA = Object.freeze({ crea, LARGHEZZA });
})(typeof globalThis !== 'undefined' ? globalThis : this);
