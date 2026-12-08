ALTER TABLE "songs" ADD COLUMN "bpm_source" TEXT;
UPDATE "songs" SET "bpm_source" = 'tag' WHERE "bpm" > 0;
