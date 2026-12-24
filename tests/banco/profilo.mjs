// Il profilo finto del banco (#3182): una ventina di schede, scaricamenti e cronologia pieni, fatto UNA volta per corsa
// da un Filo vero (la cronologia la migra lui nei suoi file) e poi copiato intero per ogni ripetizione.
// Tutto è deterministico: stessi nomi, stesse date, stesse pagine. Le pagine le serve un server locale della corsa.
import { createServer } from 'node:http';
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

export const PROFILO = Object.freeze({ schede: 20, scaricamenti: 300, cronologia: 1000 });
const GIORNO = Date.UTC(2026, 10, 2, 9, 0, 0);

function paragrafi(i) {
  return Array.from({ length: 12 }, (_, j) => `<p>Paragrafo ${j + 1} della pagina ${i}: un testo di prova abbastanza lungo da
    occupare qualche riga, con <a href="/pagina-${(i + j) % 40}">un collegamento</a> e qualche parola in <em>corsivo</em>.</p>`).join('\n');
}

// Una pagina lunga come un articolo vero coi suoi commenti: tabelle, codice, figure, circa novemila elementi.
function paginaLunga() {
  const figura = (i) => `<figure><img alt="" width="640" height="200" src="data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='640' height='200'><rect width='640' height='200' fill='hsl(${(i * 37) % 360} 60% 70%)'/></svg>`)}"><figcaption>Figura ${i}</figcaption></figure>`;
  const tabella = (i) => `<table><tbody>${Array.from({ length: 8 }, (_, r) => `<tr>${Array.from({ length: 5 }, (_, c) => `<td>${i}.${r}.${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Pagina lunga</title><style>body{max-width:760px;margin:auto;font:16px/1.6 serif}table{border-collapse:collapse}td{border:1px solid #ccc;padding:4px 10px}pre{background:#f3f3f3;padding:12px}</style></head><body><h1>Pagina lunga</h1>
    ${Array.from({ length: 120 }, (_, i) => `<section><h2>Sezione ${i + 1}</h2>${paragrafi(i)}${i % 3 === 0 ? tabella(i) : ''}${i % 4 === 0 ? figura(i) : ''}${i % 5 === 0 ? `<pre><code>${'const riga = 1;\n'.repeat(12)}</code></pre>` : ''}</section>`).join('\n')}</body></html>`;
}

/** Il server delle pagine delle schede: stesse pagine a ogni richiesta. */
export async function serverDellePagine() {
  const lunga = paginaLunga();
  const server = createServer((req, res) => {
    if (req.url === '/lunga') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(lunga); return; }
    const m = /^\/pagina-(\d+)/.exec(req.url || '');
    if (!m) { res.writeHead(404); res.end('non c\'è'); return; }
    const i = Number(m[1]);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Pagina ${i}</title></head><body>
      <h1>Pagina ${i}</h1><nav><a href="/pagina-${i + 1}">Avanti</a></nav><main>${paragrafi(i)}</main></body></html>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origine = `http://127.0.0.1:${server.address().port}`;
  return { origine, chiudi: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

function schede(origine) {
  // La prima è la home attiva: l'avvio si misura fino a lei.
  const tabs = ['filo://newtab/', ...Array.from({ length: PROFILO.schede - 1 }, (_, i) => `${origine}/pagina-${i}`)];
  return { tabs, activeIndex: 0 };
}

function scaricamenti(cartella) {
  mkdirSync(cartella, { recursive: true });
  return Array.from({ length: PROFILO.scaricamenti }, (_, i) => {
    const nome = `documento-${String(i).padStart(3, '0')}.${['pdf', 'zip', 'jpg', 'docx'][i % 4]}`;
    const savePath = join(cartella, nome);
    // Un file su due c'è ancora: l'elenco ha anche quelli spostati o cancellati.
    if (i % 2 === 0) writeFileSync(savePath, `contenuto ${i}`);
    const quando = new Date(GIORNO - i * 3_600_000).toISOString();
    return {
      id: `scaricamento-${i}`, filename: nome, url: `https://esempio.test/file/${nome}`, exe: false, site: 'esempio.test',
      mime: '', totalBytes: 12, receivedBytes: 12, state: i % 17 === 0 ? 'interrupted' : 'completed', savePath,
      startedAt: quando, endedAt: quando, paused: false, canResume: false, canPause: false,
    };
  });
}

function cronologia() {
  return Array.from({ length: PROFILO.cronologia }, (_, k) => {
    const i = PROFILO.cronologia - 1 - k;
    return {
      id: `voce-${i}`, timestamp: new Date(GIORNO - i * 600_000).toISOString(),
      action: ['explain_selection', 'filo_chat', 'translate_selection'][i % 3], provider: 'openrouter',
      model: 'deepseek/deepseek-v4-pro', input: { selection: `domanda ${i} su una pagina` }, output: `risposta ${i}`,
      origin: 'https://esempio.test/', costEur: 0.001,
    };
  });
}

/**
 * Prepara il modello del profilo in una cartella nuova: scrive storage.json, fa girare Filo una volta (`apriEChiudi`,
 * che deve lasciarlo chiuso) perché migri la cronologia, poi rimette le schede come le vuole il banco.
 */
export async function preparaModello(origine, apriEChiudi) {
  const cartella = cartellaTemporanea('filo-banco-modello-');
  const storage = join(cartella, 'storage.json');
  writeFileSync(storage, JSON.stringify({
    // Chi usa Filo da tempo: la home intera, non quella del primo incontro.
    filo_onboarding: { done: true },
    sn_open_tabs: schede(origine),
    downloads: scaricamenti(join(cartella, 'downloads')),
    aiHistory: cronologia(),
  }));
  const delPacchetto = await apriEChiudi(cartella);
  if (!existsSync(join(cartella, 'cronologia-ai'))) throw new Error('profilo del banco: Filo non ha migrato la cronologia');
  const compilato = [join(cartella, 'codice-compilato'), join(cartella, 'codice-insieme')].flatMap((c) => (existsSync(c) ? readdirSync(c) : [])).filter((n) => !/^(moduli\.js(on)?|percorso-app\.txt)$/.test(n));
  if (compilato.length) throw new Error(`profilo del banco: c'è già codice compilato (${compilato.join(', ')}), non sarebbe un primo avvio`);
  await delPacchetto?.();
  const dati = JSON.parse(readFileSync(storage, 'utf8'));
  dati.sn_open_tabs = schede(origine);
  writeFileSync(storage, JSON.stringify(dati));
  return cartella;
}

// I lucchetti dell'istanza unica restano del Filo che ha fatto il modello: una copia che li porta si crederebbe seconda.
const LUCCHETTI = /^(Singleton(Lock|Socket|Cookie)|lockfile)$/;

/** Una copia fresca del modello per una ripetizione. */
export function copiaDelModello(modello) {
  const cartella = cartellaTemporanea('filo-banco-');
  cpSync(modello, cartella, { recursive: true, filter: (p) => !LUCCHETTI.test(p.split(/[\\/]/).pop()) });
  return cartella;
}
