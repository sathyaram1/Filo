// SPEC-CONTESTO § Le memorie (#1565): chi è l'utente e le preferenze interi, delle memorie per argomento solo l'indice
// entro il suo tetto, memoria(scrivi) che sceglie il modulo, il riordino che sposta righe senza perderne nessuna, e le
// lezioni di prima che diventano preferenze.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['constants.js', 'contenutoEsterno.js', 'quaderno.js', 'memorie.js', 'filoMemory.js', 'filoContesto.js', 'filoTrattoVivo.js']) {
  require(join(root, 'src', 'shared', f));
}

const Mm = globalThis.SN_MEMORIE;
const M = globalThis.SN_FILO_MEMORY;
const FC = globalThis.SN_FILO_CONTESTO;
const C = globalThis.SN_CONST;
const TV = globalThis.SN_TRATTO_VIVO;

function disco(iniziale = {}) {
  const store = JSON.parse(JSON.stringify(iniziale));
  globalThis.chrome = {
    storage: {
      local: {
        async get(key) { return { [key]: store[key] === undefined ? undefined : JSON.parse(JSON.stringify(store[key])) }; },
        async set(obj) { for (const [k, v] of Object.entries(obj)) store[k] = JSON.parse(JSON.stringify(v)); },
      },
    },
  };
  return store;
}

test('i tetti di serie della spec, cambiabili come gli altri e riportati dentro i limiti', () => {
  const t = FC.tetti(null, null);
  assert.equal(t.memoria, 3000);
  assert.equal(t.indice, 2000);
  assert.ok(FC.NUMERI_DEI_TETTI.includes('memoria') && FC.NUMERI_DEI_TETTI.includes('indice'), 'un campo in Preferenze e nei Modelli predefiniti');
  assert.equal(FC.tetti({ memoria: 5000 }, { memoria: 4000, indice: 1500 }).memoria, 5000, 'l’utente vince sull’owner');
  assert.equal(FC.tetti({}, { indice: 1500 }).indice, 1500);
  assert.equal(FC.campoDelTetto('memoria'), 'contestoMemoria');
  assert.equal(FC.numeroDelTetto('indice', 10), FC.LIMITI.indice[0]);
});

test('memoria(scrivi) sceglie il modulo: preferenze di serie, «chi» per chi è, un argomento esistente anche scritto diverso, o uno nuovo', () => {
  const mem = { PROFILO: '', PREFERENZE: '', VIAGGI_IN_TRENO: 'Ama i notturni', Cucina: 'Vegetariana' };
  assert.equal(Mm.moduloDi('', mem).modulo, 'PREFERENZE');
  assert.equal(Mm.moduloDi('  Preferenze ', mem).modulo, 'PREFERENZE');
  assert.equal(Mm.moduloDi('chi', mem).modulo, 'PROFILO');
  assert.equal(Mm.moduloDi('Chi è l\'utente', mem).modulo, 'PROFILO');
  assert.deepEqual(Mm.moduloDi('viaggi in treno', mem), { modulo: 'VIAGGI_IN_TRENO', nuovo: false });
  assert.deepEqual(Mm.moduloDi('CUCINA', mem), { modulo: 'Cucina', nuovo: false });
  assert.deepEqual(Mm.moduloDi('Animali\ndomestici', mem), { modulo: 'Animali domestici', nuovo: true }, 'una riga sola, senza a capo');
  assert.equal(Mm.moduloDi('x'.repeat(200), mem).modulo.length, Mm.TITOLO_MAX);
  assert.equal(Mm.titolo('VIAGGI_IN_TRENO'), 'Viaggi in treno');
  assert.equal(Mm.titolo('Animali domestici'), 'Animali domestici');
});

test('l’indice: un titolo e la prima frase per argomento, il resto no; oltre il tetto i soli titoli, mai un argomento in meno', () => {
  const mem = {
    PROFILO: 'Si chiama Marta', PREFERENZE: 'Risposte brevi',
    Animali: 'Ha due gatti, Miso e Pepe. Il veterinario è il dottor Rossi.\nMiso mangia solo crocchette al salmone',
    Lavoro: 'Fa la grafica in uno studio di Torino',
    vuoto: '',
  };
  const i = Mm.indice(mem, { tetto: 2000 });
  assert.match(i.testo, /^MEMORIE PER ARGOMENTO/);
  assert.ok(i.testo.includes('- Animali: Ha due gatti, Miso e Pepe.'));
  assert.ok(i.testo.includes('- Lavoro: Fa la grafica in uno studio di Torino'));
  assert.ok(!i.testo.includes('crocchette') && !i.testo.includes('dottor Rossi'), 'il testo si legge con memoria(leggi)');
  assert.ok(!i.testo.includes('vuoto'), 'una memoria svuotata non è nell’indice');
  assert.ok(i.token <= 2000);
  const tanti = { PROFILO: '', PREFERENZE: '' };
  for (let n = 0; n < 60; n++) tanti[`Argomento ${n}`] = `Una frase abbastanza lunga che descrive l'argomento numero ${n} con qualche dettaglio in più.`;
  const stretto = Mm.indice(tanti, { tetto: 2000 });
  assert.equal(stretto.senzaFrasi, true);
  assert.ok(stretto.token <= 2000, `l'indice di soli titoli sta nel tetto: ${stretto.token}`);
  for (let n = 0; n < 60; n++) assert.ok(stretto.testo.includes(`- Argomento ${n}\n`) || stretto.testo.endsWith(`- Argomento ${n}`));
  assert.ok(stretto.testo.includes('solo i titoli'), 'lo dice, non taglia in silenzio');
  const lunga = Mm.frase(['a'.repeat(400)]);
  assert.ok(lunga.endsWith('…') && Array.from(lunga).length === Mm.FRASE_MAX + 1, 'una frase lunga si vede tagliata');
});

test('la parte dell’utente porta chi è e preferenze interi e l’indice, non il testo delle memorie per argomento', () => {
  const mem = { PROFILO: 'Si chiama Marta', PREFERENZE: 'Risposte brevi', Animali: 'Ha due gatti, Miso e Pepe.\nMiso mangia solo crocchette al salmone' };
  const { profilo, preferenze } = M.renderMemoryForPrompt(mem);
  const espansioni = Mm.indice(mem, { tetto: FC.tetti(null, null).indice }).testo;
  const parte = TV.parteUtente(TV.sezioniUtente({ sistema: 'linux', profilo, preferenze, espansioni }));
  assert.ok(parte.includes('Si chiama Marta') && parte.includes('Risposte brevi'));
  assert.ok(parte.includes('- Animali: Ha due gatti, Miso e Pepe.'));
  assert.ok(!parte.includes('crocchette'));
  assert.ok(!parte.includes('LEZIONI RECENTI'), 'le lezioni non sono più un tipo a parte');
});

test('i conti dei due tetti: chi è più preferenze, e l’indice', () => {
  const t = FC.tetti(null, null);
  const piccola = { PROFILO: 'Si chiama Marta', PREFERENZE: 'Risposte brevi', Animali: 'Due gatti' };
  assert.equal(Mm.oltre(piccola, t), false);
  const grande = { PROFILO: 'Dettaglio della sua vita. '.repeat(300), PREFERENZE: '' };
  assert.ok(Mm.conti(grande).base > t.memoria);
  assert.equal(Mm.oltre(grande, t), true);
});

test('il riordino sposta righe intere coi loro segni, unisce argomenti, e non perde né riscrive niente', () => {
  const mem = {
    PROFILO: 'Si chiama Marta\nHa due gatti, Miso e Pepe\nMiso mangia crocchette al salmone',
    PREFERENZE: 'Risposte brevi\nIl martedì va a nuoto',
    Gatti: 'Il veterinario è il dottor Rossi',
    Felini: 'Pepe ha paura del phon',
  };
  const meta = { righe: { PROFILO: [{ testo: 'Ha due gatti, Miso e Pepe', fonti: ['ev-1'], nata: '2026-10-01T00:00:00.000Z', corretta: '2026-10-02T00:00:00.000Z' }] }, nascoste: [] };
  const { testo, rif, righe } = Mm.perRiordino(mem);
  assert.equal(righe, 5);
  assert.match(testo, /\[R2\] Ha due gatti, Miso e Pepe/);
  assert.match(testo, /- Gatti \(1 righe\): Il veterinario/);
  const uscita = JSON.stringify({
    sposta: [{ riga: 'R2', argomento: 'Animali' }, { riga: '[R3]', argomento: 'animali' }, { riga: 'R5', argomento: 'Sport' },
      { riga: 'R9', argomento: 'X' }, { riga: 'R1', argomento: '' }, { riga: 'R4', argomento: 'preferenze' }],
    unisci: [{ argomento: 'Felini', in: 'Gatti' }, { argomento: 'Inesistente', in: 'Gatti' }],
  });
  const mosse = Mm.leggiRiordino(`ecco:\n\`\`\`json\n${uscita}\n\`\`\``, rif);
  assert.equal(mosse.sposta.length, 4, 'segni che non ci sono e argomenti vuoti si ignorano');
  const r = Mm.applicaRiordino(mem, meta, mosse);
  assert.equal(r.memory.PROFILO, 'Si chiama Marta');
  assert.equal(r.memory.PREFERENZE, 'Risposte brevi', 'verso chi è o le preferenze non si sposta: lì restano');
  assert.equal(r.memory.Animali, 'Ha due gatti, Miso e Pepe\nMiso mangia crocchette al salmone');
  assert.equal(r.memory.Sport, 'Il martedì va a nuoto');
  assert.equal(r.memory.Gatti, 'Il veterinario è il dottor Rossi\nPepe ha paura del phon');
  assert.equal('Felini' in r.memory, false);
  const tutte = (m) => Object.values(m).flatMap((v) => String(v).split('\n')).filter(Boolean).sort();
  assert.deepEqual(tutte(r.memory), tutte(mem), 'nessuna riga persa, nessuna riscritta');
  const spostata = r.righe.Animali.find((x) => x.testo === 'Ha due gatti, Miso e Pepe');
  assert.deepEqual(spostata.fonti, ['ev-1']);
  assert.equal(spostata.corretta, '2026-10-02T00:00:00.000Z', 'la correzione dell’utente viaggia con la riga');
  assert.equal(Mm.leggiRiordino('non è json', rif), null);
});

test('il riordino applicato alla memoria di adesso: una memoria scritta mentre il modello lavorava resta', async () => {
  disco();
  await M.setMemory({ PROFILO: 'Si chiama Marta\nHa due gatti', PREFERENZE: '' });
  const { rif } = Mm.perRiordino(await M.getMemory());
  await M.scriviLezione('Abita a Torino', { argomento: 'chi' });
  const mosse = Mm.leggiRiordino('{"sposta":[{"riga":"R2","argomento":"Animali"}]}', rif);
  assert.deepEqual(await M.applicaRiordino(mosse), { spostate: 1, unite: 0 });
  assert.deepEqual(await M.getMemory(), { PROFILO: 'Si chiama Marta\nAbita a Torino', PREFERENZE: '', Animali: 'Ha due gatti' });
});

test('le lezioni di prima diventano preferenze, nessuna persa, una volta sola, e la loro × in chat le ritrova', async () => {
  const lezioni = [
    { ts: '2026-09-01T10:00:00.000Z', text: 'L’utente vuole risposte brevi.', fonti: ['ev-a'] },
    { ts: '2026-09-02T10:00:00.000Z', text: 'Rivolgiti a lei al femminile.', fonti: ['ev-b'], corretta: '2026-09-03T00:00:00.000Z' },
    { ts: '2026-09-04T10:00:00.000Z', text: 'Ama il tè', fonti: ['ev-c'] },
    { ts: '2026-09-05T10:00:00.000Z', text: '   ' },
  ];
  const store = disco({
    [C.STORAGE_KEYS.FILO_MEMORY]: { PROFILO: 'Si chiama Marta', PREFERENZE: 'Ama il tè' },
    [C.STORAGE_KEYS.FILO_LESSONS_BUFFER]: lezioni,
  });
  assert.equal(await M.migraLezioni(), 2);
  assert.deepEqual(store[C.STORAGE_KEYS.FILO_LESSONS_BUFFER], [], 'il buffer non c’è più');
  const mem = await M.getMemory();
  assert.equal(mem.PROFILO, 'Si chiama Marta');
  assert.deepEqual(mem.PREFERENZE.split('\n'), ['Ama il tè', 'L’utente vuole risposte brevi.', 'Rivolgiti a lei al femminile.']);
  const q = await M.quaderno();
  const pref = q.moduli.find((m) => m.nome === 'PREFERENZE').righe;
  const brevi = pref.find((r) => r.testo === 'L’utente vuole risposte brevi.');
  assert.equal(brevi.nata, '2026-09-01T10:00:00.000Z');
  assert.deepEqual(brevi.fonti, ['ev-a']);
  assert.equal(pref.find((r) => r.testo.startsWith('Rivolgiti')).corretta, '2026-09-03T00:00:00.000Z');
  assert.deepEqual(pref.find((r) => r.testo === 'Ama il tè').fonti, ['ev-c'], 'una uguale a una riga che c’era le dà le sue fonti');
  assert.equal(await M.migraLezioni(), 0, 'una seconda partenza non tocca niente');
  assert.deepEqual((await M.getMemory()).PREFERENZE.split('\n').length, 3);
  // La × di una «Ho imparato» di prima dell'aggiornamento toglie la riga nata da quella lezione.
  const ids = await M.hideLesson({ ts: lezioni[0].ts, text: lezioni[0].text });
  assert.equal(ids.length, 1);
  assert.ok(!(await M.getMemory()).PREFERENZE.includes('risposte brevi'));
});

test('una lezione tolta prima dell’aggiornamento, rimessa, torna fra le preferenze', async () => {
  disco({
    [C.STORAGE_KEYS.FILO_MEMORY]: { PROFILO: '', PREFERENZE: '' },
    [C.STORAGE_KEYS.FILO_MEMORY_FONTI]: { righe: {}, nascoste: [{ id: 'n1', testo: 'Ama il jazz', lezione: true, fonti: ['ev-j'], nata: '2026-08-01T00:00:00.000Z', tolta: '2026-08-02T00:00:00.000Z' }] },
  });
  assert.equal(await M.restoreHidden('n1'), true);
  assert.equal((await M.getMemory()).PREFERENZE, 'Ama il jazz');
  assert.equal(await M.lezioneRicordata({ ts: '2026-08-01T00:00:00.000Z', text: 'Ama il jazz' }), true, 'il «Rimetti» della chat la vede tornata');
});

test('i due tetti si cambiano in Preferenze, nei Modelli predefiniti e a parole, dentro i loro limiti', () => {
  assert.equal(FC.campoDelTetto('memoria'), 'contestoMemoria');
  assert.equal(FC.campoDelTetto('indice'), 'contestoIndice');
  const t = FC.tetti({ memoria: 6000 }, { indice: 1000 });
  assert.deepEqual([t.memoria, t.da.memoria, t.indice, t.da.indice], [6000, 'utente', 1000, 'predefiniti']);
  assert.equal(FC.numeroDelTetto('indice', '10'), FC.LIMITI.indice[0]);
  globalThis.self = globalThis;
  for (const m of ['timeFormat', 'storage', 'themeTokens', 'tabColor', 'ttsVoices', 'preferences', 'cambi']) require(join(root, 'src', 'shared', `${m}.js`));
  const P = globalThis.SN_PREF;
  assert.deepEqual(P.buildPreferencePartial('tetto di chi sei e preferenze', '5 mila').partial, { contestoFilo: { memoria: 5000 } });
  assert.deepEqual(P.buildPreferencePartial('indice delle memorie', '4000').partial, { contestoFilo: { indice: 4000 } });
  assert.deepEqual(P.buildPreferencePartial('tetto_indice', 'predefinito').partial, { contestoFilo: { indice: null } });
});

test('accanto ai due tetti la stima dice token, costo al mese e attesa a cache fredda, e cresce con loro', () => {
  require(join(root, 'src', 'shared', 'filoCompattazione.js'));
  const LC = globalThis.SN_FILO_COMPATTAZIONE;
  const prezzo = { prompt: 1e-6, completion: 5e-6, cacheRead: 1e-7 };
  const base = 20000;
  const serie = LC.stimaMemoria({ memoria: FC.TETTI_DI_SERIE.memoria, indice: FC.TETTI_DI_SERIE.indice, base, prezzoChat: prezzo });
  assert.equal(serie.token, 5000);
  assert.ok(Math.abs(serie.usd - 600 * 5000 * 1e-7) < 1e-9, 'letti dalla cache a ogni messaggio');
  assert.match(serie.testo, /^Al tetto, chi sei, preferenze e indice delle memorie pesano circa 5\.000 token in ogni richiesta: circa 0,3 \$ al mese con 600 messaggi, e 0,3 s in più quando la cache è fredda\.$/);
  assert.ok(LC.stimaMemoria({ memoria: 20000, indice: 10000, base, prezzoChat: prezzo }).usd > serie.usd);
  assert.equal(LC.stimaMemoria({ memoria: 3000, indice: 2000, base, prezzoChat: null }), null, 'senza prezzo nessuna cifra inventata');
});
