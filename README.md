# BeautyFinder

Prototipe pencarian toko kosmetik dan skincare terdekat di Kota Pangkalpinang.

## Struktur

- `frontend/`: React 19, Tailwind CSS, Leaflet
- `backend/`: Express.js dan MySQL
- `database.sql`: schema lengkap, kategori, dan data seed toko Pangkalpinang

## Database

Gunakan Laragon MySQL 8.4.3. Untuk instalasi baru, import `database.sql`:

```powershell
& "C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysql.exe" --host=127.0.0.1 --port=3306 --user=root < "C:\laragon\www\db_beautyfinder\database.sql"
```

Database menyimpan koordinat sebagai `latitude`, `longitude`, dan titik geospasial SRID 4326. API menghitung jarak Haversine untuk mengurutkan toko dalam radius pilihan.

Jika database BeautyFinder sudah berisi data, **jangan impor ulang `database.sql`** karena file itu membuat ulang tabel dan data. Jalankan migrasi berikut untuk menambahkan tabel akun, sesi, favorit, dan riwayat tanpa menghapus data toko:

```powershell
& "C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysql.exe" --host=127.0.0.1 --port=3306 --user=root < "C:\laragon\www\db_beautyfinder\database-migration.sql"
```

Pengguna dapat mendaftar dengan email dan kata sandi minimal 8 karakter. Kata sandi disimpan sebagai hash, sedangkan sesi disimpan dalam bentuk hash token. Saat mendaftar, favorit dan riwayat lokal di browser tersebut ditambahkan ke akun. Setelah masuk di perangkat lain, aplikasi memuat data akun dari MySQL.

## Jalankan backend

```powershell
cd C:\laragon\www\db_beautyfinder\backend
npm install
npm run dev
```

API berjalan di `http://localhost:4000`.

### Akses dari perangkat lain dalam satu Wi-Fi

1. Pastikan migrasi database di atas sudah dijalankan.
2. Cari alamat IPv4 komputer server dengan `ipconfig`.
3. Pada `frontend/.env`, atur `VITE_API_URL=http://ALAMAT-IP-KOMPUTER:4000/api`.
4. Pada `backend/.env`, atur `CORS_ORIGIN=http://localhost:5173,http://ALAMAT-IP-KOMPUTER:5173`.
5. Jalankan frontend dengan `npm run dev -- --host 0.0.0.0`. Izinkan Node.js melewati Windows Firewall pada jaringan privat jika diminta.
6. Di perangkat lain pada Wi-Fi yang sama, buka `http://ALAMAT-IP-KOMPUTER:5173`, lalu masuk menggunakan akun yang sama.

Setelah mengubah file `.env`, mulai ulang terminal frontend dan backend. Untuk akses dari luar jaringan lokal, aplikasi dan API perlu di-host pada server yang dapat dijangkau melalui HTTPS dan terhubung ke database yang sama. Jangan membuka port MySQL langsung ke internet.

## Jalankan frontend

Buka terminal terpisah:

```powershell
cd C:\laragon\www\db_beautyfinder\frontend
npm install
npm run dev
```

Aplikasi frontend berjalan di `http://localhost:5173`.

## Fitur

- Geolokasi pengguna dan fallback pusat Kota Pangkalpinang
- Peta Leaflet serta marker pengguna/toko
- Pencarian nama toko/alamat
- Filter kategori dan radius
- Urutan toko berdasarkan jarak
- Peta dan kartu toko terhubung dengan koordinat
- Arah Google Maps
- Kategori, jam buka, telepon, rating, dan ulasan
- Pendaftaran/masuk akun serta sinkronisasi favorit dan riwayat lintas perangkat
