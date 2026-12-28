/*
 * Sibling Torment for Android. Shows the game (assets/www) in a WebView and connects it to
 * Android: the phone's text-to-speech voices for the characters, TalkBack, keeping the
 * screen on during a game, and the Back button. The game needs no internet.
 * Copyright (C) 2026 Carol and Josh (jhdrummer3). GNU AGPL v3 or later.
 */
package com.carolweeks.siblingtorment;

import android.app.Activity;
import android.content.Context;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.view.accessibility.AccessibilityManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public class MainActivity extends Activity implements TextToSpeech.OnInitListener {
    // The app is served from this made-up https address so it can save settings
    // (localStorage) like a normal web page.
    private static final String HOST = "appassets.siblingtorment.local";
    private static final String START = "https://" + HOST + "/www/index.html";

    private WebView web;
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;
    // Character lines waiting for the voice to finish: utterance id -> request id.
    private final Map<String, Integer> speaking = new ConcurrentHashMap<>();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(Math.round(getResources().getConfiguration().fontScale * 100));
        web.setWebViewClient(new AssetClient());
        web.setWebChromeClient(new android.webkit.WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "AppNative");
        setContentView(web);
        tts = new TextToSpeech(this, this);
        if (state != null) web.restoreState(state);
        else web.loadUrl(START);
    }

    @Override
    public void onInit(int status) {
        if (status != TextToSpeech.SUCCESS) return;
        tts.setLanguage(Locale.getDefault());
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { finished(id); }
            @Override @SuppressWarnings("deprecation") public void onError(String id) { finished(id); }
            @Override public void onStop(String id, boolean interrupted) { finished(id); }
        });
        ttsReady = true;
    }

    private void finished(String utterance) {
        Integer req = utterance == null ? null : speaking.remove(utterance);
        if (req != null) reply(req, true, "true");
    }

    @Override
    protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override
    protected void onPause() {
        super.onPause();
        web.evaluateJavascript("window.appPause && appPause()", null);
    }

    @Override
    protected void onDestroy() {
        if (tts != null) tts.shutdown();
        web.destroy();
        super.onDestroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.appBack ? appBack() : false", value -> { if (!"true".equals(value)) finish(); });
    }

    /** Serves the app's own files from the APK. The page itself loads nothing from the internet. */
    private class AssetClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            if (!HOST.equals(req.getUrl().getHost())) return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", null, null);
            String path = req.getUrl().getPath();
            if (path == null || path.contains("..")) return null;
            try {
                InputStream in = getAssets().open(path.substring(1));
                return new WebResourceResponse(mime(path), "utf-8", in);
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, null);
            }
        }
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) { return !HOST.equals(req.getUrl().getHost()); }
        private String mime(String p) {
            if (p.endsWith(".html")) return "text/html";
            if (p.endsWith(".js")) return "application/javascript";
            if (p.endsWith(".css")) return "text/css";
            if (p.endsWith(".png")) return "image/png";
            return "application/octet-stream";
        }
    }

    private void reply(final int id, final boolean ok, final String data) {
        final String js = "window.appReply && appReply(" + id + "," + ok + "," + JSONObject.quote(data == null ? "" : data) + ")";
        runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    private Voice findVoice(String name) {
        if (name == null || name.isEmpty() || tts.getVoices() == null) return tts.getDefaultVoice();
        for (Voice v : tts.getVoices()) if (v.getName().equals(name)) return v;
        return tts.getDefaultVoice();
    }

    /** Functions the app can call as window.AppNative.*. */
    private class Bridge {
        /** Asks for something that takes time; the answer comes back through appReply(id, ok, data). */
        @JavascriptInterface
        public void request(final int id, final String method, final String argsJson) {
            final JSONObject a;
            try { a = new JSONObject(argsJson == null ? "{}" : argsJson); } catch (Exception e) { reply(id, false, "bad request"); return; }
            switch (method) {
                case "say": say(id, a); return;
                case "hush": speaking.clear(); if (ttsReady) tts.stop(); reply(id, true, "true"); return;
                case "voices": reply(id, true, voices()); return;
                default: reply(id, false, "unknown");
            }
        }

        private void say(int id, JSONObject a) {
            if (!ttsReady) { reply(id, true, "false"); return; }
            String utt = "n" + id;
            synchronized (MainActivity.this) {
                for (String old : speaking.keySet()) finished(old);
                speaking.put(utt, id);
                Voice v = findVoice(a.optString("voice"));
                if (v != null) tts.setVoice(v);
                tts.setPitch((float) Math.max(0.5, Math.min(2, a.optDouble("pitch", 1))));
                tts.setSpeechRate((float) Math.max(0.5, Math.min(2.5, a.optDouble("rate", 1))));
                String text = a.optString("text");
                if (text.length() > TextToSpeech.getMaxSpeechInputLength() - 1) text = text.substring(0, TextToSpeech.getMaxSpeechInputLength() - 1);
                if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, utt) != TextToSpeech.SUCCESS) finished(utt);
            }
        }

        /** The voices on this phone that read English, as [{name, label}]. */
        private String voices() {
            JSONArray out = new JSONArray();
            if (!ttsReady || tts.getVoices() == null) return out.toString();
            List<Voice> list = new ArrayList<>();
            for (Voice v : tts.getVoices()) {
                if (!v.getLocale().getLanguage().equals("en")) continue;
                if (v.getFeatures() != null && v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                list.add(v);
            }
            list.sort((x, y) -> x.getName().compareTo(y.getName()));
            for (Voice v : list) {
                try {
                    JSONObject o = new JSONObject();
                    o.put("name", v.getName());
                    o.put("label", v.getLocale().getDisplayCountry() + ", " + v.getName() + (v.isNetworkConnectionRequired() ? " (needs the internet)" : ""));
                    out.put(o);
                } catch (Exception e) { /* skip it */ }
            }
            return out.toString();
        }

        /** The app voice for short messages. urgent = interrupt what is being said now. */
        @JavascriptInterface
        public void speak(String text, float rate, boolean urgent) {
            if (!ttsReady) return;
            tts.setVoice(tts.getDefaultVoice());
            tts.setPitch(1f);
            tts.setSpeechRate(Math.max(0.5f, Math.min(2.5f, rate)));
            tts.speak(text, urgent ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null, "app");
        }

        @JavascriptInterface
        public void stop() { if (ttsReady) tts.stop(); }

        /** Keep the screen on while a game is on. */
        @JavascriptInterface
        public void keepAwake(final boolean on) {
            runOnUiThread(() -> { if (on) getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); });
        }

        @JavascriptInterface
        public boolean isScreenReaderOn() {
            AccessibilityManager am = (AccessibilityManager) getSystemService(Context.ACCESSIBILITY_SERVICE);
            return am != null && am.isEnabled() && am.isTouchExplorationEnabled();
        }
    }
}
