// Unit test per #422 — il contesto FISSO dei prompt lunghi deve stare PER PRIMO,
// così i fornitori riconoscono che l'inizio della richiesta è identico a una
// precedente e non lo ri-elaborano né lo rifatturano (prompt caching).
//
// Il riuso vale SOLO sul prefisso: basta una riga variabile in testa (il nome
// del modello che esegue, l'ora dentro STATO) perché tutto il blocco di
// istruzioni venga ricalcolato a ogni messaggio. Prima del fix il prefisso
// condiviso fra due richieste della chat era di ~150 caratteri su ~26.000
// (0,6%): l'intero manuale di istruzioni veniva ripagato ogni volta.
//
// Invarianti verificati qui (niente Electron, niente rete):
//   1. due richieste con contesto DIVERSO condividono un prefisso lungo — cioè
//      la parte immutabile è davvero in testa;
//   2. la parte statica non contiene NULLA di variabile (nome del modello,
//      profilo, stato, pagina, mazzo): se ci finisse, il riuso morirebbe;
//   3. il contenuto non è andato perso nel riordino: tutte le sezioni ci sono
//      ancora e i dati variabili sono comunque nel prompt completo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
require(join(ROOT, 'src', 'shared', 'capabilities.js'));
require(join(ROOT, 'src', 'shared', 'constants.js'));

const C = globalThis.SN_CONST;
const CAPS = globalThis.SN_CAPABILITIES.renderIndexForPrompt();

function commonPrefixLen(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

// --- Chat della home (FILO_CHAT) --------------------------------------------

const chatA = {
  capacita: CAPS,
  modelName: 'gemini-3.1-flash-lite',
  profilo: 'Si chiama Mario, sviluppatore.',
  preferenze: 'Risposte brevi.\nPreferisce il tema scuro.',
  espansioni: 'MEMORIE PER ARGOMENTO (qui il titolo e la prima frase; il testo intero con memoria(leggi) e argomento):\n- Animali: Ha due gatti.',
  stato: 'TEMPO: 10:04 di martedì. SCHEDE: 3 aperte.',
  files: '[f-1] Appunti: spesa e idee',
};
const chatB = {
  capacita: CAPS,
  // Il modello cambia davvero fra una richiesta e l'altra quando scatta il
  // ripiego sul fornitore di scorta: se resta in testa, rompe il riuso.
  modelName: 'google/gemini-2.0-flash-001',
  profilo: 'Si chiama Anna, insegnante.',
  preferenze: '(vuoto)',
  stato: 'TEMPO: 23:41 di sabato. SCHEDE: 27 aperte.',
  files: '(nessuno)',
};

test('chat della home: due richieste diverse condividono tutto il blocco di istruzioni', () => {
  const a = C.PROMPTS.filoChat(chatA);
  const b = C.PROMPTS.filoChat(chatB);
  const shared = commonPrefixLen(a, b);
  // La parte statica è davvero il PREFISSO di entrambe le richieste (il pezzo
  // condiviso può essere anche più lungo: le prime lettere del contesto a volte
  // coincidono, ed è un di più).
  const staticLen = C.PROMPTS.filoChatStatic(chatA).length;
  assert.ok(a.startsWith(C.PROMPTS.filoChatStatic(chatA)), 'la parte fissa non apre il prompt');
  assert.ok(b.startsWith(C.PROMPTS.filoChatStatic(chatB)), 'la parte fissa non apre il prompt');
  assert.ok(shared >= staticLen, `condiviso ${shared} < parte fissa ${staticLen}`);
  // …che è la stragrande maggioranza del prompt (prima del fix: 0,6%).
  assert.ok(shared / a.length > 0.85, `prefisso condiviso troppo corto: ${(100 * shared / a.length).toFixed(1)}%`);
  assert.ok(shared > 5000, `prefisso condiviso di soli ${shared} caratteri`);
});

test('chat della home: nella parte fissa non finisce nulla di variabile', () => {
  const s = C.PROMPTS.filoChatStatic(chatA);
  for (const leak of ['gemini-3.1-flash-lite', 'Mario', 'Risposte brevi', '10:04', 'f-1']) {
    assert.ok(!s.includes(leak), `la parte fissa contiene un dato variabile: ${leak}`);
  }
  // La parte fissa: chi sei, com'è fatto Filo, come si lavora con gli strumenti (nativi, non più un JSON nel testo),
  // tono. Le capacità e il sistema cambiano con l'installazione: stanno nel CONTESTO (SPEC-CONTESTO § La parte fissa).
  for (const section of ['═══ FILO ═══', 'COM\'È FATTO', 'GLI STRUMENTI', 'COME LAVORI', 'TONO E STILE']) {
    assert.ok(s.includes(section), `manca dalla parte fissa: ${section}`);
  }
  for (const fuori of ['COSA SA FARE FILO', "IL COMPUTER DELL'UTENTE"]) {
    assert.ok(!s.includes(fuori), `nella parte fissa c'è ancora ${fuori}, che cambia con l'installazione`);
    assert.ok(C.PROMPTS.filoChat(chatA).includes(fuori), `${fuori} non arriva più al modello`);
  }
  for (const gone of ['FORMATO OUTPUT', '"actions"', 'AZIONI DISPONIBILI']) {
    assert.ok(!s.includes(gone), `il prompt descrive ancora il formato JSON: ${gone}`);
  }
});

test('chat della home: il riordino non ha perso informazioni', () => {
  const p = C.PROMPTS.filoChat(chatA);
  for (const data of ['gemini-3.1-flash-lite', 'Si chiama Mario', 'Risposte brevi', 'TEMPO: 10:04', '[f-1] Appunti']) {
    assert.ok(p.includes(data), `il prompt completo non contiene più: ${data}`);
  }
  // A inizio riga: «PREFERENZE:» e «STATO:» stanno anche dentro le istruzioni (PULSANTE_PREFERENZE:, «dello STATO:»).
  for (const section of ['PROFILO UTENTE:', 'PREFERENZE:', 'MEMORIE PER ARGOMENTO', 'STATO:', "FILE DELL'EDITOR"]) {
    const riga = new RegExp(`^${section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm');
    assert.ok(riga.test(p), `manca la sezione: ${section}`);
  }
  // I rimandi interni non devono più mandare il modello a cercare "sopra" un
  // blocco che ora sta sotto.
  assert.ok(!/STATO sopra/.test(p), 'rimando posizionale rimasto indietro: "STATO sopra"');
  assert.ok(!/PREFERENZE qui sopra/.test(p), 'rimando posizionale rimasto indietro: "qui sopra"');
});

// --- Agente Aiuto (HELP) -----------------------------------------------------

const helpA = { url: 'https://esempio.it/ordini', title: 'Ordini', outline: '✓ bottone "Vedi ordini"', viewport: { scrollY: 0, maxScrollY: 900, width: 1280, height: 800, docHeight: 1700 } };
const helpB = { url: 'https://altro.it/account', title: 'Account', outline: '✓ link "Impostazioni"', siteKnowledge: 'llms.txt del sito' };

test('agente Aiuto: il protocollo sta in testa, la pagina nel messaggio del passo', () => {
  const a = C.PROMPTS.helpSistema(helpA);
  const b = C.PROMPTS.helpSistema(helpB);
  assert.ok(a.startsWith(C.PROMPTS.helpStatic()), 'la parte fissa non apre il prompt');
  assert.ok(b.startsWith(C.PROMPTS.helpStatic()), 'la parte fissa non apre il prompt');
  assert.ok(commonPrefixLen(a, b) >= C.PROMPTS.helpStatic().length);

  for (const leak of ['esempio.it', 'Vedi ordini', 'scroll=0']) {
    assert.ok(!a.includes(leak), `il messaggio di sistema contiene un dato del passo: ${leak}`);
  }
  // Il contenuto della pagina arriva tutto nel messaggio del passo.
  const passo = C.PROMPTS.helpPasso(helpA);
  for (const data of ['https://esempio.it/ordini', 'Ordini', 'Vedi ordini', 'scroll=0/900px']) {
    assert.ok(passo.includes(data), `il passo non contiene più: ${data}`);
  }
  assert.ok(a.includes('Protocollo di risposta'), 'manca il protocollo');
  // La regola anti prompt-injection resta, e il promemoria viene DOPO il contenuto del sito.
  assert.ok(a.includes('prompt injection'), 'persa la regola di sicurezza');
  assert.ok(passo.lastIndexOf('non ordini') > passo.indexOf('Outline interattivo'), 'manca il richiamo dopo il contenuto del sito');
  assert.match(passo.slice(passo.indexOf('Outline interattivo')), /\nRicorda:/, 'il promemoria deve chiudere il passo');
});

// #1098 — sui siti con llms.txt ogni passo ripagava llms.txt e cronologia: il contesto del passo stava PRIMA di ciò
// che è fisso per dominio, e il prefisso comune fra due passi si fermava alla parte statica.
test('agente Aiuto: due passi sullo stesso dominio hanno lo stesso messaggio di sistema, llms.txt compreso', () => {
  const dominio = { siteKnowledge: '# Esempio\nGli ordini stanno in /ordini.', knownPaths: '<<<PERCORSI_CONDIVISI>>>\n## "ordini" (da /)\n<<<FINE_PERCORSI_CONDIVISI>>>' };
  const passo1 = { ...dominio, ...helpA, apertaIl: '2026-12-01T08:00:00.000Z', adesso: Date.parse('2026-12-01T10:00:00Z') };
  const passo2 = { ...dominio, url: 'https://esempio.it/ordini/42', title: 'Ordine 42', outline: '✓ bottone "Annulla ordine"', viewport: { scrollY: 300, maxScrollY: 900, width: 1280, height: 800, docHeight: 1700 }, apertaIl: passo1.apertaIl, paginaDal: '2026-12-01T09:59:00.000Z', adesso: Date.parse('2026-12-01T10:01:00Z') };
  const s1 = C.PROMPTS.helpSistema(passo1);
  const s2 = C.PROMPTS.helpSistema(passo2);
  assert.equal(s1, s2, 'il messaggio di sistema cambia fra due passi dello stesso sito: la cache dell\'host non regge');
  // Ordine «fisso prima»: regole, poi llms.txt e percorsi noti.
  assert.ok(s1.indexOf('Protocollo di risposta') < s1.indexOf('Gli ordini stanno in /ordini'), 'llms.txt prima delle regole');
  assert.ok(s1.indexOf('Gli ordini stanno in /ordini') < s1.indexOf('## "ordini" (da /)'), 'percorsi prima di llms.txt');
  for (const delPasso of ['Contesto della pagina', 'Viewport:', 'Outline interattivo', 'l\'ha aperta', 'Adesso è']) {
    assert.ok(!s1.includes(delPasso), `nel messaggio di sistema c'è ancora un pezzo del passo: ${delPasso}`);
  }
  // E i due passi si distinguono nel loro messaggio.
  const p1 = C.PROMPTS.helpPasso(passo1);
  const p2 = C.PROMPTS.helpPasso(passo2);
  assert.ok(p1.includes('Vedi ordini') && p2.includes('Annulla ordine'));
  assert.ok(!p1.includes('Gli ordini stanno in /ordini'), 'llms.txt ripetuto nel passo');
  // Con la memoria di «Valuta» il sistema resta fisso: la memoria è della conversazione, non del passo.
  assert.equal(C.PROMPTS.helpSistema({ ...passo1, valuta: { profilo: 'Scrive ai clienti.' } }), C.PROMPTS.helpSistema({ ...passo2, valuta: { profilo: 'Scrive ai clienti.' } }));
});

// --- Chat del deck builder ---------------------------------------------------

test('deck builder: le regole stanno in testa, il mazzo in fondo', () => {
  // Nomi che NON compaiono negli esempi delle regole, così un "leak" nella
  // parte fissa sarebbe davvero un dato del mazzo e non un esempio.
  const a = C.PROMPTS.decksChat({ deckName: 'Mazzo blu di prova', commanderName: 'Talrand, Sky Summoner', identity: 'U', deckCards: 'Counterspell — controllo' });
  const b = C.PROMPTS.decksChat({ deckName: 'Mazzo verde', commanderName: 'Azusa, Lost but Seeking', identity: 'G', deckCards: 'Cultivate — ramp' });
  const shared = commonPrefixLen(a, b);
  assert.ok(a.startsWith(C.PROMPTS.decksChatStatic()), 'la parte fissa non apre il prompt');
  assert.ok(shared >= C.PROMPTS.decksChatStatic().length);
  assert.ok(shared / a.length > 0.7, `prefisso condiviso troppo corto: ${(100 * shared / a.length).toFixed(1)}%`);

  const s = C.PROMPTS.decksChatStatic();
  for (const leak of ['Talrand', 'Counterspell', 'Mazzo blu di prova']) {
    assert.ok(!s.includes(leak), `la parte fissa contiene un dato del mazzo: ${leak}`);
  }
  for (const data of ['MAZZO CORRENTE: "Mazzo blu di prova"', 'Talrand, Sky Summoner', 'Counterspell — controllo']) {
    assert.ok(a.includes(data), `il prompt completo non contiene più: ${data}`);
  }
});
