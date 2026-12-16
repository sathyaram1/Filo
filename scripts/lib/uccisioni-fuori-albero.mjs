// Le uccisioni che da una prova arrivano fuori dal suo albero (#3248): per nome, il proprio gruppo o tutti, il genitore,
// il gruppo di un processo che il file non ha fatto capo. Una prova così può fermare finish:check o la sessione che la
// lancia. Regola statica, sul testo; la sentinella è tests/unit/proveNonUccidonoFuori.test.mjs.

const PER_NOME = [
  [/\bpkill\b/, 'pkill uccide per nome'],
  [/\bkillall\b/, 'killall uccide per nome'],
  [/taskkill[^\n]*\/IM\b/i, 'taskkill /IM uccide per nome'],
  [/Stop-Process[^\n]*-Name\b/i, 'Stop-Process -Name uccide per nome'],
  [/\bpgrep\b[^\n]*\|\s*xargs\s+kill\b/, 'pgrep | xargs kill uccide per nome'],
  [/\bkill\b[^\n]*\$\(\s*pgrep\b/, 'kill $(pgrep …) uccide per nome'],
];

const TROPPO_LARGO = [
  [/process\.kill\(\s*0\s*[,)]/, 'process.kill(0) colpisce il proprio gruppo: finish:check e chi lo ha lanciato'],
  [/process\.kill\(\s*-\s*1\s*[,)]/, 'process.kill(-1) colpisce ogni processo dell\'utente'],
  [/process\.kill\(\s*-\s*process\.pid\s*[,)]/, 'process.kill(-process.pid) colpisce il gruppo in cui è nato chi esegue la prova'],
  [/process\.kill\(\s*process\.ppid\s*[,)]/, 'process.kill(process.ppid) colpisce chi ha lanciato la prova'],
  [/(^|[\s;&|'"`(])kill\s+(-[A-Za-z0-9]+\s+)*(--\s+)?(-1|0)(?![\w.])/, 'kill 0 / kill -1 colpiscono il proprio gruppo o ogni processo'],
];

// Fa capo di un gruppo chi lancia con `detached`; Playwright fa capo del suo gruppo l'Electron che apre (app.process()).
const FA_CAPO = /\bdetached\s*:|\.process\(\)\s*\.pid\b/;
const GRUPPO = /process\.kill\(\s*-\s*(?!1\s*[,)])(?!process\.pid\b)[A-Za-z_$(]/;

/** Le uccisioni fuori albero nel testo di un file: [{ riga, perche }]. PURA. */
export function uccisioniFuoriAlbero(testo) {
  const out = [];
  const righe = String(testo || '').split('\n');
  const capo = FA_CAPO.test(String(testo || ''));
  righe.forEach((r, i) => {
    for (const [re, perche] of [...PER_NOME, ...TROPPO_LARGO]) if (re.test(r)) out.push({ riga: i + 1, perche });
    if (!capo && GRUPPO.test(r)) {
      out.push({ riga: i + 1, perche: 'uccide un gruppo di processi che questo file non ha fatto capo (nessun lancio con detached)' });
    }
  });
  return out;
}
