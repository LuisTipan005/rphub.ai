import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { client } from '../lib/api/client';

export default function Register() {
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    
    try {
      await client.post('/auth/register', { email, username, password });
      navigate('/login');
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Error al registrar usuario.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-base relative overflow-hidden">
      {/* Degradado radial hacia el centro */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_50%_50%_at_50%_45%,rgba(227,255,80,0.12),transparent_70%)] pointer-events-none" />

      <div className="relative w-full max-w-sm space-y-8 px-6 animate-in zoom-in-95 duration-500">
        <div className="text-center space-y-1">
          <h1 className="font-display text-3xl text-foreground">RPHub.ai</h1>
          <p className="font-body text-sm text-muted">Crea tu identidad narrativa</p>
        </div>

        {error && (
          <p className="font-body text-sm text-danger bg-danger/10 border border-danger/30 rounded px-3 py-2 text-center">
            {error}
          </p>
        )}

        <form onSubmit={handleRegister} className="space-y-5">
          <div className="space-y-1.5">
            <label className="font-mono text-[11px] uppercase tracking-wide text-muted">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-surface border border-white/10 rounded px-3.5 py-2.5 font-body text-sm text-foreground placeholder:text-muted/60 outline-none transition-all duration-200 focus:border-primary focus:ring-2 focus:ring-primary/25"
              placeholder="tu@correo.com"
            />
          </div>

          <div className="space-y-1.5">
            <label className="font-mono text-[11px] uppercase tracking-wide text-muted">Usuario</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full bg-surface border border-white/10 rounded px-3.5 py-2.5 font-body text-sm text-foreground placeholder:text-muted/60 outline-none transition-all duration-200 focus:border-primary focus:ring-2 focus:ring-primary/25"
              placeholder="Tu nombre de usuario"
            />
          </div>
          
          <div className="space-y-1.5">
            <label className="font-mono text-[11px] uppercase tracking-wide text-muted">Contraseña</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-surface border border-white/10 rounded px-3.5 py-2.5 font-body text-sm text-foreground placeholder:text-muted/60 outline-none transition-all duration-200 focus:border-primary focus:ring-2 focus:ring-primary/25"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded font-body text-sm font-medium bg-primary text-ink transition-all duration-200 hover:bg-primary-hover active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none mt-2"
          >
            {loading ? 'Creando cuenta…' : 'Registrarse'}
          </button>
        </form>

        <p className="text-center font-body text-sm text-muted mt-8">
          ¿Ya tenés cuenta?{' '}
          <Link to="/login" className="text-primary-hover hover:text-primary underline underline-offset-4 transition-colors">
            Iniciá sesión
          </Link>
        </p>
      </div>
    </div>
  );
}
