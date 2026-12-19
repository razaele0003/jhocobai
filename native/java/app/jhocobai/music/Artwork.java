package app.jhocobai.music;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONArray;
import org.json.JSONObject;

/** Cache only validated image bytes. Never resolve by title or artist name. */
final class Artwork {
    interface Result { void ready(File file); }
    private static final ExecutorService pool = Executors.newFixedThreadPool(4);
    private static final ExecutorService playback = Executors.newSingleThreadExecutor();
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final Map<String,List<Result>> waiting = new HashMap<>();
    private static final int MAX_BYTES = 2 * 1024 * 1024;

    static void request(Context ctx, JSONObject track, boolean priority, Result result) {
        Context app = ctx.getApplicationContext();
        String id = track.optString("id");
        String key = id + "|" + track.optString("image","") + "|" + track.optString("modified","");
        synchronized (waiting) {
            List<Result> current = waiting.get(key);
            if (current != null) { current.add(result); return; }
            current = new ArrayList<>();
            current.add(result);
            waiting.put(key,current);
        }
        (priority ? playback : pool).execute(() -> {
            File found = null;
            try { found = resolve(app, track); } catch (Exception ignored) {}
            final File file = found;
            main.post(() -> {
                List<Result> listeners;
                synchronized (waiting) { listeners = waiting.remove(key); }
                for(Result listener : listeners) listener.ready(file);
            });
        });
    }

    static File saved(Context ctx, String id) {
        return new File(ctx.getFilesDir(),OfflineStore.file(ctx,id).getName()+".jpg");
    }

    static void remove(Context ctx, String id) {
        File legacy = saved(ctx,id);
        legacy.delete();
        File[] covers = ctx.getFilesDir().listFiles((dir,name) ->
            name.startsWith(legacy.getName()+".") && name.endsWith(".jpg"));
        if (covers != null) for (File cover : covers) cover.delete();
    }

    private static File resolve(Context ctx, JSONObject track) throws Exception {
        String id=track.getString("id");
        String url=track.optString("image","");
        String cid=url.contains("/content/") ? Uri.parse(url).getPath() : url;
        String suffix=UUID.nameUUIDFromBytes((id+"|"+cid+track.optString("modified","")).getBytes("UTF-8")).toString();
        // Use a different WebView URI when the same upload gets new artwork.
        File legacy=saved(ctx,id);
        File pinned=new File(legacy.getPath()+"."+suffix+".jpg");
        if(pinned.isFile()) return pinned;
        if(id.startsWith("local:") || id.startsWith("device:")) {
            android.media.MediaMetadataRetriever media=new android.media.MediaMetadataRetriever();
            try {
                if (id.startsWith("device:")) media.setDataSource(ctx, DeviceMusic.uri(id));
                else media.setDataSource(OfflineStore.file(ctx,id).getAbsolutePath());
                byte[] data=media.getEmbeddedPicture();
                if(data==null || data.length>MAX_BYTES) return null;
                byte[] jpeg=thumbnail(data);
                if(jpeg==null) return null;
                write(pinned,jpeg);
                return pinned;
            } finally { media.release(); }
        }
        try {
            return resolveVersion(ctx,track,id,url,suffix,pinned);
        } catch (Exception failure) {
            if(legacy.isFile()) return legacy;
            throw failure;
        }
    }

    private static File resolveVersion(Context ctx, JSONObject track, String id, String url,
                                       String suffix, File pinned) throws Exception {
        File dir=new File(ctx.getCacheDir(),"covers");
        if(!dir.isDirectory() && !dir.mkdirs() && !dir.isDirectory()) return null;
        File file=new File(dir,suffix+".jpg");
        if(!file.isFile()) {
            LinkedHashSet<String> urls=new LinkedHashSet<>();
            urls.add(url);
            JSONArray backups=track.optJSONArray("artworkBackups");
            if(backups!=null) for(int i=0;i<Math.min(5,backups.length());i++) urls.add(backups.optString(i));
            byte[] bytes=first(urls);
            if(bytes==null && id.matches("[a-zA-Z0-9_-]+")) {
                // Restore old likes and downloads whose single CDN URL stopped working.
                JSONObject data=new JSONObject(new String(readUrl("https://api.audius.co/v1/tracks/"+id+"?app_name=Jhocobai"),"UTF-8")).getJSONObject("data");
                if(!id.equals(data.optString("id")))return null;
                JSONObject art=data.getJSONObject("artwork");
                String mainUrl=art.optString("480x480","");
                Set<String> refreshed=new LinkedHashSet<>();
                refreshed.add(mainUrl);
                JSONArray mirrors=art.optJSONArray("mirrors");
                String path=Uri.parse(mainUrl).getPath();
                if(mirrors!=null && path!=null && path.startsWith("/content/"))
                    for(int i=0;i<Math.min(3,mirrors.length());i++) refreshed.add(mirrors.optString(i)+path);
                refreshed.add(art.optString("150x150",""));
                refreshed.removeAll(urls);
                bytes=first(refreshed);
            }
            if(bytes==null)return null;
            write(file,bytes);
            trim(dir);
        }
        if(OfflineStore.file(ctx,id).isFile()) {
            write(pinned,readFile(file));
            saved(ctx,id).delete();
            return pinned;
        }
        return file;
    }

    private static byte[] first(Set<String> urls) {
        for(String url:urls) {
            if(!url.startsWith("https://")) continue;
            try {
                byte[] data=readUrl(url);
                byte[] jpeg=thumbnail(data);
                if(jpeg!=null) return jpeg;
            } catch(Exception ignored) {}
        }
        return null;
    }

    private static byte[] thumbnail(byte[] data) {
        BitmapFactory.Options opt=new BitmapFactory.Options();
        opt.inJustDecodeBounds=true;
        BitmapFactory.decodeByteArray(data,0,data.length,opt);
        if(opt.outWidth<32||opt.outHeight<32||opt.outWidth>4096||opt.outHeight>4096)return null;
        opt.inJustDecodeBounds=false;
        while(Math.max(opt.outWidth,opt.outHeight)/Math.max(1,opt.inSampleSize)>640)
            opt.inSampleSize=Math.max(1,opt.inSampleSize)*2;
        Bitmap bitmap=BitmapFactory.decodeByteArray(data,0,data.length,opt);
        if(bitmap==null)return null;
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        boolean ok=bitmap.compress(Bitmap.CompressFormat.JPEG,90,out);
        bitmap.recycle();
        if(ok && out.size()>0)return out.toByteArray();
        return null;
    }

    private static byte[] readUrl(String url) throws IOException {
        HttpURLConnection conn=(HttpURLConnection)new URL(url).openConnection();
        conn.setConnectTimeout(2800);
        conn.setReadTimeout(3500);
        try {
            if(conn.getResponseCode()!=200 || conn.getContentLength()>MAX_BYTES) throw new IOException();
            try(InputStream in=conn.getInputStream()){return read(in);}
        } finally {conn.disconnect();}
    }

    static byte[] readFile(File file) throws IOException {
        try(InputStream in=new FileInputStream(file)){return read(in);}
    }
    private static byte[] read(InputStream in) throws IOException {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] buf=new byte[8192];
        int n;
        while((n=in.read(buf))!=-1){
            if(out.size()+n>MAX_BYTES)throw new IOException();
            out.write(buf,0,n);
        }
        return out.toByteArray();
    }
    private static void write(File file,byte[] data) throws IOException {
        File temp=File.createTempFile("art",".part",file.getParentFile());
        try {
            try(FileOutputStream out=new FileOutputStream(temp)){out.write(data);}
            if(!temp.renameTo(file) && !file.isFile())throw new IOException();
        } finally {temp.delete();}
    }
    private static synchronized void trim(File dir) {
        File[] files=dir.listFiles((d,name)->name.endsWith(".jpg"));
        if(files==null||files.length<=200)return;
        Arrays.sort(files,(a,b)->Long.compare(a.lastModified(),b.lastModified()));
        for(int i=0;i<files.length-180;i++)files[i].delete();
    }
}
