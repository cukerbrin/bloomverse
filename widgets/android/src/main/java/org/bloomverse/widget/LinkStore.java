package org.bloomverse.widget;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONException;
import org.json.JSONObject;

final class LinkStore {
    private static final String ALIAS = "bloomverse_widget_link_v1";
    private static final int IV_BYTES = 12;
    private static final String TRANSFORM = "AES/GCM/NoPadding";

    static final class Link {
        final URI origin;
        final String plantId;
        final String avatar;
        final String personality;
        final String token;
        final long checkedAt;

        Link(URI origin, String plantId, String avatar, String personality, String token, long checkedAt) {
            this.origin = origin;
            this.plantId = plantId;
            this.avatar = avatar;
            this.personality = personality;
            this.token = token;
            this.checkedAt = checkedAt;
        }

        boolean fresh(long now) {
            return LinkRules.fresh(checkedAt, now);
        }
    }

    // Missing preference means demo mode. An empty envelope represents a revoked
    // or forgotten binding until the owner explicitly chooses demo or reconnects.
    static boolean usesLink(Context context, int id) {
        return prefs(context).contains(key(id));
    }

    static Link load(Context context, int id) {
        String encoded = prefs(context).getString(key(id), "");
        if (encoded.isEmpty()) return null;
        try {
            byte[] encrypted = Base64.decode(encoded, Base64.NO_WRAP);
            if (encrypted.length <= IV_BYTES) return null;
            SecretKey key = secretKey(false);
            if (key == null) return null;
            Cipher cipher = Cipher.getInstance(TRANSFORM);
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, encrypted, 0, IV_BYTES));
            cipher.updateAAD(aad(id));
            byte[] plain = cipher.doFinal(encrypted, IV_BYTES, encrypted.length - IV_BYTES);
            JSONObject data = new JSONObject(new String(plain, StandardCharsets.UTF_8));
            URI origin = LinkRules.storedOrigin(data.getString("origin"));
            String plant = data.getString("plant");
            String avatar = data.getString("avatar");
            String personality = data.getString("personality");
            String token = data.getString("token");
            long checkedAt = data.getLong("checkedAt");
            boolean validProjection = checkedAt == 0
                ? plant.isEmpty() && avatar.isEmpty() && personality.isEmpty()
                : checkedAt > 0 && LinkRules.projection(plant, avatar, personality);
            if (data.getInt("version") != 1 || origin == null
                    || !validProjection || !LinkRules.secret(token)) {
                return null;
            }
            return new Link(origin, plant, avatar, personality, token, checkedAt);
        } catch (GeneralSecurityException | IOException | JSONException | IllegalArgumentException failure) {
            return null;
        }
    }

    static boolean canRender(Context context, int id, Link link, long now) {
        if (link == null || link.checkedAt == 0 || prefs(context).getBoolean(expiredKey(id), false)) return false;
        if (link.fresh(now)) return true;
        Link expired = new Link(link.origin, "", "", "", link.token, 0);
        if (!store(context, id, expired)) {
            // Failed to replace the encrypted cache. Keep the widget neutral.
            prefs(context).edit().putBoolean(expiredKey(id), true).commit();
        }
        return false;
    }

    static boolean store(Context context, int id, Link link) {
        try {
            JSONObject data = new JSONObject().put("version", 1)
                .put("origin", link.origin.toString()).put("plant", link.plantId)
                .put("avatar", link.avatar).put("personality", link.personality)
                .put("token", link.token).put("checkedAt", link.checkedAt);
            Cipher cipher = Cipher.getInstance(TRANSFORM);
            cipher.init(Cipher.ENCRYPT_MODE, secretKey(true));
            cipher.updateAAD(aad(id));
            byte[] ciphertext = cipher.doFinal(data.toString().getBytes(StandardCharsets.UTF_8));
            byte[] iv = cipher.getIV();
            if (iv.length != IV_BYTES) return false;
            byte[] envelope = Arrays.copyOf(iv, iv.length + ciphertext.length);
            System.arraycopy(ciphertext, 0, envelope, iv.length, ciphertext.length);
            return prefs(context).edit()
                .putString(key(id), Base64.encodeToString(envelope, Base64.NO_WRAP))
                .remove(expiredKey(id)).commit();
        } catch (GeneralSecurityException | IOException | JSONException failure) {
            return false;
        }
    }

    static void invalidate(Context context, int id) {
        prefs(context).edit().putString(key(id), "").remove(expiredKey(id)).commit();
    }

    static void delete(Context context, int id) {
        prefs(context).edit().remove(key(id)).remove(expiredKey(id)).commit();
    }

    private static byte[] aad(int id) {
        return ("bloomverse-widget-v1:" + id).getBytes(StandardCharsets.UTF_8);
    }

    private static String expiredKey(int id) {
        return "expired." + id;
    }

    private static String key(int id) {
        return "widget." + id;
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("widget_link", Context.MODE_PRIVATE);
    }

    private static SecretKey secretKey(boolean create) throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey existing = (SecretKey) store.getKey(ALIAS, null);
        if (existing != null || !create) return existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build());
        return generator.generateKey();
    }

    private LinkStore() {}
}
