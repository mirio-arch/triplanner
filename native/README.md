# Triplanner iPhone uygulaması

Web uygulamasının aynısı, iPhone uygulamasının içinde. Ek olarak gerçek widget'lar var:
ana ekranda küçük, orta ve büyük; kilit ekranında yuvarlak, dikdörtgen ve saatin üstündeki satır.

- Web tarafı (HTML/JS) deponun kökündeki derlenmiş siteden kopyalanır. Değişiklikler önce web'e gelir, uygulamaya `npm run sync` ile girer.
- Google girişi Apple'ın güvenli giriş penceresinde açılır, dönüş adresi `triplanner://login`.
- Widget, Supabase'teki `widget_data` ile okur. Okuma bağlantısını uygulama kendisi oluşturup App Group'a yazar.

## Bir kez yapılacaklar

### 1. Supabase
1. `supabase/widget.sql` çalıştırılmış olmalı (Scriptable widget'ı için zaten çalıştırdın).
2. **Authentication > URL Configuration > Redirect URLs** bölümüne `triplanner://login` ekle ve kaydet.

### 2. Mac'te projeyi hazırla
Node 24 ya da üstü gerekir (`node -v`; eskiyse `brew install node`).

```sh
git clone https://github.com/mirio-arch/triplanner.git   # ya da: cd triplanner && git pull
cd triplanner/native
npm install
npm run sync
npm run open
```

`npm run open` projeyi Xcode'da açar.

### 3. Xcode: imza
1. Soldaki listede en üstteki **App** projesine, sonra **TARGETS > App**'e tıkla.
2. **Signing & Capabilities** sekmesinde **Team** olarak Apple geliştirici hesabını seç.
3. **Bundle Identifier**: `com.mirioarch.triplanner`. Hesabında alınmış görünürse kendine göre değiştir; o zaman aşağıdaki App Group adını da aynı şekilde değiştir.

### 4. Xcode: widget hedefi
1. **File > New > Target…** menüsünü aç, **Widget Extension**'ı seç, **Next**'e bas.
2. Product Name: `TriplannerWidget`. **Include Live Activity**, **Include Control** ve **Include Configuration App Intent** işaretlerini kaldır. **Finish**'e bas. "Activate scheme?" sorulursa **Activate** de.
3. Solda yeni oluşan **TriplannerWidget** klasöründe `TriplannerWidget.swift` dosyasını aç. İçindekinin hepsini sil, yerine bu depodaki `native/widget/TriplannerWidget.swift` dosyasının içeriğini yapıştır. `TriplannerWidgetBundle.swift` olduğu gibi kalsın.
4. **TARGETS > TriplannerWidget > General** sekmesinde **Minimum Deployments** iOS 17.0 ya da üstü olmalı.

### 5. Xcode: App Groups (uygulama ve widget veriyi buradan paylaşır)
Hem **App** hem **TriplannerWidget** hedefinde:
1. **Signing & Capabilities** sekmesinde **+ Capability** düğmesine bas, **App Groups**'u seç.
2. **+** ile `group.com.mirioarch.triplanner` ekle ve işaretli olduğundan emin ol.

### 6. Telefonda çalıştır
1. iPhone'u kabloyla bağla. Telefonda **Ayarlar > Gizlilik ve Güvenlik > Geliştirici Modu**'nu aç (ilk seferde istenir).
2. Xcode'un üstünde şema olarak **App**'i, cihaz olarak iPhone'unu seç, ▶'e bas.
3. Uygulamada Google ile giriş yap. Ana ekranda boş bir yere uzun bas, + ile **Triplanner**'ı seç.

## Güncelleme
Web tarafında bir şey değişince:

```sh
cd triplanner && git pull
cd native && npm run sync
```

Sonra Xcode'da ▶. Widget kodu değiştiyse `native/widget/TriplannerWidget.swift` dosyasını Xcode'daki ile yeniden değiştir.

## TestFlight (kendin ve yol arkadaşların için)
1. [App Store Connect](https://appstoreconnect.apple.com)'te **Apps > +** ile yeni uygulama aç (Bundle ID: `com.mirioarch.triplanner`).
2. Xcode'da cihaz olarak **Any iOS Device** seç, **Product > Archive**.
3. Açılan pencerede **Distribute App > App Store Connect > Upload**.
4. App Store Connect > TestFlight'ta kendini ve arkadaşlarını test kullanıcısı olarak ekle.

## Sorun çıkarsa
- **Widget hedefinde eşzamanlılık (concurrency) hataları:** TARGETS > TriplannerWidget > Build Settings'te **Swift Language Version**'ı *Swift 5*, **Default Actor Isolation**'ı *nonisolated* yap.
- **Girişten sonra uygulamaya dönmüyor:** Supabase'te `triplanner://login` yönlendirme adresinin ekli olduğunu kontrol et.
- **Widget "Triplanner'ı aç" diyor:** uygulamayı bir kez açıp giriş yap. Yine olmuyorsa iki hedefte de App Group adının aynı olduğunu kontrol et.
