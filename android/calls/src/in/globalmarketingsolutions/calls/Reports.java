package in.globalmarketingsolutions.calls;

import android.Manifest;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.provider.CallLog;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/**
 * The calls started from the CRM whose length has not been sent yet.
 * Only these numbers, and only from the moment Call was pressed, are looked up in the phone's call list.
 */
final class Reports {
    /** Fixed on purpose: it is never taken from the link that opened the app. */
    private static final String ADDRESS = "https://api.globalmarketingsolutions.in/api/phone-calls/report";
    private static final long KEEP_MS = 47L * 3600 * 1000;
    private static final int JOB = 1;
    private static final Object LOCK = new Object();

    private Reports() { }

    private static SharedPreferences store(Context c) {
        return c.getSharedPreferences("waiting", Context.MODE_PRIVATE);
    }

    static void add(Context c, String ref, String phone) {
        store(c).edit().putString(ref, phone + ":" + System.currentTimeMillis()).commit();
        schedule(c);
    }

    static void drop(Context c, String ref) {
        store(c).edit().remove(ref).commit();
    }

    static boolean mayRead(Context c) {
        return c.checkSelfPermission(Manifest.permission.READ_CALL_LOG) == PackageManager.PERMISSION_GRANTED;
    }

    static void schedule(Context c) {
        JobScheduler jobs = c.getSystemService(JobScheduler.class);
        if (jobs == null) return;
        jobs.schedule(new JobInfo.Builder(JOB, new ComponentName(c, ReportJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setMinimumLatency(60 * 1000)
                .setBackoffCriteria(60 * 1000, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
                .setPersisted(true)
                .build());
    }

    /** { seconds talked, time the call ended }, or null while the call is still going on. */
    static long[] ended(Context c, String phone, long since) {
        if (!mayRead(c)) return null;
        String[] columns = { CallLog.Calls.DATE, CallLog.Calls.DURATION, CallLog.Calls.LAST_MODIFIED };
        String which = CallLog.Calls.TYPE + "=? AND " + CallLog.Calls.DATE + ">=? AND " + CallLog.Calls.NUMBER + " LIKE ?";
        String[] values = { String.valueOf(CallLog.Calls.OUTGOING_TYPE), String.valueOf(since - 5000), "%" + phone };
        try (Cursor row = c.getContentResolver().query(CallLog.Calls.CONTENT_URI, columns, which, values, CallLog.Calls.DATE + " ASC")) {
            if (row == null || !row.moveToFirst()) return null;
            long start = row.getLong(0);
            long talked = Math.max(0, row.getLong(1));
            long written = row.getLong(2);
            // The list keeps the start and the talk time, not the ringing. It is written when the call
            // ends, so that moment is the end, unless something changed the row much later.
            long least = start + talked * 1000;
            long end = written >= least && written <= least + 90 * 1000 ? written : least;
            return new long[] { talked, Math.min(end, System.currentTimeMillis()) };
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** Sends what is ready. True when nothing is left to send. Not for the main thread. */
    static boolean sendAll(Context c) {
        synchronized (LOCK) {
            boolean empty = true;
            for (Map.Entry<String, ?> one : store(c).getAll().entrySet()) {
                String[] parts = String.valueOf(one.getValue()).split(":");
                long since = Long.parseLong(parts[1]);
                if (System.currentTimeMillis() - since > KEEP_MS) { drop(c, one.getKey()); continue; }
                long[] call = ended(c, parts[0], since);
                if (call != null && send(one.getKey(), parts[0], call)) drop(c, one.getKey());
                else empty = false;
            }
            return empty;
        }
    }

    /** True when the CRM has it, or will never take it. */
    private static boolean send(String ref, String phone, long[] call) {
        HttpURLConnection to = null;
        try {
            JSONObject body = new JSONObject()
                    .put("ref", ref)
                    .put("phone", phone)
                    .put("seconds", call[0])
                    .put("endedAgo", Math.max(0, (System.currentTimeMillis() - call[1]) / 1000));
            to = (HttpURLConnection) new URL(ADDRESS).openConnection();
            to.setRequestMethod("POST");
            to.setConnectTimeout(15000);
            to.setReadTimeout(20000);
            to.setDoOutput(true);
            to.setRequestProperty("Content-Type", "application/json");
            try (OutputStream out = to.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            int answer = to.getResponseCode();
            // 404: the CRM has not saved this call yet (it lost the network too). 429 and 5xx: busy.
            return answer < 300 || answer == 400;
        } catch (java.io.IOException | JSONException e) {
            return false;
        } finally {
            if (to != null) to.disconnect();
        }
    }
}
