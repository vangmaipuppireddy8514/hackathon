import { SymptomIntakeAgent } from './agents/SymptomIntakeAgent.js';
import { LearningAgent } from './agents/LearningAgent.js';

class AppController {
    constructor() {
        this.intakeAgent = new SymptomIntakeAgent();
        this.learningAgent = new LearningAgent();

        // DOM Elements
        this.form = document.getElementById('intake-form');
        this.queueContainer = document.getElementById('patient-queue');
        this.statTotal = document.getElementById('stat-total');
        this.statCritical = document.getElementById('stat-critical');

        this.init();
    }

    init() {
        this.bindEvents();
        this.renderQueue();
    }

    bindEvents() {
        this.form.addEventListener('submit', (e) => {
            e.preventDefault();
            this.handleSubmission();
        });

        // Event delegation for action buttons
        this.queueContainer.addEventListener('click', (e) => {
            const btn = e.target.closest('.btn-icon');
            if (btn) {
                const id = btn.dataset.id;
                this.handleResolve(id);
            }
        });
    }

    handleSubmission() {
        // Gather data
        const rawData = {
            name: document.getElementById('patientName').value,
            age: document.getElementById('patientAge').value,
            gender: document.getElementById('patientGender').value,
            symptoms: document.getElementById('symptoms').value,
            history: document.getElementById('history').value
        };

        // Process through Intake Agent
        const triagedPatient = this.intakeAgent.processPatient(rawData);

        // Save to Learning Agent (Queue)
        this.learningAgent.addPatient(triagedPatient);

        // Reset form and update UI
        this.form.reset();
        this.renderQueue();
    }

    handleResolve(id) {
        // Remove from queue
        this.learningAgent.removePatient(id);
        this.renderQueue();
    }

    renderQueue() {
        const queue = this.learningAgent.getQueue();
        
        // Update Stats
        this.statTotal.textContent = queue.length;
        this.statCritical.textContent = queue.filter(p => p.priority === 'Critical').length;

        // Render UI
        if (queue.length === 0) {
            this.queueContainer.innerHTML = `
                <div class="empty-state">
                    <span class="material-icons-round">inbox</span>
                    <p>No patients in queue. Awaiting intake.</p>
                </div>
            `;
            return;
        }

        this.queueContainer.innerHTML = queue.map(patient => `
            <div class="patient-card status-${patient.priority.toLowerCase()}">
                <div class="col-patient patient-info">
                    <span class="patient-name">${patient.name}</span>
                    <span class="patient-meta">${patient.age} yrs • ${patient.gender}</span>
                </div>
                
                <div class="col-priority priority-badge-wrapper">
                    <div class="priority-badge priority-${patient.priority.toLowerCase()}">
                        <span class="material-icons-round">
                            ${patient.priority === 'Critical' ? 'warning' : patient.priority === 'Moderate' ? 'info' : 'check_circle'}
                        </span>
                        ${patient.priority}
                    </div>
                </div>

                <div class="col-symptoms symptoms-text" title="${patient.symptoms}">
                    ${patient.symptoms}
                </div>

                <div class="col-department department-routing">
                    <div class="dept-name">
                        <span class="material-icons-round">local_hospital</span>
                        ${patient.department}
                    </div>
                    <div class="recommendation">${patient.recommendation}</div>
                </div>

                <div class="col-action action-btn">
                    <button class="btn-icon" data-id="${patient.id}" title="Mark as Treated">
                        <span class="material-icons-round">check</span>
                    </button>
                </div>
            </div>
        `).join('');
    }
}

// Initialize App when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new AppController();
});
