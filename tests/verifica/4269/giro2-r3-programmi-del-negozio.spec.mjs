// r3 — un programma preso dal Microsoft Store è installato: «togli Spotify» non può rispondere che non c'è.
import { test, expect } from '../../fixtures/electron.mjs';
import { windowsFinto, proponi } from './finto.mjs';

test('r3 «togli Spotify», installato dal Microsoft Store, lo trova', async ({ app }) => {
  await windowsFinto(app, { installati: [], negozio: ['SpotifyAB.SpotifyMusic', 'king.com.CandyCrushSaga'] });
  for (const nome of ['Spotify', 'Candy Crush']) expect((await proponi(app, { nome })).testo).not.toContain('non trovo');
});
