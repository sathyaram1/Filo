// CSV, TSV e le tabelle HTML che i siti danno col nome «.xls»: diventano il libro del lettore dei fogli. Le celle
// restano come sono scritte; numeri e date li riconosce foglioTipi.js guardando la colonna intera.

(function (global) {
  'use strict';

  const SEPARATORI = [';', ',', '\t', '|'];

  // Le prime righe divise con ogni separatore: vince quello che dà più colonne, uguali da una riga all'altra.
  function separatoreDi(testo) {
    const m = /^sep=(.)\r?\n/i.exec(testo);
    if (m) return { sep: m[1], da: m[0].length };
    const testa = testo.slice(0, 200000);
    let meglio = { sep: ',', voto: 0 };
    for (const sep of SEPARATORI) {
      const righe = [];
      dividi(testa, sep, 0, (r) => { if (r.some((c) => c)) righe.push(r.length); return righe.length < 60; });
      if (righe.length > 2 && testo.length > testa.length) righe.pop();
      const conta = new Map();
      for (const n of righe) if (n > 1) conta.set(n, (conta.get(n) || 0) + 1);
      let voto = 0;
      for (const [n, volte] of conta) voto = Math.max(voto, (volte / righe.length) * (1 + Math.min(n, 12) / 12));
      if (voto > meglio.voto + 0.001) meglio = { sep, voto };
    }
    return { sep: meglio.sep, da: 0 };
  }

  // `riga(celle)` false ferma. Le virgolette valgono solo a inizio cella; una mai chiusa è un carattere come gli altri,
  // altrimenti si mangerebbe il resto del file.
  function dividi(t, sep, da, riga) {
    const fine = t.length;
    let p = da;
    let celle = [];
    while (p < fine) {
      let testo;
      if (t[p] === '"') {
        let q = p + 1;
        let chiusa = -1;
        for (;;) {
          const v = t.indexOf('"', q);
          if (v < 0) break;
          if (t[v + 1] === '"') { q = v + 2; continue; }
          chiusa = v;
          break;
        }
        if (chiusa >= 0) {
          testo = t.slice(p + 1, chiusa).replace(/""/g, '"');
          p = chiusa + 1;
        }
      }
      let q = p;
      while (q < fine) { const c = t[q]; if (c === sep || c === '\n' || c === '\r') break; q++; }
      testo = testo === undefined ? t.slice(p, q) : testo + t.slice(p, q);
      celle.push(testo);
      p = q;
      if (p >= fine) break;
      if (t[p] === sep) { p++; if (p >= fine) celle.push(''); continue; }
      p += t[p] === '\r' && t[p + 1] === '\n' ? 2 : 1;
      if (riga(celle) === false) return;
      celle = [];
    }
    if (celle.length) riga(celle);
  }

  function aggiungi(f, celle) {
    let n = celle.length;
    while (n > 0 && !celle[n - 1].trim()) n--;
    const i = f.righe.length;
    f.righe.length = i + 1;
    if (!n) return;
    const v = [];
    for (let c = 0; c < n; c++) if (celle[c].trim()) v[c] = celle[c].trim();
    f.righe[i] = { v, s: null };
    if (n > f.colonne) f.colonne = n;
  }

  const pausa = () => new Promise((ok) => { setTimeout(ok, 0); });

  async function daCsv(testo, nome, avanza = () => {}) {
    const t = testo.charCodeAt(0) === 0xfeff ? testo.slice(1) : testo;
    const f = global.SN_FOGLIO_LETTURA.foglioVuoto(nome);
    const { sep, da } = separatoreDi(t);
    dividi(t, sep, da, (r) => { aggiungi(f, r); if (f.righe.length % 20000 === 0) avanza(f.righe.length); });
    await pausa();
    // Il separatore dice come sono scritti i decimali quando la colonna da sola non basta: «1.234» fra punti e virgola.
    return { fogli: [f], stili: [{ nf: 'General' }], dal1904: false, decimale: sep === ';' ? ',' : sep === ',' ? '.' : '' };
  }

  function daHtml(testo, nome) {
    const { scioglie, attr } = global.SN_FOGLIO_ZIP;
    const fogli = [];
    const pulito = testo.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
    for (const tab of pulito.match(/<table\b[\s\S]*?<\/table>/gi) || []) {
      const f = global.SN_FOGLIO_LETTURA.foglioVuoto(fogli.length ? `${nome} ${fogli.length + 1}` : nome);
      const righe = tab.match(/<tr\b[\s\S]*?(?=<tr\b|<\/tr>|<\/table>)/gi) || [];
      // Quante caselle prende una cella, anche scritto senza virgolette. Zero vuol dire «fino in fondo».
      const quante = (attributi, nome, max) => {
        const m = new RegExp(`(?:^|\\s)${nome}\\s*=\\s*["']?\\s*(\\d+)`, 'i').exec(attributi);
        return !m ? 1 : Math.max(1, Math.min(max, Number(m[1]) || (nome === 'rowspan' ? max : 1)));
      };
      // Fino a che riga ogni colonna è occupata da una cella unita che comincia più su: le celle dopo saltano quel posto.
      const occupata = [];
      righe.forEach((tr, r) => {
        const celle = [];
        const salta = () => { while (occupata[celle.length] >= r) celle.push(''); };
        const re = /<t[dh]\b([^>]*)>([\s\S]*?)(?=<t[dh]\b|<\/t[dh]>|<\/tr>|$)/gi;
        for (let m = re.exec(tr); m; m = re.exec(tr)) {
          salta();
          const attributi = m[1].toLowerCase();
          const largo = quante(attributi, 'colspan', 256);
          // Zero vuol dire «fino in fondo alla tabella».
          const alto = Number(attr(attributi, 'rowspan')) === 0 && /\browspan\b/.test(attributi) ? righe.length - r : quante(attributi, 'rowspan', righe.length - r);
          const c = celle.length;
          if (largo > 1 || alto > 1) f.unioni.push([r, c, r + alto - 1, c + largo - 1]);
          celle.push(scioglie(m[2].replace(/<br\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, '')).replace(/\u00a0/g, ' ').replace(/[ \t\r]*\n\s*/g, '\n').trim());
          for (let k = 1; k < largo; k++) celle.push('');
          if (alto > 1) for (let k = c; k < c + largo; k++) occupata[k] = r + alto - 1;
        }
        aggiungi(f, celle);
      });
      if (f.colonne) fogli.push(f);
    }
    return fogli.length ? { fogli, stili: [{ nf: 'General' }], dal1904: false, decimale: '' } : null;
  }

  global.SN_FOGLIO_TESTO = Object.freeze({ daCsv, daHtml, separatoreDi });
})(typeof globalThis !== 'undefined' ? globalThis : self);
