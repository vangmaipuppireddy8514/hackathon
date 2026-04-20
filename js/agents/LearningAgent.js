export class LearningAgent {
    constructor() {
        this.storageKey = 'mediflow_queue';
    }

    /**
     * Retrieves the current patient queue from LocalStorage
     * @returns {Array} Array of patient objects
     */
    getQueue() {
        try {
            const data = localStorage.getItem(this.storageKey);
            return data ? JSON.parse(data) : [];
        } catch (e) {
            console.error('Error reading from LocalStorage:', e);
            return [];
        }
    }

    /**
     * Saves the queue to LocalStorage
     * @param {Array} queue 
     */
    saveQueue(queue) {
        try {
            localStorage.setItem(this.storageKey, JSON.stringify(queue));
        } catch (e) {
            console.error('Error saving to LocalStorage:', e);
        }
    }

    /**
     * Adds a new patient to the queue, sorted by priority.
     * Critical > Moderate > Low, then by timestamp (FIFO within priority)
     * @param {Object} patient 
     */
    addPatient(patient) {
        const queue = this.getQueue();
        patient.id = Date.now().toString();
        patient.timestamp = new Date().toISOString();
        
        queue.push(patient);
        
        // Sort queue
        this._sortQueue(queue);
        
        this.saveQueue(queue);
        return queue;
    }

    /**
     * Removes a patient by ID (e.g., when they are treated)
     */
    removePatient(patientId) {
        let queue = this.getQueue();
        queue = queue.filter(p => p.id !== patientId);
        this.saveQueue(queue);
        return queue;
    }

    /**
     * Internal sorting logic
     * Priority values: Critical=3, Moderate=2, Low=1
     */
    _sortQueue(queue) {
        const priorityScore = {
            'Critical': 3,
            'Moderate': 2,
            'Low': 1
        };

        queue.sort((a, b) => {
            // First by priority descending
            if (priorityScore[a.priority] !== priorityScore[b.priority]) {
                return priorityScore[b.priority] - priorityScore[a.priority];
            }
            // Then by timestamp ascending (oldest first)
            return new Date(a.timestamp) - new Date(b.timestamp);
        });
    }

    /**
     * Clears the entire queue
     */
    clearQueue() {
        this.saveQueue([]);
    }
}
