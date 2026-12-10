// #1317 (pacchetto #551.1, #551.2, #551.3): la lettura dei documenti davanti ai file normali che la rompevano.
// Codifica: si confrontano le letture invece di spostare una soglia; caratteri di servizio che sono contenuto; nota al
// modello che dice cosa è successo davvero. Nomi: estensione mancante o sbagliata, puntini di sospensione, grassetto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DR = require(join(ROOT, 'src', 'main', 'services', 'documentRead.js'));
require(join(ROOT, 'src', 'main', 'services', 'loader.js'));
const O = require(join(ROOT, 'src', 'main', 'services', 'osservazioniPerModello.js'));

const TMP = cartellaTemporanea('filo-sviste-');
process.on('exit', () => { try { togliCartella(TMP); } catch (_) {} });

let n = 0;
const scrivi = (contenuto, nome = `doc-${++n}.txt`) => {
  const p = join(TMP, nome);
  writeFileSync(p, contenuto);
  return p;
};
const guasta = (buf, posizioni) => {
  const b = Buffer.from(buf);
  for (const p of posizioni) b[p] = 0;
  return b;
};
const AZ = require(join(ROOT, 'src', 'main', 'services', 'azioni', 'file.js'));
// Quello che Filo scrive al modello sotto il documento letto, passando dall'azione di lettura vera: è lei che ricopia i
// campi dell'esito, e un campo che cade lì non arriva alla nota (#1317 giro 1).
const notaAlModello = async (r) => {
  const azione = { type: 'LEGGI_DOCUMENTO', percorso: r.requested || r.path };
  const esito = await AZ.LEGGI_DOCUMENTO(azione, { confirmed: true, sender: null, decisione: { conCosto: () => 'si' } });
  azione._output = esito.output;
  return O.observationsForPrompt([azione]);
};

// ── #551.1: un testo con qualche byte guasto non diventa una fila di ideogrammi ──

test('un promemoria con tre byte guasti a distanza pari si legge com\'è scritto, non in ideogrammi', async () => {
  const testo = 'Promemoria: chiamare l\'idraulico martedì.';
  const buono = Buffer.from(testo, 'utf8');
  for (const posizioni of [[1, 3, 5], [0, 2, 4], [7, 19, 31], [10, 20, 30], [11, 21, 33], [2, 14, 26]]) {
    const r = await DR.readDocument(scrivi(guasta(buono, posizioni)));
    assert.equal(r.ok, true, `${posizioni}: ${r.detail}`);
    assert.notEqual(r.codifica, 'due-byte', `${posizioni}: riletto a due byte: ${JSON.stringify(r.text)}`);
    assert.ok(!/[㐀-鿿]/.test(r.text), `${posizioni}: ideogrammi al posto del promemoria: ${r.text}`);
    // Resta il promemoria com'è scritto, meno i tre caratteri guasti.
    assert.equal(r.text, [...testo].filter((_, i) => !posizioni.includes(i)).join(''));
    assert.equal(r.caratteriTolti, 3);
  }
});

test('una nota lunga con un decimo delle coppie guaste si legge, e non si dà la colpa alla codifica', async () => {
  const frase = 'Nota di lavoro: il geometra conferma le tracce per giovedì, il fornitore consegna lunedì. ';
  for (const ripeti of [3, 45]) {
    const buono = Buffer.from(frase.repeat(ripeti), 'utf8');
    // Un byte guasto ogni dieci coppie, tutti dallo stesso lato: è il caso che faceva rileggere il file a due byte.
    const posizioni = [];
    for (let p = 1; p < buono.length; p += 20) posizioni.push(p);
    const r = await DR.readDocument(scrivi(guasta(buono, posizioni)));
    assert.equal(r.ok, true, `${buono.length} byte: ${r.detail}`);
    assert.notEqual(r.codifica, 'due-byte');
    assert.ok(r.text.includes('fornitore') || r.text.includes('geometra'), r.text.slice(0, 120));
    assert.equal(r.caratteriTolti, posizioni.length);
  }
});

// Testi veri in più lingue: un testo a 8 bit con byte guasti resta a 8 bit, uno a due byte senza firma si riconosce.
const TESTI = {
  italiano: 'Nota del cantiere: il geometra ha confermato che le tracce saranno pronte entro giovedì, mentre il fornitore consegna lunedì. Il preventivo è di 12.400 euro.\r\n',
  inglese: 'Meeting notes, March 3rd. We agreed to move the launch to April because the supplier is late. Budget stays at $45,000.\r\n',
  cinese: '今天我们开会讨论了新项目的计划。大家都同意下个月开始，预算大约是五十万元。请在星期五之前把报告发给我，谢谢！\r\n',
  giapponese: '明日の会議は午後三時からです。資料は前日までに共有してください。よろしくお願いします。\r\nわからないことがあれば、いつでも聞いてください。\r\n',
  sillabe: 'きょうは とても いい てんきですね。あしたも はれると いいですね。\r\nおかあさんと いっしょに こうえんへ いきました。\r\n',
  coreano: '내일 회의는 오후 세 시에 시작합니다. 자료는 전날까지 공유해 주세요. 감사합니다.\r\n',
  russo: 'Завтра собрание в три часа дня. Пожалуйста, пришлите отчёт до пятницы. Спасибо!\r\n',
  greco: 'Αύριο η συνάντηση είναι στις τρεις το απόγευμα. Παρακαλώ στείλτε την αναφορά.\r\n',
  // Chiavi, codici e identificativi hanno cifre fra le lettere: non sono giapponese letto a 8 bit.
  codici: 'KEY=4F9C2A7E1B8D3065C4A9E2F71D0B6C3A\nid=550e8400-e29b-41d4-a716-446655440000\nA0B12;Vite M4x20;IT60X0542811101000000123456\n',
};

test('un testo cinese, giapponese o coreano a due byte senza firma si legge, non è una codifica sconosciuta', async () => {
  for (const nome of ['cinese', 'giapponese', 'sillabe', 'coreano']) {
    const r = await DR.readDocument(scrivi(Buffer.from(TESTI[nome], 'utf16le')));
    assert.equal(r.ok, true, `${nome}: ${r.detail}`);
    assert.equal(r.text, TESTI[nome].trim(), nome);
    assert.equal(r.codifica, 'due-byte');
    assert.equal(r.codificaIndovinata, true, 'senza firma la lettura è un\'ipotesi');
  }
});

test('il confronto delle letture regge a caso: guasti fino a un quinto delle coppie, ogni lingua e ogni verso', () => {
  let seme = 1317;
  const caso = () => ((seme = (Math.imul(seme, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  const sbagli = [];
  for (const [nome, t] of Object.entries(TESTI)) {
    for (const verso of ['le', 'be']) {
      for (const volte of [1, 10]) {
        const b = Buffer.from(t.repeat(volte), 'utf16le');
        if (verso === 'be') b.swap16();
        if (DR.pareDueByte(b) !== verso) sbagli.push(`${nome} a due byte (${verso}, x${volte})`);
      }
    }
    for (const volte of [1, 10]) {
      const buono = Buffer.from(t.repeat(volte), 'utf8');
      if (DR.pareDueByte(buono)) sbagli.push(`${nome} intatto`);
      for (let k = 0; k < 60; k++) {
        const quota = 0.005 + caso() * 0.2;
        const lato = caso() < 0.5 ? 0 : 1;
        const stessoLato = caso() < 0.7;
        const posizioni = [];
        for (let j = 0; j < Math.max(1, Math.round(quota * buono.length / 2)); j++) {
          let p = Math.floor(caso() * buono.length);
          if (stessoLato) p = Math.min(buono.length - 1, p - (p % 2) + lato);
          posizioni.push(p);
        }
        if (DR.pareDueByte(guasta(buono, posizioni))) sbagli.push(`${nome} x${volte} con ${posizioni.length} byte guasti`);
      }
    }
  }
  assert.deepEqual(sbagli, []);
});

test('la lettura giusta la sceglie il confronto anche davanti a un file che non è testo', () => {
  const binario = Buffer.alloc(4000);
  for (let i = 0; i < binario.length; i++) binario[i] = (Math.imul(i, 2654435761) >>> 13) & 0xff;
  assert.equal(DR.pareDueByte(binario), '');
  assert.equal(DR.looksLikeText(binario), false);
});

// ── La nota al modello dice cosa è successo davvero ────────────────────────────

test('la vecchia marca di fine file si toglie senza dire che il file ha caratteri rotti', async () => {
  const r = await DR.readDocument(scrivi(Buffer.concat([Buffer.from('Spesa: latte, pane, uova.\r\n', 'latin1'), Buffer.from([0x1a])])));
  assert.equal(r.ok, true);
  assert.equal(r.text, 'Spesa: latte, pane, uova.');
  assert.equal(r.caratteriTolti, 0);
  assert.equal(r.bytesPersi, 0);
  assert.ok(!/«�»|tolt/.test(await notaAlModello(r)), await notaAlModello(r));
});

test('i caratteri tolti si dicono tolti, i rombi rimasti si dicono rombi', async () => {
  const tolti = await DR.readDocument(scrivi(guasta(Buffer.from('Promemoria: chiamare l\'idraulico martedì.', 'utf8'), [7])));
  const nota = await notaAlModello(tolti);
  assert.match(nota, /1 carattere guasto .* è stato tolto/);
  assert.ok(!nota.includes('compaiono come «�»'), 'dice che un carattere tolto compare come rombo');

  const conRombo = Buffer.concat([Buffer.from('Città di Torino, attività del mese: ', 'utf8'), Buffer.from([0xff]), Buffer.from(' fine.', 'utf8')]);
  const rombi = await DR.readDocument(scrivi(conRombo));
  assert.equal(rombi.bytesPersi, 1);
  assert.equal(rombi.caratteriTolti, 0);
  assert.ok(rombi.text.includes('�'));
  assert.match(await notaAlModello(rombi), /compaiono come «�»/);
  assert.ok(!/tolt/.test(await notaAlModello(rombi)));
});

test('quando la tabella è indovinata la nota per il modello lo dice', async () => {
  const ansi = await DR.readDocument(scrivi(Buffer.from([...Buffer.from('Contratto '), 0x97, ...Buffer.from(' attivit'), 0xe0, ...Buffer.from(' 12 '), 0x80])));
  assert.equal(ansi.text, 'Contratto — attività 12 €');
  assert.equal(ansi.codificaIndovinata, true);
  assert.match(await notaAlModello(ansi), /non dichiara la sua codifica: è letto con la tabella di Windows/);

  const senzaFirma = await DR.readDocument(scrivi(Buffer.from(TESTI.cinese, 'utf16le')));
  assert.match(await notaAlModello(senzaFirma), /non dichiara la sua codifica: è letto a due byte per carattere/);

  const conFirma = await DR.readDocument(scrivi(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(TESTI.cinese, 'utf16le')])));
  const utf8 = await DR.readDocument(scrivi(Buffer.from('Città — 12 €', 'utf8')));
  for (const r of [conFirma, utf8]) {
    assert.equal(r.codificaIndovinata, false);
    assert.ok(!/non dichiara la sua codifica/.test(await notaAlModello(r)));
  }
});

// ── Caratteri di servizio che sono contenuto ──────────────────────────────────

test('l\'esportazione di un gestionale coi separatori di una volta si legge, coi campi divisi', async () => {
  const US = '\u001f';
  const righe = ['Data', 'Causale', 'Importo'].join(US);
  const movimenti = [righe];
  let totale = 0;
  for (let i = 0; i < 120; i++) {
    const importo = (i % 7) + 0.5;
    totale += importo;
    movimenti.push([`0${(i % 9) + 1}/03/2026`, `Pagamento fornitore ${i}`, importo.toFixed(2).replace('.', ',')].join(US));
  }
  const r = await DR.readDocument(scrivi(Buffer.from(`${movimenti.join('\r\n')}\r\n`, 'utf8'), 'movimenti.dat'));
  assert.equal(r.ok, true, r.detail);
  assert.equal(r.separatori, true);
  assert.equal(r.caratteriTolti, 0);
  const campi = r.text.split('\r\n').filter(Boolean).slice(1).map((riga) => riga.split('\t'));
  assert.equal(campi.length, 120);
  const somma = campi.reduce((s, c) => s + Number(c[2].replace(',', '.')), 0);
  assert.equal(somma.toFixed(2), totale.toFixed(2));
  assert.match(await notaAlModello(r), /separatori di una volta, qui resi come tabulazioni/);

  // Senza a capo i record li divide il separatore di record, i campi quello di unità.
  const record = DR.interpretaServizio(`a${US}1\u001eb${US}2\u001e`);
  assert.equal(record.text, 'a\t1\nb\t2\n');
});

// #1317 giro 2: bastava un a capo nel file perché il separatore di record diventasse una tabulazione, e il modello
// riceveva tutti i movimenti su una riga sola.
test('il separatore di record divide i movimenti anche in un file con un a capo in fondo o dopo l\'intestazione', async () => {
  const [US, RS] = ['\u001f', '\u001e'];
  const movimenti = Array.from({ length: 120 }, (_, i) => [`2025-03-${String((i % 28) + 1).padStart(2, '0')}`, `Movimento ${i + 1}`, (i * 3.5).toFixed(2)].join(US));
  for (const [cosa, file] of [
    ['un a capo in fondo', `${movimenti.join(RS)}\r\n`],
    ['l\'intestazione su una riga sua', `Data${US}Causale${US}Importo\n${movimenti.join(RS)}`],
    ['il separatore e l\'a capo insieme', `${movimenti.join(`${RS}\n`)}${RS}\n`],
  ]) {
    const r = await DR.readDocument(scrivi(Buffer.from(file, 'utf8'), 'estratto.dat'));
    assert.equal(r.ok, true, `${cosa}: ${r.detail}`);
    const righe = r.text.split(/\r?\n/).filter((x) => x.startsWith('2025-'));
    assert.equal(righe.length, 120, `${cosa}: ${JSON.stringify(r.text.slice(0, 160))}`);
    assert.deepEqual(righe[119].split('\t'), ['2025-03-08', 'Movimento 120', '416.50'], cosa);
    assert.equal(r.text.split(/\r?\n/).filter((x) => !x.trim()).length, cosa === 'un a capo in fondo' ? 1 : 0, `${cosa}: niente righe vuote in mezzo`);
  }
  // In un file a righe senza separatore di record, quello di gruppo divide i campi (i codici a barre letti uno per riga).
  assert.equal(DR.interpretaServizio('01\u001d10ABC\n02\u001d10XYZ\n').text, '01\t10ABC\n02\t10XYZ\n');
});

test('il registro con la barra di avanzamento si legge come lo mostrava il terminale', async () => {
  let registro = '';
  for (let i = 0; i <= 100; i += 5) registro += `Scarico attività ${String(i).padStart(3)}%${'\b'.repeat(4)}`;
  registro += '\nTOTALE: 931,50 € — pratica conclusa\n';
  const r = await DR.readDocument(scrivi(Buffer.from(registro.repeat(40), 'utf8'), 'scarico.log'));
  assert.equal(r.ok, true, r.detail);
  assert.equal(r.caratteriTolti, 0);
  assert.ok(!r.text.includes('\b'));
  assert.ok(r.text.startsWith('Scarico attività'), r.text.slice(0, 80));
  assert.ok(r.text.includes('100%'), r.text.slice(0, 200));
  assert.ok(r.text.includes('TOTALE: 931,50 € — pratica conclusa'));
});

test('un file pieno di caratteri di controllo resta rifiutato: è il segno di una tabella sbagliata', async () => {
  const rumore = Buffer.alloc(600);
  for (let i = 0; i < rumore.length; i++) rumore[i] = i % 3 === 0 ? 0x41 + (i % 26) : 1 + (i % 7);
  // Un testo russo a quattro byte per carattere: né a 8 bit né a due byte viene fuori un testo.
  const quattro = Buffer.alloc(TESTI.russo.length * 4);
  [...TESTI.russo].forEach((c, i) => quattro.writeUInt32LE(c.codePointAt(0), i * 4));
  for (const b of [rumore, quattro]) {
    const r = await DR.readDocument(scrivi(b));
    assert.equal(r.ok, false, JSON.stringify(r.text.slice(0, 40)));
    assert.equal(r.error, 'unreadable');
  }
});

// ── #551.2 e #551.3: nomi e percorsi ─────────────────────────────────────────

test('un documento chiesto senza estensione, o con quella sbagliata, si apre se il candidato è uno', async () => {
  const dir = join(TMP, 'estensioni');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'Bilancio 2025.txt'), 'Totale attivo: 1.000', 'utf8');
  writeFileSync(join(dir, 'Appunti riunione.md'), '# Riunione\nDecisioni prese', 'utf8');
  const senza = await DR.readDocument(join(dir, 'Bilancio 2025'));
  assert.equal(senza.ok, true, senza.detail);
  assert.equal(senza.name, 'Bilancio 2025.txt');
  assert.equal(senza.requested, join(dir, 'Bilancio 2025'));
  const sbagliata = await DR.readDocument(join(dir, 'Appunti riunione.txt'));
  assert.equal(sbagliata.ok, true, sbagliata.detail);
  assert.equal(sbagliata.name, 'Appunti riunione.md');
  assert.match(await notaAlModello(sbagliata), /estensione/);

  // Con due candidati non si indovina: si elencano e sceglie l'utente.
  writeFileSync(join(dir, 'Bilancio 2025.pdf'), '%PDF-1.4', 'utf8');
  const due = await DR.readDocument(join(dir, 'Bilancio 2025'));
  assert.equal(due.ok, false);
  assert.match(due.detail, /"Bilancio 2025\.(txt|pdf)", "Bilancio 2025\.(txt|pdf)"/);
  // Un nome diverso non diventa un altro file solo perché la cartella ne ha uno.
  assert.equal((await DR.readDocument(join(dir, 'Bilancio'))).ok, false);
});

test('i puntini di sospensione si perdonano come il trattino lungo', async () => {
  const dir = join(TMP, 'puntini');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'Bozza… contratto.txt'), 'Articolo 1', 'utf8');
  const r = await DR.readDocument(join(dir, 'Bozza... contratto.txt'));
  assert.equal(r.ok, true, r.detail);
  assert.equal(r.name, 'Bozza… contratto.txt');
  assert.equal(DR.nomiCombaciano('Bozza... contratto', 'Bozza… contratto'), true);
});

test('un percorso in grassetto o come indirizzo file:// apre il file, come fra virgolette', async () => {
  const p = scrivi('Il contenuto vero', 'cartella con spazi.txt');
  const url = pathToFileURL(p).href;
  // #1317 giro 2: il grassetto coi trattini bassi e il corsivo, in tutte le forme del Markdown.
  const markdown = [`__${p}__`, `*${p}*`, `_${p}_`, `***${p}***`, `___${p}___`, `*${p}*.`];
  for (const scritto of [`**${p}**`, `**\`${p}\`**`, `\`**${p}**\``, url, `**${url}**`, `«${url}»`, ...markdown]) {
    const r = await DR.readDocument(scritto);
    assert.equal(r.ok, true, `${scritto}: ${r.detail}`);
    assert.equal(r.text, 'Il contenuto vero');
  }
  // La stessa pulizia vale per ciò che l'assistente chiede di aprire.
  require(join(ROOT, 'src', 'shared', 'urlNav.js'));
  assert.equal(globalThis.SN_URL_NAV.percorsoChiesto(`**${p}**`), p);
  assert.equal(globalThis.SN_URL_NAV.percorsoChiesto(`__${p}__`), p);
  // Un nome coi trattini bassi intorno e senza la forma di un percorso resta com'è.
  assert.equal(globalThis.SN_URL_NAV.percorsoChiesto('__pycache__'), '__pycache__');
});

test('un nome che ha già un punto, chiesto senza estensione, apre l\'unico file che si chiama così', async () => {
  for (const [vero, chiesto] of [
    ['Verbale 12.03.2025.txt', 'Verbale 12.03.2025'],
    ['Preventivo v1.2.md', 'Preventivo v1.2'],
    ['Fattura n.45.txt', 'Fattura n.45'],
    // Salvato come «Preventivo.txt» con le estensioni nascoste: sul disco è .txt.txt, l'utente vede .txt.
    ['Preventivo.txt.txt', 'Preventivo.txt'],
  ]) {
    const dir = join(TMP, `punto-${++n}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, vero), `contenuto di ${vero}`, 'utf8');
    const r = await DR.readDocument(join(dir, chiesto));
    assert.equal(r.ok, true, `${chiesto}: ${r.detail}`);
    assert.equal(r.name, vero);
  }
});

test('un testo cinese breve a due byte senza firma si legge com\'è scritto', () => {
  for (const testo of [
    '中华人民共和国是工人阶级领导的以工农联盟',
    '额比上个月增长了百分之二十主要原因是线上',
    '中华人民共和国是工人阶级领导的以工农联盟为基础的人民民主专政的社会主义国家。社会主义制度是中华人民共和国的根本制度。中华人民共和国是工人阶级领导的以工农联盟为基础的人民民主专政的社会',
  ]) {
    for (const verso of ['le', 'be']) {
      const b = Buffer.from(testo, 'utf16le');
      if (verso === 'be') b.swap16();
      const r = DR.testoDiUnFile(b);
      assert.equal(r.ok, true, `${verso}: rifiutato`);
      assert.equal(r.text, testo, verso);
    }
  }
});

test('l\'indice dei documenti legge quello che legge la lettura: niente file segnati illeggibili a torto', async () => {
  const T = require(join(ROOT, 'src', 'main', 'services', 'documentiTesto.js'));
  const US = '\u001f';
  let movimenti = '';
  for (let i = 0; i < 120; i++) movimenti += `0${(i % 9) + 1}/03/2026${US}Pagamento fornitore ${i}${US}${i},50\r\n`;
  const nota = Buffer.from('Nota di lavoro: il geometra conferma le tracce per giovedì, il fornitore consegna lunedì. '.repeat(45), 'utf8');
  const guasti = [];
  for (let p = 1; p < nota.length; p += 20) guasti.push(p);
  let barra = '';
  for (let i = 0; i <= 100; i += 5) barra += `Scarico attività ${String(i).padStart(3)}%${'\b'.repeat(4)}`;
  for (const [nome, contenuto, atteso] of [
    ['movimenti.txt', Buffer.from(movimenti, 'utf8'), 'Pagamento fornitore 119'],
    ['nota.txt', guasta(nota, guasti), 'geometra'],
    ['scarico.txt', Buffer.from(`${barra}\nTOTALE: 931,50 €\n`.repeat(40), 'utf8'), 'TOTALE: 931,50 €'],
  ]) {
    const p = scrivi(contenuto, nome);
    assert.equal((await DR.readDocument(p)).ok, true, nome);
    const e = await T.estrai(p);
    assert.equal(e.errore, '', `${nome}: l'indice lo segna ${e.errore}`);
    assert.ok(e.testo.includes(atteso), `${nome}: ${e.testo.slice(0, 80)}`);
  }
});
