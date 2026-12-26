// #3405 giro 1: il manutentore assegna una priorità a un feedback che non l'ha mai avuta (anche un sotto-numero), e
// lo archivia; una priorità presente ma illeggibile resta ignota e non scende. Server finto, strumento vero.
import { test, expect } from '@playwright/test';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const M = await import('../../../scripts/manutentore.mjs');
const CHIAVE = { env: { FILO_MANUTENTORE_KEY: 'chiave-di-prova' }, root: cartellaTemporanea('verifica-3405') };
const scheda = (num, priorita, extra = {}) => ({
  num: String(num), stato: 'todo', motivo: '', priorita, prioritaOwner: false, titolo: `Feedback ${num}`,
  fiducia: 'fidato', ramo: '', aspetta: [], unisce: [], lavoroServer: false, riservato: false, inLavorazione: false, aggiornatoIl: null, ...extra,
});
const mai = (num) => scheda(num, null, { prioritaMaiScritta: true });

function serverFinto(risposte) {
  const corpi = [];
  const err = [];
  const prima = { fetch: globalThis.fetch, log: console.log, error: console.error };
  globalThis.fetch = async (_url, init) => {
    const b = JSON.parse(init.body);
    corpi.push(b);
    const r = typeof risposte[b.op] === 'function' ? risposte[b.op](b) : risposte[b.op];
    const [status, body] = r || [400, { ok: false, reason: 'malformed', detail: `op ${b.op}` }];
    return { status, ok: status < 300, text: async () => JSON.stringify(body) };
  };
  console.log = () => {};
  console.error = (...a) => err.push(a.join(' '));
  const chiudi = () => Object.assign(globalThis, { fetch: prima.fetch }) && Object.assign(console, { log: prima.log, error: prima.error });
  return { corpi, err, chiudi };
}

test('i feedback del 18/12 senza priorità ricevono una priorità e si archiviano; uno illeggibile no', async () => {
  // Le schede per numero, come le dà il server: #6 e #3350.2 mai scritte, #1996 con un valore che non si legge.
  const tutte = [mai(6), mai('3350.2'), mai(3385), scheda(1996, null), scheda(700, 1)];
  const s = serverFinto({
    schede: (b) => [200, { ok: true, schede: tutte.filter((x) => (b.dati.numeri || []).map(String).includes(x.num)) }],
    leggi: (b) => [200, { ok: true, scheda: tutte.find((x) => x.num === String(b.dati.numero)) || scheda(b.dati.numero, null) }],
    priorita: (b) => [200, { ok: true, numero: b.dati.numero, da: null, a: b.dati.priorita }],
    archivia: (b) => [200, { ok: true, numero: b.dati.numero, doppioneDi: b.dati.doppioneDi }],
  });
  try {
    expect(await M.main(['priorita', '6', '2'], CHIAVE), s.err.join('\n')).toBe(0);
    expect(await M.main(['priorita', '3350.2', '1'], CHIAVE), s.err.join('\n')).toBe(0);
    expect(await M.main(['priorita', '3385', '0'], CHIAVE), s.err.join('\n')).toBe(0);
    expect(await M.main(['priorita', '1996', '1'], CHIAVE)).toBe(1);
    expect(await M.main(['archivia', '3385', '700'], CHIAVE), s.err.join('\n')).toBe(0);
    expect(await M.main(['archivia', '1996', '700'], CHIAVE)).toBe(1);
    expect(s.err.join('\n')).toMatch(/#1996: non so la priorità di adesso/);
    expect(s.corpi.filter((c) => c.op === 'priorita').map((c) => c.dati)).toEqual([
      { numero: '6', priorita: 2 }, { numero: '3350.2', priorita: 1 }, { numero: '3385', priorita: 0 },
    ]);
    expect(s.corpi.filter((c) => c.op === 'archivia').map((c) => c.dati)).toEqual([{ numero: '3385', doppioneDi: '700' }]);
    // Alzare a 3 un illeggibile resta aperto, come prima.
    expect(await M.main(['priorita', '1996', '3'], CHIAVE), s.err.join('\n')).toBe(0);
  } finally {
    s.chiudi();
  }
});
