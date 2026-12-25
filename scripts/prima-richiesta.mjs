// La composizione della prima richiesta di una sessione vera, voce per voce, in token contati dal modello.
// Uso: node scripts/prima-richiesta.mjs [--transcript <file.jsonl>] [--json]   (senza, il transcript di chi lo lancia)
// Ogni voce si pesa con una sessione annidata su Haiku: una trentina, pochi centesimi. Non stampa testi, solo nomi e numeri.

import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { trovaTranscript } from './session-report.mjs';
import { execFile } from './lib/lanci-nascosti.cjs';
import { misuraVoci, tabella, vociDellaPrima } from './lib/prima-richiesta.mjs';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FINTI = join(RADICE, 'scripts', 'lib', 'strumenti-finti-mcp.mjs');
const INSIEME = 6;

/** Una sessione annidata alla volta per posto, al più INSIEME: `conta` di misuraVoci. */
function contatore(dir) {
  let liberi = INSIEME;
  let n = 0;
  const coda = [];
  const posto = () => new Promise((ok) => { if (liberi > 0) { liberi -= 1; ok(); } else coda.push(ok); });
  const lascia = () => { const p = coda.shift(); if (p) p(); else liberi += 1; };
  return async ({ testo = '', strumenti = [] }) => {
    await posto();
    try {
      const args = ['-p', '--model', 'haiku', '--output-format', 'json', '--max-turns', '1', '--system-prompt', 'x', '--tools', '', '--strict-mcp-config', '--no-session-persistence'];
      if (strumenti.length) {
        const k = n++;
        const file = join(dir, `strumenti-${k}.json`);
        const config = join(dir, `mcp-${k}.json`);
        writeFileSync(file, JSON.stringify(strumenti.map((s) => ({
          name: s.name.replace(/^mcp__.*?__/, ''), description: s.schema.description, inputSchema: s.schema.input_schema, _meta: { 'anthropic/alwaysLoad': true },
        }))));
        writeFileSync(config, JSON.stringify({ mcpServers: { f: { command: process.execPath, args: [FINTI, file] } } }));
        args.push('--mcp-config', config);
      }
      return await new Promise((ok, no) => {
        const p = execFile('claude', args, { cwd: dir, maxBuffer: 1 << 26, timeout: 180000 }, (e, out) => {
          try {
            const u = JSON.parse(out).usage;
            ok(u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens);
          } catch (_) { no(new Error(`sessione annidata fallita: ${String((e && e.message) || out).slice(0, 300)}`)); }
        });
        p.stdin.end(`ok\n${testo}`);
      });
    } finally { lascia(); }
  };
}

const argv = process.argv.slice(2);
const i = argv.indexOf('--transcript');
const trovato = trovaTranscript({ explicit: i >= 0 ? argv[i + 1] : '', cwd: process.env.CLAUDE_PROJECT_DIR || process.cwd() });
if (!trovato.file) { console.error(trovato.note); process.exit(1); }
let delRepo = [];
try { delRepo = readdirSync(join(RADICE, '.claude', 'skills')); } catch (_) { /* nessuna */ }
const voci = vociDellaPrima(readFileSync(trovato.file, 'utf8').split('\n'), { delRepo });
if (voci.senzaStrumenti) console.error('Il transcript non porta le definizioni degli strumenti (Claude Code le scrive dopo la prima risposta): la somma resterà sotto il totale.');
const dir = mkdtempSync(join(tmpdir(), 'filo-prima-'));
try {
  const m = await misuraVoci(voci, contatore(dir));
  console.log(argv.includes('--json') ? JSON.stringify(m, null, 2) : tabella(m));
} finally { rmSync(dir, { recursive: true, force: true }); }
