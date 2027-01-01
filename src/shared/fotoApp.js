// Le app della foto nella barra destra (#4298): cosa fa ognuna, le sue opzioni, i widget «Luce e colore» e «Filtri», le
// pagine «Peso e formato» e «Dati dello scatto». Seguono la sessione attiva di fotoRitocco.js; posti, trascinamenti e menu
// li mette la griglia (grigliaPannello.js).

(function (global) {
  'use strict';

  const APP = 'foto';
  // Fermi per questo tempo si rifanno le miniature: in mezzo a un gesto toglierebbero fluidità al cursore.
  const QUIETE_MS = 60;
  const LATO_MINIATURA = 200;
  const F = () => global.SN_FOTO_MODIFICHE;
  const FR = () => global.SN_FOTO_RITOCCO;
  const B = () => global.SN_FOTO_BOX;
  const P = () => global.SN_PANNELLI_APP;
  const MSG = () => (global.SN_MSG && global.SN_MSG.MSG) || {};
  const manda = (msg) => { try { return Promise.resolve(chrome.runtime.sendMessage(msg)).catch(() => null); } catch (_) { return Promise.resolve(null); } };
  const nodo = (tag, classe, testo) => { const n = document.createElement(tag); if (classe) n.className = classe; if (testo) n.textContent = testo; return n; };
  const numero = (v) => Number(String(v).replace(/\s/g, '').replace(',', '.'));
  const suMac = () => !!(global.SN_TASTI && global.SN_TASTI.suMac());
  const quanto = (byte) => global.SN_FOTO_USCITA.peso(byte);

  // «2026:12:20 10:00:00» come la scrive la macchina → «20 dicembre 2026, 10:00». Una data mai impostata non si mostra.
  function dataLetta(t) {
    const m = /^(\d{4})\D(\d\d)\D(\d\d)(?:\D(\d\d)\D(\d\d))?/.exec(t || '');
    if (!m || !Number(m[1]) || !Number(m[2]) || !Number(m[3])) return /[1-9]/.test(t || '') ? t : '';
    const giorno = new Intl.DateTimeFormat('it-IT', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(m[1], m[2] - 1, m[3])));
    return m[4] ? `${giorno}, ${m[4]}:${m[5]}` : giorno;
  }
  const puntoLetto = ({ lat, lon }) => [[lat, 'N', 'S'], [lon, 'E', 'O']].map(([v, piu, meno]) => `${global.SN_NUMERI.cifra(Math.abs(v), { max: 5 })}° ${v < 0 ? meno : piu}`).join(', ');

  // opts: { cercaDati?() → la funzione di «Cerca dati da coprire» quando serve, file?() → { sostituisci(), mostra() } se la foto
  //         è un file del computer, lasciata?(id, x, y) → vero se la casella sotto la foto ha preso l'app }.
  // Torna { definizioni, extra } per pannelloDestro.js, `barra` per fotoProposte.js, e collega(pannello) una volta creato.
  function crea(opts = {}) {
    let pannello = null;
    let sess = null;
    const vivo = () => !!sess && sess.pronta();
    const file = () => (opts.file && opts.file()) || null;

    // ── strumenti che restano in mano ──
    const acceso = (id) => !!sess && (sess.strumento() === id || (id === 'ritaglia' && sess.strumento() === 'linea'));
    const commuta = (id) => { if (acceso(id)) sess.lasciaStrumento(); else sess.usa(id); };
    const usaSegno = (parti) => { FR().ricorda(parti); sess.usa('segna'); };
    const nomeForma = () => F().FORME.find((x) => x.id === FR().ricordo().forma).nome;
    const cercaDati = () => (opts.cercaDati ? opts.cercaDati() : null);
    function raddrizza() { sess.usa('linea'); FR().avviso('Traccia una linea lungo un bordo che deve stare dritto'); }
    const specchia = (verso) => sess.trasforma((s) => F().capovolgi(s, verso), 'Specchia');
    const gira = (verso) => sess.trasforma((s) => F().ruota(s, verso), 'Ruota');
    const forma = (id) => {
      const mia = () => acceso('segna') && FR().ricordo().forma === id;
      return {
        icona: id, acceso: mia,
        usa: () => { if (mia()) sess.lasciaStrumento(); else usaSegno({ forma: id }); },
        voci: () => { const r = FR().ricordo(); return [B().spessori(r.spessore, (x) => usaSegno({ ...x, forma: id })), B().colori(r.colore, (x) => usaSegno({ ...x, forma: id }))]; },
      };
    };

    // ── la storia ──
    const voceRifai = () => (sess.puoAvanti() ? [{ nome: 'Rifai', icona: 'rifai', fa: () => sess.avanti() }] : []);
    const voceOriginale = () => (sess.modificata() ? [{ nome: 'Torna all\'originale', icona: 'tornaOriginale', fa: () => sess.ripristina() }] : []);
    function passi() {
      const st = sess.storia();
      return st.nomi.map((n, i) => ({ nome: i ? n || 'Modifica' : 'Foto di partenza', acceso: i === st.i, fa: () => sess.vai(i) })).reverse();
    }
    // Confronta dall'elenco resta finché non si tocca altro: lì non c'è un tasto da tenere premuto.
    function confrontaFinoAlProssimoGesto() {
      const s = sess;
      s.tieni(true);
      const via = () => { s.tieni(false); for (const t of ['pointerdown', 'keydown']) document.removeEventListener(t, via, true); };
      setTimeout(() => { for (const t of ['pointerdown', 'keydown']) document.addEventListener(t, via, true); }, 0);
    }

    // ── peso e formato ──
    const esci = (parti) => sess.metti(F().esci(sess.stato(), parti), 'Peso e formato');
    const formatoAdesso = () => F().tipoUscita(sess.foto().tipo, sess.stato());
    const conPeso = (nome) => { const p = sess.peso(); return p ? `${nome} · ${quanto(p.byte)}` : nome; };
    function contoPeso() {
      const p = sess.peso();
      const m = p || sess.misure();
      return { peso: p ? quanto(p.byte) : '–', misure: m ? `${m.w} × ${m.h}` : '–', male: !p ? '' : !p.dentro ? 'Sotto questo peso la foto non ci sta' : !p.leggibile ? 'A questo peso le scritte piccole non si leggono più' : '' };
    }

    // ── ciò che la foto racconta di sé ──
    const meta = () => (vivo() && sess.foto().meta) || {};
    const conPosizione = (si) => sess.metti({ ...sess.stato(), posizione: si }, 'Posizione dello scatto');
    // Due numeri non dicono che luogo è: lo dice la mappa, che si apre solo col clic.
    function mappa() {
      const [lat, lon] = [meta().gps.lat, meta().gps.lon].map((v) => Math.round(v * 1e5) / 1e5);
      manda({ type: MSG().OPEN_URL, url: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}` });
    }

    const definizioni = {
      copri: {
        icona: 'copri', acceso: () => acceso('copri'), usa: () => commuta('copri'),
        voci: () => [
          B().colori(FR().ricordo().tinta, ({ colore }) => { FR().ricorda({ tinta: colore }); sess.usa('copri'); }),
          ...(cercaDati() ? [[{ nome: 'Cerca dati da coprire', icona: 'cerca', fa: cercaDati() }]] : []),
        ],
      },
      cercaDati: { icona: 'cerca', spento: () => (cercaDati() ? '' : 'già fatto su questa foto'), usa: () => cercaDati()() },
      segna: {
        icona: 'segna', acceso: () => acceso('segna'), usa: () => commuta('segna'), nome: () => `Segna · ${nomeForma()}`,
        voci: () => { const r = FR().ricordo(); return [B().forme(r.forma, usaSegno), B().spessori(r.spessore, usaSegno), B().colori(r.colore, usaSegno)]; },
      },
      freccia: forma('freccia'), penna: forma('penna'), riquadro: forma('riquadro'), testo: forma('testo'),
      ritaglia: {
        icona: 'ritaglia', acceso: () => acceso('ritaglia'), usa: () => commuta('ritaglia'),
        voci: () => {
          const b = sess.ritaglio();
          return [
            F().PROPORZIONI.map((p) => ({ nome: p.nome, icona: p.id, acceso: !!b && b.prop === p.r, fa: () => { sess.usa('ritaglia'); sess.bozzaRitaglio({ prop: p.r }); } })),
            [{ nome: 'Raddrizza su una linea', icona: 'linea', fa: raddrizza },
              ...(sess.stato().ritaglio || sess.stato().angolo ? [{ nome: 'Foto intera', icona: 'originale', fa: () => { sess.lasciaStrumento(); sess.metti({ ...sess.stato(), ritaglio: null, angolo: 0 }, 'Foto intera'); } }] : [])],
          ];
        },
      },
      linea: { icona: 'linea', acceso: () => !!sess && sess.strumento() === 'linea', usa: () => { if (sess.strumento() === 'linea') sess.lasciaStrumento(); else raddrizza(); } },
      ruota: {
        icona: 'ruota', usa: () => gira(1),
        voci: () => [[
          { nome: 'Ruota a sinistra', icona: 'ruotaSx', fa: () => gira(-1) },
          { nome: 'Specchia in orizzontale', icona: 'specchiaH', fa: () => specchia('h') },
          { nome: 'Specchia in verticale', icona: 'specchiaV', fa: () => specchia('v') },
        ]],
      },
      specchia: { icona: 'specchiaH', usa: () => specchia('h'), voci: () => [[{ nome: 'Specchia in verticale', icona: 'specchiaV', fa: () => specchia('v') }]] },
      luce: {
        icona: 'luce', disegna: disegnaLuce,
        voci: () => {
          const s = sess.stato();
          return F().REGOLAZIONI.some((c) => s[c]) ? [[{ nome: 'Azzera luce e colore', icona: 'azzera', fa: () => sess.metti(F().REGOLAZIONI.reduce((a, c) => F().regola(a, c, 0), sess.stato()), 'Luce e colore') }]] : [];
        },
      },
      filtri: {
        icona: 'filtri', disegna: disegnaFiltri,
        voci: () => [[{ nome: 'Regola l\'intensità', icona: 'sliders', fa: () => pannello.griglia().apriPagina('filtri') }]],
      },
      peso: {
        icona: 'peso', apre: true, disegna: disegnaPeso, nome: () => conPeso('Peso e formato'),
        voci: () => [
          { elenco: F().FORMATI.map((f) => ({ nome: f.nome, acceso: formatoAdesso() === f.id, fa: () => esci({ formato: f.id }) })) },
          ...(sess.stato().uscita.maxByte || sess.stato().uscita.lato ? [[{ nome: 'Togli i limiti', icona: 'azzera', fa: () => esci({ maxByte: 0, lato: 0 }) }]] : []),
        ],
      },
      dati: {
        icona: 'dati', apre: true, disegna: disegnaDati,
        voci: () => (meta().gps ? [[
          { nome: 'Vedi sulla mappa', icona: 'luogo', fa: mappa },
          { nome: 'Lascia la posizione', icona: 'spunta', acceso: sess.stato().posizione, fa: () => conPosizione(!sess.stato().posizione) },
        ]] : []),
      },
      copia: { icona: 'copia', usa: () => sess.copia(), voci: () => [['salva', 'sostituisci', 'cartella'].filter((id) => !perche(id)).map((id) => ({ nome: P().nome(APP, id), icona: id, fa: definizioni[id].usa }))] },
      condividi: {
        // Il peso lo ha solo il file, che parte su Mac: altrove va negli appunti, e la riga dice questo.
        icona: 'condividi', usa: () => sess.condividiFoto(), nome: () => (suMac() ? conPeso('Condividi') : 'Condividi: copia, poi incolli'),
        voci: () => { const n = sess.pesoLeggera(); return n ? [{ elenco: [{ nome: `Condividi leggera${suMac() ? ` · ${quanto(n)}` : ''}`, fa: () => sess.condividiFoto({ leggera: true }) }] }] : []; },
      },
      salva: { icona: 'salva', usa: () => sess.salvaCopia(), nome: () => conPeso('Salva una copia') },
      sostituisci: { icona: 'sostituisci', manca: () => (file() ? '' : 'questa foto non è un file del computer'), spento: () => (sess.modificata() ? '' : 'non l\'hai ancora modificata'), usa: () => file().sostituisci() },
      cartella: { icona: 'cartella', manca: () => (file() ? '' : 'questa foto non è un file del computer'), usa: () => file().mostra() },
      annulla: {
        icona: 'annulla', spento: () => (sess.puoIndietro() ? '' : 'non c\'è niente da annullare'), usa: () => sess.indietro(),
        nome: () => { const n = F().nomePasso(sess.storia()); return n ? `Annulla · ${n}` : 'Annulla'; },
        voci: () => [[...voceRifai(), ...voceOriginale()], { elenco: passi() }],
        // Spento è solo il clic: ciò che si era annullato si rifà da qui.
        vociDaSpento: () => (vivo() ? voceRifai() : []),
      },
      rifai: { icona: 'rifai', spento: () => (sess.puoAvanti() ? '' : 'non c\'è niente da rifare'), usa: () => sess.avanti() },
      originale: { icona: 'tornaOriginale', spento: () => (sess.modificata() ? '' : 'è già com\'era'), usa: () => sess.ripristina() },
      confronta: { icona: 'confronta', spento: () => (sess.modificata() ? '' : 'è già com\'era'), premi: (si) => { if (vivo()) sess.tieni(si); }, usa: confrontaFinoAlProssimoGesto },
    };
    for (const d of Object.values(definizioni)) { const suo = d.spento; d.spento = () => (!vivo() ? 'la foto non è pronta' : suo ? suo() : ''); }
    function perche(id) { const d = definizioni[id]; return (d.manca && d.manca()) || d.spento(); }

    // ── un cursore: icona e barra; nome e valore stanno nella riga della barra, sotto il puntatore ──
    function cursore(host, aiuti, { nome, icona, min, zero, leggi, fai }) {
      const w = nodo('div', 'fa-riga');
      w.innerHTML = B().icona(icona, 20);
      const i = document.createElement('input');
      Object.assign(i, { type: 'range', min: String(min), max: '100', step: '1' });
      i.setAttribute('aria-label', nome);
      w.appendChild(i);
      host.appendChild(w);
      let rotella = null;
      const muovi = (v) => { if (vivo()) sess.prova(fai(v)); aiuti.dici(); };
      const ferma = (v) => { i.value = String(v); if (vivo()) sess.metti(fai(v)); aiuti.dici(); };
      i.addEventListener('input', () => muovi(Number(i.value)));
      i.addEventListener('change', () => ferma(Number(i.value)));
      w.addEventListener('dblclick', (e) => { e.preventDefault(); ferma(zero); });
      // Con una barra che scorre la rotella resta sua: cambierebbe la foto a chi sta solo scendendo.
      w.addEventListener('wheel', (e) => {
        const sc = w.closest('.gp-corpo');
        if (!vivo() || i.disabled || (sc && sc.scrollHeight > sc.clientHeight)) return;
        e.preventDefault();
        i.value = String(Number(i.value) + (e.deltaY < 0 ? 2 : -2));
        muovi(Number(i.value));
        clearTimeout(rotella);
        rotella = setTimeout(() => { rotella = null; ferma(Number(i.value)); }, 350);
      }, { passive: false });
      aiuti.nomina(w, () => { const v = Number(i.value); return i.disabled ? nome : `${nome} ${v > 0 && min < 0 ? '+' : ''}${v}`; });
      aiuti.destro(w, () => (vivo() && !i.disabled ? [[
        { nome: 'Azzera', icona: 'azzera', fa: () => ferma(zero) },
        { nome: 'Scrivi il numero', icona: 'numero', fa: scriviNumero },
      ]] : []));
      function scriviNumero() {
        const c = document.createElement('input');
        Object.assign(c, { type: 'text', inputMode: 'numeric', value: i.value, className: 'fa-numero' });
        c.setAttribute('aria-label', nome);
        c.dataset.escSuo = '';
        i.replaceWith(c);
        let chiuso = false;
        const fine = (tieni) => {
          if (chiuso) return;
          chiuso = true;
          c.replaceWith(i);
          const v = Math.round(numero(c.value));
          if (tieni && Number.isFinite(v)) ferma(Math.max(min, Math.min(100, v)));
        };
        c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fine(e.key === 'Enter'); } });
        c.addEventListener('blur', () => fine(true));
        c.focus();
        c.select();
      }
      return { nodo: w, campo: i, aggiorna() { if (!i.matches(':active') && !rotella && vivo()) i.value = String(leggi(sess.stato())); } };
    }

    function disegnaLuce(host, _misura, aiuti) {
      const righe = [['luce', 'Luminosità'], ['contrasto', 'Contrasto'], ['saturazione', 'Saturazione'], ['calore', 'Calore']].map(([campo, nome]) => cursore(host, aiuti, {
        nome, icona: campo, min: -100, zero: 0, leggi: (s) => s[campo], fai: (v) => F().regola(sess.stato(), campo, v),
      }));
      host.classList.add('fa-luce');
      return () => { for (const r of righe) r.aggiorna(); };
    }

    // ── le miniature dei filtri: la foto com'è adesso, ritagliata e coperta, rifatte a ogni modifica ──
    const miniature = new Map();
    let fatteDi = '';
    let fattePer = null;
    let quiete = null;
    const inVista = new Set();
    const FILTRI = () => F().FILTRI.filter((x) => x.id !== 'nessuno');
    function miniatureOra() {
      quiete = null;
      if (!vivo()) return;
      const s = sess.stato();
      const k = JSON.stringify({ ...s, filtro: '', forza: 0, uscita: null, posizione: null });
      const foto = sess.foto();
      if (k !== fatteDi || foto !== fattePer) {
        fatteDi = k;
        fattePer = foto;
        for (const f of FILTRI()) miniature.set(f.id, global.SN_FOTO_DISEGNO.rendi(foto.base, F().filtra(s, f.id, 100), { maxLato: LATO_MINIATURA, tela: miniature.get(f.id) || null }));
      }
      for (const posa of inVista) posa();
    }
    function chiediMiniature() { if (!quiete && vivo() && inVista.size) quiete = setTimeout(miniatureOra, QUIETE_MS); }

    function disegnaFiltri(host, misura, aiuti) {
      const pagina = misura === 'pagina';
      host.classList.add('fa-filtri');
      const righe = pagina ? host.appendChild(nodo('div', 'fa-miniature')) : host;
      const tasti = FILTRI().map((f) => {
        const b = nodo('button', 'fa-filtro fa-attesa');
        b.type = 'button';
        b.dataset.filtro = f.id;
        b.dataset.tip = '';
        b.setAttribute('aria-label', f.nome);
        const tela = nodo('canvas');
        b.appendChild(tela);
        b.addEventListener('pointerenter', () => { if (vivo() && sess.stato().filtro !== f.id) sess.anteprima(F().filtra(sess.stato(), f.id)); });
        b.addEventListener('pointerleave', () => { if (vivo()) sess.anteprima(null); });
        b.addEventListener('click', () => { if (vivo()) sess.metti(F().filtra(sess.stato(), sess.stato().filtro === f.id ? 'nessuno' : f.id), 'Filtro'); });
        aiuti.nomina(b, () => f.nome);
        aiuti.destro(b, () => (pagina ? [] : definizioni.filtri.voci()));
        righe.appendChild(b);
        return { f, b, tela };
      });
      const forza = pagina ? cursore(host, aiuti, { nome: 'Intensità', icona: 'contrasto', min: 5, zero: 100, leggi: (s) => s.forza, fai: (v) => F().filtra(sess.stato(), sess.stato().filtro, v) }) : null;
      const posa = () => {
        if (!host.isConnected) { inVista.delete(posa); return; }
        for (const { f, b, tela } of tasti) {
          const m = miniature.get(f.id);
          if (!m || fattePer !== (sess && sess.foto())) { b.classList.add('fa-attesa'); continue; }
          tela.width = m.width;
          tela.height = m.height;
          tela.getContext('2d').drawImage(m, 0, 0);
          b.classList.remove('fa-attesa');
        }
      };
      inVista.add(posa);
      setTimeout(posa, 0);
      return () => {
        for (const { f, b } of tasti) {
          const si = vivo() && sess.stato().filtro === f.id;
          b.classList.toggle('fa-acceso', si);
          b.setAttribute('aria-pressed', String(si));
        }
        if (forza) { forza.campo.disabled = !vivo() || sess.stato().filtro === 'nessuno'; forza.aggiorna(); }
        chiediMiniature();
      };
    }

    // ── peso, formato e dimensioni: chi manda una foto pensa ai megabyte, non alla qualità ──
    function disegnaPeso(host, misura, aiuti) {
      if (misura !== 'pagina') return inBreve(host, () => { const c = contoPeso(); return [c.peso, c.misure]; });
      const aggiornamenti = [];
      const campo = (testo, unita, scrivi, leggi) => {
        const l = nodo('label', 'fc-campo');
        l.append(nodo('span', '', testo));
        const i = document.createElement('input');
        i.type = 'text';
        i.inputMode = 'decimal';
        i.placeholder = '–';
        i.dataset.escSuo = '';
        l.append(i, nodo('span', 'fc-unita', unita));
        const scriviOra = () => { if (vivo()) scrivi(numero(i.value) || 0); };
        i.addEventListener('change', scriviOra);
        i.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); scriviOra(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); i.value = leggi(sess.stato().uscita); i.blur(); }
        });
        aiuti.destro(l, () => [[{ nome: 'Togli il limite', icona: 'azzera', fa: () => { i.value = ''; scriviOra(); } }]]);
        aggiornamenti.push(() => { if (document.activeElement !== i) i.value = leggi(sess.stato().uscita); });
        host.appendChild(l);
      };
      campo('Massimo', 'MB', (v) => esci({ maxByte: v * 1e6 }), (u) => (u.maxByte ? String(Math.round(u.maxByte / 1e4) / 100).replace('.', ',') : ''));
      campo('Lato lungo', 'px', (v) => esci({ lato: v }), (u) => (u.lato ? String(u.lato) : ''));
      const scelte = host.appendChild(nodo('div', 'fc-scelte'));
      for (const f of F().FORMATI) {
        const c = nodo('button', 'fc-scelta', f.nome);
        c.type = 'button';
        c.addEventListener('click', () => { if (vivo()) esci({ formato: sess.stato().uscita.formato === f.id ? '' : f.id }); });
        aggiornamenti.push(() => { const si = formatoAdesso() === f.id; c.classList.toggle('fc-acceso', si); c.setAttribute('aria-pressed', String(si)); });
        scelte.appendChild(c);
      }
      aiuti.destro(scelte, () => [[{ nome: 'Formato di partenza', icona: 'azzera', fa: () => esci({ formato: '' }) }]]);
      const conto = host.appendChild(nodo('div', 'fc-conto'));
      conto.setAttribute('aria-live', 'polite');
      aggiornamenti.push(() => {
        const c = contoPeso();
        conto.textContent = `${c.peso}, ${c.misure}`;
        if (c.male) conto.appendChild(nodo('span', 'fc-attento', c.male));
      });
      return () => { if (vivo()) for (const f of aggiornamenti) f(); };
    }

    function disegnaDati(host, misura, aiuti) {
      const dati = () => { const m = meta(); return { quando: dataLetta(m.data), con: m.macchina || '', dove: m.gps ? puntoLetto(m.gps) : '', ai: !!m.ai }; };
      if (misura !== 'pagina') return inBreve(host, () => { const d = dati(); return [d.quando || '–', d.con || d.dove || '–']; });
      const elenco = host.appendChild(nodo('dl', 'fa-dati'));
      const lascia = host.appendChild(nodo('label', 'fc-interruttore'));
      const si = document.createElement('input');
      si.type = 'checkbox';
      lascia.append(si, nodo('span', '', 'Lascia la posizione'));
      lascia.title = 'Chi riceve la foto vede sulla mappa dove è stata scattata';
      si.addEventListener('change', () => { if (vivo()) conPosizione(si.checked); });
      let visto = null;
      return () => {
        if (!vivo()) return;
        const m = meta();
        lascia.hidden = !m.gps;
        si.checked = sess.stato().posizione;
        if (visto === m) return;
        visto = m;
        const d = dati();
        elenco.replaceChildren(...[['Quando', d.quando], ['Con', d.con], ['Dove', d.dove], ...(d.ai ? [['Origine', 'Dichiara di essere fatta con l\'AI']] : [])].flatMap(([nome, v]) => {
          const r = nodo('dd', '', v === d.dove && v ? '' : v || '–');
          if (v && v === d.dove) {
            const b = r.appendChild(nodo('button', 'fc-mappa', v));
            b.type = 'button';
            b.dataset.tip = 'Vedi sulla mappa';
            b.addEventListener('click', mappa);
          }
          if (v) aiuti.destro(r, () => [[...(v === d.dove ? [{ nome: 'Vedi sulla mappa', icona: 'luogo', fa: mappa }] : []), { nome: 'Copia', icona: 'copia', fa: () => navigator.clipboard.writeText(v).then(() => FR().avviso('Copiato')).catch(() => FR().avviso('Non sono riuscito a copiarlo: riprova')) }]]);
          return [nodo('dt', '', nome), r];
        }));
      };
    }
    // Peso e Dati larghi tre celle: le due cose da tenere d'occhio; il resto si apre col clic.
    function inBreve(host, righe) {
      host.classList.add('fa-breve');
      const [a, b] = [host.appendChild(nodo('strong')), host.appendChild(nodo('span'))];
      return () => { const [x, y] = vivo() ? righe() : ['–', '–']; if (a.textContent !== x) a.textContent = x; if (b.textContent !== y) b.textContent = y; };
    }

    // ── la barra a parole, dalla casella della foto: le stesse mosse del mouse (pannelliApp.js § aParole) ──
    const barra = {
      situazione() {
        const s = pannello.stato();
        return `Barra degli strumenti: ${pannello.aperto() ? 'aperta' : 'nascosta'}, ${s.bloccato ? 'ferma' : 'a scomparsa'}. Dentro, in ordine: ${s.griglia.map((p) => `${P().nome(APP, p.id)}${p.w * p.h > 1 ? ' (grande)' : ''}`).join(', ')}.`;
      },
      async comanda(m) {
        const fai = String((m && m.operazione) || '').toLowerCase();
        if (fai === 'apri') { pannello.apri('chat'); return {}; }
        if (fai === 'chiudi') { pannello.chiudi(); return {}; }
        const a = fai === 'blocca' || fai === 'sblocca' ? { op: { op: 'blocca', bloccato: fai === 'blocca' } } : P().aParole(APP, pannello.stato(), m);
        if (a.errore) return { errore: a.id ? `«${P().nome(APP, a.id)}»: ${a.errore}.` : 'Non ho capito quale strumento della barra: prova a dirmi il suo nome.' };
        const r = await pannello.mossa(a.op);
        if (!r || !r.ok) return { errore: 'Non sono riuscito a cambiare la barra: riprova.' };
        // Cambiata a barra chiusa, chi l'ha chiesto la vede cambiata.
        if (r.cambiato && fai !== 'sblocca') pannello.apri('chat');
        return { siAnnulla: !!r.cambiato && fai !== 'annulla' && a.op.op !== 'blocca' };
      },
    };

    // ── la sessione cambia sotto la barra, che resta la stessa ──
    let dopo = null;
    const smetti = FR().ascolta((s) => {
      sess = s && !s.chiusa() ? s : null;
      const g = pannello && pannello.app === APP && pannello.griglia();
      if (g) g.aggiorna();
      // La copia leggera serve solo nel menu di Condividi: si prepara a barra aperta, quando la foto è ferma.
      clearTimeout(dopo);
      if (g && pannello.aperto()) dopo = setTimeout(() => { if (vivo() && sess.ferma()) sess.pesoLeggera(); }, 500);
    });
    sess = FR().attiva();

    return {
      definizioni,
      extra: {
        menu: B(),
        avviso: (t, o) => FR().avviso(t, o),
        // Scelto uno strumento da usare sulla foto, la barra si leva appena il puntatore ci va.
        subito: () => !!sess && !!sess.strumento(),
        lasciata: (id, x, y) => !!(opts.lasciata && opts.lasciata(id, x, y)),
      },
      barra,
      collega(p) { pannello = p; },
      via: smetti,
    };
  }

  global.SN_FOTO_APP = Object.freeze({ APP, crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
