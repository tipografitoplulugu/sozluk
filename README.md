# Tipografi Sözlüğü

[![GitHub Pages](https://img.shields.io/badge/Canlı%20Site-GitHub%20Pages-success?style=flat&logo=github)](https://tipografitoplulugu.github.io/sozluk/)

[Türkçe Tipografi Topluluğu](https://tipografi.substack.com/) tarafından hazırlanan, temel tipografi terimlerini İngilizce karşılıklarıyla birlikte ele alan çevrimiçi tipografi sözlüğü.

👉 **Canlı Sözlük:** [tipografitoplulugu.github.io/sozluk](https://tipografitoplulugu.github.io/sozluk/)

---

## Proje Hakkında

Bu proje; Türkçe tipografi terminolojisine katkı sunmak amacıyla hazırlanan **90** temel terimi, İngilizce karşılıklarını, çoklu anlamları, örnekleri, açıklayıcı notları, terimler arası `bkz.` göndermelerini ve tipografik anatomi diyagramlarını tek bir başvuru kaynağında sunar.

Sözlüğün tüm içeriği [sozluk.md](sozluk.md) dosyasında tutulur. [Bülten Arşivi](https://tipografitoplulugu.github.io/bulten-arsivi/) ve [Yazı Tasarımcıları Dizini](https://tipografitoplulugu.github.io/turkish-type-index/) projeleriyle aynı görsel kimliği ve editoryal tasarım sistemini paylaşır.

---

## Özellikler

* **Türkçe Uyumlu Anlık Arama:** Terim adı, açıklama ve İngilizce karşılıklar içinde `I/ı/İ/i` ayrımlarını ve şapkalı karakterleri (`â`, `î`, `û`) doğru değerlendirerek anlık arama yapar (`/` kısayolu ile hızlı odaklanma).
* **Alfabetik Gezinme ve Yerel Sıralama:** Türk alfabesine göre düzenlenmiş harf çubuğu ve `Intl.Collator('tr-TR')` tabanlı `A → Z`, `Z → A` ve `İngilizce A → Z` sıralama seçenekleri sunar.
* **Kart ve Liste Görünümleri:** Terimleri taramaya uygun **Kart** veya kompakt **Liste** görünümünde listeler; seçilen görünüm ve açık/koyu tema tercihi tarayıcıda hatırlanır.
* **Ayrı Terim Sayfaları ve Görseller:** Her terim kendi kalıcı sayfasında (`terim/<slug>/`) açılır; diyagram içeren maddelerde görselleri, tıklanabilir `bkz.` bağlantılarını, önceki/sonraki terim geçişini ve açılır-kapanır **APA 7 Alıntısı** kartını içerir.
* **Saf Statik Mimari:** Harici JavaScript framework’ü veya çalışma zamanı bağımlılığı olmadan çalışır. [scripts/build.py](scripts/build.py) betiği, [sozluk.md](sozluk.md) dosyasını `data/sozluk.json` ve statik `terim/<slug>/index.html` sayfalarına dönüştürür.

---

## İçerik Güncelleme ve Yerel Çalıştırma

Sözlüğe yeni terim veya diyagram eklemek için [sozluk.md](sozluk.md) dosyasını (ve gerekirse `assets/gorseller/` altındaki görselleri) güncelleyip derleme betiğini çalıştırın:

```bash
python3 scripts/build.py
python3 -m http.server 8000
```

Ardından tarayıcıda `http://127.0.0.1:8000/` adresini açabilirsiniz.

[sozluk.md](sozluk.md) dosyasında değişiklik yaptıktan sonra mutlaka `python3 scripts/build.py` komutunu çalıştırıp güncellenen `data/sozluk.json` dosyasını da commit edin; aksi hâlde dağıtım ve doğrulama iş akışları `--check` adımında durur.

Veri bütünlüğünü ve `data/sozluk.json` senkronizasyonunu doğrulamak için:

```bash
python3 scripts/build.py --check
```

`master` dalına yapılan her `push` işleminde [deploy.yml](.github/workflows/deploy.yml) iş akışı önce `python3 scripts/build.py --check`, ardından `python3 scripts/build.py --out dist` komutunu çalıştırarak siteyi otomatik olarak GitHub Pages’e dağıtır.

---

## Topluluk & Bağlantılar

E-posta: [tipografitoplulugu@gmail.com](mailto:tipografitoplulugu@gmail.com)

Tipografi Bülteni: [tipografi.substack.com](https://tipografi.substack.com/)

Bülten Arşivi: [tipografitoplulugu.github.io/bulten-arsivi](https://tipografitoplulugu.github.io/bulten-arsivi/)

Yazı Tasarımcıları Dizini: [tipografitoplulugu.github.io/turkish-type-index](https://tipografitoplulugu.github.io/turkish-type-index/)

Medium: [medium.com/tipografi](https://medium.com/tipografi)

X: [@tipografi](https://x.com/tipografi)

Instagram: [@tipografitoplulugu](https://www.instagram.com/tipografitoplulugu/)

YouTube: [@tipografi](https://www.youtube.com/@tipografi)

---

## Lisans

Tipografi Sözlüğü'nün özgün metinleri ve görselleri [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/deed.tr) ile lisanslanmıştır. Ayrıntılar ve kapsam dışı unsurlar için [LICENSE.md](LICENSE.md) dosyasına bakın.
