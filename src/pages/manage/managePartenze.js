// Scheda «Altre impostazioni» di Gestione (#3072): la partenza di ogni impostazione, il registro dei cambi e «Annulla».
// Ogni cambio vale per tutti appena fatto, e passa solo dal main (handlers/partenze.js). Cosa si può cambiare e con che
// valori lo dice SN_ELENCO_IMPOSTAZIONI, mai questa pagina. Prove: tests/partenze.spec.mjs.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const $ = (id) => document.getElementById(id);
  const el = {
    errore: $('pzErrore'), corpo: $('pzCorpo'), cerca: $('pzCerca'), scartate: $('pzScartate'), elenco: $('pzElenco'),
    niente: $('pzNiente'), registro: $('pzRegistro'), righe: $('pzRighe'), altri: $('pzAltri'),
  };
  if (!el.elenco) return;

  // percorso → { voce, riga, mostra(voce), testo }: una rilettura aggiorna le righe al loro posto.
  const voci = new Map();
  let dopo = '';

  const manda = (m) => chrome.runtime.sendMessage(m).catch((e) => ({ ok: false, error: (e && e.message) || String(e) }));
  const avviso = (testo, tipo, azione) => window.SN_MANAGE_MENU.toast(testo, tipo, azione ? 9000 : undefined, azione);
  const uguale = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const nodo = (tag, classe, testo) => {
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    if (testo != null) n.textContent = testo;
    return n;
  };
  const senzaAccenti = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function tasto(testo, titolo, azione) {
    const b = nodo('button', 'mg-pz-torna', testo);
    b.type = 'button';
    b.title = titolo;
    b.addEventListener('click', azione);
    return b;
  }

  async function cambia(voce, nuovo) {
    const r = await manda({ type: MSG.PARTENZE_CAMBIA, voce: voce.percorso, ...(nuovo === undefined ? {} : { valore: nuovo }) });
    if (!r || !r.ok) {
      avviso(`Non l’ho cambiata: ${(r && r.error) || 'riprova fra poco.'}`, 'err');
      voci.get(voce.percorso)?.mostra(voci.get(voce.percorso).voce, true);
      return;
    }
    if (!r.invariato) {
      avviso(`Partenza cambiata per tutti: ${voce.nome}. Chi ha già Filo aperto la prende entro mezz’ora.`, 'ok',
        { testo: 'Annulla', fai: () => annulla(r.id) });
    }
    await rileggi();
  }

  async function annulla(id) {
    const r = await manda({ type: MSG.PARTENZE_ANNULLA, id });
    if (!r || !r.ok) avviso(`Non l’ho annullato: ${(r && r.error) || 'riprova fra poco.'}`, 'err');
    else avviso(r.invariato ? 'È già così.' : 'Annullato: vale di nuovo il valore di prima.', 'ok');
    await rileggi();
  }

  // ── I controlli, uno per tipo: { nodo, leggi() → valore, scrivi(valore) } ───────────────────────────────────
  function controllo(v) {
    if (v.tipo === 'si_no') {
      const label = nodo('label', 'mg-switch');
      const i = nodo('input');
      i.type = 'checkbox';
      i.setAttribute('aria-label', v.nome);
      const pista = nodo('span', 'mg-switch-track');
      pista.appendChild(nodo('span', 'mg-switch-thumb'));
      label.append(i, pista);
      return { nodo: label, campo: i, leggi: () => i.checked, scrivi: (x) => { i.checked = x === true; } };
    }
    if (v.tipo === 'scelta' || v.tipo === 'voce') {
      const s = nodo('select');
      s.setAttribute('aria-label', v.nome);
      v.valori.forEach((x, n) => { const o = nodo('option', '', x.nome); o.value = String(n); s.appendChild(o); });
      return {
        nodo: s, campo: s, leggi: () => v.valori[Number(s.value)].valore,
        scrivi: (x) => { s.value = String(v.valori.findIndex((y) => uguale(y.valore, x))); },
      };
    }
    if (v.tipo === 'siti') {
      const t = nodo('textarea');
      t.rows = 2;
      t.placeholder = 'Un sito per riga';
      t.setAttribute('aria-label', v.nome);
      return {
        nodo: t, campo: t, leggi: () => t.value.split(/[\s,;]+/).filter(Boolean),
        scrivi: (x) => { t.value = (x || []).join('\n'); },
      };
    }
    if (v.tipo === 'ora') {
      const o = nodo('input');
      o.type = 'time';
      o.setAttribute('aria-label', v.nome);
      return { nodo: o, campo: o, leggi: () => o.value, scrivi: (x) => { o.value = x || ''; } };
    }
    const i = nodo('input');
    i.type = 'number';
    i.min = v.min; i.max = v.max; i.step = 'any';
    i.title = `Da ${String(v.min).replace('.', ',')} a ${String(v.max).replace('.', ',')}${v.vuoto ? ', o vuoto' : ''}`;
    i.setAttribute('aria-label', v.nome);
    return {
      nodo: i, campo: i,
      // Un numero illeggibile non è un vuoto: il main lo rifiuta dicendo perché.
      leggi: () => (i.value.trim() === '' ? (i.validity.badInput || !v.vuoto ? 'non un numero' : null) : Number(i.value)),
      scrivi: (x) => { i.value = x == null ? '' : String(x); },
    };
  }

  function riga(v) {
    const r = nodo('div', 'mg-pz-riga');
    r.dataset.voce = v.percorso;
    const maiuscola = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    const nome = nodo('span', 'mg-pz-nome', maiuscola(v.nome));
    nome.title = v.spiega;
    r.appendChild(nome);
    const testo = senzaAccenti(`${v.nome} ${v.spiega} ${v.percorso}`);
    if (v.chiusa) {
      const perche = nodo('span', 'mg-pz-chiusa', `${maiuscola(v.codiceDetto)} · ${v.protetta ? 'solo con una versione nuova' : 'non si cambia da qui'}`);
      perche.title = `${perche.textContent}\n${v.chiusa}`;
      r.classList.add('mg-pz-riga--chiusa');
      r.appendChild(perche);
      r.addEventListener('contextmenu', (e) => { e.preventDefault(); window.SN_MANAGE_MENU.apri(e.clientX, e.clientY, [], { spiegazione: `${v.spiega}\n${v.chiusa}` }); });
      return { riga: r, testo, mostra() {} };
    }
    const c = controllo(v);
    const scritta = ['numero', 'ora', 'siti'].includes(v.tipo);
    const torna = tasto('', '', () => cambia(v, undefined));
    const lato = nodo('span', 'mg-pz-lato');
    lato.append(torna, c.nodo);
    r.appendChild(lato);
    const una = {
      riga: r, testo, voce: v,
      mostra(nuova, forza) {
        una.voce = nuova;
        torna.hidden = !nuova.cambiata;
        torna.textContent = `nel codice: ${nuova.codiceDetto}`;
        torna.title = 'Torna alla partenza del codice, per tutti';
        // Una casella che l'owner sta scrivendo non gli cambia sotto le dita.
        if (forza || !(document.activeElement === c.campo && scritta)) c.scrivi(nuova.valore);
      },
    };
    // Un'ora manda «change» a ogni cifra: vale quando si lascia la casella, o ogni cifra arriverebbe a tutti.
    c.campo.addEventListener(v.tipo === 'ora' ? 'blur' : 'change', () => { if (!uguale(c.leggi(), una.voce.valore)) cambia(una.voce, c.leggi()); });
    c.campo.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (v.tipo === 'numero' || v.tipo === 'ora')) c.campo.blur(); });
    r.addEventListener('contextmenu', (e) => {
      if (e.target === c.campo && scritta) return;
      e.preventDefault();
      window.SN_MANAGE_MENU.apri(e.clientX, e.clientY, una.voce.cambiata
        ? [{ testo: `Torna alla partenza del codice (${una.voce.codiceDetto})`, azione: () => cambia(una.voce, undefined) }] : [],
      { spiegazione: v.spiega });
    });
    return una;
  }

  function disegna(gruppi) {
    if (!voci.size) {
      for (const g of gruppi) {
        const sez = nodo('section', 'mg-pz-gruppo');
        sez.appendChild(nodo('h2', '', g.nome));
        for (const v of [...g.voci].sort((a, b) => !!a.chiusa - !!b.chiusa)) {
          const una = riga(v);
          voci.set(v.percorso, una);
          sez.appendChild(una.riga);
        }
        el.elenco.appendChild(sez);
      }
    }
    for (const v of gruppi.flatMap((g) => g.voci)) voci.get(v.percorso)?.mostra(v);
    filtra();
  }

  function filtra() {
    const parole = senzaAccenti(el.cerca.value).split(/\s+/).filter(Boolean);
    let viste = 0;
    for (const { riga: r, testo } of voci.values()) {
      r.hidden = !parole.every((p) => testo.includes(p));
      if (!r.hidden) viste += 1;
    }
    for (const s of el.elenco.children) s.hidden = !s.querySelector('.mg-pz-riga:not([hidden])');
    el.niente.hidden = viste > 0;
  }

  // Arrivate dal server ma non buone: gli utenti hanno la partenza del codice, e l'owner deve saperlo.
  function disegnaScartate(scartate) {
    el.scartate.hidden = !scartate.length;
    el.scartate.replaceChildren(...scartate.map((s) => {
      const p = nodo('p', '', `${s.nome}: il valore scritto (${s.detto}) non vale, e per tutti resta la partenza del codice. ${s.perche} `);
      if (voci.has(s.percorso)) p.appendChild(tasto('Togli il valore', 'Toglie il valore che non vale', () => cambia({ percorso: s.percorso, nome: s.nome }, undefined)));
      return p;
    }));
  }

  // ── Il registro ──────────────────────────────────────────────────────────────────────────────────────────────
  function rigaRegistro(r) {
    const n = nodo('div', 'mg-pz-cambio');
    n.dataset.cambio = r.id;
    const d = new Date(r.quando);
    const quando = Number.isNaN(d.getTime()) ? '–' : d.toLocaleString('it-IT', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    n.append(nodo('span', 'sn-muted mg-pz-quando', quando),
      nodo('span', 'mg-pz-cosa', `${r.nome}: da ${r.daDetto} a ${r.aDetto}${r.annulla ? ' (annullo)' : ''}`),
      tasto('Annulla', `Rimette ${r.daDetto}, per tutti`, () => annulla(r.id)));
    return n;
  }

  async function leggiRegistro(ancora) {
    const r = await manda({ type: MSG.PARTENZE_REGISTRO, ...(ancora ? { pagina: dopo } : {}) });
    if (!r || !r.ok) {
      el.righe.replaceChildren(nodo('p', 'mg-pz-errore', `Il registro non si legge: ${(r && r.error) || 'riprova fra poco.'}`), tasto('Riprova', 'Rilegge il registro', () => leggiRegistro()));
      return;
    }
    if (!ancora) el.righe.replaceChildren();
    el.righe.append(...r.righe.map(rigaRegistro));
    if (!el.righe.childElementCount) el.righe.appendChild(nodo('p', 'sn-muted', 'Nessun cambio finora.'));
    dopo = r.dopo;
    el.altri.hidden = !dopo;
  }

  async function rileggi(dalServer) {
    const r = await manda({ type: MSG.PARTENZE_GET, ...(dalServer ? {} : { inMemoria: true }) });
    const ok = !!(r && r.ok);
    el.errore.hidden = ok;
    if (!ok) {
      el.errore.replaceChildren(document.createTextNode(`${(r && r.error) || 'Le partenze non si leggono.'} `), tasto('Riprova', 'Rilegge le partenze', () => rileggi(true)));
      return;
    }
    el.corpo.hidden = false;
    el.registro.hidden = false;
    disegna(r.gruppi);
    disegnaScartate(r.scartate);
    if (el.registro.open) await leggiRegistro();
  }

  const mostrata = () => !!document.querySelector('.mg-tab[data-tab="partenze"].mg-tab--active');
  el.cerca.addEventListener('input', filtra);
  el.registro.addEventListener('toggle', () => { if (el.registro.open) leggiRegistro(); });
  el.altri.addEventListener('click', () => leggiRegistro(true));
  document.addEventListener('mg-scheda', (e) => { if (e.detail && e.detail.tab === 'partenze') rileggi(true); });
  if (window.filo && window.filo.onBroadcast) {
    window.filo.onBroadcast((m) => {
      if (!m || !mostrata()) return;
      if (m.type === MSG.DEFAULT_MODELS_CHANGED) rileggi();
      else if (m.type === MSG.AUTH_CHANGED) rileggi(true);
    });
  }
  document.addEventListener('DOMContentLoaded', () => { if (mostrata()) rileggi(true); });
})();
