package org.bloomverse.widget;

import java.net.URI;
import java.util.Locale;

import java.util.regex.Pattern;

final class LinkRules {
    static final long MAX_AGE_MS = 7L * 24 * Hourly.HOUR;
    private static final Pattern SECRET = Pattern.compile("[a-f0-9]{64}");
    private static final Pattern PLANT = Pattern.compile(
        "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}");
    private static final Pattern PERSONALITY = Pattern.compile("[a-z][a-z0-9_-]{0,63}");


    static final class Invitation {
        final URI origin;
        final String code;

        private Invitation(URI origin, String code) {
            this.origin = origin;
            this.code = code;
        }
    }

    static Invitation parse(String text) {
        if (text == null || text.length() > 512) return null;
        try {
            URI uri = URI.create(text.trim());
            URI origin = originOf(uri);
            String fragment = uri.getRawFragment();
            if (origin == null || !"/online/garden".equals(uri.getRawPath())
                    || fragment == null || !fragment.startsWith("widget=")
                    || !secret(fragment.substring("widget=".length()))) {
                return null;
            }
            return new Invitation(origin, fragment.substring("widget=".length()));
        } catch (IllegalArgumentException invalid) {
            return null;
        }
    }

    static URI storedOrigin(String text) {
        try {
            URI uri = URI.create(text);
            URI origin = originOf(uri);
            return origin != null && origin.equals(uri) ? origin : null;
        } catch (IllegalArgumentException invalid) {
            return null;
        }
    }

    private static URI originOf(URI uri) {
        String host = uri.getHost();
        int port = uri.getPort();
        if (!"https".equals(uri.getScheme()) || host == null || host.endsWith(".")
                || uri.getRawUserInfo() != null || uri.getRawQuery() != null
                || port == 0 || port > 65_535) {
            return null;
        }
        String authority = host.toLowerCase(Locale.ROOT) + (port == -1 ? "" : ":" + port);
        if (!authority.equalsIgnoreCase(uri.getRawAuthority())) return null;
        return URI.create("https://" + authority);
    }

    static boolean secret(String value) {
        return value != null && SECRET.matcher(value).matches();
    }

    static boolean projection(String plant, String avatar, String personality) {
        return plant != null && PLANT.matcher(plant).matches()
            && avatar != null && switch (avatar) { case "fred", "bella", "spike", "monti", "sana", "ivy", "zizi", "lily", "arlo", "curly", "gera" -> true; default -> false; }
            && personality != null && PERSONALITY.matcher(personality).matches();
    }

    static boolean fresh(long checkedAt, long now) {
        return checkedAt > 0 && now >= checkedAt && now - checkedAt < MAX_AGE_MS;
    }

    static URI profile(URI origin, String plantId) {
        return origin.resolve("/online/profile/" + plantId);
    }

    private LinkRules() {}
}
