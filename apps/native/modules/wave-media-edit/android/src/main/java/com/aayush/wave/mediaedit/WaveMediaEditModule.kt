package com.aayush.wave.mediaedit

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.media.MediaMetadataRetriever
import android.media.ExifInterface
import android.os.Handler
import android.os.Looper
import androidx.media3.common.Effect
import androidx.media3.effect.MatrixTransformation
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.TextureOverlay
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import com.google.common.collect.ImmutableList
import expo.modules.kotlin.Promise
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import android.os.SystemClock
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.moduleinstall.ModuleAvailabilityResponse
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.common.MlKitException
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.subject.SubjectSegmentation
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenterOptions
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File
import java.nio.ByteBuffer
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

internal class PhotoSticker : Record {
  @Field val imageUri: String = ""
  @Field val emoji: String = ""
  @Field val x: Double = 0.5
  @Field val y: Double = 0.5
  @Field val size: Double = 0.2
}

class WaveMediaEditModule : Module() {
  private val cutoutInstallLock = Any()
  private var cutoutInstallStartedAt: Long? = null

  override fun definition() = ModuleDefinition {
    Name("WaveMediaEdit")

    // Expo AsyncFunction runs on a background queue, not on the UI thread.
    AsyncFunction("prepareStickerCutout") {
      prepareStickerCutout()
    }

    AsyncFunction("cutoutSticker") { uri: String ->
      val photo = try {
        readPhoto(localFile(uri), 1280)
      } catch (error: Exception) {
        throw CodedException("ERR_STICKER_PHOTO_UNREADABLE", "Couldn’t open the photo.", error)
      }
      try {
        val segmenter = stickerSegmenter()
        try {
          val result = try {
            Tasks.await(segmenter.process(InputImage.fromBitmap(photo, 0)))
          } catch (error: ExecutionException) {
            val cause = error.cause as? MlKitException ?: throw error
            throw when (cause.errorCode) {
              MlKitException.UNAVAILABLE ->
                CodedException("ERR_STICKER_MODEL_LOADING", "The cutout model isn’t ready.", cause)
              MlKitException.UNSUPPORTED, MlKitException.UNIMPLEMENTED ->
                CodedException("ERR_STICKER_UNSUPPORTED", "Cutouts aren’t supported on this device.", cause)
              else -> cause
            }
          }
          val foreground = result.foregroundBitmap
            ?: throw CodedException("ERR_STICKER_NO_SUBJECT", "No distinct subject found.", null)
          try {
            saveForeground(foreground)
          } finally {
            if (foreground !== photo) foreground.recycle()
          }
        } finally {
          segmenter.close()
        }
      } finally {
        photo.recycle()
      }
    }

    AsyncFunction("decoratePhoto") { uri: String, stickers: List<PhotoSticker> ->
      val source = localFile(uri)
      val image = readPhoto(source)
      var output: File? = null
      try {
        drawStickers(image, stickers)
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

    AsyncFunction("videoFrame") { uri: String ->
      val (width, height) = videoFrame(localFile(uri))
      mapOf("width" to width, "height" to height)
    }

    AsyncFunction("editVideo") { uri: String, stickers: List<PhotoSticker>, startMs: Double,
                                  endMs: Double, muted: Boolean, promise: Promise ->
      editVideo(uri, stickers, startMs, endMs, muted, 1.0, promise)
    }

    AsyncFunction("editZoomedVideo") { uri: String, stickers: List<PhotoSticker>, startMs: Double,
                                        endMs: Double, muted: Boolean, zoom: Double, promise: Promise ->
      editVideo(uri, stickers, startMs, endMs, muted, zoom, promise)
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

  private fun drawStickers(image: Bitmap, stickers: List<PhotoSticker>) {
    val canvas = Canvas(image)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
      textAlign = Paint.Align.CENTER
    }
    for (sticker in stickers) {
      val side = (sticker.size * minOf(image.width, image.height)).toFloat()
      val x = (sticker.x * image.width).toFloat()
      val y = (sticker.y * image.height).toFloat()
      if (sticker.imageUri.isEmpty()) {
        paint.textSize = side
        val metrics = paint.fontMetrics
        canvas.drawText(sticker.emoji, x, y - (metrics.ascent + metrics.descent) / 2, paint)
      } else {
        val cutout = requireNotNull(BitmapFactory.decodeFile(localFile(sticker.imageUri).path))
        try {
          val scale = side / maxOf(cutout.width, cutout.height)
          val dx = scale * cutout.width / 2
          val dy = scale * cutout.height / 2
          canvas.drawBitmap(cutout, null, RectF(x - dx, y - dy, x + dx, y + dy), paint)
        } finally {
          cutout.recycle()
        }
      }
    }
  }

  private fun editVideo(uri: String, stickers: List<PhotoSticker>, startMs: Double,
                        endMs: Double, muted: Boolean, zoom: Double, promise: Promise) {
    require(zoom in 1.0..4.0)
    val source = localFile(uri)
    val overlay = if (stickers.isEmpty()) null else {
      val (width, height) = videoFrame(source)
      require(width.toLong() * height <= 4096L * 2160) { "Video resolution is too large." }
      Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { drawStickers(it, stickers) }
    }
    exportClip(source, overlay, startMs.toLong(), endMs.toLong(), muted, zoom.toFloat(), promise)
  }

  // Use display orientation for both the editor and the transparent overlay.
  private fun videoFrame(file: File): Pair<Int, Int> {
    val reader = MediaMetadataRetriever()
    try {
      reader.setDataSource(file.path)
      val w = requireNotNull(reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)).toInt()
      val h = requireNotNull(reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)).toInt()
      val rotation = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toInt() ?: 0
      require(w > 0 && h > 0)
      return if (rotation % 180 == 0) w to h else h to w
    } finally {
      reader.release()
    }
  }

  @androidx.annotation.OptIn(UnstableApi::class)
  private fun exportClip(source: File, overlay: Bitmap?, start: Long, end: Long, muted: Boolean, zoom: Float, promise: Promise) {
    val context = requireNotNull(appContext.reactContext).applicationContext
    val output = temporaryFile(".mp4")
    fun fail(error: Exception) {
      overlay?.recycle()
      output.delete()
      promise.reject("ERR_VIDEO_EXPORT", "Couldn’t export the edited clip. Try again.", error)
    }
    // Transformer is asynchronous and must be started on its application looper.
    Handler(Looper.getMainLooper()).post {
      try {
        val clip = MediaItem.ClippingConfiguration.Builder().setStartPositionMs(start)
        if (end > 0) clip.setEndPositionMs(end)
        val media = MediaItem.Builder().setUri(Uri.fromFile(source)).setClippingConfiguration(clip.build()).build()
        val edit = EditedMediaItem.Builder(media).setRemoveAudio(muted)
        val effects = mutableListOf<Effect>()
        // Crop the source around its center, leaving sticker coordinates in output space.
        if (zoom > 1f) {
          val scale = Matrix().apply { setScale(zoom, zoom) }
          effects.add(MatrixTransformation { scale })
        }
        if (overlay != null) {
          val layers = ImmutableList.of<TextureOverlay>(BitmapOverlay.createStaticBitmapOverlay(overlay))
          effects.add(OverlayEffect(layers))
        }
        if (effects.isNotEmpty()) edit.setEffects(Effects(emptyList(), effects))
        val listener = object : Transformer.Listener {
          override fun onCompleted(composition: Composition, result: ExportResult) {
            overlay?.recycle()
            promise.resolve(Uri.fromFile(output).toString())
          }
          override fun onError(composition: Composition, result: ExportResult, exception: ExportException) {
            fail(exception)
          }
        }
        Transformer.Builder(context).addListener(listener).build().start(edit.build(), output.path)
      } catch (error: Exception) {
        fail(error)
      }
    }
  }

  private fun stickerSegmenter() = SubjectSegmentation.getClient(
    SubjectSegmenterOptions.Builder().enableForegroundBitmap().build()
  )

  private fun prepareStickerCutout(): String {
    val context = requireNotNull(appContext.reactContext)
    when (GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)) {
      ConnectionResult.SUCCESS -> Unit
      ConnectionResult.SERVICE_UPDATING -> return "updating_services"
      ConnectionResult.SERVICE_MISSING,
      ConnectionResult.SERVICE_VERSION_UPDATE_REQUIRED,
      ConnectionResult.SERVICE_DISABLED -> return "needs_services"
      ConnectionResult.SERVICE_INVALID -> return "unsupported"
      else -> return "setup_failed"
    }
    val client = ModuleInstall.getClient(context)
    val segmenter = stickerSegmenter()
    try {
      val availability = Tasks.await(client.areModulesAvailable(segmenter), 4, TimeUnit.SECONDS)
      if (availability.areModulesAvailable()) {
        synchronized(cutoutInstallLock) { cutoutInstallStartedAt = null }
        return "ready"
      }
      if (availability.availabilityStatus == ModuleAvailabilityResponse.AvailabilityStatus.STATUS_UNKNOWN_MODULE) {
        return "unsupported"
      }
      val start = SystemClock.elapsedRealtime()
      synchronized(cutoutInstallLock) {
        // The install request itself completes before the download finishes.
        // Keep one request in flight even if the user closes/reopens the editor.
        if (cutoutInstallStartedAt?.let { start - it < 30_000 } == true) return "installing"
        cutoutInstallStartedAt = start
      }
      try {
        val request = ModuleInstallRequest.newBuilder().addApi(segmenter).build()
        val install = Tasks.await(client.installModules(request), 4, TimeUnit.SECONDS)
        if (install.areModulesAlreadyInstalled()) {
          synchronized(cutoutInstallLock) { cutoutInstallStartedAt = null }
          return "ready"
        }
      } catch (error: ExecutionException) {
        synchronized(cutoutInstallLock) {
          if (cutoutInstallStartedAt == start) cutoutInstallStartedAt = null
        }
        return "setup_failed"
      }
      return "installing"
    } catch (error: TimeoutException) {
      // The model or Play services may still become available on the next poll.
      return "installing"
    } catch (error: ExecutionException) {
      return "setup_failed"
    } finally {
      segmenter.close()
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

  // An opaque rectangle isn't a cutout. Crop to the visible alpha bounds and
  // scan by row to avoid allocating a second image-sized pixel array.
  private fun saveForeground(image: Bitmap): String {
    var left = image.width
    var top = image.height
    var right = -1
    var bottom = -1
    var hasBackground = false
    val row = IntArray(image.width)
    for (y in 0 until image.height) {
      image.getPixels(row, 0, image.width, 0, y, image.width, 1)
      for (x in row.indices) {
        if ((row[x] ushr 24) <= 12) hasBackground = true
        else {
          left = minOf(left, x)
          right = maxOf(right, x)
          top = minOf(top, y)
          bottom = maxOf(bottom, y)
        }
      }
    }
    if (!hasBackground || right < left || bottom < top) {
      throw CodedException("ERR_STICKER_NO_SUBJECT", "No distinct subject found.", null)
    }
    val cropped = Bitmap.createBitmap(image, left, top, right - left + 1, bottom - top + 1)
    val output = temporaryFile(".png")
    try {
      output.outputStream().use { check(cropped.compress(Bitmap.CompressFormat.PNG, 100, it)) }
      return Uri.fromFile(output).toString()
    } catch (error: Exception) {
      output.delete()
      throw error
    } finally {
      if (cropped !== image) cropped.recycle()
    }
  }

  private fun readPhoto(source: File, maxEdge: Int = 4096): Bitmap {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(source.path, bounds)
    val options = BitmapFactory.Options().apply {
      inMutable = true
      inPreferredConfig = Bitmap.Config.ARGB_8888
      inSampleSize = 1
      while (maxOf(bounds.outWidth, bounds.outHeight) / inSampleSize > maxEdge) {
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
