// Il motivo di un cambio di modello annullato si salva con tutte le sue parole, e senza il biglietto.
import { test, expect } from '@playwright/test';
import { comandoModelli } from '../../../scripts/lib/manutentoreModelli.mjs';

const motivo = async (parole) => {
  let dati = null;
  await comandoModelli(['modelli', 'annulla', 'models.chat', ...parole], {
    chiama: async (_, op, d) => { dati = d; return { ok: true }; }, cred: {}, stdin: async () => '', esito: () => 0,
  });
  return dati.motivo;
};

test('r4 le parole con due trattini restano nel motivo', async () => {
  expect(await motivo(['non', 'usare', '--force', 'coi', 'modelli'])).toBe('non usare --force coi modelli');
});

test('r4 il biglietto non finisce nel motivo', async () => {
  expect(await motivo(['costa', 'il', 'doppio', '--ticket', 'BIGLIETTO'])).toBe('costa il doppio');
});
