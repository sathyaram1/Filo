// Cercare nel documento e saltare ai capitoli, con «Torna dov'eri». Cerca nel testo com'è adesso, senza badare a
// maiuscole e accenti; ciò che trova si accende con gli Highlight, che non toccano il foglio.

(function (global) {
  'use strict';

  function crea(D) {
    const { doc, foglio, storia, scrittura, campi, tavolo, icona } = D;
    const M = doc.modifica;
    let trovati = [];
    let qui = -1;
    let interi = false;
    let da = null;

    const box = document.createElement('section');
    box.className = 'dc-cerca';
    box.hidden = true;
    box.setAttribute('aria-label', 'Cerca e capitoli');
    box.innerHTML = `
      <div class="dc-cerca-riga"><input type="text" class="dc-cerca-campo" placeholder="Cerca nel documento" aria-label="Cerca nel documento" spellcheck="false" />
        <span class="dc-conta" aria-live="polite"></span></div>
      <div class="dc-cerca-riga dc-cerca-con" hidden><input type="text" class="dc-con-campo" placeholder="Sostituisci con" aria-label="Sostituisci con" />
        <button type="button" class="dc-tasto dc-con-uno">Uno</button><button type="button" class="dc-tasto dc-con-tutti">Tutti</button></div>
      <button type="button" class="dc-capitolo dc-torna" hidden>Torna dov'eri</button>
      <div class="dc-capitoli"></div>`;
    const campo = box.querySelector('.dc-cerca-campo');
    const conta = box.querySelector('.dc-conta');
    const rigaCon = box.querySelector('.dc-cerca-con');
    const con = box.querySelector('.dc-con-campo');
    const torna = box.querySelector('.dc-torna');
    const lista = box.querySelector('.dc-capitoli');
    const minuto = (ic, nome, fa) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'dc-minuto'; b.innerHTML = icona(ic); b.title = nome; b.setAttribute('aria-label', nome); b.addEventListener('click', fa); return b; };
    const chiudiTasto = minuto('close', 'Chiudi', () => chiudi());
    campo.parentElement.append(chiudiTasto);
    document.body.append(box);

    // ── cercare ───────────────────────────────────────────────────────────
    // Una lettera resta una lettera: così le posizioni trovate valgono nel testo vero.
    const piano = (s) => [...s].map((c) => { const p = c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); return p.length === c.length ? p : c.toLowerCase().length === c.length ? c.toLowerCase() : c; }).join('');
    const lettera = /[\p{L}\p{N}]/u;
    function cerca({ resta = false } = {}) {
      const q = piano(campo.value);
      trovati = [];
      if (q.trim()) {
        for (const P of doc.paragrafi()) {
          const t = piano(M.testo(P));
          for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) {
            if (interi && (lettera.test(t[i - 1] || '') || lettera.test(t[i + q.length] || ''))) continue;
            trovati.push({ P, a: i, b: i + q.length });
          }
        }
      }
      if (!resta) qui = trovati.length ? primaDaQui() : -1;
      qui = Math.min(qui, trovati.length - 1);
      accendi();
    }
    // La prima da dove si sta guardando in giù: cercare non riporta all'inizio del documento.
    function primaDaQui() {
      const t = tavolo.getBoundingClientRect().top;
      const i = trovati.findIndex(({ P }) => { const e = foglio.elDi(P); return e && e.getBoundingClientRect().bottom > t; });
      return Math.max(0, i);
    }
    function tratto({ P, a, b }) {
      const x = scrittura.puntoDi({ P, a });
      const y = scrittura.puntoDi({ P, a: b });
      if (!x || !y) return null;
      const r = document.createRange();
      try { r.setStart(...x); r.setEnd(...y); } catch (_) { return null; }
      return r;
    }
    function accendi() {
      const H = global.CSS && CSS.highlights;
      if (H) {
        H.set('dc-trovati', new Highlight(...trovati.filter((_t, i) => i !== qui).map(tratto).filter(Boolean)));
        const r = trovati[qui] && tratto(trovati[qui]);
        if (r) H.set('dc-qui', new Highlight(r)); else H.delete('dc-qui');
      }
      conta.textContent = !campo.value.trim() ? '' : trovati.length ? `${qui + 1} di ${trovati.length}` : 'nessuno';
    }
    function vai(passo) {
      if (!trovati.length) return;
      partenza();
      qui = (qui + passo + trovati.length) % trovati.length;
      accendi();
      D.vaiA(trovati[qui].P, trovati[qui].a, { cursore: false });
    }
    let attesa = 0;
    campo.addEventListener('input', () => { clearTimeout(attesa); attesa = setTimeout(() => { cerca(); if (trovati.length) { partenza(); D.vaiA(trovati[qui].P, trovati[qui].a, { cursore: false }); } }, 90); });
    campo.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); vai(e.shiftKey ? -1 : 1); } else if (e.key === 'ArrowDown') { e.preventDefault(); vai(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); vai(-1); }
    });
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); chiudi(); } });
    con.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); sostituisci(false); } });

    // ── sostituire ────────────────────────────────────────────────────────
    function sostituisci(tutti) {
      const l = tutti ? trovati : trovati[qui] ? [trovati[qui]] : [];
      if (!l.length) return;
      const v = con.value;
      const Ps = [...new Set(l.map((t) => t.P))];
      storia.gesto(Ps, () => {
        for (const P of Ps) {
          for (const t of l.filter((x) => x.P === P).reverse()) M.sostituisci(P, t.a, t.b, v);
        }
        scrittura.fuori(Ps);
      }, { cursore: scrittura.ricorda({ P: l[0].P, a: l[0].a }) });
      const n = l.length;
      cerca({ resta: true });
      if (tutti) D.avviso(n === 1 ? 'Sostituito in un punto.' : `Sostituito in ${n} punti.`, { azione: 'Annulla', fa: () => { scrittura.annulla(); cerca({ resta: true }); } });
      else if (trovati[qui]) D.vaiA(trovati[qui].P, trovati[qui].a, { cursore: false });
    }
    box.querySelector('.dc-con-uno').addEventListener('click', () => sostituisci(false));
    box.querySelector('.dc-con-tutti').addEventListener('click', () => sostituisci(true));

    // ── capitoli ──────────────────────────────────────────────────────────
    function capitoli() {
      const l = doc.paragrafi().map((P) => ({ P, livello: doc.bloccoDi(P).livello, testo: M.testo(P).replace(/[\s\uFFFC]+/g, ' ').trim() })).filter((c) => c.livello != null && c.testo && !campi.campiDi(c.P).length);
      const cima = Math.min(...l.map((c) => c.livello));
      lista.replaceChildren(...l.map((c) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'dc-capitolo';
        b.style.paddingLeft = `${8 + (c.livello - cima) * 14}px`;
        const m = foglio.elDi(c.P);
        b.textContent = `${m && m.dataset.marca ? `${m.dataset.marca} ` : ''}${c.testo}`;
        b.title = b.textContent;
        b._P = c.P;
        b.addEventListener('click', () => { partenza(); D.vaiA(c.P, 0, { cursore: false, lampo: true }); });
        return b;
      }));
      segnaQui();
    }
    function segnaQui() {
      if (box.hidden) return;
      const t = tavolo.getBoundingClientRect().top + 120;
      let ora = null;
      for (const b of lista.children) { const e = foglio.elDi(b._P); if (e && e.getBoundingClientRect().top <= t) ora = b; b.classList.remove('qui'); }
      if (ora) ora.classList.add('qui');
    }
    tavolo.addEventListener('scroll', () => requestAnimationFrame(segnaQui), { passive: true });

    // Da dove si è partiti prima di saltare: resta finché ci si torna.
    function partenza() { if (da == null) { da = tavolo.scrollTop; torna.hidden = false; } }
    torna.addEventListener('click', () => { if (da != null) tavolo.scrollTop = da; da = null; torna.hidden = true; });

    function apri({ sost = false, testo = '' } = {}) {
      const s = scrittura.selezione();
      const t = testo ? testo.slice(0, 79) : s && !s.vuota && s.A.P === s.B.P ? M.testo(s.A.P).slice(s.A.a, s.B.a) : '';
      box.hidden = false;
      if (sost) rigaCon.hidden = false;
      if (t && t.length < 80) campo.value = t;
      capitoli();
      cerca();
      campo.focus();
      campo.select();
      D.colonna.aggiorna();
    }
    function chiudi() {
      box.hidden = true;
      da = null;
      torna.hidden = true;
      if (global.CSS && CSS.highlights) { CSS.highlights.delete('dc-trovati'); CSS.highlights.delete('dc-qui'); }
      tavolo.focus({ preventScroll: true });
      D.colonna.aggiorna();
    }
    D.segui.push(() => { if (!box.hidden) { capitoli(); cerca({ resta: true }); } });

    const voci = () => [
      { label: 'Sostituisci', icona: 'replace', onClick: () => apri({ sost: true }) },
      { label: interi ? 'Anche parti di parola' : 'Solo parole intere', icona: interi ? 'check' : 'typeText', onClick: () => { interi = !interi; if (box.hidden) apri(); else cerca(); } },
    ];
    box.addEventListener('contextmenu', (e) => { if (e.target.closest('input')) return; e.preventDefault(); global.SN_MENU_ICONS.apriVoci({ x: e.clientX, y: e.clientY, voci: voci(), oggetto: 'Cerca' }); });
    return { apri, chiudi, alterna: () => (box.hidden ? apri() : chiudi()), aperta: () => !box.hidden, partenza, voci };
  }

  global.SN_DOC_CERCA = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
