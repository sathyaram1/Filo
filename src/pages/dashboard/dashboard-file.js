// L'app File (#4486): le cartelle del computer nella colonna della home, e con gli stessi nodi a tutta scheda, col
// documento grande sopra la barra. Qui stanno dove si è, da dove si viene e il passaggio fra le due misure.
// Prove: tests/file-app.spec.mjs.
(function (global) {
  'use strict';

  const MSG = () => global.SN_MSG.MSG;
  const A = () => global.SN_FILE_APP;
  const Elenco = () => global.SN_DASH_FILE_ELENCO;
  const Doc = () => global.SN_DASH_FILE_DOC;
  const Azioni = () => global.SN_DASH_FILE_AZIONI;
  const Barra = () => global.SN_DASH_FILE_BARRA;
  const Ricordi = () => global.SN_DASH_FILE_RICORDI;
  const Colonna = () => global.SN_DASH_COLONNA;
  const el = (...a) => Elenco().el(...a);
  const icona = (n, s) => Elenco().icona(n, s);

  const POSTI = { desktop: 'uscitaSchermo', documenti: 'note', download: 'download', immagini: 'image', musica: 'musica', video: 'filmato' };
  const STORIA_MAX = 60;
  // Una cartella che risponde prima di questo non fa vedere niente di mezzo.
  const ATTESA_MS = 180;

  let d = null;
  let host = null;
  let lista = null;
  const n = {};
  let aperta = false;
  let scheda = false;
  let giro = 0;
  let posti = { posti: [], dischi: [], sistema: '' };
  let ci = false;
  const pronte = new Map();
  // Dove si è: `qui` vuoto è la schermata dei posti. `ricerca`: i risultati, con la selezione di prima da rimettere.
  const S = { qui: '', dati: null, voci: [], errore: null, k: 'nome', v: 1, vista: 'elenco', nascosti: false, ricerca: null, storia: [] };

  const pref = (k) => { const a = (d.impostazioni() || {}).appFile || {}; return a[k] !== false; };
  const aFuoco = () => { if (!lista.inNome() && document.activeElement !== d.campo) d.campo.focus({ preventScroll: true }); };
  const send = (q) => d.send(q);

  // ── La pagina ──
  function bottone(cls, ic, titolo, fai) {
    const b = el('button', `file-ib ${cls}`);
    b.type = 'button';
    if (ic) b.innerHTML = icona(ic, 19);
    if (titolo) { b.title = titolo; b.setAttribute('aria-label', titolo); }
    b.addEventListener('click', () => { fai(); });
    return b;
  }
  function costruisci() {
    n.maniglia = el('div', 'file-maniglia');
    n.posti = el('nav', 'file-posti');
    n.posti.setAttribute('aria-label', 'Posti');
    n.mezzo = el('div', 'file-mezzo');
    n.testa = el('div', 'file-testa');
    n.indietro = bottone('file-indietro', 'back', 'Indietro', () => indietro());
    n.indietro.hidden = true;
    n.strada = el('nav', 'file-strada');
    n.strada.setAttribute('aria-label', 'Percorso');
    n.vista = bottone('file-vista', '', '', () => cambiaVista());
    n.frecce = bottone('file-frecce', 'piuGrande', 'Tutta la scheda', () => passa(!scheda));
    n.x = bottone('file-x', 'close', 'Chiudi', () => chiudi());
    n.testa.append(n.indietro, n.strada, n.vista, n.frecce, n.x);
    n.ordine = el('div', 'file-ordine');
    for (const [k, nome] of [['nome', 'Alfabetico'], ['data', 'Data'], ['peso', 'Peso']]) {
      const b = el('button', '', nome);
      b.type = 'button';
      b.dataset.k = k;
      b.insertAdjacentHTML('beforeend', icona('freccetta', 11));
      b.addEventListener('click', () => ordina(k));
      n.ordine.appendChild(b);
    }
    n.trovati = el('div', 'file-trovati');
    n.trovati.setAttribute('role', 'status');
    n.elenco = el('div', 'file-elenco');
    n.elenco.setAttribute('role', 'listbox');
    n.elenco.setAttribute('aria-label', 'File');
    n.elenco.setAttribute('aria-multiselectable', 'true');
    n.stato = el('div', 'file-stato');
    n.mezzo.append(n.testa, n.ordine, n.trovati, n.elenco, n.stato);
    host.append(n.maniglia, n.posti, n.mezzo);
    lista = Elenco().crea(n.elenco, {
      clic, doppio: (v) => Azioni().apri(v), scelta: sceltaCambiata, persa: (ps) => Azioni().persa(ps), rimettiFuoco: aFuoco,
      rinominata: (v, nome) => Azioni().rinominata(v, nome), scorso: () => { clearTimeout(scorso); scorso = setTimeout(ricordaPunto, 300); },
    });
    maniglia();
  }
  let scorso = 0;

  function clic(v, e) {
    const piu = e.ctrlKey || e.metaKey || e.shiftKey;
    if (scheda || piu) { lista.scegli(v.p, e); aFuoco(); return; }
    if (v.c) { vai(v.p); aFuoco(); return; }
    if (S.ricerca) { alRisultato(v); return; }
    lista.scegli(v.p);
    if (pref('clicAllarga')) passa(true);
    aFuoco();
  }

  // ── Andare ──
  const foto = () => ({ p: S.qui, y: n.elenco.scrollTop, scelti: lista.scelti().map((v) => v.p), testo: S.ricerca ? S.ricerca.testo : '' });
  async function vai(p, { scelti = null, y = null, storia = true, testo = '' } = {}) {
    const io = ++giro;
    if (storia && aperta && (p !== S.qui || S.ricerca)) { ricordaPunto(); S.storia.push(foto()); if (S.storia.length > STORIA_MAX) S.storia.shift(); }
    // Entrando in un risultato le parole hanno finito il loro lavoro; Indietro le rimette.
    if (S.ricerca && !testo) { S.ricerca = null; Barra().esci(); d.campo.value = ''; d.campo.dispatchEvent(new Event('input', { bubbles: true })); }
    S.errore = null;
    if (!p) { S.qui = ''; S.dati = null; S.voci = []; lista.vuota(); send({ type: MSG().CARTELLE_GUARDA, p: '' }).catch(() => {}); ricorda(); disegna(); mostraDoc(); return true; }
    const prima = pronte.get(p);
    let attesa = 0;
    if (prima) metti(prima, { scelti, y });
    else attesa = setTimeout(() => { if (io === giro) { S.qui = p; S.dati = null; S.voci = []; lista.vuota(); disegna({ aspetta: true }); } }, ATTESA_MS);
    const r = await leggi(p);
    clearTimeout(attesa);
    if (io !== giro || !aperta) return false;
    if (!r.ok) { guasto(p, r); return false; }
    metti(r, prima ? { } : { scelti, y });
    send({ type: MSG().CARTELLE_GUARDA, p: r.p }).catch(() => {});
    ricorda();
    if (r.resto) completa(io, r.p);
    return true;
  }
  async function leggi(p, seguito = false) {
    let r = null;
    try { r = await send({ type: MSG().CARTELLE_ELENCO, p, nascosti: S.nascosti, ...(seguito ? { seguito: true } : {}) }); } catch (_) {}
    if (!r) return { ok: false, motivo: 'altro', frase: 'Questa cartella non si è aperta.' };
    if (r.ok) { for (const v of r.voci) v.g = r.g; if (!S.nascosti) { pronte.delete(r.p); pronte.set(r.p, r); if (pronte.size > 14) pronte.delete(pronte.keys().next().value); } }
    return r;
  }
  // I nomi ci sono subito, date e pesi di una cartella enorme arrivano dopo.
  async function completa(io, p) {
    const r = await leggi(p, true);
    if (io === giro && r.ok && S.qui === r.p) metti(r, { tieni: true });
  }
  function metti(r, { scelti = null, y = null } = {}) {
    const nuova = S.qui !== r.p || !S.dati;
    S.qui = r.p;
    S.dati = r;
    S.errore = null;
    if (nuova) {
      const m = Ricordi().di(r.p) || {};
      const o = m.k ? m : A().ordineDiPartenza(r.posto);
      S.k = o.k; S.v = o.v;
      S.vista = m.vista || (pref('miniature') && A().prevalgonoFoto(r.voci) ? 'miniature' : 'elenco');
      if (y == null && !scelti) y = m.y || 0;
    }
    S.voci = A().ordina(r.voci, S.k, S.v);
    disegna();
    if (nuova) n.elenco.scrollTop = y || 0;
    if (scelti) { const ci2 = scelti.filter((p) => lista.voce(p)); lista.metti(ci2, { motivo: 'arrivo' }); if (ci2.length) { lista.scegli(ci2[0]); if (ci2.length > 1) lista.metti(ci2); lista.vedi(ci2[0], { centro: nuova }); } } else if (nuova) lista.metti([]);
    mostraDoc();
  }
  // ── Quando non si apre ──
  function guasto(p, r) {
    pronte.delete(p);
    S.qui = p; S.dati = null; S.voci = [];
    S.errore = { ...r, p };
    lista.vuota();
    send({ type: MSG().CARTELLE_GUARDA, p }).catch(() => {});
    disegna();
    mostraDoc();
  }
  function stato({ aspetta = false } = {}) {
    n.stato.textContent = '';
    const r = S.ricerca;
    const vuota = S.qui && S.dati && !S.voci.length && !r;
    n.stato.hidden = !(S.errore || vuota || aspetta) || !!r;
    n.stato.classList.toggle('aspetta', aspetta && !S.errore);
    if (S.errore) {
      n.stato.appendChild(el('p', '', [S.errore.frase, S.errore.come].filter(Boolean).join(' ')));
      const su = S.errore.su;
      const b = el('button', 'file-link', S.errore.motivo === 'assente' && su ? 'Vai alla cartella sopra' : 'Riprova');
      b.type = 'button';
      b.addEventListener('click', () => (S.errore.motivo === 'assente' && su ? vai(su, { storia: false }) : vai(S.errore.p, { storia: false })));
      // Dove Filo non entra riprovare darebbe la stessa risposta.
      if (!['rete', 'filo', 'sistema', 'non-cartella'].includes(S.errore.motivo)) n.stato.appendChild(b);
    } else if (vuota) n.stato.appendChild(el('p', '', 'Cartella vuota.'));
  }

  async function ricarica({ scelti = null } = {}) {
    if (!aperta || !S.qui) return;
    pronte.delete(S.qui);
    const io = giro;
    const p = S.qui;
    const r = await leggi(p);
    if (io !== giro || S.qui !== p) return;
    if (!r.ok) { guasto(p, r); return; }
    S.dati = r;
    S.errore = null;
    S.voci = A().ordina(r.voci, S.k, S.v);
    if (S.ricerca) return;
    disegna();
    const ci2 = (scelti || []).filter((x) => lista.voce(x));
    if (ci2.length) { lista.metti(ci2, { motivo: 'arrivo' }); lista.vedi(ci2[0]); } else mostraDoc();
    if (r.resto) completa(io, r.p);
  }

  function indietro() {
    const x = S.storia.pop();
    if (!x) return false;
    if (x.testo) {
      d.campo.value = x.testo;
      vai(x.p, { scelti: null, y: 0, storia: false, testo: x.testo }).then(() => { Barra().cambiato(); d.campo.dispatchEvent(new Event('input', { bubbles: true })); });
    } else vai(x.p, { scelti: x.scelti.length ? x.scelti : null, y: x.y, storia: false });
    return true;
  }

  // ── Disegnare ──
  function disegna({ aspetta = false } = {}) {
    const r = S.ricerca;
    host.classList.toggle('ai-posti', !S.qui && !r);
    host.classList.toggle('in-ricerca', !!r);
    const voci = r ? r.voci : S.voci;
    const vista = r || !scheda ? 'elenco' : S.vista;
    lista.mostra(voci, { vista, ricerca: !!r, colonna: !scheda, chiave: S.k, iniziale: !r && S.k === 'nome' && scheda, lato: Ricordi().lato() });
    for (const b of n.ordine.children) { const si = b.dataset.k === S.k; b.setAttribute('aria-pressed', String(si)); b.classList.toggle('giu', si && S.v < 0); }
    n.ordine.hidden = !scheda || !!r || !voci.length;
    n.trovati.hidden = !r;
    if (r) {
      const q = r.voci.length + r.altri;
      const t = `${q === 1 ? 'Un risultato' : `${global.SN_NUMERI.cifra(q)} risultati`}${r.cerco ? ', sto ancora cercando' : ' in tutto il computer'}`;
      const piu = r.altri ? `. Qui i primi ${r.voci.length}` : '';
      if (n.trovati.textContent !== t + piu) n.trovati.textContent = t + piu;
    }
    n.indietro.disabled = !S.storia.length;
    n.vista.hidden = !scheda || !S.qui;
    n.vista.disabled = !!r;
    const altra = S.vista === 'miniature' ? ['list', 'Elenco'] : ['miniature', 'Miniature'];
    if (n.vista.dataset.ic !== altra[0]) { n.vista.dataset.ic = altra[0]; n.vista.innerHTML = icona(altra[0], 19); n.vista.title = altra[1]; n.vista.setAttribute('aria-label', altra[1]); }
    strada();
    segnaPosto();
    stato({ aspetta });
    Barra().segnaposto();
    titolo();
  }
  function strada() {
    const pezzi = S.dati ? S.dati.pezzi : S.qui ? [{ n: S.qui.split(/[\\/]/).filter(Boolean).pop() || S.qui, p: S.qui }] : [];
    const tutti = scheda && pezzi.length ? pezzi : [{ n: 'File', p: '' }, ...pezzi];
    const k = tutti.map((x) => x.p).join('|');
    if (n.strada._k === k) return;
    n.strada._k = k;
    n.strada.textContent = '';
    tutti.forEach((x, i) => {
      if (i) n.strada.appendChild(el('span', 'file-va', '›'));
      const b = el('button', 'file-pezzo', x.n);
      b.type = 'button';
      b._p = x.p;
      if (i === tutti.length - 1) b.setAttribute('aria-current', 'true');
      b.addEventListener('pointerenter', () => { if (b.scrollWidth > b.clientWidth) b.title = x.n; else b.removeAttribute('title'); });
      b.addEventListener('click', () => { if (x.p !== S.qui) vai(x.p); aFuoco(); });
      n.strada.appendChild(b);
    });
  }
  function disegnaPosti() {
    const tutti = [...posti.posti, ...posti.dischi.map((x) => ({ ...x, disco: true }))];
    const vecchi = new Map([...n.posti.children].map((b) => [b._v.p, b]));
    for (const x of tutti) {
      let b = vecchi.get(x.p);
      vecchi.delete(x.p);
      if (!b) {
        b = el('button', 'file-posto');
        b.type = 'button';
        b.draggable = true;
        b.innerHTML = icona(x.disco ? 'disco' : POSTI[x.id] || 'folder', 18);
        b.appendChild(el('span'));
        b.addEventListener('click', () => { vai(b._v.p); aFuoco(); });
      }
      b._v = { ...x, c: 1 };
      if (b.lastChild.textContent !== x.n) b.lastChild.textContent = x.n;
      b.classList.toggle('staccato', !!x.disco && !posti.dischi.slice(0, posti.dischi.findIndex((y) => y.p === x.p)).length);
      // Col lato stretto restano le icone: il nome va nell'hover.
      b.title = x.disco && Number.isFinite(x.libero) ? `${x.n}, liberi ${A().peso(x.libero)}` : '';
      if (!b.title) b.removeAttribute('title');
      b.setAttribute('aria-label', x.n);
      n.posti.appendChild(b);
    }
    for (const b of vecchi.values()) b.remove();
    segnaPosto();
  }
  function segnaPosto() {
    let meglio = null;
    for (const b of n.posti.children) { const p = b._v.p; if (S.qui === p || (S.qui && S.qui.startsWith(p.replace(/[\\/]$/, '') + (p.includes('\\') ? '\\' : '/')))) { if (!meglio || p.length > meglio._v.p.length) meglio = b; } }
    for (const b of n.posti.children) { if (b === meglio) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
  }
  let titoloDiPrima = '';
  function titolo() {
    if (!scheda) return;
    const t = `${nomeQui() || 'File'} — File`;
    if (document.title !== t) document.title = t;
  }
  const nomeQui = () => (S.dati ? S.dati.nome || (S.dati.pezzi.at(-1) || {}).n : S.qui.split(/[\\/]/).filter(Boolean).pop()) || '';

  // ── Il documento ──
  // Le parole cercate di seguito, se no la frase, che può stare a cavallo di due pagine, se no la parola più lunga.
  function daTrovare(v) {
    const parole = [].concat(v.trova || []).join(' ').split(' ').filter(Boolean);
    return { frase: parole.join(' ') || v.frase, parole: [v.frase.replace(/…/g, ''), ...parole.sort((a, b) => b.length - a.length)], pagina: v.pagina };
  }
  function mostraDoc() {
    if (!scheda) { Barra().segnaposto(); return; }
    const scelti = lista.scelti();
    const r = S.ricerca;
    if (scelti.length === 1) {
      const v = scelti[0];
      Doc().mostra({ voce: v, trova: v.frase ? daTrovare(v) : null });
      const i = lista.indice(v.p);
      const tutte = lista.voci();
      clearTimeout(vicini);
      vicini = setTimeout(() => Doc().precarica([tutte[i + 1], tutte[i - 1], tutte[i + 2]].filter((x) => x && !x.c && !x.frase)), 60);
    } else if (scelti.length) Doc().mostra({ voci: scelti });
    else Doc().mostra(S.dati && !r ? { cartella: { n: nomeQui(), voci: S.voci } } : null);
    Barra().segnaposto();
    Barra().proposta();
  }
  let vicini = 0;
  function sceltaCambiata() { if (aperta) mostraDoc(); }

  // ── La ricerca ──
  function ricerca(r) {
    if (r === undefined) return S.ricerca;
    if (r) {
      const prima = S.ricerca ? S.ricerca.prima : { scelti: lista.scelti().map((v) => v.p), y: n.elenco.scrollTop };
      const scelto = S.ricerca && S.ricerca.mosso && lista.scelti()[0];
      S.ricerca = { ...r, prima, mosso: !!(S.ricerca && S.ricerca.mosso && S.ricerca.testo === r.testo) };
      disegna();
      if (!(S.ricerca.mosso && scelto && lista.voce(scelto.p))) {
        n.elenco.scrollTop = 0;
        lista.metti([r.voci[0].p], { motivo: 'ricerca' });
      }
      // Lo stesso file può arrivare prima per il nome e poi con la sua frase: il documento va sulla frase.
      mostraDoc();
    } else if (S.ricerca) {
      const { prima } = S.ricerca;
      S.ricerca = null;
      disegna();
      lista.metti(prima.scelti.filter((p) => lista.voce(p)), { motivo: 'ripresa' });
      n.elenco.scrollTop = prima.y;
      mostraDoc();
    }
    return S.ricerca;
  }
  async function alRisultato(v) {
    const dir = v.c ? v.p : v.cartella;
    if (!scheda && !v.c) await passa(true);
    await vai(dir, { scelti: v.c ? null : [v.p] });
    aFuoco();
  }

  // ── Ordine e vista ──
  function ordina(k) {
    S.v = S.k === k ? -S.v : A().ORDINI[k];
    S.k = k;
    S.voci = A().ordina(S.dati ? S.dati.voci : [], S.k, S.v);
    Ricordi().scrivi(S.qui, { k: S.k, v: S.v });
    disegna();
    n.elenco.scrollTop = 0;
    const s = lista.scelti();
    if (s.length === 1) lista.vedi(s[0].p);
    aFuoco();
  }
  function cambiaVista() {
    S.vista = S.vista === 'miniature' ? 'elenco' : 'miniature';
    Ricordi().scrivi(S.qui, { vista: S.vista });
    disegna();
    const s = lista.scelti();
    if (s.length) lista.vedi(s[0].p);
    aFuoco();
  }

  // ── Da colonna a scheda e ritorno: gli stessi nodi cambiano posto ──
  // Ognuno parte da dove si vedeva e arriva dove sta adesso. Non con `startViewTransition`: nelle viste di Electron può
  // non finire mai, e la pagina resta ferma.
  const PASSA_MS = 380;
  function scivola(si, fai) {
    const moto = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sn-motion') || '1');
    const ms = PASSA_MS * (Number.isFinite(moto) ? moto : 1);
    if (!(ms > 1) || matchMedia('(prefers-reduced-motion: reduce)').matches) { fai(); return; }
    const form = d.campo.form;
    const prima = [n.elenco, n.testa, form].map((x) => x.getBoundingClientRect());
    fai();
    const opz = { duration: ms, easing: 'cubic-bezier(.3,.7,.2,1)' };
    const z = host.getBoundingClientRect().width / Math.max(1, host.offsetWidth) || 1;
    [n.elenco, n.testa].forEach((x, i) => {
      const r = x.getBoundingClientRect();
      x.animate([{ transform: `translate(${(prima[i].left - r.left) / z}px, ${(prima[i].top - r.top) / z}px)` }, { transform: 'none' }], opz);
    });
    const dopo = form.offsetWidth;
    const da = prima[2].width / z;
    form.style.width = `${da}px`;
    const r = form.getBoundingClientRect();
    form.style.width = '';
    form.animate([{ width: `${da}px`, transform: `translate(${(prima[2].left - r.left) / z}px, ${(prima[2].top - r.top) / z}px)` }, { width: `${dopo}px`, transform: 'none' }], opz);
    const entra = { ...opz, duration: ms * 0.8 };
    if (si) {
      d.doc.animate([{ opacity: 0, transform: 'translateX(60px)' }, { opacity: 1, transform: 'none' }], opz);
      n.posti.animate([{ opacity: 0 }, { opacity: 1 }], entra);
      d.dash.animate([{ opacity: 0 }, { opacity: 1 }], { ...entra, pseudoElement: '::before' });
    } else for (const x of d.dash.querySelectorAll(':scope > .dash-left, :scope > .dash-center')) x.animate([{ opacity: 0 }, { opacity: 1 }], entra);
  }
  async function passa(si) {
    if (!aperta || scheda === si) return;
    const fai = () => {
      scheda = si;
      host.classList.toggle('scheda', si);
      d.dash.style.removeProperty('--file-tira');
      if (si) d.dash.dataset.file = 'scheda'; else delete d.dash.dataset.file;
      global.SN_DASH_BARRA_APP.perScheda(si);
      d.doc.hidden = !si;
      if (!si) { d.proposta.hidden = true; document.title = titoloDiPrima; } else titoloDiPrima = document.title;
      n.frecce.innerHTML = icona(si ? 'piuPiccola' : 'piuGrande', 19);
      n.frecce.title = si ? 'Torna alla colonna' : 'Tutta la scheda';
      n.frecce.setAttribute('aria-label', n.frecce.title);
      n.x.hidden = si;
      n.indietro.hidden = !si;
      misuraChat();
      disegna();
    };
    const y = n.elenco.scrollTop;
    if (si && !S.qui) { const doc = posti.posti.find((x) => x.id === 'documenti') || posti.posti[0]; if (doc) { const r = pronte.get(doc.p) || await leggi(doc.p); if (r.ok && aperta && !S.qui) { metti(r); send({ type: MSG().CARTELLE_GUARDA, p: r.p }).catch(() => {}); ricorda(); } } }
    scivola(si, fai);
    n.elenco.scrollTop = y;
    const s = lista.scelti();
    if (s.length) lista.vedi(s[0].p);
    if (si) mostraDoc(); else { Doc().svuota(); Barra().segnaposto(); d.bolle.scrollTop = d.bolle.scrollHeight; }
    aFuoco();
  }
  // Le parole nuove si fanno spazio sotto il documento; quelle di prima stanno sopra, scorrendo.
  let vecchie = new WeakSet();
  let nuove = false;
  function messaggioParte() {
    Barra().partito();
    if (!scheda) return;
    nuove = true;
    vecchie = new WeakSet(d.bolle.children);
    misuraChat();
  }
  function misuraChat() {
    if (!scheda) { nuove = false; d.dash.style.removeProperty('--file-chat'); return; }
    const prima = nuove ? [...d.bolle.children].find((x) => !vecchie.has(x)) : null;
    const ultima = d.bolle.lastElementChild;
    const alta = prima && ultima ? ultima.offsetTop + ultima.offsetHeight - prima.offsetTop + 34 : 0;
    const v = `${Math.round(alta)}px`;
    if (d.dash.style.getPropertyValue('--file-chat') !== v) { d.dash.style.setProperty('--file-chat', v); d.bolle.scrollTop = d.bolle.scrollHeight; }
  }

  function maniglia() {
    n.maniglia.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      n.maniglia.setPointerCapture(e.pointerId);
      const z = host.getBoundingClientRect().width / Math.max(1, host.offsetWidth) || 1;
      const da = host.getBoundingClientRect().left;
      const base = host.offsetWidth;
      host.classList.add('tirata');
      const larga = (ev) => Math.max(0, (da - ev.clientX) / z);
      const muove = (ev) => d.dash.style.setProperty('--file-tira', `${larga(ev)}px`);
      const fine = (ev) => {
        n.maniglia.removeEventListener('pointermove', muove);
        host.classList.remove('tirata');
        const oltre = ev.type === 'pointerup' && (base + larga(ev)) * z > global.innerWidth / 2;
        if (oltre) passa(true); else d.dash.style.removeProperty('--file-tira');
      };
      n.maniglia.addEventListener('pointermove', muove);
      n.maniglia.addEventListener('pointerup', fine, { once: true });
      n.maniglia.addEventListener('pointercancel', fine, { once: true });
    });
  }

  // ── Aprire e chiudere ──
  async function apri({ p = null, scelti = null, tutta = false } = {}) {
    if (!host || !pref('attiva')) return;
    if (!aperta) {
      aperta = true;
      if (!n.posti) costruisci();
      global.SN_DASH_COLONNA.prendi('file', { host, chiudi, prima });
      leggiPosti();
      Barra().cambiato();
      const u = p == null ? Ricordi().ultima() : p;
      disegna();
      const arriva = vai(u, { scelti, storia: false });
      if (tutta) { if (u) await arriva; await passa(true); } else await arriva;
      if (p == null && u && S.errore) await vai('', { storia: false });
    } else {
      if (tutta && !scheda && p) await vai(p, { scelti });
      else if (p != null) await vai(p, { scelti });
      if (tutta) await passa(true);
    }
    aFuoco();
  }
  function chiudi() {
    if (!aperta) return;
    ricordaPunto();
    const cambio = Colonna().inCambio();
    if (scheda) passaSubito();
    aperta = false;
    giro += 1;
    S.ricerca = null;
    S.storia = [];
    Barra().esci();
    Doc().svuota();
    send({ type: MSG().CARTELLE_GUARDA, p: null }).catch(() => {});
    Colonna().lascia('file');
    d.campo.placeholder = d.segnaposto;
    d.aggiornaTasto();
    if (!cambio) d.campo.focus({ preventScroll: true });
  }
  function passaSubito() {
    scheda = false;
    host.classList.remove('scheda');
    delete d.dash.dataset.file;
    d.dash.style.removeProperty('--file-chat');
    nuove = false;
    global.SN_DASH_BARRA_APP.perScheda(false);
    d.doc.hidden = true; d.proposta.hidden = true;
    document.title = titoloDiPrima;
    n.frecce.innerHTML = icona('piuGrande', 19);
    n.frecce.title = 'Tutta la scheda';
    n.x.hidden = false; n.indietro.hidden = true;
  }
  // Prima di chiudersi File toglie una cosa alla volta: le parole nella barra, la scheda, la colonna. Indietro torna da
  // dove si veniva. Vero: c'era qualcosa da togliere.
  function prima(come) {
    if (come === 'esc') {
      if (Barra().pulisci()) return true;
      if (scheda) { passa(false); return true; }
      return false;
    }
    if (indietro()) return true;
    if (scheda) { passa(false); return true; }
    return false;
  }

  // ── Ricordarsi dov'era ──
  const ricorda = () => { if (S.dati || !S.qui) Ricordi().ultima(S.qui); };
  function ricordaPunto() { if (aperta && S.qui && S.dati && !S.ricerca) Ricordi().scrivi(S.qui, { y: Math.round(n.elenco.scrollTop) }); }

  async function leggiPosti() {
    let r = null;
    try { r = await send({ type: MSG().CARTELLE_POSTI }); } catch (_) {}
    if (!r || !r.ok) return;
    posti = r;
    global.SN_DASH_FILE_MINI.sistema(r.sistema);
    if (n.posti) disegnaPosti();
  }
  // Con la home aperta l'ultima cartella e i posti sono già letti. Su Mac no: leggerli aprirebbe le domande sui permessi.
  async function prepara() {
    if (/mac/i.test(navigator.platform || '') || !pref('attiva')) return;
    await leggiPosti();
    for (const p of [Ricordi().ultima(), ...posti.posti.map((x) => x.p)]) if (p && !pronte.has(p) && !aperta) await leggi(p);
  }

  // ── I tasti ── Il fuoco resta nella barra: a barra vuota frecce, Canc, Invio e Spazio parlano dell'elenco.
  const SOPRA = '.sn-menu, .sn-confirm-host, .sn-select-pop, .dash-lightbox.open, .file-dettagli-fondo, .sn-fb-overlay';
  function suTasto(e) {
    if (!aperta || e.defaultPrevented || e.isComposing || lista.inNome() || document.querySelector(SOPRA)) return;
    const a = document.activeElement;
    const campo = a === d.campo;
    const nostro = host.contains(a) || a === document.body || campo;
    if (!nostro && !(scheda && d.dash.contains(a) && !global.SN_CAMPO_TESTO.campoDiTesto(a))) return;
    // Nella colonna la barra è ancora quella della home: i tasti sono di File solo dopo aver scelto qualcosa.
    const suoi = scheda || host.contains(a) || !campo || lista.scelti().length > 0 || !!S.ricerca;
    const libera = suoi && !d.campo.value.trim() && !d.aspetta();
    const giu = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowUp' || e.key === 'ArrowLeft')) {
      if (e.key === 'ArrowLeft') { if (!S.storia.length) return; giu(); indietro(); return; }
      if (S.dati && S.dati.su) { giu(); const da = S.qui; vai(S.dati.su, { scelti: [da] }); }
      return;
    }
    // Cestinato un file dalla colonna non resta scelto niente: a barra vuota l'annulla è ancora suo.
    const annulla = /^z$/i.test(e.key) && (e.ctrlKey || e.metaKey) && !d.campo.value && !d.aspetta();
    if ((suoi || annulla) && Azioni().tasti(e, { libera: libera || annulla })) {
      giu();
      if (String(e.key).toLowerCase() === 'z') document.documentElement.dataset.filoCtrlZ = 'pagina';
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const verticali = ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'];
    const laterali = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    const griglia = scheda && !S.ricerca && S.vista === 'miniature';
    if (suoi && (verticali.includes(e.key) ? !d.campo.value.includes('\n') : laterali.includes(e.key) && libera && (griglia || /^(Home|End)$/.test(e.key)))) {
      giu();
      if (S.ricerca) S.ricerca.mosso = true;
      lista.muovi(e.key, { esteso: e.shiftKey });
      return;
    }
    if (e.key === ' ' && libera && scheda && Doc().suona()) { giu(); return; }
    // Un tasto col fuoco su un bottone della scheda: Invio e Spazio sono suoi, le lettere vanno nella barra.
    if (scheda && !campo && e.key.length === 1 && e.key !== ' ') d.campo.focus({ preventScroll: true });
  }

  const nomeSensato = (voci) => {
    const t = voci.length === 1 ? 'Dai a questo file un nome che si capisce: leggi cosa c’è dentro e rinominalo.'
      : `Dai a questi ${voci.length} file un nome che si capisce: leggi cosa c’è dentro e rinominali.`;
    d.chiedi(global.SN_RIFERIMENTI_CHAT.conFile(t, voci.map((v) => v.p)));
  };

  function init(deps) {
    d = deps;
    host = deps.host;
    d.segnaposto = d.campo.placeholder;
    const app = {
      d, send, host: () => host, doc: () => d.doc, campo: () => d.campo, proposta: () => d.proposta, elenco: () => lista, pref,
      aperta: () => aperta, inScheda: () => scheda, inRicerca: () => !!S.ricerca, ricerca, alRisultato, vai, ricarica, nomeQui,
      qui: () => S.qui, fuoco: aFuoco, percorsoDelFile: d.percorsoDelFile, nomeSensato, lente: () => Barra().lente(),
      apri: (v) => Azioni().apri(v), sistema: () => posti.sistema, ciSonoFile: () => ci,
      chiediDi(voci) { if (lista.scelti().length !== voci.length || voci.some((v) => !lista.scelti().some((x) => x.p === v.p))) lista.metti(voci.map((v) => v.p)); aFuoco(); },
      nascosti(v) { if (v === undefined) return S.nascosti; S.nascosti = v; ricarica(); return v; },
      grandezza(l) { Ricordi().lato(l); S.vista = 'miniature'; Ricordi().scrivi(S.qui, { vista: 'miniature' }); disegna(); },
      spegniProposta() { d.proposta.hidden = true; send({ type: MSG().UPDATE_SETTINGS, settings: { appFile: { nomi: false } } }).catch(() => {}); },
    };
    Ricordi().init();
    Azioni().init(app);
    Barra().init(app);
    Doc().init({ send, host: d.doc, apri: (v) => Azioni().apri(v) });
    // Sulla finestra: prima di Ctrl+Z della home, che ascolta sul documento.
    global.addEventListener('keydown', suTasto, true);
    // Il menu si costruisce subito: se c'è qualcosa da incollare lo si sa da prima.
    document.addEventListener('contextmenu', () => aggiornaAppunti(), true);
    global.addEventListener('focus', () => aggiornaAppunti());
    document.addEventListener('copy', () => setTimeout(aggiornaAppunti, 200));
    new MutationObserver(() => { if (scheda) requestAnimationFrame(misuraChat); }).observe(d.bolle, { childList: true, subtree: true, characterData: true });
    chrome.runtime.onMessage.addListener((m) => {
      if (!m) return;
      if (m.type === MSG().CARTELLE_CAMBIATA) cambiata(m);
      else if (m.type === MSG().CARTELLE_AVANZA) global.SN_DASH_FILE_AVVISI.avanza(m);
      else if (m.type === MSG().CARTELLE_VAI) apri({ p: m.p, scelti: m.scelti && m.scelti.length ? m.scelti : null, tutta: !m.colonna });
      else if (m.type === MSG().SETTINGS_UPDATED && aperta && !pref('attiva')) chiudi();
    });
    const q = new URLSearchParams(location.search);
    if (q.get('file')) {
      const p = q.get('file');
      const scelti = q.getAll('scelto').map((x) => p.replace(/[\\/]$/, '') + (p.includes('\\') ? '\\' : '/') + x);
      q.delete('file'); q.delete('scelto');
      history.replaceState(history.state, '', `${location.pathname}${q.size ? `?${q}` : ''}${location.hash}`);
      apri({ p, scelti: scelti.length ? scelti : null, tutta: true });
    } else if (global.requestIdleCallback) requestIdleCallback(() => prepara(), { timeout: 3000 });
  }
  function aggiornaAppunti() {
    if (!aperta) return;
    send({ type: MSG().CARTELLE_APPUNTI, cosa: 'ce', percorsi: [] }).then((r) => { ci = !!(r && r.ci); }, () => {});
  }
  let daRileggere = 0;
  function cambiata(m) {
    if (m.posti) { leggiPosti().then(() => { if (S.errore) vai(S.errore.p, { storia: false }); }); return; }
    pronte.delete(m.p);
    if (!aperta || m.p !== S.qui) return;
    clearTimeout(daRileggere);
    daRileggere = setTimeout(() => { if (S.errore) vai(S.errore.p, { storia: false }); else ricarica({}); }, 120);
  }

  global.SN_DASH_FILE = {
    init, apri, chiudi, aperta: () => aperta, inScheda: () => scheda,
    lente: () => !!d && Barra().lente(),
    /** La cartella aperta e i file scelti, per il messaggio che parte adesso; null se File è chiusa. */
    parte() {
      if (!aperta) return null;
      // Coi risultati davanti il primo è scelto da solo: di quelli l'utente parla solo se ci si è mosso.
      const r = S.ricerca;
      const scelti = !r || r.mosso ? lista.scelti() : S.voci.filter((v) => r.prima.scelti.includes(v.p));
      const q = A().perLaChat({ percorso: S.qui, voci: S.voci, scelti });
      messaggioParte();
      return q;
    },
    /** Una cartella lasciata sulla home si apre. Più d'una, o altro: non è per File. */
    lasciata(dt) {
      if (!pref('attiva') || !dt || dt.files.length !== 1) return false;
      const e = dt.items[0] && dt.items[0].webkitGetAsEntry && dt.items[0].webkitGetAsEntry();
      const p = e && e.isDirectory ? d.percorsoDelFile(dt.files[0]) : '';
      if (!p) return false;
      apri({ p, tutta: true });
      return true;
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
