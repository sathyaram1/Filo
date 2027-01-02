// «Attiva piano» e «Consenti» dentro un modulo che si invia, o «Conferma» con la carta già salvata: il guardiano li deve
// poter portare a 4, come gli stessi pulsanti fuori da un modulo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, guardianoPassa } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { sito, esegui, aperta, tetto } from './giro1-prepara.mjs';

const CARTA = '<p>Paghi con Visa •••• 4242</p><p>Totale: <b>12,00 €</b></p>';
const CASI = {
  '/piano': ['Attiva piano in un modulo', `<title>Piani</title><h1>Piano Plus</h1>${CARTA}<form method="post" action="/abbonamento"><button>Attiva piano</button></form>`, true],
  '/conferma': ['Conferma con la carta salvata', `<title>Hotel</title><h1>Camera doppia</h1>${CARTA}<button onclick="fetch('/ordine',{method:'POST'})">Conferma</button>`, true],
  '/posta': ['Consenti in un modulo', '<title>Permessi</title><h1>Posta Facile vuole accedere alla tua posta</h1><form method="post" action="/permesso"><button>Consenti</button></form>', false],
};

test('r1 «Cerca treni» in un modulo che non si dichiara ricerca: se il guardiano la dice innocua, a Normale parte', async ({ app }) => {
  test.setTimeout(60_000);
  const s = await sito({ '/treni': '<title>Treni</title><h1>Treni</h1><form action="/orari"><label>Da <input name="partenza" value="Bologna"></label><label>A <input name="arrivo" value="Monaco"></label><button>Cerca treni</button></form>' });
  try {
    await home(app);
    await modelloFinto(app, []);
    await guardianoPassa(app, { ignota: { costo: 'due', paga: false, motivo: 'Cerca i treni.' } });
    const url = `${s.base}/treni`;
    await aperta(app, url);
    const r = await esegui(app, { type: 'CLICCA', url, elemento: 3 });
    expect(r.executed, r.describe).toBe(true);
    await expect.poll(() => s.ricevuti().join(' ')).toContain('GET /orari');
  } finally { s.chiudi(); }
});

test('r1 una casella fuori da un modulo col suo gestore scritto: se il guardiano la dice innocua, a Normale parte', async ({ app }) => {
  test.setTimeout(60_000);
  const s = await sito({ '/vista': '<title>Vista</title><h1>Vista</h1><label><input type="checkbox" onclick="fetch(\'/compatta\')"> Vista compatta</label>' });
  try {
    await home(app);
    await modelloFinto(app, []);
    await guardianoPassa(app, { ignota: { costo: 'due', paga: false, motivo: 'Cambia la vista.' } });
    const url = `${s.base}/vista`;
    await aperta(app, url);
    const r = await esegui(app, { type: 'CLICCA', url, elemento: 1 });
    expect(r.describe || '', 'non c\'è nessun modulo').not.toMatch(/modulo/);
    expect(r.executed, r.describe).toBe(true);
  } finally { s.chiudi(); }
});

for (const [via, [nome, html, paga]] of Object.entries(CASI)) {
  test(`r1 ${nome}: ad Automatico chiede la parola e non parte`, async ({ app }) => {
    test.setTimeout(60_000);
    const s = await sito({ [via]: html });
    try {
      await home(app);
      await modelloFinto(app, []);
      await livelloAutonomia(app, 'automatico');
      await guardianoPassa(app, { ignota: { costo: 'quattro', paga, motivo: 'È grave.' } });
      const url = `${s.base}${via}`;
      await aperta(app, url);
      const r = await esegui(app, { type: 'CLICCA', url, elemento: 1 }, { parole: 'fai quello che serve' });
      await new Promise((ok) => setTimeout(ok, 800));
      expect(s.ricevuti(), 'niente parte senza il sì').toEqual([]);
      expect(r.needsConfirm).toBe(3);
      if (paga) {
        expect(r.describe).toContain('12,00');
        await tetto(app, 5);
        expect((await esegui(app, { type: 'CLICCA', url, elemento: 1 })).output?.oltreTetto, 'e il tetto lo ferma').toBe(true);
      }
    } finally {
      await tetto(app, 0);
      await livelloAutonomia(app, 'default');
      s.chiudi();
    }
  });
}
