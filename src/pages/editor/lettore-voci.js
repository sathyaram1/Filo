// Un JSON come voci che si aprono e si chiudono nel lettore (#3493). Un valore si cambia al suo posto e tocca solo i suoi
// caratteri; il resto del file resta identico. Lettura e posizioni: src/shared/jsonConPosti.js.

(function (global) {
  'use strict';

  const ALTA = 26;
  const APERTE_DA_SOLE = 60;
  const semplice = (n) => n.tipo !== 'oggetto' && n.tipo !== 'elenco';

  global.SN_LETTORE_VOCI = function voci(host, d) {
    const LF = global.SN_LETTORE_FORME;
    const J = global.SN_JSON_POSTI;
    const scorre = document.createElement('div');
    scorre.className = 'lf-voci';
    scorre.tabIndex = 0;
    scorre.setAttribute('role', 'tree');
    const testa = document.createElement('div');
    const corpo = document.createElement('div');
    corpo.className = 'lf-v-corpo';
    scorre.append(testa, corpo);
    host.appendChild(scorre);

    let testo = '';
    let radice = null;
    let viste = [];          // { nodo, chiave, prof, via } in ordine
    let ora = -1;
    let trovata = '';
    let scoperta = '';
    // Le voci aperte o chiuse a mano, per percorso. Il resto segue la regola: aperto il primo livello, se è corto.
    const mano = new Map(Object.entries(d.scelte().voci || {}));

    // Il percorso come lo scriverebbe chi lo usa: a.b[2]["una chiave"].
    const via = (padre, chiave, inElenco) => (inElenco ? `${padre}[${chiave}]`
      : /^[A-Za-z_$][\w$]*$/.test(chiave) ? `${padre}${padre ? '.' : ''}${chiave}` : `${padre}[${JSON.stringify(chiave)}]`);
    const aperta = (v) => (mano.has(v.via) ? mano.get(v.via) : v.prof === 0 && (v.nodo.figli || []).length <= APERTE_DA_SOLE);

    function stendi() {
      viste = [];
      const entra = (nodo, prof, padre) => {
        const elencoQui = nodo.tipo === 'elenco';
        (nodo.figli || []).forEach((f, i) => {
          const v = { nodo: f.nodo, chiave: elencoQui ? String(i) : f.chiave, inElenco: elencoQui, prof, via: via(padre, elencoQui ? i : f.chiave, elencoQui) };
          viste.push(v);
          if (!semplice(f.nodo) && aperta(v)) entra(f.nodo, prof + 1, v.via);
        });
      };
      if (radice && semplice(radice)) viste.push({ nodo: radice, chiave: '', prof: 0, via: '' });
      else if (radice) entra(radice, 0, '');
      ora = Math.min(ora, viste.length - 1);
    }

    const valoreDi = (n) => (n.tipo === 'testo' ? (() => { try { return JSON.parse(testo.slice(n.da, n.a)); } catch (_) { return testo.slice(n.da + 1, n.a - 1); } })() : testo.slice(n.da, n.a));
    const quanti = (n) => { const q = (n.figli || []).length; return n.tipo === 'elenco' ? `${q} ${q === 1 ? 'elemento' : 'elementi'}` : `${q} ${q === 1 ? 'voce' : 'voci'}`; };

    const elenco = LF.elencoVirtuale({
      scorre, contenuto: corpo, alta: ALTA, quante: () => viste.length,
      riga(i) {
        const v = viste[i];
        const el = document.createElement('div');
        el.className = `lf-v-riga${i === ora ? ' lf-ora' : ''}${v.via === trovata ? ' lf-trovato' : ''}`;
        el.dataset.i = i;
        el.setAttribute('role', 'treeitem');
        el.setAttribute('aria-level', v.prof + 1);
        el.style.paddingLeft = `${20 + v.prof * 18}px`;
        const segno = d.segni().size && semplice(v.nodo) ? d.segni().get(d.vista().rigaDi(v.nodo.da)) : null;
        if (segno) { el.classList.add('lf-cambiata'); el.dataset.riga = d.vista().rigaDi(v.nodo.da); el.title = segno.detto; }
        const freccia = document.createElement('span');
        freccia.className = 'lf-v-freccia';
        if (!semplice(v.nodo)) { freccia.textContent = '›'; el.setAttribute('aria-expanded', String(aperta(v))); }
        const chiave = document.createElement('span');
        chiave.className = v.inElenco ? 'lf-v-indice' : 'lf-v-chiave';
        chiave.textContent = v.chiave;
        const val = document.createElement('span');
        val.className = `lf-v-valore lf-v-${v.nodo.tipo}`;
        if (semplice(v.nodo)) {
          const t = valoreDi(v.nodo);
          const coperto = v.via !== scoperta && d.segreti().some((x) => x.da < v.nodo.a && x.a > v.nodo.da);
          val.textContent = coperto ? '•'.repeat(Math.max(3, t.length)) : t === '' ? '""' : t.length > 600 ? `${t.slice(0, 600)}…` : t;
          if (coperto) { val.classList.add('lf-coperto'); val.title = 'Un clic la mostra'; } else if (t.length > 80) val.title = t.length > 2000 ? `${t.slice(0, 2000)}…` : t;
        } else val.textContent = quanti(v.nodo);
        el.append(freccia, chiave, val);
        return el;
      },
    });

    function tieni() {
      const o = {};
      let n = 0;
      for (const [k, v] of [...mano].slice(-400)) { o[k] = v; n++; }
      d.tieni({ voci: n ? o : undefined });
    }
    function apriChiudi(i, si = !aperta(viste[i])) {
      const v = viste[i];
      if (!v || semplice(v.nodo)) return;
      mano.set(v.via, si);
      tieni();
      stendi();
      elenco.disegna();
    }
    function tutte(si) {
      const entra = (nodo, prof, padre) => (nodo.figli || []).forEach((f, i) => {
        if (semplice(f.nodo)) return;
        const p = via(padre, nodo.tipo === 'elenco' ? i : f.chiave, nodo.tipo === 'elenco');
        mano.set(p, si);
        entra(f.nodo, prof + 1, p);
      });
      mano.clear();
      entra(radice, 0, '');
      tieni();
      stendi();
      elenco.disegna();
    }

    function modifica(i) {
      const v = viste[i];
      const el = corpo.querySelector(`.lf-v-riga[data-i="${i}"] .lf-v-valore`);
      if (!v || !el || !semplice(v.nodo)) return;
      LF.campo(el, valoreDi(v.nodo), (nuovo) => {
        if (nuovo !== null) d.cambia(v.nodo.da, v.nodo.a, J.scriviValore(nuovo, v.nodo.tipo));
        else elenco.disegna();
        scorre.focus({ preventScroll: true });
      }, { mono: true });
    }

    const diRiga = (e) => { const r = e.target.closest('.lf-v-riga'); return r ? Number(r.dataset.i) : -1; };
    corpo.addEventListener('click', (e) => {
      const i = diRiga(e);
      if (i < 0 || e.target.closest('input')) return;
      ora = i;
      if (e.target.closest('.lf-coperto')) { scoperta = viste[i].via; elenco.disegna(); return; }
      // Il secondo clic non ridisegna: il doppio clic si perderebbe su una riga che non c'è più.
      if (e.detail > 1) return;
      if (!semplice(viste[i].nodo)) apriChiudi(i);
      else elenco.disegna();
    });
    corpo.addEventListener('dblclick', (e) => { const i = diRiga(e); if (i >= 0) modifica(i); });
    corpo.addEventListener('contextmenu', (e) => {
      const i = diRiga(e);
      if (i < 0 || e.target.closest('input')) return;
      e.preventDefault();
      e.stopPropagation();
      ora = i;
      elenco.disegna();
      const v = viste[i];
      const s = d.segni().size && semplice(v.nodo) ? d.segni().get(d.vista().rigaDi(v.nodo.da)) : null;
      d.menu(e, [
        ['Copia il valore', () => d.copia(valoreDi(v.nodo))],
        ['Copia il percorso della voce', () => d.copia(v.via)],
        ...(semplice(v.nodo) ? [['Modifica il valore', () => modifica(i)]] : []),
        ...(s && s.rimetti ? [['Rimetti questa riga', s.rimetti]] : []),
        ['Espandi tutte le voci', () => tutte(true), 'show'],
        ['Comprimi tutte le voci', () => tutte(false), 'hide'],
      ]);
    });
    scorre.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
      const v = viste[ora];
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') ora = Math.max(0, Math.min(viste.length - 1, ora + (e.key === 'ArrowDown' ? 1 : -1)));
      else if (v && e.key === 'ArrowRight' && !semplice(v.nodo) && !aperta(v)) apriChiudi(ora, true);
      else if (v && e.key === 'ArrowLeft') {
        if (!semplice(v.nodo) && aperta(v)) apriChiudi(ora, false);
        else { let p = ora - 1; while (p >= 0 && viste[p].prof >= v.prof) p--; if (p >= 0) ora = p; }
      } else if (v && (e.key === 'Enter' || e.key === 'F2')) { e.preventDefault(); if (semplice(v.nodo)) modifica(ora); else apriChiudi(ora); return; } else return;
      e.preventDefault();
      elenco.mostra(ora);
    });

    function aggiorna() {
      const nuovo = d.testo();
      const r = J.leggi(nuovo, { largo: global.SN_FORME_FILE.jsonLargo(d.nome()) });
      if (!r.ok) return false;
      testo = nuovo;
      radice = r.radice;
      stendi();
      elenco.disegna();
      return true;
    }

    function apriFinoA(da) {
      let nodo = radice;
      let padre = '';
      while (nodo && nodo.figli) {
        let i = nodo.figli.findIndex((f) => f.nodo.a > da);
        if (i < 0) i = nodo.figli.length - 1;
        if (i < 0) break;
        const f = nodo.figli[i];
        padre = via(padre, nodo.tipo === 'elenco' ? i : f.chiave, nodo.tipo === 'elenco');
        if (semplice(f.nodo) || f.nodo.da > da) break;
        mano.set(padre, true);
        nodo = f.nodo;
      }
      stendi();
      return viste.findIndex((v) => v.via === padre);
    }

    if (!aggiorna()) { scorre.remove(); return null; }
    return {
      scorre,
      testa: (el) => testa.appendChild(el),
      aggiorna,
      riga: () => (scorre.scrollTop > 4 && viste.length ? d.vista().rigaDi(viste[Math.min(viste.length - 1, elenco.prima())].nodo.da) : 1),
      vaiARiga(n) {
        if (n <= 1) return;
        const da = d.vista().inizioRiga(n);
        let k = 0;
        viste.forEach((v, i) => { if (v.nodo.da <= da) k = i; });
        scorre.scrollTop = corpo.offsetTop + k * ALTA;
        elenco.disegna();
      },
      mostra(da) {
        const i = apriFinoA(da);
        if (i < 0) return;
        ora = i;
        trovata = viste[i].via;
        elenco.mostra(i);
      },
      via: () => elenco.via(),
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
