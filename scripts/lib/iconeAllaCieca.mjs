// Le regole pure della prova alla cieca delle icone (scripts/prova-icone-alla-cieca.mjs): argomenti, nomi attesi, menu,
// tavole da fotografare, testi per il modello e lettura delle risposte, stima del costo, elenco finale. Niente processi
// né rete qui. Regole del disegno: src/styles/ICONS.md. Prove: tests/unit/iconeAllaCieca.test.mjs.

export const MODELLO_PREDEFINITO = 'haiku';
export const PARALLELI = 6;
// Le quattro rese di ogni icona del primo giro: piccola e grande, su fondo scuro e chiaro.
export const RESE = Object.freeze([
  { px: 20, fondo: '#2b2420', tratto: '#f3ece3' },
  { px: 20, fondo: '#f6f1ea', tratto: '#2b2420' },
  { px: 48, fondo: '#2b2420', tratto: '#f3ece3' },
  { px: 48, fondo: '#f6f1ea', tratto: '#2b2420' },
]);

export const USO = [
  'Uso: node scripts/prova-icone-alla-cieca.mjs [--icone a,b,c] [--giro icone|menu|tutti] [--modello <alias o id>]',
  '       [--paralleli N] [--out <cartella>] [--solo-stima] [--prima-dopo <rev>] [--proposte <file.json>]',
  '  --proposte: { "<chiave>": "<interno dello svg>" } prova (o disegna nel confronto) dei disegni non ancora nella libreria.',
  '  Mostra a un modello di Anthropic solo il disegno di ogni icona (20 e 48 px, fondo scuro e chiaro) e chiede cosa farebbe',
  '  il tasto; poi confronta la risposta col nome dell\'azione. Il giro «menu» mostra le icone di un menu e chiede quali due',
  '  si scambierebbero. Strumento di revisione: non blocca niente. --prima-dopo <rev> disegna solo il confronto delle icone',
  `  cambiate rispetto a <rev> (es. origin/main), senza modello. Modello di partenza: ${MODELLO_PREDEFINITO}.`,
].join('\n');

/** Gli argomenti → { ok, opzioni } o { ok: false, errore }. PURA. */
export function leggiArgomenti(argv) {
  const o = { icone: [], giro: 'tutti', modello: MODELLO_PREDEFINITO, paralleli: PARALLELI, out: '', soloStima: false, primaDopo: '', proposte: '' };
  const valore = (i, nome) => {
    const v = argv[i + 1];
    if (v === undefined || String(v).startsWith('--')) throw new Error(`${nome} vuole un valore`);
    return String(v).trim();
  };
  try {
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '--icone') o.icone = valore(i++, a).split(',').map((s) => s.trim()).filter(Boolean);
      else if (a === '--giro') o.giro = valore(i++, a);
      else if (a === '--modello') o.modello = valore(i++, a);
      else if (a === '--paralleli') o.paralleli = Number(valore(i++, a));
      else if (a === '--out') o.out = valore(i++, a);
      else if (a === '--solo-stima') o.soloStima = true;
      else if (a === '--prima-dopo') o.primaDopo = valore(i++, a);
      else if (a === '--proposte') o.proposte = valore(i++, a);
      else if (a === '--help' || a === '-h') return { ok: false, errore: '' };
      else throw new Error(`argomento sconosciuto: ${a}`);
    }
  } catch (e) { return { ok: false, errore: e.message }; }
  if (!['icone', 'menu', 'tutti'].includes(o.giro)) return { ok: false, errore: `--giro vuole icone, menu o tutti (non «${o.giro}»)` };
  if (!Number.isInteger(o.paralleli) || o.paralleli < 1 || o.paralleli > 16) return { ok: false, errore: '--paralleli vuole un intero fra 1 e 16' };
  if (!/^[\w.:/-]+$/.test(o.modello)) return { ok: false, errore: `--modello non valido: «${o.modello}»` };
  return { ok: true, opzioni: o };
}

/**
 * Il file delle proposte → Map chiave → interno dello svg, o lancia col motivo. Solo forme di disegno: niente script,
 * eventi o riferimenti esterni, perché finiscono in una pagina fotografata. PURA.
 */
export function leggiProposte(testo) {
  let j;
  try { j = JSON.parse(testo); } catch (e) { throw new Error(`le proposte non sono JSON: ${e.message}`); }
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('le proposte sono un oggetto { "<chiave>": "<interno dello svg>" }');
  const out = new Map();
  for (const [k, v] of Object.entries(j)) {
    if (!/^\w+$/.test(k) || typeof v !== 'string' || !v.trim()) throw new Error(`proposta «${k}»: serve un nome semplice e un disegno`);
    if (/<\s*(?!\/?(path|rect|circle|ellipse|line|polyline|polygon|g)\b)|\son\w+\s*=|href|url\(/i.test(v)) throw new Error(`proposta «${k}»: solo path, rect, circle, ellipse, line, polyline, polygon e g`);
    out.set(k, v);
  }
  return out;
}

/** Le righe «| `nome` | concetto |» del registro di ICONS.md → Map nome → concetto. PURA. */
export function concettiDalRegistro(md) {
  const out = new Map();
  for (const m of String(md).matchAll(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*$/gm)) {
    const nomi = [...m[1].matchAll(/`(\w+)(?:\([^`]*\))?`/g)].map((x) => x[1]);
    for (const n of nomi) if (!out.has(n)) out.set(n, m[2]);
  }
  return out;
}

/**
 * Per ogni chiave di SN_ICONS: i nomi delle azioni che la usano (i verbi del tasto destro, le voci della barra) e il
 * concetto del registro → Map chiave → { nomi, concetto }. PURA.
 */
export function nomiAttesi({ chiavi, verbi = {}, iconeBarra = {}, etichetta = (k) => k, concetti = new Map() }) {
  const out = new Map(chiavi.map((k) => [k, { nomi: [], concetto: concetti.get(k) || '' }]));
  const aggiungi = (k, n) => { const v = out.get(k); if (v && n && !v.nomi.includes(n)) v.nomi.push(n); };
  for (const d of Object.values(verbi)) aggiungi(d.icona, `${d.nome} (${d.verbo})`);
  for (const d of Object.values(iconeBarra)) aggiungi(d.icona, d.nome || etichetta(d.etichetta));
  return out;
}

/** Il testo dell'azione attesa per un'icona, quello che il giudice confronta. PURA. */
export function attesa({ nomi = [], concetto = '' }, chiave) {
  const parti = [...nomi];
  if (concetto) parti.push(`concetto: ${concetto}`);
  return parti.length ? parti.join('; ') : chiave;
}

/** I menu del secondo giro: la fila e il «+» di ogni contesto del tasto destro, e quelli della barra. PURA. */
export function menuDaProvare({ contesti = {}, verbi = {}, iconeBarra = {}, predefinita = {} }) {
  const menu = [];
  const daVerbi = (ids) => [...new Set(ids.map((a) => verbi[a] && verbi[a].icona).filter(Boolean))];
  for (const [ctx, c] of Object.entries(contesti)) {
    if (c.fila && c.fila.length) menu.push({ id: `${ctx}`, titolo: `tasto destro ${c.su}`, icone: daVerbi(c.fila) });
    if (c.altro && c.altro.length) menu.push({ id: `${ctx}+`, titolo: `il «+» del tasto destro ${c.su}`, icone: daVerbi(c.altro) });
  }
  const daBarra = (ids) => [...new Set((ids || []).map((id) => iconeBarra[id] && iconeBarra[id].icona).filter(Boolean))];
  if (predefinita.bar) menu.push({ id: 'barra', titolo: 'la barra laterale', icone: daBarra([...predefinita.bar, ...(predefinita.basso || [])]) });
  if (predefinita.secondary) menu.push({ id: 'barra+', titolo: 'il «+» della barra laterale', icone: daBarra(predefinita.secondary) });
  return menu.filter((m) => m.icone.length >= 2);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// `data-ic` è il nome dell'icona, per chi la muove: in una tavola lo direbbe al modello.
const svgA = (svg, px, colore) => String(svg).replace(/ data-ic="[^"]*"/, '')
  .replace(/width="\d+"/, `width="${px}"`).replace(/height="\d+"/, `height="${px}"`)
  .replace('<svg ', `<svg style="color:${colore};display:block" `);

/** La tavola di un'icona del primo giro: le quattro rese in fila, senza nome. → { html, larghezza, altezza }. PURA. */
export function tavolaIcona(svg) {
  const lato = 80;
  const celle = RESE.map((r) => `<div style="width:${lato}px;height:${lato}px;background:${r.fondo};display:flex;align-items:center;justify-content:center">${svgA(svg, r.px, r.tratto)}</div>`).join('');
  return { html: pagina(`<div style="display:flex">${celle}</div>`), larghezza: lato * RESE.length, altezza: lato };
}

/** La tavola di un menu: le icone a 48 px su fondo chiaro, numerate da 1, senza nomi. PURA. */
export function tavolaMenu(svgs) {
  const lato = 96;
  const colonne = Math.min(svgs.length, 6);
  const righe = Math.ceil(svgs.length / colonne);
  const celle = svgs.map((s, i) => `<div style="width:${lato}px;height:${lato}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px">${svgA(s, 48, '#2b2420')}<span style="font:600 14px sans-serif;color:#8a7b6e">${i + 1}</span></div>`).join('');
  return {
    html: pagina(`<div style="display:grid;grid-template-columns:repeat(${colonne},${lato}px);background:#f6f1ea">${celle}</div>`),
    larghezza: lato * colonne, altezza: lato * righe,
  };
}

/** La tavola prima e dopo: per ogni icona cambiata, nome, prima e dopo a 20 e 48 px su fondo chiaro. PURA. */
export function tavolaPrimaDopo(voci) {
  const riga = (v) => `<div style="display:grid;grid-template-columns:200px repeat(4,72px);align-items:center;height:72px;border-top:1px solid #e4dbd0">` +
    `<span style="font:500 14px sans-serif;color:#2b2420;padding-left:12px">${esc(v.titolo)}</span>` +
    [[v.prima, 20], [v.prima, 48], [v.dopo, 20], [v.dopo, 48]].map(([s, px], i) =>
      `<div style="display:flex;justify-content:center;${i === 2 ? 'border-left:2px solid #c9b9a8;' : ''}">${s ? svgA(s, px, '#2b2420') : '<span style="color:#b00">—</span>'}</div>`).join('') +
    '</div>';
  const testa = (a, b, c) => '<div style="display:grid;grid-template-columns:200px 144px 144px;height:32px;align-items:center;font:600 13px sans-serif;color:#8a7b6e">' +
    `<span style="padding-left:12px">${esc(a)}</span><span style="text-align:center">${esc(b)}</span><span style="text-align:center">${esc(c)}</span></div>`;
  // Una voce con `intestazione` apre una sezione nuova, con le sue colonne.
  const html = voci.map((v) => (v.intestazione ? testa(v.intestazione, v.prima || 'Prima', v.dopo || 'Dopo') : riga(v))).join('');
  const altezza = voci.reduce((h, v) => h + (v.intestazione ? 32 : 72), 0);
  return { html: pagina(`<div style="background:#f6f1ea;width:488px">${html}</div>`), larghezza: 488, altezza };
}

function pagina(corpo) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#f6f1ea;overflow:hidden}*{box-sizing:border-box}</style></head><body>${corpo}</body></html>`;
}

export const SISTEMA_CIECO = [
  'Sei una persona che usa un browser per la prima volta e vede un tasto con questa icona, senza scritte.',
  'L\'immagine mostra la stessa icona quattro volte: piccola e grande, su fondo scuro e su fondo chiaro.',
  'Dimmi cosa ti aspetti che succeda premendo il tasto. Non c\'è una risposta giusta da indovinare: di\' la prima cosa che pensi.',
  'Rispondi SOLO con un oggetto JSON: {"azione": "<da 2 a 6 parole in italiano, cosa fa il tasto>", "oggetto": "<cosa vedi disegnato, in poche parole>", "alternative": ["<altra lettura>", "<altra lettura>"]}',
].join('\n');

export const SISTEMA_MENU = [
  'Vedi le icone di uno stesso menu di un browser, numerate, senza scritte.',
  'Dimmi quali due icone una persona scambierebbe più facilmente fra loro, perché si somigliano nel disegno o nel significato.',
  'Rispondi SOLO con un oggetto JSON: {"coppie": [{"a": <numero>, "b": <numero>, "rischio": "alto|medio|basso", "perche": "<una frase>"}]}',
  'Al massimo tre coppie, dalla più a rischio. Se nessuna coppia si confonde davvero, "coppie": [].',
].join('\n');

export const SISTEMA_GIUDICE = [
  'Ti do un elenco di icone: per ognuna, l\'azione che il tasto fa davvero e quello che una persona ha capito guardando solo il disegno.',
  'Per ognuna dimmi se la persona ha capito l\'azione: "si" se la sua risposta principale porta alla stessa azione (anche con altre parole),',
  '"in parte" se la porta solo una delle alternative o se ha capito l\'ambito ma non l\'azione, "no" altrimenti.',
  'Rispondi SOLO con un oggetto JSON: {"giudizi": [{"id": "<id>", "coincide": "si|in parte|no", "perche": "<poche parole>"}]}',
].join('\n');

/** La risposta del primo giro → { ok, azione, oggetto, alternative } o { ok: false, errore }. PURA. */
export function leggiCieca(testo) {
  const j = jsonDentro(testo);
  if (!j || typeof j.azione !== 'string' || !j.azione.trim()) return { ok: false, errore: `risposta senza «azione»: ${String(testo).slice(0, 160)}` };
  const alternative = Array.isArray(j.alternative) ? j.alternative.filter((a) => typeof a === 'string' && a.trim()).slice(0, 3) : [];
  return { ok: true, azione: j.azione.trim(), oggetto: String(j.oggetto || '').trim(), alternative };
}

/** Il testo per il giudice: righe JSON con id, atteso, capito. PURA. */
export function messaggioGiudice(voci) {
  return JSON.stringify(voci.map((v) => ({ id: v.id, azioneVera: v.atteso, capito: v.azione, alternative: v.alternative })));
}

/** La risposta del giudice → Map id → { coincide, perche }. PURA. */
export function leggiGiudizio(testo) {
  const j = jsonDentro(testo);
  const out = new Map();
  for (const g of (j && Array.isArray(j.giudizi) ? j.giudizi : [])) {
    const c = String(g.coincide || '').toLowerCase().replace('sì', 'si');
    if (g.id && ['si', 'in parte', 'no'].includes(c)) out.set(String(g.id), { coincide: c, perche: String(g.perche || '') });
  }
  return out;
}

/** La risposta del secondo giro, coi numeri tradotti nelle chiavi delle icone. PURA. */
export function leggiCoppie(testo, icone) {
  const j = jsonDentro(testo);
  if (!j || !Array.isArray(j.coppie)) return { ok: false, errore: `risposta senza «coppie»: ${String(testo).slice(0, 160)}` };
  const coppie = [];
  for (const c of j.coppie.slice(0, 3)) {
    const a = icone[Number(c.a) - 1], b = icone[Number(c.b) - 1];
    if (a && b && a !== b) coppie.push({ a, b, rischio: ['alto', 'medio', 'basso'].includes(c.rischio) ? c.rischio : 'medio', perche: String(c.perche || '') });
  }
  return { ok: true, coppie };
}

function jsonDentro(testo) {
  const t = String(testo || '');
  const i = t.indexOf('{'), f = t.lastIndexOf('}');
  if (i < 0 || f <= i) return null;
  try { return JSON.parse(t.slice(i, f + 1)); } catch (_) { return null; }
}

/** Il nome canonico di Claude Code («claude-haiku-4-5-20251001») → l'id di OpenRouter («anthropic/claude-haiku-4.5»). PURA. */
export function idOpenRouter(canonico) {
  const base = String(canonico || '').replace(/^anthropic\//, '').replace(/-\d{8}$/, '').replace(/\[.*\]$/, '');
  return `anthropic/${base.replace(/(\d)-(\d)/g, '$1.$2')}`;
}

/** I prezzi di un modello dalla lista di OpenRouter → { ingresso, uscita, cacheLettura } in $ per milione, o null. PURA. */
export function prezziDa(listaOpenRouter, id) {
  const m = (listaOpenRouter && Array.isArray(listaOpenRouter.data) ? listaOpenRouter.data : []).find((x) => x.id === id);
  if (!m || !m.pricing) return null;
  const pm = (v) => Number(v || 0) * 1e6;
  return { ingresso: pm(m.pricing.prompt), uscita: pm(m.pricing.completion), cacheLettura: pm(m.pricing.input_cache_read) };
}

/**
 * La stima di una corsa: il consumo medio di una chiamata vista (token dall'uscita di Claude Code) per il numero di
 * chiamate, coi prezzi letti adesso → $ . PURA.
 */
export function stimaCosto({ uso, prezzi, chiamate }) {
  if (!uso || !prezzi) return null;
  const input = Number(uso.inputTokens || 0) + Number(uso.cacheCreationInputTokens || 0);
  const una = (input * prezzi.ingresso + Number(uso.cacheReadInputTokens || 0) * (prezzi.cacheLettura || prezzi.ingresso)
    + Number(uso.outputTokens || 0) * prezzi.uscita) / 1e6;
  return { una, totale: una * chiamate };
}

/** L'elenco finale, in testo: icona, cosa ha capito il modello, se coincide; poi le coppie dei menu. PURA. */
export function elenco({ icone = [], menu = [] }) {
  const segno = { si: 'sì', 'in parte': 'in parte', no: 'NO' };
  const righe = [];
  if (icone.length) {
    righe.push('## Icone, una per volta', '', '| Icona | Azione vera | Il modello ha capito | Coincide |', '|---|---|---|---|');
    const ordine = { no: 0, 'in parte': 1, si: 2 };
    for (const v of [...icone].sort((a, b) => (ordine[a.coincide] ?? -1) - (ordine[b.coincide] ?? -1) || a.id.localeCompare(b.id))) {
      const capito = v.errore ? `(errore: ${v.errore})` : `${v.azione}${v.alternative && v.alternative.length ? ` (o: ${v.alternative.join(', ')})` : ''}`;
      righe.push(`| \`${v.id}\` | ${cella(v.atteso)} | ${cella(capito)} | ${segno[v.coincide] || '—'}${v.perche ? `: ${cella(v.perche)}` : ''} |`);
    }
    const conta = (c) => icone.filter((v) => v.coincide === c).length;
    righe.push('', `Coincidono ${conta('si')}, in parte ${conta('in parte')}, no ${conta('no')}, senza giudizio ${icone.filter((v) => !v.coincide).length}.`, '');
  }
  if (menu.length) {
    righe.push('## Coppie che si scambierebbero, menu per menu', '');
    for (const m of menu) {
      if (m.errore) { righe.push(`- ${m.titolo}: errore, ${m.errore}`); continue; }
      righe.push(`- ${m.titolo}: ${m.coppie.length ? m.coppie.map((c) => `\`${c.a}\` e \`${c.b}\` (${c.rischio}: ${c.perche})`).join('; ') : 'nessuna'}`);
    }
    righe.push('');
  }
  return righe.join('\n');
}

const cella = (s) => String(s || '').replace(/\|/g, '/').replace(/\n/g, ' ');
