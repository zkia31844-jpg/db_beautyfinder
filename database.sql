CREATE DATABASE IF NOT EXISTS db_beautyfinder
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE db_beautyfinder;

DROP TABLE IF EXISTS user_search_history;
DROP TABLE IF EXISTS user_favorites;
DROP TABLE IF EXISTS user_sessions;
DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS store_categories;
DROP TABLE IF EXISTS cosmetic_stores;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS users;

CREATE TABLE users (
  user_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(100) NOT NULL,
  password VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB;

CREATE TABLE categories (
  category_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_name VARCHAR(100) NOT NULL,
  PRIMARY KEY (category_id),
  UNIQUE KEY uq_categories_name (category_name)
) ENGINE=InnoDB;

CREATE TABLE cosmetic_stores (
  store_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  store_name VARCHAR(150) NOT NULL,
  address TEXT NOT NULL,
  phone VARCHAR(30) DEFAULT NULL,
  latitude DECIMAL(10,7) NOT NULL,
  longitude DECIMAL(10,7) NOT NULL,
  location POINT NOT NULL SRID 4326,
  opening_hours VARCHAR(100) NOT NULL,
  description TEXT NOT NULL,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  image_url VARCHAR(500) DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (store_id),
  SPATIAL KEY idx_store_location (location)
) ENGINE=InnoDB;

CREATE TABLE store_categories (
  store_category_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  store_id INT UNSIGNED NOT NULL,
  category_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (store_category_id),
  UNIQUE KEY uq_store_category (store_id, category_id),
  CONSTRAINT fk_store_category_store FOREIGN KEY (store_id)
    REFERENCES cosmetic_stores(store_id) ON DELETE CASCADE,
  CONSTRAINT fk_store_category_category FOREIGN KEY (category_id)
    REFERENCES categories(category_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE reviews (
  review_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NULL,
  store_id INT UNSIGNED NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  comment VARCHAR(500) NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (review_id),
  CONSTRAINT chk_review_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT fk_review_user FOREIGN KEY (user_id)
    REFERENCES users(user_id) ON DELETE SET NULL,
  CONSTRAINT fk_review_store FOREIGN KEY (store_id)
    REFERENCES cosmetic_stores(store_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE user_sessions (
  session_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (session_id),
  UNIQUE KEY uq_user_sessions_token_hash (token_hash),
  KEY idx_user_sessions_expiry (expires_at),
  CONSTRAINT fk_user_sessions_user FOREIGN KEY (user_id)
    REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE user_favorites (
  user_id INT UNSIGNED NOT NULL,
  store_id INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, store_id),
  CONSTRAINT fk_user_favorites_user FOREIGN KEY (user_id)
    REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_user_favorites_store FOREIGN KEY (store_id)
    REFERENCES cosmetic_stores(store_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE user_search_history (
  user_id INT UNSIGNED NOT NULL,
  store_id INT UNSIGNED NOT NULL,
  viewed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (user_id, store_id),
  KEY idx_user_history_recent (user_id, viewed_at),
  CONSTRAINT fk_user_history_user FOREIGN KEY (user_id)
    REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_user_history_store FOREIGN KEY (store_id)
    REFERENCES cosmetic_stores(store_id) ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT INTO categories (category_name) VALUES
  ('Beauty Store'), ('Bodycare'), ('Haircare'), ('Makeup'), ('Parfum'), ('Skincare');

INSERT INTO cosmetic_stores
  (store_name, address, phone, latitude, longitude, location, opening_hours, description, status, image_url)
VALUES
  ('PGK Beauty Store', 'Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1237980706932986, 106.10704502698165,
   ST_SRID(POINT(106.10704502698165, -2.1237980706932986), 4326), '09.00-21.00', 'Beauty store Pangkalpinang untuk kebutuhan makeup dan perawatan kecantikan.', 'active', NULL),
  ('Toko Dian Kosmetik', 'Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1234937696125593, 106.10716451589998,
   ST_SRID(POINT(106.10716451589998, -2.1234937696125593), 4326), '09.00-21.00', 'Toko kosmetik dengan pilihan produk kecantikan harian.', 'active', NULL),
  ('Dian Beauty Corner', 'Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1167177868754530, 106.10609163226101,
   ST_SRID(POINT(106.10609163226101, -2.1167177868754530), 4326), '09.00-21.00', 'Beauty corner untuk makeup, skincare, dan produk perawatan diri.', 'active', NULL),
  ('Delilas Beauty', 'Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1263438272512425, 106.11209989942117,
   ST_SRID(POINT(106.11209989942117, -2.1263438272512425), 4326), '09.00-21.00', 'Toko kecantikan yang menyediakan produk makeup dan skincare.', 'active', NULL),
  ('Miss Glam Pangkalpinang', 'Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1238612397754224, 106.10807599500390,
   ST_SRID(POINT(106.10807599500390, -2.1238612397754224), 4326), '09.00-21.00', 'Pilihan kosmetik dan makeup untuk tampilan sehari-hari maupun acara.', 'active', NULL),
  ('Sociolla Transmart', 'Transmart Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1152140888941138, 106.11181154104071,
   ST_SRID(POINT(106.11181154104071, -2.1152140888941138), 4326), '10.00-22.00', 'Beauty store brand ternama untuk skincare, makeup, parfum, dan bodycare.', 'active', NULL),
  ('Cahaya Baru', 'Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1263964609097696, 106.11666065528236,
   ST_SRID(POINT(106.11666065528236, -2.1263964609097696), 4326), '08.30-21.30', 'Toko kebutuhan kosmetik, skincare, dan perawatan kecantikan.', 'active', NULL),
  ('Ita Cosmetik', 'Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1219815823918810, 106.10769999500367,
   ST_SRID(POINT(106.10769999500367, -2.1219815823918810), 4326), '09.00-21.00', 'Toko kosmetik dengan pilihan makeup dan perawatan kulit.', 'active', NULL),
  ('DRW Skincare', 'Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1150984781311200, 106.10154594608332,
   ST_SRID(POINT(106.10154594608332, -2.1150984781311200), 4326), '09.00-21.00', 'Toko skincare dengan produk perawatan wajah dan tubuh.', 'active', NULL),
  ('Sarang Kosmetik', 'Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1297972836870875, 106.11578490849503,
   ST_SRID(POINT(106.11578490849503, -2.1297972836870875), 4326), '08.30-21.00', 'Toko kosmetik untuk kebutuhan makeup, skincare, dan kecantikan harian.', 'active', NULL),
  ('D'' Viral Kosmetik', 'Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1170804680688880, 106.10875250267809,
   ST_SRID(POINT(106.10875250267809, -2.1170804680688880), 4326), '09.00-21.00', 'Toko kosmetik dengan pilihan makeup dan skincare.', 'active', NULL),
  ('HIKMAH BEAUTY', 'Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1272127516328947, 106.09262928663586,
   ST_SRID(POINT(106.09262928663586, -2.1272127516328947), 4326), '09.00-21.00', 'Beauty store untuk kebutuhan kecantikan dan perawatan diri.', 'active', NULL),
  ('NARA BEAUTY HOUSE', 'Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1326676974941720, 106.10622170519275,
   ST_SRID(POINT(106.10622170519275, -2.1326676974941720), 4326), '09.00-21.00', 'Beauty house untuk makeup, skincare, dan produk kecantikan.', 'active', NULL),
  ('SK KOSMETIK', 'Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1209169934815500, 106.10776665753572,
   ST_SRID(POINT(106.10776665753572, -2.1209169934815500), 4326), '09.00-21.00', 'Toko kosmetik dengan produk makeup dan perawatan kulit.', 'active', NULL),
  ('IYOU Beauty Store', 'Pangkalpinang, Kepulauan Bangka Belitung', 'Belum tersedia', -2.1142532763037480, 106.08754072270686,
   ST_SRID(POINT(106.08754072270686, -2.1142532763037480), 4326), '09.00-21.00', 'Beauty store untuk skincare, makeup, dan kebutuhan kecantikan.', 'active', NULL);

INSERT INTO store_categories (store_id, category_id)
SELECT s.store_id, c.category_id
FROM cosmetic_stores s
JOIN categories c ON
  (c.category_name='Beauty Store'
  OR (c.category_name='Skincare' AND s.store_id IN (1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16))
  OR (c.category_name='Makeup' AND s.store_id IN (1,2,3,4,5,6,7,8,10,11,12,13,14,15,16))
  OR (c.category_name='Bodycare' AND s.store_id IN (1,3,6,9,12,13,16))
  OR (c.category_name='Haircare' AND s.store_id IN (3,5,7,11,14))
  OR (c.category_name='Parfum' AND s.store_id IN (5,6,12,16)));

INSERT INTO users (name, email, password) VALUES
  ('Pengguna BeautyFinder', 'pengguna@beautyfinder.local', '$2b$10$beautyfinder-demo-password-not-for-production');

INSERT INTO reviews (user_id, store_id, rating, comment) VALUES
  (1, 1, 5, 'Pilihan produk lengkap dan pelayanan ramah.'),
  (1, 2, 5, 'Lokasinya mudah dijangkau dan banyak promo.'),
  (1, 3, 4, 'Produk skincare cukup lengkap.'),
  (1, 4, 5, 'Tempat nyaman untuk mencari kebutuhan perawatan.'),
  (1, 5, 4, 'Harga terjangkau dan variasi makeup cukup banyak.'),
  (1, 6, 5, 'Toko kecantikan dengan pilihan brand yang beragam.'),
  (1, 7, 4, 'Buka cukup pagi dan mudah ditemukan.'),
  (1, 8, 5, 'Pilihan makeup dan skincare modern.'),
  (1, 9, 5, 'Produk perawatan wajah cukup lengkap.'),
  (1, 10, 4, 'Lokasi mudah dicari dan pilihan kosmetik lengkap.'),
  (1, 11, 5, 'Pilihan kosmetik cukup lengkap.'),
  (1, 12, 4, 'Lokasi beauty store mudah dijangkau.'),
  (1, 13, 5, 'Pilihan skincare dan makeup bervariasi.'),
  (1, 14, 4, 'Toko kecantikan yang nyaman dikunjungi.'),
  (1, 15, 5, 'Produknya lengkap untuk perawatan harian.');
