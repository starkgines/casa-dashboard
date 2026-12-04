import { useState } from 'react';
import { api, type Persona } from '../api.ts';
import { Avatar, Modal, aviso } from '../comun.tsx';
import { fechaLarga, nombreDia, sumar } from '../fmt.ts';

// ── ¿Quién la hizo? ─────────────────────────────────────────────────────────

export function ElegirPersona({ personas, titulo, onElegir, onCerrar }: {
  personas: Persona[]; titulo: string; onElegir: (id: string) => void; onCerrar: () => void;
}) {
  return (
    <Modal onCerrar={onCerrar} className="hoja-chica">
      <h2 className="hoja-titulo">{titulo}</h2>
      <div className="elegir-persona">
        {personas.map((p) => (
          <button key={p.id} className="boton-persona" onClick={() => onElegir(p.id)}>
            <Avatar nombre={p.nombre} color={p.color} className="grande" />
            {p.nombre}
          </button>
        ))}
      </div>
      <button className="btn suave ancho" onClick={onCerrar}>Cancelar</button>
    </Modal>
  );
}

// ── Nuevo evento ────────────────────────────────────────────────────────────

export function NuevoEvento({ personas, dia, onListo, onCerrar }: {
  personas: Persona[]; dia: string; onListo: () => void; onCerrar: () => void;
}) {
  const [titulo, setTitulo] = useState('');
  const [fecha, setFecha] = useState(dia);
  const [todoElDia, setTodoElDia] = useState(false);
  const [horaIni, setHoraIni] = useState('19:00');
  const [horaFin, setHoraFin] = useState('');
  const [quien, setQuien] = useState('todos');
  const [tipo, setTipo] = useState<'evento' | 'cumple' | 'viaje'>('evento');
  const [cuenta, setCuenta] = useState(false);
  const [anual, setAnual] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const elegirTipo = (t: typeof tipo) => {
    setTipo(t);
    if (t === 'cumple') {
      setTodoElDia(true);
      setAnual(true);
      setCuenta(true);
    }
  };

  const guardar = async () => {
    setGuardando(true);
    try {
      await api.post('/api/eventos', {
        titulo, dia: fecha, hora: todoElDia ? null : horaIni, hora_fin: todoElDia || !horaFin ? null : horaFin,
        quien, tipo, anual, cuenta_regresiva: cuenta,
      });
      aviso('Evento guardado');
      onListo();
    } catch (e) {
      aviso((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal onCerrar={onCerrar} className="hoja-editor">
      <div className="hoja-cabeza"><h2>Nuevo evento</h2><button className="btn fantasma" onClick={onCerrar}>Cancelar</button></div>
      <label className="campo">
        <span className="etiqueta">¿Qué es?</span>
        <input className="entrada" autoFocus value={titulo} maxLength={80} placeholder={tipo === 'cumple' ? 'Cumple de…' : 'Ej. Control prenatal'} onChange={(e) => setTitulo(e.target.value)} />
      </label>
      <div className="dos-columnas">
        <label className="campo">
          <span className="etiqueta">Día</span>
          <input className="entrada" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          <span className="pista">{fecha ? fechaLarga(fecha) : ''}</span>
        </label>
        <div className="campo">
          <span className="etiqueta">Hora</span>
          {todoElDia ? (
            <div className="entrada falsa">Todo el día</div>
          ) : (
            <div className="fila-horas">
              <input className="entrada" type="time" value={horaIni} onChange={(e) => setHoraIni(e.target.value)} aria-label="Desde" />
              <span>a</span>
              <input className="entrada" type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} aria-label="Hasta" />
            </div>
          )}
        </div>
        <div className="campo">
          <span className="etiqueta">¿Quién?</span>
          <div className="chips">
            {personas.map((p) => (
              <button key={p.id} className="chip" aria-pressed={quien === p.id} onClick={() => setQuien(p.id)}>
                <Avatar nombre={p.nombre} color={p.color} className="mini" />{p.nombre}
              </button>
            ))}
            <button className="chip" aria-pressed={quien === 'todos'} onClick={() => setQuien('todos')}>
              <span className="avatar mini p-todos">{personas.length}</span>Todos
            </button>
          </div>
        </div>
        <div className="campo">
          <span className="etiqueta">Tipo</span>
          <div className="chips">
            <button className="chip" aria-pressed={tipo === 'evento'} onClick={() => elegirTipo('evento')}>Evento</button>
            <button className="chip" aria-pressed={tipo === 'cumple'} onClick={() => elegirTipo('cumple')}>🎂 Cumpleaños</button>
            <button className="chip" aria-pressed={tipo === 'viaje'} onClick={() => elegirTipo('viaje')}>✈️ Viaje</button>
          </div>
        </div>
      </div>
      <div className="interruptores">
        <Interruptor activo={cuenta} onCambiar={setCuenta}>Cuenta regresiva en la pantalla</Interruptor>
        <Interruptor activo={todoElDia} onCambiar={setTodoElDia}>Todo el día</Interruptor>
        <Interruptor activo={anual} onCambiar={setAnual}>Repetir cada año</Interruptor>
      </div>
      <div className="hoja-pie">
        <span className="resumen">{titulo ? `${titulo} · ${fecha ? nombreDia(fecha) : ''}${todoElDia ? '' : ` ${horaIni}`}` : 'Escribí qué es para guardar'}</span>
        <button className="btn primario" disabled={!titulo.trim() || !fecha || guardando} onClick={guardar}>Guardar</button>
      </div>
    </Modal>
  );
}

export function Interruptor({ activo, onCambiar, children }: { activo: boolean; onCambiar: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button className="interruptor" role="switch" aria-checked={activo} onClick={() => onCambiar(!activo)}>
      <i />{children}
    </button>
  );
}

// ── Cena ────────────────────────────────────────────────────────────────────

export function EditarCena({ personas, hoy, cenas, onListo, onCerrar }: {
  personas: Persona[]; hoy: string; cenas: { dia: string; plato: string; cocina: string | null }[]; onListo: () => void; onCerrar: () => void;
}) {
  const [dia, setDia] = useState(hoy);
  const actual = cenas.find((c) => c.dia === dia);
  const [plato, setPlato] = useState(actual?.plato ?? '');
  const [cocina, setCocina] = useState<string | null>(actual?.cocina ?? null);
  const cambiarDia = (d: string) => {
    setDia(d);
    const c = cenas.find((x) => x.dia === d);
    setPlato(c?.plato ?? '');
    setCocina(c?.cocina ?? null);
  };
  const guardar = async () => {
    try {
      await api.put(`/api/cenas/${dia}`, { plato, cocina });
      aviso(plato.trim() ? 'Cena guardada' : 'Cena borrada');
      onListo();
    } catch (e) {
      aviso((e as Error).message);
    }
  };
  return (
    <Modal onCerrar={onCerrar} className="hoja-media">
      <div className="hoja-cabeza"><h2>¿Qué cenamos?</h2><button className="btn fantasma" onClick={onCerrar}>Cancelar</button></div>
      <div className="chips">
        <button className="chip" aria-pressed={dia === hoy} onClick={() => cambiarDia(hoy)}>Hoy</button>
        <button className="chip" aria-pressed={dia === sumar(hoy, 1)} onClick={() => cambiarDia(sumar(hoy, 1))}>Mañana</button>
      </div>
      <input className="entrada" autoFocus value={plato} maxLength={80} placeholder="Ej. Vori vori" onChange={(e) => setPlato(e.target.value)} />
      <div className="campo">
        <span className="etiqueta">¿Quién cocina?</span>
        <div className="chips">
          {personas.map((p) => (
            <button key={p.id} className="chip" aria-pressed={cocina === p.id} onClick={() => setCocina(cocina === p.id ? null : p.id)}>
              <Avatar nombre={p.nombre} color={p.color} className="mini" />{p.nombre}
            </button>
          ))}
        </div>
      </div>
      <div className="hoja-pie"><span className="resumen" /><button className="btn primario" onClick={guardar}>Guardar</button></div>
    </Modal>
  );
}

// ── Nota ────────────────────────────────────────────────────────────────────

export function EscribirNota({ personas, onListo, onCerrar }: { personas: Persona[]; onListo: () => void; onCerrar: () => void }) {
  const [texto, setTexto] = useState('');
  const [autor, setAutor] = useState<string | null>(null);
  const guardar = async () => {
    try {
      await api.post('/api/notas', { texto, autor });
      aviso('Nota pegada');
      onListo();
    } catch (e) {
      aviso((e as Error).message);
    }
  };
  return (
    <Modal onCerrar={onCerrar} className="hoja-media">
      <div className="hoja-cabeza"><h2>Dejar una nota</h2><button className="btn fantasma" onClick={onCerrar}>Cancelar</button></div>
      <textarea className="entrada nota-texto" autoFocus maxLength={280} value={texto} placeholder="Ej. Comprar pañales RN" onChange={(e) => setTexto(e.target.value)} />
      <div className="campo">
        <span className="etiqueta">¿Quién la deja?</span>
        <div className="chips">
          {personas.map((p) => (
            <button key={p.id} className="chip" aria-pressed={autor === p.id} onClick={() => setAutor(autor === p.id ? null : p.id)}>
              <Avatar nombre={p.nombre} color={p.color} className="mini" />{p.nombre}
            </button>
          ))}
        </div>
      </div>
      <div className="hoja-pie">
        <span className="resumen">{texto.length}/280 · dejarla vacía borra la nota</span>
        <button className="btn primario" onClick={guardar}>Pegar nota</button>
      </div>
    </Modal>
  );
}

// ── Música (YouTube embebido) ───────────────────────────────────────────────

export function urlEmbed(enlace: string): string | null {
  try {
    const u = new URL(enlace);
    const lista = u.searchParams.get('list');
    const base = 'https://www.youtube-nocookie.com/embed/';
    if (lista && /^[\w-]+$/.test(lista)) return `${base}videoseries?list=${lista}&autoplay=1`;
    const v = u.hostname === 'youtu.be' ? u.pathname.slice(1) : u.searchParams.get('v');
    if (v && /^[\w-]{6,20}$/.test(v)) return `${base}${v}?autoplay=1`;
  } catch {
    /* enlace inválido */
  }
  return null;
}

export function ElegirMusica({ musica, onElegir, onCerrar }: {
  musica: { nombre: string; youtube: string }[]; onElegir: (m: { nombre: string; src: string }) => void; onCerrar: () => void;
}) {
  const validas = musica.map((m) => ({ nombre: m.nombre, src: urlEmbed(m.youtube) })).filter((m): m is { nombre: string; src: string } => !!m.src);
  return (
    <Modal onCerrar={onCerrar} className="hoja-media">
      <div className="hoja-cabeza"><h2>¿Qué escuchamos?</h2><button className="btn fantasma" onClick={onCerrar}>Cerrar</button></div>
      {validas.length ? (
        <div className="lista-musica">
          {validas.map((m) => (
            <button key={m.src} className="fila-musica" onClick={() => onElegir(m)}>▶ {m.nombre}</button>
          ))}
        </div>
      ) : (
        <p className="pista">Todavía no hay playlists. Agregalas en <code>data/familia.local.json</code> → <code>musica</code> con el enlace de YouTube.</p>
      )}
    </Modal>
  );
}
