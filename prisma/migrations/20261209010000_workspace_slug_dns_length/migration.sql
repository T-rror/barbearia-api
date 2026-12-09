-- Match the API's normalized DNS slug bounds (3–63).
-- Expand only the allowed length; retain the lowercase format and uniqueness.
BEGIN;
ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_slug_dns_length_check"
  CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length("slug") BETWEEN 3 AND 63);
ALTER TABLE "Workspace" DROP CONSTRAINT "Workspace_slug_check";
COMMIT;
