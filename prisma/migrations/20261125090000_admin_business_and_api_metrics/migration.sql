CREATE TABLE public.platform_observation_state (
  id integer PRIMARY KEY CHECK (id = 1),
  started_at timestamptz(3) NOT NULL DEFAULT now()
);
INSERT INTO public.platform_observation_state (id) VALUES (1);

CREATE TABLE public.platform_business_action_days (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE ON UPDATE NO ACTION,
  day date NOT NULL,
  action varchar(24) NOT NULL CHECK (action IN ('shift-replacement', 'review-transfer', 'timesheet-close')),
  total bigint NOT NULL CHECK (total > 0),
  PRIMARY KEY (organization_id, day, action)
);
CREATE INDEX platform_business_action_day_idx ON public.platform_business_action_days (day, action);

CREATE TABLE public.platform_api_failure_minutes (
  node_id uuid NOT NULL REFERENCES public.platform_runtime_nodes(id) ON DELETE CASCADE ON UPDATE NO ACTION,
  bucket timestamptz(3) NOT NULL,
  covered_from timestamptz(3) NOT NULL,
  covered_until timestamptz(3) NOT NULL,
  errors integer NOT NULL CHECK (errors >= 0),
  CHECK (bucket <= covered_from AND covered_from < covered_until AND covered_until <= bucket + interval '1 minute'),
  PRIMARY KEY (node_id, bucket)
);
CREATE INDEX platform_api_failure_bucket_idx ON public.platform_api_failure_minutes (bucket);
