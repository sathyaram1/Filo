// Le porte dei quattro rilievi del giro 1, ri-provate nell'app vera: devono restare chiuse.
import { test, expect } from '../../fixtures/electron.mjs';
import { proposte, RIMEDI } from './aiuto.mjs';

const COME = 'Lo zoom funziona con Ctrl e +: premi i due tasti insieme per ingrandire, oppure usa la rotella del mouse.';
const mute = (esiti) => Object.entries(esiti).filter(([, v]) => v === null).map(([f]) => f);

test('una funzione detta col suo nome comune, un guasto con una domanda accanto, il passato: il riquadro si apre', async ({ app }) => {
  test.setTimeout(300_000);
  const nomi = ['la barra degli indirizzi', 'la pagina delle impostazioni', 'il correttore ortografico', 'la dettatura vocale', 'il tasto spiega',
    'il tasto traduci', 'il tasto indietro', 'la modalità scura', 'la ricerca nella pagina', 'il controllo del volume'].map((n) => `${n} non funziona`);
  const passato = ['il timer non ha suonato', 'il download non è partito', 'la home non si è aperta', 'lo zoom nn funziona', 'il timer che ho messo non suona'];
  const domande = ['lo zoom non funziona, che faccio?', 'lo zoom non funziona, puoi sistemarlo?'];
  const esiti = await proposte(app, [...[...nomi, ...passato].map((f) => [f, RIMEDI]), ...domande.map((f) => [f, COME])]);
  expect(mute(esiti)).toEqual([]);
});

test('una cosa di altri che non si apre o non risponde non apre il riquadro', async ({ app }) => {
  test.setTimeout(120_000);
  const frasi = ['il cancello non si apre', 'l\'assistenza non risponde', 'la cartella condivisa non si apre', 'il conto non si apre',
    'la lettura del contatore non funziona', 'la chat della banca non funziona'];
  const esiti = await proposte(app, frasi.map((f) => [f, RIMEDI]));
  expect(Object.entries(esiti).filter(([, v]) => v !== null)).toEqual([]);
});
