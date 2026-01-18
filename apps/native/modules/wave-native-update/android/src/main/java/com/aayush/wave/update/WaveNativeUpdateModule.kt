package com.aayush.wave.update

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class WaveNativeUpdateModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WaveNativeUpdate")

    AsyncFunction("getInstallPermission") {
      val context = appContext.reactContext ?: return@AsyncFunction "unavailable"
      val manager = context.packageManager
      @Suppress("DEPRECATION")
      val permissions = manager.getPackageInfo(
        context.packageName,
        PackageManager.GET_PERMISSIONS
      ).requestedPermissions

      when {
        permissions?.contains(Manifest.permission.REQUEST_INSTALL_PACKAGES) != true -> "unavailable"
        Build.VERSION.SDK_INT < Build.VERSION_CODES.O || manager.canRequestPackageInstalls() -> "allowed"
        else -> "denied"
      }
    }
  }
}
