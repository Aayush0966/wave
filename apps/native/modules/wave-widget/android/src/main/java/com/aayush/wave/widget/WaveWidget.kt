package com.aayush.wave.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.widget.RemoteViews
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

private fun Context.provider() = ComponentName(this, WaveWidget::class.java)
private fun Context.picture() = File(noBackupFilesDir, "wave-widget.jpg")
private fun Context.settings() = getSharedPreferences("wave-widget", Context.MODE_PRIVATE)

class WaveWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    render(context)
  }

  companion object {
    @Synchronized
    fun render(context: Context) {
      val views = RemoteViews(context.packageName, R.layout.wave_widget)
      val chat = context.settings().getString("chat", null)
      val file = context.picture()
      val open = Intent(Intent.ACTION_MAIN).setClassName(context, context.packageName + ".MainActivity")
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      if (chat != null) {
        open.action = Intent.ACTION_VIEW
        open.data = Uri.Builder().scheme("mybettertapp").authority("chat").appendPath(chat).build()
        views.setTextViewText(R.id.hint, context.getString(R.string.wave_widget_wait))
        if (file.exists()) {
          val options = BitmapFactory.Options().apply { inSampleSize = 2 }
          val image = BitmapFactory.decodeFile(file.path, options)
          if (image != null) {
            views.setTextViewText(R.id.hint, "")
            views.setImageViewBitmap(R.id.photo, image)
          }
        }
      }
      views.setOnClickPendingIntent(R.id.card, PendingIntent.getActivity(context, 0, open,
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
      AppWidgetManager.getInstance(context).updateAppWidget(context.provider(), views)
    }
  }
}

class WaveWidgetModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("WaveWidget")

    Function("selection") {
      val prefs = context.settings()
      mapOf("chatId" to prefs.getString("chat", null), "userId" to prefs.getString("user", null))
    }

    AsyncFunction("select") { user: String?, chat: String? ->
      context.picture().delete()
      check(context.settings().edit().putString("user", user).putString("chat", chat).commit())
      WaveWidget.render(context)
    }

    AsyncFunction("display") { user: String, chat: String, photo: String? ->
      val prefs = context.settings()
      if (prefs.getString("chat", null) != chat || prefs.getString("user", null) != user) return@AsyncFunction
      val file = context.picture()
      if (photo == null) file.delete()
      else file.writeBytes(Base64.decode(photo.substringAfter(','), Base64.DEFAULT))
      WaveWidget.render(context)
    }

    AsyncFunction("pin") {
      val manager = AppWidgetManager.getInstance(context)
      manager.getAppWidgetIds(context.provider()).isNotEmpty() ||
        (Build.VERSION.SDK_INT >= 26 && manager.isRequestPinAppWidgetSupported &&
          manager.requestPinAppWidget(context.provider(), null, null))
    }
  }
}
