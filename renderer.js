// -------------------------------------------------------------
// Electron Renderer Script - UI Interactions & IPC Event Binding
// -------------------------------------------------------------

document.addEventListener('DOMContentLoaded', () => {
    // UI Elements
    const sidebarButtons = document.querySelectorAll('.nav-btn');
    const pagePanes = document.querySelectorAll('.page-pane');

    const profileLimitInput = document.getElementById('profile-limit-input');
    const loopModeCheck = document.getElementById('loop-mode-check');
    const modeSelect = document.getElementById('mode-select');
    const engineSelect = document.getElementById('engine-select');
    const kameleoProxyType = document.getElementById('kameleo-proxy-type');
    const kameleoProxyTypeGroup = document.getElementById('kameleo-proxy-type-group');
    const btnStartAutomation = document.getElementById('btn-start-automation');
    const btnStopAutomation = document.getElementById('btn-stop-automation');

    const lblTotalProfiles = document.getElementById('lbl-total-profiles');
    const lblCompleted = document.getElementById('lbl-completed');
    const lblFailed = document.getElementById('lbl-failed');

    const consoleOutput = document.getElementById('console-output');
    const btnClearLogs = document.getElementById('btn-clear-logs');

    // API Settings Elements
    const adspowerUrlInput = document.getElementById('adspower-url');
    const adspowerKeyInput = document.getElementById('adspower-key');
    const btnVerifyAdspower = document.getElementById('btn-verify-adspower');

    const kameleoUrlInput = document.getElementById('kameleo-url');
    const kameleoKeyInput = document.getElementById('kameleo-key');
    const btnVerifyKameleo = document.getElementById('btn-verify-kameleo');
    const btnSaveApi = document.getElementById('btn-save-api');

    // Proxy Settings Elements
    const proxyManualInput = document.getElementById('proxy-manual-input');
    const btnValidateProxies = document.getElementById('btn-validate-proxies');

    const proxyApiKeyInput = document.getElementById('proxy-api-key');
    const proxyApiCountry = document.getElementById('proxy-api-country');
    const proxyApiCount = document.getElementById('proxy-api-count');
    const proxyApiRot = document.getElementById('proxy-api-rot');
    const proxyApiTtl = document.getElementById('proxy-api-ttl');
    const proxyApiTtlUnit = document.getElementById('proxy-api-ttl-unit');
    const proxyApiFormat = document.getElementById('proxy-api-format');
    const btnFetchApiProxies = document.getElementById('btn-fetch-api-proxies');

    const lblProxyStats = document.getElementById('lbl-proxy-stats');
    const btnResetProxySession = document.getElementById('btn-reset-proxy-session');

    // Campaign Settings Elements
    const btnAddCampaignRow = document.getElementById('btn-add-campaign-row');
    const campaignRowsList = document.getElementById('campaign-rows-list');
    const btnSaveCampaigns = document.getElementById('btn-save-campaigns');

    // User Agent Elements
    const uaModePresetCheck = document.getElementById('ua-mode-preset-check');
    const uaPresetOsSelect = document.getElementById('ua-preset-os-select');
    const weightWin = document.getElementById('weight-win');
    const weightAnd = document.getElementById('weight-and');
    const weightIos = document.getElementById('weight-ios');
    const weightMac = document.getElementById('weight-mac');
    const lblWeightTotal = document.getElementById('lbl-weight-total');

    const uaModeCustomCheck = document.getElementById('ua-mode-custom-check');
    const uaCustomOsSelect = document.getElementById('ua-custom-os-select');
    const uaCustomList = document.getElementById('ua-custom-list');
    const btnSaveUa = document.getElementById('btn-save-ua');

    // Automation Settings Elements
    const page1StayMinInput = document.getElementById('page1-stay-min');
    const page1StayMaxInput = document.getElementById('page1-stay-max');
    const page2StayMinInput = document.getElementById('page2-stay-min');
    const page2StayMaxInput = document.getElementById('page2-stay-max');
    const powerZoneCheck = document.getElementById('power-zone-check');
    const advertiserFlowSelect = document.getElementById('advertiser-flow-select');
    const floatingButtonSelect = document.getElementById('floating-button-select');
    const btnSaveAutomationSettings = document.getElementById('btn-save-automation-settings');

    // --- Tab Switching ---
    sidebarButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetTab = btn.getAttribute('data-tab');
            
            sidebarButtons.forEach(b => b.classList.remove('active'));
            pagePanes.forEach(pane => pane.classList.remove('active'));
            
            btn.classList.add('active');
            document.getElementById(targetTab).classList.add('active');
            
            logToConsole(`Navigated to ${btn.textContent.trim()}`);
        });
    });

    // --- Log Appender Helper ---
    function logToConsole(message) {
        const timestamp = new Date().toLocaleTimeString();
        const line = document.createElement('div');
        line.textContent = `[${timestamp}] ${message}`;
        consoleOutput.appendChild(line);
        consoleOutput.scrollTop = consoleOutput.scrollHeight;
    }

    // Clear Logs
    btnClearLogs.addEventListener('click', () => {
        consoleOutput.innerHTML = '';
    });

    function createCampaignRow(landingUrl = "", targetUrl = "", weight = 100) {
        const row = document.createElement('div');
        row.className = 'campaign-row';
        row.style.display = 'flex';
        row.style.gap = '8px';
        row.style.alignItems = 'center';
        row.style.marginBottom = '8px';
        row.innerHTML = `
            <input type="text" class="input-landing flex-grow" style="flex: 2;" placeholder="Landing Page URL" value="${landingUrl}">
            <input type="text" class="input-target flex-grow" style="flex: 2;" placeholder="Target Website URL" value="${targetUrl}">
            <input type="number" class="input-weight" style="width: 100px; text-align: center;" placeholder="100" value="${weight}" min="0" max="100">
            <button class="btn btn-danger btn-row-del" style="width: 60px;">❌</button>
        `;
        
        row.querySelector('.btn-row-del').addEventListener('click', () => {
            row.remove();
            logToConsole("Campaign Target row removed dynamically.");
        });
        
        campaignRowsList.appendChild(row);
    }

    btnAddCampaignRow.addEventListener('click', () => {
        createCampaignRow();
    });

    // --- User Agent Weights Checker ---
    function updateWeightsSum() {
        const win = parseInt(weightWin.value, 10) || 0;
        const android = parseInt(weightAnd.value, 10) || 0;
        const ios = parseInt(weightIos.value, 10) || 0;
        const macos = parseInt(weightMac.value, 10) || 0;
        
        const sum = win + android + ios + macos;
        
        if (sum === 100) {
            lblWeightTotal.textContent = "Total Sum: 100% (Valid)";
            lblWeightTotal.className = "weight-total-badge text-green";
            btnStartAutomation.disabled = false;
        } else {
            lblWeightTotal.textContent = `Total Sum: ${sum}% (Must equal 100% to run automation)`;
            lblWeightTotal.className = "weight-total-badge text-red";
            btnStartAutomation.disabled = true;
        }
    }

    [weightWin, weightAnd, weightIos, weightMac].forEach(input => {
        input.addEventListener('input', updateWeightsSum);
    });

    function toggleKameleoProxyGroup() {
        const isKameleo = engineSelect.value === 'Kameleo';
        kameleoProxyTypeGroup.style.display = isKameleo ? 'block' : 'none';
    }

    engineSelect.addEventListener('change', toggleKameleoProxyGroup);

    // User Agent Mode Toggles (Single Select behavior)
    uaModePresetCheck.addEventListener('change', () => {
        if (uaModePresetCheck.checked) {
            uaModeCustomCheck.checked = false;
            toggleUaWidgetState();
        } else {
            uaModeCustomCheck.checked = true;
            toggleUaWidgetState();
        }
    });

    uaModeCustomCheck.addEventListener('change', () => {
        if (uaModeCustomCheck.checked) {
            uaModePresetCheck.checked = false;
            toggleUaWidgetState();
        } else {
            uaModePresetCheck.checked = true;
            toggleUaWidgetState();
        }
    });

    function toggleUaWidgetState() {
        const presetEnabled = uaModePresetCheck.checked;
        uaPresetOsSelect.disabled = !presetEnabled;

        const customEnabled = uaModeCustomCheck.checked;
        uaCustomOsSelect.disabled = !customEnabled;
        uaCustomList.disabled = !customEnabled;
    }

    // --- Load Configuration on Startup ---
    async function loadConfig() {
        try {
            const config = await window.electronAPI.loadConfig();
            
            // Global controls
            profileLimitInput.value = config.profile_run_limit || 10;
            loopModeCheck.checked = config.loop_mode !== false;
            profileLimitInput.disabled = false;
            modeSelect.value = config.execution_mode || "automation";
            engineSelect.value = config.active_engine || "AdsPower";
            
            if (config.kameleo_proxy_type) {
                kameleoProxyType.value = config.kameleo_proxy_type;
            }
            toggleKameleoProxyGroup();

            // APIs
            adspowerUrlInput.value = config.adspower_url;
            adspowerKeyInput.value = config.adspower_key;
            kameleoUrlInput.value = config.kameleo_url;
            kameleoKeyInput.value = config.kameleo_key;

            // Proxies
            proxyManualInput.value = config.proxy_manual_text;
            proxyApiKeyInput.value = config.proxy_api_key;
            proxyApiCountry.value = config.proxy_api_country;
            proxyApiCount.value = config.proxy_api_count;
            proxyApiRot.checked = config.proxy_api_rotation;
            proxyApiTtl.value = config.proxy_api_ttl;
            proxyApiTtlUnit.value = config.proxy_api_ttl_unit;
            proxyApiFormat.value = config.proxy_api_format;

            // User agents
            uaModePresetCheck.checked = (config.ua_mode === "preset");
            uaModeCustomCheck.checked = (config.ua_mode === "custom");
            uaPresetOsSelect.value = config.ua_preset_os;
            uaCustomOsSelect.value = config.ua_custom_os;
            uaCustomList.value = config.ua_custom_list;
            
            if (config.ua_weights) {
                weightWin.value = config.ua_weights.Windows || 50;
                weightAnd.value = config.ua_weights.Android || 20;
                weightIos.value = config.ua_weights.iOS || 15;
                weightMac.value = config.ua_weights.macOS || 15;
            }

            // Page stay times
            page1StayMinInput.value = config.page1_stay_min !== undefined ? config.page1_stay_min : 30;
            page1StayMaxInput.value = config.page1_stay_max !== undefined ? config.page1_stay_max : 40;
            page2StayMinInput.value = config.page2_stay_min !== undefined ? config.page2_stay_min : 40;
            page2StayMaxInput.value = config.page2_stay_max !== undefined ? config.page2_stay_max : 55;
            powerZoneCheck.checked = config.power_zone === true;
            advertiserFlowSelect.value = config.advertiser_flow === true ? "true" : "false";
            floatingButtonSelect.value = config.floating_button === true ? "true" : "false";

            // Campaigns
            campaignRowsList.innerHTML = '';
            if (config.campaigns && config.campaigns.length > 0) {
                config.campaigns.forEach(c => {
                    createCampaignRow(c.landing_url, c.target_url, c.weight !== undefined ? c.weight : 100);
                });
            } else {
                createCampaignRow("", "", 100);
            }

            toggleUaWidgetState();
            updateWeightsSum();
            refreshProxyStats();
            refreshProfileCount();

            logToConsole("Application state configurations loaded successfully.");
        } catch (e) {
            logToConsole(`Error loading configuration: ${e.message}`);
        }
    }

    // --- Profile & Proxy Stats Refreshers ---
    async function refreshProfileCount() {
        try {
            const count = await window.electronAPI.getProfileCount(
                adspowerUrlInput.value.trim(),
                adspowerKeyInput.value.trim(),
                kameleoUrlInput.value.trim(),
                kameleoKeyInput.value.trim()
            );
            lblTotalProfiles.textContent = count;
            logToConsole(`Dashboard: Counted ${count} total browser profiles across active local orchestrations.`);
        } catch (e) {
            lblTotalProfiles.textContent = "Error";
        }
    }

    async function refreshProxyStats() {
        try {
            const stats = await window.electronAPI.getProxyStats();
            lblProxyStats.textContent = `Total Active: ${stats.total} | Used in Session: ${stats.used} | Remaining Fresh: ${stats.remaining}`;
        } catch (e) {}
    }

    // --- Action Handlers ---

    // Verify AdsPower
    btnVerifyAdspower.addEventListener('click', async () => {
        const url = adspowerUrlInput.value.trim();
        const key = adspowerKeyInput.value.trim();
        logToConsole(`Testing AdsPower Local API connection on ${url}...`);
        btnVerifyAdspower.disabled = true;
        btnVerifyAdspower.textContent = "Verifying...";

        try {
            const res = await window.electronAPI.testBrowserConnection('adspower', url, key);
            btnVerifyAdspower.disabled = false;
            btnVerifyAdspower.textContent = "Verify AdsPower Connection";

            if (res.success) {
                logToConsole(`[SUCCESS] AdsPower Connection Successful: ${res.message}`);
                alert(`Successfully connected to AdsPower Local API!\n\nDetails: ${res.message}`);
                refreshProfileCount();
            } else {
                logToConsole(`[ERROR] AdsPower Connection Failed: ${res.message}`);
                alert(`Failed to connect to AdsPower Local API.\n\nError: ${res.message}`);
            }
        } catch (e) {
            btnVerifyAdspower.disabled = false;
            btnVerifyAdspower.textContent = "Verify AdsPower Connection";
            alert(`Connection failed: ${e.message}`);
        }
    });

    // Verify Kameleo
    btnVerifyKameleo.addEventListener('click', async () => {
        const url = kameleoUrlInput.value.trim();
        const key = kameleoKeyInput.value.trim();
        logToConsole(`Testing Kameleo Local API connection on ${url}...`);
        btnVerifyKameleo.disabled = true;
        btnVerifyKameleo.textContent = "Verifying...";

        try {
            const res = await window.electronAPI.testBrowserConnection('kameleo', url, key);
            btnVerifyKameleo.disabled = false;
            btnVerifyKameleo.textContent = "Verify Kameleo Connection";

            if (res.success) {
                logToConsole(`[SUCCESS] Kameleo Connection Successful: ${res.message}`);
                alert(`Successfully connected to Kameleo Local API!\n\nDetails: ${res.message}`);
                refreshProfileCount();
            } else {
                logToConsole(`[ERROR] Kameleo Connection Failed: ${res.message}`);
                alert(`Failed to connect to Kameleo Local API.\n\nError: ${res.message}`);
            }
        } catch (e) {
            btnVerifyKameleo.disabled = false;
            btnVerifyKameleo.textContent = "Verify Kameleo Connection";
            alert(`Connection failed: ${e.message}`);
        }
    });

    // Save API Configurations
    btnSaveApi.addEventListener('click', async () => {
        const configToSave = {
            adspower_url: adspowerUrlInput.value.trim(),
            adspower_key: adspowerKeyInput.value.trim(),
            kameleo_url: kameleoUrlInput.value.trim(),
            kameleo_key: kameleoKeyInput.value.trim()
        };
        await window.electronAPI.saveFullConfig(configToSave);
        logToConsole("API Center configuration saved successfully.");
        alert("API Integration endpoints and credentials saved successfully!");
        refreshProfileCount();
    });

    // Validate Manual Proxies
    btnValidateProxies.addEventListener('click', async () => {
        const rawText = proxyManualInput.value.trim();
        if (!rawText) {
            logToConsole("⚠️ No proxies provided to validate.");
            return;
        }

        logToConsole("Starting concurrent proxy validation. UI remains responsive...");
        btnValidateProxies.disabled = true;
        btnValidateProxies.textContent = "Validating Proxies...";

        try {
            const res = await window.electronAPI.validateProxies(rawText);
            btnValidateProxies.disabled = false;
            btnValidateProxies.textContent = "Validate & Filter Live Proxies";

            if (res.success) {
                logToConsole(`Proxy Validation Done: ${res.live.length} live, ${res.dead.length} dead/failed.`);
                proxyManualInput.value = res.liveText;
                
                // Save filtered proxies text
                await window.electronAPI.saveConfigKey("proxy_manual_text", res.liveText);
                
                refreshProxyStats();
                alert(`Proxy validation completed successfully!\n\nLive/Fresh: ${res.live.length}\nDead/Failed: ${res.dead.length}`);
            } else {
                logToConsole(`[ERROR] Proxy validation error: ${res.message}`);
                alert(`Error during proxy validation: ${res.message}`);
            }
        } catch (e) {
            btnValidateProxies.disabled = false;
            btnValidateProxies.textContent = "Validate & Filter Live Proxies";
            alert(`Validation failed: ${e.message}`);
        }
    });

    // Fetch GonzoProxy API
    btnFetchApiProxies.addEventListener('click', async () => {
        const apiKey = proxyApiKeyInput.value.trim();
        if (!apiKey) {
            logToConsole("⚠️ GonzoProxy API Key is required to fetch proxies.");
            return;
        }

        logToConsole("Requesting GonzoProxy API to generate fresh proxies...");
        btnFetchApiProxies.disabled = true;
        btnFetchApiProxies.textContent = "Fetching...";

        const count = parseInt(proxyApiCount.value, 10) || 5;
        const country = proxyApiCountry.value.trim() || "US";
        const rotation = proxyApiRot.checked;
        const ttl = parseInt(proxyApiTtl.value, 10) || 12;
        const ttlUnit = proxyApiTtlUnit.value;
        const formatType = proxyApiFormat.value;

        try {
            const res = await window.electronAPI.fetchApiProxies(
                apiKey, count, country, rotation, ttl, ttlUnit, formatType
            );
            btnFetchApiProxies.disabled = false;
            btnFetchApiProxies.textContent = "Generate & Fetch Proxies";

            if (res.success) {
                logToConsole(`[SUCCESS] GonzoProxy generated ${res.proxies.length} proxies successfully.`);
                
                // Append to manual textarea
                const currentText = proxyManualInput.value.trim();
                const newLines = res.proxies.map(p => typeof p === 'object' ? `${p.host}:${p.port}${p.user ? `:${p.user}:${p.password}` : ''}` : String(p));
                const updatedText = currentText ? (currentText + '\n' + newLines.join('\n')) : newLines.join('\n');
                
                proxyManualInput.value = updatedText;
                await window.electronAPI.saveConfigKey("proxy_manual_text", updatedText);
                
                // Save Gonzo Settings to config
                await window.electronAPI.saveFullConfig({
                    proxy_api_key: apiKey,
                    proxy_api_country: country,
                    proxy_api_count: count,
                    proxy_api_rotation: rotation,
                    proxy_api_ttl: ttl,
                    proxy_api_ttl_unit: ttlUnit,
                    proxy_api_format: formatType
                });

                refreshProxyStats();
                alert(`Successfully generated and loaded ${res.proxies.length} proxies from GonzoProxy API!`);
            } else {
                logToConsole(`[ERROR] GonzoProxy API Error: ${res.message}`);
                alert(`Failed to generate proxies from GonzoProxy API.\n\nError: ${res.message}`);
            }
        } catch (e) {
            btnFetchApiProxies.disabled = false;
            btnFetchApiProxies.textContent = "Generate & Fetch Proxies";
            alert(`Fetch failed: ${e.message}`);
        }
    });

    // Reset proxy rotation session
    btnResetProxySession.addEventListener('click', async () => {
        const stats = await window.electronAPI.resetProxySession();
        refreshProxyStats();
        logToConsole("🔄 Proxy rotation session history cleared. All active proxies marked as fresh.");
        alert("Proxy rotation session history has been successfully cleared!\nAll active proxies are now marked as fresh.");
    });

    btnSaveCampaigns.addEventListener('click', async () => {
        const rows = campaignRowsList.querySelectorAll('.campaign-row');
        const campaigns = [];
        let totalWeight = 0;
        
        rows.forEach(row => {
            const landing = row.querySelector('.input-landing').value.trim();
            const target = row.querySelector('.input-target').value.trim();
            const weight = parseInt(row.querySelector('.input-weight').value, 10) || 0;
            if (landing || target) {
                campaigns.push({ landing_url: landing, target_url: target, weight: weight });
                totalWeight += weight;
            }
        });

        await window.electronAPI.saveConfigKey("campaigns", campaigns);
        logToConsole(`Successfully saved ${campaigns.length} campaign target pairs to config.json. Total weight sum: ${totalWeight}%`);
        alert(`Successfully saved ${campaigns.length} campaign target pairs to configuration!\n\nTotal traffic weight: ${totalWeight}%`);
    });

    // Save User Agent Config
    btnSaveUa.addEventListener('click', async () => {
        const win = parseInt(weightWin.value, 10) || 0;
        const android = parseInt(weightAnd.value, 10) || 0;
        const ios = parseInt(weightIos.value, 10) || 0;
        const macos = parseInt(weightMac.value, 10) || 0;
        
        const sum = win + android + ios + macos;
        if (sum !== 100) {
            alert(`Invalid Weights: Total weights must equal exactly 100%.\nCurrent sum: ${sum}%`);
            return;
        }

        const configToSave = {
            ua_weights: { Windows: win, Android: android, iOS: ios, macOS: macos },
            ua_mode: uaModePresetCheck.checked ? "preset" : "custom",
            ua_preset_os: uaPresetOsSelect.value,
            ua_custom_os: uaCustomOsSelect.value,
            ua_custom_list: uaCustomList.value
        };

        await window.electronAPI.saveFullConfig(configToSave);
        logToConsole("User-Agent configurations saved successfully.");
        alert("User-Agent configurations and weight distributions saved successfully!");
    });

    // Save Automation Settings Config
    btnSaveAutomationSettings.addEventListener('click', async () => {
        const min1 = parseInt(page1StayMinInput.value, 10) || 0;
        const max1 = parseInt(page1StayMaxInput.value, 10) || 0;
        const min2 = parseInt(page2StayMinInput.value, 10) || 0;
        const max2 = parseInt(page2StayMaxInput.value, 10) || 0;

        if (max1 < min1 || max2 < min2) {
            alert("Invalid Durations: Maximum stay time must be greater than or equal to minimum stay time.");
            return;
        }

        const configToSave = {
            page1_stay_min: min1,
            page1_stay_max: max1,
            page2_stay_min: min2,
            page2_stay_max: max2,
            power_zone: powerZoneCheck.checked,
            advertiser_flow: advertiserFlowSelect.value === "true",
            floating_button: floatingButtonSelect.value === "true"
        };

        await window.electronAPI.saveFullConfig(configToSave);
        logToConsole(`Automation settings saved successfully. Page 1: ${min1}-${max1}s, Page 2: ${min2}-${max2}s. Power Zone: ${powerZoneCheck.checked}. Advertiser Flow: ${advertiserFlowSelect.value}. Floating Button: ${floatingButtonSelect.value}.`);
        alert("Automation settings saved successfully!");
    });

    // --- Automation Start / Stop Execution ---
    btnStartAutomation.addEventListener('click', async () => {
        // Validation check
        const stats = await window.electronAPI.getProxyStats();
        if (stats.total === 0) {
            logToConsole("⚠️ Error: Cannot start. No active validated proxies loaded in Proxy State.");
            alert("Error: Cannot start automation because no validated proxies are loaded in active state.");
            return;
        }

        // Lock UI buttons
        btnStartAutomation.disabled = true;
        btnStopAutomation.disabled = false;
        engineSelect.disabled = true;
        profileLimitInput.disabled = true;

        // Reset display stats
        lblCompleted.textContent = "0";
        lblFailed.textContent = "0";

        // Switch to dashboard console tab
        sidebarButtons.forEach(b => b.classList.remove('active'));
        document.getElementById('btn-tab-dashboard').classList.add('active');
        pagePanes.forEach(pane => pane.classList.remove('active'));
        document.getElementById('tab-dashboard').classList.add('active');

        // Clear console box
        consoleOutput.innerHTML = '';

        // Save current limit & engine variables before run
        const limitVal = parseInt(profileLimitInput.value, 10) || 10;
        const loopVal = loopModeCheck.checked;
        const execMode = modeSelect.value;
        const activeEngine = engineSelect.value;
        const kameleoProxyTypeVal = kameleoProxyType.value;
        
        await window.electronAPI.saveFullConfig({
            profile_run_limit: limitVal,
            loop_mode: loopVal,
            execution_mode: execMode,
            active_engine: activeEngine,
            kameleo_proxy_type: kameleoProxyTypeVal
        });

        logToConsole(`Launching ${execMode === "creation" ? "Profile Creation Only" : "Automation"} loop using ${activeEngine} API backend...`);

        try {
            const result = await window.electronAPI.startAutomation(activeEngine);
            logToConsole(`Runner finished execution: ${result}`);
        } catch (e) {
            logToConsole(`Runner execution crash: ${e.message}`);
        } finally {
            // Restore buttons
            btnStartAutomation.disabled = false;
            btnStopAutomation.disabled = true;
            btnStopAutomation.textContent = "■ STOP";
            engineSelect.disabled = false;
            profileLimitInput.disabled = false;
            
            refreshProfileCount();
            refreshProxyStats();
        }
    });

    btnStopAutomation.addEventListener('click', async () => {
        logToConsole("🛑 Initiating graceful shutdown... Finishing current runner before halt.");
        btnStopAutomation.disabled = true;
        btnStopAutomation.textContent = "Stopping...";
        await window.electronAPI.stopAutomation();
    });

    // --- IPC Log & Stats Subscriptions ---
    window.electronAPI.onAutomationLog((message) => {
        const line = document.createElement('div');
        line.textContent = message;
        consoleOutput.appendChild(line);
        consoleOutput.scrollTop = consoleOutput.scrollHeight;
    });

    window.electronAPI.onAutomationStats((stats) => {
        lblCompleted.textContent = stats.completed;
        const remaining = Math.max(0, stats.limit - (stats.completed + stats.failed));
        lblFailed.textContent = stats.failed + ' / ' + remaining;
    });

    window.electronAPI.onUpdateProxyText((text) => {
        proxyManualInput.value = text;
        refreshProxyStats();
    });

    // Loop mode listener
    loopModeCheck.addEventListener('change', () => {
        profileLimitInput.disabled = false;
    });

    // Initialize configuration
    loadConfig();
});


