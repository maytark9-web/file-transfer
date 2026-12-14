package ai.maytark.kino;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.tasks.Task;

import java.io.File;
import java.io.FileWriter;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/* Kino على أندرويد: صفحة Kino نفسها في WebView، ومعاها حاجة واحدة المتصفح مايعرفهاش:
   مشاركة الشاشة الحقيقية عن طريق MediaProjection. الفريمات بتوصل للصفحة من
   window.kinoFrame، والصفحة هي اللي بتبعتهم للسيرفر بنفس عدّاد الشاشة الحية.

   الشاشة البيضا/السودا: الـ WebView بيبقى شغال بس محتواه اختفى. السبب في النسخ القديمة
   كان واحد أو أكتر من دول:
   - أي ملف صغير يفشل تحميله (صورة، سكربت، فونت) كان بيودّي على شاشة «مفيش نت»،
     يعني الصفحة كلها كانت بتتنقل بره البرنامج في نص الشغل.
   - لما ريندرر الـ WebView يموت (ذاكرة الموبايل بتخلص) مفيش حاجة كانت بترجّعه،
     فالبرنامج بيفضل شايف مربع فاضي للأبد.
   - مفيش أي مراقبة: لو الصفحة علّقت أو ماكمّلتش تحميل، مفيش حاجة بتحاول تاني.
   التلاتة اتصلحوا هنا: الأخطاء بقت بتتحسب للصفحة الرئيسية بس ولو الشبكة واقعة فعلاً،
   والريندرر لو مات بيتبني من جديد، وفي مراقب كل ٣ ثواني بيرجّع الصفحة لو علّقت. */
public class MainActivity extends Activity {
  private static final int REQ_CAPTURE = 1001;
  private static final int REQ_FILE = 1002;
  private static final int REQ_PERMS = 1003;
  private static final int REQ_SHOT = 1004;
  private static final int REQ_GOOGLE = 1005;
  /* نفس الـ Web client بتاع الصفحة: التوكن لازم يكون جمهوره هو ده عشان الوركر يقبله */
  private static final String WEB_CLIENT_ID = "387154253037-b0qo7u8pe3llb2mfibpc8os8t1ajejkg.apps.googleusercontent.com";
  private static final String START_URL = "https://kino-maytark.pages.dev/studio/";
  private static final String OFFLINE_URL = "file:///android_asset/offline.html";
  private static final String BUILD = "1.0.20261215-6";

  /* المراقب: صفحة بتاخد أكتر من كده من غير ما تخلص = مش هتخلص */
  private static final long LOAD_TIMEOUT_MS = 15000;
  /* الصفحة اللي فاتحة المفروض تبعت نبضة كل ٥ ثواني. سكوت ٤٥ ثانية = الـ JS مات */
  private static final long PING_SILENCE_MS = 45000;
  private static final long WATCHDOG_EVERY_MS = 3000;
  private static final int RECOVERY_BUDGET = 4;            /* ٤ مرات في ١٠ دقايق وبعدها بنسيب الجهاز */
  private static final long RECOVERY_WINDOW_MS = 600000;

  private Uri photoUri;
  private WebView web;
  private ValueCallback<Uri[]> fileCb;
  static MainActivity INSTANCE;

  private boolean pageLoaded = false;       /* onPageFinished ناداها على صفحة http */
  private int progress = 0;                 /* نسبة تحميل الصفحة */
  private long progressAt = 0;              /* آخر مرة النسبة اتغيرت */
  private boolean showingOffline = false;
  private long loadStartedAt = 0;
  private long lastPing = 0;
  private boolean resumed = false;
  private int recoveries = 0;
  private long recoveriesSince = 0;
  private final Handler ui = new Handler(Looper.getMainLooper());

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    INSTANCE = this;
    buildWeb();
    loadStart();
    askPermissions();
    ui.postDelayed(watchdog, WATCHDOG_EVERY_MS);
  }

  /* ---------- بناء الـ WebView (بيتعاد بناؤه لو الريندرر مات) ---------- */
  private void buildWeb() {
    web = new WebView(this);
    setContentView(web);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setCacheMode(WebSettings.LOAD_DEFAULT);
    /* جوجل بترفض تسجيل الدخول جوه WebView لو الـ UA فيه ; wv */
    s.setUserAgentString(s.getUserAgentString().replace("; wv", ""));

    web.setWebViewClient(new WebViewClient() {
      @Override public void onPageStarted(WebView v, String url, Bitmap icon) {
        if (url != null && url.startsWith("http")) { pageLoaded = false; }
      }

      @Override public void onPageFinished(WebView v, String url) {
        if (url != null && url.startsWith("http")) {
          pageLoaded = true;
          showingOffline = false;
          lastPing = SystemClock.elapsedRealtime();
        }
      }

      /* الأخطاء المهمة بس: الصفحة نفسها، ومش أي ملف صغير جواها */
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
        if (r == null || !r.isForMainFrame()) return;
        int code = (e != null) ? e.getErrorCode() : 0;
        if (pageLoaded) { log("main-frame error ignored, page already loaded: " + code); return; }
        if (isConnectivity(code)) showOffline();
      }

      /* النسخة القديمة من النادي ده بتتنادى على كل ملف بيفشل (صورة، سكربت، فونت)،
         ومش على الصفحة بس. لو عملنا فيها حاجة، أي صورة تفشل بتطيّر الشات كله.
         فسايبينها فاضية بقصد. */
      @Override public void onReceivedError(WebView v, int code, String desc, String failingUrl) { }

      @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
        if (url != null && url.startsWith("kino://retry")) { reloadNow(); return true; }
        return false;
      }

      /* لو ريندرر الـ WebView مات (الذاكرة خلصت على الموبايل) الصفحة بتفضل مربع فاضي.
         لازم نرجّع true عشان النظام مايقتلش البرنامج، ونبني الـ WebView من جديد. */
      @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        log("renderer gone, crashed=" + (detail != null && detail.didCrash()));
        try { view.destroy(); } catch (Exception e) {}
        web = null;
        buildWeb();
        loadStart();
        try { Toast.makeText(MainActivity.this, "الصفحة أعادت تحميل نفسها — كلامك محفوظ", Toast.LENGTH_SHORT).show(); } catch (Exception e) {}
        return true;
      }
    });

    web.setWebChromeClient(new WebChromeClient() {
      @Override public void onProgressChanged(WebView v, int p) {
        progress = p;
        progressAt = SystemClock.elapsedRealtime();
      }
      @Override public void onPermissionRequest(final PermissionRequest r) {
        runOnUiThread(new Runnable() { public void run() { r.grant(r.getResources()); } });
      }
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        fileCb = cb;
        /* الصفحة بتبعت capture لما يكون عايز كاميرا: بنفتح كاميرا النظام ونرجّع الصورة */
        if (p.isCaptureEnabled()) {
          try {
            File dir = new File(getCacheDir(), "shots");
            if (!dir.exists()) dir.mkdirs();
            File f = new File(dir, "kino-" + System.currentTimeMillis() + ".jpg");
            photoUri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", f);
            Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            cam.putExtra(MediaStore.EXTRA_OUTPUT, photoUri);
            cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(cam, REQ_SHOT);
            return true;
          } catch (Exception e) { /* نرجع للمعرض لو الكاميرا مش متاحة */ }
        }
        Intent i = new Intent(Intent.ACTION_GET_CONTENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        String[] acc = p.getAcceptTypes();
        i.setType(acc != null && acc.length > 0 && acc[0] != null && acc[0].length() > 0 ? acc[0] : "*/*");
        try { startActivityForResult(Intent.createChooser(i, "اختار ملف"), REQ_FILE); return true; }
        catch (Exception e) { return false; }
      }
    });

    web.addJavascriptInterface(new Bridge(), "KinoNative");
  }

  private void loadStart() {
    loadStartedAt = SystemClock.elapsedRealtime();
    progress = 0;
    progressAt = loadStartedAt;
    pageLoaded = false;
    showingOffline = false;
    web.loadUrl(START_URL);
  }

  private void reloadNow() {
    if (web == null) { buildWeb(); }
    loadStart();
  }

  /* ---------- المراقب: بيرجّع الصفحة لو علّقت أو اختفت ---------- */
  private final Runnable watchdog = new Runnable() {
    @Override public void run() {
      try { check(); } catch (Exception e) { log("watchdog: " + e); }
      ui.postDelayed(this, WATCHDOG_EVERY_MS);
    }
  };

  private void check() {
    if (web == null) return;
    long now = SystemClock.elapsedRealtime();
    String url = web.getUrl();
    boolean onHttp = url != null && url.startsWith("http");

    /* ١) تحميل بدأ وماخلصش ومابقاش بيتحرك: الصفحة علّقت. النت البطيء مش علوق —
       بنقيس آخر مرة النسبة اتغيرت، مش الوقت الكلي. */
    if (onHttp && !pageLoaded && loadStartedAt > 0
        && now - loadStartedAt > LOAD_TIMEOUT_MS
        && now - progressAt > LOAD_TIMEOUT_MS) {
      log("load stuck: progress=" + progress + " idle=" + (now - progressAt) + "ms at " + url);
      recover("الصفحة علّقت — بجيبها تاني");
      return;
    }

    /* ٢) الصفحة فتحت خلاص بس الـ JS بطل ينبض: الصفحة بقت صورة فاضية */
    if (onHttp && pageLoaded && resumed && lastPing > 0 && now - lastPing > PING_SILENCE_MS) {
      log("js silent " + (now - lastPing) + "ms");
      recover("الصفحة وقفت — بجيبها تاني");
      return;
    }

    /* ٣) الـ WebView نفسه مفيهوش صفحة خالص (حالة الفاضي بعد رجوع من تطبيق تاني) */
    if (onHttp && !pageLoaded && loadStartedAt == 0) { loadStart(); }
  }

  private void recover(String why) {
    long now = SystemClock.elapsedRealtime();
    if (now - recoveriesSince > RECOVERY_WINDOW_MS) { recoveries = 0; recoveriesSince = now; }
    if (recoveries >= RECOVERY_BUDGET) { log("recovery budget spent: " + why); return; }
    recoveries++;
    log("recover #" + recoveries + ": " + why);
    try { Toast.makeText(this, "كينو بيرجّع الصفحة…", Toast.LENGTH_SHORT).show(); } catch (Exception e) {}
    /* المحادثة محفوظة على الجهاز، فإعادة التحميل مش بتضيّع الكلام */
    reloadNow();
  }

  private boolean isConnectivity(int code) {
    return code == WebViewClient.ERROR_HOST_LOOKUP || code == WebViewClient.ERROR_CONNECT
        || code == WebViewClient.ERROR_TIMEOUT || code == WebViewClient.ERROR_IO
        || code == WebViewClient.ERROR_UNKNOWN;
  }

  private void showOffline() {
    if (showingOffline) return;
    showingOffline = true;
    pageLoaded = false;
    log("offline screen");
    runOnUiThread(new Runnable() { public void run() { web.loadUrl(OFFLINE_URL); } });
  }

  private void askPermissions() {
    if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
        || checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      requestPermissions(new String[]{ Manifest.permission.POST_NOTIFICATIONS, Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA }, REQ_PERMS);
    }
  }

  public class Bridge {
    @JavascriptInterface public boolean nativeShare() { return true; }
    @JavascriptInterface public String version() { return BUILD; }
    /* نبضة من الصفحة كل ٥ ثواني: بيها بنعرف إن الصفحة لسه عايشة */
    @JavascriptInterface public void ping() { lastPing = SystemClock.elapsedRealtime(); }
    @JavascriptInterface public void reload() { runOnUiThread(new Runnable() { public void run() { reloadNow(); } }); }
    @JavascriptInterface public String diag() { return readLog(); }
    @JavascriptInterface public void note(String msg) { log("js: " + msg); }
    @JavascriptInterface public void startScreenShare() { runOnUiThread(new Runnable() { public void run() { ask(); } }); }
    @JavascriptInterface public void retryLoad() { runOnUiThread(new Runnable() { public void run() { reloadNow(); } }); }
    @JavascriptInterface public void signIn() { runOnUiThread(new Runnable() { public void run() { googleSignIn(); } }); }
    @JavascriptInterface public void signOut() {
      runOnUiThread(new Runnable() { public void run() {
        try { client().signOut(); } catch (Exception e) {}
      } });
    }
    @JavascriptInterface public void stopScreenShare() { runOnUiThread(new Runnable() { public void run() { ScreenShareService.stop(MainActivity.this); } }); }
  }

  /* ---------- سجل صغير على الجهاز: عشان لو حصلت تاني نعرف إيه اللي حصل ---------- */
  private void log(String msg) {
    try {
      String line = new SimpleDateFormat("MM-dd HH:mm:ss", Locale.US).format(new Date()) + "  " + msg + "\n";
      File f = new File(getFilesDir(), "kino-diag.log");
      if (f.length() > 64000) { File old = new File(getFilesDir(), "kino-diag.old.log"); f.renameTo(old); }
      FileWriter w = new FileWriter(f, true);
      w.write(line);
      w.close();
    } catch (Exception e) { /* السجل مش أهم من البرنامج */ }
  }

  private String readLog() {
    try {
      File f = new File(getFilesDir(), "kino-diag.log");
      if (!f.exists()) return "";
      java.io.FileInputStream in = new java.io.FileInputStream(f);
      byte[] buf = new byte[(int) Math.min(f.length(), 6000)];
      int n = in.read(buf);
      in.close();
      return new String(buf, 0, Math.max(n, 0), "UTF-8");
    } catch (Exception e) { return ""; }
  }

  private GoogleSignInClient client() {
    GoogleSignInOptions gso = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
        .requestIdToken(WEB_CLIENT_ID)
        .requestEmail()
        .build();
    return GoogleSignIn.getClient(this, gso);
  }

  private void googleSignIn() {
    try { startActivityForResult(client().getSignInIntent(), REQ_GOOGLE); }
    catch (Exception e) { pushJs("window.kinoGoogleError && window.kinoGoogleError('مش قادر أفتح تسجيل الدخول')"); }
  }

  private void ask() {
    MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
    startActivityForResult(mpm.createScreenCaptureIntent(), REQ_CAPTURE);
  }

  @Override protected void onActivityResult(int req, int res, Intent data) {
    if (req == REQ_CAPTURE) {
      if (res == RESULT_OK && data != null) ScreenShareService.start(this, res, data);
      else pushJs("window.kinoScreenDenied && window.kinoScreenDenied()");
      return;
    }
    if (req == REQ_GOOGLE) {
      Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(data);
      try {
        GoogleSignInAccount acc = task.getResult(ApiException.class);
        String idToken = acc != null ? acc.getIdToken() : null;
        if (idToken == null || idToken.length() < 20) {
          pushJs("window.kinoGoogleError && window.kinoGoogleError('جوجل مرجّعش توكن. اتأكد إن الـ Android client متسجل بالباكدج والبصمة')");
        } else {
          pushJs("window.kinoGoogleToken && window.kinoGoogleToken('" + idToken + "')");
        }
      } catch (ApiException e) {
        pushJs("window.kinoGoogleError && window.kinoGoogleError('الدخول اتلغى أو مش متاح (" + String.valueOf(e.getStatusCode()) + ")')");
      }
      return;
    }
    if (req == REQ_SHOT) {
      Uri[] out = (res == RESULT_OK && photoUri != null) ? new Uri[]{ photoUri } : null;
      if (fileCb != null) fileCb.onReceiveValue(out);
      fileCb = null;
      photoUri = null;
      return;
    }
    if (req == REQ_FILE) {
      Uri[] out = null;
      if (res == RESULT_OK && data != null) {
        try { out = WebChromeClient.FileChooserParams.parseResult(res, data); } catch (Exception e) { out = null; }
      }
      if (fileCb != null) fileCb.onReceiveValue(out);
      fileCb = null;
      return;
    }
    super.onActivityResult(req, res, data);
  }

  /* الكاميرا والموافقات بتوقف البرنامج شوية: لما نرجع لازم الصفحة تعرف إنها رجعت،
     وإلا بتفضل مربع أسود (الـ surface بيتمسح وهو في الخلفية). */
  @Override protected void onResume() {
    super.onResume();
    resumed = true;
    if (web != null) {
      web.onResume();
      web.resumeTimers();
      web.requestLayout();
      web.invalidate();
    }
    lastPing = SystemClock.elapsedRealtime();
    ui.postDelayed(new Runnable() { public void run() {
      if (web != null) { web.requestLayout(); web.invalidate(); }
    } }, 400);
  }

  @Override protected void onPause() {
    resumed = false;
    if (web != null) { web.onPause(); web.pauseTimers(); }
    super.onPause();
  }

  @Override protected void onDestroy() {
    ui.removeCallbacks(watchdog);
    try { if (web != null) { web.destroy(); web = null; } } catch (Exception e) {}
    INSTANCE = null;
    super.onDestroy();
  }

  static void pushJs(final String js) {
    final MainActivity a = INSTANCE;
    if (a == null || a.web == null) return;
    a.runOnUiThread(new Runnable() { public void run() {
      try { a.web.evaluateJavascript(js, null); } catch (Exception e) {}
    } });
  }

  static void pushFrame(String dataUrl) {
    pushJs("window.kinoFrame && window.kinoFrame('" + dataUrl + "')");
  }

  @Override public void onBackPressed() {
    if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
  }
}
