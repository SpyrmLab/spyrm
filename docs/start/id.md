# Spyrm · Panduan awal

[Panduan bahasa Inggris](../../README.md) · [Keamanan](../../SECURITY.md)

## Kelompokkan pesan di browser

1. [Buka alat pelatihan di browser](https://spyrmlab.github.io/spyrm/) atau unduh [spyrm-offline.html](https://github.com/SpyrmLab/spyrm/releases/download/v0.30.0/spyrm-offline.html) dan buka file itu tanpa koneksi internet. Pilih **Bahasa Indonesia** di menu bagian atas.
2. Biarkan contoh bawaan dalam bahasa Inggris. Pilih **CPU**, lalu klik **Latih model**.
3. Di bagian **Coba modelmu**, ketik `Can you track my package?`, lalu ganti dengan `Please refund my jacket`. Hasil yang diharapkan berturut-turut adalah `Delivery` (pengiriman) dan `Returns` (pengembalian).

Coba juga `Where is the moon?`. Saat diuji dengan CPU, model memilih `Delivery` meski pertanyaan itu tidak cocok dengan kedua kategori tadi. Ganti beberapa contoh dengan pesanmu sendiri, latih ulang model, lalu bandingkan hasilnya.

Klik **Unduh HTML** untuk menyimpan alat klasifikasi yang bisa dipakai tanpa internet. Kamu juga bisa menyimpan model dalam format JSON. Kedua file bisa memuat kosakata dari contoh latihan. Simpan sendiri hasil ekspor jika kamu memakai data pribadi.

## Simpan riwayat dan periksa sumber

[Versi pratinjau desktop](../desktop.md) menyimpan riwayat eksperimen. Di [Echo Library](../library.md), kamu bisa mencari informasi dalam PDF dan memeriksa kutipan di halaman aslinya. Untuk menghasilkan jawaban, pasang model bahasa secara terpisah. Lihat juga [panduan GPU](../accelerators.md).

Di tab **Model**, buka perbandingan enam model dan pilih **Bahasa Indonesia**. Sebelum mengunduh model, lihat berapa jawaban yang cocok dengan kunci, seberapa sering model tetap menjawab saat bukti dihapus, dan berapa lama model merespons. Baca [cara pengujiannya](../reader-lesson.md#six-browser-models).

## Jalankan dari kode sumber

Siapkan Git dan Node.js versi 22 atau lebih baru. Buka terminal di folder yang belum memiliki subfolder bernama `spyrm`.

```sh
git clone https://github.com/SpyrmLab/spyrm.git
cd spyrm
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

Cari `"route": "releases"` di hasil prediksi. Model hanya menyarankan tujuan dan tidak menjalankan perintah. Untuk mengulang latihan, ganti `runs/first` dengan lokasi baru yang sama di [perintah latihan dan prediksi](../cli.md).

Di folder `spyrm`, jalankan `npm start`, lalu buka `http://127.0.0.1:4937/` di browser. Tekan `Ctrl+C` di terminal untuk menghentikan server.
