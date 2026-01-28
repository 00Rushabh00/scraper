/**
 * Property Parser Module
 * Extracts property data from realestate.com.au pages
 */

import * as cheerio from 'cheerio';
import { log } from 'apify';

export class PropertyParser {
    constructor(options = {}) {
        this.extractionLevel = options.extractionLevel || 'standard';
        this.includeImages = options.includeImages !== false;
        this.includeFloorplans = options.includeFloorplans !== false;
        this.includeAgentDetails = options.includeAgentDetails !== false;
        this.maxImagesPerProperty = options.maxImagesPerProperty || 10;
    }

    async extractPropertyUrls(page) {
        const urls = await page.evaluate(() => {
            const links = [];
            const cards = document.querySelectorAll('[data-testid="listing-card"] a, .listing-result a, .residential-card a');
            
            cards.forEach(card => {
                const href = card.getAttribute('href');
                if (href && href.includes('/property-')) {
                    const fullUrl = href.startsWith('http') ? href : `https://www.realestate.com.au${href}`;
                    if (!links.includes(fullUrl)) {
                        links.push(fullUrl);
                    }
                }
            });
            
            return links;
        });

        return urls;
    }

    async getNextPageUrl(page, currentUrl) {
        const nextUrl = await page.evaluate(() => {
            const nextButton = document.querySelector('[data-testid="paginator-next-page"], a[rel="next"], .pagination__next a');
            return nextButton ? nextButton.href : null;
        });

        return nextUrl;
    }

    async extractPropertyData(page, url, level) {
        try {
            // Try to get data from ArgonautExchange JSON first (faster, more reliable)
            const jsonData = await this.extractArgonautData(page);
            
            if (jsonData) {
                return this.parseArgonautData(jsonData, url, level);
            }

            // Fallback to DOM parsing
            return await this.extractFromDOM(page, url, level);
        } catch (error) {
            log.error('Error extracting property data', { url, error: error.message });
            return null;
        }
    }

    async extractArgonautData(page) {
        const data = await page.evaluate(() => {
            // REA stores property data in window.ArgonautExchange
            if (window.ArgonautExchange) {
                return JSON.stringify(window.ArgonautExchange);
            }
            
            // Alternative: Look for JSON-LD data
            const jsonLdScript = document.querySelector('script[type="application/ld+json"]');
            if (jsonLdScript) {
                return jsonLdScript.textContent;
            }

            // Alternative: Look for __NEXT_DATA__
            const nextData = document.getElementById('__NEXT_DATA__');
            if (nextData) {
                return nextData.textContent;
            }

            return null;
        });

        if (data) {
            try {
                return JSON.parse(data);
            } catch {
                return null;
            }
        }
        return null;
    }

    parseArgonautData(data, url, level) {
        const property = {};
        
        // Extract property ID from URL
        const idMatch = url.match(/(\d+)(?:\?|$)/);
        property.propertyId = idMatch ? idMatch[1] : null;
        property.url = url;

        // Navigate through ArgonautExchange structure
        const listing = data?.rpiListing || data?.listingDetails || data?.props?.pageProps?.listing || data;

        if (!listing) {
            return this.createBasicProperty(url);
        }

        // Listing type
        property.listingType = this.determineListingType(listing, url);

        // Property type
        property.propertyType = listing.propertyType?.toLowerCase() || 
                               listing.channel?.toLowerCase() || 
                               this.extractPropertyTypeFromUrl(url);

        // Address
        property.address = this.parseAddress(listing);

        // Price
        property.price = this.parsePrice(listing);

        // Features (always included)
        property.features = this.parseFeatures(listing);

        // Standard level and above
        if (level === 'standard' || level === 'full') {
            property.description = listing.description || listing.headline || null;
            property.highlights = listing.highlights || listing.keyFeatures || [];
            
            if (this.includeImages) {
                property.media = this.parseMedia(listing);
            }
            
            if (this.includeAgentDetails) {
                property.agent = this.parseAgent(listing);
                property.agency = this.parseAgency(listing);
            }
        }

        // Full level only
        if (level === 'full') {
            property.nbnType = listing.nbn?.type || listing.internetConnection || null;
            property.pageViews = listing.views || listing.pageViews || null;
            property.inspectionTimes = listing.inspectionSchedule || listing.inspections || [];
            property.auctionDate = listing.auctionDate || listing.auction?.date || null;
            property.dateListed = listing.dateListed || listing.createdAt || null;
            property.dateUpdated = listing.dateUpdated || listing.modifiedAt || null;
            property.suburb = this.parseSuburbInfo(listing);
            property.schools = listing.nearbySchools || listing.schools || [];
            property.transport = listing.transport || listing.nearbyTransport || [];
        }

        return property;
    }

    async extractFromDOM(page, url, level) {
        const html = await page.content();
        const $ = cheerio.load(html);
        
        const property = {
            propertyId: url.match(/(\d+)(?:\?|$)/)?.[1] || null,
            url,
        };

        // Listing type
        property.listingType = this.determineListingTypeFromUrl(url);

        // Property type
        property.propertyType = this.extractPropertyTypeFromUrl(url);

        // Address
        property.address = {
            full: $('[data-testid="address"], .property-info-address, h1').first().text().trim() || null,
            street: null,
            suburb: null,
            state: null,
            postcode: null,
        };

        // Try to parse address components
        if (property.address.full) {
            const addressParts = this.parseAddressString(property.address.full);
            Object.assign(property.address, addressParts);
        }

        // Price
        const priceText = $('[data-testid="listing-details__summary-title"], .property-price, .listing-price').first().text().trim();
        property.price = this.parsePriceString(priceText);

        // Features
        property.features = {
            bedrooms: this.extractNumber($('[data-testid="property-features-feature-beds"], .property-feature__beds').text()),
            bathrooms: this.extractNumber($('[data-testid="property-features-feature-baths"], .property-feature__baths').text()),
            carSpaces: this.extractNumber($('[data-testid="property-features-feature-cars"], .property-feature__cars').text()),
            landSize: this.extractSize($('[data-testid="property-features-feature-land-size"]').text()),
            propertySize: this.extractSize($('[data-testid="property-features-feature-internal-size"]').text()),
        };

        // Standard and full levels
        if (level === 'standard' || level === 'full') {
            property.description = $('[data-testid="listing-details__description"], .listing-description').text().trim() || null;
            
            if (this.includeImages) {
                property.media = await this.extractMediaFromDOM($, page);
            }
            
            if (this.includeAgentDetails) {
                property.agent = this.extractAgentFromDOM($);
                property.agency = this.extractAgencyFromDOM($);
            }
        }

        return property;
    }

    determineListingType(listing, url) {
        if (url.includes('/sold/')) return 'sold';
        if (url.includes('/rent/')) return 'rent';
        if (url.includes('/buy/')) return 'buy';
        
        const channel = listing.channel || listing.listingType || '';
        if (channel.toLowerCase().includes('sold')) return 'sold';
        if (channel.toLowerCase().includes('rent')) return 'rent';
        return 'buy';
    }

    determineListingTypeFromUrl(url) {
        if (url.includes('/sold/')) return 'sold';
        if (url.includes('/rent/')) return 'rent';
        return 'buy';
    }

    extractPropertyTypeFromUrl(url) {
        const typeMatch = url.match(/property-(\w+)-/);
        return typeMatch ? typeMatch[1] : 'unknown';
    }

    parseAddress(listing) {
        const addr = listing.address || {};
        return {
            street: addr.streetAddress || addr.street || null,
            suburb: addr.suburb || addr.locality || null,
            state: addr.state || addr.region || null,
            postcode: addr.postcode || addr.postalCode || null,
            full: addr.display || 
                  [addr.streetAddress, addr.suburb, addr.state, addr.postcode].filter(Boolean).join(', ') ||
                  null,
        };
    }

    parseAddressString(addressStr) {
        // Pattern: "123 Street Name, Suburb, STATE 1234" or "123 Street Name, Suburb STATE 1234"
        const parts = addressStr.split(',').map(p => p.trim());
        
        if (parts.length >= 2) {
            const lastPart = parts[parts.length - 1];
            const statePostcodeMatch = lastPart.match(/([A-Z]{2,3})\s*(\d{4})/);
            
            return {
                street: parts[0],
                suburb: parts.length > 2 ? parts[1] : lastPart.replace(/\s*[A-Z]{2,3}\s*\d{4}/, '').trim(),
                state: statePostcodeMatch ? statePostcodeMatch[1] : null,
                postcode: statePostcodeMatch ? statePostcodeMatch[2] : null,
            };
        }
        
        return { street: null, suburb: null, state: null, postcode: null };
    }

    parsePrice(listing) {
        const priceObj = listing.price || listing.priceDetails || {};
        const displayPrice = priceObj.display || priceObj.displayPrice || priceObj.text || null;
        
        let numericValue = null;
        let isRange = false;
        
        if (displayPrice) {
            // Extract numeric value
            const priceMatch = displayPrice.replace(/,/g, '').match(/\$?([\d.]+)/g);
            if (priceMatch) {
                numericValue = parseInt(priceMatch[0].replace('$', ''));
                isRange = priceMatch.length > 1;
            }
        }

        return {
            display: displayPrice,
            value: numericValue,
            isRange,
            from: priceObj.from || null,
            to: priceObj.to || null,
        };
    }

    parsePriceString(priceText) {
        if (!priceText) return { display: null, value: null, isRange: false };
        
        const priceMatch = priceText.replace(/,/g, '').match(/\$?([\d.]+)/g);
        let value = null;
        let isRange = false;
        
        if (priceMatch) {
            value = parseInt(priceMatch[0].replace('$', ''));
            isRange = priceMatch.length > 1;
        }

        return {
            display: priceText,
            value,
            isRange,
        };
    }

    parseFeatures(listing) {
        const features = listing.features || listing.propertyFeatures || {};
        const general = features.general || [];
        
        return {
            bedrooms: features.bedrooms || features.beds || this.findFeatureValue(general, 'bed') || null,
            bathrooms: features.bathrooms || features.baths || this.findFeatureValue(general, 'bath') || null,
            carSpaces: features.carSpaces || features.parking || features.cars || this.findFeatureValue(general, 'car') || null,
            landSize: features.landSize || features.land || null,
            propertySize: features.buildingSize || features.internalArea || null,
            hasStudy: features.hasStudy || general.some(f => f.toLowerCase().includes('study')),
            hasPool: features.hasPool || general.some(f => f.toLowerCase().includes('pool')),
            hasAirCon: features.hasAirConditioning || general.some(f => f.toLowerCase().includes('air')),
            hasGarage: features.hasGarage || general.some(f => f.toLowerCase().includes('garage')),
        };
    }

    findFeatureValue(features, keyword) {
        for (const feature of features) {
            if (typeof feature === 'object' && feature.name?.toLowerCase().includes(keyword)) {
                return feature.value;
            }
            if (typeof feature === 'string' && feature.toLowerCase().includes(keyword)) {
                const match = feature.match(/(\d+)/);
                return match ? parseInt(match[1]) : null;
            }
        }
        return null;
    }

    parseMedia(listing) {
        const media = listing.media || {};
        const images = media.images || listing.images || [];
        
        const processedImages = images.slice(0, this.maxImagesPerProperty || images.length).map(img => ({
            url: img.uri || img.url || img,
            isFloorplan: img.type === 'floorplan' || (img.uri || img.url || '').toLowerCase().includes('floorplan'),
        }));

        return {
            imageCount: images.length,
            images: this.includeImages ? processedImages : [],
            floorplanUrl: this.includeFloorplans ? 
                (processedImages.find(img => img.isFloorplan)?.url || media.floorplan || null) : null,
            videoUrl: media.video || listing.video?.url || null,
            virtualTourUrl: media.virtualTour || listing.virtualTour?.url || null,
        };
    }

    async extractMediaFromDOM($, page) {
        const images = [];
        
        $('img[data-testid="gallery-image"], .property-image img, .gallery-image').each((i, el) => {
            if (i < this.maxImagesPerProperty) {
                const src = $(el).attr('src') || $(el).attr('data-src');
                if (src) {
                    images.push({
                        url: src,
                        isFloorplan: src.toLowerCase().includes('floorplan'),
                    });
                }
            }
        });

        return {
            imageCount: images.length,
            images,
            floorplanUrl: images.find(img => img.isFloorplan)?.url || null,
            videoUrl: null,
        };
    }

    parseAgent(listing) {
        const agent = listing.agents?.[0] || listing.agent || listing.lister || {};
        
        return {
            name: agent.name || agent.displayName || null,
            id: agent.id || agent.agentId || null,
            phone: agent.phone || agent.phoneNumber || null,
            email: agent.email || null,
            photo: agent.photo?.uri || agent.photoUrl || null,
            rating: agent.rating || agent.averageRating || null,
            reviewCount: agent.reviewCount || agent.numReviews || null,
        };
    }

    extractAgentFromDOM($) {
        return {
            name: $('[data-testid="agent-name"], .agent-name').first().text().trim() || null,
            phone: $('[data-testid="agent-phone"], .agent-phone a').first().attr('href')?.replace('tel:', '') || null,
            id: null,
            rating: null,
        };
    }

    parseAgency(listing) {
        const agency = listing.agency || listing.advertiser || {};
        
        return {
            name: agency.name || agency.businessName || null,
            id: agency.id || agency.agencyId || null,
            address: agency.address?.display || agency.address || null,
            phone: agency.phone || agency.phoneNumber || null,
            logo: agency.logo?.uri || agency.logoUrl || null,
        };
    }

    extractAgencyFromDOM($) {
        return {
            name: $('[data-testid="agency-name"], .agency-name').first().text().trim() || null,
            address: $('[data-testid="agency-address"], .agency-address').first().text().trim() || null,
            id: null,
        };
    }

    parseSuburbInfo(listing) {
        const suburb = listing.suburb || listing.localityInfo || {};
        
        return {
            name: suburb.name || null,
            medianPrice: suburb.medianPrice || null,
            demographics: suburb.demographics || null,
        };
    }

    extractNumber(text) {
        if (!text) return null;
        const match = text.match(/(\d+)/);
        return match ? parseInt(match[1]) : null;
    }

    extractSize(text) {
        if (!text) return null;
        const match = text.match(/([\d,]+)\s*(m²|sqm|ha|acres?)/i);
        if (match) {
            return {
                value: parseFloat(match[1].replace(',', '')),
                unit: match[2].toLowerCase(),
            };
        }
        return null;
    }

    extractSitemapUrls(content, listingType) {
        const urls = [];
        const urlPattern = /https:\/\/www\.realestate\.com\.au\/property-[^<\s]+/g;
        const matches = content.match(urlPattern) || [];
        
        for (const url of matches) {
            if (listingType === 'buy' && !url.includes('/sold/') && !url.includes('/rent/')) {
                urls.push(url);
            } else if (listingType === 'rent' && url.includes('/rent/')) {
                urls.push(url);
            } else if (listingType === 'sold' && url.includes('/sold/')) {
                urls.push(url);
            }
        }
        
        return urls;
    }

    createBasicProperty(url) {
        return {
            propertyId: url.match(/(\d+)(?:\?|$)/)?.[1] || null,
            url,
            listingType: this.determineListingTypeFromUrl(url),
            propertyType: this.extractPropertyTypeFromUrl(url),
            address: { full: null },
            price: { display: null, value: null },
            features: {},
            error: 'Could not extract data',
        };
    }
}
