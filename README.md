# geminifmv2-web: laman web GeMiniFm

Laman statik (tiada proses build). Setiap halaman berdiri sendiri: folder sendiri dengan `index.html`, `style.css` dan `script.js` sendiri. Tiada kod CSS atau JS yang dikongsi antara halaman, jadi mengubah satu halaman tidak menjejaskan yang lain.

| Halaman | Folder | Fungsi |
|---|---|---|
| Utama | `/` (`index.html`, `style.css`, `script.js`) | Pemain radio, Top 5 carta, lagu baru, iklan |
| Carta | `carta/` | Carta mingguan, undi, cari lagu |
| Lagu Baru | `promo/` | Senarai promo lagu, borang hantar lagu |
| Iklan | `iklan/` | Senarai iklan bisnes, borang pasang iklan |
| Akaun | `akaun/` | Log masuk, daftar, profil |
| Pemain | `player/` | Pemain pop-up (terus bermain semasa melayari halaman lain) |
| Admin | `admin/` | Kelulusan promo dan iklan (token DJ) |
| 404 | `404.html`, `404.css` | Halaman tiada |

## Ubah URL Worker
Baris `var API = '...'` di bahagian atas setiap `script.js` (7 fail) dan baris `connect-src` dalam `netlify.toml`.

## Ubah warna / gaya
Pembolehubah warna ada di bahagian atas setiap `style.css` (`:root`). Bahagian "Khas halaman ini" di hujung fail ialah gaya halaman itu sahaja.

## Deploy ke Netlify
Repo GitHub: Base directory = folder ini, Build command kosong, Publish directory = `.`.
