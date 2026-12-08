package com.aayush.wave.callaudio

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

@Suppress("DEPRECATION")
class WaveCallAudioModule : Module() {
  private var startedSco = false

  private val audio: AudioManager
    get() = appContext.reactContext?.getSystemService(Context.AUDIO_SERVICE) as AudioManager

  override fun definition() = ModuleDefinition {
    Name("WaveCallAudio")

    AsyncFunction("routes") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val active = audio.communicationDevice?.id
        audio.availableCommunicationDevices.map { device ->
          val (id, name, kind) = route(device)
          mapOf("id" to id, "name" to name, "kind" to kind, "selected" to (device.id == active))
        }
      } else {
        val active = when {
          audio.isSpeakerphoneOn -> "speaker"
          audio.isBluetoothScoOn -> "bluetooth"
          else -> "phone"
        }
        val routes = mutableListOf(
          mapOf("id" to "phone", "name" to "Phone", "kind" to "phone", "selected" to (active == "phone")),
          mapOf("id" to "speaker", "name" to "Speaker", "kind" to "speaker", "selected" to (active == "speaker"))
        )
        if (audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO }) {
          routes.add(mapOf("id" to "bluetooth", "name" to "Bluetooth headset", "kind" to "bluetooth", "selected" to (active == "bluetooth")))
        }
        routes
      }
    }

    AsyncFunction("select") { id: String ->
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val device = audio.availableCommunicationDevices.firstOrNull { route(it).first == id }
        device != null && audio.setCommunicationDevice(device)
      } else {
        if (id != "bluetooth") stopSco()
        audio.isSpeakerphoneOn = id == "speaker"
        if (id == "bluetooth" && !startedSco) {
          audio.startBluetoothSco()
          startedSco = true
          audio.isBluetoothScoOn = true
        }
        true
      }
    }

    AsyncFunction("clear") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        audio.clearCommunicationDevice()
      } else {
        stopSco()
      }
    }
  }

  private fun stopSco() {
    if (!startedSco) return
    audio.stopBluetoothSco()
    audio.isBluetoothScoOn = false
    startedSco = false
  }

  private fun route(device: AudioDeviceInfo): Triple<String, String, String> =
    when (device.type) {
      AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> Triple("speaker", "Speaker", "speaker")
      AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> Triple("phone", "Phone", "phone")
      AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
      AudioDeviceInfo.TYPE_BLE_HEADSET,
      AudioDeviceInfo.TYPE_BLE_SPEAKER,
      AudioDeviceInfo.TYPE_HEARING_AID -> Triple(device.id.toString(), device.productName.toString(), "bluetooth")
      else -> Triple(device.id.toString(), device.productName.toString(), "headset")
    }
}
