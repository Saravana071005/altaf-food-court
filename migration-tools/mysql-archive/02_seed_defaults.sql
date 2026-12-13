-- ============================================================================
-- ALTHAF FOOD COURT — Idempotent Default Tables & Restaurant Settings Seed
-- Safe to run multiple times after 01_schema_altaf_food_court.sql
-- ============================================================================

USE `altaf_food_court_exe`;

INSERT IGNORE INTO `restaurant_settings` (
  `setting_key`,
  `restaurant_name`,
  `tagline`,
  `address`,
  `phone`,
  `opening_hours`,
  `service_radius_km`,
  `upi_id`,
  `upi_merchant_name`,
  `upi_qr_image_url`,
  `upi_qr_public_id`,
  `ordering_app_url`
) VALUES (
  'restaurant',
  'ALTHAF FOOD COURT',
  'Traditional Kitchen • Fresh Grill, Rice & Street Favorites',
  'Main Road Food Court Plaza, City Center',
  '+91 98765 43210',
  '11:00 AM – 11:30 PM Daily',
  5.00,
  'altaffoodcourt@upi',
  'Altaf Food Court',
  '',
  '',
  'http://localhost:5173'
);

INSERT IGNORE INTO `restaurant_tables` (`table_number`, `capacity`, `occupancy_status`, `qr_path`) VALUES
  (1, 4, 'AVAILABLE', '/order?table=1'),
  (2, 4, 'AVAILABLE', '/order?table=2'),
  (3, 4, 'AVAILABLE', '/order?table=3'),
  (4, 4, 'AVAILABLE', '/order?table=4'),
  (5, 4, 'AVAILABLE', '/order?table=5'),
  (6, 4, 'AVAILABLE', '/order?table=6');
