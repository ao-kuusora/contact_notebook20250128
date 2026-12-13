-- Add token versioning so all previously issued sessions can be revoked.
ALTER TABLE "User"
ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;
