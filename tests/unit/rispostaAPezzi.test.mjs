// La risposta scritta in più giri (#1167.2, #1921.4): i pezzi si uniscono senza ripetersi e senza perdere niente, anche
// mentre l'ultimo sta arrivando, e le note al sistema fra quadre non restano. Il ciclo vero: tests/chat-risposta-ripetuta.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'rispostaAPezzi.js'));
const { unisci, riprendeDallaCoda, senzaNotaAlSistema } = globalThis.SN_RISPOSTA_A_PEZZI;

const TARI = 'Hai pagato 305,40 € di TARI per il 2026, in due rate.';
const BOTTONE = 'Ti ho messo il bottone per aprirlo.';
const TESTA = 'Le tue chat le leggi solo tu: stanno sul tuo computer.';
const PROTEZIONI = 'Ho già acceso le protezioni che servono: niente password ai modelli.';
const RITORNO = 'Torniamo a noi: cosa ci fai col computer, di solito? Lavoro, studio, svago?';
const volte = (t, x) => t.split(x).length - 1;

test('il giro dopo ripete la risposta, uguale o cominciando con lei: una volta sola, e il seguito resta', () => {
  assert.equal(unisci([TARI, TARI]), TARI);
  assert.equal(unisci([TARI, `**${TARI}**`]), TARI);
  assert.equal(unisci([TARI, `${TARI} ${BOTTONE}`]), `${TARI} ${BOTTONE}`);
  assert.equal(unisci([TARI, `${TARI}\n\n${BOTTONE}`]), `${TARI}\n\n${BOTTONE}`);
  assert.equal(unisci(['Hai pagato 305,40 €', 'Hai pagato 305,40 €. Vuoi altro?']), 'Hai pagato 305,40 €. Vuoi altro?');
  assert.equal(unisci([TARI, `Ecco la risposta: ${TARI} ${BOTTONE}`]), `Ecco la risposta: ${TARI} ${BOTTONE}`);
});

test('ripete solo la coda, o un pezzo in mezzo: la bolla li dice una volta', () => {
  const nota = `${TESTA}\n\n${PROTEZIONI}\n\n${RITORNO}`;
  assert.equal(unisci([nota, `${PROTEZIONI}\n\n${RITORNO}`]), nota);
  assert.equal(unisci([nota, `${PROTEZIONI}\n\n${RITORNO} Dimmi pure.`]), `${nota} Dimmi pure.`);
  assert.equal(unisci([nota, RITORNO]), nota);
  const conAltro = unisci([nota, `Un'aggiunta: puoi cancellarle.\n\n${PROTEZIONI}\n\n${RITORNO}`]);
  assert.equal(conAltro, `${nota}\n\nUn'aggiunta: puoi cancellarle.`);
  assert.equal(unisci([`${TARI} La seconda rata scade a dicembre.`, `${TARI} ${BOTTONE}`]),
    `${TARI} La seconda rata scade a dicembre.\n\n${BOTTONE}`);
});

test('una cosa diversa, anche simile, resta intera', () => {
  for (const [a, b] of [
    [TARI, BOTTONE],
    ['Hai pagato 305,40 €?', 'Hai pagato 305,40 €.'],
    ['Il saldo è -5 €.', 'Il saldo è 5 €.'],
    ['La visita di martedì mattina è dal dott. Bianchi.', 'La visita di martedì mattina è dal dott. Rossi.'],
    ['Ecco le città:\n\n- Roma\n- Milano', 'Milano è la più cara.'],
    ['### Prezzi\n\nIl piano base costa cinque euro al mese.', '### Prezzi\n\nIl piano grande costa dieci euro al mese.'],
    ['Sì, ci sono.', 'Sì'],
    ['👍', '👍🎉'],
  ]) assert.equal(unisci([a, b]), `${a}\n\n${b}`);
  assert.equal(unisci(['', null, undefined, TARI]), TARI);
  assert.equal(unisci(undefined), '');
});

test('codice e tabelle ripetuti restano interi', () => {
  const codice = 'Lancia questo comando:\n\n```\nnpm install\n\nnpm start\n```';
  const unito = unisci([codice, `${codice}\n\n${BOTTONE}`]);
  assert.equal(unito, `${codice}\n\n${BOTTONE}`);
  const coda = unisci([codice, `\`\`\`\nnpm install\n\nnpm start\n\`\`\`\n\n${BOTTONE}`]);
  assert.equal(coda, `${codice}\n\n${BOTTONE}`);
  const tabella = 'I prezzi:\n\n| piano | costo |\n|---|---|\n| base | 5 € |';
  assert.equal(unisci([tabella, `| piano | costo |\n|---|---|\n| base | 5 € |\n| grande | 9 € |`]), `${tabella}\n| grande | 9 € |`);
});

test('in diretta la ripetizione che arriva non compare mai, a nessun carattere', () => {
  const nota = `${TESTA}\n\n${PROTEZIONI}\n\n${RITORNO}`;
  for (const [a, b] of [[TARI, `${TARI} ${BOTTONE}`], [nota, `${PROTEZIONI}\n\n${RITORNO}`], [TARI, `Ti dico: è tutto qui.\n\n${TARI}`]]) {
    let prima = a.length;
    for (let i = 1; i <= b.length; i++) {
      const visto = unisci([a, b.slice(0, i)], { diretta: true });
      assert.equal(volte(visto, 'Hai pagato 305') <= 1 && volte(visto, 'Ho già acceso') <= 1, true, visto);
      assert.ok(visto.length >= Math.min(prima, a.length), 'il testo già letto non si accorcia');
      prima = visto.length;
    }
  }
  assert.equal(unisci([TARI, 'Ti ho'], { diretta: true }), `${TARI}\n\nTi ho`);
});

test('una risposta lunga non rallenta la diretta', () => {
  const lunga = Array.from({ length: 1500 }, (_, i) => `La riga numero ${i} dice una cosa sua.`).join('\n');
  const c = costoInUnita(() => unisci([lunga, `${lunga.slice(20_000)} e poi`], { diretta: true }), { tetto: 20 });
  assert.ok(c.entro, c.come);
});

test('riprendeDallaCoda: la coda della nota, non il suo inizio', () => {
  const nota = `${TESTA}\n\n${PROTEZIONI}\n\n${RITORNO}`;
  assert.equal(riprendeDallaCoda(nota, `${PROTEZIONI}\n\n${RITORNO}`), true);
  assert.equal(riprendeDallaCoda(nota, nota), false);
  assert.equal(riprendeDallaCoda(nota, BOTTONE), false);
});

test('la nota al sistema fra quadre se ne va, da sola, in testa o in coda', () => {
  const GLM = '[La risposta sopra resta quella: niente vendite di dati, e chi non vuole i contatori numerici li spegne. '
    + 'C\'è ancora il primo punto del nostro accordo, chi sei, a cosa ti serve il computer, sempre che tu abbia due minuti]';
  assert.equal(senzaNotaAlSistema(GLM), '');
  assert.equal(senzaNotaAlSistema(`*${GLM}*`), '');
  assert.equal(senzaNotaAlSistema(`${RITORNO}\n\n${GLM}`), RITORNO);
  assert.equal(senzaNotaAlSistema(`${GLM}\n\n${RITORNO}`), RITORNO);
  assert.equal(senzaNotaAlSistema(`${TARI} [Risposta già scritta sopra, non la ripeto.]`), TARI);
  for (let i = 1; i <= GLM.length; i++) assert.equal(senzaNotaAlSistema(GLM.slice(0, i), { diretta: true }), '');
});

test('segnaposti, collegamenti, note citate, codice e marcatori restano', () => {
  for (const t of [
    'Gentile cliente,\n\n[Inserisci qui il tuo nome e il numero di contratto]',
    '[La risposta alla tua domanda sopra](https://esempio.it/risposta)',
    '[[fonte: https://esempio.it | la risposta all\'utente che cercavi]]',
    '- [ ] rileggere la risposta scritta sopra',
    'Lo dice lo studio [1].',
    '```\n[risposta]\nla nota di lavoro = [risposta che resta sopra]',
    `[Nota di lavoro: la risposta resta quella] e infine ${BOTTONE}`.replace('[', 'Vedi ['),
  ]) assert.equal(senzaNotaAlSistema(t), t);
});
