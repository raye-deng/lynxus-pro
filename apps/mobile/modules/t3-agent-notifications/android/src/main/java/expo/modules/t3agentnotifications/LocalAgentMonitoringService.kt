package expo.modules.t3agentnotifications

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat
import java.util.Locale

/** Keeps the app process eligible to receive its existing connection events; never restarts itself. */
class LocalAgentMonitoringService : Service() {
  companion object {
    private const val CHANNEL = "lynxus-agent-monitoring"
    private const val NOTIFICATION_ID = 41820
    private const val STOP = "cn.makesall.lynxus.action.STOP_AGENT_MONITORING"
    @Volatile var running: Boolean = false
      private set
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == STOP) {
      finish()
      return START_NOT_STICKY
    }
    val chinese = Locale.getDefault().language == "zh"
    val title = if (chinese) "灵枢 Pro 正在后台监听" else "Lynxus Pro is monitoring in the background"
    val message = if (chinese) "监听已连接环境的任务与审批状态" else "Listening for tasks and approvals from connected environments"
    val stop = if (chinese) "停止监听" else "Stop monitoring"
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, if (chinese) "后台监听" else "Background monitoring", NotificationManager.IMPORTANCE_LOW))
    }
    val pendingStop = PendingIntent.getService(
      this, 0, Intent(this, LocalAgentMonitoringService::class.java).setAction(STOP),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL) else Notification.Builder(this)
    val icon = resources.getIdentifier("notification_icon", "drawable", packageName)
    builder.setSmallIcon(if (icon != 0) icon else android.R.drawable.stat_notify_sync)
      .setContentTitle(title)
      .setContentText(message)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setVisibility(Notification.VISIBILITY_PRIVATE)
      .addAction(Notification.Action.Builder(null, stop, pendingStop).build())
    packageManager.getLaunchIntentForPackage(packageName)?.let {
      builder.setContentIntent(PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
    }
    try {
      ServiceCompat.startForeground(this, NOTIFICATION_ID, builder.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
      running = true
    } catch (_: RuntimeException) {
      finish()
    }
    return START_NOT_STICKY
  }

  override fun onTimeout(startId: Int, fgsType: Int) {
    finish()
  }

  override fun onDestroy() {
    running = false
    super.onDestroy()
  }

  private fun finish() {
    running = false
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }
}
