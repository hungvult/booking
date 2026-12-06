-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED');

-- CreateTable
CREATE TABLE "bookings" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "schedule_id" UUID NOT NULL,
    "processed_by_id" UUID,
    "cancelled_by_id" UUID,
    "quantity" INTEGER NOT NULL,
    "is_exclusive" BOOLEAN NOT NULL,
    "reserved_seats" INTEGER NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING',
    "unit_price" INTEGER NOT NULL,
    "total_price" BIGINT NOT NULL,
    "cancellation_fee" BIGINT NOT NULL DEFAULT 0,
    "booked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bookings_customer_id_booked_at_idx" ON "bookings"("customer_id", "booked_at");

-- CreateIndex
CREATE INDEX "bookings_schedule_id_status_idx" ON "bookings"("schedule_id", "status");

-- CreateIndex
CREATE INDEX "bookings_status_booked_at_idx" ON "bookings"("status", "booked_at");

-- CreateIndex
CREATE INDEX "bookings_booked_at_idx" ON "bookings"("booked_at");

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_processed_by_id_fkey" FOREIGN KEY ("processed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Enforce positive seat quantities, non-negative VND monetary values, and booking state/exclusivity invariants
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_quantity_positive_chk" CHECK ("quantity" >= 1);
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_reserved_seats_positive_chk" CHECK ("reserved_seats" >= 1);
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_unit_price_non_negative_chk" CHECK ("unit_price" >= 0);
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_total_price_non_negative_chk" CHECK ("total_price" >= 0);
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_cancellation_fee_non_negative_chk" CHECK ("cancellation_fee" >= 0);
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_cancelled_fields_chk" CHECK (("status" = 'CANCELLED' AND "cancelled_by_id" IS NOT NULL AND "cancelled_at" IS NOT NULL) OR ("status" <> 'CANCELLED' AND "cancelled_by_id" IS NULL AND "cancelled_at" IS NULL));
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_processed_by_state_chk" CHECK (("status" = 'PENDING' AND "processed_by_id" IS NULL) OR ("status" IN ('CONFIRMED', 'REJECTED', 'COMPLETED') AND "processed_by_id" IS NOT NULL) OR ("status" = 'CANCELLED'));
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_reserved_seats_exclusivity_chk" CHECK ((NOT "is_exclusive" AND "reserved_seats" = "quantity") OR ("is_exclusive" AND "reserved_seats" >= "quantity"));
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_cancellation_fee_bounds_chk" CHECK (("status" = 'CANCELLED' AND "cancellation_fee" <= "total_price") OR ("status" <> 'CANCELLED' AND "cancellation_fee" = 0));
