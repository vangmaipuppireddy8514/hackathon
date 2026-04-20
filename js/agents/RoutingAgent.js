export class RoutingAgent {
    /**
     * Determines the department based on symptoms and priority
     * @param {string} priority 
     * @param {string} symptoms 
     * @returns {string} Department Name
     */
    route(priority, symptoms) {
        const text = symptoms.toLowerCase();

        if (priority === 'Critical') {
            if (text.includes('chest pain') || text.includes('heart')) {
                return 'Cardiology Emergency';
            }
            if (text.includes('stroke') || text.includes('seizure') || text.includes('unconscious')) {
                return 'Neurology Emergency';
            }
            return 'General Emergency Unit';
        }

        if (priority === 'Moderate') {
            if (text.includes('fracture') || text.includes('broken')) {
                return 'Orthopedics';
            }
            if (text.includes('burn') || text.includes('cut')) {
                return 'Wound Care';
            }
            if (text.includes('abdominal')) {
                return 'Gastroenterology';
            }
            return 'General Physician';
        }

        // Low priority
        return 'Teleconsultation / OPD';
    }
}
