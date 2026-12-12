package org.bloomverse.widget;

import android.content.Context;
import android.content.SharedPreferences;

record WidgetState(String plant, boolean phrases, long anchor, long lastPeriod, long revision) {
    private static final int SCHEMA = 1;

    static WidgetState load(Context context, int id) {
        SharedPreferences prefs = preferences(context);
        String key = key(id);
        if (prefs.getInt(key + "schema", 0) != SCHEMA) {
            return null;
        }
        return new WidgetState(prefs.getString(key + "plant", "fred"),
            prefs.getBoolean(key + "phrases", true), prefs.getLong(key + "anchor", 0),
            prefs.getLong(key + "period", 0), prefs.getLong(key + "revision", 0));
    }

    static WidgetState configure(Context context, int id, String plant, boolean phrases, long now) {
        WidgetState previous = load(context, id);
        boolean restart = previous == null || !previous.plant.equals(plant)
            || (!previous.phrases && phrases);
        long revision = previous == null ? 1 : previous.revision + 1;
        return restart ? new WidgetState(plant, phrases, now, 0, revision)
            : new WidgetState(plant, phrases, previous.anchor, previous.lastPeriod, revision);
    }

    void save(Context context, int id) {
        String key = key(id);
        preferences(context).edit().putInt(key + "schema", SCHEMA)
            .putString(key + "plant", plant).putBoolean(key + "phrases", phrases)
            .putLong(key + "anchor", anchor).putLong(key + "period", lastPeriod)
            .putLong(key + "revision", revision).apply();
    }

    WidgetState at(long period) {
        return new WidgetState(plant, phrases, anchor, period, revision);
    }

    static void delete(Context context, int id) {
        String key = key(id);
        preferences(context).edit().remove(key + "schema").remove(key + "plant")
            .remove(key + "phrases").remove(key + "anchor").remove(key + "period")
            .remove(key + "revision").apply();
    }

    private static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("widgets", Context.MODE_PRIVATE);
    }

    private static String key(int id) {
        return id + ".";
    }
}
