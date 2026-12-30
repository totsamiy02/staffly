CREATE INDEX "requests_reconcile_idx" ON "requests" ("organization_id", "system_code_snapshot", "status", "id");
