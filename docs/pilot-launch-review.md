# Relavium Managed Inference pilotu için dört karar önerisi

**19 Aralık 2026 · Ödeme sağlayıcısı güncellemesi 25 Aralık 2026 · Product Phase 2 · Build Phase 5 · Pilot planı ve öneriler**

[Ürün kararları](analysis/private/product-decisions.md) 136. soruya kadar alınan kararları ve [88. karardaki kapsam açıklamasını](analysis/private/product-decisions.md#88-pilot-managed-model-catalog) içerir. Proje sahibi şirket kuruluşunu, ödeme sağlayıcısı anlaşmasını ve model sağlayıcılarının ticari izinlerini paralel yürütecek. İlk iki bölüm bu çalışmaya kaynak sağlar. [Model kapsamı ve öneriler](#3-model-erişimi-free-listesi-ve-iki-öneri-grubu) ile [teknik altyapı](#4-mimari-yayın-ve-işletme) pilotun planlama temelidir.

Model ailelerini geniş tutma kararı kesinleşti. Tek tek model sürümleri, ilk giriş önerileri, altyapı boyutları ve maliyetler doğrulama bekliyor. Tutarlar aksi belirtilmedikçe vergi öncesi planlama senaryolarıdır. Sağlayıcı koşulları sözleşme sırasında yeniden kontrol edilmeli. İzole geliştirme onaylandı. Satın alma, gerçek entegrasyon ve yayın için ayrıca onay gerekiyor.

[Geliştirme yol haritası](roadmap/README.md) üç reponun işlerini bir araya getirir. [Model seçimi](roadmap/p03-model-publication.md), [altyapı](roadmap/p01-foundation.md) ve [yayın kontrolleri](roadmap/p10-pilot-release.md) için görevler ve kabul ölçütleri ilgili fazlarda yer alır.

## Önerilen karar paketi

| Karar | Önerim | Kararı değiştirecek bulgu |
| --- | --- | --- |
| 1 · Şirket | Önce Türkiye'de hak sahibi, uygun mevcut şirketi değerlendir. Yoksa yeni bir Ltd. Şti. için teklif al. | Türkiye'den tahsilat veya sağlayıcı sözleşmesi mümkün olmazsa, engelin gerçekten ülke kaynaklı olduğunu yazılı doğrula. Birleşik Krallık ve ABD'yi somut ticari gerekçelerle değerlendir. |
| 2 · Ödeme | [25 Aralık kararıyla](decisions/0019-merchant-boundary.md) ilk sağlayıcı Dodo Payments. Yazılı kabul bekleniyor. Tek sözleşmeli satıcı, USD, kart ve uygun işlemlerde Link. | Süresiz ön ödeme, otomatik yükleme veya marjlı model kullanımının reddi. Hiçbiri tüm kapsamı kabul etmezse ürün kararı yeniden açılır. |
| 3 · Modeller | Tüm popüler model ailelerini kapsama al. Uygun bulunan modellerin tamamını sun. Free ve ücretli kullanıcılar için üçer başlangıç önerisi belirle. | Yazılı yetki, veri koşulları, model erişimi, ölçüm doğruluğu veya test başarısı eksikse ilgili rota yayımlanmaz. |
| 4 · Teknik plan | Tek portal deposu, ayrı servisler, Bun ve Hono, iki Almanya lokasyonunda Hetzner. İki yük dengeleyici ve yedeklerle aylık **275 €** işletme bütçesi. | CX stokları ve yük testi bütçeyi en çok etkileyen iki değişken. İkinci lokasyona geçiş ölçülmeden hizmet garantisi verilmez. |

**Ekonomik sonuç.** Örnek müşteri karmasında 100 ücretli hesapla aylık sonuç, ücretli hakkın %60'ı ve 100 $ Free tüketimiyle yaklaşık **−601 $**. Aynı karmada ve 500 $ Free giderinde başabaş yaklaşık **156 ücretli hesap**, ücretli hakların tamamı kullanılırsa **244 hesap**. Hedefi aşan Free trafiği otomatik kesilmez. Hesaplar ve kapsam aşağıda.

**Pilot kapsamı.** Şirket ve ödeme kararları netleştiğinde seçilen kuruluşların koşulları aşağıdaki teknik planla karşılaştırılacak. [Onaylanan pilot](analysis/private/product-decisions.md#78-first-pilot-scope) açık kayıt, Free, beş ücretli bireysel plan, gerçek ödeme, kampanyalar ve yönetim panelini birlikte içeriyor.

## 1. Şirket ve satış sorumluluğu

### Önce hangi şirketin hangi sözleşmeyi imzalayacağını netleştirelim

Türkiye'den yönetim varsayımıyla çalıştım. HodeTech adından şirket türü, kuruluş ülkesi veya fikrî mülkiyetin sahibi çıkarılamaz. Operatör şirket yazılımı işletir, sağlayıcı hesabının sahibidir ve model maliyetini taşır. **Merchant of Record (MoR)** modelinde son müşteriye satışı ve ilgili tahsilatı üstlenen taraf sözleşmedeki MoR'dur. Ödeme ekranı, müşteri belgesi ve iade yazışması aynı satıcıyı göstermeli. Operatörün MoR ile hesaplaşması, sağlayıcı faturaları, yerel vergi ve muhasebe yükümlülükleri ayrıca incelenir.

| Seçenek | Doğrulanabilen tutar ve koşul | Relavium için değerlendirme |
| --- | --- | --- |
| Türkiye | Ltd. Şti. için en az 50.000 TL sermaye 24 ay içinde ödenebilir. A.Ş. için asgari 250.000 TL, dörtte biri tescilden önce. Bunlar sermaye tutarlarıdır. [Ticaret Bakanlığı](https://www.ticaret.gov.tr/ic-ticaret/sirketler/sirket-bilgiler) | Uygun mevcut şirket varsa yeni kuruluş ve ikinci ülke operasyonu gerekmeyebilir. Yazılım hakları, USD hesabı, MoR ödemesi ve ortakların kimlik uygunluğu doğrulanmalı. Yeni kuruluşta yatırım planı yoksa ilk aday Ltd. Şti. |
| Birleşik Krallık Ltd | Çevrimiçi kuruluş 100 £, 12 aylık dönemin ilk teyit bildirimi 50 £. Yönetici yurt dışında oturabilir. Birleşik Krallık adresi ve ilgili yönetici ve kontrol sahipleri için kimlik doğrulaması gerekir. [Ücretler](https://www.gov.uk/government/publications/companies-house-fees/companies-house-fees), [yönetici](https://www.gov.uk/limited-company-formation/appoint-directors-and-company-secretaries), [kimlik](https://www.gov.uk/guidance/verifying-your-identity-for-companies-house) | Gerçek banka, adres, muhasebe, işletme düzeni ve somut müşteri ihtiyacı varsa değerlendir. Stripe ülke uygunluğu tek başına kabul garantisi sağlamaz. |
| ABD Delaware C-Corp | Atlas örneği 500 $, ilk yıl kayıtlı temsilci dahil, sonrasında 100 $/yıl. Delaware yerli muafiyetsiz şirket raporu 50 $, franchise vergisi hesaplama yöntemine bağlı olarak en az 175 $ veya 400 $. [Atlas](https://stripe.com/atlas), [Delaware](https://corp.delaware.gov/paytaxes/) | ABD yatırım turu veya müşteri satın alma koşulu varsa öncelik kazanır. Pay yapısı vergiyi değiştirebilir. Federal beyan, muhasebe ve banka giderleri ayrıca hesaplanmalı. |

Bu rakamlar toplam sahip olma maliyetini karşılaştırmaya yetmez. Üç seçenek için aynı 12 aylık teklife kuruluş, adres, danışman, muhasebe, beyan, banka, kur farkı, sözleşme, fikrî hak devri ve kapatma giderlerini koymayı öneriyorum. [GİB'in iş merkezi ölçütü](https://gib.gov.tr/vergi-konulari/2/19_kurumlar_vergisinin_beyani/19/129/675) nedeniyle fiilen Türkiye'den yönetilen yabancı şirkette Türkiye'deki mükellefiyet ayrıca incelenmeli. Yabancı kuruluşla otomatik vergi avantajı varsaymadım.

### Ticari ve hukuki kontrol listesi

| Konu | Satış öncesinde dosyada bulunması gereken kanıt |
| --- | --- |
| Haklar ve para akışı | Operatörün unvanı, yetkilileri, faydalanıcıları, banka ve yazılım hakları. Örnek müşteri faturası, MoR hesap özeti, şirkete ödeme, iade ve kur kaydının birbirine bağlandığı bir aylık örnek. Mali müşavir brüt/net sunumu, şirketin kime hangi belgeyi keseceğini, KDV ve ön ödeme muhasebesini inceler. |
| Türkiye'de USD | MoR'un gerçekten hangi ülkede hangi sıfatla satış yaptığını belirle. Türkiye'de yerleşik tarafların yazılım ve hizmet sözleşmelerindeki döviz koşullarını ayrıca incele. [Hazine ve Maliye Bakanlığı açıklaması](https://ms.hmb.gov.tr/uploads/2025/11/Sikca-Sorulan-Sorular-ba3feb0209aa5f1a.pdf#page=3) her yazılımı aynı kapsamda ele almıyor. USD kararıyla çelişki çıkarsa ilgili pazar için açık karar gerekir. |
| Süresiz ön ödeme | Yalnız Relavium'un kendi hizmetinde tüketilen, devredilemeyen, nakde çevrilemeyen kullanım hakkı öneriyorum. İadeler özgün ödeme aracına gider. MoR'un satıcı, operatörün hizmet sağlayıcı olduğu yapıyı ve sınırlı kullanım istisnasını [6493 sayılı Kanun](https://www.tcmb.gov.tr/wps/wcm/connect/2f1f7375-31cb-4c3b-b5c6-72d8561140a7/KANUN%2B6493.pdf?MOD=AJPERES#page=13) açısından hukukçu değerlendirmeli. Ürün adına bakarak muafiyet varsayılmamalı. Kullanılmamış bakiye, kapanış ve MoR değişiminde korunmalı. |
| Tüketici | Yedi günlük gönüllü iade politikası ayrı tutulur. Mesafeli satışta 14 günlük genel cayma çerçevesi, hizmete hemen başlama onayı, istisnalar, zorunlu iade ve iptal yolları ülke ve ürün türüne göre incelenir. Sürekli hizmet ile anında teslim edilen dijital içerik ayrı değerlendirilir. [Türkiye](https://tuketici.ticaret.gov.tr/yayinlar/tuketici-bilgi-rehberi/mesafeli-sozlesmeler-hakkinda-bilgilendirme), [AB direktifi, özellikle md. 9, 14 ve 16](https://eur-lex.europa.eu/legal-content/EN/ALL/?uri=CELEX%3A02011L0083-20260927) |
| Veri ve sözleşmeler | Kimlik, faturalama, destek, telemetri ve model isteği için ayrı veri akışları. Tarafların rollerini, alt işleyenleri, saklama sürelerini, silme ve ihlal bildirimini kayda al. Her aktarım için geçerli mekanizmayı belirle. KVKK standart sözleşmesi kullanılıyorsa imzadan itibaren beş iş günü içinde bildirim sürecini işlet. [KVKK](https://www.kvkk.gov.tr/Icerik/2053/Yurtdisina-Aktarim), [bildirim](https://www.kvkk.gov.tr/Icerik/8043/Standart-Sozlesme-Bildirim-Modulu-Hakkinda-Kamuoyu-Duyurusu), [AB aktarım hükümleri](https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/standard-contractual-clauses-scc_en) |

**Çıkış koşulu.** [Faz 5.A](https://github.com/HodeTech/Relavium/blob/628c3029e9c19da3d5e7db7bcad61f595f9f9b5b/docs/roadmap/phases/phase-5-managed-inference.md) ve güncel [P00-07 görevi](roadmap/p00-entry-conditions.md#p00-07-check-product-phase-1-and-r1) gerçek Managed entegrasyonu için Product Phase 1 kapsamındaki 0–4. fazların yayımlanıp sahada doğrulanmasını ve R1 incelemesinin tamamlanmasını gerektiriyor. [A kararıyla](decisions/0007-isolated-development.md) yerel geliştirme ve simülasyonlar başlayabilir. Şirket kuruluşu, ödeme anlaşması ve model sağlayıcılarının yazılı izinleri [paralel ilerleyecek](roadmap/entry-review.md#owner-checkpoints). Her sağlayıcı için yazılı izin, imzalı MoR sözleşmesi, veri işleme sözleşmesi (DPA), yayımlanacak alt işleyen listesi, veri yerleşimi, kabul edilebilir kullanım kuralları ve SOC 2 Type II yol haritası kayda alınmalı. Kurumsal sertifikasyon ve SLA kredileri pilot sonrası. Bu inceleme sözleşme veya hukuki görüş yerine geçmez.

## 2. Ödeme sağlayıcısı ve finansal kurallar

### Tek satış kanalı ve Link

**Link kullanılabilir, görünmesi işleme bağlı.** [Dodo'nun ödeme yöntemleri tablosu](https://docs.dodopayments.com/features/payment-methods) Stripe tarafından işlenen uygun ödemelerde Hindistan hariç Link'i ve abonelik desteğini listeliyor. Para birimi, müşteri ülkesi, işlem tipi ve işlemci seçimi sonucu değiştirebilir. Kart temel yol olsun. Apple Pay, Google Pay ve Link uygun olduğunda görünsün. Her birinin yenileme ve otomatik yükleme yetkisi ayrı doğrulansın.

**25 Aralık 2026 · Ürün sahibinin kararı.** İlk entegrasyonu Dodo ile hazırlıyoruz. Aşağıdaki alternatifler önceki maliyet ve uygunluk karşılaştırmasını koruyor. [Geçiş planı](runbooks/merchant-qualification.md#incident-handling-and-switching-mor) eski satışların, iadelerin ve belgelerin ilk satıcıda takibini öngörüyor.

Relavium ilk aşamada yalnız Dodo ile entegre olacak. Dodo'nun arka planda kullandığı işlemciyi Relavium ayrıca çağırmaz. Stripe Managed Payments seçeneğinde ise müşteri, satış ve işlem desteğinde Link markasını görür. [Stripe'ın açıklaması](https://docs.stripe.com/payments/managed-payments/how-it-works) ve [ADR-0014](https://github.com/HodeTech/Relavium/blob/main/docs/decisions/0014-managed-metering-quota-and-billing.md) uyarınca tek bir MoR, tek ödeme geçmişi ve tek iade hattı öneriyorum. Doğrudan Stripe Payments'a geçiş satıcı, vergi ve itiraz sorumluluğunu yeniden açar.

| Aday | Güçlü yanı | Karar ve maliyet |
| --- | --- | --- |
| **Dodo Payments** | [Türkiye listede](https://docs.dodopayments.com/miscellaneous/accepted-countries-and-territories). Kuruluş ülkesi yanında tüm yöneticilerin ve gerçek faydalanıcıların kimlikleri inceleniyor. [Fiat Credits](https://docs.dodopayments.com/features/credit-based-billing) ve [talebe bağlı ücret](https://docs.dodopayments.com/developer-resources/ondemand-subscriptions) belgelenmiş. | İlk ön değerlendirme. [Tarife](https://dodopayments.com/pricing) ABD içi kart %4 + 0,40 $, uluslararası ek %1,5, abonelik ve kullanım bazlı ödeme ek %0,5. [Kabul politikası](https://docs.dodopayments.com/miscellaneous/merchant-acceptance) nedeniyle yazılı ürün onayı şart. |
| **Lemon Squeezy** | [Türkiye'ye ödeme](https://docs.lemonsqueezy.com/help/getting-started/supported-countries) listeleniyor. Bireysel abonelik için yedek aday. | [Ücretler](https://docs.lemonsqueezy.com/help/getting-started/fees) %5 + 0,50 $, uluslararası ek %1,5, abonelik ek %0,5. ABD dışı banka ödemesinde ayrıca %1. [Kullanım bazlı faturalama](https://docs.lemonsqueezy.com/help/products/usage-based-billing) tüketim sonrasında çalışıyor. Süresiz ön ödeme, otomatik yükleme ve [ürün hakları](https://docs.lemonsqueezy.com/help/getting-started/prohibited-products) için ayrı onay gerekli. |
| **Stripe Managed Payments** | [Uygunluk listesi](https://docs.stripe.com/payments/managed-payments/eligibility) ABD ve Birleşik Krallık şirketlerini ve yerel istemciyle bulut hizmetini birleştiren bireysel ve ticari yapay zekâ ürünlerini içeriyor. | Türkiye işletme listesinde bulunmuyor. [MoR hizmeti](https://stripe.com/pricing) işlem ücretlerine ek %3,5. Yerel kart tarifesi ve varsa abonelik maliyeti kuruluş ülkesine göre hesaplanmalı. [Kredi kısıtları](https://stripe.com/legal/restricted-businesses), varsayılan yerel para dönüşümü ve harici iade yetkileri ayrıca incelenmeli. |
| **Paddle** | [Standart tarife](https://www.paddle.com/pricing) %5 + 0,50 $. | [Kabul politikası](https://www.paddle.com/help/start/intro-to-paddle/what-am-i-not-allowed-to-sell-on-paddle) saklanan parasal değeri ve mağaza kredisini kapsam dışı tutuyor. Mevcut ürün için yazılı açıklık olmadan kısa listeye almıyorum. |

**Dodo'daki kritik ayrım.** Teknik olarak USD kredisi oluşturulabiliyor. Kabul politikasının 7, 18, 21, 23 ve 30. maddeleri ise saklanan değer, dijital cüzdanlar, yetkisiz API satışı, bulut işlem kredileri ve aracı satışları sınırlıyor. Relavium'un kendi yazılımı, yerel yürütme, platform özellikleri ve yönetilen çıkarım birlikte incelenmeli. Ürünün ismini değiştirmek bu riski çözmez. Aynı politikanın 3. maddesi kullanılabilir değer sunmayan ön satışları dışlıyor. Önce gerçek ürün kapsamı ve mevcut CLI üzerinden koşullu ticari inceleme talep edilmeli. Sözleşme ancak çalışan bir Managed hizmetiyle yapılabiliyorsa Faz 5.A ile doğacak çelişki yetkili kararla çözülmeli.

### Ödeme sağlayıcısından istenecek yazılı yanıt ve kabul kanıtı

| Gereksinim | Mevcut kanıt ve önerilen doğrulama |
| --- | --- |
| Satış, para birimi ve ödeme | USD fiyat, USD tahsilat, müşterinin seçtiği yaklaşık yerel tutar ve banka kuru uyarısı. Dodo'da [Adaptive Pricing kapatılabiliyor](https://docs.dodopayments.com/features/adaptive-currency). Sepet, doğrulama ekranı, fatura ve ekstreyi aynı işlemle eşleştir. Uygulanacak vergi ve nihai tutar ödeme öncesi görünsün. Türkiye'ye banka ödemesinin para birimini, kesintiyi, bekleme ve bloke koşullarını ayrıca teyit et. |
| Fiyat ve plan | Beş planın aylık ve yıllık toplam on fiyatını dene. Yıllık ücret aylığın 10 katı, haklar aylık açılır. İlk ay indirimi yalnız yeni aylık aboneliğin ilk tahsilatında. Yükseltmede sağlayıcının otomatik oransal hesabı kapanabilmeli ve yeni dönem ödeme başarısında başlamalı. |
| Kartlar ve izin | Birden çok kayıtlı yöntem, tek ortak varsayılan. Yedek kart için ayrı onay, yalnız başarısız yenilemede kullanım. [Talebe bağlı ödeme](https://docs.dodopayments.com/developer-resources/ondemand-subscriptions) otomatik yüklemeye aday. Kayıtlı kartın değişmesi, yetkinin kaldırılması ve yeniden doğrulama gereksinimi birlikte denenmeli. Yedek kartın yükleme için hiç çağrılmadığı gösterilmeli. Bu kombinasyonun eksiksiz desteği açık. |
| Yenileme | [Dodo standart kurtarma planı](https://docs.dodopayments.com/features/recovery/payment-retries) açılırsa varsayılan pencere 13 gün. Üç gün seçilirse ilk iki deneme yaklaşık 12 ve 36. saatte, üçüncüsü 84. saatte pencere dışında kalır. İlk başarısızlık zamanı ile dönem sonunu karşılaştır. Kesin retleri tekrarlama. Tek bir taraf denemeleri yönetsin. Ücretli dönem sonunda Free'ye geç, en çok üç gün dene, başarı anından itibaren tam dönem ver. Yenilemeyi beklerken otomatik yükleme askıda. Son başarısızlıkta veya iptal yürürlüğe girince kapalı. |
| Bildirim ve belgeler | Aylıkta 3 gün, yıllıkta 30 ve 7 gün önce hatırlatma. İptal edilince kalan hatırlatmaları durdur. Zorunlu MoR e-postalarını eşleştir. Müşteri paneli ve Relavium e-postaları varsayılan İngilizce, Türkçe seçilebilir. Tek etkin bireysel veya ticari profil, abonelik ve yükleme belgelerine panelden erişim ve e-postayla bağlantı. |
| İade ve itiraz | [Dodo iade API'si](https://docs.dodopayments.com/api-reference/refunds/post-refunds) kalem ve tutar alıyor. Kısmi iade, vergi, orijinal araç, ters ibraz ve bekleyen işlem sonuçlarını gerçekçi örneklerle doğrula. [Lemon Squeezy](https://docs.lemonsqueezy.com/help/payments/refunds-chargebacks) ve [Stripe](https://docs.stripe.com/payments/managed-payments/how-it-works) bazı durumlarda 60 gün içinde iade yapabiliyor. Dışarıdan gelen iade de tek kez işlenmeli. |

**İki aşamalı seçim.** İlk aşamada tüzel kişi ve tüm iş modeli için yazılı kabul aranır. Yerel simülasyonlar başlayabilir. P00-07 tamamlanınca tablonun tamamı anlaşmalı sağlayıcının test ortamında doğrulanır. Uygunluk ülke kaynaklıysa yeni kuruluş değerlendirilebilir. İş modeli kaynaklı redde karşı ülke değiştirmek tek başına çözüm sağlamaz. Ön ödeme kaldırma, geçerlilik süresi koyma veya kullanıcıyı dönem sonunda borçlandırma ayrı ürün onayı gerektirir.

### Yükleme tutarları ve marj

**Ürün sahibi kararı · 2026-12-23.** [K5](decisions/0016-individual-pilot-policy.md) ile 5 / 10 / 20 / 50 / 100 / 200 USD kısayolları korundu. 10 USD öne çıkarılacak. İşlem başına 5–200 USD özel tutar aralığı için ödeme kuruluşundan yazılı teyit alınacak. Bu tercih, önceki 1.000 USD üst sınır ve 20 USD öne çıkarma önerisinin yerini aldı. Tablodaki daha yüksek tutarlar yalnızca maliyet karşılaştırmasıdır. Yüksek tutarlarda ek kart doğrulaması ve işlem incelemesi öneriyorum. Otomatik yüklemede kullanıcının zorunlu aylık üst sınırı ayrıca korunur.

Aşağıdaki örnek uluslararası kartta ihtiyatlı olarak %6 + 0,40 $ kullanır. Tek seferlik yükleme %5,5 + 0,40 $ sınıfına girerse katkı yüklemenin %0,5'i kadar artar. Gerçek sınıflandırmayı MoR belirler. Bakiye tamamen tüketildiğinde sağlayıcı maliyeti yükleme / 2,40 olur.

| Yükleme | İşlem ücreti | Etkin kesinti | Tam tüketimde model maliyeti | Kalan katkı |
| ---: | ---: | ---: | ---: | ---: |
| 5 $ | 0,70 $ | %14 | 2,08 $ | 2,22 $ |
| 10 $ | 1,00 $ | %10 | 4,17 $ | 4,83 $ |
| 20 $ | 1,60 $ | %8 | 8,33 $ | 10,07 $ |
| 50 $ | 3,40 $ | %6,8 | 20,83 $ | 25,77 $ |
| 200 $ | 12,40 $ | %6,2 | 83,33 $ | 104,27 $ |
| 1.000 $ | 60,40 $ | %6,04 | 416,67 $ | 522,93 $ |

Katkıdan destek, itiraz, iade ve diğer giderler henüz düşülmedi. Yüklenen fakat tüketilmeyen tutar kullanıcıya karşı devam eden yükümlülüktür. Dodo [fiyat listesinde](https://dodopayments.com/pricing) işlem başına 1 $ iade, 30 $ ters ibraz, kurtarılan gelirde %5 ve ABD dışı işletmeler için USD SWIFT transferi başına 25 $ bulunuyor. Örneğin yalnız bir itirazın işlem bedeli yaklaşık 14 adet 5 $ yüklemenin katkısını götürebilir. [Ödeme takvimini](https://docs.dodopayments.com/features/payouts/payout-structure) ve banka masrafını görmeden tahsilatı kullanılabilir nakit saymayalım.

### Dönem değişiminde hakkın ve paranın korunması

[25. kararın](analysis/private/product-decisions.md#25-value-transferred-at-an-immediate-upgrade) hesabını koruyorum. **İndirim = bir aylık ekonomik değer × (başlamamış tam ay sayısı + kalan süre ve kalan aylık hak oranlarının küçüğü).** Aylık ekonomik değer dönem için ödenen bedel ile önceki dönemden taşınan ücretli değerin toplamından bulunur. Yıllıkta bu toplam 12'ye bölünür. Kampanya indirimi kadar hayalî değer yaratılmaz. Vergi, hediye, satın alınmış bakiye, BYOK ve aynı tüketimi zaten ölçen kısa pencereler hesaba katılmaz. Ödeme komisyonu müşterinin hakkından düşülmez.

| Durum | Net sonuç |
| --- | --- |
| Plus → Pro, ayın yarısı, aylık hakkın %80'i kaldı | 20 × 0,50 = 10 $ indirim, **40 $** ödenir. |
| Aynı geçiş, aylık hakkın %20'si kaldı | 20 × 0,20 = 4 $ indirim, **46 $** ödenir. |
| İndirimle ilk ay 10 $ ödenmiş Plus, yarım ay ve %80 hak kaldı | 10 × 0,50 = 5 $ indirim, **45 $** ödenir. |
| 10 $ taşıma ve 40 $ tahsilatla başlayan Pro → hemen Ultra, hiç kullanım yok | Pro'nun ücretli değeri 50 $. **50 $** ödenir. Taşınan 10 $ kaybolmaz veya iki kez kullanılmaz. |
| Yıllık Plus → yıllık Pro, altıncı ayın ortası, %20 hak kaldı | 200 / 12 × (6 + 0,20) = 103,333… $ indirim, **396,67 $** ödenir. |
| Aynı anda yıllık Plus → aylık Pro | 103,33 $ kalan hak 50 $ yeni dönem fiyatını geçiyor. Yıllıktan aylığa geçişi dönem sonunda uygula. Hemen daha yüksek kapasite isteyen kullanıcıya yıllık Pro seçeneğini göster. Değer silinmez veya nakde çevrilmez. |

**Birleşik değişiklik kararı · K4 · 2026-12-23.** Yükseltme ile aylıktan yıllığa geçiş tek hesap ve tahsilatla yapılabilir. Herhangi bir düşürme veya yıllıktan aylığa geçiş içeren birleşik talep dönem sonunda uygulanır. Hemen yıllık yükseltme seçen kişiye yeni yıllık bitiş tarihi ve bekleyen değişikliğin akıbeti tekrar gösterilir. Çakışan talebi kendiliğinden değiştirmeyelim.

**Hesap ve işlem sırası**

1. Gerçek hizmet ayının başlangıç ve bitişini UTC saniyesiyle al. 31 Ocak → 28/29 Şubat → 31 Mart örneğinde ilk günü koru. [K1](reference/money-and-entitlements.md#individual-calendar) uyarınca Free için ilk doğrulanmış bireysel üyeliğin etkinleştiği anı kullan. Haftalar yedişer gün devam eder, ay değişimi haftayı sıfırlamaz. [F17 için onaylanan B seçeneğine](analysis/private/product-decisions.md#five-hour-window-start) göre beş saatlik pencere paket hakkıyla karşılanan ilk isteğin sağlayıcıya gönderildiği anda başlar. Kuyruk, rezervasyon, satın alınmış bakiye, hediye, promosyon ve BYOK sayacı başlatmaz. Gönderim sonrası kesinti başlangıcı değiştirmez. Tüketimi ayrıca doğrula. Normal aylık yenileme ile yeni plan başlangıcını ayır.
2. Hesap önizlemesi tüketimi durdurmaz. Onay anında devam eden rezervasyonları çöz, aynı hesapta tek bir plan işlemi çalıştır ve tutar değiştiyse tekrar göster. Bekleyen ödemede eski haktan yapılan tüketimi iki kez kullandırmamak için kısa süreli kilit ve süreli teklif kullan. Ödeme belirsizse aynı işlem kimliğiyle sorgula. Gecikmiş tahsilatı sessizce ikinci döneme dönüştürme.
3. Kesirleri 0–1 arasına sınırla, yıllık değeri aylarda yuvarlama. Para ve model maliyetlerini hassas ondalık birimlerde tut. Tüm hesap sonunda yalnız tahsilat veya iade tutarını en yakın sente yuvarla. [K2](reference/money-and-entitlements.md#dimensions) uyarınca yazılı satıcı koşullarında incelenmiş bir istisna yoksa tam yarım sentte en yakın çift sente yuvarla. Faturada indirimi tam bedel eksi kesinleşen tahsilat olarak türet. Bir kaynağın iade ve aktarım toplamı ödenmiş değerini aşamaz.
4. Doğrulanmış başarılı ödeme eski dönemi kapatır. Yeni tam dönem ve plan pencereleri bir kez açılır. Başarısız yükseltme önceki paketi değiştirmez. Yinelenen, geciken ve sıra dışı bildirimler, dönüş sayfası ve ödeme sorgusu aynı ödeme kaydında birleşir. Ödeme ile hak farklı kalırsa mutabakat kuyruğuna alınır.
5. İlk alış ve her başarılı yenilemede gönüllü kısmi iade için yedi gün vardır. Yükseltme yeni hak açmaz. [K5](reference/commerce.md#purchases-and-timely-filing) uyarınca 168 saatlik sürenin başlangıcı dahil, bitişi hariçtir. Pazar ve satıcı koşullarını yazılı doğrula. Bekleyen kullanımda zamanında yapılan başvuruyu koru, değişen tutarı tekrar onaylat. Önizleme serbest, müşteri onayı tutarı ve zamanı sabitler ve Free'yi başlatır. Sahip veya iade yetkili personel karar verir. [F14 için onaylanan B seçeneğinde](analysis/private/product-decisions.md#refund-withdrawal-and-plan-changes) müşteri bekleyebilir veya sonuçlanmamış talebini açıkça geri çekebilir. İnceleme sırasında yenileme, plan değişiklikleri ve otomatik yükleme duraklar. Ret veya geri çekme halinde kalan süre, haklar ve sayaçlar geri yüklenir. Yedi günlük başvuru süresi yeniden başlamaz. Yeni ödeme için güncel teklif ve ayrı onay gerekir. Başarısız ödeme eski planı korur. İki günlük inceleme 30 günlük hizmet ayının paydasına eklenmez. 24 gün ve %90 kullanım hakkı kalmışsa 20 dolarlık Plus’tan 50 dolarlık Pro’ya hemen geçişte indirim 16 dolar, ödenecek tutar 34 dolar olur. İade onaylanmışsa 16 dolar iade edilir ve yeni Pro aboneliği 50 dolardır. Aynı tutar ikinci kez indirilemez. Bir önceki ödemeden taşınan değeri tekrar iade etme. Kullanılmamış yükleme yedi gün içinde bütünüyle iade edilebilir. O yüklemenin kısmen tüketilmesi gönüllü hakkı kaldırır. Otomatik yükleme iadesi otomatik yüklemeyi kapatır.
6. Ödeme defteri ile kullanım defteri günlük uzlaştırılır. Vergi, komisyon, indirim, geri ödeme, itiraz ve banka aktarımını ayrı izle. Geri alınmış bir ödemenin harcanan kısmını ikinci kez tahsil etme veya müşterinin diğer haklarından kendiliğinden kesme. İstisnayı gerekçeli insan incelemesine gönder.

### Abonelik ekonomisi

[Karşılaştırma dosyasındaki](analysis/private/relavium-karlilik.xlsx) müşteri karmasını korudum. Aşağıdaki hesap ayrı bir duyarlılık analizidir. One / Plus / Pro / Ultra / Max dağılımı 30 / 40 / 20 / 8 / 2, her kademede yıllık pay %30. Yıllık tahsilatlar yıla eşit dağıtılmıştır.

- Aylık liste toplamı 3.300 $. Aylık eşdeğer gelir 3.300 × (0,70 + 0,30 × 10 / 12) = **3.135 $**. Ayda ortalama 70 + 30 / 12 = 72,5 tahsilat. Yıllık kullanıcıların peşin ödemeleri nakit akışında kendi günlerinde yer alır.
- Uluslararası abonelik senaryosunda Dodo 3.135 × %6 + 72,5 × 0,40 = **217,10 $**. Lemon Squeezy %7 + 0,50 $ ile **255,70 $**. Transfer öncesi aylık fark **38,60 $**. Birkaç ödeme sorunu bu farkı silebilir. Öncelik ürünün eksiksiz karşılanması.
- Örnek iade karşılığı %2 = 62,70 $, destek 50 $, sağlayıcı tavanı 3.300 × %50 = 1.650 $. %60 kullanımda model gideri 990 $. Dodo varsayımıyla sabit gider öncesi aylık katkı 1.815,20 $ veya tam kullanımda 1.155,20 $.
- Diğer sabit gider 2.000 $, ihtiyat payı dahil altyapı 275 € × 1,15 = 316,25 $. Kur planlama varsayımıdır. Başabaş = (2.316,25 $ + Free gideri) / ücretli hesap başına katkı, yukarı yuvarlanır.

| Free maliyeti / ay | 100 ücretli, %60 kullanım | Başabaş hesap | 100 ücretli, tam kullanım | Başabaş hesap |
| ---: | ---: | ---: | ---: | ---: |
| 100 $ | −601,05 $ | 134 | −1.261,05 $ | 210 |
| 500 $ | −1.001,05 $ | 156 | −1.661,05 $ | 244 |
| 1.250 $ | −1.751,05 $ | 197 | −2.411,05 $ | 309 |

**Ölçek etkisi.** 500 $ Free maliyetiyle aynı karmada 200 ücretli kullanıcıda %60 kullanımda +814,15 $, tam kullanımda −505,85 $ kalır. 300 kullanıcıda sırasıyla +2.629,35 $ ve +649,35 $. 200–300 kurumsal üye aynı sayıda bireysel abonelik geliri yaratmaz. Kurumsal lisans ve kullanım ayrı [Enterprise hesabına](analysis/private/enterprise-ekonomi.xlsx) girer.

**Hassasiyet.** Her ay bir adet 25 $ SWIFT kesintisinde 500 $ senaryosu 157 / 246 hesaba çıkar. Aynı senaryoda 2.000 $ diğer gider varsayımı çıkarılırsa transfer öncesi 45 / 71 hesap yeter. Yalnız One aylık üyelerle tam kullanımda katkı 10 − 1 − 0,20 − 0,50 − 5 = 3,30 $ olur ve eşik 854 hesaba çıkar. Plan karmasını ve kullanım oranını ilk günden birlikte izleyelim. Satış vergisi dahil fiyatlama, vergi üzerinden hesaplanan komisyon, kur farkı, iade işlem ücretleri, promosyonlar, nakit blokeleri ve ek kullanım geliri bu tabloda yoktur. Bu bir vergi sonrası kâr tahmini değildir.

**Paket başına güvenlik payı.** Aylık ve yıllık aboneliklerde haklar tamamen tüketildiğinde bir hizmet ayının katkısı aşağıdaki gibi. Her satırdan işlem komisyonu, %2 iade karşılığı, 0,50 $ destek ve aylık model tavanı düşüldü. Yıllık fiyatta tek tahsilatın komisyonu 12 aya yayıldı.

| Plan | Aylık fiyat | Aylık model tavanı | Aylık ödeme ile katkı | Yıllık ödeme ile ay başına katkı |
| --- | ---: | ---: | ---: | ---: |
| One | 10 $ | 5 $ | 3,30 $ | 2,13 $ |
| Plus | 20 $ | 10 $ | 7,50 $ | 4,80 $ |
| Pro | 50 $ | 25 $ | 20,10 $ | 12,80 $ |
| Ultra | 100 $ | 50 $ | 41,10 $ | 26,13 $ |
| Max | 200 $ | 100 $ | 83,10 $ | 52,80 $ |

İlk ay Plus'a %50 indirim verilirse 10 $ tahsilattan 1 $ işlem ücreti ve 10 $ model maliyeti düşülür. Kampanya raporundaki katkı **−1 $**, bu senaryodaki destek ve iade karşılığıyla **−1,70 $** olur. Yöneticiye [133. karardaki](analysis/private/product-decisions.md#133-reviewing-campaign-costs-before-launch) uyarıyı bu rakamlarla göstermek yararlı. Hediye krediyi ayrıca kampanya bütçesinde nominal değeriyle sayalım. Katkı hesabına yalnız kullanıldığında oluşan gerçek model gideri girsin.

## 3. Model erişimi, Free listesi ve iki öneri grubu

### Hedeflenen model aileleri

**Ürün hedefi tüm popüler model ailelerini Relavium Managed üzerinden sunmak.** Aşağıdaki liste ilk inceleme kapsamını gösterir. Yeni aileler ve sürümler çıktıkça kapsam genişler. [88. karar](analysis/private/product-decisions.md#88-pilot-managed-model-catalog) gereği pilotta ticari ve teknik koşulları karşılayan her model sunulabilir. Model sayısına veya sağlayıcı sayısına sabit bir üst sınır konmaz.

| Model ailesi | Catalog'da incelenen sağlayıcı | Mevcut kayıttan örnek |
| --- | --- | --- |
| GPT | OpenAI | [GPT-6 Luna](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/curation/models/openai/gpt-6-luna.toml) |
| Claude | Anthropic | [Claude Haiku 5.5](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/curation/models/anthropic/claude-haiku-5-5.toml) |
| Gemini | Google | [Gemini 3.5 Flash-Lite](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/curation/models/gemini/gemini-3.5-flash-lite.toml) |
| DeepSeek | DeepSeek | [DeepSeek V4 Pro](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/curation/models/deepseek/deepseek-v4-pro.toml) |
| Kimi | Moonshot AI | [Kimi K3.1 Pro](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/curation/models/moonshotai/kimi-k3.1-pro.toml) |
| GLM | Z.AI | [GLM-5.4](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/curation/models/zai/glm-5.4.toml) |
| Qwen | Alibaba Cloud | [Qwen4 Max](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/curation/models/alibaba/qwen4-max.toml) |
| Grok | xAI | [Grok 4.7](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/curation/models/xai/grok-4.7.toml) |
| MiniMax | MiniMax | [MiniMax M4](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/curation/models/minimax/minimax-m4.toml) |
| Muse | Meta | [Muse Spark 1.3](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/curation/models/meta/muse-spark-1.3.toml) |
| Nemotron | NVIDIA | [Nemotron 3 Super 120B A12B](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/curation/models/nvidia/nvidia-nemotron-3-super-120b-a12b.toml) |
| SubQ | SubQ | [SubQ Savant 1.4](https://github.com/HodeTech/relavium-catalog/blob/3d7f957a95da8d5403afcacb0d353d2a87e530c4/curation/models/subq/subq-savant-1.4.toml) |

**Tablo nasıl okunmalı?** Bağlantılar, incelenen Catalog sürümündeki teknik kayıtlardır. Örneğin Muse için Meta'nın Muse ailesi esas alındı. Hiçbir satır tek başına ticari kullanım izni, kesin sürüm seçimi veya yayına alınmış hizmet anlamına gelmez. Bir aileye ait her sürüm ve onu sunan her sağlayıcı ayrı değerlendirilir.

| Karar | Kural |
| --- | --- |
| Managed kataloğunda yayın | Her model ve erişim yolu için ticari yetki, veri işleme koşulları, özellikler, maliyet, kota ve ölçüm doğruluğu kontrol edilir. Relavium yöneticisi yayını onaylar. |
| Plan erişimi | One, Plus, Pro, Ultra ve Max aynı onaylı kataloğu kullanır. Free tümünü görebilir. Dahil kullanım yönetilen Free listesiyle sınırlıdır. Diğer modellerde [ön ödemeli Extra Usage kuralları](analysis/private/product-decisions.md#36-confirmation-for-models-outside-the-free-list) geçerlidir. |
| İlk giriş önerileri | Hız, günlük denge ve karmaşık görev için üç ayrı model öne çıkarılır. İlgili plana açık her aile bu üçlüye girebilir. Kullanıcı tam listeden seçim yapabilir veya adımı atlayabilir. |

Örneğin Kimi'nin yeni bir sürümü Moonshot AI kaydına eklendiğinde portal kendiliğinden değişmez. Sürüm Catalog'daki resmî **Relavium** profiline aday olarak eklenince portal incelemeyi başlatır. Yönetici onayından sonra model, ücretli planların ortak listesinde görünebilir. Free listesine ekleme ve önerilerde öne çıkarma ayrıca yönetilir. [Catalog ile portalın yayın akışı](architecture/catalog-portal-sync.md) bütün aileler için aynıdır.

### Hangi sağlayıcı, hangi koşulla

İlk ticari inceleme ve aşağıdaki fiyat örnekleri OpenAI, Anthropic ve Google'ı kapsıyor. Diğer ailelerin fiyat ve sözleşme koşulları bu örneklerden çıkarılamaz. Her aile için doğrudan veya aracı sağlayıcı seçenekleri aynı ölçütlerle karşılaştırılmalı.

| Sağlayıcı ve yol | Kamuya açık bilgi | Relavium için önerim |
| --- | --- | --- |
| OpenAI API · Responses | [Hizmet sözleşmesi](https://openai.com/policies/services-agreement/) kendi uygulamasına entegrasyona izin veriyor, hesap erişimi ve anahtar devri kısıtlı. [Veri kontrolleri](https://developers.openai.com/api/docs/guides/your-data/) varsayılan olarak eğitim dışı kullanımı ve istisnalarla 30 güne kadar güvenlik kaydını açıklıyor. | Müşteri başına ölçülen, marjlı ve çok modelli sunum için yazılı kapsam iste. Responses saklama ayarını, araçları ve bölgesel fiyatı ayrı kontrol et. |
| Anthropic API · Messages | [Ticari şartlar A.1 ve D.4](https://www.anthropic.com/legal/commercial-terms) müşteri ürününü destekliyor. Rekabet ve yeniden satış kısıtları var. [Saklama açıklaması](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) standart API için istisnalarla 30 gün içinde silmeyi belirtiyor. | Yerel kodlama ajanını, diğer modellerle aynı arayüzü ve ücretlendirmeyi açıkça tarif ederek ticari yetki al. Genel API erişimiyle yetinme. |
| Google Cloud · Gemini | [Bulut şartları](https://cloud.google.com/terms) entegrasyonda bağımsız ürün değeri arıyor ve yeniden satışı sınırlıyor. [Hizmet koşullarındaki yaş hükmü](https://cloud.google.com/terms/service-terms) 18 yaş altı erişimi muhtemel uygulamalar açısından önemli. [Gemini Developer API](https://ai.google.dev/gemini-api/terms) ayrıca profesyonel kullanım ve bölge kısıtları getiriyor. | Yaş, bölge, ticari sunum ve veri şartları doğrulanmadan herkese açık varsayılan listeye koyma. Koşullar karşılanırsa ücretli Google Cloud rotasını ekle. Relavium Free de sağlayıcının ticari hesabını kullanır. |
| Diğer doğrudan veya aracı sağlayıcılar | [Yerel Catalog incelemesi](catalog-audit-2026-12-19.md) teknik erişim ile Relavium'un sunum yetkisini ayırıyor. | Bedrock veya bir toplayıcı üzerinden aynı model, ayrı sözleşme, bölge, maliyet ve veri zinciri demektir. Her rotayı ayrı incele. DeepSeek için yol haritasındaki barındırma açıklaması ve açık seçim koşulunu ayrıca ele al. |

**Ticari teyitte kullanılacak ortak tanım.** Relavium yerel çalışan ajan ve iş akışlarında kendi kurumsal anahtarlarıyla üçüncü taraf modellere istek iletiyor. Müşteri modeli seçiyor. Relavium Free maliyetini karşılıyor, ücretli aboneliğe dahil hak sağlıyor ve ek tüketimi sağlayıcı maliyetinin 2,40 katından düşüyor. Kullanıcıya sağlayıcı hesabı veya anahtarı verilmiyor. Bireysel ve ticari kullanım, desteklenen ülkeler, model seçimi, araç çağrıları, izinli yedek rotalar, anahtar havuzları, kota, eğitim dışı işleme ve DPA bu tanımla yazılı teyit edilmeli.

### Karşılaştırılabilir çağrı maliyeti

[Catalog revizyonundaki](https://github.com/HodeTech/relavium-catalog/tree/3d7f957a95da8d5403afcacb0d353d2a87e530c4/curation/models) doğrudan sağlayıcı kimliklerini fiyat sayfalarıyla karşılaştırdım. Kimlikler özel yönlendirme örnekleridir. Portalın diğer sağlayıcı listelerini devralması veya bu kayıtların otomatik yayımlanması önerilmiyor.

**Örnek yük** 4.000 giriş, 1.000 faturalanan çıkış tokenı. Normal etkileşimli kısa bağlam, ücretli standart tarife, çevrimdışı toplu iş, önbellek, ek araç, medya ve bölge farkı yok. Giriş / çıkış tarifesi milyon token başına USD. Maliyet = (4.000 × giriş fiyatı + 1.000 × çıkış fiyatı) / 1.000.000. Tam çağrı sayısı aşağı yuvarlanır.

| Model kimliği ve tarife | Giriş / çıkış | Çağrı maliyeti | Ek kullanımdan düşüm | Free 5 saat / ay | Plus 5 saat / ay |
| --- | ---: | ---: | ---: | ---: | ---: |
| [claude-haiku-5-5](https://platform.claude.com/docs/en/about-claude/pricing) | 0,10 / 0,50 | 0,00090 $ | 0,00216 $ | 20 / 555 | 972 / 11.111 |
| [gpt-6-luna](https://developers.openai.com/api/docs/pricing) | 0,10 / 0,50 | 0,00090 $ | 0,00216 $ | 20 / 555 | 972 / 11.111 |
| [gpt-6.1-terra](https://developers.openai.com/api/docs/pricing) | 1 / 5 | 0,00900 $ | 0,02160 $ | 2 / 55 | 97 / 1.111 |
| [gemini-3.1-flash-lite](https://cloud.google.com/model-garden/pricing) | 0,25 / 1,50 | 0,00250 $ | 0,00600 $ | 7 / 200† | 350 / 4.000 |
| [gemini-3.5-flash-lite](https://cloud.google.com/model-garden/pricing) | 0,30 / 2,50 | 0,00370 $ | 0,00888 $ | 5 / 135† | 236 / 2.702 |
| [claude-sonnet-5-5](https://platform.claude.com/docs/en/about-claude/pricing) | 2 / 10 | 0,01800 $ | 0,04320 $ | — | 48 / 555 |
| [gpt-6.2-sol](https://developers.openai.com/api/docs/pricing) | 2 / 10 | 0,01800 $ | 0,04320 $ | — | 48 / 555 |
| [claude-opus-5-5](https://platform.claude.com/docs/en/about-claude/pricing) | 4 / 20 | 0,03600 $ | 0,08640 $ | — | 24 / 277 |
| [gpt-6.3-astra](https://developers.openai.com/api/docs/pricing) | 8 / 40 | 0,07200 $ | 0,17280 $ | — | 12 / 138 |

† Google satırları yalnız koşullar karşılanırsa oluşacak kapasiteyi gösteriyor. Free sütunundaki çizgi, o modelin başlangıç Free önerisi dışında kaldığını belirtir. Ücretli sütunlar da izin koşuluna bağlı. Aylık rakamlar tek başına aylık bütçenin karşılığıdır. Daha kısa pencereler, rezervasyonlar ve görev içindeki ek çağrılar gerçek sayıyı azaltabilir.

<a name="ilk-girişte-gösterilecek-iki-grup"></a>

### İlk girişte gösterilecek iki grup

İlk maliyet karşılaştırmasından çıkan geçici öneriler aşağıda. Diğer ailelerden uygun modeller de aynı görevlerle sınandıktan sonra iki üçlü yeniden değerlendirilecek. Free listesindeki model sayısı üçü aşabilir.

| Kullanım | Free için öneri | One, Plus, Pro, Ultra ve Max için ortak öneri |
| --- | --- | --- |
| Hız | **Claude Haiku 5.5** · kısa sorular, sınıflandırma ve basit düzenleme | **GPT-6 Luna** · hızlı tekrarlar ve küçük değişiklikler |
| Günlük denge | **GPT-6 Luna** · Haiku ile aynı örnek maliyette farklı sağlayıcı ve araç akışı | **Claude Sonnet 5.5** · günlük kod ve çok adımlı görev adayı |
| Karmaşık görev | **GPT-6.1 Terra** · zor işler için seçenek, örnek çağrı maliyeti Luna’nın 10 katı | **Claude Opus 5.5** · zor hata analizi ve kapsamlı değişiklik planlama |

**Neden bu dağılım?** Free'nin beş saatlik 0,01875 $ sağlayıcı bütçesinde 10 örnek Luna çağrısı ve bir Terra çağrısı toplam 0,018 $ tutar. Terra'da ikinci karmaşık adım bu karışıma sığmaz. Google uygun bulunursa 3.5 Flash-Lite'ı Free seçeneklerine ekleyip aynı zor görevler için Terra ile kıyaslayalım. Tek başına 5 örnek çağrıya izin verir. [Google model yaşam döngüsünde](https://docs.cloud.google.com/gemini/platform/models/model-versions) 3.1 ve 3.5 için ayrı takvimler var. Ücretli tarafta aynı örnekte Astra, Opus'un iki katı maliyette. Görev başarısı ölçülmeden en pahalı modeli öne çıkarmıyorum.

**Uzun bağlam riski.** [Haiku tarifesinde](https://platform.claude.com/docs/en/about-claude/pricing) 100.000 giriş tokenına kadar düşük tarife geçerli. 100.000 giriş + 1.000 çıkış 0,0105 $ tutarken 100.001 giriş + 1.000 çıkış yaklaşık 0,0525 $ tutar. İkinci istek yeni açılmış Free penceresine bile sığmaz. İstekten önce kalan hakkı kontrol edip bağlam kısaltma veya kullanıcıya uygun diğer seçenekleri sunalım. Sağlayıcıya ücretli gönderim yapıldıktan sonra eksik bakiyeyi müşteriye borç yazmayalım.

**Bir sağlayıcı kabul etmezse.** Anthropic uygun bulunmaz, Google Cloud ve OpenAI onaylanırsa Free için Luna / 3.5 Flash-Lite / Terra ve ücretliler için Luna / Terra / Sol sırasını sınayalım. OpenAI uygun bulunmaz, Anthropic ve Google Cloud onaylanırsa Free için Haiku / 3.1 Flash-Lite / 3.5 Flash-Lite ve ücretliler için Haiku / Sonnet / Opus denenebilir. Bu kümeler aynı erişim, yaş, maliyet ve kalite denetimine tabidir. Tek bir modelin birden fazla rotası, üç ayrı model şartını karşılamaz.

**Yayın kriteri.** [88. karara](analysis/private/product-decisions.md#88-pilot-managed-model-catalog) göre izinli ve desteklenen modellerin tümü aynı ücretli katalogda yer alır. Üçlüler ilk girişteki kısayollardır. Kullanıcı seçimi atlayabilir. Hiçbir öneri otomatik model seçmez. İki farklı sağlayıcıdan üç uygun Free modeli sağlanamazsa eksik kapsam açıkça raporlanır. Yetkisiz rotayla sayı tamamlanmaz.

1. Her rota için izin verilen ülke, veri bölgesi, hesap, erişim süresi, fiyat sürümü, model yaşam döngüsü ve sağlayıcı kota belgesini eşleştir. Araç, akış, iptal ve maliyet alanlarını desteklediği ölçüde göster.
2. Test setini yerel olarak hazırla. P00-07 sonrasında izinli modelleri ölçerken Türkçe ve İngilizce, kişisel veri içermeyen aynı 60 görevi kullan. 20 kısa görev, 20 kod ve araç görevi, 20 çok adımlı hata çözümü. Her birini üç kez çalıştır. İlk token süresi, toplam süre, başarı, doğru araç argümanı, tekrarlar dahil tamamlanmış görev başına gider ve en yavaş %5'i ölç.
3. Hız grubunda başarılı yanıtların gecikmesi, dengede kabul edilen görev başına maliyet, karmaşık grupta doğrulanmış tamamlanma oranı belirleyici olsun. Yanlış ücret, izinsiz rota veya uyumsuz araç davranışı varsa aday bekler. Öneri sırası bugün bir hipotezdir.
4. Önbelleğe alınan giriş, yazma, muhakeme, medya, araç ücretleri ve bölgesel ekleri tek tek fiyatlandır. Aynı çıkışa dahil muhakemeyi ikinci kez sayma. Deneme indirimlerini kalıcı marj olarak kullanma. Liste değişikliğini ilgili sürümle ileriye dönük uygula.

## 4. Mimari, yayın ve işletme

### Pilot altyapısı

Modeli sağlayıcının altyapısı çalıştırır. Ajan, araçlar ve iş akışları kullanıcının cihazında kalır. Hetzner tarafında hesapları, ödeme olaylarını, model isteklerini ve kullanımı yönetiriz. Bu nedenle mevcut bütçede GPU sunucusu yok. Yeni bir model ailesinin eklenmesi tek başına yeni sunucu veya depo gerektirmez.

```mermaid
flowchart TB
    Web["Portal ve admin"] --> LB1["LB-01 · Uygulama"]
    Client["Relavium CLI"] -->|"Giriş ve hesap"| LB1
    Client -->|"Managed model isteği"| LB2["LB-02 · Gateway"]
    LB1 --> Apps["app-01 ve app-02 · API ve arka plan işleri"]
    LB2 --> GW["gateway-01 ve gateway-02"]
    Catalog["Catalog · Resmî Relavium profili"] -->|"Adaylar"| Apps
    Apps -->|"Onaylı sürüm"| GW
    Apps --> Pay["Seçilecek ödeme sağlayıcısı"]
    Apps --> DB["PostgreSQL · Kalıcı kayıtlar"]
    GW --> DB
    Apps --> Cache["Redis · Sayaçlar ve rezervasyonlar"]
    GW --> Cache
    GW --> Models["İzinli model sağlayıcıları"]
    DB --> Replica["PostgreSQL yedek"]
    Cache --> Secondary["Redis yedek"]
    DB --> Backup["Şifreli arşiv ve sağlayıcı dışı kopya"]
```

İki yük dengeleyici farklı trafik türlerini yönetir. Uzun model yanıtları için gereken bağlantı kapasitesi gateway katmanında ayrı büyütülebilir. Portalın her token için çağrılması gerekmez. Gateway etkin teklif sürümünü ve kullanıcının haklarını istek başında doğrular. İzleme sunucusu her iki gruptan da içerik içermeyen ölçümler alır.

### Bir portal deposu ve ayrı yayınlar

**Her alan adına ayrı depo açmaya gerek yok.** Portal deposunda katı TypeScript, pnpm workspace ve Turborepo ile bağımsız derlenip yayımlanan uygulamalar öneriyorum. Ödeme ve model trafiğinin yetkileri ve hata alanları ayrı kalsın. Ortak sözleşme değişince etkilenen tüketiciler birlikte sınanır. Her servisin kendi imajı, sürüm numarası, sağlık kontrolü ve geri alma yolu olur.

| Adres veya iş | Sorumlu | Neden |
| --- | --- | --- |
| relavium.ai ve CLI | Mevcut Relavium deposu | Site, yerel motor ve istemci sürümleri kendi yayın düzeninde kalır. |
| catalog.relavium.ai | Mevcut relavium-catalog | Resmî Relavium sağlayıcı profili ve modele ait teknik tanımlar. |
| portal.relavium.ai | relavium-portal · apps/portal | Hesap, CLI bağlantısı, plan, kullanıcı hakları, belgeler ve destek. |
| admin.relavium.ai | relavium-portal · apps/admin | Ayrı oturum ve güçlü kimlik doğrulama. Model onayı, kampanya, finans, roller ve ortak destek kutusu. |
| api.relavium.ai | relavium-portal · apps/api | Kimlik, ödeme, haklar ve hesap görünümleri. Müşteri istekleri ile personel yetkileri sunucuda ayrı denetlenir. |
| gateway.relavium.ai | relavium-portal · apps/gateway | Akış, kota, maliyet ölçümü, izinli rotalar ve sağlayıcı anahtarlarına sınırlı erişim. Kart işlemi yapmaz. |
| Arka plan işleri | relavium-portal · bağımsız worker | Ödeme bildirimleri, mutabakat, katalog yenileme, e-posta ve raporlar. Müşterinin yerel iş akışını çalıştırmaz. |
| status.relavium.ai | [HodeTech UptimeFinch](#uptimefinch) | Relavium durum sayfası, dış gözlem ve kesinti iletişimi. Portal ve Hetzner kesintilerinde erişim ayrıca sınanacak. |
| platform.relavium.ai veya chat.relavium.ai | Gelecek faz | Bulutta ajan ve iş akışı çalıştırma için ayrıca değerlendirilir. |

**Teknoloji tercihleri**

- **React 19, Vite, TanStack Router ve Query, Tailwind CSS ve shadcn/ui.** Hesap ve yönetim ekranları veri ağırlıklı. Tür denetimli yönlendirme, sunucu verisinin güncellenmesi ve ortak erişilebilir form bileşenleri iki uygulamadaki tekrarları azaltır. Fiyat veya yetki kararı tarayıcı önbelleğine bırakılmaz. Hesap değişiminde kişiye ait önbellek temizlenir.
- **Bun, Hono ve Zod.** Akış yanıtlarını ve istek doğrulamayı yalın tutar. [ADR-0016](https://github.com/HodeTech/Relavium/blob/main/docs/decisions/0016-api-framework-hono.md) ve [ADR-0017](https://github.com/HodeTech/Relavium/blob/main/docs/decisions/0017-cloud-runtime-bun.md) bu çalışma zamanı yönünü zaten seçmiş. Ortak paketler Node'da da sınanır. Kullanılacak MoR, kimlik ve gözlem kütüphaneleri için Bun uyumluluğu yayın öncesi gösterilmeli. Kalıcı bir çalışma zamanı değişikliği ayrı mimari karar gerektirir.
- **PostgreSQL ve Drizzle.** Ödeme, hak, bakiye, tarife ve tüketim hareketleri için işlemsel kayıt ve benzersizlik kısıtları. [Satır düzeyi erişim](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) ile kiracı ayrımı, uygulamada tablo sahibi olmayan rol, yönetim izinlerinin ve iadelerin ayrı denetimi. **Redis** kısa süreli sayaçlar, rezervasyonlar ve eşzamanlılık için. **BullMQ** bildirim ve mutabakat görevleri için aday. Kullanıcı içeriği kalıcı iş kuyruğuna yazılmaz.
- **Better Auth ve cihaz onayı.** [Cihaz eklentisi](https://better-auth.com/docs/plugins/device-authorization) ve [RFC 8628](https://www.rfc-editor.org/rfc/rfc8628.html) tarayıcısız CLI oturumlarına uyuyor. GitHub, Google ve e-posta koduyla giriş. Cihaz kodu ile e-posta kodu ayrılır. Kullanıcı cihaz ve hesap bilgilerini görüp bağlantıyı onaylar. Cihaz bazlı erişim iptali, yeni cihaz bildirimi ve işletim sistemi anahtarlığı kullanılır.
- **Docker Compose, Caddy ve GitHub Actions.** Başlangıçta sunucu başına küçük bir kurulum, her değişiklikte yalnız etkilenen imajlar. Önce tek kopyada dağıtım ve kontrol, ardından diğerinde. Veritabanı değişimi önce geriye uyumlu uygulanır. Açık akışlar tamamlanmadan eski süreç kapatılmaz. Compose'un makineler arası geçişi kendiliğinden yönetmediği işletme planına dahil edilmeli.
- **OpenTelemetry, Prometheus ve Grafana.** Yalnız izinli ölçümleri aktar. İlk token gecikmesi, kuyruk, model hatası, harcama, ölçüm uyuşmazlığı ve ödeme gecikmesini ayrı göster. Hata izi, istek gövdesi, ham sağlayıcı yanıtı ve anahtarlar kayıt dışı. Alarm ve dış erişim kontrolleri üretim kümesinin dışında.

Ortak paketler sözleşmeler, kimlik, faturalama, ölçüm, veri erişimi, arayüz ve yapılandırma düzeyinde kalmalı. CLI ve gateway, ana depodan sürümlenmiş uyumlu bir sözleşmeyi kullanır. [ManagedGatewayProvider](https://github.com/HodeTech/Relavium/blob/main/docs/decisions/0012-managed-inference-dual-mode.md) mevcut LLMProvider arayüzüne uyar. Sağlayıcı SDK türleri motor sınırını geçmez. Yeni çalışma zamanı bağımlılıkları, depo sınırı, eski .com adresleri, önceki 1,30 katsayısı ve yeni ticari kurallar geliştirme öncesinde mimari kayıtlarda uzlaştırılmalı.

### Catalog ve portal nasıl aynı kalır

[Mevcut uyumluluk incelemesi](catalog-audit-2026-12-19.md) v1 okuyucunun `relavium` ve `relavium-` ile başlayan kimlikleri reddettiğini gösteriyor. Doğrudan eski dizine eklemek tüm güncellemeyi bozabilir. [Yayın önerisini](architecture/catalog-portal-sync.md) şu işletme kurallarıyla uygulamayı öneriyorum.

1. Catalog'da yalnız resmî Relavium profiline ayrılmış sürümlü ve doğrulanmış kaynak. Eski dizin ve imzalı v1 paketleri korunur. Uyumlu CLI resmî girişi tanır. Kayıtlı iş akışları, yeniden başlatma ve eski istemci davranışı ayrıca sınanır.
2. Yayımlama bildirimi geldiğinde değişikliği al, kaçan bildirimleri düzenli sürüm karşılaştırmasıyla tamamla. Yeni model ve davranış değişimi yönetici onayı bekler. Sadece yazım ve açıklama düzeltmeleri otomatik yayımlanır. Üçüncü taraf liste değişikliği Relavium teklifi yaratmaz.
3. Yönetici ticari uygunluğu, özel sağlayıcı eşlemesini, fiyatı, Free kapsamını ve önerileri ayrı yönetir. Teknik tanım ile ticari kuralın sürümlerinden değiştirilemez tek bir onaylı liste oluşturulur. Tüm parçalar doğrulanınca etkin sürüm tek işlemle değişir.
4. Catalog sayfası herkese açık görünümü, portal ve CLI hesap görünümünü okur. Aynı sürümde kimlikler ve model sayısı tutar. Kullanıcı etiketi farklı olabilir. Özel maliyet ve müşteri verisi açık görünüme çıkmaz. Ağ kesintisinde istemci eski listeyi güncelmiş gibi sunmaz.
5. Gateway her çağrıda geçerliliği kontrol eder. Geri çekme hemen yürürlüğe girer. Güncelliği doğrulanamayan riskli rota durur. Sürümü geri almak geri çekilen modeli yeniden açamaz. Kullanıcı fiyatı veya izin koşulu değiştiğinde yenileme ve gerektiğinde tekrar onay istenir.

**Kabul testi.** Bir gösterim adı değişikliği, 128K → 256K sınır artışı, geri çekme, aynı bildirimin iki kez gelmesi, eksik yayın ve eski CLI birlikte denenir. Geri çekmeden sonra yeni ücretli çağrı sayısı sıfır olmalı. Farklı sürümleri aynı anda gösteren ekranlar tespit edilip uyarı üretmeli.

### Bir isteğin maliyeti ve veri akışı

**Örnek işlem.** Plus hesabının aylık hakkından 8,00 $ sağlayıcı maliyeti karşılanabiliyor. Diğer kullanım pencereleri de uygunsa gateway yeni istek için 0,10 $ ayırır. Eşzamanlı çalışan ajanlara 7,90 $ kalır. Gerçek maliyet 0,04 $ olduğunda 0,06 $ serbest kalır ve kullanılabilir tutar 7,96 $ olur. Plus'ın 10 $ aylık maliyet tavanına göre kullanıcı aylık kullanımını %20,4 olarak görür. Bu örnekte satın alınmış bakiye değişmez.

1. BYOK yerelde ve hesapsız kalır. Managed modelini açıkça seçen kullanıcıda yalnız model isteği gateway'den geçer. Ajan, araçlar, iş akışı ve çalışma geçmişi cihazda kalır. Gerektiğinde modele gönderilen dosya parçaları ve araç sonuçları da aktarım açıklamasına dahildir. Medya işleri destekleniyorsa durum ve sonuç iletilir, kalıcı çıktı istemcide saklanır.
2. Model, hesap, ücret sürümü, bölge, eşzamanlılık ve pencereler kontrol edilir. Bekleme ücretli değildir. Sohbet / ana ajan / alt ajan / iş akışı / arka plan için sırasıyla 15 / 30 / 60 / 120 / 300 saniye sınırları korunur. Bekleyenin önceliği zamanla artar. Uzun kuyruklarda istek içeriğini mümkün olduğunca yerel istemci tutsun.
3. Tahmini üst maliyet girdi, azami çıktı, ek düşünme, olası ücretli araçlar ve uzun bağlam fiyatıyla hesaplanır. Kullanılabilir hak yetmiyorsa izin verilen çıktı sınırını açıklayarak daraltmayı teklif et. Kullanıcı izni dışında yeni ücret veya alternatif sağlayıcı oluşturma. Aynı `request_id` ile Redis rezervasyonu ve PostgreSQL'de kalıcı benzersiz işlem kaydı teyit edilmeden sağlayıcıya istek gönderme.
4. Önce uygun plan hakkı, sonra geçerli promosyon ve telafi bakiyeleri birlikte en erken sona erenden başlayarak, en son izinli satın alınmış yüklemeler en eskiden başlayarak harcanır. Aynı bitişte önce verilen hediye kullanılır. Üç bakiye türünde de oran 2,40. Satın alınmış haklar süresiz. Hediye yeterliyse Extra Usage kapalıyken de kullanılabilir. Yetersizse izinsiz yükleme yapılmaz.
5. Free'de liste dışı elle seçim önceden ücretli olarak gösterilir. Otomatik ücretli alternatife geçmeden önce uygun Free seçenekleri, ardından **Extra Usage izni, ücretli alternatif izni, yeterli satın alınmış bakiye ve aylık alternatif bütçesi** kontrol edilir. İsteğe bağlı günlük harcama sınırı satın alınmış bakiyeye uygulanır. Otomatik yükleme için ayrıca izin, eşik, tutar ve aylık yükleme sınırı gerekir. Sistem güvenlik bütçesi bu üç sınırdan ayrı tutulur. Ultra ve Max'e gizli günlük kota eklenmez.
6. Akışın sonunda gerçek kullanımla tek kez kesinleştir, fazlayı serbest bırak. Bağlantı kesilirse geçici tahmini ayrı işaretle ve gece sağlayıcı kayıtlarıyla karşılaştır. Sağlayıcı yalnız toplam veriyorsa tekil doğrulama yapılmış sayma. Kanıtlanamayan farkı müşteriye yüklemeden incele. Yinelenen istek, açık işlem hakkında bilgi döndürür. Sonucu belirsiz çağrıyı başka sağlayıcıda otomatik tekrarlama.
7. [Redis çoğaltması](https://redis.io/docs/latest/operate/oss_and_stack/management/replication/) varsayılan olarak eşzamansızdır. Devir veya ağ kopmasında bakiye doğrulanamıyorsa yeni harcamayı durdur, kalıcı kayıt ve açık rezervasyonlardan yeniden kur. Redis ile PostgreSQL arasında tek bir atomik işlem varmış gibi davranma. Hiçbir kesinti iki kez düşüme, bakiyenin negatife inmesine veya sessiz BYOK geçişine yol açmamalı.
8. [Sağlayıcı anahtarları](https://github.com/HodeTech/Relavium/blob/main/docs/decisions/0013-managed-key-vault-and-pools.md) yalnız gateway çalışma kimliğine açık KMS destekli kasada tutulur. Bölge ve sağlayıcı bazında ayır. 429 yanıtında bekle, yetki hatalı anahtarı incelemeye al. Sözleşme kotaları korunur. [İçerik kaydı yapılmaması](https://github.com/HodeTech/Relavium/blob/main/docs/decisions/0015-managed-mode-data-handling-and-compliance.md) ters vekil, izleme, hata ve yedekleri de kapsar. Almanya'da sunucu kullanmak tek başına tüm model verisinin AB'de kaldığını göstermez.

### Hetzner maliyeti ve yerleşim

Almanya'da Falkenstein ve Nürnberg arasında her servis çiftini dağıtmayı öneriyorum. Uygulama ve gateway trafiğinin ayrı yük dengeleyicileri olur. Veritabanı ve Redis'e yalnız özel ağdan izin verilir. Yedek kopyaların farklı fiziksel sunucularda olması ve lokasyon kaybı ayrı sınanmalı.

| Görev | Falkenstein · FSN1 | Nürnberg · NBG1 | Normal çalışma |
| --- | --- | --- | --- |
| Portal, admin, API ve arka plan işleri | `app-01` | `app-02` | İki kopya da hizmet verir. Aynı ödeme olayının tekrar işlenmesi ikinci kez hak tanımaz. |
| Model istekleri | `gateway-01` | `gateway-02` | İki kopya da akış taşır. Hesap limitleri ve rezervasyonlar ortaktır. |
| PostgreSQL | `postgres-01` | `postgres-02` | Tek yazıcı ve hazır yedek. Finansal yazma işlemleri için eşzamanlı kopyalama önerilir. |
| Redis | `redis-01` | `redis-02` | Birincil sayaçlar ve yedek kopya. Kalıcı hareketlerle düzenli karşılaştırma yapılır. |
| İzleme | `monitoring-01` | — | İç izleme burada kalır. UptimeFinch sayfası, dış kontroller ve duyuru yetkisi ayrı altyapıda planlanır. |

Aylık KDV hariç sunucu fiyatları için [Hetzner tarife değişikliği](https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/) ile [10 Kasım tarihli CloudTally fiyat dökümünü](https://cloudtally.eu/hetzner-cloud-prices) karşılaştırdım. LB ve depolama tutarları ikinci kaynaktaki net fiyatlardır. Stok ve son fiyat sipariş ekranından henüz teyit edilmedi. Sunucu başına bir IPv4 dış bağlantı için ihtiyatlı bütçelendi. Yönetim ve veri portları internete açılmaz.

| Aylık kalem | Hesap | Net |
| --- | ---: | ---: |
| Portal, admin, API ve arka plan işleri | 2 × CX33, 4 vCPU / 8 GB | 16,98 € |
| Akış gateway'leri | 2 × CX43, 8 vCPU / 16 GB | 31,98 € |
| PostgreSQL yazıcı ve hazır yedek | 2 × CCX13, 2 ayrılmış vCPU / 8 GB | 85,98 € |
| Redis birincil ve yedek | 2 × CX23, 2 vCPU / 4 GB | 10,98 € |
| İzleme | 1 × CX33 | 8,49 € |
| **9 sunucu** | | **154,41 €** |
| Sunucu yedekleri | 154,41 × %20 | 30,88 € |
| Sunucuların IPv4 adresleri | 9 × 0,50 | 4,50 € |
| Uygulama ve gateway yük dengeleyicileri | 2 × LB11 × (6,99 + 0,50 IPv4) | 14,98 € |
| Object Storage başlangıç paketi | 1 × 6,49 | 6,49 € |
| **Hetzner toplamı** | Dahil trafik ve depolama sınırları içinde | **211,26 €** |

[IPv4 tarifesi](https://docs.hetzner.com/general/infrastructure-and-availability/ipv4-pricing/) ve [LB açıklaması](https://docs.hetzner.com/networking/load-balancers/overview/) uyarınca web fiyatında dahil olan LB adresi iki kez sayılmamalı. [Sunucu yedeği](https://docs.hetzner.com/cloud/billing/faq/) %20. [Object Storage](https://docs.hetzner.com/storage/object-storage/overview/) kotası saatle birikir. [Trafik](https://docs.hetzner.com/robot/general/traffic/) ve ek diskler ayrıca izlenmeli. Almanya sunucularında dahil miktarın üzerindeki her 10 TB, fiyat dökümünde yaklaşık 10 € daha getirir. Ayrı test ortamı, alan adı, mühendislik emeği, vergi, özel müşteri sunucuları, model tüketimi ve ödeme masrafları tabloda yoktur.

| Hetzner dışı kalem | Aylık USD varsayımı |
| --- | ---: |
| [Backblaze B2](https://www.backblaze.com/cloud-storage/pricing) dış yedek, ortalama 1 TB | 6,95 $ |
| [AWS KMS](https://aws.amazon.com/kms/pricing/) iki temel anahtar için 2 $ ve istekler ile rotasyona ayrılan 3 $ pay | 5,00 $ |
| [HodeMail](decisions/0013-hodemail.md) için geçici e-posta payı. Önceki [SES](https://aws.amazon.com/ses/pricing/) hesabından devralınan 10.000 ileti varsayımı. HodeMail bedeli henüz belirlenmedi. | 1,60 $ |
| [UptimeFinch](#uptimefinch) için dış izleme, sayfa ve bildirim payı | 15,00 $ |
| Küçük veri ve ek işlem giderleri için pay | 1,45 $ |
| **Toplam** | **30,00 $** |

1 € = 1,15 $ varsayımıyla 211,26 € + 30 $ ≈ **237,35 €**. %15 ihtiyatla **272,95 €**, önerdiğim yuvarlak bütçe **275 €/ay**. Kur 1,05–1,25 arasında ise aynı dolar kalemleriyle ihtiyatlı toplam yaklaşık 271–276 € olur. 500 $ Free bütçesi ve 275 € altyapı birlikte örnek kurla **816,25 $/ay** yapar. Ücretli tüketim ve diğer işletme giderleri buna eklenir.

| Alternatif | Aylık yaklaşık tutar | Bedeli veya avantajı |
| --- | ---: | --- |
| Her çiftin tek kopyası, izleme ve iki LB korunur | 121,71 € + 30 $, ihtiyat öncesi | İç deneme için ucuz. Veritabanı veya gateway arızasında hizmet kesilir. Gerçek ödeme alan pilot için önermiyorum. |
| Önerilen iki lokasyon | 211,26 € + 30 $, ihtiyat öncesi | Bir sunucuyu bakıma alabilme ve hazır veri kopyası. Veri devri ve tam lokasyon kaybı hâlâ operasyon gerektirir. |
| Sınırlı CX stokları yoksa aynı vCPU/RAM sınıflarında tamamen CPX | 470,46 € + 30 $, ihtiyat öncesi | 2 × CPX22, 3 × CPX32, 2 × CPX42 ve aynı iki CCX13. %15 payla yaklaşık 571 €. Bu durumda önce testle boyutları küçültüp yeniden fiyatlandır. |

**En önemli bütçe riski stok.** CX serisi sınırlı. 275 € tavan garantisi vermem. Gereksiz kapasiteyi azaltmak için yük denemesinde önce gateway ve izleme makinelerini ölçerim. Yedek veritabanını çıkarmayı son seçenek olarak görürüm.

### UptimeFinch

**19 Aralık 2026 · Ürün sahibinin kararı.** “Relavium Status — Teknik ve ticari değerlendirme” çalışmasındaki D seçeneği, HodeTech’in ortak ürünü [UptimeFinch](https://github.com/HodeTech/UptimeFinch) olarak yürütülecek. İlk kullanım `status.relavium.ai`. Portal ve UptimeFinch paralel ilerleyecek. [Karar kaydı](decisions/0006-uptimefinch.md) ve [teslim planı](roadmap/handoffs.md#uptimefinch-in-parallel) bu seçimin kapsamını belirliyor. Aşağıdaki gözlemler çalışmanın o tarihteki bulguları ve önerileridir.

| Araştırmada öne çıkan örnek | Relavium’a uygulaması |
| --- | --- |
| [OpenAI](https://status.openai.com/) ve [Claude](https://status.claude.com/) | Ürün, istemci ve API etkisini ayrı anlat. Toplu ölçümün her müşterinin deneyimini yansıtmayabileceğini belirt. Bakım ve geçmiş duyurularına erişim sağla. |
| [OpenCode](https://status.opencode.ai/) ve [OpenRouter](https://openrouter.ai/blog/insights/evaluate-llm-provider-performance) | Bağlantı açıldıktan sonraki kesintileri, ilk kullanılabilir yanıtın gecikmesini ve üretim hızını gözle. Düşük trafik varsa güvenilir ölçüm için yeterli veri olmadığını göster. |
| [GitHub Copilot](https://www.githubstatus.com/) ve [Vercel](https://www.vercel-status.com/) | Gateway kesintisini belirli bir model ailesindeki bozulmadan ayır. Herkese açık durum verisinde ticari yönlendirmeyi gizle. |

İlk çalışmada önerilen OpenStatus Starter, Instatus ve diğer hazır hizmetler karşılaştırma örnekleri olarak kalıyor. OpenStatus’ın bileşen sınırı, abonelik bedeli, hazır servis için öngörülen 5–9 kişi-gün ve 285 € bütçe önerisi bu plana taşınmadı. Cloudflare Workers, D1, KV, bağımsız ölçüm için Grafana Cloud ve bildirim kanalları UptimeFinch ekibinin değerlendirebileceği adaylar. Seçim ve güncel fiyat doğrulaması o projede yapılacak.

**Bütçe hesabı.** Araştırmanın tek ürün için 5–15 $/ay işletim ve 15–28 kişi-gün geliştirme tahminleri ilk taslağa aitti. Ortak ürünün eforu ve Portal entegrasyonunun eforu ayrı tahmin edilecek. Üst tablodaki 15 $ mevcut paydır. Aynı gideri iki kez eklemeyelim. Örnek kur ve ihtiyatla Relavium’a düşen tutar 5 $ ise yaklaşık 262,95 €, 15 $ ise 272,95 € olur. Şimdilik 275 €/ay planlama tutarını koruyalım. P10-02’de gerçek bölge sayısını, saklamayı, bildirimlerin kesinti anındaki hacmini, ek servisleri ve paylaşılan maliyetleri yeniden hesaplayalım. P10-07’de fiilî giderlerle karşılaştıralım.

| Kontrol örneği | Varsayım | Ölçek ve maliyet |
| --- | --- | --- |
| Bağımsız ikinci gözlem | 31 gün, tek konum, her kontrol bir dakikadan kısa, gateway 1 dk, hesap API’si 2 dk, Portal ve durum sayfası 5’er dk | 44.640 + 22.320 + 8.928 + 8.928 = 84.816 kontrol. İki konumda 169.632. Ücretsiz kota varsayma. |
| Her modele sürekli ücretli istek | 30 gün, 20 model, dakikada bir | 864.000 çağrı. Örnek 0,001 $/çağrı ile 864 $. |
| Seçili modellere seyrek doğrulama | 30 gün, 10 model, saatte bir | 7.200 çağrı. Aynı varsayımla 7,20 $. Bunlar tarife veya harcama izni değildir. |

Önce model çağırmayan dış kontrolleri ve gerçek trafikten üretilen içeriksiz ölçümleri kullan. Ücretli testler için ayrıca izin, ayrılmış test kimliği, harcama sınırı ve durdurma koşulu gerekir. Kullanıcı hakları ve 500 $ Free hedefi bu testlere kaynak sağlamaz. [Teknik profil](reference/uptimefinch.md) ile [kabul örnekleri](roadmap/verification.md#uptimefinch-acceptance) aynı sınırı kullanır.

### Arıza ve büyüme planı

| Olay | Beklenen davranış |
| --- | --- |
| Bir uygulama veya gateway sunucusu yanıt vermiyor | Sağlık kontrolü başarısız olan hedefe yeni trafik yönlendirilmez. Devam eden akış kesilebilir. Aynı istek kimliğiyle önce işlem durumu sorgulanır. |
| PostgreSQL yazıcısı veya lokasyonu kaybedildi | Eski yazıcı izole edilip yedeğin durumu doğrulanana kadar finansal yazmalar bekler. İki konum tek başına otomatik devir garantisi sağlamaz. |
| Redis'te tüketim bilgisi eksik | Yeni ücretli rezervasyonlar bekler. Kalıcı kayıt ve açık isteklerden durum yeniden kurulur. Aynı bakiye iki kez harcanamaz. |
| Bir model sağlayıcısında kesinti var | Yalnızca etkilenmiş rotalar durdurulur. Kullanıcı izinleri ve bütçe uygunsa alternatif denenir. Sonucu belirsiz çağrı tekrarlanmaz. |
| İzleme sunucusu kapalı | Uygulama ve gateway bağımsız çalışır. UptimeFinch dış kontrolleri sürdürür. Güncelliğini kaybeden ölçümler belirsiz görünür. |
| Hetzner ve Portal girişi birlikte kesildi | Yetkili kişi bağımsız kimlikle UptimeFinch üzerinden duyuru yayımlayabilmeli. Sayfayı, abonelere teslimi ve yedek duyuru adresini dışarıdan ayrı ayrı doğrula. |
| UptimeFinch yanıt vermiyor | Portal ve gateway iş akışları etkilenmez. Geciken ölçümleri izle, bağımsız duyuru yolunu kullan ve yalnızca geçerli ölçümleri uzlaştır. |

Önce sorunun kaynağını belirleyelim. Sağlayıcı kotası dolduğunda yeni gateway eklemek bu kotayı artırmaz. Darboğaz bizdeyse yukarıdaki fiyatlarla bir CX43 gateway için aylık 15,99 €, bir CX33 uygulama sunucusu için 8,49 € ek sunucu bedeli öngörülür. Yedek ve IPv4 ayrıca hesaplanır. Loki ve Alertmanager, içerikten arındırılmış günlükleri ve alarmları yönetmek için değerlendirilecek seçeneklerdir.

<a name="işletme-ve-kabul-planı"></a>

### İşletme ve kabul planı

- **Trafik.** [Hetzner LB11](https://docs.hetzner.com/networking/load-balancers/faq/) 10.000'e kadar açık bağlantı listeliyor. Bu rakam model eşzamanlılığına çevrilemez. Aynı ağ bölgesindeki iki lokasyon hedeflenebilir. HTTPS sonlandırmasında hedefe HTTP gittiği ve [özel ağ kendiliğinden şifrelenmediği](https://docs.hetzner.com/networking/networks/faq/) için TCP ile Caddy'ye aktarım ve hedefte TLS öneriyorum. Uzun akış, sertifika yenileme, bağlantı kopması ve istemci iptali denenmeli.
- **Dayanıklılık.** İki LB farklı hizmetleri taşır. Her hizmetin tek LB uç noktası, tek izleme sunucusu ve tek bulut sağlayıcısı riskleri sürer. Veritabanında onaylanan finans hareketleri için eşzamanlı kopyalama ve kontrollü devir öneriyorum. Ağ bölünmesinde eski yazıcı izole edilmeden yenisi açılmaz. Yedek kaybında finansal yazmaların beklemesinin etkisi sınanır. Redis kaybında harcamalar durur ve mutabakat yapılır. [PostgreSQL yedek sunucu seçenekleri](https://www.postgresql.org/docs/current/warm-standby.html)
- **Kurtarma.** Sürekli işlem günlüğü arşivi, düzenli temel yedek, ayrı hesap ve anahtarla şifreli sağlayıcı dışı kopya. [PITR](https://www.postgresql.org/docs/current/continuous-archiving.html) için aylık izole geri yükleme ve finansal toplam karşılaştırması. [Sunucu kopyası](https://docs.hetzner.com/cloud/servers/backups-snapshots/overview/) ek diskleri içermez. Tek makine kaybında 15 dakikada geri dönüş, tüm kurulum kaybında en fazla 5 dakikalık arşiv kaybı ve 2 saatte geri dönüş tatbikat hedefi olsun. Eksik ödeme ve kullanım kayıtları doğrulanmadan tahsilatı açma.
- **Kapasite.** Önce 50 / 150 / 300 eşzamanlı akış, ardından tek gateway devre dışıyken tekrar. 30 saniyelik ortalama çağrıyla 300 sürekli akış yaklaşık 600 istek/dakika ve örnek yükte toplam 3 milyon token/dakika gerektirir. Sağlayıcı bazında giriş ve çıkış limitlerini ayrı doğrula. Örnek 100 ücretli hesabın eşzamanlı normal toplamı 720, teorik zirvesi 1.760 olarak ayrıca kontrol edilmeli. Bu kadar isteği aynı anda karşılayabildiğimiz varsayılmamalı.
- **Uyarılar.** [P04 provasında](reference/usage-ledger.md#operator-evidence) Free maliyet uyarısı 400 $’da başlar, aylık hedef 500 $’dır. 300 $ (%60) ve 625 $ (%125) ek bildirimleri yalnızca öneridir. 2.500 etkin kullanıcı × 0,20 $ = 500 $, tam kullanımda 1.250 $. Bu eşikler kayıt veya Free erişimini değiştirmez. Kötüye kullanım önlemleri doğrulanmış riskle sınırlı kalmalı. Kullanıcının kendi 5 saatlik, haftalık ve aylık pencerelerindeki %80 ve %100 uyarıları ayrıca çalışır.
- **Ölçüm.** Portal ve CLI'da tüketim yüzdeleri, yenilenme, ayrı bakiye düşümleri ve istek ayrıntısında token sayıları görünür. Sağlayıcı maliyeti içeride kalır. Gateway erişilebilirliği ve model başına uçtan uca başarı ayrı ölçülür. %99,9 aylık iç hedef 30 günde yaklaşık 43 dakika 12 saniye kesintiye karşılık gelir. Bu süre sözleşme garantisi oluşturmaz.

## Toplu değerlendirme sonrası izlenecek sıra

| Aşama | Somut çıktı | Durum |
| --- | --- | --- |
| Şirket ve ödeme | Satıcı, ülke, banka, ödeme sağlayıcısı ve sözleşme koşulları | Proje sahibi paralel yürütecek. Bu rapor kapsamında başvuru yapılmadı. |
| Model kapsamı | Her aday için izinli erişim yolu, veri koşulları, maliyet ve ölçüm kaydı | Ticari izinleri proje sahibi takip edecek. Yayın listesi, Free erişimi ve iki öneri grubu ayrı ayrı doğrulanacak. |
| Altyapı | Servis yerleşimi, Catalog uyumu, kapasite, maliyet ve kurtarma planı | Öneri kaydedildi. İzole geliştirme başlayabilir. Gerçek entegrasyon öncesinde P00-07 tamamlanmalı. |
| İzole geliştirme · P00-08 | Yerel CLI uyumluluğu, ödeme simülasyonu, sentetik yük ve kurtarma denemeleri | Başlayabilir. Henüz çalıştırılmadı. |
| Gerçek entegrasyon · P00-07 | Sağlayıcı test ortamları, gerçek maliyet ölçümü ve ortak kesinti tatbikatları | Ticari ve teknik ön koşullar bekleniyor. |
| Pilot kararı | [Mevcut kabul senaryoları](analysis/private/product-decisions.md#78-first-pilot-scope), sözleşme ve kanıt kontrolüyle açık kayıt ve gerçek ödeme | Henüz yayın kararı yok. Enterprise SLA kredileri ve reklam platformu entegrasyonları kapsam dışında. |
