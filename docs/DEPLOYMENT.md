# Deployment ke VPS Linux (tahap berikutnya)

Belum ada yang dipasang di server luar. Dokumen ini menyiapkan langkahnya. Skrip `deploy/stream.sh` sudah dijalankan di Linux tanpa GPU dan menghasilkan video lokal; unit systemd dan Dockerfile **belum** diuji di VPS sungguhan.

## Susunan

```
netizenfc.service          server permainan, 127.0.0.1:4310
netizenfc-stream.service   Xvfb 720x1280 → Chrome → FFmpeg (H.264) → RTMP
```

## Kebutuhan

Ubuntu Server 24.04, Node.js 22.13+, Google Chrome atau Chromium (paket .deb, bukan snap), Xvfb, FFmpeg, Mesa (`libgl1-mesa-dri`), dan PulseAudio bila suara ingin ikut tersiar.

## Langkah

```
sudo useradd --system --create-home netizenfc
sudo mkdir -p /opt/netizen-fc && sudo cp -r . /opt/netizen-fc
sudo cp deploy/*.service /etc/systemd/system/
sudo install -d -m 700 /etc/netizenfc
sudoedit /etc/netizenfc/stream.env        # NFC_RTMP_URL=rtmp://alamat/kunci
sudo chmod 600 /etc/netizenfc/stream.env
sudo systemctl daemon-reload
sudo systemctl enable --now netizenfc
```

Uji dulu tanpa menyiarkan ke mana pun:

```
NFC_OUT=/tmp/uji.mp4 NFC_SECONDS=30 deploy/stream.sh
```

Bila gambarnya benar, baru nyalakan `netizenfc-stream`.

## Dashboard dari jauh

Jangan membuka port 4310 ke internet. Gunakan terowongan SSH:

```
ssh -L 4310:127.0.0.1:4310 pengguna@alamat-vps
```

lalu buka `http://localhost:4310/admin/` di laptop.

## Perkiraan beban

Lihat PERFORMANCE.md. Pada mesin uji 2 inti, server, Chrome mode Rendah, dan FFmpeg bersama-sama memakai hampir dua inti penuh dan masih kekurangan tenaga. Pada VPS 4 sampai 8 vCPU ada ruang lebih, tetapi vCPU berbagi bisa naik turun. **Kelayakannya baru bisa dipastikan dengan menjalankan `npm run bench` dan `deploy/stream.sh` di VPS itu sendiri.**

## Sebelum menyiarkan sungguhan

- Periksa kebijakan TikTok LIVE yang berlaku tentang siaran otomatis dan konten simulasi.
- Dapatkan stream key resmi dari akunmu sendiri dan simpan hanya di `stream.env`.
- Pasang pemantauan: `GET /api/health` dan `GET /api/metrics`.
