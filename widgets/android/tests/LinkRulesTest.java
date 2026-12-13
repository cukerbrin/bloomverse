package org.bloomverse.widget;

public final class LinkRulesTest {
    public static void main(String[] args) {
        String code = "a7".repeat(32);
        String suffix = "/online/garden#widget=" + code;
        LinkRules.Invitation link = LinkRules.parse(" https://WIDGETS.example.test:8443" + suffix + " ");
        require(link != null);
        require("https://widgets.example.test:8443".equals(link.origin.toString()));
        require(code.equals(link.code));
        for (String invalid : new String[] {
            "http://widgets.example.test" + suffix,
            "https://account@widgets.example.test" + suffix,
            "https://widgets.example.test:65536" + suffix,
            "https://widgets.example.test." + suffix,
            "https://widgets.example.test/other" + suffix,
            "https://widgets.example.test/online/%67arden#widget=" + code,
            "https://widgets.example.test/online/garden?copy=1#widget=" + code,
            "https://widgets.example.test/online/garden?#widget=" + code,
            "https://widgets.example.test/online/garden#widget=" + code + "&other=1",
            "https://widgets.example.test/online/garden#widget=" + code.toUpperCase(java.util.Locale.ROOT),
            "https://widgets.example.test/online/garden#widget=" + code.substring(1),
            "https://widgets.example.test/online/garden#widget=%61" + code.substring(1),
            "https://widgets.example.test/online/garden",
        }) {
            require(LinkRules.parse(invalid) == null);
        }

        String plant = "61408ffd-0df7-4288-9874-d1de78181668";
        for (String avatar : new String[] {
            "fred", "bella", "spike", "monti", "sana", "ivy", "zizi", "lily", "arlo", "curly", "gera"
        }) {
            require(LinkRules.projection(plant, avatar, "native"));
        }
        require(!LinkRules.projection(plant, "unknown", "native"));
        require(!LinkRules.projection(plant, "unknown", "native"));
        require(!LinkRules.projection(plant, "monti", "bad/email@example.test"));
        require(!LinkRules.projection("../online/garden", "monti", "native"));
        require(("https://widgets.example.test:8443/online/profile/" + plant)
            .equals(LinkRules.profile(link.origin, plant).toString()));
        require(LinkRules.storedOrigin("https://widgets.example.test") != null);
        require(LinkRules.storedOrigin("https://widgets.example.test/path") == null);
        require(LinkRules.storedOrigin("https://widgets.example.test#widget=" + code) == null);
        long checked = 42_000_000L;
        require(LinkRules.fresh(checked, checked));
        require(LinkRules.fresh(checked, checked + LinkRules.MAX_AGE_MS - 1));
        require(!LinkRules.fresh(checked, checked + LinkRules.MAX_AGE_MS));
        require(!LinkRules.fresh(checked, checked - 1));
        require(!LinkRules.fresh(0, checked));
        System.out.println("29 Android widget link assertions passed");
    }

    private static void require(boolean expected) {
        if (!expected) throw new AssertionError("Link rule expectation failed");
    }
}
