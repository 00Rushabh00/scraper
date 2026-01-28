# Realestate.com.au Apify Actor - Complete Documentation

## Table of Contents
1. [Overview](#overview)
2. [Anti-Bot Protection Strategy](#anti-bot-protection-strategy)
3. [Project Structure](#project-structure)
4. [Input Configuration Reference](#input-configuration-reference)
5. [Output Schema](#output-schema)
6. [Deployment to Apify](#deployment-to-apify)
7. [Troubleshooting](#troubleshooting)

---

## Overview

This Apify Actor scrapes property listings from realestate.com.au with comprehensive anti-bot bypass measures. It supports three search modes (location, URL, sitemap), three listing types (buy, rent, sold), and three extraction levels (basic, standard, full).

### Key Features
- **Multi-mode Search**: Location-based, direct URL, or sitemap crawling
- **Flexible Filtering**: Property type, price range, bedrooms, bathrooms, keywords
- **Anti-Detection**: Browser fingerprinting, session rotation, Australian residential proxies
- **Multiple Exports**: JSON, CSV, Parquet formats
- **Checkpoint Resume**: Continue interrupted scrapes

---

## Anti-Bot Protection Strategy

### realestate.com.au Security Measures

The website employs sophisticated anti-bot protection:

1. **TLS Fingerprinting**: Validates browser-grade TLS handshakes
2. **JavaScript Challenges**: Hidden script validation via ArgonautExchange
3. **Rate Limiting**: Aggressive 429 responses for rapid requests
4. **Geographic Blocking**: Non-Australian traffic triggers captchas
5. **Cookie Validation**: Session freshness checks
6. **Behavioral Analysis**: Detects automation patterns

### Our Bypass Techniques

#### 1. Browser Fingerprinting (anti-detection.js)
```javascript
// Remove webdriver flag
Object.defineProperty(navigator, 'webdriver', { get: () => undefined });

// Mock plugins, languages, platform
// Override WebGL vendor/renderer
// Emulate Australian timezone and geolocation
```

#### 2. Header Configuration
```javascript
headers = {
    'accept-language': 'en-AU,en;q=0.9',
    'sec-ch-ua-platform': '"Windows"',
    // Full Chrome-like header set
}
```

#### 3. Session Management
- Rotate sessions every 30 requests (configurable)
- Random delays: 3-7 seconds between requests
- Low concurrency: 1-3 parallel pages

#### 4. Proxy Requirements
**CRITICAL**: Use Australian residential proxies only
```json
{
    "useApifyProxy": true,
    "apifyProxyGroups": ["RESIDENTIAL"],
    "apifyProxyCountry": "AU"
}
```

#### 5. Detection & Recovery
- Monitors for 429/403 responses
- Scans for captcha/challenge keywords
- Auto-retry with fresh session on block

---

## Project Structure

```
realestate-au-scraper/
├── .actor/
│   ├── actor.json           # Actor metadata
│   └── INPUT_SCHEMA.json    # Input configuration schema
├── src/
│   ├── main.js              # Entry point & crawler logic
│   ├── anti-detection.js    # Stealth & fingerprinting
│   ├── parser.js            # Data extraction
│   ├── url-builder.js       # Search URL construction
│   ├── browser-manager.js   # Browser configuration
│   ├── export-manager.js    # Multi-format export
│   └── state-manager.js     # Checkpoint handling
├── Dockerfile               # Build instructions
├── package.json             # Dependencies
└── README.md               # Documentation
```

---

## Input Configuration Reference

### Search Configuration

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `mode` | string | `location` | `location`, `url`, or `sitemap` |
| `locations` | array | Sydney | List of {suburb, state, postcode} |
| `urls` | array | [] | Direct property/search URLs |
| `listingType` | string | `buy` | `buy`, `rent`, or `sold` |

### Filters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `propertyTypes` | array | [] | house, apartment, townhouse, etc. |
| `priceMin` | integer | null | Minimum price (AUD) |
| `priceMax` | integer | null | Maximum price (AUD) |
| `bedroomsMin` | integer | null | Minimum bedrooms |
| `bedroomsMax` | integer | null | Maximum bedrooms |
| `bathroomsMin` | integer | null | Minimum bathrooms |
| `carSpacesMin` | integer | null | Minimum parking |
| `keywords` | string | null | Search keywords |
| `sortBy` | string | `relevance` | Sort order |

### Limits

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `maxListings` | integer | 50 | Max properties (0=unlimited) |
| `maxPages` | integer | 5 | Max pages per location |
| `extractionLevel` | string | `standard` | basic, standard, or full |

### Anti-Detection Settings

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `proxyConfiguration` | object | AU Residential | Proxy settings |
| `sessionRotationInterval` | integer | 30 | Rotate after N requests |
| `requestDelayMin` | integer | 3000 | Min delay (ms) |
| `requestDelayMax` | integer | 7000 | Max delay (ms) |
| `maxConcurrency` | integer | 3 | Parallel pages |
| `maxRetries` | integer | 3 | Retries per request |
| `retryOnBlock` | boolean | true | Auto-retry on block |

### Output Settings

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `outputFormats` | array | ["json"] | json, csv, parquet |
| `includeImages` | boolean | true | Extract image URLs |
| `includeFloorplans` | boolean | true | Extract floorplans |
| `includeAgentDetails` | boolean | true | Extract agent info |
| `resumeFromCheckpoint` | boolean | true | Resume capability |
| `debugMode` | boolean | false | Verbose logging |

---

## Output Schema

### Full Output Example
```json
{
  "propertyId": "149266552",
  "url": "https://www.realestate.com.au/property-house-vic-richmond-149266552",
  "listingType": "buy",
  "propertyType": "house",
  "address": {
    "street": "4 Manton Street",
    "suburb": "Richmond",
    "state": "VIC",
    "postcode": "3121",
    "full": "4 Manton Street, Richmond, VIC 3121"
  },
  "price": {
    "display": "$1,775,000",
    "value": 1775000,
    "isRange": false
  },
  "features": {
    "bedrooms": 3,
    "bathrooms": 2,
    "carSpaces": 2,
    "landSize": null,
    "hasStudy": true,
    "hasPool": false
  },
  "description": "Property description text...",
  "highlights": ["Walk to amenities", "Dual decks"],
  "media": {
    "imageCount": 13,
    "images": [{"url": "...", "isFloorplan": false}],
    "floorplanUrl": "...",
    "videoUrl": null
  },
  "agent": {
    "name": "Agent Name",
    "phone": "0414095248",
    "rating": 5.0,
    "reviewCount": 26
  },
  "agency": {
    "name": "Agency Name",
    "address": "57-59 Bridge Rd, RICHMOND"
  },
  "nbnType": "FTTC",
  "pageViews": 6027,
  "scrapedAt": "2024-12-08T10:30:00.000Z"
}
```

### Extraction Levels

| Level | Fields | Speed | Use Case |
|-------|--------|-------|----------|
| basic | ID, URL, address, price, beds/baths/cars | Fastest | Bulk scraping |
| standard | + description, images, agent/agency | Balanced | Most use cases |
| full | + NBN, views, schools, transport | Complete | Full analysis |

---

## Deployment to Apify

### Method 1: GitHub Integration (Recommended)

1. **Create GitHub Repository**
   ```bash
   cd realestate-au-scraper
   git init
   git add .
   git commit -m "Initial commit"
   git remote add origin https://github.com/YOUR_USERNAME/realestate-au-scraper.git
   git push -u origin main
   ```

2. **Connect to Apify**
   - Go to Apify Console → Actors → Create new
   - Select "Link to GitHub repository"
   - Authorize and select your repository
   - Set source path to `/` (root)
   - Click "Build"

3. **Configure Build**
   - Dockerfile: `Dockerfile`
   - Actor definition: `.actor/actor.json`

### Method 2: Apify CLI

1. **Install CLI**
   ```bash
   npm install -g apify-cli
   ```

2. **Login**
   ```bash
   apify login
   ```

3. **Push Actor**
   ```bash
   cd realestate-au-scraper
   apify push
   ```

### Method 3: ZIP Upload

1. Create ZIP file of entire project
2. Go to Apify Console → Actors → Create new
3. Select "Upload ZIP"
4. Upload and build

---

## Troubleshooting

### Error: 429 Too Many Requests

**Cause**: Rate limiting triggered

**Solutions**:
1. Increase `requestDelayMin` to 5000+ ms
2. Decrease `maxConcurrency` to 1
3. Use residential proxies with AU country
4. Reduce `sessionRotationInterval` to 20

### Error: 403 Forbidden

**Cause**: IP/session blocked

**Solutions**:
1. Ensure using Australian proxies
2. Enable `retryOnBlock: true`
3. Check proxy group is RESIDENTIAL
4. Wait 30 minutes before retry

### Error: Empty Data / Timeout

**Cause**: Page didn't load properly

**Solutions**:
1. Increase `navigationTimeout` to 90000
2. Enable `debugMode` to capture screenshots
3. Check if target URL format changed

### Error: Captcha Detected

**Cause**: Bot detection triggered

**Solutions**:
1. Use residential proxies only
2. Lower concurrency to 1
3. Increase delays significantly
4. Add random mouse movements (advanced)

### Best Practices for Stability

1. **Start Small**: Test with `maxListings: 10` first
2. **Conservative Settings**: Use defaults initially
3. **Monitor Logs**: Enable `debugMode` during development
4. **Respect Limits**: Don't scrape excessively
5. **Rotate IPs**: Use proxy rotation

---

## Legal Disclaimer

This tool is for educational and research purposes. Users are responsible for:
- Compliance with realestate.com.au Terms of Service
- Adherence to local data protection laws
- Ethical use of scraped data

Always check robots.txt and terms before scraping.

---

## Support

For issues or feature requests, create an issue on the GitHub repository.

**Version**: 1.0.0  
**Last Updated**: January 2026
