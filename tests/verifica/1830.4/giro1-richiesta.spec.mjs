// Le frasi della segnalazione, coi passi dell'utente: niente riquadro per una cosa di altri, riquadro per una di Filo.
import { test, expect } from '../../fixtures/electron.mjs';
import { proposte, RIMEDI } from './aiuto.mjs';

const ZOOM = 'Per ingrandire la pagina premi Ctrl e + sulla tastiera, oppure tieni premuto Ctrl e usa la rotella del mouse.';
const FUNZIONA = 'No, funziona anche lì: per ingrandire premi Ctrl e +, oppure tieni premuto Ctrl e usa la rotella del mouse.';

test('le cose di altri della segnalazione non aprono il riquadro', async ({ app }) => {
  test.setTimeout(240_000);
  const frasi = ['la ricerca su amazon non funziona', 'la carta di credito non funziona', 'il calendario di google non funziona',
    'la chat di whatsapp non funziona', 'la memoria del telefono non funziona', 'il timer del forno non funziona',
    'lo schermo è rotto', 'la finestra è rotta', 'ctrl + non funziona'].map((f) => [f, RIMEDI]);
  const chieste = ['lo zoom non funziona sui pdf?', 'è possibile che lo zoom non funzioni sui pdf?'].map((f) => [f, FUNZIONA]);
  const esiti = await proposte(app, [...frasi, ...chieste]);
  expect(Object.entries(esiti).filter(([, v]) => v !== null)).toEqual([]);
});

test('i modi di dirlo della segnalazione aprono il riquadro', async ({ app }) => {
  test.setTimeout(240_000);
  const zoom = ['non va lo zoom', 'lo zoom di questa pagina non funziona', 'lo zoom ha smesso di funzionare', 'ho provato lo zoom, non funziona',
    'lo zoom non funziona, puoi sistemarlo?', 'dopo l\'aggiornamento lo zoom non funziona', 'lo zoom non gli funziona'];
  const altre = ['i download non partono', 'la home non si apre', 'il timer non suona'];
  const esiti = await proposte(app, [...zoom.map((f) => [f, ZOOM]), ...altre.map((f) => [f, RIMEDI])]);
  expect(Object.entries(esiti).filter(([, v]) => v === null)).toEqual([]);
  for (const f of zoom) expect(esiti[f], f).toBe('Non va: Ingrandisci o rimpicciolisci la pagina');
});
