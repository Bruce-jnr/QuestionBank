DO $$
BEGIN
  IF to_regclass('students') IS NOT NULL THEN
    ALTER TYPE "StudentStatus" ADD VALUE IF NOT EXISTS 'PENDING';
    ALTER TYPE "StudentStatus" ADD VALUE IF NOT EXISTS 'REJECTED';
    ALTER TABLE "students"
      ADD COLUMN IF NOT EXISTS "google_subject" VARCHAR(255),
      ALTER COLUMN "password" DROP NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS "students_google_subject_key" ON "students" ("google_subject");
  END IF;
END $$;
