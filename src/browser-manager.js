/**
 * Browser Manager Module
 * Handles browser lifecycle and proxy configuration
 */

import { log } from 'apify';

export class BrowserManager {
    constructor(options = {}) {
        this.proxyConfiguration = options.proxyConfiguration;
        this.navigationTimeout = options.navigationTimeout || 60000;
        this.antiDetection = options.antiDetection;
        this.debugMode = options.debugMode || false;
    }

    getLaunchOptions() {
        return {
            headless: true,
            args: [
                '--disable-blink-features=AutomationControlled',
                '--disable-dev-shm-usage',
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-web-security',
                '--disable-features=IsolateOrigins,site-per-process',
                '--disable-site-isolation-trials',
                '--disable-features=BlockInsecurePrivateNetworkRequests',
                '--ignore-certificate-errors',
                '--allow-running-insecure-content',
                '--disable-background-timer-throttling',
                '--disable-backgrounding-occluded-windows',
                '--disable-renderer-backgrounding',
                '--window-size=1920,1080',
                '--lang=en-AU',
            ],
            ignoreHTTPSErrors: true,
        };
    }

    async takeErrorScreenshot(page, name) {
        if (this.debugMode) {
            try {
                const screenshot = await page.screenshot({ fullPage: true });
                const { Actor } = await import('apify');
                await Actor.setValue(`screenshot-${name}-${Date.now()}`, screenshot, { contentType: 'image/png' });
                log.info(`Saved error screenshot: ${name}`);
            } catch (e) {
                log.warning('Failed to save screenshot', { error: e.message });
            }
        }
    }
}
