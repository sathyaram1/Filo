// Un server MCP finto che offre le definizioni di strumento lette dal file in argv[2], senza eseguirle: scripts/prima-richiesta.mjs
// lo aggancia a una sessione annidata per contare i token di uno strumento come li conta il modello, e non dai caratteri.

import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const tools = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const rispondi = (id, result) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);

createInterface({ input: process.stdin }).on('line', (riga) => {
  let m;
  try { m = JSON.parse(riga); } catch (_) { return; }
  if (m.id === undefined) return;
  if (m.method === 'initialize') rispondi(m.id, { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'finto', version: '1' } });
  else if (m.method === 'tools/list') rispondi(m.id, { tools });
  else if (m.method === 'ping') rispondi(m.id, {});
  else process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'solo definizioni' } })}\n`);
});
