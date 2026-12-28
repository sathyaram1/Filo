// La composizione della prima richiesta (#3441): quali voci si leggono dal transcript, e che la loro somma sia il totale
// del rapporto di fine sessione. Il conto dei token qui è finto (un carattere, un token): quello vero lo fa Haiku.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { analizzaRighe, contestoInizialeDi } from '../../scripts/session-report.mjs';
import { misuraVoci, tabella, vociDellaPrima } from '../../scripts/lib/prima-richiesta.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const RADICE = resolve(import.meta.dirname, '..', '..');
const PREAMBOLO = 300;
const BASE = 40;
const strumento = (name, n, server) => ({ name, ...(server ? { server } : {}), schema: { name, description: 'd'.repeat(n), input_schema: { type: 'object' } } });
const peso = (s) => s.schema.description.length;
const conta = async ({ testo = '', strumenti = [] }) => BASE + testo.length + (strumenti.length ? PREAMBOLO + strumenti.reduce((t, s) => t + peso(s), 0) : 0);

const allegato = (a) => ({ type: 'attachment', version: '9.9.9', attachment: a });
const risposta = (id, n) => ({ type: 'assistant', timestamp: '2026-12-24T07:00:00Z', message: { id, model: 'claude-opus-5-6', usage: { input_tokens: 2, cache_creation_input_tokens: n - 102, cache_read_input_tokens: 100, output_tokens: 1 }, content: [] } });
const STRUMENTI = [strumento('Bash', 500), strumento('Read', 200), strumento('mcp__posta__invia', 700, 'posta')];

/** Un transcript come lo scrive Claude Code: gli strumenti e l'elenco degli agenti arrivano dopo la prima risposta. */
const transcript = (totale) => [
  { type: 'user', message: { content: 'p'.repeat(90) } },
  { type: 'user', isMeta: true, message: { content: [{ type: 'text', text: 'm'.repeat(30) }] } },
  allegato({ type: 'deferred_tools_delta', addedLines: ['WebFetch', 'Monitor'] }),
  allegato({ type: 'skill_listing', names: ['frontend-design', 'run', 'anthropic-skills:pdf'], content: '- frontend-design: del repo\n- run: di Claude\n- una riga della descrizione di run\n- anthropic-skills:pdf: account' }),
  allegato({ type: 'instructions', files: [{ path: '/r/CLAUDE.md', content: 'c'.repeat(1000) }, { path: '/r/filo_design.txt', content: 'x'.repeat(400) }] }),
  allegato({ type: 'mai_visto_prima', text: 'novità' }),
  allegato({ type: 'credential_org', organizationUuid: 'segreto' }),
  allegato({ type: 'prompt_snapshot', systemPrompt: ['s'.repeat(150)] }),
  risposta('m1', totale), risposta('m1', totale),
  { type: 'user', message: { content: [{ type: 'tool_result', content: 'uscita del comando' }] } },
  allegato({ type: 'prompt_snapshot', systemPrompt: ['s'.repeat(150)], tools: STRUMENTI }),
  allegato({ type: 'agent_listing_delta', builtInTypes: ['Plan'], addedLines: ['- Plan: di Claude', '- lettore: del repo'] }),
  allegato({ type: 'mcp_instructions_delta', addedNames: ['posta'], addedBlocks: ['i'.repeat(60)] }),
  risposta('m2', totale + 200),
  allegato({ type: 'mai_visto_prima', text: 'del terzo turno: fuori dal conto' }),
].map((e) => JSON.stringify(e));

const misura = async (totale) => misuraVoci(vociDellaPrima(transcript(totale), { delRepo: ['frontend-design'] }), conta);
const di = (m, nome) => m.voci.find((x) => x.nome === nome);

test('il totale è la «prima richiesta» del rapporto di fine sessione, e lo scarto misura la somma delle voci contro di lui', async () => {
  const { somma } = await misura(5000);
  const m = await misura(somma);
  const rep = await analizzaRighe(transcript(somma));
  assert.equal(m.totale, contestoInizialeDi(rep).primo);
  assert.equal(m.scarto, 0);
  assert.equal(m.dopo, somma + 200);
  assert.ok(Math.abs((await misura(Math.round(somma * 1.1))).scarto) > 0.05, 'una voce che manca si vede');
});

test('ogni strumento ha il suo peso, senza il preambolo comune, che sta in una riga sua', async () => {
  const m = await misura(5000);
  assert.equal(di(m, 'Bash').token, 500);
  assert.equal(di(m, 'Read').token, 200);
  assert.deepEqual([di(m, 'mcp__posta__invia').token, di(m, 'mcp__posta__invia').gruppo, di(m, 'mcp__posta__invia').server], [700, 'mcp', 'posta']);
  assert.equal(di(m, '(preambolo degli strumenti)').token, PREAMBOLO);
});

test('le skill si dividono per chi le porta, e una riga di descrizione resta con la sua skill', () => {
  const skill = vociDellaPrima(transcript(5000), { delRepo: ['frontend-design'] }).prima.filter((x) => x.gruppo === 'skill');
  const testo = Object.fromEntries(skill.map((x) => [x.nome, x.testo]));
  assert.equal(testo['del repo'], '- frontend-design: del repo');
  assert.equal(testo['di Claude Code'], '- run: di Claude\n- una riga della descrizione di run');
  assert.equal(testo["dell'account Claude (anthropic-skills)"], '- anthropic-skills:pdf: account');
});

test('un allegato mai visto entra fra i promemoria, uno che non arriva al modello no, e ciò che arriva al secondo turno sta a parte', () => {
  const v = vociDellaPrima(transcript(5000), { delRepo: [] });
  assert.match(v.prima.find((x) => x.nome === 'mai_visto_prima').testo, /novità/);
  assert.ok(![...v.prima, ...v.seconda].some((x) => /segreto|terzo turno|uscita del comando/.test(x.testo)));
  assert.deepEqual(v.seconda.map((x) => `${x.gruppo}: ${x.nome}`), ['agenti: di Claude Code', 'agenti: del repo', 'mcp: istruzioni del server posta']);
  assert.ok(!v.prima.some((x) => x.gruppo === 'agenti'));
});

test('la tabella mette i gruppi dal più pesante, con lo scarto in testa', async () => {
  const t = tabella(await misura(5000));
  assert.match(t.split('\n')[0], /^Prima richiesta 5000 token \(rapporto\), somma delle voci \d+, scarto -?\d+\.\d%/);
  assert.ok(t.indexOf('**CLAUDE.md e i suoi import**') < t.indexOf('**Compito di chi lancia**'));
  assert.match(t, /Dalla seconda richiesta \(5200 token/);
});

test('un transcript senza le definizioni degli strumenti lo dice, invece di dare una somma che sembra intera', () => {
  const senza = transcript(5000).filter((l) => !l.includes('"tools"'));
  assert.equal(vociDellaPrima(senza).senzaStrumenti, true);
  assert.equal(vociDellaPrima(transcript(5000)).senzaStrumenti, false);
});

test('il server finto offre le definizioni del file, senza eseguirle', async () => {
  const dir = cartellaTemporanea('filo-finti-');
  try {
    const file = join(dir, 's.json');
    const tools = [{ name: 'a', description: 'b', inputSchema: { type: 'object' } }];
    writeFileSync(file, JSON.stringify(tools));
    const p = spawn(process.execPath, [join(RADICE, 'scripts', 'lib', 'strumenti-finti-mcp.mjs'), file], { stdio: ['pipe', 'pipe', 'inherit'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    const chiuso = new Promise((ok) => p.on('close', ok));
    p.stdin.end(['initialize', 'notifications/initialized', 'tools/list', 'tools/call']
      .map((method, id) => JSON.stringify({ jsonrpc: '2.0', ...(method.startsWith('notif') ? {} : { id }), method, params: { protocolVersion: 'x' } })).join('\n') + '\n');
    await chiuso;
    const r = out.trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(r.map((x) => x.id), [0, 2, 3]);
    assert.deepEqual(r[1].result.tools, tools);
    assert.ok(r[2].error);
  } finally { togliCartella(dir); }
});
