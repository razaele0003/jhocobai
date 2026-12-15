package app.jhocobai.music;

import android.content.Context;
import android.database.Cursor;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.provider.OpenableColumns;
import java.io.*;
import java.security.MessageDigest;
import org.json.JSONObject;

/** Import audio selected on the phone. */
final class LocalAudio {
    static JSONObject copy(Context context, Uri uri) throws Exception {
        if (uri == null || !"content".equals(uri.getScheme())) throw new IOException();
        String name = "Imported song";
        try (Cursor cursor = context.getContentResolver().query(uri,
                new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0))
                name = cursor.getString(0).replaceFirst("\\.[^.]+$", "");
        } catch (RuntimeException ignored) {}
        try (InputStream input=context.getContentResolver().openInputStream(uri)) {
            return store(context,input,name);
        }
    }

    private static JSONObject store(Context context,InputStream input,String name) throws Exception {
        File temp = File.createTempFile("import-", ".part", context.getNoBackupFilesDir());
        try {
            MessageDigest hash = MessageDigest.getInstance("SHA-256");
            long max = Math.min(250L * 1024 * 1024, temp.getUsableSpace() - 10L * 1024 * 1024);
            long size = 0;
            try (OutputStream output = new FileOutputStream(temp)) {
                if (input == null) throw new IOException();
                byte[] buf = new byte[65536];
                int n;
                while ((n = input.read(buf)) != -1) {
                    size += n;
                    if (size > max) throw new IOException();
                    hash.update(buf, 0, n);
                    output.write(buf, 0, n);
                }
            }
            if(size==0) throw new IOException();
            StringBuilder id = new StringBuilder("local:");
            for (byte b : hash.digest()) id.append(String.format("%02x", b & 255));
            JSONObject song = new JSONObject();
            MediaMetadataRetriever media = new MediaMetadataRetriever();
            try {
                media.setDataSource(temp.getAbsolutePath());
                if (!"yes".equals(media.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO))
                    || "yes".equals(media.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO)))
                    throw new IOException();
                long ms = Long.parseLong(media.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION));
                if (ms <= 0) throw new IOException();
                String title = media.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
                String artist = media.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST);
                song.put("id", id.toString());
                song.put("title", title == null || title.trim().isEmpty() ? name : title);
                song.put("artist", artist == null || artist.trim().isEmpty() ? "On this device" : artist);
                song.put("duration", Math.max(1, ms / 1000));
            } finally { media.release(); }
            File target = OfflineStore.file(context, id.toString());
            if (!target.isFile() && !temp.renameTo(target)) throw new IOException();
            OfflineStore.remember(context, song);
            return song;
        } finally { temp.delete(); }
    }
}
