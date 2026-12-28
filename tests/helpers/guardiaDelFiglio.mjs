// Gira dentro ogni processo di tests/helpers/figliDiProva.mjs, prima del suo programma: se la prova che l'ha lanciato
// sparisce, si uccide. Il padre si legge dall'ambiente: uno già morto prima di qui lascerebbe come padre l'adottivo.

const padre = Number(process.env.FILO_PADRE_DELLA_PROVA);
const gruppo = !!process.env.FILO_CAPO_DEL_GRUPPO;
// Chi lancia lui non è un figlio della prova: non deve credersi sorvegliato.
delete process.env.FILO_PADRE_DELLA_PROVA;
delete process.env.FILO_CAPO_DEL_GRUPPO;
if (padre) setInterval(() => { if (process.ppid !== padre) process.kill(gruppo ? -process.pid : process.pid, 'SIGKILL'); }, 200).unref();
