class HTTPClient {
    /** A minimal, robust HTTP client using global fetch for JSON APIs. */
    static async request(url, method = "GET", headers = {}, body = null, timeout = 5000) {
        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), timeout);

        const options = {
            method,
            headers: { ...headers },
            signal: controller.signal
        };

        if (body !== null) {
            options.body = JSON.stringify(body);
            if (!("Content-Type" in options.headers)) {
                options.headers["Content-Type"] = "application/json";
            }
        }

        try {
            const response = await fetch(url, options);
            clearTimeout(id);
            const status = response.status;
            const respText = await response.text();

            let data;
            try {
                data = JSON.parse(respText);
            } catch (e) {
                data = respText;
            }

            if (response.ok) {
                return [true, status, data];
            } else {
                return [false, status, data];
            }
        } catch (e) {
            clearTimeout(id);
            return [false, 500, e.message || String(e)];
        }
    }
}

class AdsPowerClient {
    constructor(baseUrl, apiKey = "") {
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.apiKey = apiKey;
    }

    _getHeaders() {
        const headers = {};
        if (this.apiKey) {
            headers["Authorization"] = `Bearer ${this.apiKey}`;
        }
        return headers;
    }

    async testConnection() {
        /** Tests the AdsPower Local API connection. Checks V2 list first, then falls back to V1. */
        const v2Url = `${this.baseUrl}/api/v2/browser-profile/list`;
        const [successV2, codeV2, dataV2] = await HTTPClient.request(
            v2Url, 
            "POST", 
            this._getHeaders(), 
            { page_size: 1 }, 
            8000
        );

        if (successV2 && typeof dataV2 === 'object' && dataV2 !== null && dataV2.code === 0) {
            return [true, "Connection Successful (V2 API)"];
        }

        // Try V1 as alternative
        const v1Url = `${this.baseUrl}/api/v1/user/list?page_size=1`;
        const [successV1, codeV1, dataV1] = await HTTPClient.request(
            v1Url, 
            "GET", 
            this._getHeaders(), 
            null, 
            8000
        );

        if (successV1 && typeof dataV1 === 'object' && dataV1 !== null && dataV1.code === 0) {
            return [true, "Connection Successful (V1 API)"];
        }

        return [false, `Connection Failed: V2 Code ${codeV2}, V1 Code ${codeV1}`];
    }

    async startProfile(profileId, proxyConfig = null) {
        /** Launches a browser profile. V2 start path. */
        const url = `${this.baseUrl}/api/v2/browser-profile/start`;
        const body = {
            profile_id: profileId,
            headless: 0
        };
        if (proxyConfig) {
            body.user_proxy_config = proxyConfig;
        }

        const [success, code, data] = await HTTPClient.request(
            url, 
            "POST", 
            this._getHeaders(), 
            body, 
            15000
        );
        return [success, data];
    }

    async stopProfile(profileId) {
        /** Closes a running browser profile. V2 stop path. */
        const url = `${this.baseUrl}/api/v2/browser-profile/stop`;
        const body = {
            profile_id: profileId
        };
        const [success, code, data] = await HTTPClient.request(
            url, 
            "POST", 
            this._getHeaders(), 
            body, 
            15000
        );
        return [success, data];
    }
}

class KameleoClient {
    constructor(baseUrl, apiKey = "") {
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.apiKey = apiKey;
    }

    _getHeaders() {
        const headers = {};
        if (this.apiKey) {
            headers["Authorization"] = `Bearer ${this.apiKey}`;
        }
        return headers;
    }

    async testConnection() {
        /** Tests the Kameleo local API connection by invoking healthcheck. */
        const url = `${this.baseUrl}/general/healthcheck`;
        const [success, code, data] = await HTTPClient.request(
            url, 
            "GET", 
            this._getHeaders(), 
            null, 
            8000
        );

        if (success && code === 200) {
            return [true, "Connection Successful"];
        } else {
            return [false, `Failed (Code: ${code}): ${typeof data === 'object' ? JSON.stringify(data) : data}`];
        }
    }

    async startProfile(guid, browserSettings = null) {
        /** Starts a Kameleo profile. */
        const url = `${this.baseUrl}/profiles/${guid}/start`;
        const settings = browserSettings || {};
        const [success, code, data] = await HTTPClient.request(
            url, 
            "POST", 
            this._getHeaders(), 
            settings, 
            20000
        );
        return [success, data];
    }

    async stopProfile(guid) {
        /** Stops a running Kameleo profile. */
        const url = `${this.baseUrl}/profiles/${guid}/stop`;
        const [success, code, data] = await HTTPClient.request(
            url, 
            "POST", 
            this._getHeaders(), 
            null, 
            20000
        );
        return [success, data];
    }
}

class GonzoProxyClient {
    static async testConnection(apiKey) {
        /** Tests GonzoProxy API key by listing countries. */
        const url = "https://api.gonzoproxy.app/functions/v1/proxy-api/countries";
        const headers = { "x-api-key": apiKey };
        const [success, code, data] = await HTTPClient.request(url, "GET", headers, null, 8000);
        if (success) {
            return [true, "API Key is valid"];
        } else {
            const err = (typeof data === 'object' && data !== null) ? (data.error || JSON.stringify(data)) : data;
            return [false, `Failed (Code: ${code}): ${err}`];
        }
    }

    static async generateProxies(apiKey, count = 1, country = "US", rotation = false, ttl = 12, ttlUnit = "hours", formatType = "1") {
        /** Generates dynamic proxies using GonzoProxy endpoint. */
        const url = "https://api.gonzoproxy.app/functions/v1/proxy-api/generate";
        const headers = {
            "x-api-key": apiKey,
            "Content-Type": "application/json"
        };
        const body = {
            country: country,
            count: parseInt(count, 10) || 1,
            rotation: !!rotation,
            ttl: parseInt(ttl, 10) || 12,
            ttl_unit: ttlUnit,
            format: String(formatType)
        };

        const [success, code, data] = await HTTPClient.request(url, "POST", headers, body, 15000);
        if (success && typeof data === 'object' && data !== null && data.success) {
            return [true, data.proxies || []];
        } else {
            const errMsg = (typeof data === 'object' && data !== null) ? (data.error || "Unknown error") : String(data);
            return [false, errMsg];
        }
    }
}

module.exports = {
    HTTPClient,
    AdsPowerClient,
    KameleoClient,
    GonzoProxyClient
};
