package red.filo.app.aree.ricerca

import org.junit.Test
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TipoDiVoce

/** Esplorazione: il telefono pieno dopo la prima notte. */
class Giro2EsploraTest {
    private val parole = """
        WhatsApp=messaggi,chat,scrivere,gruppi,chiamate,vocali
        Telegram=messaggi,chat,canali,gruppi,scrivere
        Instagram=foto,storie,social,amici,reel
        Facebook=social,amici,bacheca,gruppi,eventi
        TikTok=video,balletti,social,video corti
        LinkedIn=lavoro,colleghi,curriculum,annunci lavoro,contatti di lavoro
        Teams=riunione,lavoro,videochiamata,colleghi,ufficio
        Zoom=riunione,videochiamata,lezione,call
        Gmail=posta,mail,email,lettere,allegati
        Posta Certificata=pec,raccomandata,mail certificata
        PostePay=carta,ricarica,soldi,pagare,prepagata
        Poste Italiane=pacco,raccomandata,bollettino,ufficio postale,libretto,spedire
        Google Maps=strada,indicazioni,navigatore,percorso,mappa,traffico
        Google Traduttore=traduzione,lingue,inglese,tradurre,dizionario
        YouTube=video,musica,guardare,canali,tutorial
        Chrome=internet,siti,navigare,browser,cercare
        Waze=navigatore,traffico,strada,autovelox,percorso
        Moovit=autobus,metro,orari,fermata,mezzi pubblici,tram
        Trenitalia=treno,biglietto,stazione,orari,binario
        Ryanair=volo,aereo,carta d'imbarco,biglietto,viaggio
        Booking=albergo,hotel,vacanza,prenotare,camera
        TripAdvisor=ristoranti,recensioni,dove mangiare,viaggio
        TheFork=ristorante,prenotare,cena,tavolo,sconto
        Glovo=cibo,consegna,cena,pizza,spesa a casa
        Just Eat=cibo,pizza,consegna,cena,ordinare
        Amazon Shopping=comprare,pacco,ordini,acquisti,spedizione,reso
        Netflix=film,serie,guardare,cinema,televisione
        Spotify=musica,canzoni,ascoltare,podcast,playlist
        Shazam=canzone,che canzone è,riconoscere,titolo
        Kindle=libri,leggere,lettura,romanzi
        Telefono=chiamare,numero,telefonata,chiamate perse
        Fotocamera=foto,scattare,selfie,video
        Galleria=foto,immagini,album,ricordi
        Orologio=sveglia,timer,cronometro,svegliare,ora
        Calcolatrice=conti,calcolo,somma,percentuale
        Calendario=appuntamenti,impegni,agenda,scadenze,date
        Note=appunti,promemoria,lista,scrivere,memo
        Meteo=tempo,pioggia,previsioni,temperatura,ombrello,sole
        Salute=passi,sonno,peso,battito
        Strava=corsa,bici,allenamento,sport,percorsi
        Duolingo=lingue,inglese,lezioni,imparare
        Corriere della Sera=notizie,giornale,news,cronaca
        Gazzetta dello Sport=calcio,sport,partite,risultati
        OneFootball=calcio,partite,risultati,classifica,squadra
        Intesa Sanpaolo=banca,conto,bonifico,saldo,soldi,carta
        UniCredit=banca,conto,bonifico,saldo,mutuo
        PayPal=pagare,soldi,pagamenti,mandare soldi
        Satispay=pagare,soldi,pagamenti,negozio
        App IO=bonus,comune,tasse,documenti,cittadino
        CIE ID=carta d'identità,documento,accesso
        PosteID=spid,accesso,identità
        Fascicolo Sanitario=medico,ricette,esami,referti,vaccini,visite
        INPS Mobile=pensione,contributi,assegno,disoccupazione
        Agenzia Entrate=tasse,dichiarazione,cassetto fiscale,fatture
        Enel Energia=bolletta,luce,corrente,contatore,elettricità
        Eni Plenitude=bolletta,gas,luce,riscaldamento,lettura
        A2A Life=bolletta,gas,acqua,luce,rifiuti
        TIM=credito,giga,telefono,ricarica,offerta
        MyVodafone=giga,credito,ricarica,offerta
        Subito=usato,annunci,vendere,comprare
        Vinted=vestiti,usato,vendere,scarpe,moda
        Immobiliare.it=casa,affitto,appartamento,stanza,vendita
        IKEA=mobili,casa,arredamento,cucina
        Decathlon=sport,scarpe,palestra,attrezzi
        Zalando=vestiti,scarpe,moda,abiti
        Lidl Plus=spesa,supermercato,sconti,volantino,scontrino
        Esselunga=spesa,supermercato,punti,carta fedeltà
        ClasseViva=scuola,registro,voti,compiti,assenze
        Argo Famiglia=scuola,registro,voti,pagelle,assenze
        Word=documento,scrivere,testo,lettera,relazione
        Excel=tabella,conti,foglio,numeri
        Dropbox=file,documenti,salvare,archivio
        CamScanner=scansione,scanner,foglio,documenti,pdf
        Canva=grafica,volantino,invito,disegno,locandina
        Burraco Più=carte,giocare,partita
        Scopa=carte,giocare,partita
        Sudoku=numeri,gioco,rompicapo
        EasyPark=parcheggio,sosta,strisce blu,macchina
        Telepass=autostrada,casello,macchina,pedaggio
        Prezzi Benzina=distributore,carburante,gasolio,pieno,macchina
        Autovelox=multa,velocità,radar,macchina
        Glovo=spesa,farmacia
        Authenticator=codice,accesso,verifica,sicurezza
    """.trimIndent().lines().groupBy({ it.substringBefore('=') }, { it.substringAfter('=').split(',') }).mapValues { it.value.flatten().distinct() }

    private fun motore(imparate: Boolean, persone: Boolean): Motore {
        val v = TelefonoInventato.voci.filter { persone || !it.tipo.diPersona }.map { voce ->
            if (imparate && voce.tipo == TipoDiVoce.APP) voce.copy(parole = voce.parole + parole[voce.nome].orEmpty().mapIndexed { i, p -> Parola(p, Origine.MODELLO, if (i < 2) 3 else 2) }) else voce
        }
        return Motore(v, TelefonoInventato.uso)
    }

    private fun Esito.breve() = "${accesa?.let { "INVIO→${it.voce.nome} ${it.legame}" } ?: "a Filo"} nomeIgnoto=$nomeIgnoto (${risultati.size}) ${risultati.take(5).map { "${it.voce.nome}/${it.legame}" }}"

    @Test
    fun refusi() {
        for (persone in listOf(true, false)) {
            val m = motore(true, persone)
            var prove = 0; var trova = 0; var altroAcceso = 0; var parolePerse = 0; var paroleProvate = 0
            val esempi = mutableListOf<String>()
            for (parola in parole.values.flatten().distinct().filter { ' ' !in it && '\'' !in it && it.length >= 5 }) {
                val giuste = m.cerca(parola).risultati.filter { it.legame == Legame.MODELLO }.map { it.voce.id }.toSet()
                if (giuste.isEmpty()) continue
                paroleProvate++
                val storte = (1 until parola.length).map { parola.removeRange(it, it + 1) } + (1 until parola.length - 1).map { parola.substring(0, it) + parola[it + 1] + parola[it] + parola.substring(it + 2) }
                var perse = 0
                val scritte = storte.distinct().filter { it != parola }
                for (s in scritte) {
                    val e = m.cerca(s)
                    prove++
                    if (e.risultati.any { it.voce.id in giuste }) trova++ else { perse++; if (e.accesa != null) altroAcceso++; if (esempi.size < 60) esempi += "$parola/$s→${e.accesa?.voce?.nome ?: "(${e.risultati.size})"}" }
                }
                if (perse * 2 > scritte.size) parolePerse++
            }
            println("REFUSI persone=$persone prove=$prove trova=$trova altroAcceso=$altroAcceso parole=$paroleProvate perse=$parolePerse")
            println("REFUSI $esempi")
            for (s in listOf("bolleta", "boletta", "bollette", "bolltta", "bolletat", "bollletta", "blletta", "bolletya", "lcue", "corente", "turno", "trni", "coinqi", "luce gas")) println("REFUSO «$s» ${m.cerca(s).breve()}")
        }
    }

    @Test
    fun esplora() {
        val mancano = parole.keys - TelefonoInventato.app.toSet()
        println("ESPLORA mancano $mancano; parole ${parole.values.sumOf { it.size }}")
        val prima = motore(false, true)
        val dopo = motore(true, true)
        println("== CASI cambiati")
        for (c in CASI.filter { it.scelte.isEmpty() && it.nascoste.isEmpty() }) {
            val (a, b) = prima.cerca(c.lettere) to dopo.cerca(c.lettere)
            if (a.accesa?.voce?.nome != b.accesa?.voce?.nome || a.risultati.firstOrNull()?.voce?.nome != b.risultati.firstOrNull()?.voce?.nome) println("«${c.lettere}»\n   prima ${a.breve()}\n   dopo  ${b.breve()}")
        }
        println("== NOMI di persona, senza permesso")
        val senza = motore(false, false)
        val con = motore(true, false)
        val nomi = ("Marta Carla Franco Bruno Gino Rita Pino Aldo Sergio Nadia Tina Dora Nico Bianca Viola Rosa Sofia Greta Tommaso Edoardo Ginevra Aurora Mattia Samuele Elisa Serena Sonia Monica Patrizia Franca Vittoria " +
            "Mirko Denis Rocco Vito Sandro Sandra Mara Cinzia Noemi Tania Luigi Luisa Gianni Nando Ciro Gennaro Pasquale Rosaria Concetta Agnese Olga Vera Lia Lea Ada Ida Ugo Ivo Bice Berta Carmela Assunta Loredana Morena Milena Marina Manuela Mirella Moira Ornella " +
            "Bonetti Fabbri Costa Conti Carta Volpe Leone Pace Sartori Ferri Porta Serra Testi Rota Salvi Bassi Neri Poli Pagani Piras Melis Corti Corsi Sorrentino Marchi Marino Merlo Orsi Riva Sanna Tosi Vitali Zanetti").split(' ')
        var accesi = 0
        for (n in nomi) {
            val (a, b) = senza.cerca(n.lowercase()) to con.cerca(n.lowercase())
            if (a.accesa == null && b.accesa != null) { accesi++; println("«$n» prima ${a.breve()}\n      dopo ${b.breve()}") }
        }
        println("NOMI accesi su un'app: $accesi di ${nomi.size}")
        println("== PAROLE vere non imparate")
        val altre = "fratello sorella cugino vicino idraulico dentista parrucchiere geometra commercialista avvocato mercato palestra piscina bambini nonna zio capo segretaria cliente fornitore preventivo pranzo colazione ricetta torta regalo compleanno garanzia assicurazione patente passaporto farmaco ospedale benzina gomme tagliando garage cantina giardino cane gatto veterinario badante asilo maestra professore esame tesi concorso stipendio busta ferie permesso malattia turni coinqui bollo multe canone rata prestito".split(' ')
        var acc = 0
        for (n in altre) {
            val (a, b) = prima.cerca(n) to dopo.cerca(n)
            if (a.accesa == null && b.accesa != null) { acc++; println("«$n» prima ${a.breve()}\n      dopo ${b.breve()}") }
        }
        println("PAROLE accese: $acc di ${altre.size}")
        println("== FRASI")
        for (f in listOf("che tempo fa domani", "scrivi a mamma che faccio tardi", "quanto costa un volo per londra", "ricordami di pagare la bolletta", "dove mangiare stasera", "metti la sveglia alle sette", "manda una foto a giulia", "la spesa di oggi", "treno per roma domani mattina", "timer 5 minuti", "traduci ciao in inglese", "chiama mamma", "scrivi a mio fratello", "la bolletta", "bolletta luce", "apri la bolletta", "bolleta", "pago la luce", "carta", "ora", "video", "soldi", "spesa", "scrivere", "sole", "conto", "casa", "carta identita", "luce gas"))
            println("«$f»\n   prima ${prima.cerca(f).breve()}\n   dopo  ${dopo.cerca(f).breve()}")
        println("== LETTERE")
        for (f in listOf("b", "bo", "c", "ca", "s", "sp", "co", "pa", "te", "me", "vo")) println("«$f» prima ${prima.cerca(f).risultati.size} dopo ${dopo.cerca(f).risultati.size}")
        repeat(3) { CASI.forEach { dopo.cerca(it.lettere) } }
        val tempi = (CASI.flatMap { c -> (1..c.lettere.length).map { c.lettere.take(it) } } + listOf(generateSequence { "avvisa Marco della riunione in stazione" }.take(100).joinToString(" ").take(999))).map { l ->
            val i = System.nanoTime(); dopo.cerca(l); l.take(40) to (System.nanoTime() - i) / 1e6
        }.sortedBy { it.second }
        println("TEMPI metà ${tempi[tempi.size / 2]} peggiori ${tempi.takeLast(3)}")
    }
}
