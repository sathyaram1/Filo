// Cosa si fa ai file nell'app File (#4486): il tasto destro, le scorciatoie, gli appunti, il trascinamento e l'annulla.
// I file li tocca solo il main (src/main/services/cartelle/operazioni.js); qui si chiede e si dice com'è andata.
// Prove: tests/file-app.spec.mjs.
(function (global) {
  'use strict';

  const MSG = () => global.SN_MSG.MSG;
  const A = () => global.SN_FILE_APP;
  const Avvisi = () => global.SN_DASH_FILE_AVVISI;
  const E = () => global.SN_DASH_FILE_ELENCO;
  const cifra = (n) => global.SN_NUMERI.cifra(n);
  let MAC = false;
  const ctrl = (e) => (MAC ? e.metaKey : e.ctrlKey);

  // `f`: l'app (dashboard-file.js).
  let f = null;
  // Cosa riprende Ctrl+Z, dall'ultima: una scelta persa o un'operazione sui file.
  const passi = [];
  let inCorso = 0;
  let daRiprendere = false;

  const percorsi = (voci) => voci.map((v) => v.p);
  const chiedi = async (type, q) => { try { return await f.send({ type, ...q }); } catch (_) { return null; } };
  const NON_RISPONDE = { ok: false, frase: 'Non è riuscito: i file sono dove erano. Riprova.' };

  // ── Le operazioni ──
  const conferma = (title, text, okLabel) => global.SN_CONFIRM_UI.confirm({ title, text, okLabel, cancelLabel: 'Annulla' });
  async function fai(q, { scegli = true } = {}) {
    inCorso += 1;
    let r;
    try { r = (await chiedi(MSG().CARTELLE_FAI, q)) || NON_RISPONDE; } finally { inCorso -= 1; }
    if (r.annulla && daRiprendere) { daRiprendere = false; f.ricarica({}); annulla(r.annulla); return r; }
    daRiprendere = false;
    await esito(r, { scegli });
    return r;
  }
  async function esito(r, { scegli = true } = {}) {
    if (r.annulla) passi.push({ id: r.annulla });
    if (r.niente) return;
    if (r.ok || (r.arrivati && r.arrivati.length)) f.ricarica({ scelti: scegli ? r.arrivati : null });
    const azioni = [];
    if (r.annulla) azioni.push({ etichetta: 'Annulla', verbo: 'undo', fai: () => annulla(r.annulla) });
    let resto = r.resto || '';
    const om = r.omonimi || [];
    if (om.length) {
      const uguali = om.filter((x) => x.identico).length;
      const detto = om.length === 1
        ? (uguali ? 'C’era già, ed è identico: questo ha preso un numero' : 'C’era già un file con quel nome: questo ha preso un numero')
        : `${om.length} c’erano già${uguali === om.length ? ', e sono identici' : uguali ? `, ${uguali} identici` : ''}: questi hanno preso un numero`;
      resto = `${detto}. ${resto}`.trim();
      azioni.push({ etichetta: 'Sostituisci', fai: () => fai({ cosa: 'sostituisci', coppie: om }) });
    }
    if (r.frase && !(r.senzaCestino && !r.annulla)) Avvisi().mostra({ frase: r.frase, dove: r.dove && r.arrivati && r.arrivati.length && r.dove.p !== f.qui() ? r.dove : null, resto, azioni });
    if (r.senzaCestino && r.senzaCestino.length && await conferma('Cancellare per sempre?', `${r.conferma} Qui il cestino non c’è, e dopo non si torna indietro.`, 'Cancella per sempre')) {
      await fai({ cosa: 'perSempre', percorsi: r.senzaCestino });
    }
  }
  async function annulla(id) {
    const i = passi.findIndex((x) => x.id === id);
    if (i >= 0) passi.splice(i, 1);
    let r = await chiedi(MSG().CAMBI_ANNULLA, { id });
    if (r && !r.ok && r.conferma) {
      const c = typeof r.conferma === 'string' ? { title: 'Annullare?', text: r.conferma } : { title: r.conferma.titolo || r.conferma.title || 'Annullare?', text: r.conferma.testo || r.conferma.text || '' };
      if (await conferma(c.title, c.text, 'Annulla l’azione')) r = await chiedi(MSG().CAMBI_ANNULLA, { id, confermato: true });
      else return;
    }
    f.ricarica({});
    const saltati = ((r && r.saltati) || []).map((x) => (typeof x === 'string' ? x : x && (x.frase || x.motivo)) || '').filter(Boolean);
    if (!r || !r.ok) Avvisi().mostra({ frase: (r && r.error) || 'Non si è annullato: riprova' });
    else Avvisi().mostra({ frase: saltati.length ? 'Annullato in parte' : 'Annullato: è tutto come prima', resto: saltati.join(' ') });
  }
  /** Ctrl+Z: true se c'era qualcosa di File da riprendere. */
  function indietroUnPasso() {
    // Un'operazione non ancora finita è l'ultima cosa fatta: si riprende lei appena arriva, non quella prima.
    if (inCorso) { daRiprendere = true; return true; }
    const x = passi.pop();
    if (!x) return false;
    if (x.scelta) { f.elenco().metti(x.scelta, { motivo: 'ripresa' }); return true; }
    annulla(x.id);
    return true;
  }

  async function apri(v, { fuori = false } = {}) {
    if (v.c && !fuori) { f.vai(v.p); return; }
    const q = { cosa: fuori ? 'fuori' : 'apri', p: v.p };
    let r = (await chiedi(MSG().CARTELLE_APRI, q)) || { ok: false, frase: 'Non si è aperto: riprova' };
    if (r.conferma) {
      if (!await conferma(r.conferma.titolo, r.conferma.testo, 'Apri')) return;
      r = (await chiedi(MSG().CARTELLE_APRI, { ...q, confermato: true })) || { ok: false, frase: 'Non si è aperto: riprova' };
    }
    if (!r.ok && r.frase) Avvisi().mostra({ frase: r.frase });
  }
  async function conFrase(q) { const r = await chiedi(MSG().CARTELLE_APRI, q); if (r && r.frase) Avvisi().mostra({ frase: r.frase }); else if (!r) Avvisi().mostra({ frase: 'Non è riuscito: riprova' }); }
  const scheda = (p) => conFrase({ cosa: 'scheda', p });

  async function negliAppunti(cosa, voci) {
    if (!voci.length) return;
    const r = await chiedi(MSG().CARTELLE_APPUNTI, { cosa, percorsi: percorsi(voci) });
    if (!r || !r.ok) { Avvisi().mostra({ frase: (r && r.frase) || 'Non si è copiato: riprova' }); return; }
    f.elenco().tagliati(cosa === 'taglia' ? percorsi(voci) : []);
    Avvisi().mostra({ frase: `${cosa === 'taglia' ? 'Tagliato' : 'Copiato'} ${voci.length === 1 ? `«${voci[0].n}»` : A().elementi(voci.length)}` });
  }
  // I file arrivano con l'evento `paste`, che la pagina riceve solo dall'incolla vero del sistema.
  let incollaIn = '';
  async function incolla(dove) {
    incollaIn = dove || f.qui();
    await chiedi(MSG().CARTELLE_APPUNTI, { cosa: 'incolla' });
  }
  async function cestina(voci) { if (voci.length) await fai({ cosa: 'cestino', percorsi: percorsi(voci) }, { scegli: false }); }
  async function nuovaCartella() {
    const r = (await chiedi(MSG().CARTELLE_FAI, { cosa: 'crea', dove: f.qui(), nome: 'Nuova cartella' })) || NON_RISPONDE;
    if (r.annulla) passi.push({ id: r.annulla });
    if (!r.ok) { Avvisi().mostra({ frase: r.frase }); return; }
    await f.ricarica({ scelti: r.arrivati });
    f.elenco().rinomina(r.arrivati[0]);
  }
  async function rinominata(v, nome) {
    if (nome) await fai({ cosa: 'rinomina', p: v.p, nome });
    f.fuoco();
  }

  // ── I dettagli: un riquadro piccolo, coi pesi che si contano mentre lo si guarda ──
  async function dettagli(voci) {
    const righe = [];
    const peso = voci.some((v) => v.c) ? 'sto contando…' : A().peso(voci.reduce((s, v) => s + (v.s || 0), 0));
    const una = voci.length === 1 ? voci[0] : null;
    if (una) righe.push(['Tipo', A().nomeDelTipo(una)]);
    righe.push(['Peso', peso]);
    const box = E().el('div', 'file-dettagli-box');
    const scrivi = (rr) => {
      box.textContent = '';
      box.appendChild(E().el('b', '', una ? una.n : A().elementi(voci.length)));
      for (const [k, x] of rr) { const r = E().el('div'); r.append(E().el('span', '', k), E().el('span', '', x)); box.appendChild(r); }
    };
    scrivi(righe);
    const sotto = E().el('div', 'file-dettagli-fondo');
    sotto.appendChild(box);
    const chiudi = () => { sotto.remove(); document.removeEventListener('keydown', esc, true); f.fuoco(); };
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); chiudi(); } };
    document.addEventListener('keydown', esc, true);
    sotto.addEventListener('pointerdown', (e) => { if (e.target === sotto) chiudi(); });
    sotto.setAttribute('role', 'dialog');
    sotto.setAttribute('aria-label', 'Dettagli');
    document.body.appendChild(sotto);
    const r = await chiedi(MSG().CARTELLE_DETTAGLI, { percorsi: percorsi(voci) });
    if (!sotto.isConnected) return;
    if (!r || !r.ok) { scrivi([...righe.filter((x) => x[0] !== 'Peso'), ['Peso', '–']]); return; }
    const contati = r.cartelle || voci.some((v) => v.c) ? [`${cifra(r.file)} file`, r.cartelle ? (r.cartelle === 1 ? '1 cartella' : `${cifra(r.cartelle)} cartelle`) : ''].filter(Boolean).join(', ') : '';
    scrivi([
      ...(una ? [['Tipo', A().nomeDelTipo(una)]] : []),
      ['Peso', `${r.parziale ? 'almeno ' : ''}${A().peso(r.peso)}`],
      ...(contati ? [['Dentro', contati]] : []),
      ...(r.cambiato ? [['Cambiato', A().quandoIntero(r.cambiato)]] : []),
      ...(r.creato ? [['Creato', A().quandoIntero(r.creato)]] : []),
      ...(r.percorso ? [['Dove', r.percorso]] : []),
    ]);
  }

  // ── Il tasto destro ──
  const I = (nome) => (global.SN_ICONS[nome] ? global.SN_ICONS[nome](16) : '');
  const voce = (verbo, icona, label, onClick, piu = {}) => ({ type: 'item', verbo, icon: I(icona), label, onClick, ...piu });
  const copiaPercorso = (p) => voce('copy', 'copy', 'Copia il percorso', async () => {
    try { await navigator.clipboard.writeText(p); Avvisi().mostra({ frase: 'Percorso copiato' }); } catch (_) { Avvisi().mostra({ frase: 'Non sono riuscito a copiare il percorso: riprova' }); }
  }, { oggetto: 'il percorso' });
  const GESTORE = { win32: 'Apri in Esplora file', darwin: 'Apri nel Finder' };

  function vociFile(v) {
    const scelti = f.elenco().scelti();
    const molti = scelti.length > 1 && scelti.some((x) => x.p === v.p) ? scelti : null;
    const voci = molti || [v];
    const di = molti ? `, ${voci.every((x) => !x.c) ? `${voci.length} file` : A().elementi(voci.length)}` : '';
    const foto = voci.every((x) => x.t === 'foto' && !x.w && /^(jpe?g|jfif|png|webp)$/.test(A().estensione(x.n)));
    const out = [];
    if (!molti) {
      out.push(voce('openTab', 'openTab', 'Apri', () => apri(v)));
      if (v.c) out.push(voce('openTab', 'openTab', 'Apri in una scheda nuova', () => scheda(v.p), { oggetto: 'in una scheda nuova' }));
      else out.push(voce('openOutside', 'daFuori', 'Apri col suo programma', () => apri(v, { fuori: true })));
    }
    out.push(voce('help', 'filoLogo', `Chiedi a Filo${di}`, () => f.chiediDi(voci)));
    if (!molti && !v.c) out.push(voce('share', 'share', 'Condividi', () => conFrase({ cosa: 'condividi', p: v.p })));
    out.push(voce('copy', 'copy', `Copia${di}`, () => negliAppunti('copia', voci), { oggetto: di ? di.slice(2) : 'la cosa stessa' }));
    if (!molti) out.push(copiaPercorso(v.p));
    out.push(voce('cut', 'cut', `Taglia${di}`, () => negliAppunti('taglia', voci)));
    if (!molti && v.c && f.ciSonoFile()) out.push(voce('paste', 'clipboard', 'Incolla qui dentro', () => incolla(v.p)));
    if (!molti) out.push(voce('rename', 'rename', 'Rinomina', () => f.elenco().rinomina(v.p)));
    const nomi = voci.filter((x) => !x.c && !x.w && global.SN_NOMI_FILE && global.SN_NOMI_FILE.tipoDi(x.n));
    if (nomi.length) out.push(voce('rename', 'rename', nomi.length > 1 ? `Dai un nome sensato, ${nomi.length} file` : 'Dai un nome sensato', () => f.nomeSensato(nomi), { oggetto: 'un nome sensato' }));
    if (foto) {
      out.push(voce('rotate', 'ruota', `Ruota a destra${di}`, () => fai({ cosa: 'ruota', percorsi: percorsi(voci), giri: 1 }), { oggetto: 'a destra' }));
      out.push(voce('rotate', 'ruota', `Ruota a sinistra${di}`, () => fai({ cosa: 'ruota', percorsi: percorsi(voci), giri: -1 }), { oggetto: 'a sinistra' }));
      if (!molti) out.push(voce('wallpaper', 'image', 'Sfondo della home', () => conFrase({ cosa: 'sfondo', p: v.p })));
    }
    out.push(voce('details', 'info', `Dettagli${di}`, () => dettagli(voci)));
    out.push(voce('delete', 'trash', `Cestino${di}`, () => cestina(voci)));
    return out;
  }
  function vociVuoto() {
    const p = f.qui();
    if (!p) return [];
    return [
      voce('newFolder', 'cartellaNuova', 'Nuova cartella', () => nuovaCartella()),
      ...(f.ciSonoFile() ? [voce('paste', 'clipboard', 'Incolla', () => incolla(p))] : []),
      f.nascosti() ? voce('hide', 'eyeOff', 'Nascondi i file nascosti', () => f.nascosti(false)) : voce('show', 'eye', 'Mostra i file nascosti', () => f.nascosti(true)),
      voce('openOutside', 'daFuori', GESTORE[f.sistema()] || 'Apri nel gestore dei file', () => conFrase({ cosa: 'esplora', p })),
      copiaPercorso(p),
      voce('details', 'info', 'Dettagli', () => dettagli([{ p, n: f.nomeQui(), c: 1 }])),
    ];
  }
  function vociPosto(x) {
    return [
      voce('openTab', 'openTab', 'Apri', () => f.vai(x.p)),
      voce('openTab', 'openTab', 'Apri in una scheda nuova', () => scheda(x.p), { oggetto: 'in una scheda nuova' }),
      ...(f.ciSonoFile() ? [voce('paste', 'clipboard', 'Incolla qui dentro', () => incolla(x.p))] : []),
      copiaPercorso(x.p),
      voce('details', 'info', 'Dettagli', () => dettagli([{ p: x.p, n: x.n, c: 1 }])),
      ...(x.rimovibile ? [voce('eject', 'disco', 'Togli in sicurezza', async () => {
        const r = await chiedi(MSG().CARTELLE_ESPELLI, { p: x.p });
        Avvisi().mostra({ frase: (r && r.frase) || (r && r.ok ? 'Puoi togliere la chiavetta' : 'Non si toglie ancora: riprova fra poco') });
      })] : []),
    ];
  }
  function menu(target) {
    const n = target && target.nodeType === 1 ? target : target && target.parentElement;
    if (!n || !f.aperta()) return [];
    const posto = n.closest('.file-posto');
    if (posto) return vociPosto(posto._v);
    const pezzo = n.closest('.file-pezzo');
    if (pezzo) return pezzo._p ? [copiaPercorso(pezzo._p)] : [];
    const v = f.elenco().daNodo(n);
    if (v) return vociFile(v);
    if (n.closest('.file-vista')) return [['Piccole', 110], ['Medie', 150], ['Grandi', 220]].map(([nome, lato]) => voce('setAs', 'target', `Miniature ${nome.toLowerCase()}`, () => f.grandezza(lato), { oggetto: nome.toLowerCase() }));
    if (n.closest('.file-trovati')) return f.qui() ? [voce('searchInside', 'searchWeb', 'Cerca anche nel testo di questa cartella', () => conFrase({ cosa: 'indicizza', p: f.qui() }))] : [];
    if (n.closest('#fileProposta')) return [voce('hide', 'eyeOff', 'Non proporlo più', () => f.spegniProposta())];
    if (n.closest('#fileDoc')) { const s = f.elenco().scelti(); return s.length ? vociFile(s[0]) : vociVuoto(); }
    if (n.closest('.file-elenco')) return vociVuoto();
    return [];
  }

  // ── Trascinare ── Ciò che parte da qui esce come un file vero e torna nella pagina come ogni altro file: la strada è una.
  function prende(e) {
    const v = f.elenco().daNodo(e.target);
    const posto = e.target.closest && e.target.closest('.file-posto');
    const doc = e.target.closest && e.target.closest('.file-doc');
    let voci = [];
    if (v) { const s = f.elenco().scelti(); voci = s.some((x) => x.p === v.p) ? s : [v]; } else if (posto) voci = [posto._v]; else if (doc) voci = f.elenco().scelti();
    e.preventDefault();
    if (voci.length) { mano = percorsi(voci); chiedi(MSG().CARTELLE_TRASCINA, { percorsi: mano }); }
  }
  // I percorsi di ciò che si ha in mano: durante il passaggio il browser non dice quali file sono.
  let mano = null;
  const portaFile = (e) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  // Dove si lascerebbe: { p, n, nodo } di una cartella, un posto, un pezzo del percorso o il fondo dell'elenco.
  function bersaglio(e) {
    const t = e.target && e.target.closest ? e.target : null;
    if (!t) return null;
    const posto = t.closest('.file-posto');
    if (posto) return { p: posto._v.p, nodo: posto };
    const pezzo = t.closest('.file-pezzo');
    if (pezzo && pezzo._p) return { p: pezzo._p, nodo: pezzo };
    const v = f.elenco().daNodo(t);
    if (v && v.c) return { p: v.p, nodo: f.elenco().nodoDi(v.p) };
    if (t.closest('.file-app') && f.qui() && !f.inRicerca()) return { p: f.qui(), nodo: f.host().querySelector('.file-elenco'), fondo: true };
    return null;
  }
  let acceso = null;
  let sosta = 0;
  function accendi(b) {
    if ((acceso && acceso.nodo) === (b && b.nodo)) return;
    if (acceso) acceso.nodo.classList.remove('sopra');
    clearTimeout(sosta);
    acceso = b;
    if (!b) return;
    b.nodo.classList.add('sopra');
    // Fermarsi sopra una cartella la apre, per scendere in una sua.
    if (!b.fondo) sosta = setTimeout(() => { if (acceso === b && b.p !== f.qui()) { accendi(null); f.vai(b.p); } }, 800);
  }
  function collegaTrascino() {
    for (const n of [f.host(), f.doc()]) n.addEventListener('dragstart', prende);
    f.host().addEventListener('dragover', (e) => {
      if (!portaFile(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const b = bersaglio(e);
      const inutile = b && mano && (mano.includes(b.p) || (b.fondo && mano.every((p) => cartellaDi(p) === b.p)));
      accendi(inutile ? null : b);
      e.dataTransfer.dropEffect = b && !inutile ? 'copy' : 'none';
    });
    f.host().addEventListener('dragleave', (e) => { if (!f.host().contains(e.relatedTarget)) accendi(null); });
    f.host().addEventListener('drop', (e) => {
      if (!portaFile(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const b = bersaglio(e);
      const miei = !!mano;
      accendi(null);
      mano = null;
      const ps = [...e.dataTransfer.files].map(f.percorsoDelFile).filter(Boolean);
      if (!b || !ps.length || (b.fondo && ps.every((p) => cartellaDi(p) === b.p)) || ps.includes(b.p)) return;
      fai({ cosa: 'metti', percorsi: ps, dove: b.p, modo: (MAC ? e.altKey : e.ctrlKey) ? 'copia' : (MAC ? e.metaKey : e.shiftKey) ? 'sposta' : '' }, { scegli: b.p === f.qui() && !miei });
    });
    document.addEventListener('dragend', () => { mano = null; accendi(null); });
    // Dopo un trascinamento del sistema non arriva `dragend`: il primo movimento senza tasto dice che è finito.
    document.addEventListener('pointermove', (e) => { if (mano && !e.buttons) { mano = null; accendi(null); } }, { passive: true });
  }
  const cartellaDi = (p) => p.replace(/[\\/][^\\/]*$/, '') || p.slice(0, 1);

  function incollato(e) {
    if (!f.aperta() || !f.qui()) return;
    const files = [...((e.clipboardData && e.clipboardData.files) || [])].map(f.percorsoDelFile).filter(Boolean);
    const dove = incollaIn || f.qui();
    const chiesto = !!incollaIn;
    incollaIn = '';
    if (!files.length || !(chiesto || f.inScheda() || f.host().contains(document.activeElement))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    f.elenco().tagliati([]);
    fai({ cosa: 'metti', percorsi: files, dove, incolla: true }, { scegli: dove === f.qui() });
  }

  // ── I tasti ── Restituisce true se il tasto era suo. `libera`: la barra è vuota, e i tasti parlano dell'elenco.
  function tasti(e, { libera }) {
    const scelti = f.elenco().scelti();
    const k = String(e.key).toLowerCase();
    const testo = !document.getSelection().isCollapsed || (document.activeElement === f.campo() && f.campo().selectionStart !== f.campo().selectionEnd);
    if (ctrl(e) && !e.altKey) {
      if (k === 'z' && !e.shiftKey && libera) return indietroUnPasso();
      if (k === 'c' && !testo && scelti.length) { negliAppunti('copia', scelti); return true; }
      if (k === 'x' && !testo && scelti.length) { negliAppunti('taglia', scelti); return true; }
      if (k === 'a' && libera && !f.inRicerca() && f.qui()) { f.elenco().tutto(); return true; }
      if (k === 'n' && e.shiftKey && f.qui()) { nuovaCartella(); return true; }
      if (k === 'backspace' && MAC && libera && scelti.length) { cestina(scelti); return true; }
      return false;
    }
    if (!libera) return false;
    if (e.key === 'Delete' && !e.shiftKey && scelti.length && !e.altKey) { cestina(scelti); return true; }
    if (e.key === 'F2' && scelti.length === 1) { f.elenco().rinomina(scelti[0].p); return true; }
    return false;
  }

  function init(app) {
    f = app;
    MAC = /mac/i.test(navigator.platform || '');
    document.addEventListener('paste', incollato, true);
    Avvisi().init({ send: f.send, vai: (p) => f.vai(p) });
    global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
    global.SN_VOCI_PAGINA.push(menu);
    collegaTrascino();
  }

  global.SN_DASH_FILE_AZIONI = {
    init, apri, fai, tasti, rinominata, indietroUnPasso, cestina,
    persa(ps) { passi.push({ scelta: ps }); if (passi.length > 200) passi.shift(); },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
