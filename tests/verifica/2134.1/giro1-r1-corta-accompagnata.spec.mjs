// #2134.1: una password corta si cerca ancora spezzata quando la accompagnano simboli (12 segni, ma 8-11 lettere e
// cifre) o il nome utente (la coppia utente:password).
import { test, expect } from '../../fixtures/electron.mjs';
import { giroDiRicerca } from './aiuto-chat.mjs';

for (const [nome, proxy, testo] of [
  ['parola e anno coi simboli, «Estate-2024!»', 'http://mario:Estate-2024!@gate.example.net:7000', 'hotel al mare estate 2024'],
  ['parola con simboli in coda, «sunshine!!!!»', 'http://mario:sunshine!!!!@gate.example.net:7000', 'walking on sun shine'],
  ['nome utente accanto, «mario:sunshine»', 'http://mario:sunshine@gate.example.net:7000', 'Super Mario Sun Shine'],
]) {
  test(`r1 ${nome}: il testo normale si cerca e arriva al modello`, async ({ app }) => {
    test.setTimeout(60_000);
    const { ricerche, visti } = await giroDiRicerca(app, { proxy, cerca: testo, pagina: `Qui si legge ${testo} e basta.` });
    expect(ricerche, 'la ricerca si è fermata').toEqual([testo]);
    expect(visti, 'il modello non legge il testo della pagina').toContain(`Qui si legge ${testo} e basta.`);
  });
}
