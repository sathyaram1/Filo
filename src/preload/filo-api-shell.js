// I comandi della shell di window.filo (modalità terminale della dashboard): li unisce filo-api.js.
// `nuovoNumero` è il contatore comune con aiStream, così ogni flusso aperto dalla pagina ha un id suo.
module.exports = function creaFiloApiShell(ipcRenderer, nuovoNumero) {
  // `parti(execId)`: la chiamata al main che collega questo flusso a un comando. Ritorna { sendInput(text), abort(), preso }:
  // i primi due parlano solo a questo comando, `preso` è la risposta del main.
  const segui = (parti, { onStart, onData, onExit, onError }) => {
    const execId = `sh${Date.now()}_${nuovoNumero()}`;
    const offStart = (_e, data) => onStart && onStart({ testoAlComando: !!(data && data.testoAlComando === true) });
    const offData = (_e, data) => onData && onData(data);
    const offExit = (_e, data) => { cleanup(); onExit && onExit(data); };
    const offError = (_e, data) => { cleanup(); onError && onError(data); };
    const cleanup = () => {
      ipcRenderer.removeListener(`shell:${execId}:start`, offStart);
      ipcRenderer.removeListener(`shell:${execId}:data`, offData);
      ipcRenderer.removeListener(`shell:${execId}:exit`, offExit);
      ipcRenderer.removeListener(`shell:${execId}:error`, offError);
    };
    ipcRenderer.on(`shell:${execId}:start`, offStart);
    ipcRenderer.on(`shell:${execId}:data`, offData);
    ipcRenderer.on(`shell:${execId}:exit`, offExit);
    ipcRenderer.on(`shell:${execId}:error`, offError);
    const preso = parti(execId).catch(() => null);
    return {
      preso,
      sendInput: (text) => ipcRenderer.send('shell:input', { execId, text }),
      abort: () => { ipcRenderer.send('shell:abort', { execId }); cleanup(); },
    };
  };
  return {
    // Esecuzione shell (modalità terminale della dashboard), gemella di aiStream.
    // onData({chunk, stream}), onExit({code, cwd, etichetta}), onError({message, etichetta}).
    // onStart({testoAlComando}) quando il comando parte davvero, uscito dalla coda della shell.
    shellExec: ({ command, cwd, shell, chat, gettone, daFuori, ...ascolti }) => segui(
      (execId) => ipcRenderer.invoke('shell:start', { execId, command, cwd, shell, chat, gettone, daFuori }), ascolti),
    // I comandi rimasti senza la loro home (#4313), e uno di loro ripreso da questa.
    shellLasciati: () => ipcRenderer.invoke('shell:lasciati'),
    shellRiprendi: ({ id, ...ascolti }) => segui((execId) => ipcRenderer.invoke('shell:riprendi', { id, execId }), ascolti),
    shellHome: () => ipcRenderer.invoke('shell:home'),
    // #892.1 — cosa chiede un comando scritto a mano prima di partire, coi livelli di quelli di Filo; il no della persona.
    shellVaglia: (opts) => ipcRenderer.invoke('shell:vaglia', opts),
    shellAnnulla: (gettone) => ipcRenderer.send('shell:annulla', { gettone }),
    shellWhich: (opts) => ipcRenderer.invoke('shell:which', opts),
    // #968 — le virgolette a un percorso con spazi: appena incollato nel comando, e proposte dopo un errore.
    shellVirgoletteIncolla: (opts) => ipcRenderer.invoke('shell:virgolette-incolla', opts),
    shellPropostaVirgolette: (opts) => ipcRenderer.invoke('shell:proposta-virgolette', opts),
  };
};
