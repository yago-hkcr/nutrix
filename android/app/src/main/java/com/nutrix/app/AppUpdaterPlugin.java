package com.nutrix.app;

import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Atualizador nativo do NUTRIX (plugin local do Capacitor).
 *
 * Permite que o app verifique a versão instalada, baixe o APK mais recente publicado na
 * Release do GitHub e abra o instalador do Android (FileProvider + ACTION_VIEW).
 * O Android sempre exibe a confirmação "Atualizar" para apps instalados fora da Play Store;
 * o download e a abertura do instalador são automáticos.
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void getInfo(PluginCall call) {
        try {
            PackageManager pm = getContext().getPackageManager();
            PackageInfo info = pm.getPackageInfo(getContext().getPackageName(), 0);
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
            JSObject ret = new JSObject();
            ret.put("versionName", info.versionName == null ? "" : info.versionName);
            ret.put("versionCode", code);
            ret.put("packageName", getContext().getPackageName());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Não foi possível ler a versão do app: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void canRequestPackageInstalls(PluginCall call) {
        boolean granted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            granted = getContext().getPackageManager().canRequestPackageInstalls();
        }
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent intent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Não foi possível abrir os ajustes de instalação: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void downloadAndInstall(final PluginCall call) {
        final String url = call.getString("url");
        if (url == null || url.trim().isEmpty()) {
            call.reject("URL de atualização ausente.");
            return;
        }
        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                File dir = new File(getContext().getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) {
                    throw new IllegalStateException("Não foi possível preparar a pasta de atualização.");
                }
                File apk = new File(dir, "nutrix-update.apk");
                if (apk.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    apk.delete();
                }

                conn = (HttpURLConnection) new URL(url).openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(20000);
                conn.setReadTimeout(30000);
                conn.setRequestProperty("User-Agent", "NUTRIX-Updater");
                conn.setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream, */*");
                conn.connect();
                int status = conn.getResponseCode();
                if (status != HttpURLConnection.HTTP_OK) {
                    throw new IllegalStateException("O servidor respondeu HTTP " + status + ".");
                }
                final int total = conn.getContentLength();

                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(apk)) {
                    byte[] buf = new byte[16384];
                    int n;
                    long received = 0;
                    long lastEmit = 0;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        received += n;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit >= 200) {
                            lastEmit = now;
                            emitProgress(received, total);
                        }
                    }
                    out.flush();
                }

                if (apk.length() < 1024 * 1024) {
                    throw new IllegalStateException("O arquivo baixado não parece ser um APK válido.");
                }
                emitProgress(apk.length(), apk.length());

                final File apkFinal = apk;
                getActivity().runOnUiThread(() -> {
                    try {
                        launchInstaller(apkFinal);
                        JSObject ret = new JSObject();
                        ret.put("path", apkFinal.getAbsolutePath());
                        ret.put("size", apkFinal.length());
                        call.resolve(ret);
                    } catch (Exception e) {
                        call.reject("Falha ao abrir o instalador: " + e.getMessage(), e);
                    }
                });
            } catch (Exception e) {
                call.reject("Falha ao baixar a atualização: " + e.getMessage(), e);
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private void emitProgress(long received, long total) {
        final JSObject prog = new JSObject();
        prog.put("received", received);
        prog.put("total", total);
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> notifyListeners("downloadProgress", prog));
        }
    }

    private void launchInstaller(File apk) {
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.setClipData(ClipData.newRawUri("nutrix-update.apk", uri));
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
    }
}
