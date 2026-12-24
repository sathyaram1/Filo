import { test, expect } from '../../fixtures/electron.mjs';
import { proposte } from './aiuto.mjs';

const FUNZIONA = 'No, funziona anche sui PDF: premi Ctrl e + per ingrandire, oppure tieni premuto Ctrl e usa la rotella del mouse.';

test('r3 chi chiede conferma del guasto con altre parole, e si sente dire che funziona, non vede il riquadro', async ({ app }) => {
  test.setTimeout(120_000);
  const frasi = ['lo zoom non funziona sui pdf, corretto?', 'lo zoom non funziona sui pdf, è così?', 'lo zoom non funziona sui pdf, o mi sbaglio?',
    'lo zoom non funziona sui pdf, sulle immagini e sui video?'];
  const esiti = await proposte(app, frasi.map((f) => [f, FUNZIONA]));
  expect(Object.entries(esiti).filter(([, v]) => v !== null)).toEqual([]);
});
