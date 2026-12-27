package red.filo.app.aree.chiedi

import android.net.Uri
import java.io.File
import java.io.IOException
import red.filo.app.ServiziVeri
import red.filo.app.aree.condividere.ArgomentiVeri
import red.filo.app.aree.condividere.FotoPronta
import red.filo.app.aree.condividere.IMPOSTAZIONI_DEGLI_ARGOMENTI
import red.filo.app.aree.condividere.Officina
import red.filo.app.aree.dati.Dati as AreaDati
import red.filo.app.aree.dati.Rimessa
import red.filo.app.aree.dati.Salvataggio
import red.filo.app.aree.dati.lavoriSuiDati
import red.filo.app.comune.Area
import red.filo.app.comune.Servizi
import red.filo.app.comune.contratti.LimitiDelModello

/** Sul computer le foto e i PDF non si aprono: le pagine sono quelle scritte dopo «%PDF-», i pezzi di una foto il numero in fondo. */
private object OfficinaDiProva : Officina {
    private fun pezzi(foto: File) = foto.readText().substringAfterLast(' ').toIntOrNull() ?: 1
    override fun foto(da: File, a: File, limiti: LimitiDelModello): FotoPronta { da.copyTo(a); return FotoPronta(false, pezzi(a)) }
    override fun aPezzi(foto: File, limiti: LimitiDelModello, dove: (IntRange) -> File) = List(pezzi(foto)) { i -> dove(i..i).apply { writeText("striscia $i") } }
    override fun pagine(pdf: File): Int = pdf.readText().removePrefix("%PDF-").substringBefore(' ').toIntOrNull() ?: throw IOException("rovinato")
    override fun ridisegna(da: File, pagine: IntRange?, a: File, fatte: (Int) -> Unit) = a.writeText("%PDF- solo $pagine")
}

internal object ArgomentiDiProva : Area {
    override val nome = "condividere"
    override val impostazioni = IMPOSTAZIONI_DEGLI_ARGOMENTI
    override fun argomenti(servizi: Servizi) = ArgomentiVeri(servizi, OfficinaDiProva)
    override fun avvia(servizi: Servizi) = (servizi.argomenti as ArgomentiVeri).avvia()
}

/** Il telefono di prova si riaccende con anche le aree di `main`, come l'app vera. [nuovo]: è un altro telefono, vuoto. */
internal fun Banco.conAree(vararg aree: Area, nuovo: Boolean = false) {
    fun campo(nome: String) = Banco::class.java.getDeclaredField(nome).apply { isAccessible = true }
    spegni()
    if (nuovo) contesto.deleteDatabase("filo.db")
    @Suppress("UNCHECKED_CAST")
    val chiedi = AreaChiedi(campo("attrezzi").get(this) as (Servizi) -> Attrezzi)
    val servizi = ServiziVeri(contesto, listOf<Area>(chiedi) + aree)
    campo("servizi").set(this, servizi)
    servizi.aree.avvia()
}

internal fun Banco.copia() = File(contesto.cacheDir, "prova-3571.zip")

internal suspend fun Banco.salvaIDati() = with(servizi.lavoriSuiDati) {
    copia().delete()
    salva(Uri.fromFile(copia())); aspetta()
    check(salvataggio.value is Salvataggio.Fatto) { "non salvati: ${salvataggio.value}" }
}

internal suspend fun Banco.rimettiIDati() = with(servizi.lavoriSuiDati) {
    leggi(Uri.fromFile(copia())); aspetta()
    check(rimessa.value is Rimessa.DaConfermare) { "non letti: ${rimessa.value}" }
    aggiungi(); aspetta()
    check(rimessa.value is Rimessa.Fatta) { "non rimessi: ${rimessa.value}" }
}

internal val LeAreeDeiDati = AreaDati
