ALTER TABLE public.users
  ADD COLUMN terms_version varchar(80),
  ADD COLUMN data_consent_version varchar(80),
  ADD COLUMN registration_consent_source varchar(12),
  ADD CONSTRAINT users_registration_consent_source_check CHECK (registration_consent_source IN ('EMAIL', 'YANDEX'));

CREATE INDEX users_pending_registration_idx ON public.users(created_at)
  WHERE email_verified_at IS NULL AND deleted_at IS NULL;

CREATE TABLE public.privacy_requests (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  submission_key uuid NOT NULL,
  kind varchar(16) NOT NULL CHECK (kind IN ('ACCESS', 'RECTIFY', 'RESTRICT', 'ERASE')),
  status varchar(16) NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED', 'IN_REVIEW', 'RESOLVED', 'DECLINED')),
  comment varchar(1000),
  result varchar(1000),
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now(),
  UNIQUE (user_id, submission_key)
);
CREATE INDEX privacy_requests_user_date_idx ON public.privacy_requests(user_id, created_at, id);
CREATE INDEX privacy_requests_status_date_idx ON public.privacy_requests(status, created_at, id);

ALTER TABLE staffly_admin.accounts ADD COLUMN privacy_operator boolean NOT NULL DEFAULT false;

CREATE FUNCTION staffly_admin.clear_disabled_privacy_operator() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NOT NEW.enabled THEN NEW.privacy_operator := false; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION staffly_admin.clear_disabled_privacy_operator() FROM PUBLIC;
CREATE TRIGGER admin_clear_disabled_privacy_operator BEFORE UPDATE OF enabled, privacy_operator
  ON staffly_admin.accounts FOR EACH ROW EXECUTE FUNCTION staffly_admin.clear_disabled_privacy_operator();

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'staffly_app') THEN
    GRANT SELECT, INSERT ON public.privacy_requests TO staffly_app;
    REVOKE UPDATE, DELETE, TRUNCATE ON public.privacy_requests FROM staffly_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'staffly_admin_gateway') THEN
    GRANT SELECT ON public.privacy_requests TO staffly_admin_gateway;
    GRANT UPDATE (status, result, updated_at) ON public.privacy_requests TO staffly_admin_gateway;
  END IF;
END $$;
