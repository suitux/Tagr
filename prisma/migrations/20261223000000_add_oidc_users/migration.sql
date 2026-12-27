-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_users" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "username" TEXT NOT NULL,
    "password" TEXT,
    "role" TEXT NOT NULL DEFAULT 'listener',
    "oidc_subject" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);
INSERT INTO "new_users" ("created_at", "id", "password", "role", "updated_at", "username") SELECT "created_at", "id", "password", "role", "updated_at", "username" FROM "users";
-- Carry the id counter over. Other tables keep a deleted user's id, so a new user must never be given it.
DELETE FROM "sqlite_sequence" WHERE "name" = 'new_users';
INSERT INTO "sqlite_sequence" ("name", "seq") SELECT 'new_users', "seq" FROM "sqlite_sequence" WHERE "name" = 'users';
DROP TABLE "users";
ALTER TABLE "new_users" RENAME TO "users";
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");
CREATE UNIQUE INDEX "users_oidc_subject_key" ON "users"("oidc_subject");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
