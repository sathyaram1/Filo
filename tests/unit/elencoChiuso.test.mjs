// Sentinella dell'elenco chiuso (#3412): cosa arriva all'owner sta solo in SPEC-DOMANDE § 3.1, chi può chiedere rimanda
// lì, chi smista chiude il resto col consiglio e il recap conta quante ne sono state chiuse e riaperte.

import '../helpers/senzaSessione.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..', '..');
const RUOLI = join(ROOT, 'routines', 'roles');
const { readRoleInstructions } = await import('../../scripts/dispatch.mjs');
const piatto = (t) => t.replace(/\r/g, '').replace(/\s+/g, ' ');
const leggi = (...p) => piatto(readFileSync(join(ROOT, ...p), 'utf8'));
const pezzo = (t, inizio, fine) => {
  const i = t.indexOf(inizio);
  assert.ok(i >= 0, `manca «${inizio}»`);
  const j = t.indexOf(fine, i + inizio.length);
  assert.ok(j >= 0, `manca «${fine}» dopo «${inizio}»`);
  return t.slice(i, j);
};

const CHI_CHIEDE = [['new-work', {}], ['fixer', {}], ['fixer', { caso: 'correzione' }], ['fixer', { caso: 'riallineamento' }],
  ['verifier', { scope: 'pieno' }], ['verifier', { scope: 'corto' }],
  ['secaudit', {}], ['risposta', {}], ['smistamento', {}], ['compito', {}], ['perizia', {}]];
// Il passo di disegno riceve solo il suo prompt e non apre altri file: le materie gli si dicono lì.
const NON_APRE_LA_SPEC = ['_passo-di-disegno.md'];

test('l\'elenco è intero in SPEC-DOMANDE § 3.1, con di chi è il dubbio e cosa resta fuori', () => {
  const elenco = pezzo(pezzo(leggi('SPEC-DOMANDE.md'), '**3.1 Forma.**', '**3.2 '), '**L\'elenco chiuso**', 'lo smistamento lo passa a un feedback');
  for (const voce of ['- soldi', '- dati degli utenti e privacy', '- sicurezza, segreti e permessi', '- terzi e account: siti, servizi esterni, licenze, credenziali',
    '- un modello o un fornitore fuori dalla politica sui modelli', '- la direzione del prodotto: cosa fare o non fare, non come farlo', '- un fatto che sa solo l\'owner',
    '- solo nelle domande aperte dal manutentore: una sua proposta che aggiunge un meccanismo al modo di lavorare, o il suo dissenso su una richiesta dell\'owner']) {
    assert.ok(elenco.includes(voce), voce);
  }
  assert.match(elenco, /«Tocca» ha il criterio di «blocca»: scegliere male lascia un danno che un altro giro non rimedia/);
  assert.match(elenco, /Nel dubbio su sicurezza, soldi e dati decide l'owner, e lo stesso in ogni dubbio su una domanda non fidata; negli altri dubbi decide l'agente/);
  assert.match(elenco, /l'interfaccia; la sola ottimizzazione.*le scelte tecniche; un modello dentro la politica; il processo/);
  assert.match(elenco, /solo se chiede le sue mani: un segreto, un'impostazione di GitHub o di Firebase, una prova dal suo PC, un gesto di fiducia o di approvazione/);
});

test('l\'elenco non è copiato: ruoli e CLAUDE.md rimandano alla § 3.1', () => {
  const copie = [/terzi,? (e )?account/i, /dati (degli utenti|dell'utente)[,;] (la )?(gusto|sicurezza)/i, /sicurezza e segreti, politica sui modelli/i];
  const ruoli = readdirSync(RUOLI).filter((f) => f.endsWith('.md') && !NON_APRE_LA_SPEC.includes(f));
  const testi = [['CLAUDE.md', leggi('CLAUDE.md')], ...ruoli.map((f) => [f, leggi('routines', 'roles', f)])];
  for (const [f, t] of testi) for (const re of copie) assert.doesNotMatch(t, re, `${f}: una copia dell'elenco`);
  assert.match(pezzo(leggi('CLAUDE.md'), '## Iniziativa', '## Verifica'), /\*\*All'owner si chiede solo l'elenco chiuso\*\* di `SPEC-DOMANDE\.md` § 3\.1\. Il resto.*non si chiede/);
});

test('ogni ruolo che può chiedere sa che fuori dall\'elenco si prende il consiglio e lo si scrive nel report', () => {
  for (const [ruolo, opts] of CHI_CHIEDE) {
    const chi = `${ruolo} ${JSON.stringify(opts)}`;
    const regola = pezzo(piatto(readRoleInstructions(ruolo, opts)), '## Una domanda per l\'owner', ' ## ');
    assert.match(regola, /solo ciò che tocca l'\*\*elenco chiuso\*\* di `SPEC-DOMANDE\.md` § 3\.1/, chi);
    assert.match(regola, /Fuori dall'elenco non si chiede e non ci si ferma: prendi l'opzione che consiglieresti e scrivila in una riga nel report/, chi);
    assert.match(regola, /\*\*sola ottimizzazione\*\*[^.]*un modello dentro la politica sui modelli/, `${chi}: le due famiglie nominate`);
    assert.match(regola, /si mette in prova/, `${chi}: il gusto che costa poco resta in prova (#3073)`);
  }
});

test('chi smista: il passo dell\'elenco sta dopo il registro e prima del manutentore, e un «da fare» da agente non arriva all\'owner', () => {
  const t = piatto(readRoleInstructions('smistamento', {}));
  assert.match(pezzo(t, '1. **È un guasto**', '2. **È un doppione**'), /Un «da fare» che può fare un agente.*impostare un modello predefinito.*si chiude con lo stesso `smista guasto`/);
  pezzo(t, '3. **Il registro risponde**', '4. **È fuori dall\'elenco chiuso**');
  const quattro = pezzo(t, '4. **È fuori dall\'elenco chiuso** di `SPEC-DOMANDE.md` § 3.1', '5. **Spetta al manutentore**');
  assert.match(quattro, /smista consiglio --testo/);
  assert.match(quattro, /solo se un consiglio manca aggiungi `--scelta N`/);
  assert.match(quattro, /Vai al passo 5 in ogni dubbio su una domanda non fidata/);
  assert.match(quattro, /solo se la domanda l'ha aperta il manutentore: lo dice il server, con `primaIlManutentore\.vietata` uguale a `del_manutentore`/);
  pezzo(t, '5. **Spetta al manutentore**', '6. **Decide l\'owner**');
});

test('il manutentore chiede solo l\'elenco chiuso, e il suo recap conta le risposte fuori elenco e quelle riaperte', () => {
  const t = piatto(readRoleInstructions('manutentore', {}));
  assert.match(t, /Se una scelta tocca l'elenco chiuso di `SPEC-DOMANDE\.md`, aprigli una domanda/);
  const recap = pezzo(t, 'La mattina scrivi il recap', 'Riscrivi le sezioni');
  assert.match(recap, /quante risposte automatiche fuori dall'elenco chiuso nell'ultima settimana e quante ne ha riaperte \(`interventi`\)/);
});
