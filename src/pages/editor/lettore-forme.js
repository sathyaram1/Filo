// Le forme in cui si legge un file nel lettore (#3493): qui il Markdown impaginato e l'elenco virtuale che usano la
// tabella (lettore-tabella.js) e le voci di un JSON (lettore-voci.js). Il testo del file resta quello della vista: una
// forma lo disegna, e per cambiarlo passa da `cambia`, che si annulla come una battuta.

(function (global) {
  'use strict';

  // Righe tutte alte uguali, disegnate solo in vista. `riga(i)` → elemento.
  function elencoVirtuale({ scorre, contenuto, alta, quante, riga, sopra = () => 0 }) {
    let atteso = 0;
    function disegna() {
      atteso = 0;
      const n = quante();
      contenuto.style.height = `${n * alta}px`;
      const su = scorre.scrollTop - contenuto.offsetTop;
      const primo = Math.max(0, Math.floor(su / alta) - 10);
      const ultimo = Math.min(n, Math.ceil((su + scorre.clientHeight) / alta) + 10);
      const pezzi = document.createDocumentFragment();
      for (let i = primo; i < ultimo; i++) {
        const el = riga(i);
        el.style.transform = `translateY(${i * alta}px)`;
        pezzi.appendChild(el);
      }
      const campo = contenuto.querySelector('input');
      if (campo && document.activeElement === campo) return;
      contenuto.replaceChildren(pezzi);
    }
    const pianifica = () => { if (!atteso) atteso = requestAnimationFrame(disegna); };
    scorre.addEventListener('scroll', pianifica, { passive: true });
    let ro = null;
    try { ro = new ResizeObserver(pianifica); ro.observe(scorre); } catch (_) {}
    return {
      disegna, pianifica,
      mostra(i) {
        const y = contenuto.offsetTop + i * alta;
        if (y < scorre.scrollTop + sopra() || y + alta > scorre.scrollTop + scorre.clientHeight) scorre.scrollTop = Math.max(0, y - scorre.clientHeight / 3);
        disegna();
      },
      prima: () => Math.max(0, Math.floor((scorre.scrollTop - contenuto.offsetTop) / alta)),
      via: () => { cancelAnimationFrame(atteso); if (ro) ro.disconnect(); scorre.removeEventListener('scroll', pianifica); },
    };
  }

  // Il campo con cui si cambia un valore al suo posto. Invio e uscire tengono, Esc lascia com'era.
  function campo(posto, valore, suFine, { mono = false } = {}) {
    const i = document.createElement('input');
    i.type = 'text';
    i.className = `lf-campo${mono ? ' lf-mono' : ''}`;
    i.value = valore;
    i.spellcheck = false;
    i.setAttribute('aria-label', 'Valore');
    posto.replaceChildren(i);
    let finito = false;
    const fine = (tieni) => { if (finito) return; finito = true; const v = i.value; i.remove(); suFine(tieni && v !== valore ? v : null); };
    i.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); fine(true); } else if (e.key === 'Escape') { e.preventDefault(); fine(false); }
    });
    i.addEventListener('blur', () => fine(true));
    i.focus();
    i.select();
    return i;
  }

  function markdown(host, d) {
    const MD = global.SN_MARKDOWN_FILE;
    const scorre = document.createElement('div');
    scorre.className = 'lf-pagina';
    const testa = document.createElement('div');
    const foglio = document.createElement('article');
    foglio.className = 'lf-md';
    scorre.append(testa, foglio);
    host.appendChild(scorre);
    const conRiga = () => [...foglio.querySelectorAll('[data-r]')];
    // Le password sono coperte anche qui: un segno al loro posto prima di impaginare, e dopo i puntini, che un clic scopre.
    // Dentro un tag il valore torna vero (un indirizzo deve portare dove portava), tranne nel nome che si legge all'hover.
    let coperti = [];
    function impaginato() {
      const t = d.testo();
      let scritto = '';
      let da = 0;
      coperti = d.segreti().map((s) => t.slice(s.da, s.a));
      d.segreti().forEach((s, k) => { scritto += `${t.slice(da, s.da)}\uE000${k}\uE001`; da = s.a; });
      const html = MD.render(scritto + t.slice(da));
      if (!coperti.length) return html;
      const sicuro = (k) => coperti[k].replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
      return html.replace(/<[^>]*>|\uE000(\d+)\uE001/g, (m, k) => (k !== undefined
        ? `<span class="lf-coperto" data-coperto="${k}" title="Un clic la mostra">•••</span>`
        : m.replace(/ title="[^"]*"/, (x) => x.replace(/\uE000\d+\uE001/g, '•••')).replace(/\uE000(\d+)\uE001/g, (_m, n) => sicuro(Number(n)))));
    }
    function aggiorna() {
      const y = scorre.scrollTop;
      foglio.innerHTML = impaginato();
      const segni = d.segni();
      if (segni.size) {
        for (const el of conRiga()) {
          const s = segni.get(Number(el.dataset.r));
          if (s) { el.classList.add('lf-cambiata'); el.dataset.riga = el.dataset.r; el.title = s.detto; }
        }
      }
      scorre.scrollTop = y;
    }
    const diRiga = (n) => {
      let meglio = null;
      for (const el of conRiga()) { if (Number(el.dataset.r) > n) break; meglio = el; }
      return meglio;
    };
    const linkDi = (e) => e.target.closest('a[data-vicino], a[data-ancora]');
    function segui(a) {
      if (a.dataset.vicino) { d.apriVicino(a.dataset.vicino); return; }
      const el = [...foglio.querySelectorAll('[data-id]')].find((x) => x.dataset.id === a.dataset.ancora);
      if (el) el.scrollIntoView({ block: 'start' });
    }
    foglio.addEventListener('auxclick', (e) => { const a = e.button === 1 && linkDi(e); if (a) { e.preventDefault(); segui(a); } });
    foglio.addEventListener('keydown', (e) => { const a = e.key === 'Enter' && linkDi(e); if (a) { e.preventDefault(); segui(a); } });
    foglio.addEventListener('contextmenu', (e) => {
      const a = linkDi(e);
      if (!a) return;
      e.preventDefault();
      e.stopPropagation();
      const f = a.dataset.vicino;
      d.menu(e, [
        [f ? `Apri «${f}»` : 'Vai alla sezione', () => segui(a)],
        [f ? 'Copia il nome del file' : 'Copia il nome della sezione', () => d.copia(f || a.dataset.ancora)],
      ]);
    });
    foglio.addEventListener('click', (e) => {
      const s = e.target.closest('.lf-coperto');
      if (s) { e.preventDefault(); s.replaceWith(coperti[Number(s.dataset.coperto)]); return; }
      const a = linkDi(e);
      if (a) { segui(a); return; }
      const c = e.target.closest('input[data-spunta]');
      if (c) {
        const p = MD.spunta(d.testo(), Number(c.dataset.spunta), c.checked);
        if (p) d.cambia(p.da, p.a, p.con);
      }
    });
    aggiorna();
    return {
      scorre,
      testa: (el) => testa.appendChild(el),
      aggiorna,
      riga() {
        const su = scorre.getBoundingClientRect().top;
        const el = conRiga().find((x) => x.getBoundingClientRect().bottom > su + 4);
        return el && scorre.scrollTop > 4 ? Number(el.dataset.r) : 1;
      },
      vaiARiga(n) { const el = n > 1 && diRiga(n); if (el) el.scrollIntoView({ block: 'start' }); else scorre.scrollTop = 0; },
      mostra(da) {
        const el = diRiga(d.vista().rigaDi(da));
        if (!el) return;
        el.scrollIntoView({ block: 'center' });
        for (const x of foglio.querySelectorAll('.lf-trovato')) x.classList.remove('lf-trovato');
        el.classList.add('lf-trovato');
      },
      via() {},
    };
  }

  // `d`: { testo(), vista(), nome(), segni(), segreti(), scelte(), tieni(s), cambia(da, a, con), apriVicino(rel), menu(e, voci, spiegazione),
  //        copia(testo, html?), avviso, suScorri() }. Le forme rendono: { scorre, testa(el), aggiorna(), riga(), vaiARiga(n), mostra(da, a), via() }.
  const NOMI = Object.freeze({ markdown: 'Pagina', tabella: 'Tabella', voci: 'Voci' });
  function crea(tipo, host, d) {
    host.replaceChildren();
    const fa = tipo === 'markdown' ? markdown : tipo === 'tabella' ? global.SN_LETTORE_TABELLA : tipo === 'voci' ? global.SN_LETTORE_VOCI : null;
    const f = fa ? fa(host, d) : null;
    if (f) f.scorre.addEventListener('scroll', () => d.suScorri(), { passive: true });
    return f;
  }

  global.SN_LETTORE_FORME = Object.freeze({ crea, NOMI, elencoVirtuale, campo });
})(typeof globalThis !== 'undefined' ? globalThis : this);
