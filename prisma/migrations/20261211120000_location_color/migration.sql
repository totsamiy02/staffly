ALTER TABLE "organization_locations"
  ADD COLUMN "color" VARCHAR(8),
  ADD CONSTRAINT "organization_locations_color_check" CHECK ("color" IN ('teal', 'cyan', 'rose', 'clay'));
