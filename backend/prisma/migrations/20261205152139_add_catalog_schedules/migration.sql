-- CreateEnum
CREATE TYPE "BookingMode" AS ENUM ('SHARED_ONLY', 'EXCLUSIVE_ONLY', 'BOTH');

-- CreateTable
CREATE TABLE "providers" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "address" VARCHAR(255),
    "phone" VARCHAR(40),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "slug" VARCHAR(140) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "duration_minutes" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "booking_mode" "BookingMode" NOT NULL DEFAULT 'SHARED_ONLY',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schedules" (
    "id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "start_time" TIMESTAMPTZ(3) NOT NULL,
    "end_time" TIMESTAMPTZ(3) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "booked_count" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "schedules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE INDEX "services_provider_id_is_active_idx" ON "services"("provider_id", "is_active");

-- CreateIndex
CREATE INDEX "services_category_id_is_active_idx" ON "services"("category_id", "is_active");

-- CreateIndex
CREATE INDEX "services_is_active_booking_mode_idx" ON "services"("is_active", "booking_mode");

-- CreateIndex
CREATE INDEX "schedules_service_id_start_time_is_active_idx" ON "schedules"("service_id", "start_time", "is_active");

-- CreateIndex
CREATE INDEX "schedules_start_time_is_active_idx" ON "schedules"("start_time", "is_active");

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Enforce case-insensitive uniqueness across catalog identifiers
CREATE UNIQUE INDEX "providers_name_lower_uq" ON "providers" (LOWER("name"));
CREATE UNIQUE INDEX "categories_name_lower_uq" ON "categories" (LOWER("name"));
CREATE UNIQUE INDEX "categories_slug_lower_uq" ON "categories" (LOWER("slug"));
CREATE UNIQUE INDEX "services_provider_id_name_lower_uq" ON "services" ("provider_id", LOWER("name"));

-- Enforce positive capacity/duration, non-negative VND price, and valid slot time windows
ALTER TABLE "services" ADD CONSTRAINT "services_duration_minutes_positive_chk" CHECK ("duration_minutes" > 0);
ALTER TABLE "services" ADD CONSTRAINT "services_price_non_negative_chk" CHECK ("price" >= 0);
ALTER TABLE "services" ADD CONSTRAINT "services_capacity_positive_chk" CHECK ("capacity" >= 1);
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_capacity_positive_chk" CHECK ("capacity" >= 1);
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_booked_count_bounds_chk" CHECK ("booked_count" >= 0 AND "booked_count" <= "capacity");
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_time_order_chk" CHECK ("end_time" > "start_time");
