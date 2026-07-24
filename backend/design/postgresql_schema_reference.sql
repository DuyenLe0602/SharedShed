-- DESIGN REFERENCE ONLY
-- Do not execute this file.
-- The deployable database model is defined in:
-- backend/dataconnect/schema/schema.gql

CREATE TYPE "user_role" AS ENUM (
  'member',
  'admin'
);

CREATE TYPE "item_condition" AS ENUM (
  'new_unused',
  'lightly_used',
  'serviceable',
  'worn',
  'damaged'
);

CREATE TYPE "item_category" AS ENUM (
  'hand_tool',
  'power_tool',
  'measuring_testing',
  'access_equipment',
  'lifting_moving',
  'cleaning_equipment',
  'outdoor_equipment',
  'safety_equipment',
  'other'
);

CREATE TYPE "item_status" AS ENUM (
  'available',
  'maintenance',
  'retired',
  'lost'
);

CREATE TYPE "locker_status" AS ENUM (
  'online',
  'maintenance',
  'offline'
);

CREATE TYPE "compartment_status" AS ENUM (
  'available',
  'occupied',
  'maintenance',
  'offline'
);

CREATE TYPE "reservation_status" AS ENUM (
  'pending',
  'confirmed',
  'checked_out',
  'completed',
  'cancelled',
  'expired'
);

CREATE TYPE "pickup_method" AS ENUM (
  'locker',
  'in_person'
);

CREATE TYPE "access_code_type" AS ENUM (
  'pickup',
  'return'
);

CREATE TYPE "condition_log_type" AS ENUM (
  'before_pickup',
  'after_return',
  'damage_report'
);

CREATE TYPE "transaction_type" AS ENUM (
  'rental_fee',
  'deposit',
  'refund',
  'late_fee'
);

CREATE TYPE "transaction_status" AS ENUM (
  'pending',
  'completed',
  'failed'
);

CREATE TYPE "dispute_status" AS ENUM (
  'open',
  'under_review',
  'resolved',
  'dismissed'
);

CREATE EXTENSION IF NOT EXISTS "btree_gist";

CREATE TABLE "users" (
  "id" text PRIMARY KEY NOT NULL,
  "first_name" text NOT NULL,
  "last_name" text NOT NULL,
  "email" varchar(255) NOT NULL,
  "profile_photo_path" text,
  "trust_rating" numeric(3,2) NOT NULL DEFAULT 0,
  "role" user_role NOT NULL DEFAULT 'member',
  "created_at" timestamptz NOT NULL DEFAULT (now()),
  "updated_at" timestamptz NOT NULL DEFAULT (now()),
  "deleted_at" timestamptz,
  CONSTRAINT "user_first_name_not_blank" CHECK (char_length(trim(first_name)) > 0),
  CONSTRAINT "user_last_name_not_blank" CHECK (char_length(trim(last_name)) > 0),
  CONSTRAINT "user_email_not_blank" CHECK (char_length(trim(email)) > 0),
  CONSTRAINT "user_trust_rating_range" CHECK (trust_rating >= 0 AND trust_rating <= 5)
);

CREATE TABLE "items" (
  "id" uuid PRIMARY KEY NOT NULL DEFAULT (gen_random_uuid()),
  "owner_id" text NOT NULL,
  "title" text NOT NULL,
  "description" text,
  "category" item_category NOT NULL,
  "condition" item_condition NOT NULL,
  "status" item_status NOT NULL DEFAULT 'available',
  "estimated_value" numeric(10,2),
  "rental_fee_per_day" numeric(10,2) NOT NULL DEFAULT 0,
  "photo_paths" text[] NOT NULL DEFAULT (ARRAY[]::text[]),
  "created_at" timestamptz NOT NULL DEFAULT (now()),
  "updated_at" timestamptz NOT NULL DEFAULT (now()),
  "deleted_at" timestamptz,
  CONSTRAINT "item_title_not_blank" CHECK (char_length(trim(title)) > 0),
  CONSTRAINT "item_estimated_value_nonnegative" CHECK (estimated_value IS NULL OR estimated_value >= 0),
  CONSTRAINT "item_rental_fee_nonnegative" CHECK (rental_fee_per_day >= 0)
);

CREATE TABLE "lockers" (
  "id" uuid PRIMARY KEY NOT NULL DEFAULT (gen_random_uuid()),
  "location_name" text NOT NULL,
  "address" text,
  "latitude" double_precision,
  "longitude" double_precision,
  "status" locker_status NOT NULL DEFAULT 'offline',
  "last_ping" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (now()),
  "updated_at" timestamptz NOT NULL DEFAULT (now()),
  CONSTRAINT "locker_location_name_not_blank" CHECK (char_length(trim(location_name)) > 0),
  CONSTRAINT "locker_latitude_range" CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
  CONSTRAINT "locker_longitude_range" CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
  CONSTRAINT "locker_coordinates_complete" CHECK ((latitude IS NULL AND longitude IS NULL)
      OR
     (latitude IS NOT NULL AND longitude IS NOT NULL))
);

CREATE TABLE "locker_compartments" (
  "id" uuid PRIMARY KEY NOT NULL DEFAULT (gen_random_uuid()),
  "locker_id" uuid NOT NULL,
  "compartment_number" integer NOT NULL,
  "status" compartment_status NOT NULL DEFAULT 'available',
  "created_at" timestamptz NOT NULL DEFAULT (now()),
  "updated_at" timestamptz NOT NULL DEFAULT (now()),
  CONSTRAINT "compartment_number_positive" CHECK (compartment_number > 0)
);

CREATE TABLE "reservations" (
  "id" uuid PRIMARY KEY NOT NULL DEFAULT (gen_random_uuid()),
  "borrower_id" text NOT NULL,
  "item_id" uuid NOT NULL,
  "compartment_id" uuid,
  "pickup_method" pickup_method NOT NULL,
  "scheduled_start_at" timestamptz NOT NULL,
  "scheduled_end_at" timestamptz NOT NULL,
  "picked_up_at" timestamptz NULL,
  "returned_at" timestamptz NULL,
  "exchange_location" text,
  "exchange_notes" text,
  "status" reservation_status NOT NULL DEFAULT 'pending',
  "deposit_amount" numeric(10,2) NOT NULL DEFAULT 0,
  "rental_fee" numeric(10,2) NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT (now()),
  "updated_at" timestamptz NOT NULL DEFAULT (now()),

  CONSTRAINT "reservation_pickup_method_check" CHECK (
    (
      "pickup_method" = 'locker'
      AND "compartment_id" IS NOT NULL
      AND "exchange_location" IS NULL
    )
    OR
    (
      "pickup_method" = 'in_person'
      AND "compartment_id" IS NULL
      AND "exchange_location" IS NOT NULL
    )
  ),

  CONSTRAINT "exchange_location_not_blank" CHECK (
    "exchange_location" IS NULL
    OR char_length(trim("exchange_location")) > 0
  ),

  CONSTRAINT "exchange_notes_not_blank" CHECK (
    "exchange_notes" IS NULL
    OR char_length(trim("exchange_notes")) > 0
  ),

  CONSTRAINT "reservation_deposit_nonnegative" CHECK (
    "deposit_amount" >= 0
  ),

  CONSTRAINT "reservation_fee_nonnegative" CHECK (
    "rental_fee" >= 0
  ),

  CONSTRAINT "reservation_minimum_duration" CHECK (
    "scheduled_end_at"
      >= "scheduled_start_at" + INTERVAL '30 minutes'
  ),

  CONSTRAINT "reservation_start_interval" CHECK (
    date_trunc('minute', "scheduled_start_at")
      = "scheduled_start_at"
    AND EXTRACT(
      MINUTE FROM "scheduled_start_at"
    )::integer % 15 = 0
  ),

  CONSTRAINT "reservation_end_interval" CHECK (
    date_trunc('minute', "scheduled_end_at")
      = "scheduled_end_at"
    AND EXTRACT(
      MINUTE FROM "scheduled_end_at"
    )::integer % 15 = 0
  )
);

ALTER TABLE "reservations"
ADD CONSTRAINT "no_overlapping_item_reservations"
EXCLUDE USING gist (
  "item_id" WITH =,
  tstzrange(
    "scheduled_start_at",
    "scheduled_end_at",
    '[)'
  ) WITH &&
)
WHERE (
  "status" IN ('confirmed', 'checked_out')
);

ALTER TABLE "reservations"
ADD CONSTRAINT "no_overlapping_compartment_reservations"
EXCLUDE USING gist (
  "compartment_id" WITH =,
  tstzrange(
    "scheduled_start_at",
    "scheduled_end_at",
    '[)'
  ) WITH &&
)
WHERE (
  "compartment_id" IS NOT NULL
  AND "status" IN ('confirmed', 'checked_out')
);
CREATE TABLE "reservation_access_codes" (
  "id" uuid PRIMARY KEY NOT NULL DEFAULT (gen_random_uuid()),
  "reservation_id" uuid NOT NULL,
  "code_hash" text NOT NULL,
  "code_type" access_code_type NOT NULL,
  "is_used" boolean NOT NULL DEFAULT false,
  "valid_from" timestamptz NOT NULL,
  "valid_until" timestamptz NOT NULL,
  "used_at" timestamptz,
  CONSTRAINT "valid_access_code_period" CHECK (valid_until > valid_from)
);

CREATE TABLE "condition_logs" (
  "id" uuid PRIMARY KEY NOT NULL DEFAULT (gen_random_uuid()),
  "reservation_id" uuid NOT NULL,
  "uploader_id" text NOT NULL,
  "log_type" condition_log_type NOT NULL,
  "condition" item_condition NOT NULL,
  "photo_paths" text[] NOT NULL DEFAULT (ARRAY[]::text[]),
  "notes" text,
  "created_at" timestamptz NOT NULL DEFAULT (now())
);

CREATE TABLE "messages" (
  "id" uuid PRIMARY KEY NOT NULL DEFAULT (gen_random_uuid()),
  "sender_id" text NOT NULL,
  "recipient_id" text NOT NULL,
  "reservation_id" uuid NOT NULL,
  "body" text NOT NULL,
  "is_read" boolean NOT NULL DEFAULT false,
  "sent_at" timestamptz NOT NULL DEFAULT (now()),
  CONSTRAINT "message_body_not_blank" CHECK (char_length(trim(body)) > 0),
  CONSTRAINT "message_sender_not_recipient" CHECK (sender_id <> recipient_id)
);

CREATE TABLE "reviews" (
  "id" uuid PRIMARY KEY NOT NULL DEFAULT (gen_random_uuid()),
  "reservation_id" uuid NOT NULL,
  "reviewer_id" text NOT NULL,
  "reviewee_id" text NOT NULL,
  "rating" integer NOT NULL,
  "comment" text,
  "created_at" timestamptz NOT NULL DEFAULT (now()),
  CONSTRAINT "review_rating_range" CHECK (rating >= 1 AND rating <= 5),
  CONSTRAINT "reviewer_cannot_review_self" CHECK (reviewer_id <> reviewee_id)
);

CREATE TABLE "transactions" (
  "id" uuid PRIMARY KEY NOT NULL DEFAULT (gen_random_uuid()),
  "reservation_id" uuid NOT NULL,
  "user_id" text NOT NULL,
  "type" transaction_type NOT NULL,
  "amount" numeric(10,2) NOT NULL,
  "currency" char(3) NOT NULL DEFAULT 'USD',
  "status" transaction_status NOT NULL DEFAULT 'pending',
  "payment_ref" text,
  "created_at" timestamptz NOT NULL DEFAULT (now()),
  "updated_at" timestamptz NOT NULL DEFAULT (now()),
  CONSTRAINT "transaction_amount_positive" CHECK (amount > 0),
  CONSTRAINT "transaction_currency_uppercase" CHECK (currency = upper(currency))
);

CREATE TABLE "disputes" (
  "id" uuid PRIMARY KEY NOT NULL DEFAULT (gen_random_uuid()),
  "reservation_id" uuid NOT NULL,
  "filed_by" text NOT NULL,
  "reason" text NOT NULL,
  "status" dispute_status NOT NULL DEFAULT 'open',
  "resolution_notes" text,
  "created_at" timestamptz NOT NULL DEFAULT (now()),
  "updated_at" timestamptz NOT NULL DEFAULT (now()),
  CONSTRAINT "dispute_reason_not_blank" CHECK (char_length(trim(reason)) > 0),
  CONSTRAINT "dispute_resolution_notes_not_blank" CHECK (resolution_notes IS NULL OR char_length(trim(resolution_notes)) > 0)
);

CREATE OR REPLACE FUNCTION "set_updated_at"()
RETURNS trigger AS $$
BEGIN
  NEW."updated_at" = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "users_set_updated_at"
BEFORE UPDATE ON "users"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at"();

CREATE TRIGGER "items_set_updated_at"
BEFORE UPDATE ON "items"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at"();

CREATE TRIGGER "lockers_set_updated_at"
BEFORE UPDATE ON "lockers"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at"();

CREATE TRIGGER "locker_compartments_set_updated_at"
BEFORE UPDATE ON "locker_compartments"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at"();

CREATE TRIGGER "reservations_set_updated_at"
BEFORE UPDATE ON "reservations"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at"();

CREATE TRIGGER "transactions_set_updated_at"
BEFORE UPDATE ON "transactions"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at"();

CREATE TRIGGER "disputes_set_updated_at"
BEFORE UPDATE ON "disputes"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at"();

CREATE UNIQUE INDEX "users_email_lower_unique" 
ON "users" (lower("email"));

CREATE INDEX "idx_items_owner" 
ON "items" ("owner_id");

CREATE INDEX "idx_items_status" 
ON "items" ("status");

CREATE UNIQUE INDEX "unique_compartment_per_locker" 
ON "locker_compartments" ("locker_id", "compartment_number");

CREATE INDEX "idx_reservations_borrower_status" 
ON "reservations" ("borrower_id", "status");

CREATE INDEX "idx_reservations_item_times"
ON "reservations" (
  "item_id",
  "scheduled_start_at",
  "scheduled_end_at"
);

CREATE INDEX "idx_reservations_compartment_times"
ON "reservations" (
  "compartment_id",
  "scheduled_start_at",
  "scheduled_end_at"
);

CREATE UNIQUE INDEX "unique_reservation_code_type" 
ON "reservation_access_codes" ("reservation_id", "code_type");

CREATE INDEX "idx_condition_logs_reservation" 
ON "condition_logs" ("reservation_id");

CREATE INDEX "idx_condition_logs_uploader" 
ON "condition_logs" ("uploader_id");

CREATE INDEX "idx_messages_reservation_sent" 
ON "messages" ("reservation_id", "sent_at");

CREATE INDEX "idx_messages_recipient_read" 
ON "messages" ("recipient_id", "is_read");

CREATE UNIQUE INDEX "unique_review_per_direction" 
ON "reviews" ("reservation_id", "reviewer_id", "reviewee_id");

CREATE INDEX "idx_reviews_reviewee" 
ON "reviews" ("reviewee_id");

CREATE UNIQUE INDEX "unique_transaction_payment_ref" 
ON "transactions" ("payment_ref");

CREATE INDEX "idx_transactions_reservation" 
ON "transactions" ("reservation_id");

CREATE INDEX "idx_transactions_user" 
ON "transactions" ("user_id");

CREATE INDEX "idx_disputes_reservation" 
ON "disputes" ("reservation_id");

CREATE INDEX "idx_disputes_status_created" 
ON "disputes" ("status", "created_at");

COMMENT ON TABLE "users" IS 'Stores user account and SharedShed profile information.';

COMMENT ON COLUMN "users"."id" IS 'Firebase Authentication UID';

COMMENT ON COLUMN "users"."profile_photo_path" IS 'Path to profile image in external storage';

COMMENT ON TABLE "items" IS 'Stores items listed by users for reservation or rental.';

COMMENT ON COLUMN "items"."photo_paths" IS 'Paths to images in external storage';

COMMENT ON TABLE "lockers" IS 'Stores physical locker locations and hardware status.';

COMMENT ON TABLE "locker_compartments" IS 'Stores individual compartments within a locker unit.';

COMMENT ON TABLE "reservations" IS 'Stores item reservations made by borrowers.';

COMMENT ON TABLE "reservation_access_codes" IS 'Stores hashed locker access codes for reservations.';

COMMENT ON TABLE "condition_logs" IS 'Stores item condition documentation before or after a reservation.';

COMMENT ON COLUMN "condition_logs"."photo_paths" IS 'Paths to condition photos in external object storage';

COMMENT ON TABLE "messages" IS 'Stores messages between users related to a reservation.';

COMMENT ON TABLE "reviews" IS 'Stores user reviews created after reservations.';

COMMENT ON TABLE "transactions" IS 'Stores rental fees, deposits, refunds, and late-fee payment records.';

COMMENT ON TABLE "disputes" IS 'Stores disputes filed for reservations.';

ALTER TABLE "items" ADD FOREIGN KEY ("owner_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "locker_compartments" ADD FOREIGN KEY ("locker_id") REFERENCES "lockers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "reservations" ADD FOREIGN KEY ("borrower_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "reservations" ADD FOREIGN KEY ("item_id") REFERENCES "items" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "reservations" ADD FOREIGN KEY ("compartment_id") REFERENCES "locker_compartments" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "reservation_access_codes" ADD FOREIGN KEY ("reservation_id") REFERENCES "reservations" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "condition_logs" ADD FOREIGN KEY ("reservation_id") REFERENCES "reservations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "condition_logs" ADD FOREIGN KEY ("uploader_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "messages" ADD FOREIGN KEY ("sender_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "messages" ADD FOREIGN KEY ("recipient_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "messages" ADD FOREIGN KEY ("reservation_id") REFERENCES "reservations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "reviews" ADD FOREIGN KEY ("reservation_id") REFERENCES "reservations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "reviews" ADD FOREIGN KEY ("reviewer_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "reviews" ADD FOREIGN KEY ("reviewee_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "transactions" ADD FOREIGN KEY ("reservation_id") REFERENCES "reservations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "transactions" ADD FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "disputes" ADD FOREIGN KEY ("reservation_id") REFERENCES "reservations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "disputes" ADD FOREIGN KEY ("filed_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;
