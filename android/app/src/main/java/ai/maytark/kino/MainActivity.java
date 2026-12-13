package ai.maytark.kino;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.projection.MediaProjectionManager;
import android.provider.MediaStore;
import androidx.core.content.FileProvider;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.tasks.Task;
import java.io.File;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/* Kino على أندرويد: صفحة Kino نفسها في WebView، ومعاها حاجة واحدة المتصفح مايعرفهاش:
   مشاركة الشاشة الحقيقية عن طريق MediaProjection. الفريمات بتوصل للصفحة من
   window.kinoFrame، والصفحة هي اللي بتبعتهم للسيرفر بنفس عدّاد الشاشة الحية. */
public class MainActivity extends Activity {
  private static final int REQ_CAPTURE = 1001;
  private static final int REQ_FILE = 1002;
  private static final int REQ_PERMS = 1003;
  private static final int REQ_SHOT = 1004;
  private static final int REQ_GOOGLE = 1005;
  /* نفس الـ Web client بتاع الصفحة: التوكن لازم يكون جمهوره هو ده عشان الوركر يقبله */
  private static final String WEB_CLIENT_ID = "387154253037-b0qo7u8pe3llb2mfibpc8os8t1ajejkg.apps.googleusercontent.com";
  private Uri photoUri;
  private static final String START_URL = "https://kino-maytark.pages.dev/studio/";

  private WebView web;
  private ValueCallback<Uri[]> fileCb;
  static MainActivity INSTANCE;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    INSTANCE = this;

    web = new WebView(this);
    setContentView(web);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    /* جوجل بترفض تسجيل الدخول جوه WebView لو الـ UA فيه ; wv */
    s.setUserAgentString(s.getUserAgentString().replace("; wv", ""));

    web.setWebViewClient(new WebViewClient() {
      @Override public void onReceivedError(WebView v, android.webkit.WebResourceRequest r, android.webkit.WebResourceError e) {
        if (r != null && r.isForMainFrame()) showOffline();
      }
      @Override public void onReceivedError(WebView v, int code, String desc, String failingUrl) {
        showOffline();
      }
      @Override public void onPageFinished(WebView v, String url) {
        if (url != null && url.startsWith("http")) showingOffline = false;
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
        if (url != null && url.startsWith("kino://retry")) { v.loadUrl(START_URL); return true; }
        return false;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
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
            Intent shot = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            shot.putExtra(MediaStore.EXTRA_OUTPUT, photoUri);
            shot.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(shot, REQ_SHOT);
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
    web.loadUrl(START_URL);

    if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
        || checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      requestPermissions(new String[]{ Manifest.permission.POST_NOTIFICATIONS, Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA }, REQ_PERMS);
    }
  }

  public class Bridge {
    @JavascriptInterface public boolean nativeShare() { return true; }
    @JavascriptInterface public void startScreenShare() { runOnUiThread(new Runnable() { public void run() { ask(); } }); }
    @JavascriptInterface public void retryLoad() {
      runOnUiThread(new Runnable() { public void run() {
        showingOffline = false;
        web.loadUrl(START_URL);
      } });
    }
    @JavascriptInterface public void signIn() { runOnUiThread(new Runnable() { public void run() { googleSignIn(); } }); }
    @JavascriptInterface public void signOut() {
      runOnUiThread(new Runnable() { public void run() {
        try { client().signOut(); } catch (Exception e) {}
      } });
    }
    @JavascriptInterface public void stopScreenShare() { runOnUiThread(new Runnable() { public void run() { ScreenShareService.stop(MainActivity.this); } }); }
  }

  private boolean showingOffline = false;

  private void showOffline() {
    if (showingOffline) return;
    showingOffline = true;
    runOnUiThread(new Runnable() { public void run() {
      web.loadUrl("file:///android_asset/offline.html");
    } });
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

  static void pushJs(final String js) {
    final MainActivity a = INSTANCE;
    if (a == null || a.web == null) return;
    a.runOnUiThread(new Runnable() { public void run() { a.web.evaluateJavascript(js, null); } });
  }

  static void pushFrame(String dataUrl) {
    pushJs("window.kinoFrame && window.kinoFrame('" + dataUrl + "')");
  }

  @Override public void onBackPressed() {
    if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
  }
}
