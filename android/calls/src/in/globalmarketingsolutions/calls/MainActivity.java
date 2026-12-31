package in.globalmarketingsolutions.calls;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/** Shows the number the CRM sent, calls it when the person presses Call, and goes back to the CRM after it. */
public class MainActivity extends Activity {
    private static final String CRM = "https://crm.globalmarketingsolutions.in/";
    private static final int ASK = 7;

    private final Handler main = new Handler(Looper.getMainLooper());
    private String phone = "";
    private String ref = "";
    private long calledAt; // 0 until Call is pressed
    private boolean leaving;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (saved != null) {
            phone = saved.getString("phone", "");
            ref = saved.getString("ref", "");
            calledAt = saved.getLong("calledAt");
        } else {
            take(getIntent());
        }
        draw();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        take(intent);
        draw();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putString("phone", phone);
        out.putString("ref", ref);
        out.putLong("calledAt", calledAt);
    }

    /** Anything that is not a 10-digit number with the CRM's code is ignored. */
    private void take(Intent intent) {
        phone = "";
        ref = "";
        calledAt = 0;
        leaving = false;
        Uri link = intent == null ? null : intent.getData();
        // Opening the app again from the recent list repeats the old link.
        boolean old = intent != null && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (link == null || old || !link.isHierarchical()) return;
        String number = link.getQueryParameter("phone");
        String code = link.getQueryParameter("ref");
        if (number != null && number.matches("[1-9][0-9]{9}") && code != null && code.matches("[a-f0-9]{32}")) {
            phone = number;
            ref = code;
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        draw();
        main.removeCallbacks(look);
        if (calledAt > 0) main.postDelayed(look, 1000);
    }

    @Override
    protected void onPause() {
        super.onPause();
        main.removeCallbacks(look);
    }

    /** The phone writes the call in its list when the call ends. */
    private final Runnable look = new Runnable() {
        @Override
        public void run() {
            if (calledAt == 0 || leaving) return;
            if (Reports.ended(MainActivity.this, phone, calledAt) == null) {
                main.postDelayed(this, 1500);
                return;
            }
            leaving = true;
            new Thread(() -> Reports.sendAll(getApplicationContext())).start();
            finishAndRemoveTask(); // the CRM is right behind
        }
    };

    private boolean has(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private void call() {
        List<String> need = new ArrayList<>();
        if (!has(Manifest.permission.CALL_PHONE)) need.add(Manifest.permission.CALL_PHONE);
        if (!has(Manifest.permission.READ_CALL_LOG)) need.add(Manifest.permission.READ_CALL_LOG);
        if (need.isEmpty()) place();
        else requestPermissions(need.toArray(new String[0]), ASK);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == ASK && results.length > 0 && !phone.isEmpty()) place();
        else draw();
    }

    private void place() {
        if (calledAt > 0) return;
        // Without the permission the phone's own call screen opens, and the person presses Call there.
        String how = has(Manifest.permission.CALL_PHONE) ? Intent.ACTION_CALL : Intent.ACTION_DIAL;
        calledAt = System.currentTimeMillis();
        Reports.add(this, ref, phone);
        try {
            startActivity(new Intent(how, Uri.parse("tel:+91" + phone)));
            // Some phones show the call as a small window, and this screen is never left.
            main.removeCallbacks(look);
            main.postDelayed(look, 3000);
        } catch (ActivityNotFoundException | SecurityException e) {
            Reports.drop(this, ref);
            calledAt = 0;
        }
        draw();
    }

    // ── The screen ──────────────────────────────────────────────────────────
    private int dp(int n) {
        return Math.round(n * getResources().getDisplayMetrics().density);
    }

    private TextView text(LinearLayout box, String words, int size, int color) {
        TextView t = new TextView(this);
        t.setText(words);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        t.setPadding(0, dp(6), 0, dp(6));
        box.addView(t);
        return t;
    }

    private void button(LinearLayout box, String words, int back, int color, View.OnClickListener press) {
        Button b = new Button(this);
        b.setText(words);
        b.setAllCaps(false);
        b.setTextSize(18);
        b.setTextColor(color);
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(back);
        shape.setCornerRadius(dp(14));
        b.setBackground(shape);
        b.setOnClickListener(press);
        LinearLayout.LayoutParams at = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(56));
        at.topMargin = dp(12);
        box.addView(b, at);
    }

    private void draw() {
        int ink = Color.rgb(30, 27, 75);
        int grey = Color.rgb(75, 85, 99);
        int green = Color.rgb(22, 128, 74);
        int pale = Color.rgb(238, 240, 250);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(24), dp(32), dp(24), dp(32));

        if (phone.isEmpty()) {
            text(box, "GMS Calls", 26, ink);
            text(box, "Start a call from the CRM. This app calls the number and tells the CRM how long you talked.", 17, grey);
            text(box, "It looks up only the calls you start from the CRM. Your other calls are never sent.", 15, grey);
            button(box, "Open the CRM", ink, Color.WHITE, v -> open(new Intent(Intent.ACTION_VIEW, Uri.parse(CRM))));
        } else if (calledAt == 0) {
            text(box, "Call this number?", 17, grey);
            text(box, phone.substring(0, 5) + " " + phone.substring(5), 32, ink);
            button(box, "Call", green, Color.WHITE, v -> call());
            button(box, "Cancel", pale, ink, v -> finishAndRemoveTask());
        } else {
            text(box, phone.substring(0, 5) + " " + phone.substring(5), 28, ink);
            text(box, Reports.mayRead(this) ? "When the call ends, you go back to the CRM." : "The call cannot be timed until you allow Call logs for this app.", 17, grey);
            button(box, "Back to the CRM", ink, Color.WHITE, v -> finishAndRemoveTask());
        }
        if (!Reports.mayRead(this) && (phone.isEmpty() || calledAt > 0)) {
            button(box, "Allow Call logs", pale, ink, v -> open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null))));
        }

        ScrollView page = new ScrollView(this);
        page.setFillViewport(true);
        page.setBackgroundColor(Color.WHITE);
        page.addView(box);
        setContentView(page);
    }

    private void open(Intent intent) {
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            draw();
        }
    }
}
