import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Crown, Eye, EyeOff, ArrowLeft, Sun, Moon } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../store/authStore';
import { usePublicTheme } from '../../hooks/usePublicTheme';
import './Login.css';
import './AdminLogin.css';

export default function AdminLogin() {
  const navigate = useNavigate();
  const { loginAsSuperAdmin } = useAuthStore();
  const { isDark, toggleScheme } = usePublicTheme('light');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    const res = await loginAsSuperAdmin(email, password);

    if (!res.success) {
      toast.error(res.message || 'Giriş başarısız!');
      setLoading(false);
      return;
    }

    toast.success('Süper Admin girişi başarılı! Yönlendiriliyorsunuz...');
    setTimeout(() => {
      setLoading(false);
      navigate('/super-admin');
    }, 500);
  };

  return (
    <div className={`auth-shell auth-shell--admin ${isDark ? 'auth-shell--dark' : ''}`}>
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
            <div className="auth-card__logo auth-card__logo--admin">
              <Crown size={22} strokeWidth={2.1} />
            </div>
            <h1 className="auth-card__title">Platform Yönetimi</h1>
            <p className="auth-card__subtitle">TeknikPro yönetici hesabınızla giriş yapın</p>
          </div>

          {/* Form */}
          <form className="auth-card__form" onSubmit={handleSubmit}>
            <div className="auth-field">
              <label htmlFor="admin-email" className="auth-field__label">Yönetici e-postası</label>
              <input
                id="admin-email"
                type="email"
                className="auth-field__input"
                placeholder="admin@teknikpro.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="auth-field">
              <div className="auth-field__label-row">
                <label htmlFor="admin-password" className="auth-field__label">Şifre</label>
              </div>
              <div className="auth-field__input-wrap">
                <input
                  id="admin-password"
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
              {loading ? <span className="auth-spinner" /> : 'Yönetici girişi yap'}
            </button>
          </form>

          {/* Footer */}
          <div className="auth-card__footer">
            <span>© 2026 TeknikPro</span>
            <span>·</span>
            <Link to="/giris">İşletme girişine geç</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
