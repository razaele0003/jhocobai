package app.jhocobai.music;

import android.content.ContentUris;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.MediaStore.Audio.Media;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

final class DeviceMusic {
    // Never accept a content URI from JavaScript. Resolve only audio row IDs.
    static Uri uri(String id) {
        if (!id.matches("device:[0-9]{1,19}")) throw new IllegalArgumentException();
        return ContentUris.withAppendedId(Media.EXTERNAL_CONTENT_URI, Long.parseLong(id.substring(7)));
    }

    static JSArray scan(Context app) {
        JSArray songs = new JSArray();
        String[] columns = {Media._ID, Media.TITLE, Media.ARTIST, Media.DURATION,
            Media.DISPLAY_NAME, Media.ALBUM, Media.DATE_MODIFIED};
        // IS_MUSIC alone can miss untagged WAVs and tracks copied into Downloads.
        String selection = Media.SIZE + ">0 AND (" + Media.IS_MUSIC + "=1 OR (" +
            Media.IS_ALARM + "=0 AND " + Media.IS_NOTIFICATION + "=0 AND " +
            Media.IS_RINGTONE + "=0))";
        try (Cursor c = app.getContentResolver().query(Media.EXTERNAL_CONTENT_URI,
                columns, selection, null, Media.TITLE + " COLLATE NOCASE ASC")) {
            if (c == null) throw new IllegalStateException();
            while (c.moveToNext()) {
                JSObject song = new JSObject();
                String title = c.getString(1);
                String artist = c.getString(2);
                song.put("id", "device:" + c.getLong(0));
                song.put("title", unknown(title) ? c.getString(4) : title);
                song.put("artist", unknown(artist) ? "On this device" : artist);
                song.put("duration", Math.max(0, Math.round(c.getLong(3) / 1000.0)));
                if (!unknown(c.getString(5))) song.put("album", c.getString(5));
                song.put("modified", c.getLong(6));
                songs.put(song);
            }
        }
        return songs;
    }

    private static boolean unknown(String s) {
        return s == null || s.trim().isEmpty() || "<unknown>".equals(s);
    }
}
