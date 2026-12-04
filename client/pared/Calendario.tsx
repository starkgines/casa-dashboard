import { useMemo, useState } from 'react';
import { ocupa, type EstadoGoogle, type Evento, type Persona } from '../api.ts';
import { useDatos } from '../comun.tsx';
import { aFecha, deFecha, fechaLarga, nombreMes, sumar } from '../fmt.ts';
import { FormEvento } from './evento.tsx';
import { etiquetaHora } from './Inicio.tsx';

const CABECERA = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const POR_CELDA = 3;

/** Primer lunes de la grilla y cantidad de semanas para mostrar el mes completo. */
export function grillaMes(anio: number, mes: number): { desde: string; semanas: number } {
  const primero = new Date(anio, mes, 1, 12);
  const offset = (primero.getDay() + 6) % 7;
  const desde = deFecha(new Date(anio, mes, 1 - offset, 12));
  const diasMes = new Date(anio, mes + 1, 0, 12).getDate();
  return { desde, semanas: Math.ceil((offset + diasMes) / 7) };
}

export function Calendario({ ir, hoy }: { ir: (a: string) => void; hoy: string }) {
  const [mesVisto, setMesVisto] = useState(() => {
    const f = aFecha(hoy);
    return { anio: f.getFullYear(), mes: f.getMonth() };
  });
  const [elegido, setElegido] = useState(hoy);
  const [ventana, setVentana] = useState<null | 'nuevo' | Evento>(null);
  const { desde, semanas } = grillaMes(mesVisto.anio, mesVisto.mes);
  const hasta = sumar(desde, semanas * 7 - 1);
  const { datos, error, recargar } = useDatos<{ eventos: Evento[] }>(`/api/eventos?desde=${desde}&hasta=${hasta}`, 5 * 60_000);
  const { datos: fam } = useDatos<{ personas: Persona[] }>('/api/tareas/dia', 10 * 60_000);
  const { datos: google } = useDatos<EstadoGoogle>('/api/google', 5 * 60_000);
  const personas = useMemo(() => new Map((fam?.personas ?? []).map((p) => [p.id, p])), [fam]);
  const eventos = datos?.eventos ?? [];

  const mover = (n: number) => {
    const f = new Date(mesVisto.anio, mesVisto.mes + n, 1);
    setMesVisto({ anio: f.getFullYear(), mes: f.getMonth() });
  };
  const titulo = nombreMes(mesVisto.mes);
  const delDia = eventos.filter((e) => ocupa(e, elegido));
  const listo = () => {
    setVentana(null);
    recargar();
  };

  return (
    <div className="pagina">
      <div className="pagina-cab">
        <button className="btn redondo" aria-label="Volver" onClick={() => ir('/pared')}>‹</button>
        <h1>{titulo[0]!.toUpperCase() + titulo.slice(1)} {mesVisto.anio}</h1>
        <button className="btn redondo" aria-label="Mes anterior" onClick={() => mover(-1)}>‹</button>
        <button className="btn redondo" aria-label="Mes siguiente" onClick={() => mover(1)}>›</button>
        <button className="btn suave" onClick={() => { const f = aFecha(hoy); setMesVisto({ anio: f.getFullYear(), mes: f.getMonth() }); setElegido(hoy); }}>Hoy</button>
        <div className="espacio" />
        {error && <span className="sello alerta">{error}</span>}
        <div className="seg" role="group" aria-label="Vista">
          <button onClick={() => ir('/pared')}>Semana</button>
          <button aria-pressed="true">Mes</button>
        </div>
        <button className="btn primario" onClick={() => setVentana('nuevo')}><span className="mas">+</span> Evento</button>
      </div>
      <div className="mes">
        <div className="tarjeta grilla-mes" style={{ gridTemplateRows: `52px repeat(${semanas}, 1fr)` }}>
          <div className="mes-cab">{CABECERA.map((d) => <div key={d}>{d}</div>)}</div>
          {Array.from({ length: semanas }, (_, s) => (
            <div key={s} className="mes-fila">
              {Array.from({ length: 7 }, (_, i) => {
                const d = sumar(desde, s * 7 + i);
                const evs = eventos.filter((e) => ocupa(e, d));
                const fuera = aFecha(d).getMonth() !== mesVisto.mes;
                return (
                  <button key={d} className={`celda${fuera ? ' fuera' : ''}${d === hoy ? ' hoy' : ''}${d === elegido ? ' elegida' : ''}`} onClick={() => setElegido(d)}>
                    <span className="n"><span>{aFecha(d).getDate()}</span></span>
                    {evs.slice(0, POR_CELDA).map((e) => (
                      <span key={e.id} className={`mev p-${personas.get(e.quien)?.color ?? 'todos'} tipo-${e.tipo}`}>
                        {e.tipo === 'cumple' ? '🎂 ' : e.tipo === 'viaje' ? '✈️ ' : ''}{e.titulo}
                      </span>
                    ))}
                    {evs.length > POR_CELDA && <span className="mmas">+{evs.length - POR_CELDA} más</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="tarjeta agenda">
          <h2>{fechaLarga(elegido)}<small>{elegido === hoy ? 'Hoy · ' : ''}{delDia.length ? `${delDia.length} ${delDia.length === 1 ? 'evento' : 'eventos'}` : 'Sin eventos'}</small></h2>
          <div className="agenda-lista">
            {delDia.map((e) => (
              <button key={e.id} className={`aev p-${personas.get(e.quien)?.color ?? 'todos'} tipo-${e.tipo}`} onClick={() => setVentana(e)}>
                <span className="tm">{etiquetaHora(e, elegido)}</span>
                <span><b>{e.tipo === 'cumple' ? '🎂 ' : e.tipo === 'viaje' ? '✈️ ' : ''}{e.titulo}</b>
                  <span>{personas.get(e.quien)?.nombre ?? 'Todos'}{e.origen === 'google' ? ' · Google' : ''}</span></span>
              </button>
            ))}
            {!delDia.length && <button className="btn suave ancho" onClick={() => setVentana('nuevo')}>+ Agregar algo este día</button>}
          </div>
          <div className="leyenda">
            {[...personas.values()].map((p) => <span key={p.id}><i className={`p-${p.color}`} />{p.nombre}</span>)}
            <span><i className="p-todos" />Todos</span>
            <span><i className="cumple" />Cumpleaños</span>
          </div>
        </div>
      </div>
      {ventana && fam && (
        <FormEvento personas={fam.personas} dia={elegido} evento={ventana === 'nuevo' ? undefined : ventana}
          google={!!(google?.conectado && google.calendario)} onCerrar={() => setVentana(null)} onListo={listo} />
      )}
    </div>
  );
}
