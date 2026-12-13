# Vakit uygulama planı

## Amaç

Bir işletme, müşterilerine kendi randevu bağlantısını veya QR kodunu verebilmeli. Müşteri bir hizmeti, çalışanı ve uygun saati seçip randevu alabilmeli. İşletme, gelen talepleri yönetebilmeli ve onaylanan randevulardan haber alabilmeli.

## Kullanıcı akışları

1. İşletme sahibi e-posta ve parolayla çalışma alanı açar. İlk kurulumda işletmenin saat dilimi İstanbul, hafta içi çalışma saatleri 09.00–18.00 olur.
2. Sahip hizmetin adını, süresini, varsa fiyatını ve iki randevu arasında gereken hazırlık süresini girer. Her hizmeti sunacak ekip üyelerini seçer.
3. İşletme haftalık çalışma aralıklarını ve kapalı tarihleri belirler. Ekip üyeleri işletme saatlerini devralabilir veya daha dar bir program kullanabilir.
4. İşletme sabit adresini kopyalar veya QR kodunu PNG olarak indirir. Randevu kabulünü istediği zaman açıp kapatabilir.
5. Müşteri hesabı olmadan hizmet, çalışan, gün ve saat seçer. Adı ve telefonuyla işlemi tamamlar. E-posta ve not bırakmak isteğe bağlıdır. Çalışan tercihi yoksa sistem o saatte uygun birini atar.
6. Otomatik onay açıksa randevu hemen kesinleşir. Manuel onayda randevu talebi panelden onaylanana veya iptal edilene kadar saati tutar. Müşteri sonucu özel takip bağlantısından görür ve zamanı gelmeden iptal edebilir.
7. Panel, yeni talep, onay ve müşteri iptallerini bildirim kutusunda gösterir. İşletme onay e-postalarını açmışsa ve sunucu SMTP ile yapılandırılmışsa, onay sırasında e-posta da gönderilir.

## Müsaitlik kuralları

- Saatler işletmenin yerel saat diliminde girilir ve gösterilir. Randevu başlangıcı, bitişi ve hazırlık süresinin bitişi UTC olarak saklanır.
- İşletme ve çalışan aralıkları kesiştirilir. Kapalı tarihler, geçmiş saatler, önceden bildirim süresine girmeyen zamanlar ve randevu ufku dışındaki tarihler çıkarılır.
- Başlangıçlar ayarlanan adımla üretilir. Hizmet ve hazırlık süresi aralığa sığmalıdır. Bir randevunun hazırlığı bittiğinde sonraki randevu başlayabilir.
- İşlem sırasında müsaitlik yeniden hesaplanır. SQLite yazma işlemiyle birlikte yapılan bu kontrol aynı çalışan için örtüşen iki kaydın oluşmasını önler. Tarayıcı aynı işlemi tekrar gönderdiğinde mevcut randevu döner.
- Süre, hizmet adı, çalışan adı ve fiyat randevuya kaydedilir. Sonraki katalog değişiklikleri geçmiş kayıtları değiştirmez.

## Veri ve teknik yapı

| Alan | Saklanan bilgiler |
| --- | --- |
| Hesap ve oturum | Parola özeti, oturum anahtarı özeti, oturum bitişi |
| İşletme | Sabit adres, profil, haftalık çalışma saatleri, saat dilimi, rezervasyon kuralları |
| Hizmet ve ekip | Süre, hazırlık arası, fiyat, hizmet-çalışan eşleştirmesi, çalışma saatleri |
| Randevu | Müşteri iletişim bilgileri, zaman, durum, hizmet anlık görüntüsü, özel bağlantı anahtarı özeti |
| Bildirim | Olay, okunma durumu, yapılandırıldıysa e-posta gönderim durumu |

- React ve TypeScript işletme panelini ve müşteri akışını sağlar. Express ve SQLite aynı uygulama sürecinde çalışır.
- Panel işlemleri oturum ve işletme kimliğiyle sınırlandırılır. Açık API, müşteri sayfasının gerektirdiği katalog ve saat bilgilerini sağlar. Özel randevu bağlantıları tahmin edilemeyen anahtar kullanır.
- SQLite kalıcı diskte çalışır. E-posta kuyruğu veritabanında saklanır ve geçici gönderim hatalarını tekrar dener.
- Örnek işletme ayrı bir demo çalışma alanında oluşturulur. Gerçek hesaplar kendi verileriyle başlar.

## Uygulama sırası ve tamamlanma ölçütleri

1. Repo, veri modeli, hesap ve oturum uçlarını kur.
2. Hizmet, ekip, saat ve müsaitlik kurallarını işlemsel randevu kaydıyla bağla.
3. İşletme panelini, müşteri adımlarını, özel takip sayfasını ve QR paylaşımını tamamla.
4. Manuel ve otomatik onayı, panel bildirimlerini ve SMTP kuyruğunu bağla.
5. Çakışan iki eşzamanlı istekten birinin reddedildiğini, iptalin saati tekrar açtığını, çalışan hizmet eşleşmelerinin uygulandığını ve farklı işletmelerin birbirinin verisini göremediğini doğrula. Masaüstü ve mobil müşteri akışını tarayıcıda çalıştır.
6. Kurulum, yayın adresi, veritabanı diski ve e-posta gereksinimlerini belgeleyip projeyi GitHub'a teslim et.
