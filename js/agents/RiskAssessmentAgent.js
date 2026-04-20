export class RiskAssessmentAgent {
    constructor() {
        // Simple rule-based keyword mapping
        this.criticalKeywords = [
            'chest pain', 'heart attack', 'stroke', 'breathing', 'shortness of breath', 
            'unconscious', 'bleeding heavily', 'seizure', 'choking', 'anaphylaxis'
        ];
        
        this.moderateKeywords = [
            'fever', 'fracture', 'broken', 'vomiting', 'dizziness', 'migraine', 
            'cut', 'burn', 'abdominal pain', 'infection'
        ];
    }

    /**
     * Evaluates severity based on symptoms
     * @param {string} symptoms 
     * @returns {string} 'Critical', 'Moderate', or 'Low'
     */
    evaluate(symptoms) {
        const text = symptoms.toLowerCase();

        // Check for Critical
        if (this.criticalKeywords.some(kw => text.includes(kw))) {
            return 'Critical';
        }

        // Check for Moderate
        if (this.moderateKeywords.some(kw => text.includes(kw))) {
            return 'Moderate';
        }

        // Default to Low
        return 'Low';
    }
}
