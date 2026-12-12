package ai.maytark.kino;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.util.Base64;
import android.view.WindowManager;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;

public class ScreenShareService extends Service {
  private static final String CH = "kino_live";
  private static final int NOTIF_ID = 42;
  private static final int TARGET_W = 720;
  private static final long MIN_GAP_MS = 900;

  private MediaProjection projection;
  private VirtualDisplay display;
  private ImageReader reader;
  private HandlerThread thread;
  private Handler handler;
  private long lastAt = 0;

  static void start(Context c, int code, Intent data) {
    Intent i = new Intent(c, ScreenShareService.class);
    i.putExtra("code", code);
    i.putExtra("data", data);
    if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
  }
  static void stop(Context c) { c.stopService(new Intent(c, ScreenShareService.class)); }

  @Override public int onStartCommand(Intent intent, int flags, int startId) {
    if (intent == null) return START_NOT_STICKY;
    notifyStart();
    if (projection == null) {
      int code = intent.getIntExtra("code", 0);
      Intent data = intent.getParcelableExtra("data");
      MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
      try { projection = mpm.getMediaProjection(code, data); } catch (Exception e) { projection = null; }
      if (projection == null) { stopSelf(); return START_NOT_STICKY; }
      setup();
    }
    return START_NOT_STICKY;
  }

  private void notifyStart() {
    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    if (Build.VERSION.SDK_INT >= 26) {
      NotificationChannel ch = new NotificationChannel(CH, getString(R.string.live_channel), NotificationManager.IMPORTANCE_LOW);
      nm.createNotificationChannel(ch);
    }
    Notification.Builder b = (Build.VERSION.SDK_INT >= 26) ? new Notification.Builder(this, CH) : new Notification.Builder(this);
    b.setContentTitle(getString(R.string.live_title))
     .setContentText(getString(R.string.live_text))
     .setSmallIcon(R.drawable.ic_launcher)
     .setOngoing(true);
    Notification n = b.build();
    if (Build.VERSION.SDK_INT >= 29) {
      startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
    } else {
      startForeground(NOTIF_ID, n);
    }
  }

  private void setup() {
    WindowManager wm = (WindowManager) getSystemService(WINDOW_SERVICE);
    int dw = wm.getDefaultDisplay().getWidth();
    int dh = wm.getDefaultDisplay().getHeight();
    int dpi = getResources().getDisplayMetrics().densityDpi;
    int h = Math.max(1, Math.round(dh * (TARGET_W / (float) dw)));

    thread = new HandlerThread("kino-capture");
    thread.start();
    handler = new Handler(thread.getLooper());

    reader = ImageReader.newInstance(dw, dh, PixelFormat.RGBA_8888, 2);
    reader.setOnImageAvailableListener(new ImageReader.OnImageAvailableListener() {
      public void onImageAvailable(ImageReader r) {
        Image img = null;
        try {
          img = r.acquireLatestImage();
          if (img == null) return;
          long now = System.currentTimeMillis();
          if (now - lastAt < MIN_GAP_MS) return;
          lastAt = now;
          Image.Plane p = img.getPlanes()[0];
          ByteBuffer buf = p.getBuffer();
          int pixelStride = p.getPixelStride();
          int rowStride = p.getRowStride();
          int width = img.getWidth();
          int height = img.getHeight();
          int padded = width + (rowStride - pixelStride * width) / pixelStride;
          Bitmap full = Bitmap.createBitmap(padded, height, Bitmap.Config.ARGB_8888);
          full.copyPixelsFromBuffer(buf);
          Bitmap crop = Bitmap.createBitmap(full, 0, 0, width, height);
          Bitmap small = Bitmap.createScaledBitmap(crop, TARGET_W, h, true);
          ByteArrayOutputStream out = new ByteArrayOutputStream();
          small.compress(Bitmap.CompressFormat.JPEG, 55, out);
          String b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
          MainActivity.pushFrame("data:image/jpeg;base64," + b64);
          if (full != crop) full.recycle();
          crop.recycle();
          small.recycle();
        } catch (Throwable t) {
          /* فريم واحد فشل: منكملش نوقف المشاركة */
        } finally {
          if (img != null) img.close();
        }
      }
    }, handler);

    display = projection.createVirtualDisplay("kino", dw, dh, dpi,
        DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, reader.getSurface(), null, handler);

    projection.registerCallback(new MediaProjection.Callback() {
      @Override public void onStop() { stopSelf(); }
    }, handler);
  }

  @Override public void onDestroy() {
    try { if (display != null) display.release(); } catch (Throwable t) {}
    try { if (reader != null) reader.close(); } catch (Throwable t) {}
    try { if (projection != null) projection.stop(); } catch (Throwable t) {}
    try { if (thread != null) thread.quitSafely(); } catch (Throwable t) {}
    MainActivity.pushJs("window.kinoScreenEnded && window.kinoScreenEnded()");
    super.onDestroy();
  }

  @Override public IBinder onBind(Intent i) { return null; }
}
