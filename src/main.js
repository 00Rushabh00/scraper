/**
 * Realestate.com.au Scraper - Main Entry Point
 * Apify Actor for scraping Australian real estate listings
 */

import { Actor, log } from 'apify';
import { PlaywrightCrawler, Dataset } from 'crawlee';
import { BrowserManager } from './browser-manager.js';
import { SearchUrlBuilder } from './url-builder.js';
import { PropertyParser } from './parser.js';
import { AntiDetection } from './anti-detection.js';
import { ExportManager } from './export-manager.js';
import { StateManager } from './state-manager.js';

await Actor.init();

// Get input configuration
const input = await Actor.getInput() ?? {};

const {
    mode = 'location',
    locations = [{ suburb: 'Sydney', state: 'NSW', postcode: '2000' }],
    urls = [],
    listingType = 'buy',
    propertyTypes = [],
    priceMin = null,
    priceMax = null,
    bedroomsMin = null,
    bedroomsMax = null,
    bathroomsMin = null,
    carSpacesMin = null,
    keywords = null,
    sortBy = 'relevance',
    maxListings = 50,
    maxPages = 5,
    extractionLevel = 'standard',
    includeImages = true,
    includeFloorplans = true,
    includeAgentDetails = true,
    maxImagesPerProperty = 10,
    proxyConfiguration = { useApifyProxy: true, apifyProxyGroups: ['RESIDENTIAL'], apifyProxyCountry: 'AU' },
    sessionRotationInterval = 30,
    requestDelayMin = 3000,
    requestDelayMax = 7000,
    maxConcurrency = 3,
    navigationTimeout = 60000,
    retryOnBlock = true,
    maxRetries = 3,
    resumeFromCheckpoint = true,
    outputFormats = ['json'],
    debugMode = false,
    customHeaders = {},
} = input;

// Configure logging
if (debugMode) {
    log.setLevel(log.LEVELS.DEBUG);
}

log.info('Starting Realestate.com.au Scraper', {
    mode,
    listingType,
    maxListings,
    extractionLevel,
});

// Initialize managers
const antiDetection = new AntiDetection({
    sessionRotationInterval,
    requestDelayMin,
    requestDelayMax,
    customHeaders,
});

const browserManager = new BrowserManager({
    proxyConfiguration,
    navigationTimeout,
    antiDetection,
    debugMode,
});

const urlBuilder = new SearchUrlBuilder({
    listingType,
    propertyTypes,
    priceMin,
    priceMax,
    bedroomsMin,
    bedroomsMax,
    bathroomsMin,
    carSpacesMin,
    keywords,
    sortBy,
});

const parser = new PropertyParser({
    extractionLevel,
    includeImages,
    includeFloorplans,
    includeAgentDetails,
    maxImagesPerProperty,
});

const stateManager = new StateManager({
    resumeFromCheckpoint,
});

const exportManager = new ExportManager({
    outputFormats,
});

// Stats tracking
const stats = {
    listingsScraped: 0,
    pagesProcessed: 0,
    errors: 0,
    blocked: 0,
    retries: 0,
};

// Build initial request queue
const requestQueue = await Actor.openRequestQueue();

// Load checkpoint if resuming
if (resumeFromCheckpoint) {
    await stateManager.loadCheckpoint();
}

// Generate start URLs based on mode
if (mode === 'location') {
    for (const location of locations) {
        const searchUrl = urlBuilder.buildSearchUrl(location);
        await requestQueue.addRequest({
            url: searchUrl,
            userData: {
                type: 'SEARCH_PAGE',
                location,
                page: 1,
            },
        });
    }
} else if (mode === 'url') {
    for (const url of urls) {
        const urlType = url.includes('/property-') ? 'PROPERTY_PAGE' : 'SEARCH_PAGE';
        await requestQueue.addRequest({
            url,
            userData: { type: urlType, page: 1 },
        });
    }
} else if (mode === 'sitemap') {
    await requestQueue.addRequest({
        url: 'https://www.realestate.com.au/sitemap.xml',
        userData: { type: 'SITEMAP' },
    });
}

// Configure proxy
const proxyConfig = await Actor.createProxyConfiguration(proxyConfiguration);

// Create crawler
const crawler = new PlaywrightCrawler({
    proxyConfiguration: proxyConfig,
    requestQueue,
    maxConcurrency,
    navigationTimeoutSecs: navigationTimeout / 1000,
    maxRequestRetries: maxRetries,
    
    // Browser launch options with stealth
    launchContext: {
        launchOptions: {
            headless: true,
            args: [
                '--disable-blink-features=AutomationControlled',
                '--disable-dev-shm-usage',
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-web-security',
                '--disable-features=IsolateOrigins,site-per-process',
            ],
        },
    },

    // Pre-navigation hook for anti-detection
    preNavigationHooks: [
        async ({ page, request }) => {
            await antiDetection.applyStealthMeasures(page);
            await antiDetection.setAustralianHeaders(page, customHeaders);
            
            // Random delay before navigation
            const delay = antiDetection.getRandomDelay();
            log.debug(`Waiting ${delay}ms before navigation`);
            await new Promise(r => setTimeout(r, delay));
        },
    ],

    // Request handler
    requestHandler: async ({ page, request, response, crawler: crawlerInstance }) => {
        const { type, location, page: pageNum } = request.userData;
        
        log.info(`Processing ${type}: ${request.url}`);

        // Check for blocks/captchas
        const isBlocked = await antiDetection.detectBlock(page, response);
        if (isBlocked) {
            stats.blocked++;
            log.warning('Detected block/captcha, rotating session...');
            
            if (retryOnBlock) {
                stats.retries++;
                await antiDetection.rotateSession();
                throw new Error('Blocked - retrying with new session');
            }
            return;
        }

        // Handle different page types
        if (type === 'SITEMAP') {
            await handleSitemap(page, requestQueue);
        } else if (type === 'SEARCH_PAGE') {
            await handleSearchPage(page, request, requestQueue, pageNum, location);
        } else if (type === 'PROPERTY_PAGE') {
            await handlePropertyPage(page, request);
        }

        // Save checkpoint periodically
        if (stats.listingsScraped % 10 === 0) {
            await stateManager.saveCheckpoint(stats);
        }

        // Check if we've reached the limit
        if (maxListings > 0 && stats.listingsScraped >= maxListings) {
            log.info(`Reached maximum listings limit (${maxListings})`);
            await crawlerInstance.autoscaledPool?.abort();
        }
    },

    // Error handler
    failedRequestHandler: async ({ request, error }) => {
        stats.errors++;
        log.error(`Request failed: ${request.url}`, { error: error.message });
        
        if (debugMode) {
            await Actor.setValue(`error-${Date.now()}`, {
                url: request.url,
                error: error.message,
                stack: error.stack,
            });
        }
    },
});

// Handler functions
async function handleSitemap(page, queue) {
    const content = await page.content();
    const sitemapUrls = parser.extractSitemapUrls(content, listingType);
    
    for (const url of sitemapUrls.slice(0, maxListings || 1000)) {
        await queue.addRequest({
            url,
            userData: { type: 'PROPERTY_PAGE' },
        });
    }
    log.info(`Added ${sitemapUrls.length} URLs from sitemap`);
}

async function handleSearchPage(page, request, queue, pageNum, location) {
    stats.pagesProcessed++;
    
    // Wait for listings to load
    await page.waitForSelector('[data-testid="listing-card"]', { timeout: 30000 }).catch(() => {});
    
    // Extract property URLs from search results
    const propertyUrls = await parser.extractPropertyUrls(page);
    
    log.info(`Found ${propertyUrls.length} properties on page ${pageNum}`);
    
    // Add property pages to queue
    for (const url of propertyUrls) {
        if (maxListings > 0 && stats.listingsScraped >= maxListings) break;
        
        await queue.addRequest({
            url,
            userData: { type: 'PROPERTY_PAGE' },
        });
    }
    
    // Handle pagination
    if (pageNum < maxPages || maxPages === 0) {
        const nextPageUrl = await parser.getNextPageUrl(page, request.url);
        if (nextPageUrl) {
            await queue.addRequest({
                url: nextPageUrl,
                userData: {
                    type: 'SEARCH_PAGE',
                    location,
                    page: pageNum + 1,
                },
            });
        }
    }
}

async function handlePropertyPage(page, request) {
    // Wait for property data to load
    await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {});
    
    // Extract property data
    const propertyData = await parser.extractPropertyData(page, request.url, extractionLevel);
    
    if (propertyData) {
        propertyData.scrapedAt = new Date().toISOString();
        
        // Push to dataset
        await Dataset.pushData(propertyData);
        stats.listingsScraped++;
        
        log.info(`Scraped property: ${propertyData.address?.full || request.url}`, {
            price: propertyData.price?.display,
            beds: propertyData.features?.bedrooms,
        });
    }
}

// Run the crawler
try {
    await crawler.run();
} catch (error) {
    log.error('Crawler failed', { error: error.message });
}

// Export data in requested formats
log.info('Exporting data...');
await exportManager.exportAll();

// Save final stats
const finalStats = {
    ...stats,
    completedAt: new Date().toISOString(),
    runtime: process.uptime(),
};

await Actor.setValue('STATS', finalStats);
log.info('Scraping completed', finalStats);

await Actor.exit();
