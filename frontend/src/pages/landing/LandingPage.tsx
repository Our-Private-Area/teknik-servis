import { useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Wrench,
  CalendarDays,
  ScanSearch,
  MessagesSquare,
  Package,
  Wallet,
  BarChart3,
  Globe,
  MapPin,
  Sun,
  Moon,
} from 'lucide-react';
import { useTenantStore } from '../../store/tenantStore';
import { Tenant } from '../../types';
import { useReveal } from '../../hooks/useReveal';
import { usePublicTheme } from '../../hooks/usePublicTheme';
import './LandingPage.css';

const ticketRows = [
  { device: 'iPhone 15 Pro', code: 'TP-2026-0412', customer: 'Ayşe K.', status: 'Teslime hazır', tone: 'green' },
  { device: 'MacBook Air M2', code: 'TP-2026-0409', customer: 'Mert D.', status: 'Onarımda', tone: 'blue' },
  { device: 'Galaxy S24', code: 'TP-2026-0405', customer: 'Elif Y.', status: 'Parça bekleniyor', tone: 'amber' },
  { device: 'iPad Pro 12.9', code: 'TP-2026-0398', customer: 'Can T.', status: 'Teşhis', tone: 'gray' },
];

const plans = [
  {
    name: 'Starter',
    desc: 'Tek dükkanlı servisler için.',
    price: '1.490',
    features: ['Sınırsız servis kaydı', 'Müşteri yönetimi', 'Stok takibi', 'Online randevu sayfası', 'Servis sorgulama sayfası'],
  },
  {
    name: 'Pro',
    desc: 'Büyüyen ekipler için.',
    price: '2.990',
    featured: true,
    features: ["Starter'daki her şey", 'Kasa ve muhasebe', 'Detaylı raporlar', 'Personel yönetimi', 'Özel marka sayfası', 'Öncelikli destek'],
  },
  {
    name: 'Enterprise',
    desc: 'Çok şubeli işletmeler için.',
    price: '4.990',
    features: ["Pro'daki her şey", 'Çoklu şube desteği', 'API erişimi', 'Özel entegrasyonlar', '7/24 teknik destek'],
  },
];

export default function LandingPage() {
  const { tenants } = useTenantStore();
  const activeTenants = tenants.filter((t) => t.subscriptionStatus === 'active');
  const rootRef = useRef<HTMLDivElement>(null);
  const { isDark, toggleScheme } = usePublicTheme('light');
  useReveal(rootRef, [activeTenants.length]);

  return (
    <div className={`lp ${isDark ? 'lp--dark' : ''}`} ref={rootRef}>
      {/* Navigation */}
      <header className="lp-nav">
        <div className="lp-nav__inner">
          <Link to="/" className="lp-nav__brand" aria-label="TeknikPro ana sayfa">
            <span className="lp-nav__mark" aria-hidden="true">
              <Wrench size={14} strokeWidth={2.4} />
            </span>
            TeknikPro
          </Link>

          <nav className="lp-nav__links" aria-label="Sayfa bölümleri">
            <a href="#ozellikler">Özellikler</a>
            <a href="#nasil">Nasıl çalışır</a>
            <a href="#fiyatlar">Fiyatlar</a>
            {activeTenants.length > 0 && <a href="#isletmeler">İşletmeler</a>}
          </nav>

          <div className="lp-nav__actions">
            <button
              type="button"
              className="lp-theme-btn"
              onClick={toggleScheme}
              title={isDark ? 'Aydınlık moda geç' : 'Koyu moda geç'}
              aria-label={isDark ? 'Aydınlık moda geç' : 'Koyu moda geç'}
            >
              {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <Link to="/giris" className="lp-nav__login">Giriş yap</Link>
            <Link to="/giris" className="lp-btn lp-btn--primary lp-btn--sm">Başlayın</Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="lp-hero">
          <div className="lp-container">
            <p className="lp-eyebrow lp-hero__eyebrow" data-reveal>Teknik servisler için yönetim platformu</p>
            <h1 className="lp-hero__title" data-reveal>
              Servisinizi yönetmenin
              <br />
              en sade yolu.
            </h1>
            <p className="lp-hero__lead" data-reveal>
              Cihaz kabulünden teslimata, stoktan kasaya kadar tüm süreç tek ekranda.
              Müşterileriniz randevu alsın, cihazını takip etsin, size anında yazsın.
            </p>
            <div className="lp-hero__actions" data-reveal>
              <Link to="/giris" className="lp-btn lp-btn--primary">
                Ücretsiz deneyin
              </Link>
              <a href="#ozellikler" className="lp-link">
                Özellikleri keşfedin <ChevronRight size={16} />
              </a>
            </div>
          </div>

          {/* Product preview */}
          <div className="lp-container lp-hero__preview-wrap" data-reveal>
            <div className="lp-preview" role="img" aria-label="TeknikPro servis paneli önizlemesi">
              <div className="lp-preview__bar">
                <span className="lp-preview__dots" aria-hidden="true"><i /><i /><i /></span>
                <span className="lp-preview__url">panel.teknikpro.com/servisler</span>
              </div>
              <div className="lp-preview__body">
                <aside className="lp-preview__side" aria-hidden="true">
                  <span className="is-active">Servisler</span>
                  <span>Müşteriler</span>
                  <span>Stok</span>
                  <span>Kasa</span>
                  <span>Raporlar</span>
                  <span>Mesajlar</span>
                </aside>
                <div className="lp-preview__main">
                  <div className="lp-preview__head">
                    <div>
                      <strong>Aktif servisler</strong>
                      <small>Bugün · 24 kayıt</small>
                    </div>
                    <span className="lp-preview__chip">+ Yeni kayıt</span>
                  </div>
                  <div className="lp-preview__kpis">
                    <div><small>Onarımda</small><strong>12</strong></div>
                    <div><small>Teslime hazır</small><strong>7</strong></div>
                    <div><small>Bugünkü ciro</small><strong>₺18.450</strong></div>
                  </div>
                  <ul className="lp-preview__rows">
                    {ticketRows.map((row) => (
                      <li key={row.code}>
                        <div className="lp-preview__device">
                          <strong>{row.device}</strong>
                          <small>{row.code} · {row.customer}</small>
                        </div>
                        <span className={`lp-status lp-status--${row.tone}`}>{row.status}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Stats */}
        <section className="lp-stats" aria-label="Platform istatistikleri">
          <div className="lp-container lp-stats__grid">
            <div data-reveal><strong>{Math.max(activeTenants.length, 1)}+</strong><span>aktif işletme</span></div>
            <div data-reveal><strong>10K+</strong><span>servis kaydı</span></div>
            <div data-reveal><strong>%99,9</strong><span>erişilebilirlik</span></div>
            <div data-reveal><strong>7/24</strong><span>destek</span></div>
          </div>
        </section>

        {/* Features — Bento */}
        <section className="lp-section" id="ozellikler">
          <div className="lp-container">
            <div className="lp-section__head" data-reveal>
              <p className="lp-eyebrow">Özellikler</p>
              <h2 className="lp-section__title">İhtiyacınız olan her şey.<br /><span>Fazlası değil.</span></h2>
            </div>

            <div className="lp-bento">
              <article className="lp-tile lp-tile--wide" data-reveal>
                <div className="lp-tile__text">
                  <span className="lp-tile__icon"><Wrench size={18} /></span>
                  <h3>Servis yönetimi</h3>
                  <p>Cihaz kabul, teşhis, onarım ve teslim. Her adım kayıt altında, her değişiklik müşterinize yansır.</p>
                </div>
                <ol className="lp-flow" aria-label="Servis akışı">
                  <li className="is-done"><i />Kabul</li>
                  <li className="is-done"><i />Teşhis</li>
                  <li className="is-current"><i />Onarım</li>
                  <li><i />Teslim</li>
                </ol>
              </article>

              <article className="lp-tile" data-reveal>
                <span className="lp-tile__icon"><ScanSearch size={18} /></span>
                <h3>Servis takibi</h3>
                <p>Müşteriniz takip numarasıyla cihazının durumunu dilediği an görür.</p>
                <div className="lp-track" aria-hidden="true">
                  <small>Takip no</small>
                  <strong>TP-2026-0412</strong>
                  <span className="lp-status lp-status--green">Teslime hazır</span>
                </div>
              </article>

              <article className="lp-tile" data-reveal>
                <span className="lp-tile__icon"><CalendarDays size={18} /></span>
                <h3>Online randevu</h3>
                <p>Web sayfanızdan randevu alınır, kayıt otomatik oluşur.</p>
                <div className="lp-slots" aria-hidden="true">
                  <span>10:00</span><span className="is-on">11:30</span><span>14:00</span><span>16:30</span>
                </div>
              </article>

              <article className="lp-tile" data-reveal>
                <span className="lp-tile__icon"><MessagesSquare size={18} /></span>
                <h3>Canlı destek</h3>
                <p>Ziyaretçileriniz sitenizden yazar, siz panelden anında yanıtlarsınız.</p>
                <div className="lp-bubbles" aria-hidden="true">
                  <span className="lp-bubble">Ekran değişimi ne kadar sürer?</span>
                  <span className="lp-bubble lp-bubble--me">Aynı gün teslim ediyoruz.</span>
                </div>
              </article>

              <article className="lp-tile" data-reveal>
                <span className="lp-tile__icon"><BarChart3 size={18} /></span>
                <h3>Raporlar</h3>
                <p>Ciro, iş yükü ve personel performansı tek bakışta.</p>
                <div className="lp-bars" aria-hidden="true">
                  {[38, 52, 44, 68, 58, 82, 74].map((h, i) => (
                    <i key={i} style={{ height: `${h}%` }} />
                  ))}
                </div>
              </article>

              <article className="lp-tile lp-tile--compact" data-reveal>
                <span className="lp-tile__icon"><Package size={18} /></span>
                <h3>Stok ve parça</h3>
                <p>Kritik seviye uyarıları ile parça hiç bitmesin.</p>
              </article>

              <article className="lp-tile lp-tile--compact" data-reveal>
                <span className="lp-tile__icon"><Wallet size={18} /></span>
                <h3>Kasa</h3>
                <p>Gelir, gider ve tahsilatlar düzenli ve şeffaf.</p>
              </article>

              <article className="lp-tile lp-tile--compact" data-reveal>
                <span className="lp-tile__icon"><Globe size={18} /></span>
                <h3>Size özel web sayfası</h3>
                <p>Logonuz ve renklerinizle, dakikalar içinde yayında.</p>
              </article>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="lp-section lp-section--tinted" id="nasil">
          <div className="lp-container">
            <div className="lp-section__head" data-reveal>
              <p className="lp-eyebrow">Nasıl çalışır</p>
              <h2 className="lp-section__title">Üç adımda hazırsınız.</h2>
            </div>
            <ol className="lp-steps">
              <li data-reveal>
                <span className="lp-steps__num">01</span>
                <h3>Hesabınızı oluşturun</h3>
                <p>İşletme bilgilerinizi, logonuzu ve marka renginizi girin.</p>
              </li>
              <li data-reveal>
                <span className="lp-steps__num">02</span>
                <h3>Düzeninizi kurun</h3>
                <p>Personel, stok ve hizmetlerinizi ekleyin; sayfanızı özelleştirin.</p>
              </li>
              <li data-reveal>
                <span className="lp-steps__num">03</span>
                <h3>Kabule başlayın</h3>
                <p>İlk servis kaydınızı açın, müşterilerinize takip ve randevu sunun.</p>
              </li>
            </ol>
          </div>
        </section>

        {/* Pricing */}
        <section className="lp-section" id="fiyatlar">
          <div className="lp-container">
            <div className="lp-section__head" data-reveal>
              <p className="lp-eyebrow">Fiyatlar</p>
              <h2 className="lp-section__title">Basit ve şeffaf.</h2>
              <p className="lp-section__lead">Gizli ücret yok. İstediğiniz zaman plan değiştirin.</p>
            </div>

            <div className="lp-plans">
              {plans.map((plan) => (
                <article
                  key={plan.name}
                  className={`lp-plan ${plan.featured ? 'lp-plan--featured' : ''}`}
                  data-reveal
                >
                  <div className="lp-plan__top">
                    <h3>{plan.name}</h3>
                    {plan.featured && <span className="lp-plan__badge">En çok tercih edilen</span>}
                  </div>
                  <p className="lp-plan__desc">{plan.desc}</p>
                  <p className="lp-plan__price">
                    <span>₺</span>{plan.price}<small>/ay</small>
                  </p>
                  <Link
                    to="/giris"
                    className={`lp-btn ${plan.featured ? 'lp-btn--light' : 'lp-btn--outline'} lp-btn--block`}
                  >
                    Başlayın
                  </Link>
                  <ul className="lp-plan__list">
                    {plan.features.map((f) => (
                      <li key={f}><Check size={15} strokeWidth={2.4} />{f}</li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Tenants */}
        {activeTenants.length > 0 && (
          <section className="lp-section lp-section--tinted" id="isletmeler">
            <div className="lp-container">
              <div className="lp-section__head" data-reveal>
                <p className="lp-eyebrow">İşletmeler</p>
                <h2 className="lp-section__title">TeknikPro ile çalışan servisler.</h2>
              </div>

              <div className="lp-tenants">
                {activeTenants.map((t: Tenant) => {
                  const title = t.brandName || t.name;
                  const color = t.theme?.primaryColor || '#0071e3';
                  return (
                    <Link key={t.id} to={`/${t.slug}`} className="lp-tenant" data-reveal>
                      <span className="lp-tenant__avatar" style={{ background: color }}>
                        {t.logoUrl ? <img src={t.logoUrl} alt="" /> : title.charAt(0)}
                      </span>
                      <span className="lp-tenant__body">
                        <strong>{title}</strong>
                        <small>
                          <MapPin size={12} />
                          {t.city && t.district ? `${t.district}, ${t.city}` : t.city || 'Türkiye'}
                        </small>
                        {t.services && t.services.length > 0 && (
                          <span className="lp-tenant__services">{t.services.slice(0, 3).join(' · ')}</span>
                        )}
                      </span>
                      <ArrowUpRight size={18} className="lp-tenant__arrow" />
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* CTA */}
        <section className="lp-cta">
          <div className="lp-container" data-reveal>
            <h2>Servisinizi bugün dijitale taşıyın.</h2>
            <p>Kurulum birkaç dakika sürer. Kredi kartı gerekmez.</p>
            <div className="lp-cta__actions">
              <Link to="/giris" className="lp-btn lp-btn--primary">
                Ücretsiz deneyin <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="lp-footer">
        <div className="lp-container">
          <div className="lp-footer__grid">
            <div className="lp-footer__brand">
              <span className="lp-nav__brand">
                <span className="lp-nav__mark" aria-hidden="true"><Wrench size={14} strokeWidth={2.4} /></span>
                TeknikPro
              </span>
              <p>Teknik servisler için sade ve güçlü yönetim platformu.</p>
            </div>
            <div>
              <h4>Ürün</h4>
              <a href="#ozellikler">Özellikler</a>
              <a href="#fiyatlar">Fiyatlar</a>
              <a href="#nasil">Nasıl çalışır</a>
            </div>
            <div>
              <h4>Müşteriler</h4>
              <Link to="/servis-sorgulama">Servis sorgulama</Link>
              <Link to="/servis-randevusu">Randevu al</Link>
            </div>
            <div>
              <h4>Hesap</h4>
              <Link to="/giris">İşletme girişi</Link>
              <Link to="/admin-giris">Yönetici girişi</Link>
            </div>
          </div>
          <div className="lp-footer__bottom">
            <span>© 2026 TeknikPro. Tüm hakları saklıdır.</span>
            <span>Türkiye'de tasarlandı.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
