// I nomi di voce che il manifesto cita e le scritte che l'interfaccia mostra davvero, per confrontarli.
// Non legge il menu disegnato: confronta testo con testo. Sentinella: tests/unit/capabilities.test.mjs (#725.5).

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { scorri } from './proveDeiGiri.mjs';

// Una frase che parla di un menu, di una voce o di un'icona nomina voci; quella dopo spesso le continua
// («Per fermare: …»). Le altre citano frasi da dire a Filo, che voci non sono.
const PARLA_DI_VOCI = /tasto destro|clic destro|\bmenu\b|\bsotto-?menu\b|\bvoc[ei]\b|\bicon[ae]\b/i;

const normale = (s) => String(s).replace(/[‘’]/g, '\'').replace(/\.\.\./g, '…').replace(/\s+/g, ' ').trim();

/** Le citazioni fra «», “” o "" di un testo, coi «» annidati tenuti dentro («Metti nel «+»»). PURA. */
export function citazioni(testo) {
  const s = String(testo || '');
  const out = [];
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (c === '«') {
      let livello = 1;
      let j = i + 1;
      for (; j < s.length && livello; j += 1) {
        if (s[j] === '«') livello += 1;
        else if (s[j] === '»') livello -= 1;
      }
      if (livello) break;
      out.push(s.slice(i + 1, j - 1));
      i = j - 1;
    } else if (c === '"' || c === '“') {
      const fine = s.indexOf(c === '"' ? '"' : '”', i + 1);
      if (fine === -1) break;
      out.push(s.slice(i + 1, fine));
      i = fine;
    }
  }
  return out.map(normale);
}

// Le frasi si spezzano sul punto, sul punto e virgola e sui due punti, ma non dentro una citazione.
function frasi(testo) {
  const s = String(testo || '');
  const out = [];
  let livello = 0;
  let dritte = false;
  let da = 0;
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (c === '«' || c === '“') livello += 1;
    else if ((c === '»' || c === '”') && livello) livello -= 1;
    else if (c === '"') dritte = !dritte;
    else if (/[.;:]/.test(c) && !livello && !dritte && /\s/.test(s[i + 1] || ' ')) {
      out.push(s.slice(da, i + 1));
      da = i + 1;
    }
  }
  if (da < s.length) out.push(s.slice(da));
  return out.map((f) => f.trim()).filter(Boolean);
}

/**
 * I nomi di voce che un testo del manifesto cita: le citazioni con l'iniziale maiuscola nelle frasi che parlano di
 * menu, voci o icone e in quella subito dopo. Le frasi da dire a Filo cominciano minuscole e restano fuori. PURA.
 */
export function nomiDiVoce(testo) {
  const fr = frasi(testo);
  const nomi = [];
  fr.forEach((f, i) => {
    if (!PARLA_DI_VOCI.test(f) && !(i > 0 && PARLA_DI_VOCI.test(fr[i - 1]))) return;
    for (const c of citazioni(f)) if (/^[A-ZÀ-Ý]/.test(c)) nomi.push(c);
  });
  return [...new Set(nomi)];
}

// I documenti che raccontano Filo con le stesse parole del manifesto: una voce che esiste solo lì non esiste.
const RACCONTANO = new Set(['src/shared/capabilities.js', 'src/shared/patchNotes.js', 'src/shared/transparency.js']);

/**
 * Le scritte che l'interfaccia può mostrare: le stringhe del codice di src/ (non i commenti) e i testi e gli
 * attributi delle pagine HTML. Un pezzo calcolato (`${…}`, %s, {x}) diventa un posto libero.
 */
export function scritteDellInterfaccia(root) {
  const scritte = new Set();
  const giro = (dir) => {
    for (const nome of readdirSync(dir)) {
      const p = join(dir, nome);
      if (statSync(p).isDirectory()) { giro(p); continue; }
      const rel = relative(root, p).split(sep).join('/');
      if (RACCONTANO.has(rel)) continue;
      const testo = readFileSync(p, 'utf8');
      if (/\.(m?js|cjs)$/.test(nome)) {
        for (const { testo: t } of scorri(testo).stringhe) if (t.length <= 300) scritte.add(t);
      } else if (nome.endsWith('.html')) {
        const html = testo.replace(/<!--[\s\S]*?-->/g, '');
        for (const m of html.matchAll(/>([^<>]{1,300})</g)) scritte.add(m[1]);
        for (const m of html.matchAll(/=\s*"([^"]{1,300})"/g)) scritte.add(m[1]);
        for (const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
          for (const { testo: t } of scorri(m[1]).stringhe) if (t.length <= 300) scritte.add(t);
        }
      }
    }
  };
  giro(join(root, 'src'));
  giro(join(root, 'giochi'));
  const esatte = new Set();
  const modelli = [];
  for (const s of scritte) {
    const n = normale(s.replace(/&nbsp;/g, ' ').replace(/^[^\p{L}\p{N}«+×]+/u, ''));
    if (!n) continue;
    if (!/\$\{|%s|\{\w+\}/.test(n)) { esatte.add(n); continue; }
    modelli.push(n);
    // «Avvia ${nome}», «Cambia lettera (${l})»: la parte fissa in testa è già una scritta che si vede.
    const testa = n.split(/\$\{|%s|\{\w+\}/)[0].trim();
    if (testa.replace(/[^\p{L}]/gu, '').length >= 3) esatte.add(testa);
  }
  return { esatte, modelli };
}

const escape = (s) => s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
// Dopo il nome l'interfaccia può aggiungere solo un seguito staccato: «Chiedi qualsiasi cosa…», «Collegalo (se …)».
const SEGUITO = '(?:\\s*[…(,:·—]|\\s+\\(|$)';

/** Il nome citato è una scritta dell'interfaccia? Un «…» del manifesto sta per la parte che cambia. PURA. */
export function esisteNellInterfaccia(nome, { esatte, modelli }) {
  const n = normale(nome);
  if (esatte.has(n)) return true;
  const pezzi = n.split('…').map((p) => p.trim());
  const conBuco = pezzi.length > 1;
  const reNome = new RegExp(`^${pezzi.map(escape).join('.*')}${SEGUITO}`);
  for (const e of esatte) {
    if (e.length < n.length - (conBuco ? 20 : 0)) continue;
    if (e.startsWith(conBuco ? pezzi[0] : n) && reNome.test(e)) return true;
  }
  for (const m of modelli) {
    const fissi = m.split(/\$\{[^}]*\}|%s|\{\w+\}/).map((p) => p.replace(/\$\{[^}]*$/, ''));
    // Un modello che comincia col pezzo calcolato, o quasi senza parti fisse, combacerebbe con qualunque nome.
    if (fissi[0].trim().length < 3 || fissi.join('').replace(/[^\p{L}]/gu, '').length < 4) continue;
    if (new RegExp(`^${fissi.map(escape).join('.*')}${SEGUITO}`).test(n)) return true;
  }
  return false;
}
