package app.jhocobai.music;

import android.content.Context;
import java.io.*;
import java.net.*;
import org.json.JSONObject;

final class OfflineStore {
    static File file(Context context, String id) {
        if (!id.matches("(openverse:|archive:|jamendo:|local:|device:|yt:|sc:)?[a-zA-Z0-9_-]{1,100}")) throw new IllegalArgumentException();
        return new File(context.getNoBackupFilesDir(), "song-" + id.replace(':','-') + ".audio");
    }
    // Keep a native index so a completed save survives WebView shutdown.
    static android.content.SharedPreferences index(Context ctx) {
        return ctx.getSharedPreferences("offline-tracks",Context.MODE_PRIVATE);
    }
    static void remember(Context ctx, JSONObject song) throws Exception {
        String id=song.getString("id");
        if (!index(ctx).edit().putString(id,song.toString()).commit()) throw new IOException();
    }
    static String freeUrl(JSONObject track) throws Exception {
        String url = track.getString("stream");
        if (track.getString("id").startsWith("archive:") &&
            url.startsWith("https://archive.org/download/") &&
            track.optString("source").startsWith("https://archive.org/details/")) return url;
        if (!url.startsWith("https://cdn.freesound.org/previews/") ||
            !track.optString("source").startsWith("https://freesound.org/")) throw new IOException();
        return url;
    }
    static void download(Context context, JSONObject song) throws Exception {
        String id = song.getString("id");
        if (id.startsWith("device:") || id.startsWith("sc:") || id.startsWith("yt:") || id.startsWith("jamendo:") || id.startsWith("local:")) throw new IOException("Streaming only");
        File target = file(context,id);
        if (target.isFile()) return;
        String url;
        if (id.startsWith("openverse:") || id.startsWith("archive:")) url = freeUrl(song);
        else {
            String endpoint = "https://api.audius.co/v1/tracks/"+id;
            HttpURLConnection info = connect(endpoint+"?app_name=Jhocobai");
            try (BufferedReader br = new BufferedReader(new InputStreamReader(info.getInputStream(),"UTF-8"))) {
                StringBuilder json = new StringBuilder();
                String line;
                while ((line=br.readLine())!=null) json.append(line);
                JSONObject data = new JSONObject(json.toString()).getJSONObject("data");
                if (!id.equals(data.optString("id")) || !data.optBoolean("is_downloadable") || data.optBoolean("is_download_gated",true))
                    throw new IOException("Downloads disabled");
            } finally { info.disconnect(); }
            url = endpoint+"/download?app_name=Jhocobai";
        }
        HttpURLConnection conn = connect(url);
        File tmp = new File(target.getPath()+".part");
        try {
            String mime = conn.getContentType();
            if (conn.getResponseCode()!=200 || mime==null || !(mime.startsWith("audio/") || mime.startsWith("application/octet-stream"))) throw new IOException();
            int length=conn.getContentLength();
            long max=Math.min(250L*1024*1024, target.getParentFile().getUsableSpace()-10L*1024*1024);
            if(length>max) throw new IOException();
            long count=0;
            try(InputStream in=conn.getInputStream(); FileOutputStream out=new FileOutputStream(tmp)) {
                byte[] buf = new byte[65536];
                int n;
                while((n=in.read(buf))!=-1) {
                    count+=n;
                    if(count>max) throw new IOException();
                    out.write(buf,0,n);
                }
            }
            if(count==0 || (length>0 && count!=length) || !tmp.renameTo(target)) throw new IOException();
        } finally {
            conn.disconnect();
            tmp.delete();
        }
    }
    private static HttpURLConnection connect(String url) throws Exception {
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        c.setConnectTimeout(12000);
        c.setReadTimeout(30000);
        c.setRequestProperty("Accept-Encoding","identity");
        return c;
    }
}