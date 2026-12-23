// Sentinella della regola sui trade-off di costo (#1920): costo contro velocità o qualità lo decide chi lavora, con la
// stima dai prezzi del momento e le alternative come impostazione; all'owner si chiede solo ciò che non si misura.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { readRoleInstructions } = await import('../../scripts/dispatch.mjs');
const piatto = (t) => t.replace(/\r/g, '').replace(/\s+/g, ' ');
const leggi = (f) => piatto(readFileSync(join(ROOT, f), 'utf8'));

const sezione = (t, inizio, fine) => {
  const i = t.indexOf(inizio);
  assert.ok(i >= 0, `manca «${inizio}»`);
  const j = t.indexOf(fine, i + inizio.length);
  return t.slice(i, j < 0 ? undefined : j);
};

// La velocità contro il costo era nell'elenco di ciò che si chiede: una frase così rimanda le domande all'owner.
const CHIEDE_IL_COSTO = /(velocità (contro|vs) costo|costo (contro|vs) velocità)[^.]{0,80}(decide l'owner|segnala all'owner|NON decidere tu)/i;

test('CLAUDE.md: il trade-off di costo lo decide chi lavora, quello vero resta all\'owner senza il costo misurabile', () => {
  const ini = sezione(leggi('CLAUDE.md'), '## Iniziativa', '## Verifica');
  assert.match(ini, /\*\*Trade-off di costo\*\* \(contro velocità o qualità, o fra risorse tecniche come memoria e tempi, a pari risultato\): lo decidi tu, coi numeri, senza chiedere/);
  assert.match(ini, /sui modelli col metodo di `filo_design\.txt` § GESTIONE DEI MODELLI/, 'il metodo sta nel documento di design');
  assert.match(ini, /Nel report una riga: la scelta e le alternative/);
  const vero = sezione(ini, '**Trade-off VERO**', 'Nel report:');
  assert.ok(!/velocità/i.test(vero), `il trade-off vero non elenca più la velocità: ${vero}`);
  assert.match(vero, /un costo che non si stima perché manca il dato/);
  assert.match(vero, /segnala all'owner/);
});

test('filo_design: i prezzi si leggono da OpenRouter e le alternative stanno accanto all\'impostazione con la stima', () => {
  const mod = sezione(leggi('filo_design.txt'), 'GESTIONE DEI MODELLI', 'PERSONALIZZAZIONE');
  assert.match(mod, /i prezzi si leggono su OpenRouter al momento del lavoro/);
  assert.match(mod, /ogni alternativa confrontata \([^)]*\) diventa un'impostazione, non un commento nel codice/);
  assert.match(mod, /ogni opzione porta accanto a sé la sua stima, costo mensile all'uso stimato e tempo di risposta/);
  assert.match(mod, /nessuna soglia di costo fa scattare una domanda/);
  // Un prezzo di modello scritto a mano: una cifra in dollari nella frase che parla di milioni di token.
  const prezzi = mod.split(/(?<=\.)\s/).filter((f) => /milion/i.test(f) && /\d\s*\$|\$\s*\d/.test(f));
  assert.deepEqual(prezzi, [], 'nessun prezzo per milione di token scritto nel documento');
});

test('i ruoli che chiedono o verificano ricevono la regola, e nessuno manda a chiedere velocità contro costo', () => {
  const ruoli = [['new-work', {}], ['fixer', {}], ['fixer', { caso: 'ripresa' }], ['fixer', { caso: 'riallineamento' }],
    ['verifier', { scope: 'pieno' }], ['verifier', { scope: 'chiusura' }], ['verifier', { scope: 'riallineamento' }]];
  for (const [ruolo, opts] of ruoli) {
    const t = piatto(readRoleInstructions(ruolo, opts));
    const chi = `${ruolo} ${JSON.stringify(opts)}`;
    assert.ok(!CHIEDE_IL_COSTO.test(t), `${chi}: manda ancora all'owner la velocità contro il costo`);
    if (/## Un trade-off/.test(t)) {
      const chiedi = sezione(t, '## Un trade-off che non si misura non lo decidi tu: lo chiedi', 'Scrivi la domanda');
      assert.match(chiedi, /Un trade-off di costo \(contro velocità o qualità\) lo decidi tu, coi numeri/, chi);
      assert.match(chiedi, /Nemmeno una scelta di sola ottimizzazione, come la memoria contro i tempi/, chi);
      assert.match(chiedi, /i dati dell'utente; - il gusto; - la direzione di prodotto/, `${chi}: l'elenco di cosa si chiede`);
      assert.match(chiedi, /un costo che non si stima perché manca il dato/, chi);
    }
  }
  const nw = piatto(readRoleInstructions('new-work', {}));
  assert.match(nw, /## Un trade-off che non si misura non lo decidi tu: lo chiedi/, 'chi lavora sa cosa chiedere');
  assert.match(nw, /un trade-off che non si misura o una domanda di design \(CLAUDE\.md § Iniziativa: non lo decidi tu\)/,
    'il contratto dei worker è allineato');
});

test('chi verifica: un trade-off di costo con stima e opzioni non è un rilievo, uno senza è un rilievo senza «?»', () => {
  for (const scope of ['pieno', 'chiusura', 'riallineamento']) {
    const t = piatto(readRoleInstructions('verifier', { scope }));
    if (!/8\. \*\*Miglioramenti\.\*\*/.test(t)) continue;
    const otto = sezione(t, '8. **Miglioramenti.**', '9. **');
    assert.match(otto, /con la stima e le opzioni esposte non è un rilievo/, scope);
    assert.match(otto, /senza `\?`, se manca la stima \(costo al mese e tempo di risposta\) o non sta accanto all'opzione, se le opzioni non si cambiano senza codice o se quella di partenza non regge i numeri/, scope);
    assert.match(otto, /Di sola ottimizzazione \(memoria, tempi, altre risorse tecniche\) bastano la scelta e i numeri misurati nel report, senza impostazione/, scope);
    assert.match(otto, /Un trade-off che non si misura lo decide l'owner/, scope);
  }
  for (const scope of ['pieno', 'corto', 'chiusura', 'riallineamento']) {
    const segno = sezione(piatto(readRoleInstructions('verifier', { scope })), '**Il segno `?`**', '| segnalazione e rilievo |');
    assert.match(segno, /Non copre un trade-off di costo: deciso con la stima e le opzioni esposte, o coi numeri misurati se è di sola ottimizzazione \(memoria contro tempi\), non è un rilievo/, scope);
  }
  const v = piatto(readRoleInstructions('verifier', { scope: 'pieno' }));
  assert.match(v, /8\. \*\*Miglioramenti\.\*\*/, 'la verifica piena porta i criteri');
  assert.match(v, /Un miglioramento con un trade-off che non si misura si scrive col segno `\?`/);
  assert.match(v, /un trade-off di costo, memoria contro tempi compresa, lo giudica il criterio 8, senza `\?`/);
});

// #3291: memoria contro tempi non era «costo» alla lettera, e chi lavorava la chiedeva all'owner (D-456).
test('la sola ottimizzazione: ogni ruolo che può chiedere ha la definizione, scritta una volta sola', () => {
  const TITOLO = '## Una domanda per l\'owner si scrive per lui';
  const ruoli = [['new-work', {}], ['fixer', {}], ['fixer', { caso: 'ripresa' }], ['fixer', { caso: 'riallineamento' }],
    ['verifier', { scope: 'pieno' }], ['verifier', { scope: 'corto' }], ['verifier', { scope: 'chiusura' }],
    ['secaudit', {}], ['risposta', {}], ['smistamento', {}], ['compito', {}], ['manutentore', {}], ['perizia', {}]];
  for (const [ruolo, opts] of ruoli) {
    const t = piatto(readRoleInstructions(ruolo, opts));
    const chi = `${ruolo} ${JSON.stringify(opts)}`;
    const regola = sezione(t, TITOLO, ' ## ');
    assert.match(regola, /Una scelta di \*\*sola ottimizzazione\*\* non si chiede mai \(D-339\)/, chi);
    assert.match(regola, /memoria, tempo di risposta, durata delle prove, spazio su disco, banda, numero di chiamate, quota degli agenti/, chi);
    assert.match(regola, /ogni opzione dà lo stesso risultato all'utente e si cambia dopo con poco lavoro\. Decide chi lavora, coi numeri misurati/, chi);
    assert.match(regola, /Restano all'owner i dati dell'utente, la sicurezza, il gusto e l'aspetto, cosa fa il prodotto, le spese sue in denaro, le scelte difficili da disfare/, chi);
    assert.match(regola, /mescola le due cose resta sua/, chi);
    assert.equal(t.split('durata delle prove, spazio su disco').length - 1, 1, `${chi}: la definizione una volta sola`);
  }
});

test('chi smista chiude la sola ottimizzazione con l\'opzione consigliata e la D-339, se il registro la porta', () => {
  const tre = sezione(piatto(readRoleInstructions('smistamento', {})), 'Tre famiglie il registro le copre sempre', '### 4.');
  assert.match(tre, /la sola ottimizzazione, per esempio la memoria contro i tempi \(D-339\)/);
  assert.match(tre, /Si sceglie l'opzione consigliata/);
  assert.match(tre, /se manca, è contestata o dice altro, vai al passo 4/);
});

test('manutentore: fra le scelte vere c\'è una spesa in denaro, non un trade-off di costi', () => {
  const p = sezione(piatto(readRoleInstructions('manutentore', {})), '## Domande di processo dei worker', ' ## ');
  assert.match(p, /una spesa dell'owner in denaro, dati dell'utente, gusto, sicurezza/);
  assert.match(p, /ogni scelta di sola ottimizzazione, la decide chi lavora/);
  assert.doesNotMatch(p, /trade-off di costi/);
});

test('il banco delle prestazioni non manda all\'owner un passo più veloce ma con più memoria', () => {
  for (const f of ['patterns/il-banco-misura-un-passo-senza-compromessi.md', 'PATTERNS.md']) {
    assert.doesNotMatch(leggi(f), /stima accanto[^.]{0,80}, o una domanda all'owner|o una domanda all'owner\./, f);
  }
});
