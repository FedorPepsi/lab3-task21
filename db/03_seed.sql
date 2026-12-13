SET search_path TO travel, public;

INSERT INTO accounts (id, email, password_hash, full_name, company_name, role, email_confirmed) VALUES
('55555555-5555-4555-8555-555555555502', 'orlova.elena@travel.example', crypt('User12345!',    gen_salt('bf', 10)), 'Орлова Елена',    NULL,            'USER',     TRUE),
('55555555-5555-4555-8555-555555555503', 'operator@company.example',    crypt('Operator123!',  gen_salt('bf', 10)), 'Смирнов Алексей', 'ООО Тур-Транс', 'OPERATOR', TRUE),
('55555555-5555-4555-8555-555555555504', 'admin@travel.example',        crypt('Admin12345!',   gen_salt('bf', 10)), 'Петрова Мария',   NULL,            'ADMIN',    TRUE);

INSERT INTO hotels (id, name, address, stars, status) VALUES
('44444444-4444-4444-4444-444444444444', 'Grand Hotel',   'ул. Ленина, 1',          5, 'active'),
('44444444-4444-4444-4444-444444444445', 'Морской Бриз',  'Приморский пр-т, 42',    4, 'active');

INSERT INTO tours (id, title, price, hotel_id, status, total_seats, booked_seats,
                   planned_start_date, planned_end_date, actual_departure_at, actual_arrival_at) VALUES
('33333333-3333-3333-3333-333333333333', 'Тур в Сочи',        45000.00, '44444444-4444-4444-4444-444444444444', 'on_sale',   20, 13, '2026-08-15', '2026-08-25', NULL, NULL),
('33333333-3333-3333-3333-333333333334', 'Тур в Стамбул',     68000.00, '44444444-4444-4444-4444-444444444445', 'completed', 15, 15, '2026-07-01', '2026-07-08', '2026-07-01 08:20+03', '2026-07-08 21:10+03'),
('33333333-3333-3333-3333-333333333335', 'Weekend в Питере',  15000.00, '44444444-4444-4444-4444-444444444444', 'active',    10,  0, '2027-02-13', '2027-02-15', NULL, NULL),
('33333333-3333-3333-3333-333333333336', 'Тур в Калининград', 38000.00, '44444444-4444-4444-4444-444444444445', 'paused',    12,  4, '2027-05-01', '2027-05-08', NULL, NULL);

INSERT INTO bookings (id, contract_number, user_id, tour_id, check_in_date, guests_count, status, voucher_status, transfer_status) VALUES
('66666666-6666-6666-6666-666666666666', 'DOG-2026-001', '55555555-5555-4555-8555-555555555502', '33333333-3333-3333-3333-333333333333', '2026-08-15', 2, 'confirmed', 'visa_processing', 'documents_ready'),
('66666666-6666-6666-6666-666666666667', 'DOG-2026-002', '55555555-5555-4555-8555-555555555502', '33333333-3333-3333-3333-333333333334', '2026-07-01', 2, 'confirmed', 'documents_ready', 'documents_ready');