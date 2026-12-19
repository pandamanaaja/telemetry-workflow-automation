# Mini Project 1 — Database in the Cloud

Dokumentasi praktik Amazon RDS MySQL untuk membuat database, mengatur hak akses aplikasi, mengaktifkan automated backup, dan melakukan cleanup resource.

## Ringkasan

- Engine MySQL Community pada kelas instance Free Tier yang tersedia di region pilihan.
- Database aplikasi bernama `db_miniproject`.
- Tabel contoh `karyawan` dengan tiga baris data uji.
- User aplikasi dibatasi pada database aplikasi menggunakan prinsip least privilege.
- Automated backup diaktifkan dengan retensi pendek untuk lingkungan lab.
- Resource dihapus setelah praktik selesai untuk mencegah biaya berjalan.

## Nilai yang harus diisi saat praktik

Nilai produksi atau akun pribadi sengaja tidak disimpan di repository ini.

| Item | Nilai |
|---|---|
| AWS region | `YOUR_AWS_REGION` |
| RDS identifier | `YOUR_RDS_IDENTIFIER` |
| RDS endpoint | `YOUR_RDS_ENDPOINT` |
| VPC ID | `YOUR_VPC_ID` |
| Security Group ID | `YOUR_SECURITY_GROUP_ID` |
| Admin username | `YOUR_ADMIN_USERNAME` |
| Application username | `YOUR_APP_USERNAME` |
| Application password | Simpan di AWS Secrets Manager |
| Allowed admin IP | `YOUR_ADMIN_IP/32` |

Jangan menaruh password, access key, private key, endpoint aktif, atau IP publik pribadi di commit.

## Langkah utama

1. Buat RDS MySQL pada region dan kelas instance yang sesuai dengan akun.
2. Gunakan VPC dan security group khusus. Batasi TCP 3306 ke IP admin atau security group aplikasi.
3. Hubungkan melalui CloudShell atau host privat dengan TLS.
4. Jalankan [`schema.sql`](schema.sql) menggunakan akun admin.
5. Buat user aplikasi dan berikan akses hanya ke `db_miniproject`.
6. Uji login aplikasi dengan `SELECT` sederhana.
7. Aktifkan automated backup, tentukan backup window, dan verifikasi restore point.
8. Setelah dokumentasi selesai, hapus instance lab dan backup yang tidak diperlukan.

## Backup dan pemulihan

Automated backup bukan pengganti pengujian restore. Jadwalkan restore test di lingkungan terpisah, catat waktu pemulihan, dan hapus hasil test setelah verifikasi.

Dokumentasi ini berasal dari [dokumen proyek Google Docs](https://docs.google.com/document/d/1a2BbXUbSge5iWb4zxom_yFxXdBC2pA4Qv7cxeHArI2k/edit).
