-- AlterTable
ALTER TABLE "songs" ADD COLUMN "uploaded_at" DATETIME;
ALTER TABLE "songs" ADD COLUMN "uploaded_by" TEXT;

-- CreateIndex
CREATE INDEX "songs_uploaded_at_idx" ON "songs"("uploaded_at");
