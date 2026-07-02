package com.aayush.wave.mediaedit

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.media.ExifInterface
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File
import java.nio.ByteBuffer

internal class PhotoSticker : Record {
  @Field val emoji: String = ""
  @Field val x: Double = 0.5
  @Field val y: Double = 0.5
  @Field val size: Double = 0.2
}

class WaveMediaEditModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WaveMediaEdit")

    AsyncFunction("decoratePhoto") { uri: String, stickers: List<PhotoSticker> ->
      val source = localFile(uri)
      val image = readPhoto(source)
      var output: File? = null
      try {
        val canvas = Canvas(image)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
          textAlign = Paint.Align.CENTER
        }
        for (sticker in stickers) {
          paint.textSize = (sticker.size * minOf(image.width, image.height)).toFloat()
          val metrics = paint.fontMetrics
          canvas.drawText(
            sticker.emoji,
            (sticker.x * image.width).toFloat(),
            (sticker.y * image.height).toFloat() - (metrics.ascent + metrics.descent) / 2,
            paint
          )
        }
        val destination = temporaryFile(".jpg")
        output = destination
        destination.outputStream().use {
          check(image.compress(Bitmap.CompressFormat.JPEG, 93, it)) { "Couldn’t save the edited photo." }
        }
        Uri.fromFile(destination).toString()
      } catch (error: Exception) {
        output?.delete()
        throw error
      } finally {
        image.recycle()
      }
    }

    AsyncFunction("removeVideoAudio") { uri: String ->
      val source = localFile(uri)
      val destination = temporaryFile(".mp4")
      try {
        copyVideoTrack(source, destination)
        Uri.fromFile(destination).toString()
      } catch (error: Exception) {
        destination.delete()
        throw error
      }
    }
  }

  private fun temporaryFile(suffix: String): File {
    val context = requireNotNull(appContext.reactContext)
    return File.createTempFile("wave-edit-", suffix, context.cacheDir)
  }

  private fun localFile(uri: String): File {
    val source = Uri.parse(uri)
    require(source.scheme == "file") { "Expected a local camera capture." }
    return File(requireNotNull(source.path))
  }

  private fun readPhoto(source: File): Bitmap {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(source.path, bounds)
    val options = BitmapFactory.Options().apply {
      inMutable = true
      inPreferredConfig = Bitmap.Config.ARGB_8888
      inSampleSize = 1
      while (maxOf(bounds.outWidth, bounds.outHeight) / inSampleSize > 4096) {
        inSampleSize *= 2
      }
    }
    val photo = requireNotNull(BitmapFactory.decodeFile(source.path, options))
    val exif = ExifInterface(source.path)
    val orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
    val transform = Matrix()
    when (orientation) {
      ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> transform.setScale(-1f, 1f)
      ExifInterface.ORIENTATION_ROTATE_180 -> transform.setRotate(180f)
      ExifInterface.ORIENTATION_FLIP_VERTICAL -> transform.setScale(1f, -1f)
      ExifInterface.ORIENTATION_TRANSPOSE -> { transform.setRotate(90f); transform.postScale(-1f, 1f) }
      ExifInterface.ORIENTATION_ROTATE_90 -> transform.setRotate(90f)
      ExifInterface.ORIENTATION_TRANSVERSE -> { transform.setRotate(-90f); transform.postScale(-1f, 1f) }
      ExifInterface.ORIENTATION_ROTATE_270 -> transform.setRotate(-90f)
    }
    if (transform.isIdentity) return photo
    val upright = Bitmap.createBitmap(photo, 0, 0, photo.width, photo.height, transform, true)
    if (upright !== photo) photo.recycle()
    if (upright.isMutable) return upright
    return requireNotNull(upright.copy(Bitmap.Config.ARGB_8888, true)).also { upright.recycle() }
  }

  private fun copyVideoTrack(source: File, destination: File) {
    val extractor = MediaExtractor()
    try {
      extractor.setDataSource(source.path)
      val track = (0 until extractor.trackCount).firstOrNull { index ->
        extractor.getTrackFormat(index).getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true
      } ?: error("No video track was found.")
      extractor.selectTrack(track)
      val format = extractor.getTrackFormat(track)
      val muxer = MediaMuxer(destination.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
      try {
        if (format.containsKey(MediaFormat.KEY_ROTATION)) {
          val rotation = format.getInteger(MediaFormat.KEY_ROTATION)
          if (rotation in listOf(0, 90, 180, 270)) muxer.setOrientationHint(rotation)
        }
        val output = muxer.addTrack(format)
        val capacity = if (format.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) {
          maxOf(2 * 1024 * 1024, format.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE))
        } else {
          8 * 1024 * 1024
        }
        val buffer = ByteBuffer.allocateDirect(capacity)
        val info = MediaCodec.BufferInfo()
        muxer.start()
        while (extractor.sampleTime >= 0) {
          buffer.clear()
          val size = extractor.readSampleData(buffer, 0)
          if (size < 0) break
          info.set(0, size, extractor.sampleTime, extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC)
          muxer.writeSampleData(output, buffer, info)
          extractor.advance()
        }
        muxer.stop()
      } finally {
        muxer.release()
      }
    } finally {
      extractor.release()
    }
  }
}
