const fs = require('fs');
const path = require('path');
const ConfigManager = require('./config-manager');
const { parseProxyString, formatProxyToStr, ProxyManager } = require('./proxy-manager');
const { getWeightedOs, generateBezierPath, isValidContentLink } = require('./automation');

const testFilename = "test_config.json";

function assert(condition, message) {
    if (!condition) {
        throw new Error(message || "Assertion Failed");
    }
}

function assertEquals(actual, expected, message) {
    if (actual !== expected) {
        throw new Error(`${message || "Assertion Failed"}: Expected "${expected}" (type: ${typeof expected}), got "${actual}" (type: ${typeof actual})`);
    }
}

function assertIsNotNone(value, message) {
    if (value === null || value === undefined) {
        throw new Error(message || "Assertion Failed: Value is null or undefined");
    }
}

function assertIsNone(value, message) {
    if (value !== null && value !== undefined) {
        throw new Error(message || `Assertion Failed: Expected null/undefined, got "${value}"`);
    }
}

function assertGreater(val1, val2, message) {
    if (val1 <= val2) {
        throw new Error(message || `Assertion Failed: Expected ${val1} > ${val2}`);
    }
}

const tests = {
    testConfigManagerSaveAndLoad() {
        if (fs.existsSync(testFilename)) {
            fs.unlinkSync(testFilename);
        }

        const cm = new ConfigManager(testFilename);
        assertEquals(cm.get("adspower_url"), "http://127.0.0.1:50325", "Default Adspower URL load mismatch");
        assertEquals(cm.get("page1_stay_min"), 30, "Default page1_stay_min mismatch");
        assertEquals(cm.get("page1_stay_max"), 40, "Default page1_stay_max mismatch");
        assertEquals(cm.get("page2_stay_min"), 40, "Default page2_stay_min mismatch");
        assertEquals(cm.get("page2_stay_max"), 55, "Default page2_stay_max mismatch");
        assertEquals(cm.get("power_zone"), false, "Default power_zone mismatch");
        assertEquals(cm.get("advertiser_flow"), false, "Default advertiser_flow mismatch");
        assertEquals(cm.get("floating_button"), false, "Default floating_button mismatch");
        
        cm.set("adspower_url", "http://127.0.0.1:9999");
        cm.set("page1_stay_min", 45);
        cm.set("page1_stay_max", 60);
        cm.set("page2_stay_min", 60);
        cm.set("page2_stay_max", 90);
        cm.set("power_zone", true);
        cm.set("advertiser_flow", true);
        cm.set("floating_button", true);
        
        const cm2 = new ConfigManager(testFilename);
        assertEquals(cm2.get("adspower_url"), "http://127.0.0.1:9999", "Saved Adspower URL load mismatch");
        assertEquals(cm2.get("page1_stay_min"), 45, "Saved page1_stay_min mismatch");
        assertEquals(cm2.get("page1_stay_max"), 60, "Saved page1_stay_max mismatch");
        assertEquals(cm2.get("page2_stay_min"), 60, "Saved page2_stay_min mismatch");
        assertEquals(cm2.get("page2_stay_max"), 90, "Saved page2_stay_max mismatch");
        assertEquals(cm2.get("power_zone"), true, "Saved power_zone mismatch");
        assertEquals(cm2.get("advertiser_flow"), true, "Saved advertiser_flow mismatch");
        assertEquals(cm2.get("floating_button"), true, "Saved floating_button mismatch");

        if (fs.existsSync(testFilename)) {
            fs.unlinkSync(testFilename);
        }
    },

    testProxyParser() {
        // IP:Port
        const p1 = parseProxyString("127.0.0.1:8080");
        assertIsNotNone(p1, "p1 should not be null");
        assertEquals(p1.host, "127.0.0.1", "p1 host mismatch");
        assertEquals(p1.port, "8080", "p1 port mismatch");

        // IP:Port:User:Pass
        const p2 = parseProxyString("192.168.1.100:9999:admin:secret");
        assertIsNotNone(p2, "p2 should not be null");
        assertEquals(p2.host, "192.168.1.100", "p2 host mismatch");
        assertEquals(p2.port, "9999", "p2 port mismatch");
        assertEquals(p2.user, "admin", "p2 user mismatch");
        assertEquals(p2.password, "secret", "p2 password mismatch");

        // User:Pass:IP:Port
        const p3 = parseProxyString("user:pass:10.0.0.1:1234");
        assertIsNotNone(p3, "p3 should not be null");
        assertEquals(p3.host, "10.0.0.1", "p3 host mismatch");
        assertEquals(p3.port, "1234", "p3 port mismatch");
        assertEquals(p3.user, "user", "p3 user mismatch");
        assertEquals(p3.password, "pass", "p3 password mismatch");

        // User:Pass@IP:Port
        const p4 = parseProxyString("user:pass@172.16.0.1:5678");
        assertIsNotNone(p4, "p4 should not be null");
        assertEquals(p4.host, "172.16.0.1", "p4 host mismatch");
        assertEquals(p4.port, "5678", "p4 port mismatch");
        assertEquals(p4.user, "user", "p4 user mismatch");
        assertEquals(p4.password, "pass", "p4 password mismatch");

        // SOCKS5 scheme
        const p5 = parseProxyString("socks5://127.0.0.1:1080");
        assertIsNotNone(p5, "p5 should not be null");
        assertEquals(p5.host, "127.0.0.1", "p5 host mismatch");
        assertEquals(p5.port, "1080", "p5 port mismatch");
        assertEquals(p5.type, "socks5", "p5 type mismatch");
        assertEquals(formatProxyToStr(p5), "socks5://127.0.0.1:1080", "p5 format mismatch");

        // SOCKS5 with authentication
        const p6 = parseProxyString("socks5://192.168.1.100:9999:admin:secret");
        assertIsNotNone(p6, "p6 should not be null");
        assertEquals(p6.host, "192.168.1.100", "p6 host mismatch");
        assertEquals(p6.port, "9999", "p6 port mismatch");
        assertEquals(p6.user, "admin", "p6 user mismatch");
        assertEquals(p6.password, "secret", "p6 password mismatch");
        assertEquals(p6.type, "socks5", "p6 type mismatch");
        assertEquals(formatProxyToStr(p6), "socks5://192.168.1.100:9999:admin:secret", "p6 format mismatch");

        // HTTP with scheme
        const p7 = parseProxyString("http://127.0.0.1:8080");
        assertIsNotNone(p7, "p7 should not be null");
        assertEquals(p7.host, "127.0.0.1", "p7 host mismatch");
        assertEquals(p7.port, "8080", "p7 port mismatch");
        assertEquals(p7.type, "http", "p7 type mismatch");
        assertEquals(formatProxyToStr(p7), "127.0.0.1:8080", "p7 format mismatch (http should not have prefix)");
    },

    testProxyManagerRotation() {
        const pm = new ProxyManager();
        pm.setProxies([
            "127.0.0.1:8080",
            "127.0.0.1:8081:user:pass"
        ]);

        const p1 = pm.getNextFreshProxy();
        assertIsNotNone(p1, "p1 should not be null");
        assertEquals(p1.port, "8080", "p1 rotation index 0 mismatch");

        const p2 = pm.getNextFreshProxy();
        assertIsNotNone(p2, "p2 should not be null");
        assertEquals(p2.port, "8081", "p2 rotation index 1 mismatch");

        const p3 = pm.getNextFreshProxy();
        assertIsNone(p3, "p3 should be null since list is exhausted");
    },

    testWeightedOSDistribution() {
        const weights = {
            "Windows": 60,
            "Android": 20,
            "iOS": 10,
            "macOS": 10
        };

        const results = { "Windows": 0, "Android": 0, "iOS": 0, "macOS": 0 };
        for (let i = 0; i < 1000; i++) {
            const selected = getWeightedOs(weights);
            results[selected]++;
        }

        // Ensure all OS keys are chosen
        for (const key in weights) {
            assertGreater(results[key], 0, `OS "${key}" was never chosen in 1000 trials`);
        }

        // Windows should be most frequently chosen
        assertGreater(results["Windows"], results["Android"], "Windows count should exceed Android");
        assertGreater(results["Android"], results["iOS"], "Android count should exceed iOS");
    },

    testBezierPathGeneration() {
        const start = [100, 100];
        const end = [500, 500];
        const steps = 40;

        const path = generateBezierPath(start, end, steps);
        assertEquals(path.length, steps + 1, "Path length does not match steps + 1");
        assertEquals(path[0][0], start[0], "Start X mismatch");
        assertEquals(path[0][1], start[1], "Start Y mismatch");
        assertEquals(path[path.length - 1][0], end[0], "End X mismatch");
        assertEquals(path[path.length - 1][1], end[1], "End Y mismatch");

        for (const pt of path) {
            assertEquals(pt.length, 2, "Point coordinate length should be 2");
            assert(Number.isInteger(pt[0]), "Point X coordinate should be an integer");
            assert(Number.isInteger(pt[1]), "Point Y coordinate should be an integer");
        }
    },

    testIsValidContentLink() {
        const currUrl = "https://example.com/blog";

        // Valid cases
        assert(isValidContentLink("/about", "About Us", currUrl), "Relative link failed validation");
        assert(isValidContentLink("https://example.com/news/123", "News", currUrl), "Absolute same-domain link failed validation");
        assert(isValidContentLink("https://sub.example.com/item", "Subdomain link", currUrl), "Subdomain link failed validation");
        assert(isValidContentLink("relative/path", "Good Page", currUrl), "Relative subpath link failed validation");

        // Excluded protocols/anchors
        assert(!isValidContentLink("#top", "Go to top", currUrl), "Anchor link should be rejected");
        assert(!isValidContentLink("javascript:alert(1)", "Click me", currUrl), "javascript: link should be rejected");
        assert(!isValidContentLink("mailto:test@example.com", "Email", currUrl), "mailto: link should be rejected");

        // Blacklisted keywords
        assert(!isValidContentLink("/privacy-policy", "Click here", currUrl), "Privacy keyword in href should be rejected");
        assert(!isValidContentLink("/terms-and-conditions", "Terms", currUrl), "Terms keyword in href should be rejected");
        assert(!isValidContentLink("/some-page", "Privacy Policy", currUrl), "Privacy keyword in text should be rejected");
        assert(!isValidContentLink("/logout-session", "Exit", currUrl), "Logout keyword in href should be rejected");

        // Domain mismatch
        assert(!isValidContentLink("https://google.com/search", "Search Google", currUrl), "External domain should be rejected");
    }
};

let passed = 0;
let failed = 0;

console.log("🏃 Running Advanced Doctor JS Unit Tests...\n");

for (const [name, fn] of Object.entries(tests)) {
    try {
        fn();
        console.log(`✅ Passed: ${name}`);
        passed++;
    } catch (e) {
        console.error(`❌ Failed: ${name}`);
        console.error(`   -> ${e.message}\n`);
        failed++;
    }
}

console.log(`\nTest results: ${passed} passed, ${failed} failed.`);

if (failed > 0) {
    process.exit(1);
} else {
    process.exit(0);
}
