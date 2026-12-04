import { useEffect, useState } from 'react';
import { api, type Cena, type Persona } from '../api.ts';
import { Avatar, Modal, aviso } from '../comun.tsx';
import { diaCorto, numeroDia, sumar } from '../fmt.ts';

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

export function Interruptor({ activo, onCambiar, children }: { activo: boolean; onCambiar: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button className="interruptor" role="switch" aria-checked={activo} onClick={() => onCambiar(!activo)}>
      <i />{children}
    </button>
  );
}

// ── Cena ────────────────────────────────────────────────────────────────────

export function EditarCena({ personas, hoy, dia: diaInicial, cenas, onListo, onCerrar }: {
  personas: Persona[]; hoy: string; dia?: string; cenas: Cena[]; onListo: () => void; onCerrar: () => void;
}) {
  const [dia, setDia] = useState(diaInicial ?? hoy);
  const inicial = cenas.find((c) => c.dia === dia);
  const [plato, setPlato] = useState(inicial?.plato ?? '');
  const [cocina, setCocina] = useState<string | null>(inicial?.cocina ?? null);
  const [ingredientes, setIngredientes] = useState((inicial?.ingredientes ?? []).join(', '));
  const [recientes, setRecientes] = useState<{ plato: string; ingredientes: string[] }[]>([]);
  useEffect(() => {
    api.get<{ platos: { plato: string; ingredientes: string[] }[] }>('/api/cenas/recientes').then((r) => setRecientes(r.platos)).catch(() => {});
  }, []);
  const cambiarDia = (d: string) => {
    setDia(d);
    const c = cenas.find((x) => x.dia === d);
    setPlato(c?.plato ?? '');
    setCocina(c?.cocina ?? null);
    setIngredientes((c?.ingredientes ?? []).join(', '));
  };
  const guardar = async (aLaLista: boolean) => {
    try {
      await api.put(`/api/cenas/${dia}`, { plato, cocina, ingredientes });
      if (aLaLista && plato.trim() && ingredientes.trim()) {
        const r = await api.post<{ agregados: number }>(`/api/cenas/${dia}/a-la-lista`);
        aviso(r.agregados ? `Cena guardada · ${r.agregados} cosas a la lista` : 'Cena guardada · ya estaba todo en la lista');
      } else aviso(plato.trim() ? 'Cena guardada' : 'Cena borrada');
      onListo();
    } catch (e) {
      aviso((e as Error).message);
    }
  };
  const dias = Array.from({ length: 7 }, (_, i) => sumar(hoy, i));
  return (
    <Modal onCerrar={onCerrar} className="hoja-media">
      <div className="hoja-cabeza"><h2>¿Qué cenamos?</h2><button className="btn fantasma" onClick={onCerrar}>Cancelar</button></div>
      <div className="chips">
        {dias.map((d, i) => (
          <button key={d} className="chip" aria-pressed={dia === d} onClick={() => cambiarDia(d)}>
            {i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : `${diaCorto(d)} ${numeroDia(d)}`}
          </button>
        ))}
      </div>
      <input className="entrada" autoFocus value={plato} maxLength={80} placeholder="Ej. Vori vori" onChange={(e) => setPlato(e.target.value)} />
      {recientes.length > 0 && !plato && (
        <div className="chips recientes">
          {recientes.slice(0, 8).map((r) => (
            <button key={r.plato} className="chip" onClick={() => { setPlato(r.plato); if (r.ingredientes.length) setIngredientes(r.ingredientes.join(', ')); }}>{r.plato}</button>
          ))}
        </div>
      )}
      <label className="campo">
        <span className="etiqueta">Ingredientes (opcional, separados por coma)</span>
        <input className="entrada" value={ingredientes} placeholder="Ej. gallina, harina de maíz, queso Paraguay" onChange={(e) => setIngredientes(e.target.value)} />
      </label>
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
      <div className="hoja-pie">
        <span className="resumen" />
        {plato.trim() && ingredientes.trim() && <button className="btn suave" onClick={() => guardar(true)}>Guardar y pasar a la lista</button>}
        <button className="btn primario" onClick={() => guardar(false)}>{plato.trim() || !inicial ? 'Guardar' : 'Borrar cena'}</button>
      </div>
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
