// L'ordine dall'uso del tasto destro (#2556): conti per (contesto, azione), quando si ricalcola e chi si scambia.
// Funzioni pure: conti e disposizione li scrive solo il main (services/layoutIcone.js).

(function (global) {
  'use strict';

  const D = () => global.SN_DISPOSIZIONE_ICONE;

  // Una differenza netta: almeno tanti usi in più, e almeno tante volte. Il minimo ferma chi è agli inizi (3 contro 0),
  // il rapporto chi usa tanto due azioni quasi uguali (105 contro 100): la mano impara le posizioni.
  const USI_IN_PIU = 5;
  const VOLTE = 1.5;
  const netta = (a, b) => a - b >= USI_IN_PIU && a >= b * VOLTE;

  // Oltre questo conto si dimezzano tutti quelli del contesto: un'abitudine nuova non aspetta di superare anni di usi.
  const CONTO_MASSIMO = 400;

  // Un'azione dell'elemento ha già il contesto nel suo id; un'icona della barra portata nel menu lo prende qui.
  function chiaveUso(contesto, id) {
    const d = D();
    if (d.AZIONI[id]) return d.AZIONI[id].contesto === contesto ? id : '';
    return d.noto(id) && Object.prototype.hasOwnProperty.call(d.CONTESTI, contesto) ? `${contesto}:@${id}` : '';
  }
  function chiaveValida(chiave) {
    const m = /^([a-z]+):(@?)([A-Za-z]+)$/.exec(String(chiave || ''));
    return !!m && chiaveUso(m[1], m[2] ? m[3] : `${m[1]}:${m[3]}`) === chiave;
  }

  // Lo stato salvato, o uno vuoto: { conti: { chiave: usi }, giorno: ultimo ricalcolo }.
  function statoDi(v) {
    const o = v && typeof v === 'object' ? v : {};
    const conti = {};
    for (const [k, n] of Object.entries(o.conti && typeof o.conti === 'object' ? o.conti : {})) {
      if (chiaveValida(k) && Number.isFinite(n) && n > 0) conti[k] = Math.floor(n);
    }
    return { conti, giorno: /^\d{4}-\d\d-\d\d$/.test(o.giorno) ? o.giorno : '' };
  }

  function conUso(stato, chiave) {
    const s = statoDi(stato);
    if (!chiaveValida(chiave)) return s;
    s.conti[chiave] = (s.conti[chiave] || 0) + 1;
    if (s.conti[chiave] > CONTO_MASSIMO) {
      const ctx = `${chiave.split(':')[0]}:`;
      for (const k of Object.keys(s.conti)) if (k.startsWith(ctx)) s.conti[k] = Math.floor(s.conti[k] / 2);
    }
    return s;
  }

  // Il giorno della persona, non quello di Greenwich.
  function giornoDi(quando = new Date()) {
    const due = (n) => String(n).padStart(2, '0');
    return `${quando.getFullYear()}-${due(quando.getMonth() + 1)}-${due(quando.getDate())}`;
  }
  const daRicalcolare = (stato, giorno) => statoDi(stato).giorno !== giorno;

  // La griglia e il «+» di un contesto come una fila sola: il primo posto è il più vicino al clic, il confine sta fermo.
  function conLaFila(layout, ctx, cambia) {
    const d = D();
    const fila = layout[d.zonaFila(ctx)];
    const tutta = cambia([...fila, ...layout[d.zonaAltro(ctx)]]);
    layout[d.zonaFila(ctx)] = tutta.slice(0, fila.length);
    layout[d.zonaAltro(ctx)] = tutta.slice(fila.length);
  }

  // Si scambiano a due a due, dalla più usata, finché nessuna sta dietro a una nettamente meno usata: chi non c'entra
  // resta dov'è. Una bloccata non si muove.
  function riordina(layout, stato) {
    const d = D();
    const out = d.migra(layout).layout;
    const { conti } = statoDi(stato);
    for (const ctx of Object.keys(d.CONTESTI)) {
      const usi = (id) => conti[chiaveUso(ctx, id)] || 0;
      conLaFila(out, ctx, (tutta) => {
        const libera = (id) => !d.bloccata(out, id);
        for (;;) {
          let scambio = null;
          tutta.forEach((id, j) => {
            if (!libera(id) || (scambio && usi(id) <= usi(tutta[scambio.j]))) return;
            const i = tutta.findIndex((x, k) => k < j && libera(x) && netta(usi(id), usi(x)));
            if (i >= 0) scambio = { i, j };
          });
          if (!scambio) return tutta;
          const { i, j } = scambio;
          [tutta[i], tutta[j]] = [tutta[j], tutta[i]];
        }
      });
    }
    return out;
  }

  // L'ordine fisso: le bloccate dove sono, le altre nell'ordine di partenza nei posti che restano.
  function diPartenza(layout) {
    const d = D();
    const out = d.migra(layout).layout;
    for (const ctx of Object.keys(d.CONTESTI)) {
      const serie = [...d.DEFAULT[d.zonaFila(ctx)], ...d.DEFAULT[d.zonaAltro(ctx)]];
      conLaFila(out, ctx, (tutta) => {
        const libere = tutta.filter((id) => !d.bloccata(out, id));
        // Un'icona della barra sbloccata qui dentro non ha un posto di partenza: resta in coda, nel suo ordine.
        const posto = (id) => (serie.includes(id) ? serie.indexOf(id) : serie.length + tutta.indexOf(id));
        const ordinate = [...libere].sort((a, b) => posto(a) - posto(b));
        return tutta.map((id) => (d.bloccata(out, id) ? id : ordinate.shift()));
      });
    }
    return out;
  }

  global.SN_ORDINE_ICONE = {
    USI_IN_PIU, VOLTE, CONTO_MASSIMO, netta, chiaveUso, chiaveValida, statoDi, conUso, giornoDi, daRicalcolare, riordina, diPartenza,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
