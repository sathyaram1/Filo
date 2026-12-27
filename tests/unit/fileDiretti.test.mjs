// Le pagine con una regola di sicurezza propria caricano script e stili dalla via diretta, e la regola non si allarga.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
const Diretti = require('../../src/main/fileDiretti.js');

const regolaDi = (html) => /http-equiv="Content-Security-Policy"[^>]*content="([^"]+)"/i.exec(html)?.[1];
const fonti = (regola, nome) => (regola.split(';').map((d) => d.trim().split(/\s+/)).find((d) => d[0] === nome) || []).slice(1);

function pagine() {
  const out = [];
  for (const [host, cartella] of Diretti.rotte()) {
    if (host.includes('/') || !/[\\/](pages|renderer)([\\/]|$)/.test(cartella)) continue;
    for (const f of readdirSync(cartella, { recursive: true })) {
      if (String(f).endsWith('.html')) out.push({ url: `filo://${host}/${String(f).replaceAll('\\', '/')}`, file: join(cartella, String(f)) });
    }
  }
  return out;
}

// Chi ammette `url` fra le fonti di una direttiva: schema intero, host, o la pagina stessa.
const ammesso = (url, elenco, pagina) => elenco.some((f) => {
  if (f === "'self'") return new URL(url).origin === new URL(pagina).origin && url.split('/')[2] === pagina.split('/')[2] && url.startsWith('filo:');
  if (/^[\w-]+:$/.test(f)) return url.startsWith(f);
  return url.startsWith(`${f}/`);
});

test('ogni script e stile servito per la via diretta è ammesso dalla regola della sua pagina', () => {
  const rifiutati = [];
  let conRegola = 0;
  for (const { url, file } of pagine()) {
    const html = Diretti.riscrivi(readFileSync(file, 'utf8'), url);
    const regola = regolaDi(html);
    if (!regola) continue;
    conRegola += 1;
    for (const [tag, dove] of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="(filo-file:[^"]+)"/gi)) {
      if (!ammesso(dove, fonti(regola, /^<script/i.test(tag) ? 'script-src' : 'style-src'), url)) rifiutati.push(`${relative(SRC, file)}: ${dove}`);
    }
  }
  assert.ok(conRegola >= 10, `pagine con una regola propria: ${conRegola}`);
  assert.deepEqual(rifiutati, []);
});

test('la regola ammette per la via diretta solo i posti che ammetteva già', () => {
  const con = (regola) => regolaDi(Diretti.riscrivi(`<meta http-equiv="Content-Security-Policy" content="${regola}" />`, 'filo://shell/avvisi.html'));
  const r = con("default-src 'none'; script-src 'self' filo://shared; style-src filo: 'unsafe-inline'; img-src filo: data:");
  assert.deepEqual(fonti(r, 'script-src'), ["'self'", 'filo://shared', 'filo-file://shell', 'filo-file://shared']);
  assert.deepEqual(fonti(r, 'style-src'), ['filo:', "'unsafe-inline'", 'filo-file:']);
  assert.deepEqual(fonti(r, 'img-src'), ['filo:', 'data:']);
  assert.equal(con("default-src 'none'").trim(), "default-src 'none'");
});

test('ogni file segnato `data-dentro` viaggia davvero nella pagina, con l\'impronta del suo testo esatto', () => {
  let segnati = 0;
  for (const { url, file } of pagine()) {
    const sorgente = readFileSync(file, 'utf8');
    const quanti = (sorgente.match(/ data-dentro[ >]/g) || []).length;
    const { html, impronte } = Diretti.incorpora(Diretti.riscrivi(sorgente, url), url);
    segnati += quanti;
    assert.equal((html.match(/<(?:style|script) data-dentro="filo:\/\/[^"]+"/g) || []).length, quanti, `${relative(SRC, file)}: un file segnato resta fuori`);
    const testi = [...html.matchAll(/<script data-dentro="[^"]+"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    assert.deepEqual(impronte, testi.map((t) => `'sha256-${createHash('sha256').update(t).digest('base64')}'`), relative(SRC, file));
  }
  assert.ok(segnati >= 13, `file segnati: ${segnati}`);
});

test('dentro la pagina va solo un file di Filo segnato: un indirizzo altrui o una cartella in pausa restano com\'erano', () => {
  const html = '<script src="https://a.it/x.js" data-dentro></script><script src="filo://redteam/redteam.js" data-dentro></script><script src="filo://shared/i18n.js"></script>';
  assert.deepEqual(Diretti.incorpora(html, 'filo://newtab/'), { html, impronte: [] });
});

test('le Preferenze si disegnano coi soli stili e il tema: nessun altro file sta fra la pagina e il primo disegno', () => {
  const html = readFileSync(join(SRC, 'pages', 'preferences', 'preferences.html'), 'utf8');
  const stili = html.match(/<link rel="stylesheet"[^>]*>/g) || [];
  assert.ok(stili.length >= 3 && stili.every((s) => s.includes('data-dentro')), 'uno stile fuori ferma il disegno');
  const script = html.match(/<script src=[^>]*>/g) || [];
  assert.deepEqual(script.filter((s) => !s.includes(' defer>') && !s.includes('data-dentro')), [], 'uno script senza defer ferma il disegno');
  assert.deepEqual(script.filter((s) => s.includes('data-dentro')).map((s) => /([^/"]+)\.js"/.exec(s)[1]), ['themeTokens', 'tabColor', 'avvisiTempo', 'pageBootstrap']);
});
