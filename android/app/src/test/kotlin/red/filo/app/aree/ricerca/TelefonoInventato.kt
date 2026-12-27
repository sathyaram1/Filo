package red.filo.app.aree.ricerca

import red.filo.app.comune.contratti.Apertura
import red.filo.app.comune.contratti.Origine
import red.filo.app.comune.contratti.Parola
import red.filo.app.comune.contratti.TipoDiVoce
import red.filo.app.comune.contratti.VoceDiRicerca

/** Un telefono pieno, sempre lo stesso: 200 app, 500 persone, 30 chat, le impostazioni vere e un po' di filo. */
object TelefonoInventato {
    val app = """
        WhatsApp|WhatsApp Business|Telegram|Instagram|Layout from Instagram|Facebook|Messenger|Threads|TikTok|Snapchat|Pinterest|Reddit|LinkedIn|Discord|Signal|Skype
        Teams|Zoom|Google Meet|Gmail|Outlook|Posta Certificata|PostePay|Poste Italiane|Postino|Google|Google Maps|Google Foto|Google Drive|Google Documenti|Google Fogli|Google Calendar
        Google Keep|Google Traduttore|Google Home|Google Lens|Google Wallet|YouTube|YouTube Music|YouTube Kids|Chrome|Firefox|Opera|Waze|Moovit|Trenitalia|Italo Treno|Flixbus
        Ryanair|EasyJet|Booking|Airbnb|TripAdvisor|TheFork|Glovo|Just Eat|Deliveroo|Too Good To Go|Amazon Shopping|Amazon Alexa|Prime Video|Netflix|Disney+|NOW|RaiPlay|RaiPlay Sound
        Mediaset Infinity|DAZN|Sky Go|Spotify|Shazam|SoundCloud|Audible|Kindle|Telefono|Messaggi|Contatti|Fotocamera|Galleria|Orologio|Calcolatrice|Calendario|Note|Registratore
        File|Torcia|Bussola|Meteo|3B Meteo|iLMeteo|Impostazioni|Play Store|Radio FM|Musica|Salute|Samsung Health|Strava|Fitbit|Duolingo|Babbel|Wikipedia|Il Post
        Corriere della Sera|La Repubblica|ANSA|Gazzetta dello Sport|OneFootball|SofaScore|Diretta|Intesa Sanpaolo|UniCredit|Fineco|ING Italia|Revolut|PayPal|Satispay|N26|Hype
        Bancomat Pay|BuddyBank|App IO|CIE ID|PosteID|SPID Sielte|Fascicolo Sanitario|INPS Mobile|Agenzia Entrate|Enel Energia|Eni Plenitude|A2A Life|TIM|MyVodafone|WindTre|iliad
        ho. Mobile|Fastweb|Subito|Vinted|eBay|Immobiliare.it|Idealista|AutoScout24|IKEA|Leroy Merlin|Decathlon|Zalando|Shein|Temu|Lidl Plus|Esselunga|Coop|Conad|Carrefour|Eurospin
        Classroom|ClasseViva|Argo Famiglia|Didup|Moodle|Quizlet|Photomath|GeoGebra|WordReference|Notion|Evernote|Todoist|Trello|Slack|Dropbox|OneDrive|Word|Excel|PowerPoint|Adobe Acrobat
        CamScanner|Canva|CapCut|Snapseed|VSCO|PicsArt|Candy Crush Saga|Clash Royale|Brawl Stars|Subway Surfers|Burraco Più|Scopa|Sudoku|Scacchi|Wordle|Pokémon GO|Minecraft|Roblox|Among Us|Ruzzle
        EasyPark|Telepass|MyCicero|ENJOY|Free Now|Autovelox|Prezzi Benzina|VPN Sicura|Authenticator|Bitwarden|Arduino Cloud
    """.trimIndent().lines().flatMap { it.split('|') }

    /** Chi conta nei casi; gli altri li fa [persone], che non ne ripete i nomi. */
    private val note = listOf(
        "Giulia Bruni", "Mario Bruni", "Elena Brunelli", "Govinda Neri", "Mamma", "Papà", "Marco Rossi", "Marco Rossi", "Anna Esposito", "Chiara Esposito", "Niccolò Fabbri",
        "José Muñoz", "Renato Idraulico", "Dott. Conti", "Maria Grazia De Santis", "Zia Pina", "Beatrice D'Angelo", "Federica Zanetti", "Ivan Kovač", "Lorenzo Galli",
    )
    private val nomi = "Alessandro Alice Andrea Angela Antonio Arianna Carlo Caterina Claudia Cristina Daniela Davide Diego Emanuele Emma Fabio Filippo Francesca Gabriele Giacomo Giorgio Giovanni Ilaria Irene Laura Leonardo Luca Lucia Martina Matteo Michele Nicole Paolo Pietro Riccardo Roberta Sara Silvia Simone Valentina".split(' ')
    private val cognomi = "Amato Barbieri Basile Benedetti Bianchi Caputo Caruso Cattaneo Colombo Coppola Costa D'Amico DeLuca Ferrara Ferrari Fontana Gatti Gentile Giordano Greco Grassi Guerra Leone Lombardi Longo Mancini Marchetti Mariani Marini Martinelli Martini Mazza Messina Monti Moretti Orlando Palmieri Parisi Pellegrini Ricci Rinaldi Riva Rizzo Romano Ruggiero Russo Sala Sanna Santoro Serra Silvestri Testa Valentini Villa Vitale".split(' ')

    val persone = note + (0 until 500 - note.size).map { i -> "${nomi[i % nomi.size]} ${cognomi[(i * 7 + i / nomi.size) % cognomi.size]}" }

    val chat = listOf(
        "Rossi migrazione", "Calcetto del giovedì", "Famiglia", "Classe 3B genitori", "Turni reparto", "Condominio Via Mazzini", "Regalo Emma", "Vacanze Sardegna", "Colleghi", "Palestra",
        "Coro parrocchia", "Fantacalcio", "Asilo nido", "Corso inglese", "Cena sabato", "Trasloco", "Lavori bagno", "Volontari", "Gruppo studio", "Escursioni", "Compleanno nonna", "Mercatino usato",
        "Squadra Under 12", "Car sharing ufficio", "Libri", "Progetto Aurora", "Riunione soci", "Allenamento", "Amici del mare", "Banda musicale",
    )

    private val filo = listOf(
        "Quanto costa l'affitto di un bilocale a Bologna?", "Confronta i due preventivi della caldaia", "Ricetta delle melanzane ripiene", "Timer di 12 minuti per la pasta",
        "Che differenza c'è fra mutuo fisso e variabile?", "Orari del museo egizio", "Traduci questa lettera in tedesco", "Come si toglie una macchia di vino",
    )

    private fun voce(fonte: String, i: Int, tipo: TipoDiVoce, nome: String, peso: Double = 0.0) =
        VoceDiRicerca(fonte, "$i", tipo, nome, peso = peso, apri = Apertura.Schermata("$fonte $i"))

    val voci: List<VoceDiRicerca> = app.mapIndexed { i, n -> voce("app", i, TipoDiVoce.APP, n) } +
        persone.mapIndexed { i, n -> voce("persone", i, TipoDiVoce.PERSONA, n) } +
        chat.mapIndexed { i, n -> voce("chat", i, TipoDiVoce.CHAT, n, peso = 0.5) } +
        filo.mapIndexed { i, n -> voce("filo", i, TipoDiVoce.FILO, n) } +
        LUOGHI.map { it.voce("intent:#Intent;action=${it.azioni[0]};end") }

    fun voce(nome: String): VoceDiRicerca = voci.first { it.nome == nome }

    /** Aperture recenti: come le conta `Abitudini`, una al giorno per due settimane vale circa nove. */
    val uso: Map<String, Double> = mapOf(
        "WhatsApp" to 40.0, "Instagram" to 12.0, "Telefono" to 10.0, "Gmail" to 9.0, "Teams" to 14.0, "Chrome" to 15.0, "Google Maps" to 6.0, "Fotocamera" to 8.0, "Spotify" to 7.0,
        "Intesa Sanpaolo" to 3.0, "YouTube" to 9.0, "Calcolatrice" to 1.5, "Calendario" to 2.0, "Giulia Bruni" to 6.0, "Mamma" to 9.0, "Anna Esposito" to 1.0, "Rossi migrazione" to 5.0,
        "Orologio" to 5.0, "Messaggi" to 3.0, "ClasseViva" to 4.0,
    ).mapKeys { voce(it.key).id }

    /** Il telefono dopo che si è scelto: [scelte] sono lettere e nome della voce aperta. */
    fun motore(vararg scelte: Pair<String, String>, nascoste: Set<String> = emptySet(), uso: Map<String, Double> = this.uso): Motore {
        val insegnate = scelte.groupBy({ voce(it.second).id }, { Parola(it.first, Origine.UTENTE) })
        return Motore(voci.map { it.copy(parole = it.parole + insegnate[it.id].orEmpty()) }, uso, nascoste.mapTo(HashSet()) { voce(it).id })
    }
}
