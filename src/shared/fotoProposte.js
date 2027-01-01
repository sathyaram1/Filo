// Sotto la foto aperta (#3489): al massimo tre proposte vere in quel momento, la riga dei dati coperti e la casella per
// chiedere a parole. Le misure le fa fotoMisure.js sul computer, i passi a parole fotoAgente.js. Mai niente applicato da solo.

(function (global) {
  'use strict';

  const MAX = 3;
  const FR = () => global.SN_FOTO_RITOCCO;
  const M = () => global.SN_FOTO_MODIFICHE;
  const AG = () => global.SN_FOTO_AGENTE;
  const D = () => global.SN_DATI_PERSONALI;
  const MSG = () => global.SN_MSG.MSG;
  const chiedi = (m) => Promise.resolve().then(() => chrome.runtime.sendMessage(m)).catch(() => null);
  const inOzio = () => new Promise((ok) => (global.requestIdleCallback ? global.requestIdleCallback(ok, { timeout: 400 }) : setTimeout(ok, 30)));
  const quanto = (n) => global.SN_FOTO_USCITA.peso(n);

  // Le preferenze valgono per tutte le foto aperte, e cambiano sotto i piedi se si spengono altrove.
  let accese = null;
  const suPreferenze = new Set();
  function leggiPreferenze(s) { accese = { ...global.SN_CONST.DEFAULT_SETTINGS.foto, ...((s && s.foto) || {}) }; for (const f of suPreferenze) f(); }
  let lette = null;
  function preferenze() {
    if (!lette) {
      lette = chiedi({ type: MSG().GET_SETTINGS }).then((r) => leggiPreferenze(r && r.settings));
      try { chrome.runtime.onMessage.addListener((m) => { if (m && m.type === MSG().SETTINGS_UPDATED) leggiPreferenze(m.settings); }); } catch (_) {}
    }
    return lette;
  }

  // opts: { dove (il nodo che le ospita), casella (vero: anche la casella, il limite della pagina e la conversazione), ambito,
  //         barra?: { comanda(passo) → { errore?, siAnnulla? }, situazione() → una riga } per chi parla della barra (fotoApp.js) }
  function crea(opts) {
    const stati = new WeakMap();
    let sess = null;
    let dentro = false;
    let posti = [];

    const nodo = (tag, classe, dentroA) => { const n = document.createElement(tag); n.className = classe; if (dentroA) dentroA.appendChild(n); return n; };
    const risposta = nodo('div', 'fp-risposta', opts.dove);
    risposta.hidden = true;
    const riga = nodo('div', 'fp-coperti', opts.dove);
    riga.hidden = true;
    const fila = nodo('div', 'fp-proposte', opts.dove);
    let casella = null;

    const stato = (s = sess) => {
      if (!s) return null;
      let v = stati.get(s);
      if (!v) {
        v = { avviato: false, misure: null, dati: D().pulisci(s.opts.dati), cercato: s.opts.datiCercati === true, cerca: false, anticipo: null, limite: null, troppo: false,prove: new Map(), bordi: new Map(), fatta: null, detti: [], giro: null, limiteLetto: false };
        stati.set(s, v);
      }
      return v;
    };
    const viva = (s) => s && !s.chiusa() && s === sess;

    // ── quello che si guarda da soli ──
    async function prepara(s) {
      const st = stato(s);
      if (st.avviato || !s.pronta()) return;
      st.avviato = true;
      const Mis = global.SN_FOTO_MISURE;
      const base = s.foto().base;
      const k = Math.min(1, Mis.LATO / Math.max(base.width, base.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(base.width * k)); c.height = Math.max(1, Math.round(base.height * k));
      const x = c.getContext('2d', { willReadFrequently: true });
      x.imageSmoothingQuality = 'high';
      x.drawImage(base.im || base, 0, 0, c.width, c.height);
      let im = null;
      try { im = x.getImageData(0, 0, c.width, c.height); } catch (_) { return; }
      const m = {};
      // Una misura per volta: chi muove un cursore appena aperta la foto non deve aspettarle tutte.
      for (const [nome, fa] of [['angolo', (i) => -Mis.inclinazione(i) + 0], ['luce', Mis.schiarita], ['scritte', Mis.scritte]]) {
        await inOzio();
        try { m[nome] = fa(im); } catch (_) { m[nome] = null; }
      }
      st.misure = m;
      aggiorna();
      if (m.scritte && !st.cercato) {
        const f = s.foto();
        const r = await chiedi({ type: MSG().FOTO_FILE, op: 'anticipo', byte: new Uint8Array(await f.blob.arrayBuffer()) });
        st.anticipo = !!(r && r.si);
        await preferenze();
        if (st.anticipo && accese.proponiDati && viva(s)) await cerca(s, false);
        aggiorna();
      }
    }

    async function leggiLimite(s) {
      if (!opts.casella) return;
      const st = stato(s);
      await preferenze();
      if (!accese.proponiLimite) return;
      const r = await chiedi({ type: MSG().FOTO_FILE, op: 'limite', gettone: s.opts.gettone || '' });
      const l = (r && r.limite) || null;
      st.limiteLetto = true;
      if (JSON.stringify(l) === JSON.stringify(st.limite)) return;
      st.limite = l;
      st.troppo = false;
      st.prove.clear();
      aggiorna();
    }
    window.addEventListener('focus', () => { if (sess) leggiLimite(sess); });

    // I dati personali che il modello legge nella foto. `chiesta`: l'ha voluto l'utente, e allora anche il niente si dice.
    async function cerca(s, chiesta) {
      const st = stato(s);
      if (st.cerca || !s.pronta()) return;
      st.cerca = true;
      st.chiesta = chiesta;
      aggiorna();
      let r = null;
      try { r = await AG().cercaDati(s.foto(), s.stato(), st.mancata === true); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
      st.cerca = false;
      if (r.ok) {
        st.cercato = true;
        const prima = st.dati.length;
        st.dati = D().unisci(st.dati, r.dati);
        if (s.opts.ricordaDati) s.opts.ricordaDati(st.dati);
        if (chiesta && st.dati.length === prima) FR().avviso(prima ? 'Non ho trovato altri dati personali: controlla lo stesso' : 'Non ho trovato dati personali: controlla lo stesso');
      } else {
        st.mancata = true;
        if (chiesta) errore(r);
      }
      aggiorna();
    }
    function errore(r) {
      if (global.SN_POPUP && global.SN_POPUP.avvisoErrore && (r.code || r.status || r.errorCode)) global.SN_POPUP.avvisoErrore(r);
      else FR().avviso('Non sono riuscito a guardare la foto: riprova fra poco');
    }

    // ── le proposte vere adesso, nell'ordine in cui contano ──
    const misureFoto = (s) => [s.foto().bitmap.width, s.foto().bitmap.height];
    const leggibili = (s, st) => { const [w, h] = misureFoto(s); return st.dati.filter((d) => AG().leggibile(d, w, h, s.stato())); };
    function conCoperture(s, dati) {
      const [w, h] = misureFoto(s);
      const tinta = FR().ricordo().tinta;
      // Lo stesso dato dà sempre lo stesso id: la proposta ridisegnata è uguale a sé stessa, e l'hover non la perde.
      const id = (d) => `d${[d.x, d.y, d.w, d.h].map((v) => Math.round(v * 9999)).join('-')}`;
      return dati.reduce((n, d) => M().metti(n, 'coperture', { ...AG().copertura(d, w, h, tinta), id: id(d) }), s.stato());
    }
    function nomeCopri(dati) {
      const tipi = D().tipiDi(dati);
      return tipi.length > 2 ? `Copri ${dati.length} dati` : `Copri ${D().elenco(tipi)}`;
    }
    // L'angolo da dare alla foto com'è adesso: specchiata, pende dall'altra parte.
    const angolo = (s, st) => { const a = (st.misure && st.misure.angolo) || 0; return s.specchioH !== s.specchioV ? -a : a; };
    // La cornice si misura sulla foto girata com'è adesso: raddrizzato, un foglio ne mostra una che prima non si vedeva.
    function bordi(s, st) {
      const { rot, angolo: gradi, specchioH, specchioV } = s.stato();
      const k = JSON.stringify([rot, gradi, specchioH, specchioV]);
      if (st.bordi.has(k)) return st.bordi.get(k);
      st.bordi.set(k, null);
      inOzio().then(() => {
        const Mis = global.SN_FOTO_MISURE;
        const c = global.SN_FOTO_DISEGNO.rendi(s.foto().base, M().normalizza({ rot, angolo: gradi, specchioH, specchioV }), { maxLato: Mis.LATO });
        try { st.bordi.set(k, Mis.bordi(c.getContext('2d').getImageData(0, 0, c.width, c.height))); } catch (_) {}
        aggiorna();
      });
      return null;
    }
    function perIlLimite(s, st) {
      const l = st.limite;
      const a = s.stato();
      const tipo = M().tipoUscita(s.foto().tipo, a);
      const p = s.peso();
      const byte = p ? p.byte : M().eOriginale(a) ? s.foto().blob.size : 0;
      const ammesso = !l.formati.length || l.formati.includes(tipo);
      // Finché il peso nuovo si calcola vale quello di prima: la proposta non va e viene a ogni gesto.
      if (byte) st.troppo = l.maxByte > 0 && byte > l.maxByte;
      if (ammesso && !st.troppo) return null;
      // Una PNG non ha una qualità da abbassare: rimpicciolirla toglierebbe leggibilità dove un JPG non ne perde.
      const jpg = !l.formati.length || l.formati.includes('image/jpeg');
      const formato = ammesso && (tipo !== 'image/png' || !jpg) ? '' : jpg ? 'image/jpeg' : l.formati[0];
      const nomeF = formato ? M().FORMATI.find((f) => f.id === formato).nome : '';
      const voluto = M().esci(a, { ...(l.maxByte ? { maxByte: l.maxByte } : {}), ...(formato ? { formato } : {}) });
      if (M().uguali(voluto, a)) return null;
      return {
        id: 'limite', chiave: 'proponiLimite', passo: 'Peso e formato', stato: voluto, dove: `Lo chiede ${l.host}`,
        nome: !l.maxByte ? `Passa a ${nomeF}` : formato && formato !== tipo ? `${nomeF} sotto i ${quanto(l.maxByte)}` : `Riduci a ${quanto(l.maxByte)}`,
      };
    }
    function vere(s, st) {
      const out = [];
      const a = s.stato();
      const ok = accese || {};
      if (ok.proponiDati) {
        const dati = leggibili(s, st);
        if (dati.length) out.push({ id: 'dati', chiave: 'proponiDati', nome: nomeCopri(dati), stato: conCoperture(s, dati), vede: true });
        // La ricerca in anticipo non si mostra: la proposta arriva quando c'è qualcosa da coprire, o se non è riuscita.
        else if (st.misure && st.misure.scritte && !st.cercato && (st.anticipo === false || st.chiesta || st.mancata)) {
          out.push({ id: 'cerca', chiave: 'proponiDati', nome: st.cerca ? 'Cerco i dati…' : 'Cerca dati da coprire', attesa: st.cerca, titolo: 'La foto va a un modello, che la legge e dice dove sono nomi, indirizzi e numeri', fa: () => cerca(s, true) });
        }
      }
      if (ok.proponiLimite && st.limite) { const l = perIlLimite(s, st); if (l) out.push(l); }
      const m = st.misure;
      if (m) {
        if (ok.proponiRaddrizza && m.angolo && !a.angolo) out.push({ id: 'raddrizza', chiave: 'proponiRaddrizza', nome: 'Raddrizza', stato: M().raddrizza(a, angolo(a, st)), vede: true });
        const cornice = ok.proponiBordi && !a.ritaglio ? bordi(s, st) : null;
        if (cornice) out.push({ id: 'bordi', chiave: 'proponiBordi', nome: 'Taglia i bordi', stato: M().ritaglia(a, cornice), vede: true });
        if (ok.proponiSchiarisci && m.luce && !a.luce && a.filtro === 'nessuno') out.push({ id: 'schiarisci', chiave: 'proponiSchiarisci', nome: 'Schiarisci', stato: M().regola(a, 'luce', m.luce), vede: true });
      }
      return out;
    }

    // Il peso che avrebbe la foto ridotta, pronto prima dell'hover: si calcola quando la foto è ferma.
    let provando = 0;
    function provaPeso(s, st, p) {
      const k = JSON.stringify(p.stato);
      if (st.prove.has(k) || !s.ferma()) return;
      clearTimeout(provando);
      provando = setTimeout(async () => {
        if (!viva(s) || !s.ferma() || st.prove.has(k)) return;
        const f = s.foto();
        st.prove.set(k, null);
        try { const r = await global.SN_FOTO_USCITA.esporta({ bitmap: f.bitmap, stato: p.stato, blob: f.blob, meta: f.meta, tipo: f.tipo }); st.prove.set(k, { byte: r.blob.size, w: r.w, h: r.h, leggibile: r.leggibile }); } catch (_) {}
        aggiorna();
      }, 700);
    }
    function titoloLimite(st, p) {
      const r = st.prove.get(JSON.stringify(p.stato));
      return [r ? `${quanto(r.byte)}, ${r.w} × ${r.h}${r.leggibile ? '' : ': le scritte piccole potrebbero non leggersi'}` : '', p.dove].filter(Boolean).join('. ');
    }

    function applica(s, st, p, posto) {
      if (p.fa) { p.fa(); return; }
      s.lasciaStrumento();
      s.metti(p.stato, p.passo || p.nome);
      st.fatta = { id: p.id, nome: p.nome, posto, stato: JSON.stringify(s.stato()) };
      aggiorna();
    }
    async function nonProporre(p) {
      const cambia = (si) => chiedi({ type: MSG().UPDATE_SETTINGS, settings: { foto: { [p.chiave]: si } } });
      accese = { ...accese, [p.chiave]: false };
      aggiorna();
      await cambia(false);
      FR().avviso(`Non propongo più «${global.SN_CONST.PROPOSTE_FOTO[p.chiave].nome}». Si riaccende nelle preferenze`, { azione: { etichetta: 'Annulla', fa: () => cambia(true) } });
    }

    function pulsante(s, st, p, posto) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'fp-proposta';
      b.dataset.id = p.id;
      const fatta = p === st.fatta;
      b.textContent = fatta ? 'Annulla' : p.nome;
      b.classList.toggle('fp-fatta', !!fatta);
      b.classList.toggle('fp-attesa', !!p.attesa);
      b.disabled = !!p.attesa;
      if (fatta) {
        b.title = p.nome;
        b.addEventListener('click', () => { st.fatta = null; s.indietro(); });
        return b;
      }
      if (p.id === 'limite') { b.title = titoloLimite(st, p); provaPeso(s, st, p); }
      else if (p.titolo) b.title = p.titolo;
      const passa = (si) => { if (p.vede && !s.strumento()) s.anteprima(si ? p.stato : null); };
      b.addEventListener('pointerenter', () => passa(true));
      b.addEventListener('pointerleave', () => passa(false));
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) passa(true); });
      b.addEventListener('blur', () => passa(false));
      b.addEventListener('click', () => applica(s, st, p, posto));
      b.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        passa(false);
        global.SN_FOTO_BOX.apri({ x: e.clientX, y: e.clientY, righe: [[{ nome: 'Non proporlo più', icona: 'viaDallaColonna', fa: () => nonProporre(p) }]] });
      });
      return b;
    }

    // ── a schermo ──
    const firma = (p, st) => (p === st.fatta ? `${p.id}|fatta` : `${p.id}|${p.nome}|${p.attesa ? 1 : 0}|${p.stato ? JSON.stringify(p.stato) : ''}|${p.id === 'limite' ? titoloLimite(st, p) : ''}`);
    let disegnate = '';
    function proposteOra() {
      const s = sess;
      const st = stato(s);
      if (!s || !s.pronta() || s.strumento()) { posti = []; fila.replaceChildren(); disegnate = ''; return; }
      if (st.fatta && JSON.stringify(s.stato()) !== st.fatta.stato) st.fatta = null;
      const v = vere(s, st);
      let voluti;
      if (st.fatta) {
        const altre = v.filter((p) => p.id !== st.fatta.id).slice(0, MAX - 1);
        altre.splice(Math.min(st.fatta.posto, altre.length), 0, st.fatta);
        voluti = altre;
      } else voluti = v.slice(0, MAX);
      // Col mouse lì sopra nessuna si sposta: una che non è più vera lascia il suo posto vuoto, le nuove aspettano.
      if (dentro && posti.length) voluti = posti.map((id) => (voluti.find((p) => p.id === id) || { id, vuoto: true }));
      const f = voluti.map((p) => (p.vuoto ? `${p.id}|vuoto` : firma(p, st))).join('\n');
      if (f === disegnate) return;
      disegnate = f;
      posti = voluti.map((p) => p.id);
      const fuoco = fila.contains(document.activeElement) ? document.activeElement.dataset.id : '';
      fila.replaceChildren(...voluti.map((p, i) => {
        const b = pulsante(s, st, p, i);
        if (p.vuoto) b.style.visibility = 'hidden';
        return b;
      }));
      const b = fuoco && [...fila.children].find((x) => x.dataset.id === fuoco);
      if (b) b.focus({ preventScroll: true });
    }
    fila.addEventListener('pointerenter', () => { dentro = true; });
    // Non `pointerleave`: il pulsante sotto il mouse viene sostituito, e di un nodo tolto l'uscita non arriva.
    const uscito = (e) => { if (dentro && !(e.type === 'pointerover' && fila.contains(e.target))) { dentro = false; aggiorna(); } };
    document.addEventListener('pointerover', uscito, true);
    document.documentElement.addEventListener('pointerleave', uscito);

    // Cosa è coperto, detto prima che la foto esca. Non dice mai «fatto»: può esserci altro.
    let rigaDi = '';
    function copertiOra() {
      const s = sess;
      const coperte = s && s.pronta() ? s.stato().coperture.filter((c) => c.tipo) : [];
      const tipi = [...new Set([...D().tipiDi(coperte), ...coperte.map((c) => c.tipo)])];
      const f = coperte.map((c) => `${c.id}${c.tipo}`).join();
      riga.hidden = !tipi.length;
      if (f === rigaDi) return;
      rigaDi = f;
      riga.replaceChildren('Coperti: ');
      tipi.forEach((t, i) => {
        const suoi = coperte.filter((c) => c.tipo === t).map((c) => c.id);
        const b = nodo('button', 'fp-dato', riga);
        b.type = 'button';
        b.textContent = suoi.length > 1 ? `${t} (${suoi.length})` : t;
        b.title = 'Scopri';
        const accendi = (si) => { const p = s.piano(); if (p) p.evidenzia(si ? suoi : []); };
        b.addEventListener('pointerenter', () => accendi(true));
        b.addEventListener('pointerleave', () => accendi(false));
        b.addEventListener('click', () => s.metti(M().leva(s.stato(), 'coperture', suoi), `Scopri ${t}`));
        riga.append(i < tipi.length - 1 ? ', ' : '. ');
      });
      riga.append('Controlla.');
    }

    // ── a parole ──
    function componi() {
      casella = nodo('form', 'fp-casella', opts.dove);
      const campo = nodo('textarea', 'fp-campo', casella);
      campo.rows = 1;
      campo.placeholder = 'Chiedi una modifica…';
      campo.setAttribute('aria-label', 'Chiedi a Filo di modificare la foto');
      const invia = nodo('button', 'fp-invia', casella);
      invia.type = 'submit';
      casella.campo = campo;
      casella.invia = invia;
      const alto = () => { campo.style.height = 'auto'; campo.style.height = `${Math.min(140, campo.scrollHeight)}px`; };
      campo.addEventListener('input', () => { alto(); casellaOra(); });
      casella.alto = alto;
      campo.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); casella.requestSubmit(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); campo.blur(); }
      });
      casella.addEventListener('submit', (e) => {
        e.preventDefault();
        const st = stato();
        if (st && st.giro && !campo.value.trim()) { st.giro.fermo = true; casellaOra(); rispostaOra(); return; }
        const t = campo.value.trim();
        if (!t) return;
        if (manda(t)) { campo.value = ''; alto(); casellaOra(); }
      });
      if (global.SN_VOCE_CHAT) {
        global.SN_VOCE_CHAT.collega({ campo, contenitore: casella, prima: invia, ambito: opts.ambito || document, occupato: () => !!(stato() && stato().giro), invia: () => casella.requestSubmit() });
      }
      casellaOra();
    }
    let icona = '';
    function casellaOra() {
      if (!casella) return;
      const st = stato();
      const ferma = !!(st && st.giro && !casella.campo.value.trim());
      const nome = ferma ? 'ferma' : 'invia';
      if (icona !== nome) {
        icona = nome;
        casella.invia.innerHTML = global.SN_FOTO_BOX.icona(nome, 16);
        casella.invia.title = ferma ? 'Ferma' : 'Invia';
        casella.invia.setAttribute('aria-label', casella.invia.title);
        casella.invia.classList.toggle('fp-stop', ferma);
      }
      casella.invia.disabled = !sess || !sess.pronta() || (!ferma && !casella.campo.value.trim()) || !!(st && st.giro && !ferma);
    }

    function manda(testo) {
      const s = sess;
      const st = stato();
      if (!s || !s.pronta() || st.giro) return false;
      const giro = { richiesta: testo, passi: [], risposta: '', fermo: false, chiuso: false, conferma: null };
      s.lasciaStrumento();
      st.giro = giro;
      st.ultimo = giro;
      aggiorna();
      const azione = async (nome, quanti) => {
        if (nome === 'barra') {
          const r = opts.barra ? await opts.barra.comanda(quanti) : { errore: 'Qui la barra si cambia dalla chat.' };
          if (r.errore) giro.barraNo = r.errore; else if (r.siAnnulla) giro.barra = true;
        } else if (nome === 'annulla') { for (let i = 0; i < quanti && s.puoIndietro(); i++) s.indietro(); }
        else if (nome === 'ripristina') s.ripristina();
        else if (nome === 'copia') await s.copia();
        else if (nome === 'salva') await s.salvaCopia();
        else if (nome === 'sostituisci') giro.conferma = s.opts.sostituisci || false;
      };
      AG().lavora({
        sess: s, richiesta: testo, prima: st.detti,
        conosce: () => ({ barra: opts.barra ? opts.barra.situazione() : '', dati: st.dati, limite: st.limite, misure: st.misure ? { ...st.misure, angolo: angolo(s.stato(), st) } : null, tinta: FR().ricordo().tinta, ricordo: FR().ricordo() }),
        passo: (p) => { giro.passi.push(p); aggiorna(); },
        azione,
        fermo: () => giro.fermo || !viva(s),
      }).catch((e) => ({ ok: false, error: String((e && e.message) || e) })).then((r) => {
        st.giro = null;
        if (r.ok) {
          giro.risposta = r.fermata ? 'Mi sono fermato.' : giro.barraNo ? giro.barraNo : giro.conferma === false ? 'Questa foto non è un file del computer: l\'originale non si sostituisce, ma una copia si salva.' : r.risposta || (giro.passi.length ? '' : 'Non ho cambiato niente.');
          st.detti.push({ richiesta: testo, risposta: [r.risposta, giro.passi.map((p) => p.nome).join(', ')].filter(Boolean).join(' — ') });
        } else {
          errore(r);
          // La richiesta non si perde: torna nella casella, pronta da rimandare.
          if (casella && viva(s) && !casella.campo.value) { casella.campo.value = testo; casella.alto(); }
          if (!giro.passi.length) giro.chiuso = true;
        }
        if (viva(s)) aggiorna();
      });
      return true;
    }

    let mostrata = '';
    function rispostaOra() {
      const st = stato();
      const g = st && st.ultimo;
      risposta.hidden = !g || g.chiuso;
      if (risposta.hidden) { mostrata = ''; risposta.replaceChildren(); return; }
      const s = sess;
      const lavora = st.giro === g;
      const tolti = g.passi.map((p) => M().uguali(AG().senza(s.stato(), p.prima, p.dopo), s.stato()));
      const f = JSON.stringify([g.richiesta, g.passi.map((p) => p.nome), tolti, g.risposta, lavora, g.fermo, !!g.conferma, !!g.barra]);
      if (f === mostrata) return;
      mostrata = f;
      risposta.replaceChildren();
      const chiudi = nodo('button', 'fp-chiudi', risposta);
      chiudi.type = 'button';
      chiudi.title = 'Chiudi';
      chiudi.setAttribute('aria-label', 'Chiudi');
      chiudi.innerHTML = global.SN_FOTO_BOX.icona('chiudi', 14);
      chiudi.addEventListener('click', () => { g.chiuso = true; aggiorna(); });
      const testo = nodo('div', 'fp-testo', risposta);
      testo.textContent = lavora ? (g.fermo ? 'Mi fermo…' : 'Guardo la foto…') : g.risposta;
      testo.classList.toggle('fp-attesa', lavora);
      const passi = nodo('div', 'fp-passi', risposta);
      g.passi.forEach((p, i) => {
        const b = nodo('button', 'fp-passo', passi);
        b.type = 'button';
        b.textContent = p.nome;
        b.classList.toggle('fp-tolto', tolti[i]);
        b.title = tolti[i] ? 'Annullato' : '';
        const accendi = (si) => { const q = s.piano(); if (q) q.evidenzia(si ? p.ids : []); };
        b.addEventListener('pointerenter', () => accendi(true));
        b.addEventListener('pointerleave', () => accendi(b.classList.contains('fp-acceso')));
        b.addEventListener('click', () => {
          const si = !b.classList.contains('fp-acceso');
          for (const x of passi.children) x.classList.remove('fp-acceso');
          b.classList.toggle('fp-acceso', si);
          accendi(si);
        });
        b.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          global.SN_FOTO_BOX.apri({ x: e.clientX, y: e.clientY, righe: [[{ nome: 'Annulla questo passo', icona: 'annulla', spento: tolti[i], fa: () => s.metti(AG().senza(s.stato(), p.prima, p.dopo), `Senza: ${p.nome}`) }]] });
        });
      });
      // Ctrl+Z è della foto: una barra cambiata a parole torna com'era da qui.
      if (g.barra && !lavora) {
        const b = nodo('button', 'fp-proposta', risposta);
        b.type = 'button';
        b.textContent = 'Annulla';
        b.title = 'La barra torna com\'era';
        b.addEventListener('click', () => { g.barra = false; g.chiuso = true; aggiorna(); opts.barra.comanda({ operazione: 'annulla' }); });
      }
      // Chiesto a parole, l'originale si sostituisce solo con questo clic.
      if (g.conferma && !lavora) {
        const b = nodo('button', 'fp-proposta', risposta);
        b.type = 'button';
        b.textContent = 'Sostituisci l\'originale';
        b.title = 'Il file di prima va nel cestino';
        b.addEventListener('click', () => { const fa = g.conferma; g.conferma = null; aggiorna(); fa(); });
      }
    }
    // Esc chiude prima la risposta, poi il resto.
    function chiudiRisposta() {
      const st = stato();
      if (!st || !st.ultimo || st.ultimo.chiuso || st.giro) return false;
      st.ultimo.chiuso = true;
      aggiorna();
      return true;
    }

    let attesa = '';
    let inCoda = 0;
    function aggiorna() { if (!inCoda) { inCoda = 1; queueMicrotask(ora); } }
    function ora() {
      inCoda = 0;
      try { proposteOra(); copertiOra(); rispostaOra(); casellaOra(); } catch (e) { console.warn('[Filo] proposte', e); }
    }

    if (opts.casella) componi();
    suPreferenze.add(aggiorna);
    preferenze();
    FR().ascolta((a) => {
      if (a !== sess) { sess = a; dentro = false; posti = []; disegnate = ''; rigaDi = ''; mostrata = ''; if (casella) { casella.campo.value = ''; casella.alto(); } }
      if (a && a.pronta()) {
        prepara(a);
        if (!stato(a).limiteLetto) { stato(a).limiteLetto = true; leggiLimite(a); }
        if (attesa && !stato(a).giro) { const t = attesa; attesa = ''; queueMicrotask(() => manda(t)); }
      }
      aggiorna();
    });

    return {
      // «Cerca i dati da coprire» nel tasto destro di Copri: vale anche con la proposta spenta.
      cercaDati() { const s = sess; const st = stato(); return s && s.pronta() && !st.cercato && !st.cerca ? () => cerca(s, true) : null; },
      scoperti() {
        const s = sess;
        if (!s || !s.pronta()) return null;
        const dati = leggibili(s, stato());
        return dati.length ? { nomi: D().elenco(D().tipiDi(dati)), copri: () => s.metti(conCoperture(s, leggibili(s, stato())), nomeCopri(dati)) } : null;
      },
      // Dalla chat la foto può essere appena stata aperta: la richiesta aspetta che si legga.
      chiedi(testo) { const t = String(testo || '').trim(); if (t && !manda(t)) attesa = t; },
      chiudiRisposta,
      // Un'app della barra lasciata sulla casella: il suo nome entra dov'è il cursore, e la frase la finisce chi scrive.
      accogli(nomeApp, x, y) {
        const c = casella && casella.contains(document.elementFromPoint(x, y)) ? casella.campo : null;
        if (!c) return false;
        const prima = c.value.slice(0, c.selectionStart);
        c.setRangeText(`${prima && !/\s$/.test(prima) ? ' ' : ''}«${nomeApp}» `, c.selectionStart, c.selectionEnd, 'end');
        casella.alto();
        casellaOra();
        c.focus();
        return true;
      },
    };
  }

  // Una modifica chiesta nella chat di questa pagina, o nell'Aiuto. `trova()` → le proposte della foto da modificare,
  // `quale` se ce n'è più d'una e nessuna è scelta, o niente.
  function daChat(trova) {
    chrome.runtime.onMessage.addListener((m) => {
      if (!m || m.type !== MSG().PANNELLO_APP_COMANDO || m.azione !== 'foto') return;
      const p = trova();
      const una = !!(p && p.chiedi);
      chiedi({ type: MSG().FOTO_FILE, op: 'presa', gettone: m.gettone, esito: una ? 'si' : p || 'niente' });
      if (una) p.chiedi(m.richiesta);
    });
  }

  global.SN_FOTO_PROPOSTE = Object.freeze({ crea, daChat });
})(typeof globalThis !== 'undefined' ? globalThis : this);
