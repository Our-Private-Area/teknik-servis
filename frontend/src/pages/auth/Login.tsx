import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Wrench, Eye, EyeOff, ArrowLeft, Sun, Moon } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../store/authStore';
import { usePublicTheme } from '../../hooks/usePublicTheme';
import './Login.css';

export default function Login() {
  const navigate = useNavigate();
  const { loginAsTenant } = useAuthStore();
  const { isDark, toggleScheme } = usePublicTheme('light');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const res = await loginAsTenant(email, password);

    if (!res.success) {
      toast.error(res.message || 'Giriş yapılamadı. Lütfen e-posta ve şifrenizi kontrol edin.');
      setLoading(false);
      return;
    }

    toast.success('Giriş başarılı! Yönetim paneline aktarılıyorsunuz.');
    setTimeout(() => {
      setLoading(false);
      navigate('/panel');
    }, 500);
  };

  return (
    <div className={`auth-shell ${isDark ? 'auth-shell--dark' : ''}`}>
      {/* Top Bar */}
      <header className="auth-topbar">
        <div className="auth-topbar__inner">
          <Link to="/" className="auth-topbar__back">
            <ArrowLeft size={16} />
            <span>Ana sayfaya dön</span>
          </Link>

          <button
            type="button"
            className="auth-theme-btn"
            onClick={toggleScheme}
            title={isDark ? 'Aydınlık moda geç' : 'Koyu moda geç'}
            aria-label={isDark ? 'Aydınlık moda geç' : 'Koyu moda geç'}
          >
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </header>

      {/* Main Centered Card */}
      <main className="auth-main">
        <div className="auth-card">
          {/* Brand */}
          <div className="auth-card__brand">
            <div className="auth-card__logo">
              <Wrench size={20} strokeWidth={2.2} />
            </div>
            <h1 className="auth-card__title">İşletme Girişi</h1>
            <p className="auth-card__subtitle">TeknikPro yönetim panelinize devam edin</p>
          </div>

          {/* Form */}
          <form className="auth-card__form" onSubmit={handleSubmit}>
            <div className="auth-field">
              <label htmlFor="email" className="auth-field__label">E-posta adresi</label>
              <input
                id="email"
                type="email"
                className="auth-field__input"
                placeholder="ornek@teknikpro.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="auth-field">
              <div className="auth-field__label-row">
                <label htmlFor="password" className="auth-field__label">Şifre</label>
                <button
                  type="button"
                  className="auth-field__forgot"
                  onClick={() => toast('Şifre sıfırlama için platform yöneticinizle iletişime geçebilirsiniz.')}
                >
                  Şifremi unuttum
                </button>
              </div>
              <div className="auth-field__input-wrap">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  className="auth-field__input"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="auth-field__eye"
                  onClick={() => setShowPassword(!showPassword)}
                  tabIndex={-1}
                  aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="auth-submit"
              disabled={loading}
            >
              {loading ? <span className="auth-spinner" /> : 'Giriş yap'}
            </button>

            {/* Hızlı Test Girişleri */}
            <div className="auth-demos">
              <span className="auth-demos__label">Hızlı demo hesapları</span>
              <div className="auth-demos__list">
                <button
                  type="button"
                  className="auth-demo-chip auth-demo-chip--purple"
                  onClick={() => {
                    setEmail('bursabilisim@teknikpro.com');
                    setPassword('Bursa2026!');
                  }}
                >
                  <span className="auth-demo-chip__dot" />
                  Bursa Bilişim
                </button>
                <button
                  type="button"
                  className="auth-demo-chip auth-demo-chip--orange"
                  onClick={() => {
                    setEmail('kadikoycep@teknikpro.com');
                    setPassword('Kadikoy2026!');
                  }}
                >
                  <span className="auth-demo-chip__dot" />
                  Kadıköy Cep
                </button>
                <button
                  type="button"
                  className="auth-demo-chip auth-demo-chip--blue"
                  onClick={() => {
                    setEmail('teknikpro@teknikpro.com');
                    setPassword('Teknik2026!');
                  }}
                >
                  <span className="auth-demo-chip__dot" />
                  TeknikPro
                </button>
              </div>
            </div>
          </form>

          {/* Footer */}
          <div className="auth-card__footer">
            <span>© 2026 TeknikPro</span>
            <span>·</span>
            <Link to="/admin-giris">Platform yöneticisi girişi</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
