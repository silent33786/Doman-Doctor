const { app, BrowserWindow, ipcMain, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const ConfigManager = require('./config-manager');
const { ProxyManager, formatProxyToStr } = require('./proxy-manager');
const { AdsPowerClient, KameleoClient, GonzoProxyClient, HTTPClient } = require('./api-clients');
const { runAdsPowerAutomation, runKameleoAutomation, getWeightedOs } = require('./automation');

const configPath = app.isPackaged 
    ? path.join(app.getPath('userData'), 'config.json')
    : path.join(process.cwd(), 'config.json');

if (app.isPackaged && !fs.existsSync(configPath)) {
    const packagedConfigPath = path.join(__dirname, 'config.json');
    if (fs.existsSync(packagedConfigPath)) {
        try {
            fs.copyFileSync(packagedConfigPath, configPath);
        } catch (e) {
            console.error(`Failed to copy default config.json to userData directory: ${e}`);
        }
    }
}

let mainWindow;
let floatingWindow = null;

const { exec } = require('child_process');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function updateFloatingWindow() {
    const isEnabled = configManager.get("floating_button", false);
    if (isEnabled) {
        if (!floatingWindow) {
            floatingWindow = new BrowserWindow({
                width: 70,
                height: 70,
                frame: false,
                transparent: true,
                alwaysOnTop: true,
                resizable: false,
                skipTaskbar: true,
                hasShadow: false,
                focusable: false,
                webPreferences: {
                    nodeIntegration: true,
                    contextIsolation: false
                }
            });

            floatingWindow.loadFile(path.join(__dirname, 'floating.html'));
            
            const { screen } = require('electron');
            const primaryDisplay = screen.getPrimaryDisplay();
            const { width, height } = primaryDisplay.workAreaSize;
            floatingWindow.setPosition(width - 120, height - 120);

            floatingWindow.on('closed', () => {
                floatingWindow = null;
            });
        }
    } else {
        if (floatingWindow) {
            floatingWindow.close();
            floatingWindow = null;
        }
    }
}
const configManager = new ConfigManager(configPath);
const proxyManager = new ProxyManager();

// Load initially saved manual proxies
const initialProxies = configManager.get("proxy_manual_text", "");
if (initialProxies) {
    const lines = initialProxies.split('\n').map(l => l.trim()).filter(Boolean);
    proxyManager.setProxies(lines);
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1100,
        height: 780,
        minWidth: 950,
        minHeight: 650,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        },
        backgroundColor: '#121214',
        title: "Antidetect Automation Control Panel"
    });

    mainWindow.loadFile('index.html');

    mainWindow.on('closed', () => {
        automationStopped = true;
        mainWindow = null;
        app.quit();
        process.exit(0);
    });
}

app.whenReady().then(() => {
    createWindow();
    updateFloatingWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
            updateFloatingWindow();
        }
    });
});

app.on('window-all-closed', () => {
    automationStopped = true;
    app.quit();
    process.exit(0);
});

// --- IPC Configuration Handlers ---

ipcMain.handle('load-config', () => {
    configManager.load();
    return configManager.config;
});

ipcMain.handle('save-config-key', (event, key, value) => {
    configManager.set(key, value);
    updateFloatingWindow();
    return true;
});

ipcMain.handle('save-full-config', (event, newConfig) => {
    for (const [key, value] of Object.entries(newConfig)) {
        configManager.config[key] = value;
    }
    configManager.save();
    updateFloatingWindow();
    return true;
});

ipcMain.handle('test-browser-connection', async (event, browserType, url, key) => {
    try {
        if (browserType === 'adspower') {
            const client = new AdsPowerClient(url, key);
            const [success, msg] = await client.testConnection();
            return { success, message: msg };
        } else {
            const client = new KameleoClient(url, key);
            const [success, msg] = await client.testConnection();
            return { success, message: msg };
        }
    } catch (e) {
        return { success: false, message: e.message };
    }
});

ipcMain.handle('get-profile-count', async (event, adspowerUrl, adspowerKey, kameleoUrl, kameleoKey) => {
    let totalProfiles = 0;

    // Try AdsPower count
    try {
        const apClient = new AdsPowerClient(adspowerUrl, adspowerKey);
        const url = `${apClient.baseUrl}/api/v1/user/list?page_size=100`;
        const [success, code, data] = await HTTPClient.request(url, "GET", apClient._getHeaders(), null, 5000);
        if (success && typeof data === 'object' && data !== null) {
            totalProfiles += ((data.data || {}).list || []).length;
        }
    } catch (e) {
        console.log(`AdsPower profile count failed: ${e.message}`);
    }

    // Try Kameleo count
    try {
        const kamClient = new KameleoClient(kameleoUrl, kameleoKey);
        const url = `${kamClient.baseUrl}/profiles`;
        const [success, code, data] = await HTTPClient.request(url, "GET", kamClient._getHeaders(), null, 5000);
        if (success && Array.isArray(data)) {
            totalProfiles += data.length;
        }
    } catch (e) {
        console.log(`Kameleo profile count failed: ${e.message}`);
    }

    return totalProfiles;
});

ipcMain.handle('validate-proxies', async (event, rawText) => {
    try {
        const lines = rawText.split('\n').map(l => l.trim()).filter(Boolean);
        proxyManager.setProxies(lines);
        const [live, dead] = await proxyManager.validateAll(10, 5000);
        return {
            success: true,
            live: live,
            dead: dead,
            liveText: live.map(p => formatProxyToStr(p)).join('\n')
        };
    } catch (e) {
        return { success: false, message: e.message };
    }
});

ipcMain.handle('fetch-api-proxies', async (event, apiKey, count, country, rotation, ttl, ttlUnit, formatType) => {
    try {
        const [success, res] = await GonzoProxyClient.generateProxies(
            apiKey, count, country, rotation, ttl, ttlUnit, formatType
        );
        if (success && Array.isArray(res)) {
            proxyManager.addProxies(res);
            return { success: true, proxies: res };
        } else {
            return { success: false, message: res };
        }
    } catch (e) {
        return { success: false, message: e.message };
    }
});

ipcMain.handle('reset-proxy-session', () => {
    proxyManager.resetUsedState();
    return proxyManager.getStats();
});

ipcMain.handle('get-proxy-stats', () => {
    return proxyManager.getStats();
});

// --- Automation Loop Execution Shell ---

let automationStopped = false;
let activeWorkers = 0;
let proxyFetchPromise = null;

function syncProxyListState() {
    const remainingText = proxyManager.allProxies.map(p => formatProxyToStr(p)).join('\n');
    configManager.set("proxy_manual_text", remainingText);
    configManager.save();
    if (mainWindow) {
        mainWindow.webContents.send('update-proxy-text', remainingText);
    }
}

async function getOrFetchProxy(sendLog, syncProxyListState) {
    // 1. Try to get a proxy from the manager's pool
    let proxy = proxyManager.getNextFreshProxy();
    if (proxy) {
        syncProxyListState();
        return proxy;
    }
    
    // 2. If no proxies left, check if fetch is already in progress
    if (proxyFetchPromise) {
        sendLog("⏳ Proxy fetch already in progress by another worker, waiting...");
        await proxyFetchPromise;
        // After wait, try again
        proxy = proxyManager.getNextFreshProxy();
        if (proxy) {
            syncProxyListState();
        }
        return proxy;
    }
    
    // 3. Initiate fetch
    proxyFetchPromise = (async () => {
        sendLog("⚠️ Proxy state pool empty. Triggering API fetch to GonzoProxy...");
        const apiKey = configManager.get("proxy_api_key");
        if (!apiKey) {
            sendLog("❌ Error: Proxy pool is empty and no proxy_api_key is configured!");
            return;
        }
        
        const count = configManager.get("proxy_api_count", 5);
        const country = configManager.get("proxy_api_country", "US");
        const rotation = configManager.get("proxy_api_rotation", false);
        const ttl = configManager.get("proxy_api_ttl", 12);
        const ttlUnit = configManager.get("proxy_api_ttl_unit", "hours");
        let formatType = configManager.get("proxy_api_format", "1");

        if (formatType.includes("Format 1") || formatType === "1") formatType = "1";
        else if (formatType.includes("Format 2") || formatType === "2") formatType = "2";
        else if (formatType.includes("Format 3") || formatType === "3") formatType = "3";

        try {
            const [success, res] = await GonzoProxyClient.generateProxies(apiKey, count, country, rotation, ttl, ttlUnit, formatType);
            if (success && Array.isArray(res)) {
                sendLog(`Fetched ${res.length} proxies successfully.`);
                proxyManager.addProxies(res);
            } else {
                sendLog(`❌ GonzoProxy API error: ${res}`);
            }
        } catch (err) {
            sendLog(`❌ GonzoProxy fetch exception: ${err.message}`);
        }
    })();
    
    await proxyFetchPromise;
    proxyFetchPromise = null;
    
    proxy = proxyManager.getNextFreshProxy();
    if (proxy) {
        syncProxyListState();
    }
    return proxy;
}

ipcMain.handle('start-automation', async (event, activeEngine) => {
    if (activeWorkers > 0) {
        return "Automation is already running";
    }

    automationStopped = false;
    
    const sendLog = (msg, workerId = null) => {
        const timestamp = new Date().toLocaleTimeString();
        const prefix = workerId !== null ? `[Worker #${workerId + 1}] ` : "";
        if (mainWindow) {
            mainWindow.webContents.send('automation-log', `[${timestamp}] ${prefix}${msg}`);
        }
    };

    const execMode = configManager.get("execution_mode", "automation");
    sendLog(`🚀 Initializing Engine background thread. Mode: ${execMode === "creation" ? "Profile Creation Only" : "Full Automation"}`);

    const limit = configManager.get("profile_run_limit", 10);
    const loopMode = configManager.get("loop_mode", true);
    const campaigns = configManager.get("campaigns", []);
    
    if (execMode === "automation" && (!campaigns || campaigns.length === 0)) {
        sendLog("❌ Stopped: No Campaign Targets configured.");
        return "No campaigns configured";
    }

    const uaMode = configManager.get("ua_mode", "preset");
    const uaWeights = configManager.get("ua_weights", { Windows: 50, Android: 20, iOS: 15, macOS: 15 });
    const customUaList = configManager.get("ua_custom_list", "").split("\n").map(u => u.trim()).filter(Boolean);

    const apUrl = configManager.get("adspower_url");
    const apKey = configManager.get("adspower_key");
    const kamUrl = configManager.get("kameleo_url");
    const kamKey = configManager.get("kameleo_key");
    const kameleoProxyType = configManager.get("kameleo_proxy_type", "http");

    let completedCount = 0;
    let failedCount = 0;
    let launchedCount = 0;
    
    const stopCheck = () => automationStopped;

    const runWorker = async (workerId) => {
        const logger = (msg) => sendLog(msg, workerId);
        logger(`Worker initialized.`);

        while (!automationStopped) {
            let runIdx = 0;
            
            if (!loopMode) {
                if (launchedCount >= limit) {
                    logger(`No more runs remaining. Exiting worker.`);
                    break;
                }
                runIdx = launchedCount++;
                logger(`Starting run ${runIdx + 1} of ${limit}...`);
            } else {
                logger(`Starting new loop execution run...`);
            }

            // Step 1: Proxy allocation
            let proxy = await getOrFetchProxy(logger, syncProxyListState);
            if (!proxy) {
                logger("❌ Proxy Exhaustion: No available proxy, halting worker.");
                break;
            }

            logger(`Assigned Proxy: ${proxy.host}:${proxy.port}`);

            // Step 2: User-Agent OS preset weights
            const activeOs = getWeightedOs(uaWeights);
            logger(`Assigned User-Agent OS matching weights: ${activeOs}`);

            let customUa = "";
            if (uaMode === "custom" && customUaList.length > 0) {
                customUa = customUaList[Math.floor(Math.random() * customUaList.length)];
                logger("Applying custom User-Agent override.");
            }

            // Step 3: Referral Campaign selection
            let landingUrl = "";
            let targetUrl = "";
            if (execMode === "automation" && campaigns.length > 0) {
                let campaign = null;
                const totalCampaignWeight = campaigns.reduce((sum, c) => sum + (parseInt(c.weight, 10) || 0), 0);
                if (totalCampaignWeight > 0) {
                    const roll = Math.random() * totalCampaignWeight;
                    let current = 0;
                    for (const c of campaigns) {
                        current += (parseInt(c.weight, 10) || 0);
                        if (roll <= current) {
                            campaign = c;
                            break;
                        }
                    }
                }
                if (!campaign) {
                    campaign = campaigns[Math.floor(Math.random() * campaigns.length)];
                }
                landingUrl = campaign.landing_url;
                targetUrl = campaign.target_url;
                logger(`Campaign (Weight: ${campaign.weight || 0}%): Landing: ${landingUrl} -> Target: ${targetUrl}`);
            }

            // Stagger start slightly to avoid API / engine race conditions on simultaneous launches
            const staggerDelay = Math.floor(Math.random() * 2000) + 500;
            logger(`Staggering launch by ${staggerDelay}ms...`);
            await new Promise(resolve => setTimeout(resolve, staggerDelay));

            if (automationStopped) {
                break;
            }

            // Step 4: Launch runner
            const stayTimes = {
                page1StayMin: configManager.get("page1_stay_min", 30),
                page1StayMax: configManager.get("page1_stay_max", 40),
                page2StayMin: configManager.get("page2_stay_min", 40),
                page2StayMax: configManager.get("page2_stay_max", 55),
                powerZone: configManager.get("power_zone", false),
                advertiserFlow: configManager.get("advertiser_flow", false),
                floatingButton: configManager.get("floating_button", false)
            };

            let runSuccess = false;
            try {
                if (activeEngine === "AdsPower") {
                    runSuccess = await runAdsPowerAutomation(
                        apUrl, apKey, proxy, customUa, activeOs, landingUrl, targetUrl, logger, stopCheck, execMode, stayTimes
                    );
                } else {
                    runSuccess = await runKameleoAutomation(
                        kamUrl, kamKey, proxy, customUa, activeOs, landingUrl, targetUrl, logger, stopCheck, execMode, kameleoProxyType, stayTimes
                    );
                }
            } catch (e) {
                logger(`❌ Core engine crash: ${e.message}`);
                runSuccess = false;
            }

            if (runSuccess) {
                completedCount++;
                logger(`✅ Run completed successfully.`);
            } else {
                failedCount++;
                logger(`❌ Run marked as failed.`);
            }

            // Dispatch stats to UI
            if (mainWindow) {
                mainWindow.webContents.send('automation-stats', {
                    limit: loopMode ? 0 : limit,
                    completed: completedCount,
                    failed: failedCount
                });
            }

            if (!loopMode) {
                // Non-loop mode naturally runs one item from queue and loops back to check if queue is empty.
            }
        }

        logger(`Worker finished.`);
    };

    const concurrency = limit;
    activeWorkers = concurrency;

    sendLog(`Spawning ${concurrency} parallel worker threads...`);

    const workerPromises = [];
    for (let i = 0; i < concurrency; i++) {
        if (automationStopped) break;
        if (i > 0) {
            sendLog(`Waiting 3 seconds to spawn next worker...`);
            await new Promise(resolve => setTimeout(resolve, 3000));
        }
        workerPromises.push(runWorker(i));
    }

    await Promise.all(workerPromises);

    activeWorkers = 0;
    const summary = `Automation execution run ended. Completed: ${completedCount}, Failed: ${failedCount}`;
    sendLog(`🏆 ${summary}`);
    return summary;
});

ipcMain.handle('stop-automation', () => {
    automationStopped = true;
    return true;
});

// --- Floating Window IPC Handlers ---

ipcMain.on('move-floating-window', (event, { deltaX, deltaY }) => {
    if (floatingWindow) {
        const [x, y] = floatingWindow.getPosition();
        floatingWindow.setPosition(x + deltaX, y + deltaY);
    }
});

ipcMain.on('resize-floating-window', (event, { width, height }) => {
    if (floatingWindow) {
        floatingWindow.setSize(width, height);
    }
});

function sendVbsCommand(keysToSend) {
    const tempVbsFile = path.join(app.getPath('temp'), `autofill_${Date.now()}.vbs`);
    const vbsContent = `Set wshShell = CreateObject("WScript.Shell")\nwshShell.SendKeys "${keysToSend}"\n`;
    fs.writeFileSync(tempVbsFile, vbsContent);
    exec(`wscript.exe "${tempVbsFile}"`, () => {
        try { fs.unlinkSync(tempVbsFile); } catch (e) {}
    });
}

function pasteText(text) {
    clipboard.writeText(text);
    sendVbsCommand("^v");
}

async function fillActiveElement(page, value) {
    try {
        await page.evaluate((val) => {
            const el = document.activeElement;
            if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) {
                el.value = val;
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
                return true;
            }
            return false;
        }, value);
        return true;
    } catch (e) {
        return false;
    }
}

ipcMain.on('trigger-floating-autofill', async (event, { type }) => {
    try {
        const { faker } = await import('@faker-js/faker');
        
        // Consistent USA identity generators
        const firstName = faker.person.firstName();
        const lastName = faker.person.lastName();
        const fullName = `${firstName} ${lastName}`;
        
        const providers = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com'];
        const provider = providers[Math.floor(Math.random() * providers.length)];
        const username = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${faker.number.int({ min: 10, max: 99 })}`.replace(/[^a-z0-9]/g, '');
        const email = `${username}@${provider}`;
        
        const areaCodes = ['201', '212', '310', '415', '602', '702', '312', '206', '305', '713', '617', '202'];
        const randomArea = areaCodes[Math.floor(Math.random() * areaCodes.length)];
        const phone = `${randomArea}-${faker.number.int({ min: 200, max: 999 })}-${faker.number.int({ min: 1000, max: 9999 })}`;
        
        const realMessages = [
            "Hi, I was looking at your website and wanted to inquire about your services. Could you please send me more details?",
            "Hello, I am interested in scheduling a consultation regarding your business solutions. Please contact me at your convenience.",
            "Hi there, I would like to learn more about the pricing options and customized plans you offer. Thanks!",
            "Hello, could you please contact me regarding a quote for your services? Hope to hear from you soon."
        ];
        const message = realMessages[Math.floor(Math.random() * realMessages.length)];

        // Smart DOM Injection override if using Playwright-controlled browser
        if (global.activePlaywrightPage) {
            const page = global.activePlaywrightPage;
            const { fillFormIfPresent } = require('./automation');
            const logger = (msg) => console.log(`[Global Floating Fill] ${msg}`);
            
            try {
                if (type === 'all') {
                    await fillFormIfPresent(page, logger);
                    return;
                } else {
                    let val = "";
                    if (type === 'firstname') val = firstName;
                    else if (type === 'lastname') val = lastName;
                    else if (type === 'fullname') val = fullName;
                    else if (type === 'email') val = email;
                    else if (type === 'phone') val = phone;
                    else if (type === 'message') val = message;
                    
                    if (val) {
                        const filled = await fillActiveElement(page, val);
                        if (filled) return; // Success, bypass keyboard fallback
                    }
                }
            } catch (err) {
                console.log(`DOM-based fill failed, falling back to keyboard: ${err.message}`);
            }
        }
        
        // Fallback to Clipboard Paste keyboard simulation
        switch (type) {
            case 'firstname':
                pasteText(firstName);
                break;
            case 'lastname':
                pasteText(lastName);
                break;
            case 'fullname':
                pasteText(fullName);
                break;
            case 'email':
                pasteText(email);
                break;
            case 'phone':
                pasteText(phone);
                break;
            case 'message':
                pasteText(message);
                break;
            case 'all':
                pasteText(fullName);
                await sleep(200);
                sendVbsCommand("{TAB}");
                await sleep(200);
                
                pasteText(email);
                await sleep(200);
                sendVbsCommand("{TAB}");
                await sleep(200);
                
                pasteText(phone);
                await sleep(200);
                sendVbsCommand("{TAB}");
                await sleep(200);
                
                pasteText(message);
                break;
        }
    } catch (e) {
        console.error("System-wide autofill error:", e);
    }
});

