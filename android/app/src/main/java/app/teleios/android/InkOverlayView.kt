package app.teleios.android

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import androidx.input.motionprediction.MotionEventPredictor
import org.json.JSONObject

/**
 * Desenha só a ponta do traço, por cima da página. A página continua dona do desenho, mas demora alguns quadros para
 * mostrar cada ponto; esta camada cobre esse atraso e some assim que a página alcança a caneta.
 */
class InkOverlayView(context: Context) : View(context) {
    private class Style(val area: RectF, val color: Int, val width: Float, val nib: String)
    private class Point(val x: Float, val y: Float, val pressure: Float, val time: Long)

    private val points = ArrayList<Point>()
    private var predicted: Point? = null
    private var style: Style? = null
    private var down = false
    private var predictor: MotionEventPredictor? = null
    private val path = Path()
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        this.style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    private val clear = Runnable { if (!down) reset() }

    /** Quantos quadros mostraram a ponta do traço; os testes conferem por aqui. */
    var drawnFrames = 0
        private set

    init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }

    fun onPen(event: MotionEvent, erasing: Boolean) {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                reset()
                down = !erasing
                predictor = predictor ?: MotionEventPredictor.newInstance(this)
                if (down) add(event)
            }
            MotionEvent.ACTION_MOVE -> if (down) { if (erasing) { down = false; reset() } else add(event) }
            else -> { down = false; predicted = null; postDelayed(clear, TAIL_MS) }
        }
    }

    /** A página diz onde fica a folha e como é a caneta, ou que o traço acabou (null). */
    fun setStyle(message: JSONObject) {
        if (!message.optBoolean("on")) { if (down) { down = false; reset() }; return }
        val rect = message.optJSONArray("rect")
        val viewport = message.optDouble("viewport")
        if (!down || rect == null || rect.length() != 4 || !(viewport > 0)) return
        val scale = (width / viewport).toFloat()
        fun side(index: Int) = rect.optDouble(index).toFloat() * scale
        val color = runCatching { Color.parseColor(message.text("color")) }.getOrNull() ?: return
        style = Style(RectF(side(0), side(1), side(2), side(3)), color, message.optDouble("width").toFloat() * scale, message.text("nib"))
        invalidate()
    }

    private fun reset() {
        removeCallbacks(clear)
        points.clear()
        predicted = null
        style = null
        invalidate()
    }

    private fun add(event: MotionEvent) {
        for (h in 0 until event.historySize) points += Point(event.getHistoricalX(h), event.getHistoricalY(h), event.getHistoricalPressure(h), event.getHistoricalEventTime(h))
        points += Point(event.x, event.y, event.pressure, event.eventTime)
        predictor?.record(event)
        predicted = predictor?.predict()?.let { next -> Point(next.x, next.y, event.pressure, next.eventTime).also { next.recycle() } }
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        val style = style ?: return
        val since = SystemClock.uptimeMillis() - TAIL_MS
        val from = maxOf(0, points.indexOfFirst { it.time >= since }.let { if (it < 0) points.size else it } - 2)
        val tail = points.subList(from, points.size) + listOfNotNull(predicted)
        if (tail.size < 2) return
        drawnFrames++
        canvas.save()
        canvas.clipRect(style.area)
        paint.color = style.color
        // As mesmas curvas e larguras de drawStroke, em handwriting-notes.js.
        for (i in 1 until tail.size) {
            val previous = tail[i - 1]
            val current = tail[i]
            paint.strokeWidth = maxOf(0.6f, style.width * factor(style.nib, (previous.pressure + current.pressure) / 2))
            path.rewind()
            if (i == 1) path.moveTo(previous.x, previous.y) else path.moveTo((tail[i - 2].x + previous.x) / 2, (tail[i - 2].y + previous.y) / 2)
            path.quadTo(previous.x, previous.y, (previous.x + current.x) / 2, (previous.y + current.y) / 2)
            if (i == tail.size - 1) path.lineTo(current.x, current.y)
            canvas.drawPath(path, paint)
        }
        canvas.restore()
        // Com a caneta parada, a ponta some quando a página já a desenhou.
        if (down) postInvalidateDelayed(TAIL_MS)
    }

    private fun factor(nib: String, raw: Float): Float {
        val pressure = raw.coerceIn(0.08f, 1f)
        return when (nib) {
            "ballpoint" -> 0.92f + pressure * 0.16f
            "brush" -> 0.25f + pressure * 1.6f
            else -> 0.48f + pressure * 0.92f
        }
    }

    private companion object { const val TAIL_MS = 110L }
}
