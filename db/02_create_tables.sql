SET search_path TO travel, public;

CREATE TABLE accounts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           VARCHAR(320) NOT NULL UNIQUE,
    password_hash   TEXT         NOT NULL,
    full_name       VARCHAR(200) NOT NULL,
    company_name    VARCHAR(200),
    role            VARCHAR(16)  NOT NULL CHECK (role IN ('USER','OPERATOR','ADMIN')),
    email_confirmed BOOLEAN      NOT NULL DEFAULT FALSE,
    is_logged_in    BOOLEAN      NOT NULL DEFAULT FALSE,
    is_blocked      BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_accounts_email_lower CHECK (email = lower(email))
);

CREATE TABLE hotels (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name       VARCHAR(150) NOT NULL,
    address    VARCHAR(300) NOT NULL,
    stars      SMALLINT     NOT NULL CHECK (stars BETWEEN 1 AND 5),
    status     VARCHAR(32)  NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE tours (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title               VARCHAR(200)  NOT NULL,
    price               NUMERIC(12,2) NOT NULL CHECK (price > 0),
    hotel_id            UUID          NOT NULL REFERENCES hotels(id) ON DELETE RESTRICT,
    status              VARCHAR(32)   NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active','on_sale','booked','ready_for_sale','paused','completed')),
    total_seats         SMALLINT      NOT NULL CHECK (total_seats > 0),
    booked_seats        SMALLINT      NOT NULL DEFAULT 0,
    planned_start_date  DATE          NOT NULL,
    planned_end_date    DATE          NOT NULL,
    actual_departure_at TIMESTAMPTZ,
    actual_arrival_at   TIMESTAMPTZ,
    created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_tours_seats CHECK (booked_seats BETWEEN 0 AND total_seats),
    CONSTRAINT chk_tours_dates CHECK (planned_end_date >= planned_start_date)
);

CREATE SEQUENCE booking_contract_seq START 3;      -- DOG-<год>-<номер>

CREATE TABLE bookings (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contract_number VARCHAR(50) NOT NULL UNIQUE,
    user_id         UUID        NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    tour_id         UUID        NOT NULL REFERENCES tours(id)    ON DELETE RESTRICT,
    check_in_date   DATE        NOT NULL,
    guests_count    SMALLINT    NOT NULL CHECK (guests_count BETWEEN 1 AND 10),
    status          VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','cancelled')),
    voucher_status  VARCHAR(40) NOT NULL DEFAULT 'ready_to_start'
                    CHECK (voucher_status IN ('ready_to_start','hotel_booking','visa_processing','documents_assembling','documents_ready')),
    transfer_status VARCHAR(40) NOT NULL DEFAULT 'ready_to_start'
                    CHECK (transfer_status IN ('ready_to_start','ticket_booking','registration','documents_assembling','documents_ready'))
);

CREATE INDEX idx_tours_hotel     ON tours(hotel_id);
CREATE INDEX idx_tours_status    ON tours(status);
CREATE INDEX idx_bookings_user   ON bookings(user_id);
CREATE INDEX idx_bookings_tour   ON bookings(tour_id);
CREATE INDEX idx_bookings_status ON bookings(status);