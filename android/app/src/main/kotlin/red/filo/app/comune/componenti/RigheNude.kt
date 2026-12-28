package red.filo.app.comune.componenti

import android.content.Context
import android.util.TypedValue
import android.view.Gravity
import android.widget.TextView
import red.filo.app.R

// Le righe della casa di riserva: viste di Android e basta, perché lì Compose e il resto dell'app possono essere rotti.

fun Context.rigaNuda(colore: Int = R.color.testo) = TextView(this).apply {
    setTextColor(context.getColor(colore))
    setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
    gravity = Gravity.CENTER_VERTICAL
    minimumHeight = context.dp(56)
    setPadding(context.dp(16), context.dp(8), context.dp(16), context.dp(8))
}

fun Context.comandoNudo(testo: String, alTocco: () -> Unit) = rigaNuda(R.color.accento).apply {
    text = testo
    isClickable = true
    isFocusable = true
    TypedValue().let { if (context.theme.resolveAttribute(android.R.attr.selectableItemBackground, it, true)) setBackgroundResource(it.resourceId) }
    setOnClickListener { alTocco() }
}

fun Context.dp(quanti: Int) = (quanti * resources.displayMetrics.density).toInt()
