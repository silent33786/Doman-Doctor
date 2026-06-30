const fs = require('fs');
const path = require('path');

class ConfigManager {
    static DEFAULT_CONFIG = {
        "adspower_url": "http://127.0.0.1:50325",
        "adspower_key": "",
        "kameleo_url": "http://localhost:5050",
        "kameleo_key": "",
        
        "proxy_manual_text": "",
        "proxy_api_key": "",
        "proxy_api_country": "US",
        "proxy_api_count": 5,
        "proxy_api_rotation": false,
        "proxy_api_ttl": 12,
        "proxy_api_ttl_unit": "hours",
        "proxy_api_format": "1",
        
        "page1_stay_min": 30,
        "page1_stay_max": 40,
        "page2_stay_min": 40,
        "page2_stay_max": 55,
        "power_zone": false,
        "advertiser_flow": false,
        "floating_button": false,
        
        "profile_run_limit": 10,
        "ua_weights": {
            "Windows": 50,
            "Android": 20,
            "iOS": 15,
            "macOS": 15
        },
        
        "campaigns": [
            {"landing_url": "https://example.com/landing1", "target_url": "https://target1.com"},
            {"landing_url": "https://example.com/landing2", "target_url": "https://target2.com"}
        ],
        
        "ua_mode": "preset",  // "preset" or "custom"
        "ua_preset_os": "Windows",
        "ua_custom_os": "Windows",
        "ua_custom_list": "",
        "active_engine": "AdsPower"
    };

    constructor(filename = "config.json") {
        this.filename = path.isAbsolute(filename) ? filename : path.join(process.cwd(), filename);
        this.config = { ...ConfigManager.DEFAULT_CONFIG };
        this.load();
    }

    load() {
        /** Loads configuration from file. If it doesn't exist, writes defaults. */
        if (fs.existsSync(this.filename)) {
            try {
                const data = fs.readFileSync(this.filename, 'utf-8');
                const loadedData = JSON.parse(data);
                
                // Merge loaded data with defaults to ensure all keys are present
                for (const key in ConfigManager.DEFAULT_CONFIG) {
                    if (!(key in loadedData)) {
                        loadedData[key] = ConfigManager.DEFAULT_CONFIG[key];
                    }
                }
                this.config = loadedData;
                console.log(`Configuration loaded from ${this.filename}`);
            } catch (e) {
                console.error(`Error loading configuration: ${e}`);
                this.config = { ...ConfigManager.DEFAULT_CONFIG };
            }
        } else {
            this.save();
        }
    }

    save() {
        /** Saves current configuration to file. */
        try {
            fs.writeFileSync(this.filename, JSON.stringify(this.config, null, 4), 'utf-8');
            console.log(`Configuration saved to ${this.filename}`);
        } catch (e) {
            console.error(`Error saving configuration: ${e}`);
        }
    }

    get(key, defaultValue = null) {
        return key in this.config ? this.config[key] : defaultValue;
    }

    set(key, value) {
        this.config[key] = value;
        this.save();
    }
}

module.exports = ConfigManager;
