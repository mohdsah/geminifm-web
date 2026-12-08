
## Muat naik fail (Supabase Storage)
Borang Lagu Baru dan Iklan boleh memuat naik MP3 (maks 10 MB), gambar sampul dan banner (maks 3 MB). Fail disimpan dalam projek Supabase `geminifm-media` (bucket awam `images` dan `audio`). Pelayar memuat naik terus melalui URL bertanda tangan yang dikeluarkan Worker, jadi kunci rahsia tidak pernah berada di laman web.
Jika URL projek Supabase berubah, kemas kini `connect-src` dalam `netlify.toml`.
