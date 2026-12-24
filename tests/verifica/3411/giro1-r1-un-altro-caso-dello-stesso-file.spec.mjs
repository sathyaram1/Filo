// Verifica #3411, giro 1, rilievo 1: la segnalazione nomina un caso; quel caso è verde da due corse e nello stesso file è rosso un
// altro. Il giro la mette in fila come «ancora rossa», contro l'agente che ha letto il testo. Logica pura: Filo non si apre.

import { test, expect } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const G = await import('../../../scripts/giro-lettura.mjs');

const SPEC = 'tests/context-menu-buried-link.spec.mjs';
const NOMINATO = `${SPEC} › porta 8`;
const ALTRO = `${SPEC} › porta 3, un'immagine sopra il link`;
const corsa = (id, giorno, rossi) => ({ id, sha: `s${id}`, url: '', quando: `2026-12-${giorno}T00:00:00Z`, registro: { completo: true, rossi: new Set(rossi), instabili: new Set() } });

/** Un giro in sola lettura su una segnalazione, con l'agente che la rimanda: quello che il comando stampa. */
async function giroSu(corse) {
  const dir = mkdtempSync(join(tmpdir(), 'filo-3411-'));
  const righe = [];
  const [l, e] = [console.log, console.error];
  const candidato = { numero: '3052', nato: '2026-12-10', natoIl: '2026-12-10T00:00:00.000Z', giorni: 10, controllo: false, volte: 0, rimandi: 0, ultimaLettura: null, conScheda: false, rossi: [SPEC] };
  const esito = { versione: 1, voci: [{ numero: '3052', esito: 'rimandato' }] };
  const flusso = [
    JSON.stringify({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: `\`\`\`esito\n${JSON.stringify(esito)}\n\`\`\`` }] } }),
    JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'giro: 1 letti', total_cost_usd: 0 }),
  ].join('\n');
  try {
    console.log = (...a) => righe.push(a.join(' '));
    console.error = (...a) => righe.push(a.join(' '));
    const codice = await G.giro(['--solo-lettura', '--cartella', join(dir, 'g')], {
      chiama: async () => ({ ok: true, letturaMs: Date.parse('2026-12-20T00:00:00Z'), config: { accesa: true, tetto: 200, minimo: 150, quanti: 50, maxFila: 20, controlloDopoGiorni: 30 },
        conteggi: {}, fusioniAlGiorno: 9, posti: 80, candidati: [candidato] }),
      corse: () => corse,
      materiale: async (c) => {
        mkdirSync(join(c, 'main', 'tests'), { recursive: true });
        writeFileSync(join(c, 'main', SPEC), '');
        writeFileSync(join(c, 'testi', '3052.md'), `# Segnalazione: rosso su main\n\nRosso su main: ${SPEC} «porta 8»\n`);
        return () => {};
      },
      lancio: {
        trovaClaude: () => '/finto/claude', accessoDaStatus: () => true, SENZA_ACCESSO: '',
        leggiUscitaClaude: () => ({ ok: true, testo: '', costo: 0, errore: '' }),
        esegui: async () => ({ code: 0, stdout: flusso, stderr: '' }),
      },
    });
    return { codice, testo: righe.join('\n') };
  } finally {
    [console.log, console.error] = [l, e];
    rmSync(dir, { recursive: true, force: true });
  }
}

test('controllo: il caso nominato ancora rosso entra in fila con la sua corsa', async () => {
  const r = await giroSu([corsa(501, 11, [NOMINATO]), corsa(502, 12, [NOMINATO])]);
  expect(r.codice, r.testo).toBe(0);
  expect(r.testo).toContain('In fila perché ancora rossi su main: #3052 (corsa 502)');
});

test('r1 il caso nominato verde da due corse, rosso un altro caso dello stesso file: non è «ancora rossa»', async () => {
  const r = await giroSu([corsa(501, 11, [NOMINATO]), corsa(502, 12, [ALTRO]), corsa(503, 13, [ALTRO])]);
  expect(r.codice, r.testo).toBe(0);
  expect(r.testo).not.toContain('In fila perché ancora rossi su main: #3052');
});
