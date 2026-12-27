-- Applied by the schema owner AFTER every migration, before APIs/workers start.
GRANT USAGE ON SCHEMA public TO staffly_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO staffly_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO staffly_app;
ALTER DEFAULT PRIVILEGES FOR ROLE staffly_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO staffly_app;
ALTER DEFAULT PRIVILEGES FOR ROLE staffly_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO staffly_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.privacy_requests FROM staffly_app;
REVOKE ALL ON TABLE public._prisma_migrations FROM staffly_app;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.member_employment_periods FROM staffly_app;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.app_time_model FROM staffly_app;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.platform_monitoring_state FROM staffly_app;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.platform_observation_state FROM staffly_app;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.platform_assigned_diagnostics FROM staffly_app;
REVOKE ALL ON SCHEMA staffly_admin FROM staffly_app;
REVOKE ALL ON ALL TABLES IN SCHEMA staffly_admin FROM staffly_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.security_events FROM staffly_app;
GRANT EXECUTE ON FUNCTION public.purge_expired_security_events() TO staffly_app;
GRANT EXECUTE ON FUNCTION public.staffly_sync_subscription_storage_limit(UUID) TO staffly_app;
-- Quota policy and accounting are maintained by the schema owner/triggers.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.organization_resource_budgets FROM staffly_app;
GRANT UPDATE(export_window_start, export_window_count, last_export_at, last_email_at, email_window_start, email_window_count, offer_check_cursor, request_check_cursor) ON public.organization_resource_budgets TO staffly_app;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.platform_operation_events,public.platform_lifetime_metrics,public.platform_creation_events FROM staffly_app;
GRANT EXECUTE ON FUNCTION public.platform_cleanup_operations() TO staffly_app;
REVOKE UPDATE,DELETE,TRUNCATE ON public.platform_request_errors FROM staffly_app;
GRANT EXECUTE ON FUNCTION public.platform_cleanup_diagnostics() TO staffly_app;
GRANT EXECUTE ON FUNCTION public.platform_reconcile_admin_alerts() TO staffly_app;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='staffly_app') THEN
  GRANT SELECT ON public.platform_public_content,public.platform_maintenance_notice TO staffly_app;
  REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.platform_public_content,public.platform_maintenance_notice FROM staffly_app;
 END IF;
END $$;

-- Closed accounting versions and correction history are append-only at runtime.
REVOKE UPDATE,DELETE,TRUNCATE ON public.timesheet_versions,public.timesheet_events FROM staffly_app;
REVOKE DELETE,TRUNCATE ON public.timesheet_periods FROM staffly_app;
REVOKE ALL ON public.timesheet_write_locks FROM staffly_app;
GRANT EXECUTE ON FUNCTION public.staffly_purge_deleted_timesheets(uuid) TO staffly_app;

-- Vacation balance changes retain their author and immutable source history.
REVOKE UPDATE, DELETE, TRUNCATE ON public.vacation_balance_events FROM staffly_app;
REVOKE DELETE, TRUNCATE ON public.vacation_accounts FROM staffly_app;

GRANT SELECT, INSERT ON public.member_self_exits TO staffly_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.member_self_exits FROM staffly_app;

-- Availability changes retain immutable authorship and retry keys.
GRANT SELECT, INSERT, UPDATE ON public.member_availability TO staffly_app;
REVOKE DELETE, TRUNCATE ON public.member_availability FROM staffly_app;
GRANT SELECT, INSERT ON public.member_availability_events TO staffly_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.member_availability_events FROM staffly_app;
