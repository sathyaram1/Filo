// Scacchissimi in Filo: la home del gioco parte da un foglio bianco che js/home-sheet.js scrive.
// Script classico e non inline (la CSP delle pagine filo:// li blocca); se lo script del foglio non arriva,
// dopo qualche secondo si vede comunque tutto.
document.documentElement.classList.add('sheet-writing', 'sheet-blank');
setTimeout(function () { document.documentElement.classList.remove('sheet-writing', 'sheet-blank'); }, 6000);
