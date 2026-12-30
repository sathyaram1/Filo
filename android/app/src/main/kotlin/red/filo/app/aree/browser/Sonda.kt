package red.filo.app.aree.browser

import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import red.filo.app.comune.normalizza

// Ciò che Filo chiede a una pagina. Va in un verso solo: Filo lancia uno script e ne legge il valore. La pagina non ha
// nessun oggetto di Filo da chiamare, e ciò che risponde è un dato non fidato: si controlla e si accorcia qui.

/** Le lettere di una pagina che si tengono, e che vanno in una domanda: un libro di trecento pagine ci sta a metà. */
const val TESTO_MASSIMO = 200_000

/** Un campo di un modulo toccato dall'utente. [chi] dice qual è, com'è scritto nella pagina. */
data class Campo(val chi: String, val valore: String)

/** Dove si sta leggendo: quanto si è scesi, e le prime parole che si vedono con la loro altezza sullo schermo. */
data class Punto(val y: Int, val frase: String = "", val sopra: Int = 0) {
    fun inTesto(): String = JSONObject().put("y", y).put("frase", frase).put("sopra", sopra).toString()

    companion object {
        fun daTesto(testo: String?): Punto? = testo?.let { runCatching { JSONObject(it).run { Punto(optInt("y"), optString("frase"), optInt("sopra")) } }.getOrNull() }
    }
}

/** Come sta una pagina adesso. [riquadri]: ne ha di altri siti, dentro cui Filo non vede. */
data class Stato(
    val campi: List<Campo> = emptyList(),
    val file: Int = 0,
    val password: Boolean = false,
    val suona: Boolean = false,
    val riquadri: Boolean = false,
    val scriveInUnRiquadro: Boolean = false,
    val punto: Punto = Punto(0),
    val lettere: Int = 0,
) {
    val aMeta get() = campi.isNotEmpty() || file > 0

    companion object {
        fun da(risposta: String?): Stato? = oggetto(risposta)?.run {
            Stato(
                optJSONArray("campi")?.let { a -> List(a.length().coerceAtMost(300)) { a.optJSONObject(it) } }.orEmpty().filterNotNull().map { Campo(it.optString("k").take(400), it.optString("v").take(100_000)) },
                optInt("file"), optBoolean("password"), optBoolean("suona"), optBoolean("riquadri"), optBoolean("dentro"),
                Punto(optInt("y").coerceAtLeast(0), optString("frase").take(200), optInt("sopra")), optInt("lettere"),
            )
        }
    }
}

fun campiInTesto(campi: List<Campo>, file: Int): String =
    JSONObject().put("file", file).put("campi", JSONArray(campi.map { JSONObject().put("k", it.chi).put("v", it.valore) })).toString()

/** `evaluateJavascript` dà il JSON del valore: qui il valore è a sua volta un testo JSON, che nessuna pagina può far eseguire. */
private fun oggetto(risposta: String?): JSONObject? = testoDa(risposta)?.let { runCatching { JSONObject(it) }.getOrNull() }

fun testoDa(risposta: String?): String? = risposta?.let { runCatching { JSONTokener(it).nextValue() as? String }.getOrNull() }

/** Un testo di Filo dentro uno script: solo così, mai incollato. */
private fun js(testo: String): String = JSONObject.quote(testo).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")

object Sonda {
    private const val CHIAVE = "__campi_toccati"

    /**
     * Segna i campi toccati dalla mano dell'utente: confrontare il valore con quello di partenza non basta, perché molti siti
     * li riscrivono uguali. Un modulo inviato non è più a metà.
     */
    val ASCOLTA = """
        (function(){ if (window.$CHIAVE) return; var t = new Set();
          function tocco(e){ if (e.isTrusted && e.target) t.add(e.target); }
          document.addEventListener('input', tocco, true); document.addEventListener('change', tocco, true);
          document.addEventListener('submit', function(e){ if (e.isTrusted) t.forEach(function(x){ if (x.form === e.target) t.delete(x); }); }, true);
          Object.defineProperty(window, '$CHIAVE', { value: function(x){ if (x) t.add(x); return Array.from(t); } });
        })()
    """.trimIndent()

    private val CAMPI = """
        function campi(){ return Array.from(document.querySelectorAll('input,textarea,select,[contenteditable=""],[contenteditable=true]')); }
        function chi(e, tutti){ var s = e.tagName + '|' + (e.type || '') + '|' + (e.name || '') + '|' + (e.id || '');
          return s + '|' + tutti.filter(function(x){ return s === x.tagName + '|' + (x.type || '') + '|' + (x.name || '') + '|' + (x.id || ''); }).indexOf(e); }
        function vietato(e){ var t = (e.type || '').toLowerCase(), a = ((e.getAttribute && e.getAttribute('autocomplete')) || '').toLowerCase(),
            n = ((e.name || '') + ' ' + (e.id || '')).toLowerCase();
          return /^(password|hidden|submit|button|image|reset|search)$/.test(t) || /cc-|one-time-code|password/.test(a) ||
            /(^|[^a-z])(cvv|cvc|otp|pin|iban)([^a-z]|$)|card.?num|passw/.test(n) || !!(e.closest && e.closest('[role=search]')); }
    """.trimIndent()

    val STATO = """
        (function(){ try { $CAMPI
          var tutti = campi(), toccati = window.$CHIAVE ? window.$CHIAVE() : [], c = [], file = 0;
          tutti.forEach(function(e){
            if (e.type === 'file') { if (e.files && e.files.length) file += e.files.length; return; }
            if (toccati.indexOf(e) < 0 || vietato(e)) return;
            var v = e.isContentEditable ? e.innerText : (e.type === 'checkbox' || e.type === 'radio') ? (e.checked ? '1' : '') : e.value;
            if (v || e.type === 'checkbox') c.push({ k: chi(e, tutti), v: v });
          });
          function siVede(e){ return e.getClientRects().length > 0; }
          var password = Array.from(document.querySelectorAll('input[type=password],input[autocomplete^="cc-"]')).some(siVede);
          var suona = Array.from(document.querySelectorAll('video,audio')).some(function(m){ return !m.paused && !m.ended && !m.muted && m.volume > 0; });
          var frase = '', sopra = 0;
          for (var y = 12; y < innerHeight * 0.7 && !frase; y += 24) {
            var e = document.elementFromPoint(innerWidth / 2, y), g = e && (e.closest('p,li,h1,h2,h3,h4,h5,h6,td,dd,dt,blockquote,pre') || (e.children.length ? null : e));
            var t = g && (g.textContent || '').replace(/\s+/g, ' ').trim();
            if (t && t.length > 15) { frase = t.slice(0, 120); sopra = Math.round(g.getBoundingClientRect().top); }
          }
          var a = document.activeElement;
          return JSON.stringify({ campi: c, file: file, password: password, suona: suona, riquadri: !!document.querySelector('iframe[src]'), dentro: !!a && a.tagName === 'IFRAME',
            y: Math.round(scrollY), frase: frase, sopra: sopra, lettere: document.body ? document.body.textContent.length : 0 });
        } catch (x) { return '{}'; } })()
    """.trimIndent()

    val TESTO = "(function(){ return document.body ? document.body.innerText.slice(0, ${TESTO_MASSIMO + 1}) : ''; })()"

    /**
     * Gira prima di toccare ciò che viene da [di]: fra il lancio e l'arrivo dello script la vista può essere passata a un altro
     * sito. `location` è l'unico nome che una pagina non può sostituire.
     */
    private fun soloSu(di: String, altrimenti: String) = "if (location.origin !== ${js(origineNelSito(di))}) return '$altrimenti';"

    /** Porta al [punto]. → «si» se c'è, «no» se per ora quelle parole non ci sono. */
    fun vaiA(punto: Punto, di: String): String = """
        (function(){ ${soloSu(di, "no")} var f = ${js(punto.frase)};
          if (!f) { scrollTo(0, ${punto.y}); return Math.abs(scrollY - ${punto.y}) < 40 ? 'si' : 'no'; }
          var g = Array.from(document.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,td,dd,dt,blockquote,pre,div,span')).filter(function(e){
            return (e.textContent || '').length < 20000 && (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120) === f; });
          if (!g.length) return 'no';
          scrollTo(0, g[g.length - 1].getBoundingClientRect().top + scrollY - ${punto.sopra}); return 'si';
        })()
    """.trimIndent()

    /** Rimette ciò che era scritto. → quanti campi hanno di nuovo il loro valore. Non invia mai niente. */
    fun rimetti(campi: String, di: String): String = """
        (function(){ ${soloSu(di, "0")} try { $CAMPI
          var dati = JSON.parse(${js(campi)}).campi, tutti = campi(), fatti = 0;
          dati.forEach(function(d){ var e = tutti.find(function(x){ return chi(x, tutti) === d.k; }); if (!e || vietato(e)) return;
            if (e.isContentEditable) e.innerText = d.v;
            else if (e.type === 'checkbox' || e.type === 'radio') { if (e.checked !== !!d.v) e.click(); }
            else { var p = e.tagName === 'SELECT' ? HTMLSelectElement : e.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
              Object.getOwnPropertyDescriptor(p.prototype, 'value').set.call(e, d.v); }
            e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
            if (window.$CHIAVE) window.$CHIAVE(e); fatti++; });
          return String(fatti);
        } catch (x) { return '0'; } })()
    """.trimIndent()

    const val SELEZIONE = "String(getSelection())"
}

/**
 * Il passaggio della pagina da cui viene la risposta: la sequenza di parole più lunga che c'è in tutte e due, come sta scritta
 * nella pagina. Sotto le quattro parole potrebbe stare ovunque.
 */
fun inComune(risposta: String, pagina: String): String? {
    val parola = Regex("[\\p{L}\\p{N}]+")
    val nella = parola.findAll(pagina.take(TESTO_MASSIMO)).toList()
    val dove = HashMap<String, MutableList<Int>>()
    nella.forEachIndexed { i, m -> dove.getOrPut(normalizza(m.value)) { mutableListOf() } += i }
    val scritte = parola.findAll(risposta.take(20_000)).map { normalizza(it.value) }.toList()
    var migliore = 0 to 0
    var lunghe = emptyMap<Int, Int>()
    for (s in scritte) {
        // Una parola che sta in ogni riga non dice da dove viene, e guardarne ogni posto terrebbe occupato il telefono.
        val adesso = dove[s].orEmpty().take(500).associateWith { (lunghe[it - 1] ?: 0) + 1 }
        adesso.maxByOrNull { it.value }?.let { if (it.value > migliore.first) migliore = it.value to it.key }
        lunghe = adesso
    }
    val (quante, fine) = migliore
    if (quante < 4) return null
    // Oltre una riga il testo attraversa più pezzi della pagina, e la ricerca non lo ritrova.
    return pagina.substring(nella[fine - quante + 1].range.first, nella[fine].range.last + 1).lineSequence().maxBy { it.length }.trim().take(200)
}
