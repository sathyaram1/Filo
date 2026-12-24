// Sentinella dei due principi dell'owner aggiunti a filo_design.txt (#2399 «tutto è un'app», #2381 «chi decide»): con le
// sue parole, al loro posto, e il criterio che ne deriva arriva a chi scrive e a chi verifica.

import '../helpers/senzaSessione.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { readRoleInstructions } = await import('../../scripts/dispatch.mjs');

const APP = "ogni strumento di filo (editor, cerca, bluetooth, wi-fi, volume…) è un'app, non un riquadro a sé. un'app ha tre misure: piccola, dove sta (una voce, un'icona, che si può trascinare altrove); una colonna, quando serve più spazio; la pagina intera. passa da una misura all'altra quando serve, e l'utente può spostarla. prima di costruire un riquadro a comparsa chiediti se non debba essere un'app che si allarga.";
const DECIDE = [
  "se una scelta la può fare il modello, la fa il modello. il modello ha davanti il contesto: cosa ha scritto l'utente, cosa è successo prima, cosa sa fare filo. una regola scritta nel codice (parole chiave, espressioni regolari, soglie sul testo, euristiche su cosa \"voleva\" l'utente) vede solo un pezzo e sbaglia proprio nei casi che non aveva previsto. è la bitter lesson, ed è il punto \"abbiamo già l'AGI\" di filo_filosofia.txt.",
  "il codice dà al modello le informazioni per scegliere invece di scegliere al suo posto (es. \"questa funzione l'hai già segnalata ieri\" nell'esito di uno strumento), e tiene solo i limiti larghi contro gli errori in serie (un tetto al giorno, un giro a vuoto).",
  "eccezioni, ognuna scritta nel codice col suo perché: una scelta banale dove la latenza conta (chiudere il turno dopo un'azione semplice invece di richiamare il modello); la sicurezza, dove un controllo deve reggere anche se il modello è stato ingannato da una pagina; un costo misurato che la scelta non ripaga.",
  "esempio: le segnalazioni automatiche decise da regole sul testo della risposta scattavano su messaggi di sola discussione e si ripetevano; ora le decide il modello (#2348, #2371).",
];

const design = readFileSync(join(ROOT, 'filo_design.txt'), 'utf8');
const righe = design.split('\n');
const titoli = righe.filter((r) => r.length > 7 && /^[A-ZÀ-Ý]/.test(r) && !/[a-zà-ý]{2}/.test(r.replace('è', '')));

test('«tutto è un\'app» sta subito dopo «ideale, poi approssimazione», con le parole dell\'owner', () => {
  assert.ok(!design.includes('\r'), 'filo_design.txt deve restare in LF');
  const i = righe.indexOf("TUTTO È UN'APP");
  assert.ok(i > 0, 'manca la sezione');
  assert.equal(titoli[titoli.indexOf("TUTTO È UN'APP") - 1], 'IDEALE, POI APPROSSIMAZIONE');
  assert.equal(righe[i + 1], APP, 'il testo dell\'owner è stato riscritto');
});

test('la sezione e il pattern della colonna si rimandano a vicenda', () => {
  const sezione = design.slice(design.indexOf("TUTTO È UN'APP"), design.indexOf('\nINTERATTIVITA'));
  const file = /patterns\/[a-z0-9-]+\.md/.exec(sezione)?.[0];
  assert.ok(file && existsSync(join(ROOT, file)), `il rimando non porta a un pattern: ${file}`);
  const voce = readFileSync(join(ROOT, 'PATTERNS.md'), 'utf8').split('\n').find((r) => r.includes(`(${file})`));
  assert.match(voce, /`filo_design\.txt` § TUTTO È UN'APP/);
});

test('«chi decide» sta fra la gestione dei modelli e la personalizzazione, con le parole dell\'owner', () => {
  const titolo = 'CHI DECIDE: IL MODELLO, NON IL CODICE';
  const i = righe.indexOf(titolo);
  assert.ok(i > 0, 'manca la sezione');
  const t = titoli.indexOf(titolo);
  assert.deepEqual([titoli[t - 1], titoli[t + 1]], ['GESTIONE DEI MODELLI', 'PERSONALIZZAZIONE']);
  assert.deepEqual(righe.slice(i + 1, i + 1 + DECIDE.length), DECIDE, 'il testo dell\'owner è stato riscritto');
});

test('il criterio «Chi decide» arriva a chi scrive e a chi verifica, col rimando alla sezione', () => {
  for (const [ruolo, opts] of [['new-work', {}], ['verifier', { scope: 'pieno' }]]) {
    const t = readRoleInstructions(ruolo, opts).replace(/\s+/g, ' ');
    assert.ok(t.includes('**Chi decide.** Una scelta che il modello può fare col contesto non la fa il codice (`filo_design.txt` § CHI DECIDE). '
      + 'Una regola sul testo, una parola chiave o una soglia messe al posto del modello sono un rilievo, salvo le eccezioni scritte lì.'), ruolo);
  }
});
