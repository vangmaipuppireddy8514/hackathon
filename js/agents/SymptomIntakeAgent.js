import { RiskAssessmentAgent } from './RiskAssessmentAgent.js';
import { RoutingAgent } from './RoutingAgent.js';
import { RecommendationAgent } from './RecommendationAgent.js';

export class SymptomIntakeAgent {
    constructor() {
        this.riskAgent = new RiskAssessmentAgent();
        this.routingAgent = new RoutingAgent();
        this.recommendationAgent = new RecommendationAgent();
    }

    /**
     * Processes raw patient data and coordinates other agents to build a full triage profile.
     * @param {Object} rawData { name, age, gender, symptoms, history }
     * @returns {Object} Complete patient profile with triage decisions
     */
    processPatient(rawData) {
        // 1. Risk Assessment
        const priority = this.riskAgent.evaluate(rawData.symptoms);

        // 2. Routing
        const department = this.routingAgent.route(priority, rawData.symptoms);

        // 3. Recommendation
        const recommendation = this.recommendationAgent.recommend(priority, department, rawData.symptoms);

        // Assemble Final Profile
        return {
            ...rawData,
            priority,
            department,
            recommendation
        };
    }
}
