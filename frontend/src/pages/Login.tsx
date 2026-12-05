import { useState, useEffect, useId } from 'react';
import axios from 'axios';
import { useNavigate, Navigate } from 'react-router-dom';
import { client } from '../lib/api/client';
import { useAuthStore } from '../store/authStore';
import { Search } from 'lucide-react';

// Curva suave (arranca y frena despacio) en lugar de un avance lineal y mecánico.
const smoothstep = (t: number) => t * t * (3 - 2 * t);

function interpolate(progress: number, start: number, end: number) {
  if (progress <= start) return 0;
  if (progress >= end) return 1;
  return smoothstep((progress - start) / (end - start));
}

/**
 * Progreso del scroll (0–1) con inercia: el valor "persigue" la posición real del scroll
 * en cada frame en vez de saltar con ella. Así cada clic de la rueda del ratón (que mueve
 * la página a saltos de ~100px) se convierte en un movimiento continuo.
 * Se actualiza como mucho una vez por frame y se detiene cuando alcanza el destino.
 */
function useSmoothScrollProgress(timeConstantMs = 180) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let target = 0;
    let current = 0;
    let frame = 0;
    let lastTime = 0;

    const readTarget = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      target = max > 0 ? Math.min(Math.max(window.scrollY / max, 0), 1) : 0;
    };

    const tick = (time: number) => {
      // Suavizado basado en tiempo: se comporta igual a 60 Hz que a 120/144 Hz
      const dt = lastTime ? time - lastTime : 16;
      lastTime = time;
      const delta = target - current;
      if (reduceMotion || Math.abs(delta) < 0.0004) {
        current = target;
        frame = 0;
        lastTime = 0;
      } else {
        current += delta * (1 - Math.exp(-dt / timeConstantMs));
        frame = requestAnimationFrame(tick);
      }
      setProgress(current);
    };

    const onScroll = () => {
      readTarget();
      if (!frame) frame = requestAnimationFrame(tick);
    };

    // Si se recarga la página a mitad del recorrido, empezar ahí sin animar
    readTarget();
    current = target;
    setProgress(current);

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [timeConstantMs]);

  return progress;
}

// Las capas transparentes no se pintan ni reciben clics (antes el botón invisible
// de la última sección se podía pulsar desde el principio de la página).
const stageVisibility = (opacity: number) => (opacity > 0.001 ? 'visible' : 'hidden') as 'visible' | 'hidden';

function getOpacity(progress: number, fadeInStart: number, fadeInEnd: number, fadeOutStart: number, fadeOutEnd: number) {
  if (progress < fadeInStart || progress > fadeOutEnd) return 0;
  if (progress >= fadeInEnd && progress <= fadeOutStart) return 1;
  if (progress >= fadeInStart && progress < fadeInEnd) return interpolate(progress, fadeInStart, fadeInEnd);
  if (progress > fadeOutStart && progress <= fadeOutEnd) return 1 - interpolate(progress, fadeOutStart, fadeOutEnd);
  return 0;
}

const floatingImages = [
  { src: '/mock-chars/char_cyberpunk_1786819590818.jpg', top: '15%', left: '10%' },
  { src: '/mock-chars/char_elf_1786819601836.jpg', top: '20%', left: '75%' },
  { src: '/mock-chars/char_detective_1786819611885.jpg', top: '65%', left: '15%' },
  { src: '/mock-chars/char_empress_1786819622328.jpg', top: '60%', left: '80%' },
  { src: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80', top: '10%', left: '40%' },
  { src: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=300&q=80', top: '75%', left: '45%' },
  { src: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80', top: '40%', left: '5%' },
  { src: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=300&q=80', top: '35%', left: '85%' },
  { src: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=300&q=80', top: '15%', left: '60%' },
  { src: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=300&q=80', top: '80%', left: '25%' },
  { src: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=300&q=80', top: '50%', left: '92%' },
  { src: 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?auto=format&fit=crop&w=300&q=80', top: '50%', left: '2%' },
];

export default function Login() {
  const sessionNotice = useAuthStore(state => state.sessionNotice);
  const progress = useSmoothScrollProgress();
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  const status = useAuthStore(state => state.status);

  if (status === 'authenticated') {
    return <Navigate to="/characters" replace />;
  }

  // Pre-calculate opacity and transforms for stages
  const stage1Opacity = getOpacity(progress, 0, 0, 0.15, 0.25);
  const stage1Drift = interpolate(progress, 0, 0.25) * 300; // Drift amount

  const stage2Opacity = getOpacity(progress, 0.2, 0.25, 0.35, 0.4);
  const stage3Opacity = getOpacity(progress, 0.4, 0.45, 0.55, 0.6);
  const stage4Opacity = getOpacity(progress, 0.6, 0.65, 0.75, 0.8);
  const stage5Opacity = getOpacity(progress, 0.8, 0.85, 1, 1);

  // Background glow kicks in at stage 3
  const bgGlowOpacity = interpolate(progress, 0.35, 0.5) * 0.8;

  const openModal = (mode: 'login' | 'register') => {
    setAuthMode(mode);
    setIsAuthModalOpen(true);
  };

  return (
    <div className="bg-base text-foreground font-body">
      {sessionNotice && <p role="alert" className="pointer-events-none fixed inset-x-4 top-20 z-50 mx-auto max-w-xl rounded-lg border border-primary/30 bg-surface px-4 py-3 text-center text-sm text-foreground shadow-lg">{sessionNotice}</p>}
      
      {/* Header / Nav */}
      <header className="fixed top-0 inset-x-0 z-50 flex items-center justify-between px-6 py-4 bg-gradient-to-b from-base to-transparent pointer-events-none">
        <div className="flex-1 pointer-events-auto">
          <h1 className="font-display text-2xl font-medium tracking-tight">
            <span className="text-foreground">RPHub</span>
            <span className="text-primary">.ai</span>
          </h1>
        </div>
        
        <div className="hidden md:flex flex-1 justify-center pointer-events-auto">
          <div className="flex items-center bg-surface/80 backdrop-blur-md border border-white/10 rounded-full px-4 py-2 gap-2 text-muted hover:text-foreground transition-colors cursor-pointer hover:border-white/20 hover:bg-tile">
            <Search size={14} />
            <span className="text-sm">Describe a character or scenario...</span>
          </div>
        </div>

        <div className="flex-1 flex justify-end gap-4 pointer-events-auto">
          <button onClick={() => openModal('login')} className="px-4 py-2 font-body text-sm text-foreground hover:text-primary-hover transition-colors rounded-[3px]">
            Iniciar Sesión
          </button>
          <button onClick={() => openModal('register')} className="px-5 py-2 font-body text-sm font-semibold bg-primary text-ink hover:bg-primary-hover hover:shadow-glow-primary transition-all rounded-full">
            Registrarse
          </button>
        </div>
      </header>

      {/* Altura del recorrido: más alto = cada sección dura más scroll */}
      <div className="h-[500vh] relative w-full">
        
        {/* Sticky Viewport */}
        <div className="sticky top-0 h-screen w-full overflow-hidden flex items-center justify-center">
          
          {/* Subtle Warm Atmospheric Glow (Stage 3+) */}
          <div 
            className="absolute inset-0 pointer-events-none z-0"
            style={{ 
              opacity: bgGlowOpacity,
              visibility: stageVisibility(bgGlowOpacity),
              background: 'radial-gradient(ellipse 60% 60% at 50% 50%, rgba(227,255,80, 0.15), transparent 70%)'
            }}
          />

          {/* STAGE 1: Universe of Characters */}
          <div 
            className="absolute inset-0 flex items-center justify-center pointer-events-none z-10 will-change-[opacity]"
            style={{ opacity: stage1Opacity, visibility: stageVisibility(stage1Opacity) }}
          >
            <h2 className="font-display text-4xl md:text-6xl lg:text-7xl font-medium tracking-tight text-center max-w-4xl px-4 drop-shadow-2xl">
              Historias sin límites.<br />Personajes vivos.
            </h2>

            {/* Floating Portraits */}
            {floatingImages.map((img, i) => {
              const xDir = parseFloat(img.left) < 50 ? -1 : 1;
              const yDir = parseFloat(img.top) < 50 ? -1 : 1;
              const scale = 1 - interpolate(progress, 0, 0.25) * 0.5; // shrink by 50%
              return (
                <div 
                  key={i}
                  className="absolute w-24 sm:w-32 md:w-40 aspect-[3/4] rounded-card overflow-hidden border border-primary/20 shadow-[0_0_15px_rgba(227,255,80,0.1)] will-change-transform"
                  style={{
                    top: img.top,
                    left: img.left,
                    transform: `translate(-50%, -50%) translate(${xDir * stage1Drift}px, ${yDir * stage1Drift}px) scale(${scale})`,
                  }}
                >
                  <img src={img.src} alt="" decoding="async" className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-base/20" />
                </div>
              );
            })}
          </div>

          {/* STAGE 2: The Philosophy */}
          <div 
            className="absolute inset-0 flex items-center justify-center px-4 pointer-events-none z-20 will-change-[opacity,transform]"
            style={{ opacity: stage2Opacity, visibility: stageVisibility(stage2Opacity), transform: `scale(${0.95 + interpolate(progress, 0.2, 0.4)*0.05})` }}
          >
            <div className="text-center max-w-3xl space-y-6">
              <p className="font-display text-2xl md:text-4xl leading-relaxed text-muted">
                "Los chats convencionales fueron hechos para responder preguntas."
              </p>
              <p className="font-display text-3xl md:text-5xl leading-tight text-foreground">
                "RPHub fue creado para vivir historias."
              </p>
            </div>
          </div>

          {/* STAGE 3: The Atmosphere / Immersion */}
          <div 
            className="absolute inset-0 flex items-center justify-center px-4 pointer-events-none z-30 will-change-[opacity]"
            style={{ opacity: stage3Opacity, visibility: stageVisibility(stage3Opacity) }}
          >
            <div className="relative w-full h-full max-w-5xl">
              <span className="absolute top-[25%] left-[10%] md:left-[20%] font-display text-3xl md:text-6xl text-foreground/80 drop-shadow-lg" style={{ transform: `translateY(${interpolate(progress, 0.4, 0.6)*-50}px)` }}>Drama.</span>
              <span className="absolute top-[35%] right-[10%] md:right-[20%] font-display text-3xl md:text-6xl text-foreground/80 drop-shadow-lg" style={{ transform: `translateY(${interpolate(progress, 0.4, 0.6)*50}px)` }}>Misterio.</span>
              <span className="absolute bottom-[40%] left-[15%] md:left-[30%] font-display text-3xl md:text-6xl text-foreground/80 drop-shadow-lg" style={{ transform: `translateY(${interpolate(progress, 0.4, 0.6)*-30}px)` }}>Romance.</span>
              <span className="absolute bottom-[25%] right-[15%] md:right-[25%] font-display text-3xl md:text-6xl text-primary-hover drop-shadow-[0_0_14px_rgba(227,255,80,0.22)]" style={{ transform: `translateY(${interpolate(progress, 0.4, 0.6)*30}px)` }}>Libertad absoluta.</span>
            </div>
          </div>

          {/* STAGE 4: The Invitation */}
          <div 
            className="absolute inset-0 flex items-center justify-center px-4 pointer-events-none z-40 will-change-[opacity,transform]"
            style={{ opacity: stage4Opacity, visibility: stageVisibility(stage4Opacity), transform: `scale(${0.95 + interpolate(progress, 0.6, 0.8)*0.05})` }}
          >
            <div className="text-center max-w-4xl flex flex-col items-center">
              <h2 className="font-display text-4xl md:text-6xl leading-tight text-foreground drop-shadow-xl mb-6">
                Tú escribes el primer paso.<br />Ellos recuerdan cada detalle.
              </h2>
              <div className="bg-primary/10 border border-primary/30 px-4 py-2 rounded-[3px] backdrop-blur-md">
                <span className="font-mono text-xs md:text-sm text-primary-hover uppercase tracking-widest">
                  [ DEEPSEEK NARRATIVE ENGINE • ZERO RESTRICTIONS ]
                </span>
              </div>
            </div>
          </div>

          {/* STAGE 5: The Call to Action */}
          <div 
            className="absolute inset-0 flex items-center justify-center px-4 pointer-events-none z-50 will-change-[opacity]"
            style={{ opacity: stage5Opacity, visibility: stageVisibility(stage5Opacity) }}
          >
            <div className="text-center flex flex-col items-center pointer-events-auto" style={{ transform: `translateY(${(1 - stage5Opacity) * 40}px)` }}>
              <h2 className="font-display text-5xl md:text-7xl leading-tight text-foreground drop-shadow-2xl mb-10">
                Tu próxima aventura<br />te espera.
              </h2>
              <button 
                onClick={() => openModal('login')}
                className="px-8 py-4 bg-primary text-ink rounded-full font-body text-lg font-bold hover:bg-primary-hover hover:shadow-glow-primary hover:-translate-y-1 transition-all duration-300"
              >
                Ingresar a RPHub &rarr;
              </button>
              <button 
                onClick={() => openModal('register')}
                className="mt-6 font-body text-sm text-muted hover:text-foreground underline underline-offset-4 transition-colors"
              >
                O crea tu cuenta gratis
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Minimalist Auth Modal */}
      {isAuthModalOpen && (
        <AuthModal 
          mode={authMode} 
          onClose={() => setIsAuthModalOpen(false)} 
          onSwitchMode={(mode) => setAuthMode(mode)} 
        />
      )}

    </div>
  );
}

function AuthModal({ mode, onClose, onSwitchMode }: { mode: 'login'|'register', onClose: ()=>void, onSwitchMode: (mode:'login'|'register')=>void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState(''); // Only for register
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const fieldId = useId();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    
    try {
      if (mode === 'login') {
        const response = await client.post('/auth/login', { email, password });
        useAuthStore.getState().setAccessToken(response.data.access_token);
        const userRes = await client.get('/users/me');
        useAuthStore.getState().setUser(userRes.data);
        useAuthStore.getState().setStatus('authenticated');
        navigate('/characters');
      } else {
        // Handle Register logic
        await client.post('/auth/register', { email, username, password });
        // Automatically login after register
        const response = await client.post('/auth/login', { email, password });
        useAuthStore.getState().setAccessToken(response.data.access_token);
        const userRes = await client.get('/users/me');
        useAuthStore.getState().setUser(userRes.data);
        useAuthStore.getState().setStatus('authenticated');
        navigate('/characters');
      }
    } catch (err) {
      // 429 (rate limiting) y errores conocidos: mostrar el mensaje del servidor
      const serverMessage = axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined;
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 429 && serverMessage) {
        setError(serverMessage);
      } else if (mode === 'register' && serverMessage) {
        setError(serverMessage); // p. ej. "El correo electrónico ya está registrado."
      } else {
        setError(mode === 'login' ? 'Credenciales inválidas o error en el servidor.' : 'Error al registrar la cuenta.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-base/80 backdrop-blur-sm" onClick={onClose} />
      
      <div className="relative w-full max-w-sm bg-surface border border-white/10 rounded-card p-8 shadow-2xl animate-in zoom-in-95 duration-200">
        <button onClick={onClose} className="absolute top-4 right-4 text-muted hover:text-foreground transition-colors">
          ✕
        </button>

        <div className="text-center mb-8">
          <h3 className="font-display text-3xl text-foreground mb-2">
            {mode === 'login' ? 'Bienvenido' : 'Únete a RPHub'}
          </h3>
          <p className="font-body text-sm text-muted">
            {mode === 'login' ? 'Inicia sesión para continuar' : 'Crea tu cuenta gratis'}
          </p>
        </div>

        {error && (
          <div className="mb-6 p-3 bg-danger/10 border border-danger/20 rounded-[3px] text-center">
            <p className="font-body text-sm text-danger">{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {mode === 'register' && (
            <div className="space-y-1.5">
              <label htmlFor={`${fieldId}-username`} className="font-mono text-[11px] uppercase tracking-wide text-muted">Username</label>
              <input
                id={`${fieldId}-username`}
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full bg-tile border border-white/5 rounded-[3px] px-3.5 py-2.5 font-body text-sm text-foreground placeholder:text-muted/40 outline-none transition-all duration-200 focus:border-primary focus:ring-2 focus:ring-primary/25"
                placeholder="Tu alias"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor={`${fieldId}-email`} className="font-mono text-[11px] uppercase tracking-wide text-muted">Email</label>
            <input
              id={`${fieldId}-email`}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-tile border border-white/5 rounded-[3px] px-3.5 py-2.5 font-body text-sm text-foreground placeholder:text-muted/40 outline-none transition-all duration-200 focus:border-primary focus:ring-2 focus:ring-primary/25"
              placeholder="tu@correo.com"
            />
          </div>
          
          <div className="space-y-1.5">
            <label htmlFor={`${fieldId}-password`} className="font-mono text-[11px] uppercase tracking-wide text-muted">Contraseña</label>
            <input
              id={`${fieldId}-password`}
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-tile border border-white/5 rounded-[3px] px-3.5 py-2.5 font-body text-sm text-foreground placeholder:text-muted/40 outline-none transition-all duration-200 focus:border-primary focus:ring-2 focus:ring-primary/25"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 mt-2 rounded-[3px] font-body text-sm font-semibold bg-primary text-ink transition-all duration-200 hover:bg-primary-hover hover:shadow-glow-primary active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none"
          >
            {loading ? 'Procesando...' : (mode === 'login' ? 'Ingresar' : 'Crear Cuenta')}
          </button>
        </form>

        <p className="text-center font-body text-sm text-muted mt-8">
          {mode === 'login' ? '¿No tienes cuenta?' : '¿Ya tienes cuenta?'}{' '}
          <button 
            type="button"
            onClick={() => onSwitchMode(mode === 'login' ? 'register' : 'login')}
            className="text-primary-hover hover:text-foreground underline underline-offset-4 transition-colors"
          >
            {mode === 'login' ? 'Regístrate' : 'Inicia Sesión'}
          </button>
        </p>
      </div>
    </div>
  );
}
