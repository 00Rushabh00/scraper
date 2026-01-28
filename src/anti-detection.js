/**
 * Anti-Detection Module
 * Implements stealth measures to bypass realestate.com.au anti-bot protection
 */

import UserAgent from 'user-agents';
import { log } from 'apify';

export class AntiDetection {
    constructor(options = {}) {
        this.sessionRotationInterval = options.sessionRotationInterval || 30;
        this.requestDelayMin = options.requestDelayMin || 3000;
        this.requestDelayMax = options.requestDelayMax || 7000;
        this.customHeaders = options.customHeaders || {};
        this.requestCount = 0;
        this.sessionId = this.generateSessionId();
        this.userAgentGenerator = new UserAgent({ deviceCategory: 'desktop' });
        this.currentUserAgent = this.userAgentGenerator.toString();
    }

    generateSessionId() {
        return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    async rotateSession() {
        this.sessionId = this.generateSessionId();
        this.currentUserAgent = this.userAgentGenerator.toString();
        this.requestCount = 0;
        log.info('Session rotated', { sessionId: this.sessionId });
    }

    shouldRotateSession() {
        return this.requestCount >= this.sessionRotationInterval;
    }

    getRandomDelay() {
        return Math.floor(
            Math.random() * (this.requestDelayMax - this.requestDelayMin) + this.requestDelayMin
        );
    }

    async applyStealthMeasures(page) {
        this.requestCount++;

        if (this.shouldRotateSession()) {
            await this.rotateSession();
        }

        // Override navigator properties to appear as real browser
        await page.addInitScript(() => {
            // Remove webdriver flag
            Object.defineProperty(navigator, 'webdriver', {
                get: () => undefined,
            });

            // Mock plugins
            Object.defineProperty(navigator, 'plugins', {
                get: () => [
                    { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer' },
                    { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai' },
                    { name: 'Native Client', filename: 'internal-nacl-plugin' },
                ],
            });

            // Mock languages
            Object.defineProperty(navigator, 'languages', {
                get: () => ['en-AU', 'en-GB', 'en-US', 'en'],
            });

            // Mock platform
            Object.defineProperty(navigator, 'platform', {
                get: () => 'Win32',
            });

            // Mock hardware concurrency
            Object.defineProperty(navigator, 'hardwareConcurrency', {
                get: () => 8,
            });

            // Mock device memory
            Object.defineProperty(navigator, 'deviceMemory', {
                get: () => 8,
            });

            // Override permissions query
            const originalQuery = window.navigator.permissions.query;
            window.navigator.permissions.query = (parameters) => (
                parameters.name === 'notifications' ?
                    Promise.resolve({ state: Notification.permission }) :
                    originalQuery(parameters)
            );

            // Mock chrome runtime
            window.chrome = {
                runtime: {},
                loadTimes: function() {},
                csi: function() {},
                app: {},
            };

            // Override toString for functions
            const originalFunction = Function.prototype.toString;
            Function.prototype.toString = function() {
                if (this === window.navigator.permissions.query) {
                    return 'function query() { [native code] }';
                }
                return originalFunction.call(this);
            };

            // Mock WebGL vendor/renderer
            const getParameter = WebGLRenderingContext.prototype.getParameter;
            WebGLRenderingContext.prototype.getParameter = function(parameter) {
                if (parameter === 37445) {
                    return 'Intel Inc.';
                }
                if (parameter === 37446) {
                    return 'Intel Iris OpenGL Engine';
                }
                return getParameter.call(this, parameter);
            };
        });

        // Set viewport to common resolution
        await page.setViewportSize({
            width: 1920,
            height: 1080,
        });

        // Emulate timezone
        await page.emulateTimezone('Australia/Sydney');

        // Emulate geolocation (Sydney)
        await page.context().setGeolocation({
            latitude: -33.8688,
            longitude: 151.2093,
        });
    }

    async setAustralianHeaders(page, additionalHeaders = {}) {
        const headers = {
            'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
            'accept-language': 'en-AU,en;q=0.9,en-GB;q=0.8,en-US;q=0.7',
            'accept-encoding': 'gzip, deflate, br',
            'cache-control': 'max-age=0',
            'sec-ch-ua': '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"',
            'sec-ch-ua-mobile': '?0',
            'sec-ch-ua-platform': '"Windows"',
            'sec-fetch-dest': 'document',
            'sec-fetch-mode': 'navigate',
            'sec-fetch-site': 'none',
            'sec-fetch-user': '?1',
            'upgrade-insecure-requests': '1',
            'user-agent': this.currentUserAgent,
            ...additionalHeaders,
            ...this.customHeaders,
        };

        await page.setExtraHTTPHeaders(headers);
    }

    async detectBlock(page, response) {
        // Check HTTP status
        if (response && response.status() === 429) {
            log.warning('Rate limited (429)');
            return true;
        }

        if (response && response.status() === 403) {
            log.warning('Access forbidden (403)');
            return true;
        }

        // Check for captcha/challenge pages
        const pageContent = await page.content();
        
        const blockIndicators = [
            'captcha',
            'challenge',
            'blocked',
            'access denied',
            'unusual traffic',
            'verify you are human',
            'security check',
            'robot',
            'automated',
            'rate limit',
            'too many requests',
            'cloudflare',
            'ddos-guard',
            'incapsula',
            'distil',
            'datadome',
            'perimeterx',
        ];

        const lowerContent = pageContent.toLowerCase();
        for (const indicator of blockIndicators) {
            if (lowerContent.includes(indicator)) {
                log.warning(`Block indicator found: ${indicator}`);
                return true;
            }
        }

        // Check for empty or minimal content
        const textContent = await page.evaluate(() => document.body?.innerText || '');
        if (textContent.length < 500) {
            log.warning('Page content suspiciously short');
            return true;
        }

        return false;
    }

    async humanLikeScroll(page) {
        // Simulate human-like scrolling behavior
        const scrollHeight = await page.evaluate(() => document.body.scrollHeight);
        let currentPosition = 0;
        
        while (currentPosition < scrollHeight) {
            const scrollStep = Math.floor(Math.random() * 300) + 100;
            currentPosition += scrollStep;
            
            await page.evaluate((pos) => window.scrollTo(0, pos), currentPosition);
            await new Promise(r => setTimeout(r, Math.random() * 200 + 50));
        }
    }

    async randomMouseMovement(page) {
        // Simulate random mouse movements
        const moves = Math.floor(Math.random() * 5) + 3;
        
        for (let i = 0; i < moves; i++) {
            const x = Math.floor(Math.random() * 800) + 100;
            const y = Math.floor(Math.random() * 600) + 100;
            
            await page.mouse.move(x, y, { steps: Math.floor(Math.random() * 10) + 5 });
            await new Promise(r => setTimeout(r, Math.random() * 300 + 100));
        }
    }
}
