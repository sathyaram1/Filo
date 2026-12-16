// Sentinella della spec della piattaforma delle app (#1411, #1380): sta su main in docs/, porta le decisioni del 24/09
// su giochi, app degli utenti e partite online, e ogni file del repo che cita esiste.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SPEC = 'docs/APP-PLATFORM-SPEC.md';
const leggi = (f) => readFileSync(resolve(ROOT, f), 'utf8');
// Il testo va a capo dove vuole: una parola cercata non dipende da dove cade la riga.
const dice = (sez, parola) => sez.replace(/\s+/g, ' ').includes(parola);

// Il corpo di una sezione «## <titolo>» fino alla sezione dello stesso livello dopo.
function sezione(testo, inizioTitolo, livello = 2) {
  const righe = testo.split('\n');
  const marca = '#'.repeat(livello) + ' ';
  const da = righe.findIndex((r) => r.startsWith(marca) && r.slice(marca.length).startsWith(inizioTitolo));
  assert.ok(da >= 0, `${SPEC} non ha la sezione «${marca}${inizioTitolo}»`);
  const fine = righe.findIndex((r, i) => i > da && /^#+ /.test(r) && r.match(/^#+/)[0].length <= livello);
  return righe.slice(da, fine < 0 ? undefined : fine).join('\n');
}

test('la spec della piattaforma sta in docs/ ed è nell\'indice dei documenti', () => {
  assert.ok(existsSync(resolve(ROOT, SPEC)), `${SPEC} manca`);
  assert.ok(!existsSync(resolve(ROOT, 'APP-PLATFORM-SPEC.md')), 'la radice tiene solo i documenti letti per percorso');
  assert.match(leggi('docs/README.md'), /\]\(APP-PLATFORM-SPEC\.md\)/);
});

test('ogni file del repo che la spec cita esiste', () => {
  const testo = leggi(SPEC);
  const inCodice = [...testo.matchAll(/`([^`\s<>]+)`/g)].map((m) => m[1])
    .filter((t) => /^(?:[\w.-]+\/)*[\w.-]+\.(?:md|txt|js|mjs|json|html|css)$/.test(t) || /^(?:[\w.-]+\/)+$/.test(t) || /^[A-Z]+$/.test(t));
  assert.ok(inCodice.length >= 5, `trovati solo ${inCodice.length} percorsi: la lettura non funziona più`);
  const mancanti = inCodice.filter((p) => !existsSync(resolve(ROOT, p)));
  const link = [...testo.matchAll(/\]\(([^)\s#]+)\)/g)].map((m) => m[1]).filter((u) => !/^[a-z]+:/i.test(u));
  mancanti.push(...link.filter((u) => !existsSync(resolve(ROOT, 'docs', u))));
  assert.deepEqual(mancanti, [], 'la spec rimanda a file che non ci sono (i percorsi si scrivono dalla radice del repo)');
});

test('le regole della piattaforma del 22/08 restano', () => {
  const testo = leggi(SPEC);
  for (const titolo of ['2. Regola del consolidamento', '3. Ruoli e governance', '5. Dati e sicurezza', '7. Fasi']) sezione(testo, titolo);
  assert.match(sezione(testo, '5. Dati e sicurezza'), /creatore non riceve dati degli utenti/);
  assert.match(sezione(testo, '5. Dati e sicurezza'), /verso quali domini/);
  assert.match(sezione(testo, '7. Fasi'), /deck builder[\s\S]*Origanum/, 'la fase 0 è il deck builder insieme ai giochi dell\'owner');
});

test('i giochi dell\'owner: decisi nel repo, Apache, preinstallati, offline, coi rilasci; il sito senza Filo per dopo', () => {
  const giochi = sezione(leggi(SPEC), '9. Giochi dell\'owner');
  const deciso = sezione(giochi, '9.1 Deciso', 3);
  for (const parola of ['Arthropod Chess', 'Origanum', 'Apache', 'preinstallati', 'offline', 'rilasci', 'giochi/scacchissimi/']) {
    assert.ok(deciso.includes(parola), `§9.1 non dice «${parola}»`);
  }
  assert.doesNotMatch(leggi(SPEC).replace(/«Organum»/g, ''), /Organum/, 'il nome del gioco è Origanum');
  const dopo = sezione(giochi, '9.2 Per dopo', 3);
  for (const parola of ['Google', 'crediti giornalieri', 'un solo gioco', 'politica sui modelli', 'filo.red/giochi/<nome>', 'dominio separato', 'tetto']) {
    assert.ok(dopo.includes(parola), `§9.2 non dice «${parola}»`);
  }
});

test('i giochi degli utenti: filosofia del gioco per i giudici, e la dashboard mostra solo lo stato pubblico', () => {
  const utenti = sezione(leggi(SPEC), '10. Giochi creati dagli utenti');
  const filosofia = sezione(utenti, '10.2 La filosofia del gioco', 3);
  assert.match(filosofia, /al posto di\s+quella di Filo/);
  assert.match(filosofia, /attacchi/);
  assert.match(filosofia, /prima di\s+L2/);
  const dashboard = sezione(utenti, '10.4 La dashboard del creatore', 3);
  assert.match(dashboard, /stato pubblico/);
  assert.match(dashboard, /dopo che i controlli di sicurezza/);
});

test('app degli utenti, partite online e l\'elenco delle cose da decidere con l\'owner', () => {
  const testo = leggi(SPEC);
  const app = sezione(testo, '11. App degli utenti');
  assert.ok(app.includes('filo.red/app/<nome>'));
  assert.match(app, /segnalazioni degli utenti/);
  for (const regola of ['§5.1', '§5.3', '§2']) assert.ok(app.includes(regola), `le app degli utenti non rimandano a ${regola}`);
  const online = sezione(testo, '12. Partite online');
  for (const parola of ['Stanze', 'turni', 'classifica', 'tutti i giochi', 'database separato']) {
    assert.ok(online.includes(parola), `§12 non dice «${parola}»`);
  }
  const daDecidere = sezione(testo, '13. Da decidere con l\'owner');
  for (const voce of [/Nomi unici/, /Licenza dei giochi degli utenti/, /scaricabili/, /repo separato/]) {
    assert.match(daDecidere, voce);
  }
});

test('la spec del deck builder rimanda alla piattaforma', () => {
  assert.match(leggi('docs/DECK-BUILDER-SPEC.md'), /\]\(APP-PLATFORM-SPEC\.md\)/);
});
