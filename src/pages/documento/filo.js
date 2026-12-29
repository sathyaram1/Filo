// Filo in fondo al documento: la casella (è l'Aiuto), le azioni che a parole fanno ciò che fanno gli strumenti, e al più
// tre proposte sopra la casella, che compaiono solo quando sono vere.

(function (global) {
  'use strict';

  const SELEZIONE_MAX = 20000;
  const STILI = { bold: 'b', italic: 'i', underline: 'u' };
  let D = null;
  let impostazioni = {};
  let voci = [];
  let mancati = '';

  const doc = () => (impostazioni && impostazioni.documenti) || {};
  const attivo = () => !(impostazioni && impostazioni.featureFlags && impostazioni.featureFlags.help === false);
  const S = () => global.SN_SIDEBAR;
  const chiedi = (testo) => { if (S()) S().chiediDaPagina(testo, { invia: true }); };

  // ── la casella ────────────────────────────────────────────────────────────
  // L'Aiuto è un content script e può arrivare dopo la pagina. Chiuso con la ×, torna vuoto: la casella c'è sempre.
  async function casella() {
    for (let i = 0; i < 100 && !(S() && S().open); i++) await new Promise((ok) => setTimeout(ok, 50));
    if (S() && attivo() && !S().isOpen()) S().open({ source: 'casella' });
    misura();
  }
  function misura() {
    const a = document.querySelector('html > .sn-sidebar-casella');
    const r = a && !a.dataset.spostata ? a.getBoundingClientRect() : null;
    const html = document.documentElement;
    html.style.setProperty('--dc-casella', `${r ? Math.round(innerHeight - r.top) : 16}px`);
    // Con la conversazione aperta le proposte coprirebbero il foglio che resta.
    html.classList.toggle('dc-parla', !!r && r.height > 150);
  }
  const occhio = new ResizeObserver(misura);
  new MutationObserver((l) => {
    for (const m of l) {
      for (const n of m.addedNodes) if (n.classList && n.classList.contains('sn-sidebar-casella')) { occhio.observe(n); misura(); }
      for (const n of m.removedNodes) if (n.classList && n.classList.contains('sn-sidebar-casella')) { misura(); setTimeout(casella, 0); }
    }
  }).observe(document.documentElement, { childList: true });
  addEventListener('resize', misura);

  // ── ciò che legge il modello ──────────────────────────────────────────────
  // Le azioni parlano di «campo 3» e di «casella 2»: i numeri valgono per l'ultima lettura.
  let campi = [];
  let caselle = [];
  // Le province sono più di cento: il modello le sa, e una voce che non c'è gli viene detta dall'esito.
  const elencoScelte = (c, n = 40) => `${c.scelte.slice(0, n).join(' / ')}${c.scelte.length > n ? ` (e altre ${c.scelte.length - n})` : ''}`;
  function leggi() {
    const M = D.doc.modifica;
    campi = [];
    caselle = [];
    const righe = [];
    for (const P of D.doc.paragrafi()) {
      const testo = M.testo(P);
      const segni = [];
      for (const c of D.campi.campiDi(P)) {
        if (D.campi.eFirma(P, c)) { segni.push({ da: c.da, a: c.a, t: '[qui va la firma]' }); continue; }
        campi.push({ P, id: c.id });
        // Il nome che il file gli dà serve solo se la riga non lo dice già.
        const nome = c.nome && !/\p{L}{2}/u.test(testo.slice(0, c.da)) ? ` «${c.nome.slice(0, 120)}»` : '';
        segni.push({ da: c.da, a: c.a, t: `[campo ${campi.length}${nome}${c.scelte ? `, ${c.libera ? 'per esempio' : 'solo'} ${elencoScelte(c)}` : ''}: ${c.valore}]` });
      }
      M.conPosto(P).filter((p) => p.k === 'casella').forEach((p, k) => {
        caselle.push({ P, k });
        segni.push({ da: p.da, a: p.da + p.lun, t: `[casella ${caselle.length}: ${p.su ? 'sì' : 'no'}]` });
      });
      segni.sort((x, y) => x.da - y.da);
      let s = '';
      let q = 0;
      for (const g of segni) { if (g.da < q) continue; s += testo.slice(q, g.da) + g.t; q = g.a; }
      righe.push((s + testo.slice(q)).replace(/\uFFFC/g, ''));
    }
    return righe.join('\n').replace(/\n{3,}/g, '\n\n');
  }

  let scelta = null;
  function documento(prima = null, rifiuto = null, caratteri = 0) {
    if (!D || !D.pronto) return null;
    const T = global.SN_EDITOR_SUMMARY;
    const testo = leggi();
    const letto = prima ? T.rilettoDopoRifiuto(testo, prima, rifiuto, caratteri) : T.testoAlModello(testo);
    if (!letto) return null;
    const s = D.scrittura.selezione() || ultima;
    scelta = null;
    if (s && !s.vuota && s.A.P.isConnected && s.B.P.isConnected) {
      const t = testoFra(s);
      if (t.trim()) scelta = { ...s, testo: t, tagliata: t.length > SELEZIONE_MAX };
    }
    return {
      ...letto, tipo: 'word', id: D.id, titolo: D.nome, cambiato: D.modificato(), avviso: T.avvisoTaglio(letto), nota: T.notaTaglio(letto),
      ...(scelta ? { selezione: scelta.testo.slice(0, SELEZIONE_MAX), selezioneTagliata: scelta.tagliata } : {}),
    };
  }
  const testoFra = ({ A, B }) => D.scrittura.fra(A.P, B.P).map((P) => D.doc.modifica.testo(P).slice(P === A.P ? A.a : 0, P === B.P ? B.a : undefined)).join('\n');
  // Scrivere nella casella toglie la selezione dal foglio: vale l'ultima, finché non se ne fa un'altra lì.
  let ultima = null;
  document.addEventListener('selectionchange', () => {
    if (!D || !D.pronto) return;
    const s = D.scrittura.selezione();
    if (s) ultima = s;
    vivo(s);
  });

  // ── ciò che il modello fa ─────────────────────────────────────────────────
  // Virgolette e spazi speciali cambiano da un programma all'altro: il modello li riscrive semplici. Uno per uno, così le
  // posizioni valgono nel testo vero.
  const semplice = (t) => t.replace(/[\u2018\u2019\u02bc]/g, '\'').replace(/[\u201c\u201d]/g, '"').replace(/[\u00a0\u2002\u2003\u2009]/g, ' ').replace(/[\u2013\u2014]/g, '-');
  function trova(cerca) {
    const M = D.doc.modifica;
    for (const f of [(t) => t, semplice]) {
      const q = f(cerca);
      const out = [];
      for (const P of D.doc.paragrafi()) {
        const t = f(M.testo(P));
        for (let i = t.indexOf(q); q && i >= 0; i = t.indexOf(q, i + q.length)) out.push({ P, a: i, b: i + q.length });
      }
      if (out.length) return out;
    }
    return [];
  }
  const nel = (P, id) => D.campi.campiDi(P).find((c) => c.id === id);

  function applica(azioni, perId) {
    if (perId !== D.id) return null;
    const lista = (Array.isArray(azioni) ? azioni : []).filter((a) => a && typeof a === 'object').slice(0, 50);
    const M = D.doc.modifica;
    const no = [];
    let fatti = 0;
    const lavori = [];
    const strumenti = [];
    for (const a of lista) {
      if (a.op === 'strumento') { strumenti.push(a); continue; }
      if (a.op === 'riempi') {
        const q = campi[Number(a.campo) - 1];
        const c = q && q.P.isConnected && nel(q.P, q.id);
        if (!c) { no.push('Un campo non c\'è più.'); continue; }
        const chiesto = String(a.valore == null ? '' : a.valore).replace(/\s*\n\s*/g, ' ').trim();
        const valore = global.SN_DOC_CAMPI.voce(c, chiesto);
        if (valore == null) { no.push(`«${chiesto.slice(0, 60)}» non è fra le voci di quel campo: ${elencoScelte(c)}.`); continue; }
        lavori.push({ Ps: [q.P], fa: () => { D.campi.scrivi(q.P, nel(q.P, q.id), valore); if (valore) D.stato.saputi.add(q.id); return q.P; } });
      } else if (a.op === 'spunta') {
        const q = caselle[Number(a.casella) - 1];
        const di = () => q && q.P.isConnected && M.conPosto(q.P).filter((p) => p.k === 'casella')[q.k];
        if (!di()) { no.push('Una casella non c\'è più.'); continue; }
        if (di().su === (a.valore !== false)) { fatti += 1; continue; }
        lavori.push({ Ps: [q.P], fa: () => { D.doc.casella(di()); D.doc.dimentica(q.P); return q.P; } });
      } else if (a.op === 'sostituisci' && typeof a.cerca === 'string' && a.cerca) {
        const l = trova(a.cerca);
        const corto = a.cerca.length > 60 ? `${a.cerca.slice(0, 59)}…` : a.cerca;
        if (!l.length) { no.push(`Non trovo «${corto}».`); continue; }
        if (l.length > 1 && a.tutte !== true) { no.push(`«${corto}» c'è ${l.length} volte: dimmi quale, o se le vuoi tutte.`); continue; }
        // Una riga in più è un paragrafo in più; dentro un campo no, lì il valore sta su una riga.
        const righe = String(a.con == null ? '' : a.con).replace(/\r\n?/g, '\n').split('\n');
        const campoDi = (x) => { const c = D.campi.a(x.P, x.a); return c && c.tipo !== 'cella' && x.b <= c.a ? c : null; };
        // Dentro un controllo si scrive il suo valore, che per un elenco chiuso è una delle voci.
        const messo = (x, c) => global.SN_DOC_CAMPI.voce(c, `${c.valore.slice(0, x.a - c.da)}${righe.join(' ')}${c.valore.slice(x.b - c.da)}`);
        const fuori = l.map((x) => ({ x, c: campoDi(x) })).find(({ x, c }) => c && c.tipo === 'controllo' && messo(x, c) == null);
        if (fuori) { no.push(`Quel campo è un elenco, e «${righe.join(' ').slice(0, 60)}» non è fra le voci: ${elencoScelte(fuori.c)}.`); continue; }
        lavori.push({
          Ps: l.map((x) => x.P),
          fa: (nati) => {
            for (const x of [...l].reverse()) {
              const c = campoDi(x);
              if (c && c.tipo === 'controllo') { D.campi.scrivi(x.P, c, messo(x, c)); continue; }
              const uno = righe.length === 1 || !!c;
              const fine = M.sostituisci(x.P, x.a, x.b, uno ? righe.join(' ') : righe[0]);
              if (!uno) nati.push(...D.scrittura.righeIn({ P: x.P, a: fine }, ['', ...righe.slice(1)]).nati);
            }
            return l[0].P;
          },
        });
      } else if (a.op === 'riscrivi' && typeof a.testo === 'string') {
        if (!scelta || scelta.tagliata || !scelta.A.P.isConnected || !scelta.B.P.isConnected || testoFra(scelta) !== scelta.testo) { no.push('La parte selezionata non è più com\'era: selezionala di nuovo.'); continue; }
        lavori.push({ solo: true, riscrivi: a.testo });
      } else if (a.op === 'format' && STILI[a.style]) {
        const k = STILI[a.style];
        const cosa = a.target === 'selection' ? tratti() : a.target && a.target.contains ? trova(String(a.target.contains)) : [];
        if (!cosa.length) { no.push('Non trovo il testo a cui cambiare l\'aspetto.'); continue; }
        lavori.push({ Ps: cosa.map((x) => x.P), fa: () => { for (const x of cosa) M.formato(x.P, x.a, x.b, { [k]: a.value !== false }); return cosa[0].P; } });
      } else no.push('Una delle cose chieste qui non la so fare.');
    }
    fatti += scrivi(lavori);
    for (const a of strumenti) if (usa(a)) fatti += 1; else no.push('Quello strumento qui non c\'è.');
    mancati = [...new Set(no)].join(' ');
    return fatti;
  }
  const tratti = () => (scelta && scelta.A.P.isConnected && scelta.B.P.isConnected ? D.scrittura.fra(scelta.A.P, scelta.B.P).map((P) => ({ P, a: P === scelta.A.P ? scelta.A.a : 0, b: P === scelta.B.P ? scelta.B.a : D.doc.modifica.lunghezza(P) })) : []);

  // Tutto ciò che nasce da una risposta è un passo solo: un Ctrl+Z la toglie intera.
  function scrivi(lavori) {
    if (!lavori.length) return 0;
    const riscritture = lavori.filter((l) => l.riscrivi != null);
    const altri = lavori.filter((l) => l.fa);
    const prima = D.scrittura.selezione();
    let dove = null;
    if (altri.length) {
      const Ps = [...new Set(altri.flatMap((l) => l.Ps))];
      const nati = [];
      D.storia.gesto(Ps, () => { for (const l of altri) dove = l.fa(nati) || dove; D.scrittura.fuori([...Ps, ...nati.map(([, P]) => P)]); return { nati }; }, { cursore: prima ? D.scrittura.ricorda(prima.A) : null });
      if (nati.length) D.foglio.rinumera();
    }
    if (riscritture.length) {
      D.scrittura.metti(scelta.A, scelta.B, { scorri: false });
      D.scrittura.inserisci(riscritture[0].riscrivi.replace(/\n+$/, ''));
      dove = scelta.A.P;
      scelta = null;
    }
    D.aggiorna();
    if (dove && dove.isConnected) D.vaiA(dove, 0, { cursore: false, lampo: true });
    return lavori.length;
  }

  function usa(a) {
    switch (a.nome) {
      case 'manda': case 'pdf': case 'copia': D.uscita.apri({ f: a.nome === 'pdf' || a.formato === 'pdf' ? 'pdf' : D.formato }); return true;
      case 'stampa': D.stampa(); return true;
      case 'firma': D.firma.usa(); return true;
      case 'cerca': D.cerca.apri({ testo: String(a.testo || '') }); return true;
      case 'ingrandisci': D.ingrandisci(); return true;
      case 'annulla': return D.scrittura.annulla();
      case 'originale': D.originale(); return true;
      default: return false;
    }
  }

  // ── le proposte ───────────────────────────────────────────────────────────
  const barra = document.getElementById('proposte');
  let destinazione = null;
  let nominati = [];
  function proposte() {
    const no = new Set(doc().proposteNo || []);
    const out = [];
    const vuoti = nominati.filter(({ P, c }) => c.vuoto && !D.campi.eFirma(P, c));
    const pronti = doc().ricordaDati === false ? [] : global.SN_DOC_RICORDI.proposti(nominati, voci);
    // Un solo dato non vale una proposta: lo suggerisce già il campo quando ci si arriva.
    if (!no.has('compila') && pronti.length > 1) {
      out.push({
        id: 'compila', nome: `Compila ${pronti.length} campi coi tuoi dati`,
        fa: () => { pronti.forEach((x) => D.stato.saputi.add(x.c.id)); D.scrittura.riempi(pronti, { cursore: false }); D.aggiorna(); D.vaiA(pronti[0].P, pronti[0].c.da, { cursore: false }); },
        mostra: () => { fantasmi(pronti); return elenco(pronti.map((x) => [x.nome.length < 4 ? x.chiave : x.nome, x.valore])); },
      });
    }
    const firma = D.campi.tutti().find(({ P, c }) => c.vuoto && D.campi.eFirma(P, c));
    const senza = !D.host.querySelector('.dc-firma');
    if (!no.has('firma') && firma && senza && !vuoti.length) {
      out.push({ id: 'firma', nome: 'Firma qui', fa: () => D.firma.usa(), mostra: () => { const im = D.firma.immagine(); if (im) return im; const t = document.createElement('div'); t.textContent = 'La disegni una volta, poi Filo la ricorda.'; return t; } });
    }
    if (!no.has('manda') && D.modificato() && !vuoti.length && !(firma && senza)) {
      out.push({
        id: 'manda', nome: destinazione && destinazione.ok ? `Rimanda a ${destinazione.nome}` : 'Manda la copia', fa: () => D.uscita.apri(),
        mostra: () => { const t = document.createElement('div'); t.className = 'dc-anteprima'; const b = document.createElement('strong'); b.textContent = D.uscita.proposto(); t.append(b, document.createElement('br'), D.uscita.racconto()); return t; },
      });
    }
    return out;
  }
  function elenco(coppie) {
    const t = document.createElement('div');
    t.className = 'dc-anteprima';
    for (const [n, v] of coppie) { const r = document.createElement('div'); const s = document.createElement('span'); s.textContent = `${n} `; const b = document.createElement('strong'); b.textContent = v; r.append(s, b); t.append(r); }
    return t;
  }
  let firmaBarra = '';
  function disegna() {
    const l = attivo() ? proposte().slice(0, 3) : [];
    const ora = l.map((p) => p.id + p.nome).join('|');
    // Lo stesso elenco non si ridisegna sotto il puntatore: i tasti prendono solo le funzioni nuove.
    if (ora === firmaBarra) { l.forEach((p, i) => { barra.children[i]._p = p; }); return; }
    firmaBarra = ora;
    spegni();
    barra.replaceChildren(...l.map((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dc-proposta';
      b.dataset.proposta = p.id;
      b.textContent = p.nome;
      b._p = p;
      b.addEventListener('click', () => { spegni(); b._p.fa(); });
      b.addEventListener('mouseenter', () => { D.fumetto(b.getBoundingClientRect(), b._p.mostra(), { fermo: true }); });
      b.addEventListener('mouseleave', spegni);
      b.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        spegni();
        global.SN_MENU_ICONS.apriVoci({ x: e.clientX, y: e.clientY, elemento: b, oggetto: p.nome, voci: [{ label: 'Non proporlo più', icona: 'blocked', onClick: () => maiPiu(p.id) }] });
      });
      return b;
    }));
  }
  function spegni() { D.viaFumetto(); fantasmi([]); }
  async function maiPiu(id) {
    const metti = async (l) => { impostazioni = await global.SN_STORAGE.updateSettings({ documenti: { proposteNo: l } }); disegna(); };
    const prima = doc().proposteNo || [];
    await metti([...new Set([...prima, id])]);
    D.avviso('Non te lo propongo più.', { azione: 'Annulla', fa: () => metti(prima) });
  }

  // ── il suggerimento dentro un campo ───────────────────────────────────────
  const nodoDi = ({ P, c }) => { const e = D.foglio.elDi(P); return e && (c.tipo === 'cella' ? e : [...e.children].find((x) => x._campo && x._campo.id === c.id)); };
  let accesi = [];
  function fantasmi(l) {
    for (const n of accesi) { n.classList.remove('dc-suggerito'); delete n.dataset.suggerito; }
    accesi = [];
    for (const x of l) { const n = nodoDi(x); if (n) { n.classList.add('dc-suggerito'); n.dataset.suggerito = x.valore; accesi.push(n); } }
  }
  let nodoVivo = null;
  let qui = null;
  function vivo(s) {
    const c = s && s.vuota ? D.campi.a(s.A.P, s.A.a) : null;
    const n = c ? nodoDi({ P: s.A.P, c }) : null;
    qui = c && c.vuoto && doc().ricordaDati !== false ? global.SN_DOC_RICORDI.proposti(nominati, voci).find((x) => x.c.id === c.id) || null : null;
    if (n !== nodoVivo) { if (nodoVivo) nodoVivo.classList.remove('dc-vivo'); if (n) n.classList.add('dc-vivo'); nodoVivo = n; }
    if (!D.host.matches(':focus')) return;
    fantasmi(qui ? [qui] : []);
  }
  function suTab() {
    if (!qui) return false;
    D.scrittura.riempi([qui]);
    D.scrittura.vaiAlCampo(1);
    return true;
  }

  // ── ricordare ciò che si scrive nei moduli ────────────────────────────────
  let attesa = 0;
  let detti = '';
  function impara() {
    if (doc().ricordaDati === false) return;
    clearTimeout(attesa);
    attesa = setTimeout(async () => {
      const l = global.SN_DOC_RICORDI.imparati(nominati);
      const t = JSON.stringify(l);
      if (!l.length || t === detti) return;
      detti = t;
      await D.manda(D.MSG.DOCUMENTO_RICORDI, { voci: l });
    }, 1500);
  }

  function aggiorna() {
    if (!D.pronto) return;
    nominati = global.SN_DOC_RICORDI.nomina(D.campi, D.campi.tutti());
    disegna();
    vivo(D.scrittura.selezione());
    if (D.stato.scritti) impara();
  }

  // ── un file lasciato sul foglio ───────────────────────────────────────────
  const conFile = (e) => e.dataTransfer && e.dataTransfer.types.includes('Files');
  function rilasci(tavolo) {
    tavolo.addEventListener('dragover', (e) => { if (conFile(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    tavolo.addEventListener('drop', async (e) => {
      if (!conFile(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const percorsi = [...e.dataTransfer.files].map((f) => (global.filo && global.filo.percorsoDelFile ? global.filo.percorsoDelFile(f) : '')).filter(Boolean);
      const r = percorsi.length ? await D.manda(D.MSG.DOCUMENTO_APRI, { percorsi }) : null;
      if (r && r.ok) return;
      D.avviso((r && r.errori && r.errori[0] && r.errori[0].frase) || 'Qui si aprono i documenti Word e LibreOffice.');
    });
  }

  async function rileggiImpostazioni() {
    try { impostazioni = await global.SN_STORAGE.getSettings(); } catch (_) {}
    if (attivo()) casella();
    if (D && D.pronto) { voci = await leggiVoci(); aggiorna(); }
  }
  const leggiVoci = async () => { if (doc().ricordaDati === false) return []; const r = await D.manda(D.MSG.DOCUMENTO_RICORDI); return (r && r.voci) || []; };

  function collega(d) {
    D = d;
    D.segui.push(aggiorna);
    D.scrittura.suTab = suTab;
    rilasci(D.tavolo);
    rileggiImpostazioni();
    if (D.da) D.manda(D.MSG.DOCUMENTO_DESTINAZIONE).then((r) => { destinazione = r; aggiorna(); });
    try { chrome.runtime.onMessage.addListener((m) => { if (m && m.type === D.MSG.SETTINGS_UPDATED) rileggiImpostazioni(); }); } catch (_) {}
  }

  global.SN_AIUTO_APP = Object.freeze({
    app: 'documento',
    casella: true,
    segnaposto: 'Chiedi al documento…',
    pronta: async () => { try { await (D && D.finito); } catch (_) {} },
    documento,
    applica,
    nonFatto: () => mancati,
    conversazione: (rif) => (D && D.nome ? { app: 'documento', rif: `documento:${D.id}:aiuto-${String(rif || '').slice(0, 80)}`, soggetto: D.nome, dove: location.href } : null),
  });
  global.SN_DOC_FILO = Object.freeze({ collega, attivo, chiedi });
})(typeof globalThis !== 'undefined' ? globalThis : this);
