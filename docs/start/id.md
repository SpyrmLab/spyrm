# Spyrm · Mulai pakai Spyrm

[Panduan lengkap dalam bahasa Inggris](../../README.md) · [Keamanan](../../SECURITY.md)

Buka **spyrm-offline.html** di browser terbaru. Ubah contoh pesan di tiap kelompok, latih model, lalu coba kalimat yang belum pernah dipakai. Simpan bobotnya sebagai JSON atau ekspor alat HTML yang bisa dibuka tanpa internet.

Untuk menyimpan riwayat eksperimen, pakai [versi pratinjau desktop](../desktop.md). Model bahasa dan perangkat untuk melatihnya perlu dipasang terpisah.

Buka [Echo Library](../library.md) untuk bertanya tentang PDF dan memeriksa kutipan di halaman aslinya. Kamu juga bisa [memilih GPU](../accelerators.md) dan mengundang satu orang untuk mencoba model.

Di tab **Model**, buka [perbandingan enam model](http://127.0.0.1:4937/library#model-study) dan pilih **Bahasa Indonesia**. Kamu bisa mengecek jawaban persis, seberapa sering model tetap menjawab saat bukti dihapus, dan waktu menjawab sebelum memutuskan apa yang ingin diunduh. Pilih nama model untuk membuka rincian.

## Menjalankan kode sumber

Gunakan Node.js 22 atau lebih baru. Buka terminal di folder proyek dan pilih folder keluaran baru.

```sh
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

Hasil yang diharapkan adalah `releases`. Coba juga kirim pertanyaan di luar topik. Model bisa salah mengelompokkan pesan. Model ini hanya menyarankan tujuan dan tidak menjalankan perintah.

Jalankan `npm start` untuk membuka [lab lokal](http://127.0.0.1:4937/). Hentikan server dengan Ctrl+C. File hasil ekspor bisa memuat kosakata dari contoh latihan. Simpan data pribadi di perangkat sendiri.
