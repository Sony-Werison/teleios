package app.teleios.android

import android.view.MotionEvent

/**
 * Com o botão da S Pen apertado, a Samsung manda ações próprias (211 a 214) no lugar de tocar, mover e soltar, e o
 * WebView não conta à página que o botão está apertado. Aqui o toque volta ao formato comum e o botão vira um aviso.
 */
object PenInput {
    private val samsung = mapOf(
        211 to MotionEvent.ACTION_DOWN, 212 to MotionEvent.ACTION_UP,
        213 to MotionEvent.ACTION_MOVE, 214 to MotionEvent.ACTION_CANCEL
    )
    private const val BUTTONS = MotionEvent.BUTTON_STYLUS_PRIMARY or MotionEvent.BUTTON_STYLUS_SECONDARY or MotionEvent.BUTTON_SECONDARY

    fun isPen(event: MotionEvent) = event.getToolType(0).let { it == MotionEvent.TOOL_TYPE_STYLUS || it == MotionEvent.TOOL_TYPE_ERASER }

    fun wantsEraser(event: MotionEvent) = event.actionMasked in samsung || event.buttonState and BUTTONS != 0 ||
        event.getToolType(0) == MotionEvent.TOOL_TYPE_ERASER

    /** O mesmo toque sem o botão, ou o próprio evento quando não há o que trocar. */
    fun plain(event: MotionEvent): MotionEvent {
        val action = samsung[event.actionMasked]
        if (action == null && event.buttonState == 0) return event
        val count = event.pointerCount
        val properties = Array(count) { MotionEvent.PointerProperties().also { p -> event.getPointerProperties(it, p) } }
        fun coords(read: (Int, MotionEvent.PointerCoords) -> Unit) = Array(count) { MotionEvent.PointerCoords().also { c -> read(it, c) } }
        val history = event.historySize
        val first = if (history > 0) coords { i, c -> event.getHistoricalPointerCoords(i, 0, c) } else coords { i, c -> event.getPointerCoords(i, c) }
        val copy = MotionEvent.obtain(
            event.downTime, if (history > 0) event.getHistoricalEventTime(0) else event.eventTime, action ?: event.action,
            count, properties, first, event.metaState, 0, event.xPrecision, event.yPrecision, event.deviceId, event.edgeFlags, event.source, event.flags
        )
        for (h in 1 until history) copy.addBatch(event.getHistoricalEventTime(h), coords { i, c -> event.getHistoricalPointerCoords(i, h, c) }, event.metaState)
        if (history > 0) copy.addBatch(event.eventTime, coords { i, c -> event.getPointerCoords(i, c) }, event.metaState)
        return copy
    }
}
