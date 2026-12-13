# Vakit

Randevuyla çalışan işletmeler için Türkçe, mobil uyumlu randevu uygulaması. İşletmeler çalışma saatlerini, hizmetlerini ve ekiplerini yönetir. Müşteriler işletmenin bağlantısını veya QR kodunu kullanarak randevu alır.

## Başlarken

Node.js 24 ve npm gerekir.

```sh
npm ci
npm run dev
```

Uygulama varsayılan olarak `http://localhost:3000` adresinde çalışır. Geliştirme modunda ana sayfa ayrı bir demo çalışma alanı açar. **İşletme hesabı oluştur** ile kendi işletmeni kurabilir veya `/kayit` sayfasını doğrudan açabilirsin. Her işletme hesabı bir çalışma alanı yönetir. Demo çalışma alanları yedi gün sonra silinir.

## İşletme akışı

1. **Çalışma saatleri** ekranından açık günleri, molaları ve kapalı tarihleri ayarla. Gece yarısında kapanmak için bitiş saatini 00.00 gir. Gece yarısından sonraki saatleri ertesi güne ekle.
2. **Ekip** ekranından çalışanları ve varsa kişiye özel saatleri ekle.
3. **Hizmetler** ekranından süre, isteğe bağlı hazırlık arası ve fiyat gir. Hizmeti sunan ekip üyelerini seç.
4. **Ayarlar** ekranından randevu aralığını, kaç gün önceden rezervasyon alınacağını ve onay biçimini belirle.
5. **Link ve QR** ekranından sabit müşteri bağlantısını kopyala veya QR kodunu PNG olarak indir. İşletme adını güncellediğinde bağlantı aynı kalır.
6. **Randevular** ekranında talepleri yönet. Müşteri randevu durumunu ve iptal seçeneğini özel takip bağlantısından görür. Onaylı randevusunu takvimine ekleyebilir.

Panelde yeni talepler, onaylar ve iptaller için bildirim gösterilir. Manuel onay bekleyen talepler saati tutar. İptal edilen talepler saati serbest bırakır. SQLite işlemi içinde yapılan müsaitlik kontrolü, eşzamanlı isteklerde aynı çalışan için çakışan randevuları engeller.

## Üretim kurulumu

```sh
cp .env.example .env
npm ci
npm run build
npm start
```

Uygulamayı kalıcı diski olan bir Node.js sunucusunda çalıştır. TLS sonlandıran bir ters vekil veya barındırma servisi kullanıyorsan güvenilen vekil sayısını `TRUST_PROXY` ile ayarla.

| Değişken | Kullanım |
| --- | --- |
| `PORT` | HTTP portu. Varsayılan 3000. |
| `APP_ORIGIN` | Uygulamanın müşterilerin erişebildiği HTTPS kök adresi. Linkler ve QR kodları bu adresi kullanır. |
| `DATABASE_PATH` | Kalıcı diskteki SQLite dosyası. Varsayılan `./data/vakit.sqlite`. |
| `DEMO_MODE` | `1` demo çalışma alanını açar. Üretim varsayılanı kapalıdır. |
| `TRUST_PROXY` | Sunucu ile istemci arasındaki güvenilen ters vekil sayısı. Doğrudan bağlantıda varsayılan 0. |

Veritabanını SQLite yedekleme araçlarıyla yedekle. SQLite dosyasını ve yan dosyalarını uygulama sürecinin yazabileceği aynı kalıcı dizinde tut. `GET /api/health` sunucunun ayakta olduğunu kontrol etmek için kullanılabilir.

### Onay e-postası

E-posta göndermek için `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` ve gerekiyorsa `SMTP_USER` ile `SMTP_PASS` ayarla. SMTPS portu 465 için TLS varsayılan olarak açıktır. SMTP kimlik bilgileri kullanıldığında TLS zorunludur. Teslimata izin verilen işletme hesaplarını `SMTP_RECIPIENTS` içinde virgülle ayır. Ardından ilgili işletme hesabından **Ayarlar → Bildirimler → Onay e-postası** seçeneğini aç.

Onay e-postaları SQLite kuyruğuna yazılır. Geçici gönderim hatalarında kuyruk yeniden dener. Panel bildirimleri SMTP ayarlarından bağımsız çalışır.

## Geliştirme

```sh
npm test
npm run typecheck
```

- `web/` React ve TypeScript arayüzü.
- `server/` Express API, slot hesaplama, SQLite ve e-posta kuyruğu.
- `shared/` İstemci ve sunucunun ortak veri tipleri.
- `tests/` API akışları, çakışma, veri kalıcılığı ve saat dilimi testleri.
- [Uygulama planı](docs/uygulama-plani.md)
