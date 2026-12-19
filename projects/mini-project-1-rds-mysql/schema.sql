-- Run after connecting to the intended RDS instance.
-- Replace the database and user password through a secret manager.

CREATE DATABASE IF NOT EXISTS db_miniproject;

USE db_miniproject;

CREATE TABLE IF NOT EXISTS karyawan (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nama VARCHAR(120) NOT NULL,
  divisi VARCHAR(120) NOT NULL,
  tanggal_masuk DATE NOT NULL
);

INSERT INTO karyawan (nama, divisi, tanggal_masuk) VALUES
  ('Sample Employee 1', 'Cloud Engineering', '2026-01-01'),
  ('Sample Employee 2', 'DevOps', '2026-01-02'),
  ('Sample Employee 3', 'Security', '2026-01-03');

-- Run as an administrator and replace the password outside source control.
CREATE USER IF NOT EXISTS 'app_user'@'%' IDENTIFIED BY 'SET_IN_A_SECRET_MANAGER';
GRANT ALL PRIVILEGES ON db_miniproject.* TO 'app_user'@'%';
FLUSH PRIVILEGES;

SELECT * FROM karyawan;
SHOW GRANTS FOR 'app_user'@'%';
