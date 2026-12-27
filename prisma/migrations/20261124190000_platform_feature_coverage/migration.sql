BEGIN;

ALTER TABLE public.platform_feature_days
  DROP CONSTRAINT platform_feature_days_feature_check,
  ADD CONSTRAINT platform_feature_days_feature_check CHECK (feature IN (
    'schedule', 'planning', 'availability', 'timesheets', 'work-time',
    'requests', 'vacations', 'employees', 'departures', 'documents', 'reports',
    'events', 'attention', 'subscription'
  )) NOT VALID;

COMMIT;

ALTER TABLE public.platform_feature_days
  VALIDATE CONSTRAINT platform_feature_days_feature_check;
