const net = require('net');
const http = require('http');

function parseProxyString(proxyStr) {
    if (!proxyStr) return null;
    proxyStr = proxyStr.trim();
    if (!proxyStr) return null;

    let type = "http";
    const schemeMatch = proxyStr.match(/^([a-zA-Z0-9]+):\/\//);
    if (schemeMatch) {
        type = schemeMatch[1].toLowerCase();
        proxyStr = proxyStr.substring(schemeMatch[0].length);
    }

    // Format: user:pass@host:port
    if (proxyStr.includes("@")) {
        try {
            const parts = proxyStr.split("@");
            const auth = parts[0].split(":");
            const addr = parts[1].split(":");
            if (auth.length >= 2 && addr.length >= 2) {
                return {
                    host: addr[0],
                    port: addr[1],
                    user: auth[0],
                    password: auth[1],
                    type: type
                };
            }
        } catch (e) {}
    }

    const parts = proxyStr.split(":");
    if (parts.length === 2) {
        return {
            host: parts[0],
            port: parts[1],
            user: "",
            password: "",
            type: type
        };
    } else if (parts.length === 4) {
        // Check if the second part is numeric (indicates IP:Port:User:Pass)
        if (/^\d+$/.test(parts[1])) {
            return {
                host: parts[0],
                port: parts[1],
                user: parts[2],
                password: parts[3],
                type: type
            };
        }
        // Check if the fourth part is numeric (indicates User:Pass:IP:Port)
        else if (/^\d+$/.test(parts[3])) {
            return {
                host: parts[2],
                port: parts[3],
                user: parts[0],
                password: parts[1],
                type: type
            };
        }
    }

    // Try generic URL parsing as last resort
    try {
        const parsed = new URL(proxyStr.includes("://") ? proxyStr : "http://" + proxyStr);
        if (parsed.hostname && parsed.port) {
            return {
                host: parsed.hostname,
                port: parsed.port,
                user: parsed.username || "",
                password: parsed.password || "",
                type: parsed.protocol ? parsed.protocol.replace(':', '') : type
            };
        }
    } catch (e) {}

    return null;
}

function formatProxyToStr(proxyDict) {
    if (!proxyDict) return "";
    const prefix = (proxyDict.type && proxyDict.type !== 'http') ? `${proxyDict.type}://` : '';
    if (proxyDict.user) {
        return `${prefix}${proxyDict.host}:${proxyDict.port}:${proxyDict.user}:${proxyDict.password}`;
    }
    return `${prefix}${proxyDict.host}:${proxyDict.port}`;
}

function parseIpFromHttpResponse(responseText) {
    const bodyIndex = responseText.indexOf('{');
    if (bodyIndex !== -1) {
        const body = responseText.substring(bodyIndex);
        try {
            const json = JSON.parse(body);
            if (json && json.origin) {
                return json.origin;
            }
        } catch (e) {}
    }
    const ipMatch = responseText.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/);
    if (ipMatch) {
        return ipMatch[1];
    }
    return "Active";
}

function testSocks5Proxy(proxy, targetHost, targetPort, timeout) {
    return new Promise((resolve) => {
        const socket = new net.Socket();
        socket.setTimeout(timeout);

        let stage = 'greeting';
        let responseText = '';

        // Register ALL listeners BEFORE connecting
        socket.on('error', (err) => {
            socket.destroy();
            if (stage === 'http') {
                resolve([true, "Live (SOCKS5 tunnel established)"]);
            } else {
                resolve([false, `SOCKS5 Connection Failed: ${err.message}`]);
            }
        });

        socket.on('timeout', () => {
            socket.destroy();
            if (stage === 'http') {
                resolve([true, "Live (SOCKS5 tunnel established)"]);
            } else {
                resolve([false, "SOCKS5 Handshake Timeout"]);
            }
        });

        socket.on('data', (data) => {
            try {
                if (stage === 'greeting') {
                    if (data.length < 2 || data[0] !== 0x05) {
                        socket.destroy();
                        return resolve([false, "Invalid SOCKS5 greeting response"]);
                    }
                    const method = data[1];
                    if (method === 0x00) {
                        sendSocks5Connect();
                    } else if (method === 0x02) {
                        if (!proxy.user) {
                            socket.destroy();
                            return resolve([false, "SOCKS5 proxy requires credentials but none provided"]);
                        }
                        sendSocks5Auth();
                    } else {
                        socket.destroy();
                        return resolve([false, `SOCKS5 auth method ${method} not supported`]);
                    }
                } else if (stage === 'auth') {
                    if (data.length < 2 || data[0] !== 0x01) {
                        socket.destroy();
                        return resolve([false, "Invalid SOCKS5 authentication response"]);
                    }
                    const status = data[1];
                    if (status === 0x00) {
                        sendSocks5Connect();
                    } else {
                        socket.destroy();
                        return resolve([false, `SOCKS5 authentication failed (status ${status})`]);
                    }
                } else if (stage === 'connect') {
                    if (data.length < 2 || data[0] !== 0x05) {
                        socket.destroy();
                        return resolve([false, "Invalid SOCKS5 connect response"]);
                    }
                    const reply = data[1];
                    if (reply === 0x00) {
                        stage = 'http';
                        sendHttpGetRequest();
                    } else {
                        socket.destroy();
                        return resolve([false, `SOCKS5 CONNECT failed (reply ${reply})`]);
                    }
                } else if (stage === 'http') {
                    responseText += data.toString('utf8');
                }
            } catch (err) {
                socket.destroy();
                resolve([false, `SOCKS5 Error: ${err.message}`]);
            }
        });

        socket.on('end', () => {
            socket.destroy();
            if (stage === 'http') {
                const ip = parseIpFromHttpResponse(responseText);
                resolve([true, `Live (IP: ${ip})`]);
            } else {
                resolve([false, "Connection closed by proxy before tunnel established"]);
            }
        });

        // Start connection
        socket.connect(parseInt(proxy.port, 10), proxy.host, () => {
            // Send greeting: Version 5, 2 auth methods (No Auth, User/Pass)
            const greeting = Buffer.from([0x05, 0x02, 0x00, 0x02]);
            socket.write(greeting);
        });

        function sendSocks5Auth() {
            stage = 'auth';
            const userBuf = Buffer.from(proxy.user, 'utf8');
            const passBuf = Buffer.from(proxy.password || '', 'utf8');
            const req = Buffer.alloc(2 + userBuf.length + 1 + passBuf.length);
            req[0] = 0x01; // Subnegotiation version
            req[1] = userBuf.length;
            userBuf.copy(req, 2);
            req[2 + userBuf.length] = passBuf.length;
            passBuf.copy(req, 2 + userBuf.length + 1);
            socket.write(req);
        }

        function sendSocks5Connect() {
            stage = 'connect';
            const hostBuf = Buffer.from(targetHost, 'utf8');
            const req = Buffer.alloc(4 + 1 + hostBuf.length + 2);
            req[0] = 0x05;
            req[1] = 0x01;
            req[2] = 0x00;
            req[3] = 0x03; // Domain name
            req[4] = hostBuf.length;
            hostBuf.copy(req, 5);
            req.writeUInt16BE(targetPort, 5 + hostBuf.length);
            socket.write(req);
        }

        function sendHttpGetRequest() {
            const getReq = `GET /ip HTTP/1.1\r\n` +
                           `Host: ${targetHost}\r\n` +
                           `User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36\r\n` +
                           `Connection: close\r\n` +
                           `Cache-Control: no-cache\r\n` +
                           `Accept: application/json\r\n` +
                           `\r\n`;
            socket.write(getReq);
        }
    });
}

function testHttpConnectProxy(proxy, targetHost, targetPort, timeout) {
    return new Promise((resolve) => {
        const socket = new net.Socket();
        socket.setTimeout(timeout);

        let stage = 'connect-response';
        let responseText = '';

        socket.on('error', (err) => {
            socket.destroy();
            if (stage === 'http') {
                resolve([true, "Live (HTTP CONNECT tunnel established)"]);
            } else {
                resolve([false, `HTTP CONNECT Failed: ${err.message}`]);
            }
        });

        socket.on('timeout', () => {
            socket.destroy();
            if (stage === 'http') {
                resolve([true, "Live (HTTP CONNECT tunnel established)"]);
            } else {
                resolve([false, "HTTP CONNECT Timeout"]);
            }
        });

        socket.on('data', (data) => {
            try {
                if (stage === 'connect-response') {
                    responseText += data.toString('utf8');
                    if (responseText.includes('\r\n\r\n') || responseText.includes('\n\n')) {
                        const match = responseText.match(/^HTTP\/1\.[01]\s+(\d+)/i);
                        if (match) {
                            const statusCode = parseInt(match[1], 10);
                            if (statusCode >= 200 && statusCode < 300) {
                                stage = 'http';
                                responseText = ''; // Clear for GET response
                                sendHttpGetRequest();
                            } else if (statusCode === 407) {
                                socket.destroy();
                                return resolve([false, "Proxy Authentication Required (407)"]);
                            } else {
                                socket.destroy();
                                return resolve([false, `Proxy CONNECT failed with status: ${statusCode}`]);
                            }
                        } else {
                            socket.destroy();
                            return resolve([false, "Invalid HTTP response from proxy"]);
                        }
                    }
                } else if (stage === 'http') {
                    responseText += data.toString('utf8');
                }
            } catch (err) {
                socket.destroy();
                resolve([false, `HTTP CONNECT Error: ${err.message}`]);
            }
        });

        socket.on('end', () => {
            socket.destroy();
            if (stage === 'http') {
                const ip = parseIpFromHttpResponse(responseText);
                resolve([true, `Live (IP: ${ip})`]);
            } else {
                resolve([false, "Connection closed by proxy before tunnel established"]);
            }
        });

        // Start connection
        socket.connect(parseInt(proxy.port, 10), proxy.host, () => {
            let connectReq = `CONNECT ${targetHost}:${targetPort} HTTP/1.1\r\n` +
                             `Host: ${targetHost}:${targetPort}\r\n`;
            if (proxy.user && proxy.password) {
                const auth = Buffer.from(`${proxy.user}:${proxy.password}`).toString('base64');
                connectReq += `Proxy-Authorization: Basic ${auth}\r\n`;
            }
            connectReq += '\r\n';
            socket.write(connectReq);
        });

        function sendHttpGetRequest() {
            const getReq = `GET /ip HTTP/1.1\r\n` +
                           `Host: ${targetHost}\r\n` +
                           `User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36\r\n` +
                           `Connection: close\r\n` +
                           `Cache-Control: no-cache\r\n` +
                           `Accept: application/json\r\n` +
                           `\r\n`;
            socket.write(getReq);
        }
    });
}

function testProxyClassic(proxyDict, testUrl = "http://httpbin.org/ip", timeout = 5000) {
    return new Promise((resolve) => {
        const host = proxyDict.host;
        const port = parseInt(proxyDict.port, 10);
        if (isNaN(port)) {
            return resolve([false, "Invalid Port"]);
        }

        const targetUrl = new URL(testUrl);
        const headers = {
            'Host': targetUrl.host,
            'User-Agent': 'Mozilla/5.0',
            'Cache-Control': 'no-cache'
        };

        if (proxyDict.user && proxyDict.password) {
            const auth = Buffer.from(`${proxyDict.user}:${proxyDict.password}`).toString('base64');
            headers['Proxy-Authorization'] = `Basic ${auth}`;
        }

        const options = {
            host: host,
            port: port,
            method: 'GET',
            path: testUrl, 
            headers: headers,
            timeout: timeout
        };

        const req = http.request(options, (res) => {
            const statusCode = res.statusCode;
            if ((statusCode >= 200 && statusCode < 300) || (statusCode >= 300 && statusCode < 400)) {
                let body = '';
                res.on('data', (chunk) => {
                    body += chunk;
                });
                res.on('end', () => {
                    try {
                        const json = JSON.parse(body);
                        const origin = json.origin || "Active";
                        resolve([true, `Live (IP: ${origin})`]);
                    } catch (e) {
                        resolve([true, "Live"]);
                    }
                });
            } else if (statusCode === 407) {
                resolve([false, "Proxy Authentication Required (407)"]);
            } else {
                resolve([false, `HTTP Routing Failed: Status ${statusCode}`]);
            }
        });

        req.on('timeout', () => {
            req.destroy();
            resolve([false, "HTTP Check Timeout"]);
        });

        req.on('error', (err) => {
            resolve([false, `HTTP Routing Failed: ${err.message}`]);
        });

        req.end();
    });
}

function testProxy(proxyDict, testUrl = "http://httpbin.org/ip", timeout = 5000) {
    return new Promise(async (resolve) => {
        const host = proxyDict.host;
        const port = parseInt(proxyDict.port, 10);
        if (!host || isNaN(port)) {
            return resolve([false, "Invalid Proxy Host or Port"]);
        }

        const targetUrl = new URL(testUrl);
        const targetHost = targetUrl.hostname;
        const targetPort = targetUrl.port ? parseInt(targetUrl.port, 10) : 80;

        const isSocks = proxyDict.type && (proxyDict.type.startsWith('socks') || proxyDict.type.startsWith('socks5') || proxyDict.type.startsWith('socks4'));

        if (isSocks) {
            const res = await testSocks5Proxy(proxyDict, targetHost, targetPort, timeout);
            resolve(res);
        } else {
            const [connectLive, connectMsg] = await testHttpConnectProxy(proxyDict, targetHost, targetPort, timeout);
            if (connectLive) {
                resolve([true, connectMsg]);
                return;
            }

            const [classicLive, classicMsg] = await testProxyClassic(proxyDict, testUrl, timeout);
            if (classicLive) {
                resolve([true, classicMsg]);
                return;
            }

            const [socksLive, socksMsg] = await testSocks5Proxy(proxyDict, targetHost, targetPort, timeout);
            if (socksLive) {
                proxyDict.type = "socks5";
                resolve([true, socksMsg]);
            } else {
                resolve([false, `HTTP CONNECT Failed (${connectMsg}) & SOCKS5 Handshake Failed (${socksMsg})`]);
            }
        }
    });
}

class ProxyManager {
    constructor() {
        this.allProxies = [];       // List of structured proxy dicts
        this.usedProxies = new Set(); // Set of formatted proxy strings that were used
    }

    setProxies(proxyList) {
        /** Sets the active list of proxies. Overwrites existing. */
        this.allProxies = [];
        for (const p of proxyList) {
            const parsed = typeof p === 'string' ? parseProxyString(p) : p;
            if (parsed) {
                this.allProxies.push(parsed);
            }
        }
        console.log(`Loaded ${this.allProxies.length} proxies into state.`);
    }

    addProxies(proxyList) {
        /** Appends proxies to the active list, filtering out duplicates. */
        const existingKeys = new Set(this.allProxies.map(p => formatProxyToStr(p)));
        for (const p of proxyList) {
            const parsed = typeof p === 'string' ? parseProxyString(p) : p;
            if (parsed) {
                const pStr = formatProxyToStr(parsed);
                if (!existingKeys.has(pStr)) {
                    this.allProxies.push(parsed);
                    existingKeys.add(pStr);
                }
            }
        }
    }

    async validateAll(concurrency = 10, timeout = 5000) {
        /**
         * Validates all proxies concurrently.
         * Returns a tuple of [live_proxies, dead_proxies_with_errors].
         */
        const live = [];
        const dead = [];
        const queue = [...this.allProxies];

        const workers = Array(Math.min(concurrency, queue.length)).fill(null).map(async () => {
            while (queue.length > 0) {
                const proxy = queue.shift();
                try {
                    const [isLive, msg] = await testProxy(proxy, "http://httpbin.org/ip", timeout);
                    if (isLive) {
                        live.push(proxy);
                    } else {
                        dead.push([proxy, msg]);
                    }
                } catch (e) {
                    dead.push([proxy, e.message]);
                }
            }
        });

        await Promise.all(workers);

        // Automatically update state to keep only live ones
        this.allProxies = live;
        return [live, dead];
    }

    getNextFreshProxy() {
        /**
         * Returns the first proxy in the list, removing it from the pool completely.
         * If all proxies are exhausted, returns null.
         */
        if (this.allProxies.length > 0) {
            return this.allProxies.shift();
        }
        return null;
    }

    markAsUsed(proxyDict) {
        const pStr = formatProxyToStr(proxyDict);
        this.usedProxies.add(pStr);
    }

    resetUsedState() {
        /** Clears the rotation session history. */
        this.usedProxies.clear();
        console.log("Proxy session state reset. All active proxies are now available.");
    }

    getStats() {
        /** Returns proxy state stats. */
        const total = this.allProxies.length;
        const activeKeys = new Set(this.allProxies.map(p => formatProxyToStr(p)));
        let used = 0;
        for (const pStr of this.usedProxies) {
            if (activeKeys.has(pStr)) {
                used++;
            }
        }
        const remaining = total - used;
        return {
            total,
            used,
            remaining
        };
    }
}

module.exports = {
    parseProxyString,
    formatProxyToStr,
    testProxy,
    ProxyManager
};
