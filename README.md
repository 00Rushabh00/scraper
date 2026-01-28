# Realestate.com.au Scraper

Extract property listings from realestate.com.au at scale. Get comprehensive data including prices, property features, images, agent details, and more.

## Features

- **Multiple Search Modes**: Search by location, direct URLs, or full sitemap crawl
- **All Listing Types**: For Sale, For Rent, and Recently Sold properties
- **Property Type Filters**: Houses, Apartments, Townhouses, Land, Rural, and more
- **Price & Bedroom Filters**: Narrow down by price range and bedroom count
- **Media Extraction**: Property images, floorplans, and video URLs
- **Agent & Agency Data**: Contact details, ratings, and agency information
- **Multiple Export Formats**: JSON, CSV, and Parquet
- **Resume Support**: Continue from checkpoint for large-scale scrapes
- **Anti-Detection**: Session rotation and request delays built-in

## Input Configuration

See `INPUT_SCHEMA.json` for complete input options. Example:

```json
{
    "mode": "location",
    "locations": [
        {
            "suburb": "Sydney",
            "state": "NSW",
            "postcode": "2000"
        }
    ],
    "listingType": "buy",
    "maxListings": 100,
    "extractionLevel": "standard",
    "proxyConfiguration": {
        "useApifyProxy": true,
        "apifyProxyGroups": ["RESIDENTIAL"],
        "apifyProxyCountry": "AU"
    }
}
```

## Output

Each property listing contains:

- Property ID and URL
- Listing type (buy/rent/sold)
- Property type (house, apartment, etc.)
- Full address details
- Price information
- Features (bedrooms, bathrooms, car spaces)
- Description and highlights
- Images and floorplans
- Agent and agency details

## Anti-Bot Bypass

This scraper implements multiple techniques to bypass realestate.com.au's anti-bot protection:

1. **Browser Fingerprinting**: Mimics real Chrome browser signatures
2. **Australian Proxies**: Uses residential Australian IPs
3. **Session Rotation**: Rotates browser sessions periodically
4. **Human-like Delays**: Random delays between requests
5. **Header Spoofing**: Australian locale headers

## Cost Optimization

- Use `basic` extraction level for high-volume scraping (~30% savings)
- Increase request delays for better success rate
- Use lower concurrency (1-2) for better stability

## License

ISC
