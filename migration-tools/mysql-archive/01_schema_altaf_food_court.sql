-- ============================================================================
-- ALTHAF FOOD COURT — Primary Local Business Database Schema (MySQL 8.0+)
-- Compatible with MySQL Workbench (File -> Open SQL Script -> Execute)
-- Engine: InnoDB | Charset: utf8mb4
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `altaf_food_court_exe`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `altaf_food_court_exe`;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------------------------------------------------------
-- 1. Staff & Admin Users (RBAC: ADMIN, CHEF, STAFF)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `legacy_mongo_id` CHAR(24) NULL,
  `admin_id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `role` ENUM('ADMIN', 'CHEF', 'STAFF') NOT NULL DEFAULT 'ADMIN',
  `password_hash` VARCHAR(255) NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_by` VARCHAR(64) NOT NULL DEFAULT '',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_admin_id` (`admin_id`),
  UNIQUE KEY `uq_users_legacy_mongo_id` (`legacy_mongo_id`),
  KEY `idx_users_role_active` (`role`, `is_active`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. Menu Categories
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `categories` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `legacy_mongo_id` CHAR(24) NULL,
  `name` VARCHAR(120) NOT NULL,
  `slug` VARCHAR(140) NOT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_categories_name` (`name`),
  UNIQUE KEY `uq_categories_slug` (`slug`),
  UNIQUE KEY `uq_categories_legacy_mongo_id` (`legacy_mongo_id`),
  KEY `idx_categories_sort` (`is_active`, `sort_order`, `name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. Food Products, Prices, Non-Destructive Offers & Availability
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `products` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `legacy_mongo_id` CHAR(24) NULL,
  `product_code` VARCHAR(32) NOT NULL,
  `product_name` VARCHAR(160) NOT NULL,
  `description` TEXT NOT NULL,
  `category_id` BIGINT UNSIGNED NOT NULL,
  `price` DECIMAL(10,2) NOT NULL,
  `offer_is_active` TINYINT(1) NOT NULL DEFAULT 0,
  `offer_price` DECIMAL(10,2) NULL DEFAULT NULL,
  `offer_label` VARCHAR(40) NOT NULL DEFAULT '',
  `offer_start_date` DATETIME(3) NULL DEFAULT NULL,
  `offer_expiry_date` DATETIME(3) NULL DEFAULT NULL,
  `image_url` TEXT NOT NULL,
  `cloudinary_public_id` VARCHAR(255) NOT NULL DEFAULT '',
  `availability` ENUM('AVAILABLE', 'UNAVAILABLE', 'LIMITED') NOT NULL DEFAULT 'AVAILABLE',
  `is_visible` TINYINT(1) NOT NULL DEFAULT 1,
  `is_veg` TINYINT(1) NOT NULL DEFAULT 0,
  `stock_quantity` INT NULL DEFAULT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_products_code` (`product_code`),
  UNIQUE KEY `uq_products_legacy_mongo_id` (`legacy_mongo_id`),
  KEY `idx_products_category` (`category_id`),
  KEY `idx_products_visibility_avail` (`is_visible`, `availability`),
  KEY `idx_products_price` (`price`),
  FULLTEXT KEY `ft_products_search` (`product_name`, `description`),
  CONSTRAINT `fk_products_category`
    FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT `chk_products_price` CHECK (`price` > 0),
  CONSTRAINT `chk_products_offer_price` CHECK (`offer_price` IS NULL OR `offer_price` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4. Dining Tables (Tables 01 - 06)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `restaurant_tables` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `table_number` TINYINT UNSIGNED NOT NULL,
  `capacity` TINYINT UNSIGNED NOT NULL DEFAULT 4,
  `occupancy_status` ENUM('AVAILABLE', 'OCCUPIED', 'HAS_ACTIVE_ORDER') NOT NULL DEFAULT 'AVAILABLE',
  `qr_path` VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tables_number` (`table_number`),
  CONSTRAINT `chk_tables_number` CHECK (`table_number` BETWEEN 1 AND 6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 5. Application & Restaurant Settings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `restaurant_settings` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `setting_key` VARCHAR(64) NOT NULL DEFAULT 'restaurant',
  `restaurant_name` VARCHAR(160) NOT NULL DEFAULT 'ALTHAF FOOD COURT',
  `tagline` VARCHAR(255) NOT NULL DEFAULT '',
  `address` VARCHAR(255) NOT NULL DEFAULT '',
  `phone` VARCHAR(64) NOT NULL DEFAULT '',
  `opening_hours` VARCHAR(160) NOT NULL DEFAULT '',
  `service_radius_km` DECIMAL(6,2) NOT NULL DEFAULT 5.00,
  `upi_id` VARCHAR(120) NOT NULL DEFAULT 'altaffoodcourt@upi',
  `upi_merchant_name` VARCHAR(120) NOT NULL DEFAULT 'Altaf Food Court',
  `upi_qr_image_url` TEXT NULL,
  `upi_qr_public_id` VARCHAR(255) NOT NULL DEFAULT '',
  `ordering_app_url` VARCHAR(255) NOT NULL DEFAULT 'http://localhost:5173',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_settings_key` (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 6. Customers (Deduplicated by Normalized 10-Digit Indian Mobile)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `customers` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `legacy_mongo_id` CHAR(24) NULL,
  `name` VARCHAR(80) NOT NULL,
  `mobile_number` CHAR(10) NOT NULL,
  `first_order_date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `last_order_date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `total_orders` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_amount_spent` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_customers_mobile` (`mobile_number`),
  UNIQUE KEY `uq_customers_legacy_mongo_id` (`legacy_mongo_id`),
  KEY `idx_customers_name` (`name`),
  KEY `idx_customers_last_order` (`last_order_date`),
  CONSTRAINT `chk_customers_mobile` CHECK (`mobile_number` REGEXP '^[6-9][0-9]{9}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `customer_alternate_names` (
  `customer_id` BIGINT UNSIGNED NOT NULL,
  `alt_name` VARCHAR(80) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`customer_id`, `alt_name`),
  CONSTRAINT `fk_alt_names_customer`
    FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 7. Dynamic Coupons & Selected Product Scope
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `coupons` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `legacy_mongo_id` CHAR(24) NULL,
  `code` VARCHAR(32) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` VARCHAR(280) NOT NULL DEFAULT '',
  `discount_type` ENUM('PERCENTAGE', 'FIXED') NOT NULL,
  `discount_value` DECIMAL(10,2) NOT NULL,
  `applicable_scope` ENUM('ALL', 'SELECTED') NOT NULL DEFAULT 'ALL',
  `allow_with_product_offers` TINYINT(1) NOT NULL DEFAULT 1,
  `min_cart_value` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `max_discount_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `start_date` DATETIME(3) NOT NULL,
  `expiry_date` DATETIME(3) NOT NULL,
  `max_usage_limit` INT UNSIGNED NOT NULL DEFAULT 0,
  `per_customer_limit` INT UNSIGNED NOT NULL DEFAULT 0,
  `used_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_discount_given` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
  `created_by_user_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_coupons_code` (`code`),
  UNIQUE KEY `uq_coupons_legacy_mongo_id` (`legacy_mongo_id`),
  KEY `idx_coupons_status_expiry` (`status`, `expiry_date`),
  CONSTRAINT `fk_coupons_creator`
    FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_coupons_value` CHECK (`discount_value` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `coupon_products` (
  `coupon_id` BIGINT UNSIGNED NOT NULL,
  `product_id` BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (`coupon_id`, `product_id`),
  CONSTRAINT `fk_cp_coupon`
    FOREIGN KEY (`coupon_id`) REFERENCES `coupons` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_cp_product`
    FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 8. Orders, Order Item Snapshots, Payments & Bills
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `orders` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `legacy_mongo_id` CHAR(24) NULL,
  `order_code` VARCHAR(24) NOT NULL,
  `order_type` ENUM('DINING', 'DINE_IN', 'TAKEAWAY') NOT NULL DEFAULT 'DINING',
  `table_number` TINYINT UNSIGNED NULL DEFAULT NULL,
  `customer_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `customer_name` VARCHAR(80) NOT NULL DEFAULT '',
  `customer_mobile` VARCHAR(16) NOT NULL DEFAULT '',
  `original_subtotal_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `product_offer_discount_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `eligible_subtotal_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `subtotal_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `coupon_discount_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `total_savings_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `applied_coupon_id` BIGINT UNSIGNED NULL DEFAULT NULL,
  `applied_coupon_code` VARCHAR(32) NOT NULL DEFAULT '',
  `applied_coupon_name` VARCHAR(120) NOT NULL DEFAULT '',
  `applied_coupon_discount_type` VARCHAR(20) NOT NULL DEFAULT '',
  `applied_coupon_discount_value` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `applied_coupon_scope` VARCHAR(20) NOT NULL DEFAULT '',
  `coupon_usage_released` TINYINT(1) NOT NULL DEFAULT 0,
  `tax_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `total_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `payment_method` ENUM('CASH', 'UPI') NOT NULL,
  `payment_status` ENUM('PENDING', 'PAID') NOT NULL DEFAULT 'PENDING',
  `order_status` ENUM(
    'NEW', 'PENDING', 'ACCEPTED', 'PREPARING', 'READY',
    'SERVED', 'COMPLETED', 'REJECTED', 'CANCELLED'
  ) NOT NULL DEFAULT 'NEW',
  `customer_note` VARCHAR(200) NOT NULL DEFAULT '',
  `paid_at` DATETIME(3) NULL DEFAULT NULL,
  `accepted_at` DATETIME(3) NULL DEFAULT NULL,
  `preparing_at` DATETIME(3) NULL DEFAULT NULL,
  `ready_at` DATETIME(3) NULL DEFAULT NULL,
  `completed_at` DATETIME(3) NULL DEFAULT NULL,
  `rejected_at` DATETIME(3) NULL DEFAULT NULL,
  `rejected_reason` VARCHAR(200) NOT NULL DEFAULT '',
  `cancellation_token_hash` VARCHAR(255) NOT NULL DEFAULT '',
  `cancelled_at` DATETIME(3) NULL DEFAULT NULL,
  `cancelled_by` ENUM('', 'CUSTOMER', 'ADMIN') NOT NULL DEFAULT '',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_orders_code` (`order_code`),
  UNIQUE KEY `uq_orders_legacy_mongo_id` (`legacy_mongo_id`),
  KEY `idx_orders_table_created` (`table_number`, `created_at`),
  KEY `idx_orders_status_created` (`order_status`, `created_at`),
  KEY `idx_orders_customer_created` (`customer_id`, `created_at`),
  KEY `idx_orders_mobile_created` (`customer_mobile`, `created_at`),
  KEY `idx_orders_coupon_created` (`applied_coupon_id`, `created_at`),
  CONSTRAINT `fk_orders_customer`
    FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_orders_coupon`
    FOREIGN KEY (`applied_coupon_id`) REFERENCES `coupons` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_orders_total` CHECK (`total_amount` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `order_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` BIGINT UNSIGNED NOT NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `product_code` VARCHAR(32) NOT NULL,
  `product_name` VARCHAR(160) NOT NULL,
  `category_name` VARCHAR(120) NOT NULL DEFAULT '',
  `original_unit_price` DECIMAL(10,2) NULL DEFAULT NULL,
  `unit_price` DECIMAL(10,2) NOT NULL,
  `has_offer` TINYINT(1) NOT NULL DEFAULT 0,
  `offer_label` VARCHAR(40) NOT NULL DEFAULT '',
  `offer_savings_per_unit` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `offer_savings_total` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `coupon_discount_share` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `quantity` INT UNSIGNED NOT NULL,
  `line_total` DECIMAL(10,2) NOT NULL,
  `final_line_total` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`),
  KEY `idx_order_items_order` (`order_id`),
  KEY `idx_order_items_product` (`product_id`),
  CONSTRAINT `fk_order_items_order`
    FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_order_items_product`
    FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_order_items_qty` CHECK (`quantity` >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 9. Internal Audit Logs, Availability History & Atlas Sync Logs (PRIVATE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `availability_history` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `product_id` BIGINT UNSIGNED NOT NULL,
  `previous_availability` VARCHAR(24) NOT NULL,
  `next_availability` VARCHAR(24) NOT NULL,
  `changed_by` VARCHAR(64) NOT NULL DEFAULT 'SYSTEM',
  `changed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_avail_hist_product` (`product_id`, `changed_at`),
  CONSTRAINT `fk_avail_hist_product`
    FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `actor_user_id` BIGINT UNSIGNED NULL,
  `actor_admin_id` VARCHAR(64) NOT NULL DEFAULT 'SYSTEM',
  `actor_role` VARCHAR(24) NOT NULL DEFAULT 'SYSTEM',
  `action` VARCHAR(80) NOT NULL,
  `entity_type` VARCHAR(48) NOT NULL,
  `entity_id` VARCHAR(64) NOT NULL DEFAULT '',
  `summary` VARCHAR(255) NOT NULL,
  `metadata_json` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_audit_created` (`created_at`),
  KEY `idx_audit_entity` (`entity_type`, `entity_id`),
  CONSTRAINT `fk_audit_actor`
    FOREIGN KEY (`actor_user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `atlas_publish_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `trigger_reason` VARCHAR(80) NOT NULL,
  `status` ENUM('SUCCESS', 'FAILED', 'SKIPPED_OFFLINE') NOT NULL,
  `published_products` INT UNSIGNED NOT NULL DEFAULT 0,
  `published_categories` INT UNSIGNED NOT NULL DEFAULT 0,
  `attempt_count` INT UNSIGNED NOT NULL DEFAULT 1,
  `error_message` TEXT NULL,
  `triggered_by` VARCHAR(64) NOT NULL DEFAULT 'SYSTEM',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_atlas_logs_created` (`created_at`),
  KEY `idx_atlas_logs_status` (`status`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
