// I tetti di SPEC-CONTESTO § Le costanti per chi scrive Filo: 8.500 token per la parte fissa della chat e 8.800 per gli
// strumenti, perché il prompt non ricresca in silenzio (+11.000 token fra il 25/09 e il 07/10).
// La stima è quella della chat (SN_FILO_CONTESTO.stimaToken), tarata qui sotto sul contatore di Anthropic (#2473).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const radice = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// I moduli condivisi nell'ordine del loader: le descrizioni degli strumenti leggono i registri che il main ha già caricato.
const loader = fs.readFileSync(path.join(radice, 'src/main/services/loader.js'), 'utf8');
for (const m of loader.matchAll(/require\(path\.join\(SHARED, '([^']+)'\)\)/g)) {
  try { require(path.join(radice, 'src/shared', m[1])); } catch (_) { /* un modulo che vuole il main: non serve qui */ }
}

const FC = globalThis.SN_FILO_CONTESTO;
// +150 per la segnalazione scritta senza dati dell'utente (#1669): una frase, nella parte in cache.
// +210 per il rifiuto del modello (#2923): tre frasi, nella parte in cache.
// +40 per la pagina delle password (#1762): il suo indirizzo e che non la può leggere, nella parte in cache.
// +140 per il segno «chiesto» o «discusso» sotto una mancanza (#2371.1): una frase, nella parte in cache.
// +10 per il lettore audio (#3492): il suo nome nell'elenco di ciò che Filo sa fare, nella parte in cache.
// +10 per rileggere batteria, rete e settimana prima di dirne un numero (#3271): mezza frase, nella parte in cache.
// +1.450 per i principi comuni a tutte le chat (#2187): da che parte sta Filo, il passo dopo, quando smettere di cercare
// un prezzo e i limiti con la strada lecita, nella parte in cache.
// +60 per la segnalazione senza nomi interni né ordini (#1627): mezza frase, nella parte in cache.
// +10 per la posta letta in sottofondo (#535): il suo nome nell'elenco di ciò che Filo sa fare, nella parte in cache.
const TETTO_PARTE_FISSA = 10580;
// +300 per guarda, clicca e scrivi nelle pagine (#575): tre righe già ridotte all'osso, nella parte in cache.
// +100 per le chat di un'app di messaggi osservata (#2984): due parametri e mezza riga, nella parte in cache.
// +200 per filo_su_di_se(dichiara) (#533): una riga e l'elenco delle famiglie, nella parte in cache.
// +115 per le clip di un video (#3076): una riga e due parametri, nella parte in cache.
// +50 per cosa fa Filo quando un dispositivo Bluetooth si accende (#2398): un parametro e i suoi valori.
// +30 per aprire e chiudere la tastiera su schermo dalla chat (#1982): due valori di un parametro e quattro parole.
// +255 per agire sulle altre applicazioni (#781): una riga e sei parametri nuovi, nella parte in cache.
// +60 per posporre e far ripartire dalla chat chi suona (#2097): due parametri e quattro parole; il «senza nome vale per chi suona» sta nel CONTESTO, solo mentre suona.
// +30 per portare la home a una conversazione (#3031): un valore e otto parole, nella parte in cache.
// +70 per portare l'utente alla scelta di Filo come programma delle pagine HTML (#2871): una riga, nella parte in cache.
// +60 per rimettere al suo posto un file dal cestino (#1909.2): una riga senza parametri nuovi, nella parte in cache.
// +70 per disegnare con le parole dell'utente e le proporzioni giuste (#3497): mezza riga e un parametro, nella parte in cache.
// +150 per leggere e cambiare le impostazioni di Gestione (#2249): due righe e tre parametri, nella parte in cache.
// +100 per le voci del tasto destro su finestra e scaricamenti dette a parole (#2097): nove valori di un parametro che
// c'era già e sei parole, nella parte in cache.
// +70 per bloccare un'icona del tasto destro e azzerarne i conti d'uso (#2556): quattro valori, nella parte in cache.
// +230 per la cronologia degli appunti (#1257): due righe e tre parametri nuovi, nella parte in cache.
// +40 per la raccolta di tutti i commenti di una pagina (#3063): un parametro e otto parole, nella parte in cache.
// +110 per il volume di un programma, le uscite audio e il microfono (#2406): quattro parametri e mezza riga, in cache.
// +70 per la partenza di un'impostazione cambiata per tutti dall'owner (#3072): una riga senza parametri nuovi, in cache.
// +250 per i compiti ricorrenti (#3452): una riga e tre parametri nuovi, nella parte in cache.
// +180 per la batteria dalla chat (#2407): una riga e quattro parametri, nella parte in cache.
// +20 per modificare a parole la foto aperta (#3489): una riga e un parametro, nella parte in cache.
// +700 per lo sfondo chiesto a parole, le foto dell'utente e il carosello (#3498): due righe e quattordici parametri, in cache.
// +260 per comandare il lettore video (#3491): una riga e quattro parametri, nella parte in cache.
// +80 per gli strumenti di un file di testo o di codice aperto (#3493): i loro nomi nella riga del pannello, in cache.
// +30 per gli audio aperti dalla chat e un percorso mandato da solo (#3492): otto parole, nella parte in cache.
// +90 per rileggere adesso batteria, rete, Bluetooth o settimana (#3271): mezza riga e un parametro, nella parte in cache.
// +640 per la posta dalla scheda di Gmail e i fidati (#534): uno strumento nuovo con sette righe e dieci parametri, in cache.
// +70 per ritirare una segnalazione mandata (#1742): una riga e l'id facoltativo, nella parte in cache.
// +115 per la memoria della posta e le mail più vecchie (#535): due righe nello strumento che c'era già, in cache.
// +35 per portare le password da un altro browser (#4261): un valore e dieci parole, nella parte in cache.
// +290 per la salute del computer (#4268): una riga, nove operazioni e quattro parametri, nella parte in cache.
// +70 per ciò che la lettura del disco trova (#4270): dieci parole, tre operazioni e un gruppo, nella parte in cache.
// +150 per sistemare a parole la barra della foto (#4298): una riga e tre parametri, nella parte in cache.
const TETTO_STRUMENTI = 14040;
const token = (s) => FC.stimaToken(s);

// Misure del 07/10 col contatore di Anthropic su claude-haiku-5-5 (circa 2,1 caratteri per token). Una stima più bassa
// fa partire soglia e tetto oltre i 100.000 token veri, dove il listino di Haiku costa cinque volte tanto.
const MISURE_ANTHROPIC = [
  { pezzo: 'gli strumenti di allora', caratteri: 45460, token: 21700 },
  { pezzo: '«CLASSIFICAZIONE INTENTO»', caratteri: 18521, token: 8700 },
];

test('la stima dei token della chat non sta sotto il contatore di Anthropic', () => {
  for (const m of MISURE_ANTHROPIC) {
    const stimati = FC.stimaToken('a'.repeat(m.caratteri));
    assert.ok(stimati >= m.token, `${m.pezzo}: stimati ${stimati} token, Anthropic ne conta ${m.token}`);
  }
});

const peggiore = Math.max(...MISURE_ANTHROPIC.map((m) => m.token / m.caratteri));

test('alla soglia di serie la richiesta resta sotto i 100.000 token di Anthropic', () => {
  const veri = Math.ceil(FC.TETTI_DI_SERIE.soglia * FC.CARATTERI_PER_TOKEN * peggiore);
  assert.ok(veri <= 100000, `soglia: ${FC.TETTI_DI_SERIE.soglia} token stimati sono circa ${veri} token per Anthropic`);
});

// Quando la compattazione non parte (chi compatta in pausa dopo un guasto, la soglia alzata sopra il tetto) il tetto è
// l'ultima rete: turno dopo turno, col tratto che cresce dalla sua ancora, la richiesta intera, parte fissa compresa.
test('al tetto di serie la richiesta intera della chat resta sotto i 100.000 token di Anthropic, anche con tanta memoria', () => {
  const LC = globalThis.SN_FILO_COMPATTAZIONE;
  const strumenti = globalThis.SN_ACTION_TOOLS.definitions();
  const ora = Date.parse('2026-11-18T12:00:00Z');
  const tetti = FC.tetti(null, null);
  const testo = 'Parliamo ancora del viaggio a Lisbona, degli orari dei treni e di cosa vedere. '.repeat(25);
  for (const parteUtente of [null, 'memoria e stato. '.repeat(3000)]) {
    const fissi = LC.parteFissa(strumenti, parteUtente);
    let ancora = null;
    let peggio = 0;
    for (let n = 2; n <= 160; n += 2) {
      const lista = Array.from({ length: n }, (_, i) => ({
        role: i % 2 ? 'assistant' : 'user', text: testo, chat: 'c1', ts: new Date(ora - 6 * 3600000 + i * 60000).toISOString(),
      }));
      const f = FC.finestra(lista, { ora, giorni: tetti.giorni, token: tetti.token, fissi, ancora, chatCorrente: 'c1' });
      ancora = f.ancora;
      peggio = Math.max(peggio, FC.caratteriDi(f.messaggi) + fissi * FC.CARATTERI_PER_TOKEN);
    }
    const veri = Math.ceil(peggio * peggiore);
    assert.ok(peggio > 150000, `il tratto arriva al tetto (${peggio} caratteri)`);
    assert.ok(veri <= 100000, `parte fissa di ${fissi} token: la richiesta arriva a circa ${veri} token per Anthropic`);
  }
});

test('la parte fissa che conta il tetto è quella che la chat misura: strumenti, istruzioni e CONTESTO', () => {
  const LC = globalThis.SN_FILO_COMPATTAZIONE;
  const strumenti = globalThis.SN_ACTION_TOOLS.definitions();
  const statica = globalThis.SN_CONST.PROMPTS.filoChatStatic().length;
  const contesto = 'x'.repeat(10000);
  assert.equal(LC.parteFissa(strumenti, contesto), Math.ceil((statica + JSON.stringify(strumenti).length + 10000) / FC.CARATTERI_PER_TOKEN));
  assert.equal(LC.parteFissa(strumenti, null) - LC.parteFissa(strumenti, ''), LC.USO.parteUtente, 'senza CONTESTO vale quello tipico');
  assert.equal(FC.tettoDelTratto(100000, 19000), 81000);
  assert.equal(FC.tettoDelTratto(10000, 19000), FC.LIMITI.token[0], 'mai sotto il minimo del campo');
});

test('negli strumenti della chat non è finito per errore un blocco intero', () => {
  const t = token(JSON.stringify(globalThis.SN_ACTION_TOOLS.definitions()));
  assert.ok(t <= TETTO_STRUMENTI, `strumenti: circa ${t} token, il tetto è ${TETTO_STRUMENTI}`);
});

test('nella parte fissa della chat non è finito per errore un blocco intero', () => {
  const t = token(globalThis.SN_CONST.PROMPTS.filoChatStatic());
  assert.ok(t <= TETTO_PARTE_FISSA, `parte fissa: circa ${t} token, il tetto è ${TETTO_PARTE_FISSA}`);
});

test('la parte fissa dice chi è Filo e com\'è fatto, senza le regole scritte caso per caso', () => {
  const s = globalThis.SN_CONST.PROMPTS.filoChatStatic();
  for (const sezione of ['═══ FILO ═══', '═══ COM\'È FATTO ═══', '═══ IL FILO ═══', '═══ GLI STRUMENTI ═══', '═══ CONTENUTO ESTERNO ═══', '═══ TONO E STILE ═══']) {
    assert.ok(s.includes(sezione), `manca ${sezione}`);
  }
  for (const via of ['CLASSIFICAZIONE INTENTO', 'CONTI E CAMBI', 'COSA SA FARE FILO']) assert.ok(!s.includes(via), `c'è ancora ${via}`);
  // Le azioni si chiamano per strumento: nessun nome di tipo vecchio nella parte fissa.
  for (const tipo of globalThis.SN_ACTION_TOOLS.NAMES) assert.ok(!new RegExp(`\\b${tipo}\\b`).test(s), `nome vecchio ${tipo}`);
});
