import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Mail,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Search,
  ShieldCheck,
  Truck,
  X,
  Sun,
  Moon,
} from 'lucide-react';
import { useTenantStore } from '../../store/tenantStore';
import { Tenant } from '../../types';
import ChatWidget from '../../components/chat/ChatWidget';
import { useReveal } from '../../hooks/useReveal';
import { usePublicTheme } from '../../hooks/usePublicTheme';
import './TenantPublicPage.css';

const InstagramIcon = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </svg>
);

const FacebookIcon = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
  </svg>
);

const steps = [
  { title: 'Randevu oluşturun', desc: 'Cihazınızı ve arızayı online formdan birkaç adımda bildirin.' },
  { title: 'Cihazı teslim edin', desc: 'Randevu saatinizde gelin ya da kargo ile gönderin.' },
  { title: 'Onarımı takip edin', desc: 'Her aşamada bilgilendirilir, durumu anlık izlersiniz.' },
  { title: 'Garantiyle teslim alın', desc: 'Onarımı tamamlanan cihazınızı garantili teslim alın.' },
];

export default function TenantPublicPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { tenants } = useTenantStore();
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [trackCode, setTrackCode] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const { isDark, toggleScheme } = usePublicTheme(
    tenant?.theme?.publicColorScheme || 'light'
  );

  useReveal(rootRef, [tenant?.id, activeCategory]);

  useEffect(() => {
    if (!slug) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    const found = tenants.find((t) => t.slug.toLowerCase() === slug.toLowerCase());
    if (found) {
      setTenant(found);
      setNotFound(false);
    } else {
      setNotFound(true);
    }
    setLoading(false);
  }, [slug, tenants]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (tenant) {
      document.title = `${tenant.brandName || tenant.name} — Teknik Servis`;
    }
  }, [tenant]);

  // Lightbox klavye kontrolleri
  useEffect(() => {
    if (lightboxIndex === null) return;
    const total = tenant?.mediaItems?.length || 0;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIndex(null);
      else if (e.key === 'ArrowRight' && total) setLightboxIndex((p) => (p !== null ? (p + 1) % total : 0));
      else if (e.key === 'ArrowLeft' && total) setLightboxIndex((p) => (p !== null ? (p - 1 + total) % total : 0));
    };
    window.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [lightboxIndex, tenant?.mediaItems]);

  if (loading) {
    return (
      <div className={`pub-state ${isDark ? 'pub-state--dark' : ''}`}>
        <div className="pub-spinner" aria-label="Yükleniyor" />
      </div>
    );
  }

  if (notFound || !tenant) {
    return (
      <div className={`pub-state ${isDark ? 'pub-state--dark' : ''}`}>
        <p className="pub-state__code">404</p>
        <h1 className="pub-state__title">Bu işletme bulunamadı.</h1>
        <Link to="/" className="pub-state__link">
          <ArrowLeft size={16} /> Ana sayfaya dön
        </Link>
      </div>
    );
  }

  const brandTitle = tenant.brandName || tenant.name;
  const basePath = `/${tenant.slug}`;
  const primary = tenant.theme?.primaryColor || '#0071e3';

  const themeStyles = {
    '--pub-accent': primary,
    '--pub-accent-soft': `color-mix(in srgb, ${primary} 12%, transparent)`,
  } as React.CSSProperties;

  const fullAddress = tenant.address
    ? tenant.address
    : [tenant.district, tenant.city].filter(Boolean).join(', ');
  const locationLine = [tenant.district, tenant.city].filter(Boolean).join(', ');

  const getEmbedMapUrl = () => {
    if (
      tenant.googleMapsUrl &&
      tenant.googleMapsUrl.startsWith('https://') &&
      tenant.googleMapsUrl.includes('google.com/maps/embed')
    ) {
      return tenant.googleMapsUrl;
    }
    const query = tenant.address
      ? `${tenant.address}, ${tenant.district || ''} ${tenant.city || ''}`
      : `${brandTitle} ${tenant.city || ''}`;
    return `https://maps.google.com/maps?q=${encodeURIComponent(query)}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
  };

  const getDirectMapUrl = () => {
    if (
      tenant.googleMapsUrl &&
      tenant.googleMapsUrl.startsWith('https://') &&
      !tenant.googleMapsUrl.includes('output=embed') &&
      !tenant.googleMapsUrl.includes('/maps/embed')
    ) {
      return tenant.googleMapsUrl;
    }
    const query = tenant.address
      ? `${brandTitle} ${tenant.address}, ${tenant.district || ''} ${tenant.city || ''}`
      : `${brandTitle} ${tenant.city || ''}`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  };

  const hasLocation = Boolean(tenant.googleMapsUrl || tenant.address || (tenant.city && tenant.district));
  const instagram = tenant.socialMedia?.instagram?.replace(/^@/, '').trim();
  const facebook = tenant.socialMedia?.facebook?.trim();
  const whatsapp = tenant.socialMedia?.whatsapp?.replace(/\D/g, '');
  const hasSocial = Boolean(instagram || facebook || whatsapp);

  const hasServices = Boolean(tenant.services && tenant.services.length > 0);
  const hasBrands = Boolean(tenant.deviceBrands && tenant.deviceBrands.length > 0);
  const mediaItems = tenant.mediaItems || [];
  const hasMedia = Boolean(tenant.mediaEnabled && mediaItems.length > 0);
  const mediaCategories = Array.from(new Set(mediaItems.map((m) => m.category).filter(Boolean))) as string[];
  const filteredMedia =
    activeCategory === 'all' ? mediaItems : mediaItems.filter((m) => m.category === activeCategory);

  const description =
    tenant.description ||
    `${brandTitle} olarak cihazlarınızı uzman ekibimizle, orijinal ve kaliteli parçalarla onarıyoruz. Hızlı, şeffaf ve garantili servis anlayışıyla yanınızdayız.`;
  const heroLead = description.length > 190 ? `${description.slice(0, 190).trim()}…` : description;

  const handleTrack = (e: React.FormEvent) => {
    e.preventDefault();
    const code = trackCode.trim();
    if (code) {
      navigate(`${basePath}/servis-sorgulama/${encodeURIComponent(code)}`);
    } else {
      navigate(`${basePath}/servis-sorgulama`);
    }
  };

  const facts = [
    tenant.warrantyDays ? { icon: <ShieldCheck size={18} />, label: 'Garanti', value: `${tenant.warrantyDays} gün onarım garantisi` } : null,
    tenant.workingHours ? { icon: <Clock size={18} />, label: 'Çalışma saatleri', value: tenant.workingHours } : null,
    tenant.cargoCompany ? { icon: <Truck size={18} />, label: 'Kargo ile servis', value: tenant.cargoCompany } : null,
    locationLine ? { icon: <MapPin size={18} />, label: 'Konum', value: locationLine } : null,
  ].filter(Boolean) as { icon: React.ReactNode; label: string; value: string }[];

  return (
    <div className={`pub ${isDark ? 'pub--dark' : ''}`} style={themeStyles} ref={rootRef}>
      {/* Navigation */}
      <header className={`pub-nav ${scrolled ? 'is-scrolled' : ''}`}>
        <div className="pub-nav__inner">
          <Link to={basePath} className="pub-nav__brand">
            <span className="pub-nav__logo">
              {tenant.logoUrl ? <img src={tenant.logoUrl} alt="" /> : brandTitle.charAt(0)}
            </span>
            <span className="pub-nav__name">{brandTitle}</span>
          </Link>

          <nav className="pub-nav__links" aria-label="Sayfa bölümleri">
            {hasServices && <a href="#hizmetler">Hizmetler</a>}
            <a href="#hakkimizda">Hakkımızda</a>
            {hasMedia && <a href="#galeri">Galeri</a>}
            <a href="#iletisim">İletişim</a>
          </nav>

          <div className="pub-nav__actions">
            <button
              type="button"
              className="pub-theme-btn"
              onClick={toggleScheme}
              title={isDark ? 'Aydınlık moda geç' : 'Koyu moda geç'}
              aria-label={isDark ? 'Aydınlık moda geç' : 'Koyu moda geç'}
            >
              {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <Link to={`${basePath}/servis-sorgulama`} className="pub-nav__track">
              <Search size={15} />
              <span>Servis sorgula</span>
            </Link>
            <Link to={`${basePath}/servis-randevusu`} className="pub-btn pub-btn--accent pub-btn--sm">
              Randevu al
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="pub-hero">
          <div className="pub-container pub-hero__grid">
            <div className="pub-hero__copy">
              <p className="pub-eyebrow" data-reveal>
                {tenant.shortDescription || 'Profesyonel teknik servis'}
              </p>
              <h1 className="pub-hero__title" data-reveal>
                Cihazınız,
                <br />
                <span>uzman ellerde.</span>
              </h1>
              <p className="pub-hero__lead" data-reveal>{heroLead}</p>
              <div className="pub-hero__actions" data-reveal>
                <Link to={`${basePath}/servis-randevusu`} className="pub-btn pub-btn--accent">
                  <CalendarPlus size={17} />
                  Online randevu al
                </Link>
                {tenant.phone && (
                  <a href={`tel:${tenant.phone.replace(/\s+/g, '')}`} className="pub-btn pub-btn--ghost">
                    <Phone size={16} />
                    {tenant.phone}
                  </a>
                )}
              </div>
            </div>

            <aside className="pub-track" data-reveal aria-labelledby="pub-track-title">
              <div className="pub-track__head">
                <span className="pub-track__icon"><Search size={18} /></span>
                <div>
                  <h2 id="pub-track-title">Cihazınız ne durumda?</h2>
                  <p>Takip numaranızla servis durumunu anında görün.</p>
                </div>
              </div>
              <form className="pub-track__form" onSubmit={handleTrack}>
                <label htmlFor="pub-track-input" className="pub-sr-only">Takip numarası</label>
                <input
                  id="pub-track-input"
                  type="text"
                  value={trackCode}
                  onChange={(e) => setTrackCode(e.target.value)}
                  placeholder="Takip no veya telefon"
                  autoComplete="off"
                />
                <button type="submit" className="pub-btn pub-btn--dark">
                  Sorgula
                </button>
              </form>
              {facts.length > 0 && (
                <ul className="pub-track__facts">
                  {facts.slice(0, 3).map((f) => (
                    <li key={f.label}>
                      <span>{f.icon}</span>
                      {f.value}
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          </div>

          {tenant.coverImageUrl && (
            <div className="pub-container pub-cover-wrap" data-reveal>
              <figure className="pub-cover">
                <img src={tenant.coverImageUrl} alt={`${brandTitle} kapak görseli`} loading="eager" />
              </figure>
            </div>
          )}
        </section>

        {/* Services */}
        {hasServices && (
          <section className="pub-section" id="hizmetler">
            <div className="pub-container">
              <div className="pub-section__head" data-reveal>
                <p className="pub-eyebrow">Hizmetler</p>
                <h2 className="pub-section__title">Neler yapıyoruz?</h2>
              </div>
              <div className="pub-services">
                {tenant.services!.map((service, i) => (
                  <article className="pub-service" key={`${service}-${i}`} data-reveal>
                    <span className="pub-service__num">{String(i + 1).padStart(2, '0')}</span>
                    <h3>{service}</h3>
                    <Link to={`${basePath}/servis-randevusu`} className="pub-service__link" aria-label={`${service} için randevu al`}>
                      <ArrowUpRight size={18} />
                    </Link>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* About */}
        <section className="pub-section pub-section--tinted" id="hakkimizda">
          <div className="pub-container pub-about">
            <div className="pub-about__copy" data-reveal>
              <p className="pub-eyebrow">Hakkımızda</p>
              <h2 className="pub-section__title">Neden {brandTitle}?</h2>
              <p className="pub-about__text">{description}</p>
            </div>
            {facts.length > 0 && (
              <ul className="pub-facts" data-reveal>
                {facts.map((f) => (
                  <li key={f.label}>
                    <span className="pub-facts__icon">{f.icon}</span>
                    <div>
                      <small>{f.label}</small>
                      <strong>{f.value}</strong>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Brands */}
        {hasBrands && (
          <section className="pub-brands" aria-label="Desteklenen markalar">
            <div className="pub-container">
              <p className="pub-brands__label" data-reveal>Servis verdiğimiz markalar</p>
              <ul className="pub-brands__list" data-reveal>
                {tenant.deviceBrands!.map((brand) => (
                  <li key={brand}>{brand}</li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* Gallery */}
        {hasMedia && (
          <section className="pub-section" id="galeri">
            <div className="pub-container">
              <div className="pub-section__head pub-section__head--row" data-reveal>
                <div>
                  <p className="pub-eyebrow">Galeri</p>
                  <h2 className="pub-section__title">{tenant.mediaTitle || 'Atölyemizden kareler'}</h2>
                  {tenant.mediaDescription && <p className="pub-section__lead">{tenant.mediaDescription}</p>}
                </div>
                {mediaCategories.length > 1 && (
                  <div className="pub-segment" role="tablist" aria-label="Galeri kategorileri">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeCategory === 'all'}
                      className={activeCategory === 'all' ? 'is-active' : ''}
                      onClick={() => setActiveCategory('all')}
                    >
                      Tümü
                    </button>
                    {mediaCategories.map((cat) => (
                      <button
                        type="button"
                        role="tab"
                        key={cat}
                        aria-selected={activeCategory === cat}
                        className={activeCategory === cat ? 'is-active' : ''}
                        onClick={() => setActiveCategory(cat)}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="pub-gallery">
                {filteredMedia.map((item, idx) => {
                  const realIndex = mediaItems.findIndex((m) => m.id === item.id);
                  const openIndex = realIndex >= 0 ? realIndex : idx;
                  return (
                    <button
                      type="button"
                      key={item.id || idx}
                      className="pub-gallery__item"
                      onClick={() => setLightboxIndex(openIndex)}
                      aria-label={item.title ? `${item.title} fotoğrafını büyüt` : 'Fotoğrafı büyüt'}
                    >
                      <img src={item.url} alt={item.title || `${brandTitle} fotoğraf`} loading="lazy" />
                      {(item.title || item.category) && (
                        <span className="pub-gallery__caption">
                          {item.category && <small>{item.category}</small>}
                          {item.title && <strong>{item.title}</strong>}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* How it works */}
        <section className={`pub-section ${hasMedia ? 'pub-section--tinted' : ''}`}>
          <div className="pub-container">
            <div className="pub-section__head" data-reveal>
              <p className="pub-eyebrow">Süreç</p>
              <h2 className="pub-section__title">Dört adımda sorunsuz servis.</h2>
            </div>
            <ol className="pub-steps">
              {steps.map((s, i) => (
                <li key={s.title} data-reveal>
                  <span className="pub-steps__num">{String(i + 1).padStart(2, '0')}</span>
                  <h3>{s.title}</h3>
                  <p>{s.desc}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Contact */}
        <section className={`pub-section ${hasMedia ? '' : 'pub-section--tinted'}`} id="iletisim">
          <div className="pub-container">
            <div className="pub-section__head" data-reveal>
              <p className="pub-eyebrow">İletişim</p>
              <h2 className="pub-section__title">Bize ulaşın.</h2>
            </div>

            <div className={`pub-contact ${hasLocation ? '' : 'pub-contact--single'}`}>
              <div className="pub-contact__card" data-reveal>
                <ul className="pub-contact__list">
                  {tenant.phone && (
                    <li>
                      <span className="pub-contact__icon"><Phone size={18} /></span>
                      <div>
                        <small>Telefon</small>
                        <a href={`tel:${tenant.phone.replace(/\s+/g, '')}`}>{tenant.phone}</a>
                      </div>
                    </li>
                  )}
                  {fullAddress && (
                    <li>
                      <span className="pub-contact__icon"><MapPin size={18} /></span>
                      <div>
                        <small>Adres</small>
                        <span>{fullAddress}</span>
                        {hasLocation && (
                          <a href={getDirectMapUrl()} target="_blank" rel="noopener noreferrer" className="pub-contact__inline">
                            <Navigation size={13} /> Yol tarifi al
                          </a>
                        )}
                      </div>
                    </li>
                  )}
                  {tenant.email && (
                    <li>
                      <span className="pub-contact__icon"><Mail size={18} /></span>
                      <div>
                        <small>E-posta</small>
                        <a href={`mailto:${tenant.email}`}>{tenant.email}</a>
                      </div>
                    </li>
                  )}
                  {tenant.workingHours && (
                    <li>
                      <span className="pub-contact__icon"><Clock size={18} /></span>
                      <div>
                        <small>Çalışma saatleri</small>
                        <span>{tenant.workingHours}</span>
                      </div>
                    </li>
                  )}
                </ul>

                {hasSocial && (
                  <div className="pub-social">
                    {instagram && (
                      <a href={`https://instagram.com/${encodeURIComponent(instagram)}`} target="_blank" rel="noopener noreferrer">
                        <InstagramIcon size={16} /> @{instagram}
                      </a>
                    )}
                    {facebook && (
                      <a
                        href={
                          facebook.startsWith('http')
                            ? facebook
                            : `https://facebook.com/${encodeURIComponent(facebook.replace(/^\/+/, ''))}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <FacebookIcon size={16} /> Facebook
                      </a>
                    )}
                    {whatsapp && (
                      <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer">
                        <MessageCircle size={16} /> WhatsApp
                      </a>
                    )}
                  </div>
                )}
              </div>

              {hasLocation && (
                <div className="pub-map" data-reveal>
                  <iframe
                    title={`${brandTitle} konumu`}
                    loading="lazy"
                    allowFullScreen
                    referrerPolicy="no-referrer-when-downgrade"
                    src={getEmbedMapUrl()}
                  />
                  <a href={getDirectMapUrl()} target="_blank" rel="noopener noreferrer" className="pub-map__open">
                    Haritada aç <ArrowUpRight size={14} />
                  </a>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="pub-cta">
          <div className="pub-container" data-reveal>
            <div className="pub-cta__panel">
              <div>
                <h2>Sıra beklemeden servis alın.</h2>
                <p>Online randevunuzu oluşturun, cihazınızı size en uygun saatte teslim edin.</p>
              </div>
              <div className="pub-cta__actions">
                <Link to={`${basePath}/servis-randevusu`} className="pub-btn pub-btn--accent">
                  Randevu oluştur <ArrowRight size={16} />
                </Link>
                <Link to={`${basePath}/servis-sorgulama`} className="pub-btn pub-btn--ghost">
                  Servis sorgula
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="pub-footer">
        <div className="pub-container pub-footer__inner">
          <span>© 2026 {brandTitle}. Tüm hakları saklıdır.</span>
          <a href="/" target="_blank" rel="noopener noreferrer">
            TeknikPro altyapısıyla çalışır
          </a>
        </div>
      </footer>

      {/* Lightbox */}
      {lightboxIndex !== null && mediaItems[lightboxIndex] && (
        <div className="pub-lightbox" onClick={() => setLightboxIndex(null)} role="dialog" aria-modal="true">
          <button type="button" className="pub-lightbox__close" onClick={() => setLightboxIndex(null)} aria-label="Kapat">
            <X size={20} />
          </button>
          {mediaItems.length > 1 && (
            <>
              <button
                type="button"
                className="pub-lightbox__nav pub-lightbox__nav--prev"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((p) => (p !== null ? (p - 1 + mediaItems.length) % mediaItems.length : 0));
                }}
                aria-label="Önceki fotoğraf"
              >
                <ChevronLeft size={22} />
              </button>
              <button
                type="button"
                className="pub-lightbox__nav pub-lightbox__nav--next"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((p) => (p !== null ? (p + 1) % mediaItems.length : 0));
                }}
                aria-label="Sonraki fotoğraf"
              >
                <ChevronRight size={22} />
              </button>
            </>
          )}
          <figure className="pub-lightbox__figure" onClick={(e) => e.stopPropagation()}>
            <img src={mediaItems[lightboxIndex].url} alt={mediaItems[lightboxIndex].title || 'Fotoğraf'} />
            <figcaption>
              <span>
                {mediaItems[lightboxIndex].category && <small>{mediaItems[lightboxIndex].category}</small>}
                {mediaItems[lightboxIndex].title}
              </span>
              <span className="pub-lightbox__count">
                {lightboxIndex + 1} / {mediaItems.length}
              </span>
            </figcaption>
          </figure>
        </div>
      )}

      <ChatWidget tenant={tenant} />
    </div>
  );
}
