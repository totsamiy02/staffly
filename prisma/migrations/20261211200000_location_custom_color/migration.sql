ALTER TABLE "organization_locations"
  DROP CONSTRAINT "organization_locations_color_check",
  ADD CONSTRAINT "organization_locations_color_check" CHECK (
    "color" IN ('teal', 'cyan', 'rose', 'clay') OR "color" ~ '^#[0-9a-fA-F]{6}$'
  );
