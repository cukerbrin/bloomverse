package org.bloomverse.widget;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.CookieHandler;
import java.net.Proxy;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONException;
import org.json.JSONObject;

final class LinkHttp {
    enum Action {
        CLAIM("claim"), REFRESH("refresh"), UNLINK("unlink");

        final String name;
        Action(String name) { this.name = name; }
    }

    enum Outcome { OK, INVALID, UNAVAILABLE }
    record Result(Outcome outcome, LinkStore.Link link) {
        static Result invalid() { return new Result(Outcome.INVALID, null); }
        static Result unavailable() { return new Result(Outcome.UNAVAILABLE, null); }
    }

    static Result exchange(URI origin, Action action, String secret) {
        if (origin == null || LinkRules.storedOrigin(origin.toString()) == null
                || !LinkRules.secret(secret) || CookieHandler.getDefault() != null) {
            return Result.unavailable();
        }
        HttpsURLConnection connection = null;
        try {
            connection = (HttpsURLConnection) origin.resolve("/api/beta/widget")
                .toURL().openConnection(Proxy.NO_PROXY);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(6_000);
            connection.setReadTimeout(6_000);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("Accept", "application/json");
            JSONObject body = new JSONObject().put("action", action.name);
            if (action == Action.CLAIM) {
                body.put("code", secret);
            } else {
                connection.setRequestProperty("Authorization", "Bearer " + secret);
            }
            byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
            connection.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream output = connection.getOutputStream()) {
                output.write(bytes);
            }
            int status = connection.getResponseCode();
            if (status == 401 || status == 403 || status == 404 || status == 410) {
                return Result.invalid();
            }
            if (status < 200 || status >= 300) return Result.unavailable();

            JSONObject response;
            try (InputStream input = connection.getInputStream()) {
                response = read(input);
            }
            if (action == Action.UNLINK) {
                return Boolean.TRUE.equals(response.opt("ok")) ? new Result(Outcome.OK, null)
                    : Result.unavailable();
            }

            String plantId = response.optString("plantId", "");
            String avatar = response.optString("avatar", "");
            String personality = response.optString("personality", "");
            String token = action == Action.CLAIM ? response.optString("accessToken", "") : secret;
            if (!Integer.valueOf(1).equals(response.opt("version"))
                    || !LinkRules.projection(plantId, avatar, personality)
                    || !LinkRules.secret(token)) {
                return Result.unavailable();
            }
            return new Result(Outcome.OK, new LinkStore.Link(
                origin, plantId, avatar, personality, token, System.currentTimeMillis()));
        } catch (IOException | JSONException | IllegalArgumentException | SecurityException failure) {
            return Result.unavailable();
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static JSONObject read(InputStream input) throws IOException, JSONException {
        ByteArrayOutputStream json = new ByteArrayOutputStream();
        byte[] buffer = new byte[1024];
        int count;
        while ((count = input.read(buffer)) != -1) {
            if (json.size() + count > 8_192) throw new IOException();
            json.write(buffer, 0, count);
        }
        return new JSONObject(new String(json.toByteArray(), StandardCharsets.UTF_8));
    }

    private LinkHttp() {}
}
