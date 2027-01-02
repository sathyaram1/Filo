// Come si disegna ciò che conta un'app di Gestione (#4302): il numero nella cella, i grafici, il risultato di un'app scritta
// da Filo. Ogni testo entra come testo: dentro può esserci quello di un feedback. Prove: tests/manage-griglia.spec.mjs.

(function () {
  'use strict';

  // In un grafico aperto i nomi stanno sotto ogni barra solo finché ci stanno; oltre, il primo e l'ultimo.
  const NOMI_SOTTO = 12;
  const NUMERO = /^[-−]?[\d.,]+\s?[%$€]?$/;
  const SVG ='http://www.w3.org/2000/svg';

  function nodo(tag, classe, testo) {
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    if (testo !== undefined && testo !== null) n.textContent = testo;
    if (tag === 'button') n.type = 'button';
    return n;
  }
  const cifra = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('it-IT', { maximumFractionDigits: 2, useGrouping: 'always' }));
  const conUnita = (v, unita) => (v === null || v === undefined || !unita ? cifra(v) : `${cifra(v)}${unita === '%' ? '' : ' '}${unita}`);
  const giornoOra = (t) => new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const ora = (t) => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  /** «10:42» se è di oggi, «2 gen, 10:42» altrimenti. */
  const quando = (t) => (new Date(t).toDateString() === new Date().toDateString() ? ora(t) : giornoOra(t));

  const quandoBreve = (t) => (new Date(t).toDateString() === new Date().toDateString() ? ora(t) : new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }));

  // Un numero lungo sta nella cella rimpicciolendo, mai tagliato.
  const taglia = (testo) => (testo.length <= 4 ? 'g' : testo.length <= 7 ? 'm' : 'p');

  /** Il numero e il nome di un'app, per una cella. */
  function cella({ numero, nome, icona = '', urgente = false, arrivi = false, grande = false, vuoto = '' }) {
    const c = nodo('span', `ga-cella${grande ? ' ga-cella--grande' : ''}`);
    if (grande) c.append(nodo('span', 'ga-nome', nome));
    if (vuoto) c.append(nodo('span', 'ga-vuoto', vuoto));
    else if (numero) {
      const n = nodo('span', `ga-numero${urgente ? ' ga-numero--urgente' : ''}`, numero);
      n.dataset.taglia = taglia(numero);
      c.append(n);
    } else if (icona) {
      const i = nodo('span', 'ga-icona');
      i.innerHTML = icona;
      c.append(i);
    }
    if (!grande) c.append(nodo('span', 'ga-nome', nome));
    if (arrivi) c.append(nodo('span', 'ga-arrivi'));
    return c;
  }

  const detto = (v, unita) => `${v.nome}: ${v.valore === null ? 'non si sa' : conUnita(v.valore, unita)}${v.parziale ? ', ancora in corso' : ''}`;
  const massimo = (voci) => Math.max(1, ...voci.map((v) => v.valore || 0));

  // alClic(voce): ogni barra con dei feedback dietro si apre. Senza, il grafico è solo da guardare.
  function colonne(voci, { alClic = null, unita = '', linea = false, piccolo = false }) {
    const max = massimo(voci);
    const g = nodo('div', `ga-barre${piccolo ? ' ga-barre--piccole' : ''}${linea ? ' ga-barre--linea' : ''}`);
    for (const v of voci) {
      const apre = !!(alClic && v.valore && (v.ids || []).length);
      const c = nodo(apre ? 'button' : 'span', 'ga-barra');
      if (!piccolo) c.title = detto(v, unita);
      if (apre) { c.setAttribute('aria-label', c.title); c.addEventListener('click', () => alClic(v)); }
      if (v.valore !== null) {
        const b = nodo('span', `ga-pieno${v.parziale ? ' ga-pieno--parziale' : ''}${v.valore ? '' : ' ga-pieno--zero'}`);
        b.style.height = `${Math.max(0, v.valore) / max * 100}%`;
        c.append(b);
      }
      g.append(c);
    }
    if (linea) g.prepend(tracciato(voci, max));
    return g;
  }
  // Un valore che non si conosce interrompe la linea invece di scendere a zero.
  function tracciato(voci, max) {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 100 100');
    s.setAttribute('preserveAspectRatio', 'none');
    s.setAttribute('aria-hidden', 'true');
    let punti = [];
    const chiudi = () => {
      if (punti.length) {
        const p = document.createElementNS(SVG, 'polyline');
        p.setAttribute('points', punti.join(' '));
        s.append(p);
      }
      punti = [];
    };
    voci.forEach((v, i) => {
      if (v.valore === null) { chiudi(); return; }
      punti.push([(i + 0.5) / voci.length, 1 - Math.max(0, v.valore) / max].map((x) => Math.round(x * 10000) / 100).join(','));
    });
    chiudi();
    return s;
  }

  /** Il grafico grande, col valore più alto e i nomi dei periodi. */
  function grafico(voci, o = {}) {
    const f = nodo('div', 'ga-grafico');
    if (!voci.length) { f.append(nodo('p', 'ga-nota', 'Non c’è ancora niente da mostrare.')); return f; }
    f.append(nodo('span', 'ga-tetto', conUnita(massimo(voci), o.unita)), colonne(voci, o));
    const asse = nodo('div', 'ga-asse');
    const tutti = voci.length <= NOMI_SOTTO;
    asse.classList.toggle('ga-asse--tutti', tutti);
    for (const v of tutti ? voci : [voci[0], voci[voci.length - 1]]) { const n = nodo('span', '', v.nome); n.title = v.nome; asse.append(n); }
    f.append(asse);
    return f;
  }
  /** Le quote: una riga per voce, la più grande in cima solo se l'app le dà così. */
  function quote(voci, { alClic = null, quante = voci.length, piccolo = false } = {}) {
    const tot = voci.reduce((s, v) => s + (v.valore || 0), 0);
    const q = nodo('div', `ga-quote${piccolo ? ' ga-quote--piccole' : ''}`);
    for (const v of voci.slice(0, quante)) {
      const perc = tot && v.valore !== null ? Math.round(v.valore / tot * 100) : null;
      const apre = !!(alClic && (v.ids || []).length);
      const r = nodo(apre ? 'button' : 'div', 'ga-quota');
      if (!piccolo) r.title = `${v.nome}: ${cifra(v.valore)} su ${cifra(tot)}`;
      if (apre) r.addEventListener('click', () => alClic(v));
      const barra = nodo('span', 'ga-quota-barra');
      barra.style.setProperty('--ga-quota', `${perc || 0}%`);
      r.append(nodo('span', 'ga-quota-nome', v.nome), ...(piccolo ? [] : [barra]), nodo('span', 'ga-quota-valore', perc === null ? '—' : `${perc}%`));
      q.append(r);
    }
    return q;
  }

  function tabella(t, { alClic = null, quante = t.righe.length } = {}) {
    const tab = nodo('table', 'ga-tabella');
    const testa = nodo('tr');
    for (const c of t.colonne) testa.append(nodo('th', '', c));
    const corpo = nodo('tbody');
    for (const r of t.righe.slice(0, quante)) {
      const tr = nodo('tr');
      r.celle.forEach((c, i) => {
        const td = nodo('td', NUMERO.test(c) ? 'ga-tabella-numero' : '');
        if (!i && alClic && (r.ids || []).length) {
          const b = nodo('button', 'ga-legame', c);
          b.addEventListener('click', () => alClic({ nome: r.celle[0], ids: r.ids }));
          td.append(b);
        } else td.textContent = c;
        tr.append(td);
      });
      corpo.append(tr);
    }
    const thead = nodo('thead');
    thead.append(testa);
    tab.append(thead, corpo);
    return tab;
  }

  /** Il risultato di un'app scritta da Filo, per intero. `apri({ nome, ids })` mostra i feedback dietro un numero. */
  function risultato(r, { apri, righe }) {
    const out = [];
    if (r.numero) {
      const testo = conUnita(r.numero.valore, r.numero.unita);
      const b = nodo(r.numero.ids.length ? 'button' : 'span', 'ga-gigante', testo);
      if (r.numero.ids.length) b.addEventListener('click', () => apri({ nome: testo, ids: r.numero.ids }));
      out.push(b);
    }
    if (r.grafico) out.push(r.grafico.tipo === 'quote' ? quote(r.grafico.voci, { alClic: apri }) : grafico(r.grafico.voci, { alClic: apri, linea: r.grafico.tipo === 'linea' }));
    if (r.tabella) out.push(tabella(r.tabella, { alClic: apri }));
    if (r.elenco) out.push(righe(r.elenco));
    if (r.nota) out.push(nodo('p', 'ga-nota', r.nota));
    return out;
  }

  /** Lo stesso risultato dentro una cella della griglia. */
  function inPiccolo(r, o) {
    const c = disegnoPiccolo(r, o);
    if (o.vecchio) { c.classList.add('ga-cella--vecchia'); c.append(nodo('span', 'ga-vecchio', o.vecchio)); }
    return c;
  }
  function disegnoPiccolo(r, { nome, misura, icona }) {
    const [w, h] = misura.split('x').map(Number);
    const numero = r && r.numero ? conUnita(r.numero.valore, r.numero.unita) : !r && !icona ? '—' : '';
    const voci = (r && r.grafico && r.grafico.voci) || [];
    if (w * h === 1) {
      if (!numero && voci.length && r.grafico.tipo !== 'quote') return conGrafico(nome, colonne(voci.slice(-7), { piccolo: true, linea: r.grafico.tipo === 'linea' }));
      if (!numero && voci.length) {
        const tot = voci.reduce((s, v) => s + (v.valore || 0), 0);
        const prima = voci.slice().sort((a, b) => (b.valore || 0) - (a.valore || 0))[0];
        return cella({ numero: tot ? `${Math.round(prima.valore / tot * 100)}%` : '—', nome: prima.nome || nome });
      }
      if (!numero && r && r.elenco) return cella({ numero: cifra(r.elenco.length), nome });
      return cella({ numero, nome, icona });
    }
    const spazio = h === 1 ? 2 : 6;
    let dentro = null;
    if (voci.length) dentro = r.grafico.tipo === 'quote' ? quote(voci, { quante: spazio, piccolo: h === 1 }) : colonne(voci, { piccolo: true, linea: r.grafico.tipo === 'linea' });
    else if (r && r.tabella && h > 1) dentro = tabella(r.tabella, { quante: 4 });
    else if (!numero && r && r.elenco) return cella({ numero: cifra(r.elenco.length), nome, grande: true });
    if (!dentro) return cella({ numero, nome, icona, grande: true });
    return conGrafico(nome, dentro, numero);
  }
  function conGrafico(nome, g, numero = '') {
    const c = nodo('span', 'ga-cella ga-cella--grafico');
    const testa = nodo('span', 'ga-testa');
    testa.append(nodo('span', 'ga-nome', nome));
    if (numero) testa.append(nodo('span', 'ga-testa-numero', numero));
    c.append(testa, g);
    return c;
  }

  window.SN_MANAGE_APP_DISEGNI = { nodo, cella, cifra, conUnita, quando, quandoBreve, colonne, grafico, risultato, inPiccolo, conGrafico };
})();
