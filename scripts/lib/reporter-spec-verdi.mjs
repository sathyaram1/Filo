// Reporter di Playwright del controllo di fine lavoro: segna verde uno spec appena tutti i suoi test hanno l'esito
// atteso, così un comando ucciso al tetto (anche senza preavviso) non perde quelli già passati (#2113).
// File, chiave e radice da FILO_SPEC_VERDI_FILE, _CHIAVE e _RADICE; gli spec in corso in FILO_SPEC_IN_CORSO_FILE (#3048).

import { relative, sep } from 'node:path';
import { scriviJson } from './campione-memoria.mjs';
import { segnaSpecVerdi, togliSpecVerdi } from './spec-verdi.mjs';

export default class SpecVerdi {
  onBegin(_config, suite) {
    this.fileInCorso = process.env.FILO_SPEC_IN_CORSO_FILE || '';
    this.inCorso = new Map();
    this.partiti = new Map();
    this.file = process.env.FILO_SPEC_VERDI_FILE || '';
    this.chiave = process.env.FILO_SPEC_VERDI_CHIAVE || '';
    this.segnati = new Set();
    this.rotto = false;
    // config.rootDir è la cartella dei test, non quella da cui gli spec prendono il nome: si parte dal lancio.
    this.radice = process.env.FILO_SPEC_VERDI_RADICE || process.cwd();
    this.esiti = new Map();
    for (const t of suite.allTests()) {
      const s = this.nome(t);
      if (!this.esiti.has(s)) this.esiti.set(s, new Map());
      this.esiti.get(s).set(t.id, false);
    }
    this.scriviInCorso();
  }

  nome(t) {
    return relative(this.radice, t.location.file).split(sep).join('/').replace(/\.spec\.mjs$/, '');
  }

  // Uno spec è in corso dal primo test che parte all'ultimo che finisce; coi lavoratori in parallelo sono più d'uno.
  contaInCorso(test, passo) {
    if (!this.fileInCorso) return;
    const s = this.nome(test);
    const prima = this.inCorso.get(s) || 0;
    const dopo = Math.max(0, prima + passo);
    if (dopo) this.inCorso.set(s, dopo); else this.inCorso.delete(s);
    // Da quando gira lo spec, non il suo test di adesso: il battito lo porta al server (#3248).
    if (dopo && !this.partiti.has(s)) this.partiti.set(s, new Date().toISOString());
    if (!prima !== !dopo) this.scriviInCorso();
  }

  scriviInCorso() {
    if (!this.fileInCorso) return;
    const spec = [...this.inCorso.keys()].sort();
    scriviJson(this.fileInCorso, { ora: new Date().toISOString(), spec, da: Object.fromEntries(spec.map((s) => [s, this.partiti.get(s)])) });
  }

  onTestBegin(test) { this.contaInCorso(test, 1); }

  onEnd() { this.inCorso.clear(); this.scriviInCorso(); }

  // Una regola sola: verde finché l'ULTIMO esito di ogni test è quello atteso. Un salto imposto da un errore prima
  // (preparazione caduta, gruppo in fila) ha come atteso «passato» e non conta; un test già passato che torna rosso a
  // un nuovo tentativo del gruppo toglie il segno.
  onTestEnd(test, result) {
    this.contaInCorso(test, -1);
    if (!this.file || !this.chiave) return;
    const s = this.nome(test);
    const esiti = this.esiti.get(s);
    if (!esiti) return;
    esiti.set(test.id, result.status === test.expectedStatus);
    const verde = !this.rotto && [...esiti.values()].every(Boolean);
    if (verde && !this.segnati.has(s)) { this.segnati.add(s); segnaSpecVerdi(this.file, this.chiave, [s]); }
    if (!verde && this.segnati.has(s)) { this.segnati.delete(s); togliSpecVerdi(this.file, this.chiave, [s]); }
  }

  // Un errore fuori da un test (chiusura di una fixture di worker, un globalTeardown) fa rosso il lancio senza dire di
  // quale spec: nessuno spec di questo lancio resta verde, sennò il rilancio salterebbe il rosso.
  onError() {
    this.rotto = true;
    if (this.file && this.chiave && this.segnati.size) togliSpecVerdi(this.file, this.chiave, [...this.segnati]);
    this.segnati.clear();
  }

  printsToStdio() { return false; }
}
