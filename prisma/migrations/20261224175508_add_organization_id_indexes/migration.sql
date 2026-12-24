-- CreateIndex
CREATE INDEX "action_plans_organizationId_idx" ON "action_plans"("organizationId");

-- CreateIndex
CREATE INDEX "audit_logs_organizationId_idx" ON "audit_logs"("organizationId");

-- CreateIndex
CREATE INDEX "audit_programs_organizationId_idx" ON "audit_programs"("organizationId");

-- CreateIndex
CREATE INDEX "audits_organizationId_idx" ON "audits"("organizationId");

-- CreateIndex
CREATE INDEX "chemical_products_organizationId_idx" ON "chemical_products"("organizationId");

-- CreateIndex
CREATE INDEX "data_extracts_organizationId_idx" ON "data_extracts"("organizationId");

-- CreateIndex
CREATE INDEX "data_propositions_organizationId_idx" ON "data_propositions"("organizationId");

-- CreateIndex
CREATE INDEX "documents_organizationId_idx" ON "documents"("organizationId");

-- CreateIndex
CREATE INDEX "duerps_organizationId_idx" ON "duerps"("organizationId");

-- CreateIndex
CREATE INDEX "environmental_aspects_organizationId_idx" ON "environmental_aspects"("organizationId");

-- CreateIndex
CREATE INDEX "epi_items_organizationId_idx" ON "epi_items"("organizationId");

-- CreateIndex
CREATE INDEX "esg_indicators_organizationId_idx" ON "esg_indicators"("organizationId");

-- CreateIndex
CREATE INDEX "evidences_organizationId_idx" ON "evidences"("organizationId");

-- CreateIndex
CREATE INDEX "external_companies_organizationId_idx" ON "external_companies"("organizationId");

-- CreateIndex
CREATE INDEX "haccp_plans_organizationId_idx" ON "haccp_plans"("organizationId");

-- CreateIndex
CREATE INDEX "icpe_items_organizationId_idx" ON "icpe_items"("organizationId");

-- CreateIndex
CREATE INDEX "incidents_organizationId_idx" ON "incidents"("organizationId");

-- CreateIndex
CREATE INDEX "investigations_organizationId_idx" ON "investigations"("organizationId");

-- CreateIndex
CREATE INDEX "invoices_organizationId_idx" ON "invoices"("organizationId");

-- CreateIndex
CREATE INDEX "job_risk_sheets_organizationId_idx" ON "job_risk_sheets"("organizationId");

-- CreateIndex
CREATE INDEX "non_conformities_organizationId_idx" ON "non_conformities"("organizationId");

-- CreateIndex
CREATE INDEX "notifications_organizationId_idx" ON "notifications"("organizationId");

-- CreateIndex
CREATE INDEX "obligations_organizationId_idx" ON "obligations"("organizationId");

-- CreateIndex
CREATE INDEX "periodic_verifications_organizationId_idx" ON "periodic_verifications"("organizationId");

-- CreateIndex
CREATE INDEX "prevention_plans_organizationId_idx" ON "prevention_plans"("organizationId");

-- CreateIndex
CREATE INDEX "processing_activities_organizationId_idx" ON "processing_activities"("organizationId");

-- CreateIndex
CREATE INDEX "qualiopi_evidences_organizationId_idx" ON "qualiopi_evidences"("organizationId");

-- CreateIndex
CREATE INDEX "regulations_organizationId_idx" ON "regulations"("organizationId");

-- CreateIndex
CREATE INDEX "report_schedules_organizationId_idx" ON "report_schedules"("organizationId");

-- CreateIndex
CREATE INDEX "risks_organizationId_idx" ON "risks"("organizationId");

-- CreateIndex
CREATE INDEX "safety_communications_organizationId_idx" ON "safety_communications"("organizationId");

-- CreateIndex
CREATE INDEX "safety_observations_organizationId_idx" ON "safety_observations"("organizationId");

-- CreateIndex
CREATE INDEX "sites_organizationId_idx" ON "sites"("organizationId");

-- CreateIndex
CREATE INDEX "skills_organizationId_idx" ON "skills"("organizationId");

-- CreateIndex
CREATE INDEX "subscriptions_organizationId_idx" ON "subscriptions"("organizationId");

-- CreateIndex
CREATE INDEX "support_tickets_organizationId_idx" ON "support_tickets"("organizationId");

-- CreateIndex
CREATE INDEX "tmd_items_organizationId_idx" ON "tmd_items"("organizationId");

-- CreateIndex
CREATE INDEX "training_courses_organizationId_idx" ON "training_courses"("organizationId");

-- CreateIndex
CREATE INDEX "training_sessions_organizationId_idx" ON "training_sessions"("organizationId");

-- CreateIndex
CREATE INDEX "users_organizationId_idx" ON "users"("organizationId");

-- CreateIndex
CREATE INDEX "webhook_events_organizationId_idx" ON "webhook_events"("organizationId");

-- CreateIndex
CREATE INDEX "work_permits_organizationId_idx" ON "work_permits"("organizationId");

-- CreateIndex
CREATE INDEX "work_units_organizationId_idx" ON "work_units"("organizationId");

-- CreateIndex
CREATE INDEX "worker_skills_organizationId_idx" ON "worker_skills"("organizationId");
