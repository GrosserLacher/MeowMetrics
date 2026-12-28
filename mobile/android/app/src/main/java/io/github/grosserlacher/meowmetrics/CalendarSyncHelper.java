package io.github.grosserlacher.meowmetrics;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;
import androidx.core.content.ContextCompat;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Stiller Direkt-Sync in einen dedizierten lokalen Android-Kalender ("MeowMetrics") über CalendarContract.
 * F-Droid-tauglich (reines Android SDK, keine Google Play Services).
 */
public final class CalendarSyncHelper {

    public static final String ACCOUNT_NAME = "MeowMetrics";
    public static final String ACCOUNT_TYPE = CalendarContract.ACCOUNT_TYPE_LOCAL;
    public static final String CALENDAR_NAME = "MeowMetrics";
    private static final int CALENDAR_COLOR = 0xFFC8563A;

    private CalendarSyncHelper() {}

    public static boolean hasPermission(Context ctx) {
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED
            && ContextCompat.checkSelfPermission(ctx, Manifest.permission.WRITE_CALENDAR) == PackageManager.PERMISSION_GRANTED;
    }

    private static Uri asSyncAdapter(Uri uri) {
        return uri.buildUpon()
            .appendQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER, "true")
            .appendQueryParameter(CalendarContract.Calendars.ACCOUNT_NAME, ACCOUNT_NAME)
            .appendQueryParameter(CalendarContract.Calendars.ACCOUNT_TYPE, ACCOUNT_TYPE)
            .build();
    }

    private static long findCalendarId(ContentResolver cr) {
        String[] proj = new String[] { CalendarContract.Calendars._ID };
        String sel = CalendarContract.Calendars.ACCOUNT_NAME + "=? AND "
            + CalendarContract.Calendars.ACCOUNT_TYPE + "=? AND "
            + CalendarContract.Calendars.NAME + "=?";
        String[] args = new String[] { ACCOUNT_NAME, ACCOUNT_TYPE, CALENDAR_NAME };
        Cursor cur = cr.query(CalendarContract.Calendars.CONTENT_URI, proj, sel, args, null);
        if (cur == null) return -1;
        try {
            if (cur.moveToFirst()) return cur.getLong(0);
            return -1;
        } finally {
            cur.close();
        }
    }

    private static long findOrCreateCalendar(ContentResolver cr) {
        long id = findCalendarId(cr);
        if (id > 0) return id;

        ContentValues cv = new ContentValues();
        cv.put(CalendarContract.Calendars.ACCOUNT_NAME, ACCOUNT_NAME);
        cv.put(CalendarContract.Calendars.ACCOUNT_TYPE, ACCOUNT_TYPE);
        cv.put(CalendarContract.Calendars.NAME, CALENDAR_NAME);
        cv.put(CalendarContract.Calendars.CALENDAR_DISPLAY_NAME, CALENDAR_NAME);
        cv.put(CalendarContract.Calendars.CALENDAR_COLOR, CALENDAR_COLOR);
        cv.put(CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL, CalendarContract.Calendars.CAL_ACCESS_OWNER);
        cv.put(CalendarContract.Calendars.OWNER_ACCOUNT, ACCOUNT_NAME);
        cv.put(CalendarContract.Calendars.VISIBLE, 1);
        cv.put(CalendarContract.Calendars.SYNC_EVENTS, 1);
        cv.put(CalendarContract.Calendars.CALENDAR_TIME_ZONE, TimeZone.getDefault().getID());

        Uri inserted = cr.insert(asSyncAdapter(CalendarContract.Calendars.CONTENT_URI), cv);
        return inserted == null ? -1 : ContentUris.parseId(inserted);
    }

    private static long parseDateUtcMillis(String ymd) throws Exception {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
        Date d = sdf.parse(ymd);
        if (d == null) throw new IllegalArgumentException("Invalid date: " + ymd);
        return d.getTime();
    }

    private static long parseLocalDateTimeMillis(String ts16, String tzId) throws Exception {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.US);
        sdf.setTimeZone(TimeZone.getTimeZone(tzId != null && !tzId.isEmpty() ? tzId : TimeZone.getDefault().getID()));
        Date d = sdf.parse(ts16);
        if (d == null) throw new IllegalArgumentException("Invalid datetime: " + ts16);
        return d.getTime();
    }

    public static String syncEvents(Context ctx, String eventsJson) {
        JSONObject out = new JSONObject();
        try {
            if (!hasPermission(ctx)) {
                out.put("error", "permission_denied");
                return out.toString();
            }
            ContentResolver cr = ctx.getContentResolver();
            long calId = findOrCreateCalendar(cr);
            if (calId <= 0) {
                out.put("error", "calendar_create_failed");
                return out.toString();
            }

            // Bestehende Einträge im MeowMetrics-Kalender laden (syncId -> eventId)
            Map<String, Long> existing = new HashMap<>();
            String[] proj = new String[] { CalendarContract.Events._ID, CalendarContract.Events._SYNC_ID };
            String sel = CalendarContract.Events.CALENDAR_ID + "=? AND " + CalendarContract.Events.DELETED + "=0";
            Cursor cur = cr.query(CalendarContract.Events.CONTENT_URI, proj, sel, new String[] { String.valueOf(calId) }, null);
            if (cur != null) {
                try {
                    while (cur.moveToNext()) {
                        long eid = cur.getLong(0);
                        String sid = cur.getString(1);
                        if (sid != null && !sid.isEmpty()) existing.put(sid, eid);
                    }
                } finally {
                    cur.close();
                }
            }

            JSONArray arr = new JSONArray(eventsJson == null ? "[]" : eventsJson);
            Set<String> seen = new HashSet<>();
            int inserted = 0;
            int updated = 0;
            int deleted = 0;

            Uri syncEventsUri = asSyncAdapter(CalendarContract.Events.CONTENT_URI);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject ev = arr.getJSONObject(i);
                String key = ev.optString("key", "").trim();
                String summary = ev.optString("summary", "").trim();
                if (key.isEmpty() || summary.isEmpty()) continue;
                seen.add(key);

                boolean allDay = ev.optBoolean("all_day", true);
                String start = ev.optString("start", "");
                String end = ev.optString("end", "");
                String rrule = ev.optString("rrule", "").trim();
                String desc = ev.optString("description", "");
                String tzId = ev.optString("timezone", TimeZone.getDefault().getID());

                ContentValues cv = new ContentValues();
                cv.put(CalendarContract.Events.CALENDAR_ID, calId);
                cv.put(CalendarContract.Events._SYNC_ID, key);
                cv.put(CalendarContract.Events.TITLE, summary);
                cv.put(CalendarContract.Events.DESCRIPTION, desc);
                cv.put(CalendarContract.Events.ALL_DAY, allDay ? 1 : 0);

                if (allDay) {
                    long startMs = parseDateUtcMillis(start);
                    cv.put(CalendarContract.Events.DTSTART, startMs);
                    cv.put(CalendarContract.Events.EVENT_TIMEZONE, "UTC");
                    if (!rrule.isEmpty()) {
                        cv.put(CalendarContract.Events.RRULE, rrule);
                        cv.put(CalendarContract.Events.DURATION, "P1D");
                        cv.putNull(CalendarContract.Events.DTEND);
                    } else {
                        cv.put(CalendarContract.Events.DTEND, parseDateUtcMillis(end));
                        cv.putNull(CalendarContract.Events.RRULE);
                        cv.putNull(CalendarContract.Events.DURATION);
                    }
                } else {
                    String effTz = (tzId == null || tzId.isEmpty()) ? TimeZone.getDefault().getID() : tzId;
                    long startMs = parseLocalDateTimeMillis(start, effTz);
                    long endMs = parseLocalDateTimeMillis(end, effTz);
                    cv.put(CalendarContract.Events.DTSTART, startMs);
                    cv.put(CalendarContract.Events.DTEND, endMs);
                    cv.put(CalendarContract.Events.EVENT_TIMEZONE, effTz);
                    cv.putNull(CalendarContract.Events.RRULE);
                    cv.putNull(CalendarContract.Events.DURATION);
                }

                Long oldId = existing.get(key);
                if (oldId != null) {
                    Uri updUri = asSyncAdapter(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, oldId));
                    cr.update(updUri, cv, null, null);
                    updated++;
                } else {
                    cr.insert(syncEventsUri, cv);
                    inserted++;
                }
            }

            // Gelöschte oder aus dem 90-Tage-Fenster gefallene Einträge entfernen
            for (Map.Entry<String, Long> entry : existing.entrySet()) {
                if (!seen.contains(entry.getKey())) {
                    Uri delUri = asSyncAdapter(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, entry.getValue()));
                    cr.delete(delUri, null, null);
                    deleted++;
                }
            }

            out.put("inserted", inserted);
            out.put("updated", updated);
            out.put("deleted", deleted);
            return out.toString();
        } catch (Exception e) {
            try { out.put("error", e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName()); } catch (Exception ignored) {}
            return out.toString();
        }
    }

    public static String disableCalendar(Context ctx, boolean deleteCalendar) {
        JSONObject out = new JSONObject();
        try {
            if (deleteCalendar && hasPermission(ctx)) {
                ContentResolver cr = ctx.getContentResolver();
                long calId = findCalendarId(cr);
                if (calId > 0) {
                    Uri delUri = asSyncAdapter(ContentUris.withAppendedId(CalendarContract.Calendars.CONTENT_URI, calId));
                    cr.delete(delUri, null, null);
                    out.put("deletedCalendar", true);
                }
            }
            out.put("ok", true);
            return out.toString();
        } catch (Exception e) {
            try { out.put("error", e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName()); } catch (Exception ignored) {}
            return out.toString();
        }
    }
}
