CREATE FUNCTION staffly_admin.notify_backup_job_enqueued()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM pg_notify('staffly_backup_queue', '');
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION staffly_admin.notify_backup_job_enqueued() FROM PUBLIC;

CREATE TRIGGER backup_job_enqueued
AFTER INSERT ON staffly_admin.backup_jobs
FOR EACH ROW
WHEN (NEW.status = 'PENDING')
EXECUTE FUNCTION staffly_admin.notify_backup_job_enqueued();
