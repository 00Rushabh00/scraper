/**
 * Export Manager Module
 * Handles data export in multiple formats
 */

import { Actor, Dataset, log } from 'apify';
import { Parser as Json2CsvParser } from 'json2csv';

export class ExportManager {
    constructor(options = {}) {
        this.outputFormats = options.outputFormats || ['json'];
    }

    async exportAll() {
        const dataset = await Dataset.open();
        const { items } = await dataset.getData();

        if (items.length === 0) {
            log.warning('No data to export');
            return;
        }

        log.info(`Exporting ${items.length} items`);

        for (const format of this.outputFormats) {
            try {
                await this.exportFormat(items, format);
            } catch (error) {
                log.error(`Failed to export ${format}`, { error: error.message });
            }
        }
    }

    async exportFormat(items, format) {
        switch (format.toLowerCase()) {
            case 'json':
                await this.exportJson(items);
                break;
            case 'csv':
                await this.exportCsv(items);
                break;
            case 'parquet':
                await this.exportParquet(items);
                break;
            default:
                log.warning(`Unknown format: ${format}`);
        }
    }

    async exportJson(items) {
        await Actor.setValue('OUTPUT_JSON', items);
        log.info('Exported JSON format');
    }

    async exportCsv(items) {
        const flatItems = items.map(item => this.flattenObject(item));
        
        const fields = this.getCsvFields(flatItems);
        const parser = new Json2CsvParser({ fields });
        const csv = parser.parse(flatItems);
        
        await Actor.setValue('OUTPUT_CSV', csv, { contentType: 'text/csv' });
        log.info('Exported CSV format');
    }

    async exportParquet(items) {
        try {
            const parquet = await import('parquetjs');
            
            const schema = new parquet.ParquetSchema({
                propertyId: { type: 'UTF8' },
                url: { type: 'UTF8' },
                listingType: { type: 'UTF8' },
                propertyType: { type: 'UTF8' },
                addressFull: { type: 'UTF8', optional: true },
                priceValue: { type: 'INT64', optional: true },
                priceDisplay: { type: 'UTF8', optional: true },
                bedrooms: { type: 'INT32', optional: true },
                bathrooms: { type: 'INT32', optional: true },
                carSpaces: { type: 'INT32', optional: true },
                description: { type: 'UTF8', optional: true },
                agentName: { type: 'UTF8', optional: true },
                agencyName: { type: 'UTF8', optional: true },
                scrapedAt: { type: 'UTF8' },
            });

            const rows = items.map(item => ({
                propertyId: item.propertyId || '',
                url: item.url || '',
                listingType: item.listingType || '',
                propertyType: item.propertyType || '',
                addressFull: item.address?.full || null,
                priceValue: item.price?.value || null,
                priceDisplay: item.price?.display || null,
                bedrooms: item.features?.bedrooms || null,
                bathrooms: item.features?.bathrooms || null,
                carSpaces: item.features?.carSpaces || null,
                description: item.description || null,
                agentName: item.agent?.name || null,
                agencyName: item.agency?.name || null,
                scrapedAt: item.scrapedAt || new Date().toISOString(),
            }));

            // Write to buffer
            const writer = await parquet.ParquetWriter.openFile(schema, '/tmp/output.parquet');
            for (const row of rows) {
                await writer.appendRow(row);
            }
            await writer.close();

            // Read and store
            const fs = await import('fs');
            const buffer = fs.readFileSync('/tmp/output.parquet');
            await Actor.setValue('OUTPUT_PARQUET', buffer, { contentType: 'application/octet-stream' });
            
            log.info('Exported Parquet format');
        } catch (error) {
            log.error('Parquet export failed', { error: error.message });
        }
    }

    flattenObject(obj, prefix = '') {
        const flat = {};
        
        for (const [key, value] of Object.entries(obj)) {
            const newKey = prefix ? `${prefix}_${key}` : key;
            
            if (value && typeof value === 'object' && !Array.isArray(value)) {
                Object.assign(flat, this.flattenObject(value, newKey));
            } else if (Array.isArray(value)) {
                flat[newKey] = JSON.stringify(value);
            } else {
                flat[newKey] = value;
            }
        }
        
        return flat;
    }

    getCsvFields(items) {
        const allKeys = new Set();
        items.forEach(item => {
            Object.keys(item).forEach(key => allKeys.add(key));
        });
        return Array.from(allKeys);
    }
}
