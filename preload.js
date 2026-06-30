const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    loadConfig: () => ipcRenderer.invoke('load-config'),
    saveConfigKey: (key, value) => ipcRenderer.invoke('save-config-key', key, value),
    saveFullConfig: (config) => ipcRenderer.invoke('save-full-config', config),
    testBrowserConnection: (browserType, url, key) => ipcRenderer.invoke('test-browser-connection', browserType, url, key),
    getProfileCount: (apUrl, apKey, kamUrl, kamKey) => ipcRenderer.invoke('get-profile-count', apUrl, apKey, kamUrl, kamKey),
    validateProxies: (rawText) => ipcRenderer.invoke('validate-proxies', rawText),
    fetchApiProxies: (apiKey, count, country, rotation, ttl, ttlUnit, formatType) => 
        ipcRenderer.invoke('fetch-api-proxies', apiKey, count, country, rotation, ttl, ttlUnit, formatType),
    resetProxySession: () => ipcRenderer.invoke('reset-proxy-session'),
    getProxyStats: () => ipcRenderer.invoke('get-proxy-stats'),
    startAutomation: (activeEngine) => ipcRenderer.invoke('start-automation', activeEngine),
    stopAutomation: () => ipcRenderer.invoke('stop-automation'),
    
    // Log and Stats Listeners
    onAutomationLog: (callback) => {
        const subscription = (event, value) => callback(value);
        ipcRenderer.on('automation-log', subscription);
        return () => ipcRenderer.removeListener('automation-log', subscription);
    },
    onAutomationStats: (callback) => {
        const subscription = (event, value) => callback(value);
        ipcRenderer.on('automation-stats', subscription);
        return () => ipcRenderer.removeListener('automation-stats', subscription);
    },
    onUpdateProxyText: (callback) => {
        const subscription = (event, value) => callback(value);
        ipcRenderer.on('update-proxy-text', subscription);
        return () => ipcRenderer.removeListener('update-proxy-text', subscription);
    }
});
