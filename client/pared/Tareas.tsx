import { useMemo, useState } from 'react';
import { api, type DiaTareas, type Momento, type Persona, type TareaDelDia } from '../api.ts';
import { Avatar, Estrella, Modal, Ramita, aviso, useDatos } from '../comun.tsx';
import { MOMENTO_TEXTO, cantidadMoneda, diaCorto, fechaLarga } from '../fmt.ts';
import { ElegirPersona } from './ventanas.tsx';

const MOMENTOS: Momento[] = ['manana', 'tarde', 'noche', 'cualquiera'];

export function Tareas({ ir, moneda }: { ir: (a: string) => void; moneda: string }) {
  const { datos, error, recargar } = useDatos<DiaTareas>('/api/tareas/dia', 60_000);
  const [nueva, setNueva] = useState(false);
  const [elegir, setElegir] = useState<TareaDelDia | null>(null);
  if (!datos) return <div className="cargando">{error ?? 'Cargando…'}</div>;
  const personas = new Map(datos.personas.map((p) => [p.id, p]));

  const tocar = async (t: TareaDelDia) => {
    try {
      if (t.hecha) await api.del(`/api/tareas/${t.id}/hecha?dia=${datos.dia}`);
      else if (t.asignado) {
        await api.post(`/api/tareas/${t.id}/hecha`, { dia: datos.dia, persona: t.asignado });
        aviso(`+${cantidadMoneda(t.estrellitas, moneda)} para ${personas.get(t.asignado)?.nombre ?? ''}`);
      } else return setElegir(t);
      recargar();
    } catch (e) {
      aviso((e as Error).message);
    }
  };
  const marcarPor = async (t: TareaDelDia, p: string) => {
    try {
      await api.post(`/api/tareas/${t.id}/hecha`, { dia: datos.dia, persona: p });
      aviso(`+${cantidadMoneda(t.estrellitas, moneda)} para ${personas.get(p)?.nombre ?? ''}`);
      setElegir(null);
      recargar();
    } catch (e) {
      aviso((e as Error).message);
    }
  };

  const compartidas = datos.tareas.filter((t) => t.modo === 'ambos');
  return (
    <div className="pagina">
      <div className="pagina-cab">
        <button className="btn redondo" aria-label="Volver" onClick={() => ir('/pared')}>‹</button>
        <h1>Tareas<small>{fechaLarga(datos.dia)}</small></h1>
        <div className="espacio" />
        <button className="btn suave" onClick={() => ir('/pared/premios')}>Premios ⭐</button>
        <button className="btn primario" onClick={() => setNueva(true)}><span className="mas">+</span> Nueva tarea</button>
      </div>
      <div className="tablero">
        {datos.personas.map((p) => (
          <ColumnaPersona key={p.id} p={p} moneda={moneda} tareas={datos.tareas.filter((t) => t.modo !== 'ambos' && t.asignado === p.id)} onTocar={tocar} />
        ))}
        <div className="lado">
          <div className="tarjeta bloque">
            <h2 className="etiqueta">Entre los dos</h2>
            {compartidas.length === 0 && <p className="pista">Ninguna compartida hoy.</p>}
            <div className="filas">
              {compartidas.map((t) => (
                <FilaTarea key={t.id} t={t} compartida
                  sub="Cualquiera de los dos"
                  hechaPor={t.hecha ? personas.get(t.hecha.persona)?.nombre : undefined}
                  onTocar={() => tocar(t)} />
              ))}
            </div>
          </div>
          <div className="tarjeta bloque">
            <h2 className="etiqueta">Esta semana</h2>
            <div className="tira-semana">
              {datos.semana.map((d) => (
                <div key={d.dia} className={`ds${d.dia === datos.dia ? ' hoy' : ''}${d.total && d.hechas === d.total && d.dia !== datos.dia ? ' ok' : ''}`}>
                  <small>{diaCorto(d.dia)}</small>
                  <span>{d.dia > datos.dia || !d.total ? '·' : d.hechas === d.total ? '✓' : `${d.hechas}/${d.total}`}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      {nueva && <NuevaTarea personas={datos.personas} moneda={moneda} onCerrar={() => setNueva(false)} onListo={() => { setNueva(false); recargar(); }} />}
      {elegir && <ElegirPersona personas={datos.personas} titulo={`¿Quién hizo “${elegir.nombre}”?`} onCerrar={() => setElegir(null)} onElegir={(p) => marcarPor(elegir, p)} />}
    </div>
  );
}

function ColumnaPersona({ p, tareas, moneda, onTocar }: { p: Persona; tareas: TareaDelDia[]; moneda: string; onTocar: (t: TareaDelDia) => void }) {
  const hechas = tareas.filter((t) => t.hecha).length;
  const r = 36, c = 2 * Math.PI * r;
  return (
    <div className={`tarjeta columna-persona p-${p.color}`}>
      <div className="col-cab">
        <Avatar nombre={p.nombre} color={p.color} />
        <div>
          <div className="nm">{p.nombre}</div>
          <div className="meta"><span className="pildora"><Estrella />{p.saldo}</span>{p.racha > 0 && <span className="racha">🔥 {p.racha} {p.racha === 1 ? 'día' : 'días'}</span>}</div>
        </div>
        <div className="anillo" aria-label={`${hechas} de ${tareas.length}`}>
          <svg viewBox="0 0 84 84">
            <circle cx="42" cy="42" r={r} fill="none" stroke="var(--line)" strokeWidth="8" />
            <circle cx="42" cy="42" r={r} fill="none" stroke="var(--p)" strokeWidth="8" strokeLinecap="round"
              strokeDasharray={`${tareas.length ? (c * hechas) / tareas.length : 0} ${c}`} />
          </svg>
          <b>{hechas}/{tareas.length}</b>
        </div>
      </div>
      {tareas.length === 0 && <div className="todo-hecho"><Ramita /><div>Nada para hoy</div></div>}
      {MOMENTOS.map((m) => {
        const ts = tareas.filter((t) => t.momento === m);
        if (!ts.length) return null;
        return (
          <div key={m} className="grupo">
            <div className="parte">{MOMENTO_TEXTO[m]}</div>
            {ts.map((t) => <FilaTarea key={t.id} t={t} sub={t.turno ? '🔁 Por turnos: hoy te toca' : undefined} onTocar={() => onTocar(t)} />)}
          </div>
        );
      })}
    </div>
  );
}

function FilaTarea({ t, sub, hechaPor, compartida, onTocar }: { t: TareaDelDia; sub?: string; hechaPor?: string; compartida?: boolean; onTocar: () => void }) {
  return (
    <button className={`fila-tarea${t.hecha ? ' hecha' : ''}${compartida ? ' compartida' : ''}`} onClick={onTocar} aria-pressed={!!t.hecha}>
      <span className="chk">{t.hecha ? '✓' : ''}</span>
      <span className="ic">{t.icono}</span>
      <span className="tx"><b>{t.nombre}</b>{(hechaPor || sub) && <span>{hechaPor ? `Hecha por ${hechaPor}` : sub}</span>}</span>
      <span className="pts"><Estrella />{t.estrellitas}</span>
    </button>
  );
}

// ── Nueva tarea ─────────────────────────────────────────────────────────────

const ICONOS = ['✅', '🍽️', '🗑️', '🧽', '🛏️', '🧺', '🧹', '🛁', '🪴', '🛒', '👶', '🐶', '🍳', '🚗', '📦', '💡'];
const LETRAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const DIAS_TXT = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];

export function NuevaTarea({ personas, moneda, onListo, onCerrar }: { personas: Persona[]; moneda: string; onListo: () => void; onCerrar: () => void }) {
  const [nombre, setNombre] = useState('');
  const [icono, setIcono] = useState('✅');
  const [verIconos, setVerIconos] = useState(false);
  const [modo, setModo] = useState<'persona' | 'ambos' | 'turnos'>('persona');
  const [persona, setPersona] = useState(personas[0]?.id ?? '');
  const [frecuencia, setFrecuencia] = useState<'diaria' | 'algunos' | 'una'>('diaria');
  const [dias, setDias] = useState('6');
  const [fecha, setFecha] = useState('');
  const [momento, setMomento] = useState<Momento>('cualquiera');
  const [estrellitas, setEstrellitas] = useState(1);
  const [guardando, setGuardando] = useState(false);

  const resumen = useMemo(() => {
    const quien = modo === 'persona' ? personas.find((p) => p.id === persona)?.nombre : modo === 'ambos' ? 'Cualquiera de los dos' : 'Por turnos';
    const cuando = frecuencia === 'diaria' ? 'todos los días' : frecuencia === 'una' ? (fecha ? `el ${fecha.split('-').reverse().join('/')}` : 'un día') :
      [...dias].map((d) => DIAS_TXT[Number(d) - 1]).join(', ').replace(/, ([^,]*)$/, ' y $1');
    const m = momento === 'cualquiera' ? '' : ` por la ${MOMENTO_TEXTO[momento].toLowerCase()}`;
    return `${quien} · ${cuando}${m} · ${cantidadMoneda(estrellitas, moneda)}`;
  }, [modo, persona, frecuencia, dias, fecha, momento, estrellitas, personas, moneda]);

  const guardar = async () => {
    setGuardando(true);
    try {
      await api.post('/api/tareas', {
        nombre, icono, modo,
        persona: modo === 'persona' ? persona : null,
        turno_personas: modo === 'turnos' ? personas.map((p) => p.id) : [],
        dias: frecuencia === 'diaria' ? '1234567' : frecuencia === 'algunos' ? dias : '',
        fecha: frecuencia === 'una' ? fecha : null,
        momento, estrellitas,
      });
      aviso('Tarea guardada');
      onListo();
    } catch (e) {
      aviso((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };
  const alternarDia = (d: string) => setDias((x) => (x.includes(d) ? x.replace(d, '') : [...x + d].sort().join('')));
  const valido = nombre.trim() && (frecuencia !== 'algunos' || dias) && (frecuencia !== 'una' || fecha);

  return (
    <Modal onCerrar={onCerrar} className="hoja-editor">
      <div className="hoja-cabeza"><h2>Nueva tarea</h2><button className="btn fantasma" onClick={onCerrar}>Cancelar</button></div>
      <div className="campo">
        <span className="etiqueta">¿Qué hay que hacer?</span>
        <div className="nombre-icono">
          <button className="elegir-icono" aria-label="Elegir ícono" onClick={() => setVerIconos(!verIconos)}>{icono}</button>
          <input className="entrada" autoFocus maxLength={80} value={nombre} placeholder="Ej. Regar las plantas" onChange={(e) => setNombre(e.target.value)} />
        </div>
        {verIconos && (
          <div className="iconos">
            {ICONOS.map((i) => <button key={i} aria-pressed={i === icono} onClick={() => { setIcono(i); setVerIconos(false); }}>{i}</button>)}
          </div>
        )}
      </div>
      <div className="dos-columnas">
        <div className="campo">
          <span className="etiqueta">¿Quién?</span>
          <div className="chips">
            {personas.map((p) => (
              <button key={p.id} className="chip" aria-pressed={modo === 'persona' && persona === p.id} onClick={() => { setModo('persona'); setPersona(p.id); }}>
                <Avatar nombre={p.nombre} color={p.color} className="mini" />{p.nombre}
              </button>
            ))}
            <button className="chip" aria-pressed={modo === 'ambos'} onClick={() => setModo('ambos')}><span className="avatar mini p-todos">{personas.length}</span>Cualquiera</button>
            {personas.length >= 2 && <button className="chip" aria-pressed={modo === 'turnos'} onClick={() => setModo('turnos')}>🔁 Turnarse</button>}
          </div>
          {modo === 'turnos' && <span className="pista">Se alterna entre {personas.map((p) => p.nombre).join(' y ')} cada vez que toca.</span>}
        </div>
        <div className="campo">
          <span className="etiqueta">¿Cuándo?</span>
          <div className="chips">
            <button className="chip" aria-pressed={frecuencia === 'diaria'} onClick={() => setFrecuencia('diaria')}>Todos los días</button>
            <button className="chip" aria-pressed={frecuencia === 'algunos'} onClick={() => setFrecuencia('algunos')}>Algunos días</button>
            <button className="chip" aria-pressed={frecuencia === 'una'} onClick={() => setFrecuencia('una')}>Una vez</button>
          </div>
          {frecuencia === 'algunos' && (
            <div className="chips separado">
              {LETRAS.map((l, i) => (
                <button key={i} className="chip dia" aria-label={DIAS_TXT[i]} aria-pressed={dias.includes(String(i + 1))} onClick={() => alternarDia(String(i + 1))}>{l}</button>
              ))}
            </div>
          )}
          {frecuencia === 'una' && <input className="entrada separado" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />}
        </div>
        <div className="campo">
          <span className="etiqueta">Momento del día</span>
          <div className="chips">
            {MOMENTOS.map((m) => (
              <button key={m} className="chip" aria-pressed={momento === m} onClick={() => setMomento(m)}>
                {{ manana: '☀️ ', tarde: '🌤️ ', noche: '🌙 ', cualquiera: '' }[m]}{MOMENTO_TEXTO[m]}
              </button>
            ))}
          </div>
        </div>
        <div className="campo">
          <span className="etiqueta">Vale</span>
          <div className="contador">
            <button aria-label="Menos" onClick={() => setEstrellitas((n) => Math.max(0, n - 1))}>−</button>
            <div className="v"><Estrella />{estrellitas}</div>
            <button aria-label="Más" onClick={() => setEstrellitas((n) => Math.min(100, n + 1))}>+</button>
          </div>
          <span className="pista">{moneda} que gana quien la complete.</span>
        </div>
      </div>
      <div className="hoja-pie">
        <span className="resumen">{resumen}</span>
        <button className="btn primario" disabled={!valido || guardando} onClick={guardar}>Guardar</button>
      </div>
    </Modal>
  );
}
