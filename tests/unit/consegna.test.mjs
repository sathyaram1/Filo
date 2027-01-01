// La consegna con la prova accanto (#2505): tabella dei criteri, elementi nuovi di un lavoro sull'interfaccia,
// classe di rischio e il suo minimo dai percorsi. La stessa regola la usa il server (bake del modulo).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../../src/shared/consegna.js';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const C = globalThis.SN_CONSEGNA;

const tabella = () => C.CRITERI.map((k) => ({ criterio: k.n, esito: 'fatto', prova: `tests/unit/caso${k.n}.test.mjs, caso «uno»` }));
const buona = (extra = {}) => ({ criteri: tabella(), classe: { valore: 'nascosto', motivo: 'Cambia la logica del canale, non i dati.' }, ...extra });
const elemento = (extra = {}) => ({ elemento: 'Riquadro Consegna', perche: 'Senza, la classe non si vede.', clic: 'apre le righe',
  destro: 'menu del riquadro', trascina: 'non serve: è un riquadro fisso', hover: 'non serve: il testo è già lì', ...extra });

test('i criteri del modulo sono quelli di _criteri-verifica.md, nello stesso ordine', () => {
  const md = readFileSync(resolve(ROOT, 'routines/roles/_criteri-verifica.md'), 'utf8');
  const nomi = [...md.matchAll(/^\d+\.\s+\*\*(.+?)\.?\*\*/gm)].map((m) => m[1]);
  assert.deepEqual(nomi, C.CRITERI.map((k) => k.nome));
});

test('una consegna intera passa; senza tabella, o con una riga senza prova, il rifiuto dice quale riga', () => {
  assert.deepEqual(C.validaConsegna(buona()), []);
  assert.match(C.validaConsegna({ classe: buona().classe }).join('\n'), /manca la tabella dei criteri/);
  const senzaProva = buona();
  senzaProva.criteri[2] = { criterio: 3, esito: 'fatto' };
  assert.deepEqual(C.validaConsegna(senzaProva), ['criterio 3 («Stress»): manca la prova («prova»: il nome di un test, una schermata, un elenco)']);
  const senzaRiga = buona();
  senzaRiga.criteri = senzaRiga.criteri.filter((x) => x.criterio !== 7);
  assert.deepEqual(C.validaConsegna(senzaRiga), ['criterio 7 («Pattern»): manca la riga']);
});

test('«l\'ho guardato» non è una prova; un criterio che non si applica vuole il motivo, non la prova', () => {
  const vaga = buona();
  vaga.criteri[4] = { criterio: 5, esito: 'fatto', prova: "L'ho guardato." };
  assert.match(C.validaConsegna(vaga)[0], /^criterio 5 \(«Aspetto»\): «L'ho guardato\.» non è una prova/);
  const na = buona();
  na.criteri[4] = { criterio: 5, esito: 'non si applica' };
  assert.match(C.validaConsegna(na)[0], /criterio 5 .*col motivo/);
  na.criteri[4].motivo = 'Nessuna interfaccia toccata: solo il canale.';
  assert.deepEqual(C.validaConsegna(na), []);
  const esito = buona();
  esito.criteri[0].esito = 'ok';
  assert.match(C.validaConsegna(esito)[0], /criterio 1 .*l'esito è «ok»/);
});

test('«l\'ho guardato» detto con altre parole non è una prova; un test, una schermata o un elenco di strade sì', () => {
  const con = (prova) => buona({ criteri: C.CRITERI.map((k) => ({ criterio: k.n, esito: 'fatto', prova })) });
  for (const p of ['Ho guardato', 'guardato bene', 'verificato a mano', 'tutto funziona', 'ok ok ok ok ok', 'l\'ho guardato bene', 'Tutto verde, controllato.']) {
    assert.match(C.validaConsegna(con(p))[0], /criterio 1 .*non è una prova/, p);
  }
  for (const p of ['tests/unit/conto.test.mjs, caso «il doppio di tre è sei»', 'tests/.shots/manage-consegna-dark.png',
    'strade provate: menu, scorciatoia, tasto destro, chat', 'input insoliti: vuoto, soli spazi, 10.000 caratteri, emoji']) {
    assert.deepEqual(C.validaConsegna(con(p)), [], p);
  }
});

// #2505.1: una parola fuori dall'elenco delle vaghe non basta; la prova deve portare qualcosa da controllare.
test('«l\'ho guardato» con parole comuni non è una prova; un file, un comando, un caso fra virgolette o un elenco sì', () => {
  const con = (prova) => buona({ criteri: C.CRITERI.map((k) => ({ criterio: k.n, esito: 'fatto', prova })) });
  for (const p of ['tutto a posto', 'l\'ho guardato con attenzione', 'controllato a fondo', 'testato in locale', 'funziona perfettamente',
    'verificato visivamente', 'LGTM, looks good', 'tutto a posto: sì, ok']) {
    assert.match(C.validaConsegna(con(p))[0] || '', /criterio 1 .*non è una prova/, p);
  }
  for (const p of ['npm run test:importanti, 3 min 10 s', 'il caso «salva col titolo vuoto» nello spec del pannello',
    'tests/.shots/confronto', 'consegna.test.mjs, tutti i casi', 'strade: menu e tasto destro; chat',
    '- menu della riga\n- scorciatoia da tastiera']) {
    assert.deepEqual(C.validaConsegna(con(p)), [], p);
  }
});

test('un lavoro sull\'interfaccia senza l\'elenco degli elementi nuovi è rifiutato; con l\'elenco o un «nessuno» motivato passa', () => {
  const ui = C.lavoroDiInterfaccia(['src/pages/manage/manage.js', 'tests/manage.spec.mjs', 'scripts/conta-prove.mjs']);
  assert.deepEqual(ui, ['src/pages/manage/manage.js']);
  assert.match(C.validaConsegna(buona(), { interfaccia: ui })[0], /lavoro sull'interfaccia \(tocca src\/pages\/manage\/manage\.js\): manca l'elenco/);
  assert.deepEqual(C.validaConsegna(buona({ elementi: [elemento()] }), { interfaccia: ui }), []);
  assert.match(C.validaConsegna(buona({ elementi: [elemento({ hover: '' })] }), { interfaccia: ui })[0], /elemento 1 \(«Riquadro Consegna»\): manca cosa fa hover/);
  assert.match(C.validaConsegna(buona({ elementi: [] }), { interfaccia: ui })[0], /nessunElemento/);
  assert.deepEqual(C.validaConsegna(buona({ elementi: [], nessunElemento: 'Cambia solo il colore di un bordo esistente.' }), { interfaccia: ui }), []);
  assert.deepEqual(C.validaConsegna(buona()), [], 'fuori dall\'interfaccia l\'elenco non serve');
});

test('la classe dichiarata vuole uno dei tre valori e una riga di motivo', () => {
  assert.match(C.validaConsegna(buona({ classe: { valore: 2, motivo: 'qualcosa di lungo' } }))[0], /non vale/);
  assert.match(C.validaConsegna(buona({ classe: { valore: 'visibile' } }))[0], /riga di motivo/);
  assert.match(C.validaConsegna(buona({ classe: undefined })).join('\n'), /manca la classe di rischio/);
});

test('il minimo: un ramo che tocca il formato dei dati salvati esce irreparabile; un ritocco a uno spec di sicurezza no', () => {
  const dati = C.minimoDaiPercorsi({ app: ['src/shared/storage.js', 'src/pages/home/home.js'] });
  assert.equal(dati.classe, 'irreparabile');
  assert.deepEqual(dati.zone.map((z) => z.chiave), ['dati']);
  assert.deepEqual(C.classeFinale('visibile', dati.classe), { classe: 'irreparabile', decisaDa: 'minimo' });
  const prova = C.minimoDaiPercorsi({ app: ['tests/unit/urlExfil.test.mjs', 'tests/sicurezza.spec.mjs'], server: ['functions/test/fiducia-ramo.test.js'] });
  assert.deepEqual(prova, { classe: '', zone: [] });
  assert.deepEqual(C.classeFinale('visibile', prova.classe), { classe: 'visibile', decisaDa: 'chi lavora' });
  const server = C.minimoDaiPercorsi({ server: ['functions/src/routine/mergeGate.js'] });
  assert.deepEqual(server.zone, [{ chiave: 'fusione', nome: 'chi può fondere o è fidato', percorsi: ['server: functions/src/routine/mergeGate.js'] }]);
  // Chi decide se una correzione salta la seconda verifica non la salta (#4245).
  assert.equal(C.minimoDaiPercorsi({ app: ['src/shared/consegna.js'] }).classe, 'irreparabile');
  // Né chi decide se il controllo di sicurezza serve (#2508).
  for (const f of ['deliver', 'correzioneDiretta', 'consegna', 'consegnaCondivisa', 'classiVerifica', 'controlloSicurezza', 'regolaDelServer']) assert.equal(C.minimoDaiPercorsi({ server: [`functions/src/routine/${f}.js`] }).classe, 'irreparabile', f);
  assert.deepEqual(C.classeFinale('irreparabile', ''), { classe: 'irreparabile', decisaDa: 'chi lavora' });
  // Chi decide la fiducia di un feedback o di una risposta sta nella zona di chi è fidato (#2508): il lavoro fidato
  // che la tocca passa dal controllo di sicurezza. Il resto delle domande no.
  const fiducia = ['functions/src/nascita.js', 'functions/src/mittente.js', 'functions/src/fidatoDallOwner.js', 'functions/src/radici.js',
    'functions/src/radiciRicalcolo.js', 'functions/src/domande/modello.js', 'functions/src/domande/fiduciaAperte.js', 'functions/src/domande/conferma.js'];
  for (const p of fiducia) assert.deepEqual(C.minimoDaiPercorsi({ server: [p] }).zone.map((z) => z.chiave), ['fusione'], p);
  assert.equal(C.minimoDaiPercorsi({ server: ['functions/src/domande/smistamento.js', 'functions/test/nascita.test.js'] }).classe, '');
  // Il file che scrive su disco i dati salvati (e cifra i segreti a riposo) è il cuore della zona dei dati.
  assert.deepEqual(C.minimoDaiPercorsi({ app: ['src/main/shim/storage.js'] }).zone.map((z) => z.chiave), ['dati']);
  assert.equal(C.minimoDaiPercorsi({ app: ['tests/unit/storageDurevole.test.mjs'] }).classe, '');
});

test('il pannello in Gestione: azioni degli elementi e segnalazioni dalla regola condivisa, il conto dal server', async () => {
  await import('../../src/shared/manageReview.js');
  const MR = globalThis.SN_MANAGE_REVIEW;
  const casi = [{ file: 'a', caso: 'x', senza: 'rosso', con: 'verde' }, { file: 'a', caso: 'y', senza: 'rosso', con: 'non trovato' }];
  const v = MR.vistaConsegna({
    classe: 'nascosto', decisaDa: 'chi lavora', verdiSenza: 0,
    dettaglio: { criteri: tabella(), elementi: [elemento()], provaTest: { app: { casi } } },
  });
  assert.deepEqual(v.elementi[0].azioni.length, C.AZIONI.length);
  assert.deepEqual(v.prova.casi.map((c) => c.segnalato), casi.map((c) => !!C.casoSegnalato(c)));
  assert.match(v.prova.riepilogo, /2 casi, 0 verdi anche senza il lavoro/);
  const dalServer = MR.vistaConsegna({ classe: 'nascosto', verdiSenza: 3, dettaglio: { provaTest: { app: { casi } } } });
  assert.match(dalServer.prova.riepilogo, /3 verdi anche senza il lavoro/, 'il conto registrato dal server vince');
});

test('un caso verde anche senza il lavoro, o non verde col lavoro, si segnala con la stessa regola ovunque', () => {
  assert.equal(C.casoSegnalato({ senza: 'rosso', con: 'verde' }), '');
  assert.equal(C.casoSegnalato({ senza: 'verde', con: 'verde' }), 'verde anche senza il lavoro');
  assert.equal(C.casoSegnalato({ senza: 'rosso', con: 'non trovato' }), 'non verde col lavoro');
  assert.equal(C.casoSegnalato({ senza: 'errore', con: 'errore' }), 'non verde col lavoro');
});

// #2505.1: una voce morta passava perché un'altra della stessa zona trovava qualcosa. Le voci del server le prova il server.
test('ogni voce dell\'app di ogni zona riconosce un file che esiste nel repo', async () => {
  const { execFileSync } = await import('node:child_process');
  const file = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  for (const z of C.ZONE) {
    for (const re of z.app) assert.ok(file.some((p) => re.test(p)), `la zona ${z.chiave}: la voce ${re} non riconosce nessun file dell'app`);
  }
});

// #2505.15: i livelli dei comandi stanno nelle parti del classificatore; un ramo che ne tocca una sola tocca le conferme.
test('ogni parte del classificatore dei comandi è nella zona delle conferme', () => {
  const sorgente = readFileSync(resolve(ROOT, 'src/shared/cmdClassify.js'), 'utf8');
  const parti = JSON.parse(/const PARTI = (\[[^\]]+\])/.exec(sorgente)[1].replace(/'/g, '"'));
  assert.ok(parti.length >= 5, 'le parti si leggono da cmdClassify.js');
  for (const f of ['cmdClassify', ...parti].map((p) => `src/shared/${p}.js`)) {
    assert.deepEqual(C.minimoDaiPercorsi({ app: [f] }).zone.map((z) => z.chiave), ['conferme'], f);
  }
  assert.equal(C.minimoDaiPercorsi({ app: ['tests/unit/cmdGit.test.mjs'] }).classe, '');
});

// #2505.1: se l'identità dell'installazione non si rilegge, Filo ne apre una nuova e i crediti di prima non tornano.
test('un ramo che cambia come si salvano l\'identità dell\'installazione o la sua chiave esce irreparabile, zona crediti', () => {
  for (const f of ['src/main/auth/anon-auth.js', 'src/main/auth/wallet-store.js']) {
    const m = C.minimoDaiPercorsi({ app: [f] });
    assert.deepEqual(m.zone.map((z) => z.chiave), ['crediti'], f);
    assert.deepEqual(C.classeFinale('visibile', m.classe), { classe: 'irreparabile', decisaDa: 'minimo' });
  }
  assert.equal(C.minimoDaiPercorsi({ app: ['tests/unit/anonAuth.test.mjs'] }).classe, '');
  assert.deepEqual(C.minimoDaiPercorsi({ app: ['scripts/lib/branch-integrity.mjs'] }).zone.map((z) => z.chiave), ['fusione']);
});

// #2120, #4296: il controllo dell'impronta e il lancio dell'installatore erano usciti da updater.js, e con loro dalla zona.
test('un ramo che tocca solo un pezzo dell\'aggiornamento esce irreparabile, zona aggiornamento', () => {
  for (const f of ['aggiornamentoDisco', 'guardianoAggiornamento', 'sostitutaRilascio', 'services/versioniRitirate'].map((n) => `src/main/${n}.js`)) {
    const m = C.minimoDaiPercorsi({ app: [f] });
    assert.deepEqual([m.classe, m.zone.map((z) => z.chiave)], ['irreparabile', ['aggiornamento']], f);
  }
});
