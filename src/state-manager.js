/**
 * State Manager Module
 * Handles checkpointing and resume functionality
 */

import { Actor, log } from 'apify';

export class StateManager {
    constructor(options = {}) {
        this.resumeFromCheckpoint = options.resumeFromCheckpoint !== false;
        this.checkpointKey = 'CHECKPOINT';
    }

    async loadCheckpoint() {
        if (!this.resumeFromCheckpoint) return null;

        try {
            const checkpoint = await Actor.getValue(this.checkpointKey);
            if (checkpoint) {
                log.info('Loaded checkpoint', checkpoint);
                return checkpoint;
            }
        } catch (error) {
            log.warning('Failed to load checkpoint', { error: error.message });
        }
        return null;
    }

    async saveCheckpoint(stats) {
        try {
            await Actor.setValue(this.checkpointKey, {
                ...stats,
                savedAt: new Date().toISOString(),
            });
            log.debug('Checkpoint saved', stats);
        } catch (error) {
            log.warning('Failed to save checkpoint', { error: error.message });
        }
    }

    async clearCheckpoint() {
        try {
            await Actor.setValue(this.checkpointKey, null);
            log.info('Checkpoint cleared');
        } catch (error) {
            log.warning('Failed to clear checkpoint', { error: error.message });
        }
    }
}
