package expo.modules.t3nativecontrols

import android.content.Context
import android.view.WindowInsets
import androidx.core.view.ViewCompat
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

class T3DisplayCutoutView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onCutoutChange by EventDispatcher()
  private var reported: Map<String, Float>? = null

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    ViewCompat.requestApplyInsets(this)
  }

  override fun onApplyWindowInsets(insets: WindowInsets): WindowInsets {
    reportCutout()
    return super.onApplyWindowInsets(insets)
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    reportCutout()
  }

  private fun reportCutout() {
    val cutout = ViewCompat.getRootWindowInsets(this)?.displayCutout
    val bounds = cutout?.boundingRects?.firstOrNull { it.top < cutout.safeInsetTop }
    val geometry = if (bounds != null) {
      val origin = IntArray(2).also { getLocationInWindow(it) }
      val density = resources.displayMetrics.density
      mapOf(
        "left" to (bounds.left - origin[0]) / density,
        "top" to (bounds.top - origin[1]) / density,
        "right" to (bounds.right - origin[0]) / density,
        "bottom" to (bounds.bottom - origin[1]) / density,
        "windowWidth" to width / density
      )
    } else {
      emptyMap()
    }
    if (reported == geometry) return
    reported = geometry
    onCutoutChange(geometry)
  }
}
