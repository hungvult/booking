-- Enable btree_gist for UUID equality inside GiST exclusion constraints
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- CreateTable
CREATE TABLE "service_units" (
    "id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "service_units_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "service_units_id_service_id_key" ON "service_units"("id", "service_id");

-- CreateIndex
CREATE INDEX "service_units_service_id_is_active_idx" ON "service_units"("service_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "service_units_service_id_name_lower_uq" ON "service_units"("service_id", LOWER("name"));

-- AddForeignKey
ALTER TABLE "service_units" ADD CONSTRAINT "service_units_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable: add nullable service_unit_id before deterministic backfill
ALTER TABLE "schedules" ADD COLUMN "service_unit_id" UUID;

-- Backfill Default and overflow units for existing services and schedules
DO $$
DECLARE
    v_sched RECORD;
    v_target_unit_id UUID;
    v_unit_num INTEGER;
    v_candidate_name VARCHAR(120);
BEGIN
    INSERT INTO "service_units" ("id", "service_id", "name", "is_active", "created_at", "updated_at")
    SELECT gen_random_uuid(), s."id", 'Default', true, clock_timestamp(), clock_timestamp()
    FROM "services" s;

    UPDATE "schedules" sc
    SET "service_unit_id" = su."id"
    FROM "service_units" su
    WHERE su."service_id" = sc."service_id"
      AND LOWER(su."name") = 'default'
      AND sc."is_active" = false;

    FOR v_sched IN
        SELECT sc."id", sc."service_id", sc."start_time", sc."end_time"
        FROM "schedules" sc
        WHERE sc."is_active" = true
        ORDER BY sc."service_id" ASC, sc."start_time" ASC, sc."end_time" ASC, sc."id" ASC
    LOOP
        SELECT su."id"
        INTO v_target_unit_id
        FROM "service_units" su
        WHERE su."service_id" = v_sched."service_id"
          AND su."is_active" = true
          AND NOT EXISTS (
              SELECT 1
              FROM "schedules" existing
              WHERE existing."service_unit_id" = su."id"
                AND existing."is_active" = true
                AND tstzrange(existing."start_time", existing."end_time", '[)')
                    && tstzrange(v_sched."start_time", v_sched."end_time", '[)')
          )
        ORDER BY
            CASE WHEN LOWER(su."name") = 'default' THEN 0 ELSE 1 END ASC,
            su."created_at" ASC,
            su."id" ASC
        LIMIT 1;

        IF v_target_unit_id IS NULL THEN
            v_unit_num := 2;
            LOOP
                v_candidate_name := 'Unit ' || v_unit_num;
                EXIT WHEN NOT EXISTS (
                    SELECT 1
                    FROM "service_units" su
                    WHERE su."service_id" = v_sched."service_id"
                      AND LOWER(su."name") = LOWER(v_candidate_name)
                );
                v_unit_num := v_unit_num + 1;
            END LOOP;

            v_target_unit_id := gen_random_uuid();
            INSERT INTO "service_units" ("id", "service_id", "name", "is_active", "created_at", "updated_at")
            VALUES (
                v_target_unit_id,
                v_sched."service_id",
                v_candidate_name,
                true,
                clock_timestamp(),
                clock_timestamp()
            );
        END IF;

        UPDATE "schedules"
        SET "service_unit_id" = v_target_unit_id
        WHERE "id" = v_sched."id";
    END LOOP;
END $$;

-- AlterTable: enforce non-null service_unit_id after backfill
ALTER TABLE "schedules" ALTER COLUMN "service_unit_id" SET NOT NULL;

-- CreateIndex
CREATE INDEX "schedules_service_unit_id_start_time_is_active_idx" ON "schedules"("service_unit_id", "start_time", "is_active");

-- AddForeignKey
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_service_unit_id_service_id_fkey" FOREIGN KEY ("service_unit_id", "service_id") REFERENCES "service_units"("id", "service_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Enforce non-overlapping active schedules per service unit
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_unit_overlap_excl" EXCLUDE USING gist ("service_unit_id" WITH =, tstzrange("start_time", "end_time", '[)') WITH &&) WHERE ("is_active" = true);
