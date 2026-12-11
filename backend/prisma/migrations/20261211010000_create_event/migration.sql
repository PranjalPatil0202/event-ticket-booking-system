-- CreateTable
CREATE TABLE "Event" (
    "id" UUID NOT NULL,
    "eventCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "dateTime" TIMESTAMPTZ(3) NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "availableSeats" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Event_eventCode_key" ON "Event"("eventCode");

-- CreateIndex
CREATE INDEX "Event_dateTime_id_idx" ON "Event"("dateTime", "id");

-- CreateIndex
CREATE INDEX "Event_price_idx" ON "Event"("price");

-- Keep persisted inventory and prices nonnegative for every database writer.
ALTER TABLE "Event"
    ADD CONSTRAINT "Event_nonnegative_available_seats" CHECK ("availableSeats" >= 0),
    ADD CONSTRAINT "Event_nonnegative_price" CHECK ("price" >= 0 AND "price" <> 'NaN'::numeric);
