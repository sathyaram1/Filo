// Verifica #2823, giro 1, rilievo 2: cambiare la priorità di un feedback o archiviarlo come doppione non sfoglia tutto
// il deposito per leggere una o due priorità (punto 7: solo la lettura chiesta apposta cresce col deposito).
// Niente Filo aperto: è lo strumento del manutentore, con un server finto.
import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(process.cwd());
const scheda = (num, priorita) => ({
  num: String(num), stato: 'todo', motivo: '', priorita, prioritaOwner: false, titolo: `Feedback ${num}`, fiducia: 'fidato',
  ramo: '', aspetta: [], unisce: [], lavoroServer: false, riservato: false, inLavorazione: false, aggiornatoIl: null,
});
// 1.500 schede in deposito: chi le chiede tutte le paga tutte.
const DEPOSITO = Array.from({ length: 1500 }, (_, i) => scheda(10000 + i, 1));

async function conServerFinto(fn) {
  const corpi = [];
  const prima = globalThis.fetch;
  const [l, e] = [console.log, console.error];
  globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    corpi.push(b);
    const d = b.dati || {};
    let body = { ok: false, reason: 'malformed', detail: `op ${b.op}` };
    if (b.op === 'schede') body = { ok: true, schede: d.deposito ? [scheda(812, 1), scheda(700, 3), ...DEPOSITO] : [] };
    if (b.op === 'leggi') body = { ok: true, scheda: scheda(d.numero, String(d.numero) === '700' ? 3 : 1) };
    if (b.op === 'priorita') body = { ok: true, numero: String(d.numero), da: 1, a: d.priorita };
    if (b.op === 'archivia') body = { ok: true, numero: String(d.numero), doppioneDi: String(d.doppioneDi) };
    return { status: 200, ok: true, text: async () => JSON.stringify(body) };
  };
  console.log = () => {}; console.error = () => {};
  try { return { esito: await fn(), corpi }; } finally { globalThis.fetch = prima; console.log = l; console.error = e; }
}

test('r2 la priorità di un feedback del deposito si cambia senza chiedere al server tutte le schede del deposito', async () => {
  const M = await import(pathToFileURL(resolve(ROOT, 'scripts', 'manutentore.mjs')).href);
  const { esito, corpi } = await conServerFinto(() => M.main(['priorita', '812', '2'], { env: { FILO_MANUTENTORE_KEY: 'chiave-di-prova' }, root: ROOT }));
  expect(corpi.filter((c) => c.op === 'priorita').map((c) => [c.dati.numero, c.dati.priorita])).toEqual([['812', 2]]);
  expect(esito).toBe(0);
  expect(corpi.filter((c) => c.op === 'schede' && c.dati && c.dati.deposito === true).length, 'nessuna lettura di tutto il deposito').toBe(0);
});

test('r2 l’archiviazione di un doppione legge le due priorità senza sfogliare tutto il deposito', async () => {
  const M = await import(pathToFileURL(resolve(ROOT, 'scripts', 'manutentore.mjs')).href);
  const { esito, corpi } = await conServerFinto(() => M.main(['archivia', '812', '700'], { env: { FILO_MANUTENTORE_KEY: 'chiave-di-prova' }, root: ROOT }));
  expect(corpi.filter((c) => c.op === 'archivia').length).toBe(1);
  expect(esito).toBe(0);
  expect(corpi.filter((c) => c.op === 'schede' && c.dati && c.dati.deposito === true).length, 'nessuna lettura di tutto il deposito').toBe(0);
});
