import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { api } from './api.ts';

// ── navegación mínima ───────────────────────────────────────────────────────

export function useRuta(): [string, (a: string) => void] {
  const [ruta, setRuta] = useState(location.pathname);
  useEffect(() => {
    const f = () => setRuta(location.pathname);
    addEventListener('popstate', f);
    return () => removeEventListener('popstate', f);
  }, []);
  const ir = useCallback((a: string) => {
    history.pushState(null, '', a);
    setRuta(a);
  }, []);
  return [ruta, ir];
}

// ── datos con refresco periódico ────────────────────────────────────────────

export function useDatos<T>(camino: string, cadaMs = 60_000) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const vivo = useRef(true);
  const recargar = useCallback(async () => {
    try {
      const d = await api.get<T>(camino);
      if (vivo.current) {
        setDatos(d);
        setError(null);
      }
    } catch (e) {
      if (vivo.current) setError((e as Error).message);
    }
  }, [camino]);
  useEffect(() => {
    vivo.current = true;
    recargar();
    const t = setInterval(recargar, cadaMs);
    const vis = () => document.visibilityState === 'visible' && recargar();
    document.addEventListener('visibilitychange', vis);
    return () => {
      vivo.current = false;
      clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [recargar, cadaMs]);
  return { datos, error, recargar };
}

// ── reloj y tema automático ─────────────────────────────────────────────────

export function useAhora(cadaMs = 15_000): Date {
  const [a, setA] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setA(new Date()), cadaMs);
    return () => clearInterval(t);
  }, [cadaMs]);
  return a;
}

/** Noche entre las 21:00 y las 6:00, salvo que la URL fuerce ?tema=dia|noche. */
export function useTemaAutomatico(ahora: Date) {
  useEffect(() => {
    const forzado = new URLSearchParams(location.search).get('tema');
    const h = ahora.getHours();
    const tema = forzado === 'dia' || forzado === 'noche' ? forzado : h >= 21 || h < 6 ? 'noche' : 'dia';
    document.documentElement.dataset.tema = tema;
  }, [ahora]);
}

// ── escenario fijo 1920×1080 escalado a la ventana ─────────────────────────

export function Escenario({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const ajustar = () => {
      const s = Math.min(innerWidth / 1920, innerHeight / 1080);
      const x = (innerWidth - 1920 * s) / 2;
      const y = (innerHeight - 1080 * s) / 2;
      if (ref.current) ref.current.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    };
    ajustar();
    addEventListener('resize', ajustar);
    return () => removeEventListener('resize', ajustar);
  }, []);
  return (
    <div className="escenario" ref={ref}>
      {children}
    </div>
  );
}

// ── avisos breves ───────────────────────────────────────────────────────────

let avisar: (t: string) => void = () => {};
export const aviso = (t: string) => avisar(t);

export function Avisos() {
  const [texto, setTexto] = useState<string | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    avisar = (s) => {
      setTexto(s);
      clearTimeout(t);
      t = setTimeout(() => setTexto(null), 3500);
    };
  }, []);
  return texto ? <div className="aviso" role="status">{texto}</div> : null;
}

// ── íconos ──────────────────────────────────────────────────────────────────

export function Estrella({ className = 'estrella' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5L2.5 9.3l6.6-.8z" />
    </svg>
  );
}

export function Ramita({ className = '' }: { className?: string }) {
  return (
    <svg className={`ramita ${className}`} viewBox="0 0 200 120" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
      <path d="M10 100 C60 80 110 60 190 20" />
      <path d="M50 84 C40 60 52 44 66 40 C70 58 64 74 50 84Z" fill="currentColor" fillOpacity=".25" />
      <path d="M80 70 C88 48 104 40 120 42 C112 60 98 70 80 70Z" fill="currentColor" fillOpacity=".25" />
      <path d="M104 60 C96 40 104 22 118 16 C124 34 118 50 104 60Z" fill="currentColor" fillOpacity=".2" />
      <path d="M136 44 C146 26 162 20 176 22 C168 38 154 46 136 44Z" fill="currentColor" fillOpacity=".25" />
      <path d="M70 92 C78 106 94 112 108 108 C100 96 86 90 70 92Z" fill="currentColor" fillOpacity=".2" />
    </svg>
  );
}

export function IconoClima({ icono, className = 'icono-clima' }: { icono: string; className?: string }) {
  const sol = (
    <g>
      <circle cx="26" cy="26" r="11" fill="var(--star)" />
      <g stroke="var(--star)" strokeWidth="3" strokeLinecap="round">
        <path d="M26 6v5M26 41v5M6 26h5M41 26h5M12 12l3.5 3.5M36.5 36.5L40 40M12 40l3.5-3.5M36.5 15.5L40 12" />
      </g>
    </g>
  );
  const nube = (x = 0, y = 0) => (
    <path transform={`translate(${x} ${y})`} d="M24 50h26a9 9 0 0 0 0-18 12 12 0 0 0-23 3 7.5 7.5 0 0 0-3 15z" fill="var(--card-2)" stroke="var(--ink-muted)" strokeWidth="2.5" />
  );
  const gotas = (
    <g stroke="var(--c-cielo)" strokeWidth="3" strokeLinecap="round">
      <path d="M28 54l-3 6M38 54l-3 6M48 54l-3 6" />
    </g>
  );
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      {icono === 'sol' && <g transform="translate(6 6)">{sol}</g>}
      {icono === 'sol-nube' && <>{sol}{nube()}</>}
      {(icono === 'nube' || icono === 'niebla') && nube(-6, -6)}
      {icono === 'lluvia' && <>{nube(-6, -10)}{gotas}</>}
      {icono === 'tormenta' && (
        <>
          {nube(-6, -10)}
          <path d="M34 42l-6 10h6l-4 9" stroke="var(--star)" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

export function Avatar({ nombre, color, className = '' }: { nombre: string; color: string; className?: string }) {
  return <span className={`avatar p-${color} ${className}`}>{nombre.slice(0, 1).toUpperCase()}</span>;
}

/** Ventana modal centrada sobre un velo. Cierra con el velo o Escape. */
export function Modal({ children, onCerrar, className = '' }: { children: ReactNode; onCerrar: () => void; className?: string }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, [onCerrar]);
  return (
    <div className="velo" onPointerDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className={`hoja ${className}`} role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}
