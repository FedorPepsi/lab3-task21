DROP DATABASE IF EXISTS travel_agency;
CREATE DATABASE travel_agency ENCODING 'UTF8';
\connect travel_agency

CREATE EXTENSION IF NOT EXISTS pgcrypto;          -- crypt(), gen_salt(), gen_random_uuid()
CREATE SCHEMA IF NOT EXISTS travel;
ALTER DATABASE travel_agency SET search_path = travel, public;