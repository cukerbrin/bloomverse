package org.bloomverse.widget;

import android.content.Context;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class Catalog {
    record Plant(String id, String name, String species, List<String> lines) {}

    private static List<Plant> plants;
    private static String loadedLanguage;

    static List<Plant> load(Context context) {
        String language = context.getResources().getConfiguration().getLocales().get(0).getLanguage();
        String locale = "ru".equals(language) ? "ru" : "en";
        if (plants != null && locale.equals(loadedLanguage)) {
            return plants;
        }

        List<Plant> catalog = new ArrayList<>();
        try (InputStream stream = context.getAssets().open("catalog.json")) {
            ByteArrayOutputStream contents = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            int read;
            while ((read = stream.read(buffer)) != -1) {
                contents.write(buffer, 0, read);
            }
            JSONObject data = new JSONObject(new String(contents.toByteArray(), StandardCharsets.UTF_8));
            if (data.getInt("version") != 1) {
                throw new JSONException("Unsupported catalog version");
            }
            JSONArray characters = data.getJSONArray("characters");
            for (int i = 0; i < characters.length(); i++) {
                JSONObject character = characters.getJSONObject(i);
                JSONArray lines = character.getJSONArray("lines");
                List<String> localizedLines = new ArrayList<>();
                for (int j = 0; j < lines.length(); j++) {
                    localizedLines.add(lines.getJSONObject(j).getString(locale));
                }
                catalog.add(new Plant(character.getString("id"),
                    character.getJSONObject("name").getString(locale),
                    character.getJSONObject("species").getString(locale), localizedLines));
            }
        } catch (IOException | JSONException exception) {
            Log.e("BloomverseWidget", "Unable to read offline catalog", exception);
            catalog.clear();
        }
        loadedLanguage = locale;
        plants = catalog;
        return plants;
    }

    static Plant find(Context context, String id) {
        for (Plant plant : load(context)) {
            if (plant.id().equals(id)) {
                return plant;
            }
        }
        return null;
    }
}
