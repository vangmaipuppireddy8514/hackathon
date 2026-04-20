export class RecommendationAgent {
    /**
     * Recommends immediate next steps
     * @param {string} priority 
     * @param {string} department 
     * @param {string} symptoms 
     * @returns {string} Recommendation text
     */
    recommend(priority, department, symptoms) {
        const text = symptoms.toLowerCase();

        if (priority === 'Critical') {
            if (department === 'Cardiology Emergency') {
                return 'Immediate ECG, Trop-T test, and oxygen support.';
            }
            if (department === 'Neurology Emergency') {
                return 'Stat CT Brain, check vitals, prepare for intervention.';
            }
            return 'Immediate triage bed, IV access, and stat blood work.';
        }

        if (priority === 'Moderate') {
            if (department === 'Orthopedics') {
                return 'X-Ray of affected area, immobilize, pain management.';
            }
            if (text.includes('infection') || text.includes('fever')) {
                return 'CBC Blood test, isolate if contagious, antipyretics.';
            }
            return 'Check vitals, await physician evaluation.';
        }

        // Low
        return 'Rest, hydration, and scheduled consultation.';
    }
}
