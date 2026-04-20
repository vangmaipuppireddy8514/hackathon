'use strict';

/* ════════════ GEMINI AGENT ════════════ */
class GeminiAgent {
    constructor() {
        this.KEY_STORAGE = 'mediflow_gemini_key';
        this.MODEL = 'gemini-2.0-flash';
        this.apiKey = localStorage.getItem(this.KEY_STORAGE) || '';
    }

    saveKey(key) {
        this.apiKey = key.trim();
        localStorage.setItem(this.KEY_STORAGE, this.apiKey);
    }

    hasKey() { return !!this.apiKey; }

    async analyze(patient) {
        if (!this.apiKey) return null;

        const prompt = `You are a senior medical triage AI assistant in an emergency department.
Analyze the following patient data and return ONLY a valid JSON object — no markdown, no explanation, just raw JSON.

Patient Data:
- Name: ${patient.name}
- Age: ${patient.age} years old
- Gender: ${patient.gender}
- Reported Symptoms: ${patient.symptoms}
- Medical History: ${patient.history || 'None provided'}
- Emergency Arrival Flag: ${patient.isEmergency ? 'YES' : 'NO'}

Return this exact JSON structure:
{
  "priority": "Critical" | "Moderate" | "Low",
  "department": "<specific department name>",
  "deptIcon": "<single material icon name, e.g. monitor_heart>",
  "nextStep": "<concise comma-separated immediate actions, max 12 words>",
  "reasoning": "<2-3 sentence clinical reasoning for this triage decision>"
}

Triage rules:
- Critical: immediately life-threatening (cardiac, stroke, respiratory failure, major trauma, seizure, anaphylaxis)
- Moderate: urgent but stable (high fever, fractures, moderate pain, infections, vomiting)
- Low: non-urgent (minor aches, fatigue, cold, mild headache)
- Emergency arrival flag always elevates to at least Critical`;

        try {
            // Build parts array — text prompt + any uploaded images
            const parts = [{ text: prompt }];
            if (patient.symptomImages && patient.symptomImages.length) {
                patient.symptomImages.forEach(img => {
                    parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
                });
            }
            if (patient.historyImages && patient.historyImages.length) {
                patient.historyImages.forEach(img => {
                    parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
                });
            }

            const res = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${this.MODEL}:generateContent?key=${this.apiKey}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{ parts }],
                        generationConfig: { temperature: 0.2, maxOutputTokens: 512 }
                    })
                }
            );

            if (!res.ok) {
                const err = await res.json();
                throw new Error(err?.error?.message || `HTTP ${res.status}`);
            }

            const data = await res.json();
            const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            // Strip any accidental markdown fences
            const cleaned = raw.replace(/```json|```/g, '').trim();
            return JSON.parse(cleaned);
        } catch (e) {
            console.warn('[GeminiAgent] API call failed:', e.message);
            return null;
        }
    }
}

/* ════════════ RULE-BASED FALLBACK AGENTS ════════════ */
class RiskAssessmentAgent {
    constructor() {
        this.critical = ['chest pain','heart attack','cardiac arrest','stroke','shortness of breath',
            'difficulty breathing','unconscious','unresponsive','heavy bleeding','seizure',
            'choking','anaphylaxis','overdose','poisoning','paralysis','head injury','trauma','drowning'];
        this.moderate = ['fever','fracture','broken bone','vomiting','nausea','dizziness','migraine',
            'cut','laceration','burn','abdominal pain','infection','swelling','allergic reaction',
            'rash','back pain','kidney pain','dehydration','breathlessness','palpitation'];
    }
    evaluate(symptoms, isEmergency) {
        return this.evaluateDetailed(symptoms, isEmergency).priority;
    }
    evaluateDetailed(symptoms, isEmergency) {
        const t = symptoms.toLowerCase();
        const matchedCritical = this.critical.filter(k => t.includes(k));
        const matchedModerate = this.moderate.filter(k => t.includes(k));
        let priority, explanation;
        if (isEmergency && matchedCritical.length) {
            priority = 'Critical';
            explanation = `Emergency arrival flag was set AND ${matchedCritical.length} life-threatening keyword(s) detected: "${matchedCritical.join('", "')}". Patient is immediately life-threatening — classified as CRITICAL.`;
        } else if (isEmergency) {
            priority = 'Critical';
            explanation = `Emergency arrival flag was manually set by staff. All emergency arrivals are elevated to CRITICAL priority regardless of described symptoms to ensure immediate assessment.`;
        } else if (matchedCritical.length) {
            priority = 'Critical';
            explanation = `Detected ${matchedCritical.length} life-threatening keyword(s) in symptom text: "${matchedCritical.join('", "')}". These are indicators of immediately life-threatening conditions requiring emergency intervention. No emergency flag was set, but symptoms alone warrant CRITICAL classification.`;
        } else if (matchedModerate.length) {
            priority = 'Moderate';
            explanation = `No life-threatening keywords detected. Found ${matchedModerate.length} moderate-urgency keyword(s): "${matchedModerate.join('", "')}". Patient is urgent and needs timely attention but is currently stable. Classified as MODERATE.`;
        } else {
            priority = 'Low';
            explanation = `No critical or moderate keywords matched in the symptom description. Patient presents with non-urgent symptoms. Classified as LOW priority — suitable for routine or scheduled care.`;
        }
        return { priority, explanation, matchedCritical, matchedModerate };
    }
}

class RoutingAgent {
    route(priority, symptoms) {
        return this.routeDetailed(priority, symptoms);
    }
    routeDetailed(priority, symptoms) {
        const t = symptoms.toLowerCase();
        let dept, icon, explanation;
        if (priority === 'Critical') {
            if (t.includes('chest') || t.includes('cardiac') || t.includes('heart')) {
                dept = 'Cardiology Emergency'; icon = 'monitor_heart';
                explanation = 'Critical priority with cardiac keywords detected ("chest", "cardiac", or "heart"). Patient is being routed to Cardiology Emergency for immediate cardiac evaluation, ECG, and intervention team.';
            } else if (t.includes('stroke') || t.includes('seizure') || t.includes('unconscious') || t.includes('head')) {
                dept = 'Neurology Emergency'; icon = 'psychology';
                explanation = 'Critical priority with neurological keywords detected ("stroke", "seizure", "unconscious", or "head injury"). Routing to Neurology Emergency for immediate brain imaging and specialist assessment.';
            } else if (t.includes('burn') || t.includes('trauma') || t.includes('bleeding')) {
                dept = 'Trauma & Burn Unit'; icon = 'emergency';
                explanation = 'Critical priority with physical trauma or burn keywords. Patient requires immediate surgical and wound management — routed to Trauma & Burn Unit.';
            } else if (t.includes('overdose') || t.includes('poison')) {
                dept = 'Toxicology Unit'; icon = 'science';
                explanation = 'Critical priority with poisoning/overdose keywords. Patient routed to Toxicology Unit for immediate decontamination, antidote protocol, and monitoring.';
            } else {
                dept = 'General Emergency Unit'; icon = 'local_hospital';
                explanation = 'Critical priority with no specific organ-system keywords. Routing to General Emergency Unit for immediate stabilization, IV access, and full assessment by emergency physician.';
            }
        } else if (priority === 'Moderate') {
            if (t.includes('fracture') || t.includes('broken')) {
                dept = 'Orthopedics'; icon = 'accessibility_new';
                explanation = 'Moderate priority with musculoskeletal keywords ("fracture" or "broken"). Patient requires X-ray, immobilization, and orthopedic evaluation — routed to Orthopedics.';
            } else if (t.includes('burn') || t.includes('cut') || t.includes('laceration')) {
                dept = 'Wound Care'; icon = 'healing';
                explanation = 'Moderate priority with wound-related keywords. Patient requires wound cleaning, dressing, and possible suturing — routed to Wound Care unit.';
            } else if (t.includes('abdominal') || t.includes('stomach')) {
                dept = 'Gastroenterology'; icon = 'biotech';
                explanation = 'Moderate priority with gastrointestinal keywords. Patient requires abdominal assessment, ultrasound, and gastroenterology consultation.';
            } else if (t.includes('palpitation') || t.includes('breathlessness')) {
                dept = 'Cardiology OPD'; icon = 'favorite';
                explanation = 'Moderate priority with cardiac-adjacent symptoms (palpitations or breathlessness). Patient requires ECG and outpatient cardiology evaluation.';
            } else {
                dept = 'General Physician (OPD)'; icon = 'medical_services';
                explanation = 'Moderate priority with no specific specialist routing criteria. Patient routed to General Physician OPD for examination, vitals check, and appropriate referral if needed.';
            }
        } else {
            dept = 'Teleconsultation / Home Care'; icon = 'home_health';
            explanation = 'Low priority case. No immediate danger detected. Patient is suitable for teleconsultation or home care guidance, freeing hospital resources for urgent cases.';
        }
        return { dept, icon, explanation };
    }
}

class RecommendationAgent {
    recommend(priority, dept, symptoms) {
        return this.recommendDetailed(priority, dept, symptoms).steps;
    }
    recommendDetailed(priority, dept, symptoms) {
        const t = symptoms.toLowerCase();
        let steps, explanation;
        if (priority === 'Critical') {
            if (dept.includes('Cardiology')) {
                steps = '12-lead ECG · Troponin-T · O₂ support · IV access';
                explanation = 'Cardiac emergency protocol activated. A 12-lead ECG is required immediately to detect STEMI or arrhythmia. Troponin-T blood test measures cardiac muscle damage. Supplemental oxygen and IV access are mandatory for all suspected cardiac events. Cardiology on-call team must be alerted.';
            } else if (dept.includes('Neurology')) {
                steps = 'Stat CT Brain · Neurologist on call · GCS check';
                explanation = 'Neurological emergency protocol. CT Brain without contrast is ordered immediately to rule out intracranial bleeding or stroke. Glasgow Coma Scale (GCS) is assessed to grade consciousness. Neurology specialist is paged immediately. Blood pressure must be controlled if stroke is confirmed.';
            } else if (dept.includes('Trauma')) {
                steps = 'Airway control · IV fluids · Cross-match blood';
                explanation = 'ABCDE trauma protocol initiated. Airway must be secured first. Two large-bore IV lines established for fluid resuscitation. Blood cross-match ordered for potential transfusion. Surgical team alerted. Imaging (FAST ultrasound or CT scan) to identify internal injuries.';
            } else if (dept.includes('Toxicology')) {
                steps = 'Activated charcoal · Gastric lavage · Antidote protocol';
                explanation = 'Toxicology emergency management. If ingestion was recent (<1 hour) and patient is conscious, activated charcoal is administered to absorb toxin. Gastric lavage considered depending on substance. Specific antidote is prepared if substance is identified. Poison Control Center contacted.';
            } else {
                steps = 'Triage bed · IV access · Stat CBC, BMP, ECG';
                explanation = 'General critical protocol. Patient placed in monitored triage bed immediately. IV access established. Baseline investigations ordered: Complete Blood Count (CBC), Basic Metabolic Panel (BMP), and ECG. Vital signs continuously monitored until specialist evaluation.';
            }
        } else if (priority === 'Moderate') {
            if (dept.includes('Orthopedics')) {
                steps = 'X-Ray · Immobilize · NSAID pain management';
                explanation = 'Orthopedic assessment protocol. X-Ray of the affected area ordered to confirm fracture or dislocation. Limb immobilized with splint or sling to prevent further injury. NSAIDs or analgesics prescribed for pain management. Orthopedic surgeon consulted for treatment plan.';
            } else if (dept.includes('Wound')) {
                steps = 'Clean & dress wound · Tetanus check · Antibiotics';
                explanation = 'Wound management protocol. Wound irrigated with saline and debrided if necessary. Sterile dressing applied. Tetanus vaccination status verified; booster administered if overdue or unknown. Oral antibiotics prescribed to prevent infection. Follow-up in 48 hours to check healing.';
            } else if (dept.includes('Gastro')) {
                steps = 'Ultrasound abdomen · LFT/RFT · NPO if surgical risk';
                explanation = 'Gastrointestinal assessment initiated. Abdominal ultrasound ordered to evaluate organs. Liver Function Test (LFT) and Renal Function Test (RFT) ordered. Patient kept NPO (nil per oral) if appendicitis or surgical cause is suspected. Gastroenterologist notified.';
            } else if (t.includes('fever')) {
                steps = 'CBC + CRP · Blood culture · Antipyretics';
                explanation = 'Infection/fever workup initiated. Complete Blood Count (CBC) and C-Reactive Protein (CRP) ordered to assess infection. Blood culture drawn before antibiotics if sepsis is suspected. Antipyretics (paracetamol/ibuprofen) administered. Isolation considered if infectious cause likely.';
            } else {
                steps = 'Vitals · Physician evaluation · Monitoring';
                explanation = 'Standard moderate protocol. Full vitals assessment (BP, HR, SpO2, temperature, RR). Physician evaluation to determine specific investigation needs. Patient monitored in observation bay pending results and specialist review.';
            }
        } else {
            steps = 'Rest & hydration · OTC medication · Schedule follow-up';
            explanation = 'Low-priority outpatient guidance. Patient advised adequate rest and fluid intake. Over-the-counter medication suggested for symptom relief (e.g. paracetamol for pain/fever, antihistamine for allergies). Follow-up scheduled with family physician within 3–5 days if symptoms persist or worsen.';
        }
        return { steps, explanation };
    }
}

/* ════════════ SYMPTOM INTAKE AGENT (Orchestrator) ════════════ */
class SymptomIntakeAgent {
    constructor(geminiAgent) {
        this.gemini      = geminiAgent;
        this.riskAgent   = new RiskAssessmentAgent();
        this.routeAgent  = new RoutingAgent();
        this.recAgent    = new RecommendationAgent();
    }

    async process(raw) {
        // Try Gemini AI first
        const ai = await this.gemini.analyze(raw);

        if (ai && ai.priority && ai.department) {
            // Build synthetic agentOutputs for Gemini mode
            const imgNote = [
                raw.symptomImages?.length ? `${raw.symptomImages.length} symptom image(s)` : '',
                raw.historyImages?.length ? `${raw.historyImages.length} medical report(s)` : ''
            ].filter(Boolean).join(' and ');

            const agentOutputs = [
                { icon: 'assignment_ind', color: '#2563eb', title: 'Symptom Intake Agent',
                  summary: `${raw.name}, ${raw.age}yo ${raw.gender}`,
                  detail: `Collected patient demographics, ${raw.symptoms.split(',').length} symptom(s), emergency flag (${raw.isEmergency ? 'YES' : 'NO'})${raw.history ? ', and medical history: ' + raw.history : ''}${imgNote ? ', plus ' + imgNote + ' forwarded to Gemini Vision' : ''}. All data packaged and dispatched to the AI pipeline.` },
                { icon: 'analytics', color: '#dc2626', title: 'Risk Assessment Agent',
                  summary: `Priority: ${ai.priority}`,
                  detail: ai.reasoning || `Gemini AI analyzed the full clinical picture including symptoms, medical history${imgNote ? ', and uploaded images' : ''}. Based on pattern recognition across medical literature, the patient was classified as ${ai.priority} priority.` },
                { icon: 'alt_route', color: '#d97706', title: 'Routing Agent',
                  summary: `→ ${ai.department}`,
                  detail: `Given the ${ai.priority} classification, Gemini AI determined the most appropriate care pathway. The patient has been directed to ${ai.department} for specialized management based on the symptom profile and available hospital resources.` },
                { icon: 'recommend', color: '#059669', title: 'Recommendation Agent',
                  summary: 'Actions prescribed',
                  detail: `Based on the triage outcome, the following immediate actions are recommended: ${ai.nextStep}. These recommendations are tailored to the specific presentation and align with standard clinical protocols for this priority level.` },
                { icon: 'auto_awesome', color: '#8b5cf6', title: 'Learning Agent',
                  summary: 'Queue updated',
                  detail: `Patient record persisted to the triage queue with a unique ID and ISO timestamp. The queue is automatically re-sorted: Critical patients always appear first, followed by Moderate, then Low. Within the same priority, patients are ordered by arrival time (FIFO).` }
            ];
            return { ...raw, priority: ai.priority, department: ai.department,
                deptIcon: ai.deptIcon || 'local_hospital', nextStep: ai.nextStep,
                reasoning: ai.reasoning || '', source: 'gemini', agentOutputs };
        }

        // Fallback: rule-based with detailed outputs
        const riskResult = this.riskAgent.evaluateDetailed(raw.symptoms, raw.isEmergency);
        const routing    = this.routeAgent.routeDetailed(riskResult.priority, raw.symptoms);
        const recResult  = this.recAgent.recommendDetailed(riskResult.priority, routing.dept, raw.symptoms);

        const agentOutputs = [
            { icon: 'assignment_ind', color: '#2563eb', title: 'Symptom Intake Agent',
              summary: `${raw.name}, ${raw.age}yo ${raw.gender}`,
              detail: `Parsed intake form. Identified ${raw.symptoms.split(',').length} symptom(s): "${raw.symptoms}". Emergency flag: ${raw.isEmergency ? 'YES — patient marked for immediate attention' : 'NO'}. Medical history: ${raw.history || 'None provided'}.${raw.symptomImages?.length ? ` ${raw.symptomImages.length} symptom image(s) attached.` : ''}${raw.historyImages?.length ? ` ${raw.historyImages.length} medical report(s) attached.` : ''}` },
            { icon: 'analytics', color: '#dc2626', title: 'Risk Assessment Agent',
              summary: `Priority: ${riskResult.priority}`,
              detail: riskResult.explanation },
            { icon: 'alt_route', color: '#d97706', title: 'Routing Agent',
              summary: `→ ${routing.dept}`,
              detail: routing.explanation },
            { icon: 'recommend', color: '#059669', title: 'Recommendation Agent',
              summary: recResult.steps,
              detail: recResult.explanation },
            { icon: 'auto_awesome', color: '#8b5cf6', title: 'Learning Agent',
              summary: 'Queue updated & sorted',
              detail: `Patient record created with unique ID (P${Date.now()}) and timestamp. Queue automatically sorted by urgency: ${riskResult.priority} priority patient ${riskResult.priority === 'Critical' ? 'placed at the TOP of the queue' : riskResult.priority === 'Moderate' ? 'placed after Critical patients' : 'placed after Critical and Moderate patients'}. Within same priority, FIFO ordering applies.` }
        ];

        return { ...raw, priority: riskResult.priority, department: routing.dept,
            deptIcon: routing.icon, nextStep: recResult.steps,
            reasoning: '', source: 'fallback', agentOutputs };
    }
}

/* ════════════ LEARNING AGENT ════════════ */
class LearningAgent {
    constructor() { this.KEY = 'mediflow_queue_v2'; }
    getQueue() {
        try { return JSON.parse(localStorage.getItem(this.KEY)) || []; } catch { return []; }
    }
    saveQueue(q) {
        try { localStorage.setItem(this.KEY, JSON.stringify(q)); } catch(e) { console.error(e); }
    }
    add(patient) {
        patient.id        = 'P' + Date.now();
        patient.timestamp = new Date().toISOString();
        const q = this.getQueue();
        q.push(patient);
        this._sort(q);
        this.saveQueue(q);
        return q;
    }
    remove(id) {
        const q = this.getQueue().filter(p => p.id !== id);
        this.saveQueue(q);
        return q;
    }
    clear() { this.saveQueue([]); return []; }
    _sort(q) {
        const s = { Critical: 3, Moderate: 2, Low: 1 };
        q.sort((a, b) => s[b.priority] !== s[a.priority]
            ? s[b.priority] - s[a.priority]
            : new Date(a.timestamp) - new Date(b.timestamp));
    }
}

/* ════════════ APP CONTROLLER ════════════ */
class AppController {
    constructor() {
        this.geminiAgent   = new GeminiAgent();
        this.intakeAgent   = new SymptomIntakeAgent(this.geminiAgent);
        this.learningAgent = new LearningAgent();

        this.form          = document.getElementById('intake-form');
        this.queueEl       = document.getElementById('patient-queue');
        this.modalOverlay  = document.getElementById('modal-overlay');
        this.submitBtn     = document.getElementById('submit-btn');
        this.btnText       = document.getElementById('btn-text');
        this.btnLoading    = document.getElementById('btn-loading');
        this.btnIconLeft   = document.querySelector('.btn-icon-left');

        // Image upload state — each entry: { mimeType, data (base64) }
        this.symptomImages = [];
        this.historyImages = [];

        this._init();
    }

    _init() {
        this._bindApiConfig();
        this._bindForm();
        this._bindChips();
        this._bindImageUploads();
        this._bindQueue();
        this._bindModal();
        this._bindClearBtn();
        this._startClock();
        this._renderQueue();
        this._updateAiModeBadge();
        this._updateAgentEngineLabels();
    }

    /* ── AI Mode Badge ── */
    _updateAiModeBadge() {
        const badge   = document.getElementById('ai-mode-badge');
        const text    = document.getElementById('ai-mode-text');
        const icon    = badge.querySelector('.material-icons-round');
        if (this.geminiAgent.hasKey()) {
            badge.className = 'ai-mode-badge ai-mode-ai';
            icon.textContent = 'auto_awesome';
            text.textContent = 'Gemini AI';
        } else {
            badge.className = 'ai-mode-badge ai-mode-fallback';
            icon.textContent = 'rule';
            text.textContent = 'Rule-Based';
        }
    }

    /* ── API Config Panel ── */
    _bindApiConfig() {
        const toggle   = document.getElementById('api-config-toggle');
        const body     = document.getElementById('api-config-body');
        const chevron  = document.getElementById('api-chevron');
        const keyInput = document.getElementById('geminiApiKey');
        const saveBtn  = document.getElementById('save-key-btn');
        const statusEl = document.getElementById('api-status-msg');

        // Pre-fill if saved
        if (this.geminiAgent.apiKey) {
            keyInput.value = this.geminiAgent.apiKey;
        }

        // Toggle accordion
        toggle.addEventListener('click', () => {
            body.classList.toggle('open');
            chevron.classList.toggle('open');
        });

        // Save key
        saveBtn.addEventListener('click', async () => {
            const key = keyInput.value.trim();
            if (!key) {
                this._setApiStatus(statusEl, 'Please enter an API key.', 'error');
                return;
            }
            statusEl.className = 'api-status-msg';
            statusEl.textContent = 'Validating…';

            // Quick validation call
            this.geminiAgent.saveKey(key);
            const test = await this.geminiAgent.analyze({
                name: 'Test', age: 30, gender: 'Male',
                symptoms: 'mild headache', history: '', isEmergency: false
            });

            if (test) {
                this._setApiStatus(statusEl, '✓ Gemini AI connected successfully!', 'success');
                this._updateAiModeBadge();
            } else {
                this._setApiStatus(statusEl, '✗ Invalid key or API error. Fallback active.', 'error');
                this.geminiAgent.saveKey('');
                keyInput.value = '';
                this._updateAiModeBadge();
            }
        });
    }

    _setApiStatus(el, msg, type) {
        el.textContent = msg;
        el.className = `api-status-msg ${type}`;
    }

    /* ── Form Submit ── */
    _bindForm() {
        this.form.addEventListener('submit', e => {
            e.preventDefault();
            this._handleSubmit();
        });
    }

    async _handleSubmit() {
        const raw = {
            name:          document.getElementById('patientName').value.trim(),
            age:           document.getElementById('patientAge').value,
            gender:        document.getElementById('patientGender').value,
            symptoms:      document.getElementById('symptoms').value.trim(),
            history:       document.getElementById('history').value.trim(),
            contact:       document.getElementById('contact').value.trim(),
            isEmergency:   document.getElementById('isEmergency').checked,
            symptomImages: this.symptomImages.slice(),
            historyImages: this.historyImages.slice(),
        };

        this._setLoading(true, this.geminiAgent.hasKey() ? 'AI analyzing…' : 'Analyzing…');
        this._animatePipeline();

        const patient = await this.intakeAgent.process(raw);
        this.learningAgent.add(patient);

        // Reset form + images
        this.form.reset();
        this.symptomImages = [];
        this.historyImages = [];
        document.getElementById('symptom-previews').innerHTML = '';
        document.getElementById('history-previews').innerHTML = '';
        document.querySelectorAll('.chip.selected').forEach(c => c.classList.remove('selected'));

        this._setLoading(false, 'Analyze & Triage Patient');
        this._renderQueue();
        this._showToast(patient);
    }

    _setLoading(on, text) {
        this.submitBtn.disabled = on;
        this.btnText.textContent = text;
        this.btnLoading.classList.toggle('hidden', !on);
        this.btnIconLeft.classList.toggle('hidden', on);
    }

    _animatePipeline() {
        const steps     = ['step-intake','step-risk','step-route','step-recommend'];
        const cardIds   = ['intake','risk','route','recommend'];

        // Reset pipeline bar
        steps.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.classList.remove('active','done','running');
        });
        // Reset agent cards
        cardIds.forEach(id => this._setAgentCard(id, 'idle'));

        let i = 0;
        const tick = () => {
            if (i > 0) {
                const prev = document.getElementById(steps[i-1]);
                if (prev) { prev.classList.remove('running'); prev.classList.add('done'); }
                this._setAgentCard(cardIds[i-1], 'done');
            }
            if (i < steps.length) {
                const cur = document.getElementById(steps[i]);
                if (cur) cur.classList.add('running');
                this._setAgentCard(cardIds[i], 'running');
                i++;
                setTimeout(tick, 420);
            } else {
                // After all done, briefly animate learning agent
                this._setAgentCard('learning', 'running');
                setTimeout(() => {
                    this._setAgentCard('learning', 'done');
                    setTimeout(() => {
                        steps.forEach(id => {
                            const el = document.getElementById(id);
                            if (el) el.classList.remove('active','done','running');
                        });
                        const intake = document.getElementById('step-intake');
                        if (intake) intake.classList.add('active');
                        cardIds.forEach(id => this._setAgentCard(id, 'idle'));
                        this._setAgentCard('learning', 'idle');
                    }, 1200);
                }, 420);
            }
        };
        setTimeout(tick, 60);
    }

    /* Set agent property card status */
    _setAgentCard(id, status) {
        const card   = document.getElementById(`agent-card-${id}`);
        const dot    = document.getElementById(`dot-${id}`);
        const text   = document.getElementById(`status-${id}`);
        if (!card) return;
        card.classList.remove('agent-running','agent-done');
        if (dot)  dot.className  = `apc-status-dot dot-${status === 'idle' ? '' : status}`;
        if (text) { text.className = `apc-status-text${status !== 'idle' ? ` text-${status}` : ''}`; text.textContent = status === 'idle' ? 'Idle' : status === 'running' ? 'Running…' : 'Done'; }
        if (status === 'running') card.classList.add('agent-running');
        if (status === 'done')    card.classList.add('agent-done');
    }

    /* Update engine labels based on whether Gemini is active */
    _updateAgentEngineLabels() {
        const isAI = this.geminiAgent.hasKey();
        ['risk','route','recommend'].forEach(id => {
            const el = document.getElementById(`engine-${id}`);
            if (el) el.textContent = isAI ? 'Gemini AI' : 'Rule-Based';
        });
        const intake = document.getElementById('engine-intake');
        if (intake) intake.textContent = isAI ? 'Gemini AI' : 'Orchestrator';
    }

    /* ── Symptom Chips ── */
    _bindChips() {
        document.getElementById('symptom-chips').addEventListener('click', e => {
            const chip = e.target.closest('.chip');
            if (!chip) return;
            chip.classList.toggle('selected');
            const selected = [...document.querySelectorAll('.chip.selected')].map(c => c.dataset.symptom);
            const manual   = document.getElementById('symptoms').value
                .split(',').map(s => s.trim())
                .filter(s => s && !document.querySelector(`.chip[data-symptom="${s}"]`));
            document.getElementById('symptoms').value = [...selected, ...manual].filter(Boolean).join(', ');
        });
    }

    /* ── Image Uploads ── */
    _bindImageUploads() {
        this._setupUploadZone(
            'symptom-upload-zone', 'symptom-images',
            'symptom-previews',    this.symptomImages
        );
        this._setupUploadZone(
            'history-upload-zone', 'history-images',
            'history-previews',    this.historyImages
        );
    }

    _setupUploadZone(zoneId, inputId, previewId, store) {
        const zone    = document.getElementById(zoneId);
        const input   = document.getElementById(inputId);
        const preview = document.getElementById(previewId);
        if (!zone || !input || !preview) return;

        // Click to open file picker
        zone.addEventListener('click', e => {
            if (!e.target.closest('.preview-remove')) input.click();
        });

        // File selected
        input.addEventListener('change', () => {
            this._readFiles(Array.from(input.files), store, preview);
            input.value = '';
        });

        // Drag & drop
        zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag-over'); });
        zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
        zone.addEventListener('drop', e => {
            e.preventDefault();
            zone.classList.remove('drag-over');
            this._readFiles(Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/')), store, preview);
        });
    }

    _readFiles(files, store, previewEl) {
        files.slice(0, 4 - store.length).forEach(file => {
            if (!file.type.startsWith('image/')) return;
            const reader = new FileReader();
            reader.onload = e => {
                const dataUrl  = e.target.result;
                const base64   = dataUrl.split(',')[1];
                const entry    = { mimeType: file.type, data: base64, url: dataUrl };
                store.push(entry);
                this._addThumb(entry, store, previewEl);
            };
            reader.readAsDataURL(file);
        });
    }

    _addThumb(entry, store, previewEl) {
        const thumb = document.createElement('div');
        thumb.className = 'preview-thumb';
        thumb.innerHTML = `
            <img src="${entry.url}" alt="upload">
            <button class="preview-remove" type="button">
                <span class="material-icons-round">close</span>
            </button>`;
        thumb.querySelector('.preview-remove').addEventListener('click', e => {
            e.stopPropagation();
            const idx = store.indexOf(entry);
            if (idx !== -1) store.splice(idx, 1);
            thumb.remove();
        });
        previewEl.appendChild(thumb);
    }

    /* ── Queue Event Delegation ── */
    _bindQueue() {
        this.queueEl.addEventListener('click', e => {
            const rBtn = e.target.closest('.resolve-btn');
            const dBtn = e.target.closest('.detail-btn');
            const card = e.target.closest('.patient-card');
            if (rBtn)       { e.stopPropagation(); this._resolvePatient(rBtn.dataset.id); }
            else if (dBtn)  { e.stopPropagation(); this._openModal(dBtn.dataset.id); }
            else if (card)  { this._openModal(card.dataset.id); }
        });
    }

    _resolvePatient(id) {
        const card = document.querySelector(`.patient-card[data-id="${id}"]`);
        if (card) {
            card.style.transition = 'all 0.3s ease';
            card.style.opacity = '0';
            card.style.transform = 'translateX(20px)';
            setTimeout(() => { this.learningAgent.remove(id); this._renderQueue(); }, 300);
        }
    }

    /* ── Modal ── */
    _bindModal() {
        document.getElementById('close-modal').addEventListener('click', () =>
            this.modalOverlay.classList.add('hidden'));
        this.modalOverlay.addEventListener('click', e => {
            if (e.target === this.modalOverlay) this.modalOverlay.classList.add('hidden');
        });
    }

    _openModal(id) {
        const p = this.learningAgent.getQueue().find(x => x.id === id);
        if (!p) return;

        document.getElementById('modal-name').textContent = p.name;
        const pColor = { Critical: 'var(--critical)', Moderate: 'var(--moderate)', Low: 'var(--low)' };
        const pIcon  = { Critical: 'warning', Moderate: 'info', Low: 'check_circle' };

        const aiTag = p.source === 'gemini'
            ? `<span class="ai-tag ai-tag-gemini"><span class="material-icons-round">auto_awesome</span>Gemini AI</span>`
            : `<span class="ai-tag ai-tag-fallback">Rule-Based</span>`;

        // Build agent analysis cards HTML
        const agentSection = p.agentOutputs ? `
            <div class="agent-analysis-section">
                <div class="agent-analysis-title">
                    <span class="material-icons-round">account_tree</span>
                    Agent-by-Agent Analysis
                </div>
                ${p.agentOutputs.map((a, idx) => `
                <div class="agent-output-card">
                    <div class="aoc-header">
                        <div class="aoc-icon" style="background:${a.color}18;color:${a.color};border:1px solid ${a.color}30;">
                            <span class="material-icons-round">${a.icon}</span>
                        </div>
                        <span class="aoc-title">${idx + 1}. ${a.title}</span>
                        <span class="aoc-summary" style="background:${a.color}15;color:${a.color};border:1px solid ${a.color}25;">${a.summary}</span>
                    </div>
                    <div class="aoc-body">${a.detail}</div>
                </div>`).join('')}
            </div>` : '';

        document.getElementById('modal-body').innerHTML = `
            <div class="modal-detail-row">
                <div class="modal-detail">
                    <div class="modal-detail-label">Age / Gender</div>
                    <div class="modal-detail-value">${p.age} yrs · ${p.gender}</div>
                </div>
                <div class="modal-detail">
                    <div class="modal-detail-label">Priority ${aiTag}</div>
                    <div class="modal-detail-value" style="color:${pColor[p.priority]};font-weight:700;font-size:16px;">
                        <span class="material-icons-round" style="font-size:16px;vertical-align:middle">${pIcon[p.priority]}</span>
                        ${p.priority}
                    </div>
                </div>
                <div class="modal-detail">
                    <div class="modal-detail-label">Department</div>
                    <div class="modal-detail-value">${p.department}</div>
                </div>
                <div class="modal-detail">
                    <div class="modal-detail-label">Arrival Time</div>
                    <div class="modal-detail-value">${new Date(p.timestamp).toLocaleTimeString()}</div>
                </div>
                <div class="modal-detail full-width">
                    <div class="modal-detail-label">Symptoms</div>
                    <div class="modal-detail-value">${p.symptoms}</div>
                </div>
                ${p.history ? `<div class="modal-detail full-width">
                    <div class="modal-detail-label">Medical History</div>
                    <div class="modal-detail-value">${p.history}</div>
                </div>` : ''}
                ${p.contact ? `<div class="modal-detail full-width">
                    <div class="modal-detail-label">Contact</div>
                    <div class="modal-detail-value">${p.contact}</div>
                </div>` : ''}
                <div class="modal-detail full-width" style="border-left:3px solid ${pColor[p.priority]}">
                    <div class="modal-detail-label">📋 Recommended Next Steps</div>
                    <div class="modal-detail-value" style="line-height:1.7">${p.nextStep}</div>
                </div>
            </div>
            ${agentSection}`;

        this.modalOverlay.classList.remove('hidden');
    }

    /* ── Clear All ── */
    _bindClearBtn() {
        document.getElementById('clear-btn').addEventListener('click', () => {
            if (!this.learningAgent.getQueue().length) return;
            if (confirm('Clear all patients from the queue?')) {
                this.learningAgent.clear();
                this._renderQueue();
            }
        });
    }

    /* ── Update AI mode badge + engine labels together ── */
    _updateAiModeBadge() {
        const badge = document.getElementById('ai-mode-badge');
        const text  = document.getElementById('ai-mode-text');
        const icon  = badge ? badge.querySelector('.material-icons-round') : null;
        if (this.geminiAgent.hasKey()) {
            if (badge) badge.className = 'ai-mode-badge ai-mode-ai';
            if (icon)  icon.textContent = 'auto_awesome';
            if (text)  text.textContent = 'Gemini AI';
        } else {
            if (badge) badge.className = 'ai-mode-badge ai-mode-fallback';
            if (icon)  icon.textContent = 'rule';
            if (text)  text.textContent = 'Rule-Based';
        }
        this._updateAgentEngineLabels();
    }

    /* ── Render Queue ── */
    _renderQueue() {
        const queue    = this.learningAgent.getQueue();
        const critical = queue.filter(p => p.priority === 'Critical').length;
        const moderate = queue.filter(p => p.priority === 'Moderate').length;
        const low      = queue.filter(p => p.priority === 'Low').length;

        const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        set('stat-critical', critical); set('stat-moderate', moderate);
        set('stat-low', low);           set('stat-total', queue.length);
        set('nav-critical', critical);  set('nav-moderate', moderate);
        set('nav-low', low);            set('nav-total', queue.length);

        if (!queue.length) {
            this.queueEl.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon"><span class="material-icons-round">local_hospital</span></div>
                    <h3>No patients in queue</h3>
                    <p>Use the intake form to admit and triage a new patient.</p>
                </div>`;
            return;
        }

        const bClass = { Critical:'badge-critical', Moderate:'badge-moderate', Low:'badge-low' };
        const bIcon  = { Critical:'warning', Moderate:'info', Low:'check_circle' };

        this.queueEl.innerHTML = queue.map((p, i) => {
            const srcTag = p.source === 'gemini'
                ? `<span class="ai-tag ai-tag-gemini"><span class="material-icons-round">auto_awesome</span></span>`
                : '';
            return `
            <div class="patient-card priority-${p.priority.toLowerCase()}" data-id="${p.id}" style="animation-delay:${i*40}ms">
                ${p.isEmergency ? '<span class="emergency-badge">🚨 Emergency</span>' : ''}
                <div class="card-patient">
                    <div class="p-name">${p.name}${srcTag}</div>
                    <div class="p-meta">${p.age} yrs &bull; ${p.gender} &bull; ${new Date(p.timestamp).toLocaleTimeString()}</div>
                </div>
                <div class="card-priority">
                    <span class="priority-badge ${bClass[p.priority]}">
                        <span class="material-icons-round">${bIcon[p.priority]}</span>
                        ${p.priority}
                    </span>
                </div>
                <div class="card-dept">
                    <div class="dept-name">
                        <span class="material-icons-round">${p.deptIcon || 'local_hospital'}</span>
                        ${p.department}
                    </div>
                </div>
                <div class="card-next">
                    <div class="next-step">${p.nextStep}</div>
                </div>
                <div class="card-action">
                    <button class="action-icon-btn detail-btn" data-id="${p.id}" title="View Details">
                        <span class="material-icons-round">open_in_new</span>
                    </button>
                    <button class="action-icon-btn resolve-btn" data-id="${p.id}" title="Mark as Treated">
                        <span class="material-icons-round">check</span>
                    </button>
                </div>
            </div>`;
        }).join('');
    }

    /* ── Toast ── */
    _showToast(patient) {
        const toast  = document.getElementById('toast');
        const msgEl  = document.getElementById('toast-message');
        const iconEl = toast.querySelector('.toast-icon');
        const icons  = { Critical:'warning', Moderate:'info', Low:'check_circle' };
        const src    = patient.source === 'gemini' ? ' (Gemini AI)' : ' (Rule-Based)';
        toast.className = `toast toast-${patient.priority.toLowerCase()}`;
        iconEl.textContent = icons[patient.priority];
        msgEl.textContent  = `${patient.name} → ${patient.priority} · ${patient.department}${src}`;
        toast.classList.add('show');
        setTimeout(() => toast.classList.remove('show'), 4500);
    }

    /* ── Clock ── */
    _startClock() {
        const tick = () => {
            const el = document.getElementById('clock');
            if (el) el.textContent = new Date().toLocaleTimeString();
        };
        tick();
        setInterval(tick, 1000);
    }
}

document.addEventListener('DOMContentLoaded', () => new AppController());
