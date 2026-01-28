/**
 * URL Builder Module
 * Constructs search URLs for realestate.com.au
 */

export class SearchUrlBuilder {
    constructor(options = {}) {
        this.listingType = options.listingType || 'buy';
        this.propertyTypes = options.propertyTypes || [];
        this.priceMin = options.priceMin;
        this.priceMax = options.priceMax;
        this.bedroomsMin = options.bedroomsMin;
        this.bedroomsMax = options.bedroomsMax;
        this.bathroomsMin = options.bathroomsMin;
        this.carSpacesMin = options.carSpacesMin;
        this.keywords = options.keywords;
        this.sortBy = options.sortBy || 'relevance';
        this.baseUrl = 'https://www.realestate.com.au';
    }

    buildSearchUrl(location) {
        const { suburb, state, postcode } = location;
        
        // Build location slug
        const locationSlug = this.buildLocationSlug(suburb, state, postcode);
        
        // Determine listing path
        const listingPath = this.getListingPath();
        
        // Build URL
        let url = `${this.baseUrl}/${listingPath}/in-${locationSlug}/list-1`;
        
        // Add query parameters
        const params = this.buildQueryParams();
        if (params) {
            url += `?${params}`;
        }
        
        return url;
    }

    buildLocationSlug(suburb, state, postcode) {
        const parts = [];
        
        if (suburb) {
            parts.push(suburb.toLowerCase().replace(/\s+/g, '+'));
        }
        if (state) {
            parts.push(state.toLowerCase());
        }
        if (postcode) {
            parts.push(postcode);
        }
        
        return parts.join('+') || 'sydney+nsw+2000';
    }

    getListingPath() {
        switch (this.listingType) {
            case 'rent':
                return 'rent';
            case 'sold':
                return 'sold';
            default:
                return 'buy';
        }
    }

    buildQueryParams() {
        const params = new URLSearchParams();
        
        // Property types
        if (this.propertyTypes.length > 0) {
            params.set('propertyTypes', this.propertyTypes.join(','));
        }
        
        // Price range
        if (this.priceMin) {
            params.set('priceMin', this.priceMin.toString());
        }
        if (this.priceMax) {
            params.set('priceMax', this.priceMax.toString());
        }
        
        // Bedrooms
        if (this.bedroomsMin) {
            params.set('numBeds', this.bedroomsMin.toString());
        }
        if (this.bedroomsMax) {
            params.set('maxBeds', this.bedroomsMax.toString());
        }
        
        // Bathrooms
        if (this.bathroomsMin) {
            params.set('numBaths', this.bathroomsMin.toString());
        }
        
        // Car spaces
        if (this.carSpacesMin) {
            params.set('numParkingSpaces', this.carSpacesMin.toString());
        }
        
        // Keywords
        if (this.keywords) {
            params.set('keywords', this.keywords);
        }
        
        // Sort order
        if (this.sortBy && this.sortBy !== 'relevance') {
            const sortMap = {
                'price-asc': 'price-asc',
                'price-desc': 'price-desc',
                'date-desc': 'new-desc',
                'date-asc': 'new-asc',
            };
            params.set('sortType', sortMap[this.sortBy] || 'relevance');
        }
        
        const paramString = params.toString();
        return paramString || null;
    }

    buildPaginatedUrl(baseUrl, page) {
        // Replace list-N pattern or append it
        if (baseUrl.includes('/list-')) {
            return baseUrl.replace(/\/list-\d+/, `/list-${page}`);
        }
        
        const urlObj = new URL(baseUrl);
        const pathParts = urlObj.pathname.split('/').filter(Boolean);
        pathParts.push(`list-${page}`);
        urlObj.pathname = '/' + pathParts.join('/');
        
        return urlObj.toString();
    }
}
