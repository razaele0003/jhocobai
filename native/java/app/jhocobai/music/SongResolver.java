package app.jhocobai.music;

import android.content.Context;
import android.net.Uri;
import android.os.SystemClock;
import androidx.media3.datasource.DataSpec;
import androidx.media3.datasource.ResolvingDataSource;
import com.chaquo.python.Python;
import com.chaquo.python.android.AndroidPlatform;
import java.io.IOException;
import java.util.LinkedHashMap;

/** Media3 calls this on its loader thread, including for queue changes while locked. */
final class SongResolver implements ResolvingDataSource.Resolver {
    private final Context context;
    private final LinkedHashMap<String, Entry> recent = new LinkedHashMap<>();

    private static class Entry {
        final Uri uri;
        final long created = SystemClock.elapsedRealtime();
        Entry(Uri uri) { this.uri = uri; }
    }

    SongResolver(Context context) { this.context = context.getApplicationContext(); }

    static synchronized Python python(Context app) {
        if (!Python.isStarted()) Python.start(new AndroidPlatform(app));
        return Python.getInstance();
    }

    synchronized void expire(String id) { recent.remove(id); }

    @Override public DataSpec resolveDataSpec(DataSpec spec) throws IOException {
        if (!"jhoco".equals(spec.uri.getScheme())) return spec;
        String id = spec.uri.getLastPathSegment();
        if (id == null || !id.matches("yt:[A-Za-z0-9_-]{11}|sc:[0-9]{1,15}")) throw new IOException("Invalid track");
        synchronized (this) {
            Entry cached = recent.get(id);
            if (cached != null && SystemClock.elapsedRealtime() - cached.created < 600000)
                return spec.withUri(cached.uri);
        }
        try {
            String url = python(context).getModule("song_stream").callAttr("resolve",id).toString();
            Uri stream = Uri.parse(url);
            String host = stream.getHost();
            if (!"https".equals(stream.getScheme()) || host == null ||
                    !(id.startsWith("yt:") ? host.endsWith(".googlevideo.com") :
                    host.endsWith(".soundcloud.cloud") || host.endsWith(".sndcdn.com") ||
                    host.endsWith(".soundcloud.com"))) throw new IOException("Invalid source");
            synchronized (this) {
                recent.put(id,new Entry(stream));
                if(recent.size()>12) recent.remove(recent.keySet().iterator().next());
            }
            return spec.withUri(stream);
        } catch (RuntimeException | LinkageError e) {
            // Don't include temporary stream URLs in player errors.
            throw new IOException("Audio unavailable for this track");
        }
    }
}
