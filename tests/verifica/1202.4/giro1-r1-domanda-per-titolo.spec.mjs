// #1202.4 giro 1, r1: la domanda di un rilievo messo da parte si sceglie dal solo titolo. Non apre Filo, non va in rete.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';

const L = await import('../../../scripts/lib/domande-locali.mjs');
const O = await import('../../../scripts/lib/orchestratore.mjs');

const domanda = (titolo) => ({
  titolo, priorita: 'quando_puoi', collegamenti: [], consiglio: { opzione: 0, perche: 'Serve.' },
  opzioni: [
    { testo: 'Sì', pro: 'Più rapido.', contro: 'Un giro.', azione: { tipo: 'riprendi', feedbackId: 'LAVORO' } },
    { testo: 'No', pro: 'Niente lavoro.', contro: 'Resta lento.', azione: { tipo: 'archivia', feedbackId: 'LAVORO' } },
  ],
});
const rilievo = (text, titolo) => ({ level: 1, sede: 'i', decision: true, priority: 1, text, domanda: domanda(titolo) });

function banco(derived) {
  const x = { stato: { r: { feedbackId: 'fid7', derived } }, mandate: [], righe: [] };
  x.domande = (args) => L.comandoDomande({
    args, ramo: 'r', root: '/x', leggi: () => x.stato, scrivi: (s) => { x.stato = s; }, fuori: () => '',
    lancia: (d) => { x.mandate.push([d.titolo, d.opzioni[0].azione.feedbackId]); return { code: 0, out: `OK: domanda D-${x.mandate.length} aperta (fidata).` }; },
    log: (r) => x.righe.push(r), errore: (r) => x.righe.push(r),
  });
  return x;
}

test('r1 due rilievi messi da parte con la domanda dallo stesso titolo: si aprono tutte e due, ognuna sul suo feedback', async () => {
  const x = banco([rilievo('Il menu è lento: un indice?', 'Indice nel menu?'), rilievo('Con molte voci il menu è lento: indice?', 'Indice nel menu?')]);
  const p = O.nuovaPratica({ num: 7, slug: 'sette' });
  let n = 1000;
  const dep = {
    percorsi: { wt: () => '/r/sette' }, verifica: () => ({ entry: x.stato.r }),
    esegui: async (_c, a) => (/claude-feedback/.test(a[0]) ? { code: 0, out: `Aperto #${++n}` } : { code: x.domande(a.slice(2)), out: x.righe.join('\n') }),
  };
  await O.apriDerivatiDi(dep, p);
  expect(await O.apriDomandeDi(dep, p), 'il lavoro resta con domande che nessun ritentativo apre').toBe(0);
  expect(x.mandate).toEqual([['Indice nel menu?', '#1001'], ['Indice nel menu?', '#1002']]);
});

test('r1 il comando stampato a chi guida, incollato in una shell, apre la domanda anche con le virgolette nel titolo', () => {
  const f = rilievo('Il tasto Salva resta?', 'Il tasto "Salva" resta?');
  const x = banco([f]);
  const comando = L.comandoAParte(f).replace('<numero del feedback>', '1001').replace(L.COMANDO_DOMANDE, `'${process.execPath}' -e 'console.log(JSON.stringify(process.argv.slice(1)))' --`);
  const args = JSON.parse(execFileSync('bash', ['-c', comando], { encoding: 'utf8' }));
  expect(x.domande(args), x.righe.join('\n')).toBe(0);
  expect(x.mandate).toEqual([['Il tasto "Salva" resta?', '#1001']]);
});
