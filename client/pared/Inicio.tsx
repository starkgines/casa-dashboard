import { useState } from 'react';
import { api, ocupa, type Clima, type EstadoGoogle, type Evento, type Inicio as DatosInicio, type Persona, type TareaDelDia } from '../api.ts';
import { Avatar, Estrella, IconoClima, Ramita, aviso, useDatos } from '../comun.tsx';
import { cantidadMoneda, diaCorto, faltanTexto, fechaLarga, haceCuanto, hora, nombreMes, numeroDia, rangoSemana, semanaISO, sumar, aFecha } from '../fmt.ts';
import { EditarCena, ElegirMusica, ElegirPersona, EscribirNota } from './ventanas.tsx';
import { FormEvento } from './evento.tsx';

type Ventana = null | 'evento' | 'cena' | 'nota' | 'musica' | { quien: TareaDelDia } | { evento: Evento };

export function Inicio({ ahora, ir, onMusica }: { ahora: Date; ir: (a: string) => void; onMusica: (m: { nombre: string; src: string }) => void }) {
  const [semana, setSemana] = useState<string | null>(null);
  const { datos, error, recargar } = useDatos<DatosInicio>(`/api/inicio${semana ? `?semana=${semana}` : ''}`, 60_000);
  const { datos: clima } = useDatos<{ clima: Clima | null }>('/api/clima', 15 * 60_000);
  const { datos: google } = useDatos<EstadoGoogle>('/api/google', 5 * 60_000);
  const conGoogle = !!(google?.conectado && google.calendario);
  const [ventana, setVentana] = useState<Ventana>(null);

  if (!datos) return <div className="cargando">{error ? `No se pudo cargar: ${error}` : 'Cargando…'}</div>;

  const personas = new Map(datos.personas.map((p) => [p.id, p]));
  const cerrar = () => setVentana(null);
  const listo = () => {
    setVentana(null);
    recargar();
  };

  const tocarTarea = async (t: TareaDelDia) => {
    try {
      if (t.hecha) {
        await api.del(`/api/tareas/${t.id}/hecha?dia=${datos.hoy}`);
      } else if (t.asignado) {
        await api.post(`/api/tareas/${t.id}/hecha`, { dia: datos.hoy, persona: t.asignado });
        aviso(`+${cantidadMoneda(t.estrellitas, datos.moneda)} para ${personas.get(t.asignado)?.nombre ?? ''}`);
      } else {
        setVentana({ quien: t });
        return;
      }
      recargar();
    } catch (e) {
      aviso((e as Error).message);
    }
  };
  const marcarPor = async (t: TareaDelDia, persona: string) => {
    try {
      await api.post(`/api/tareas/${t.id}/hecha`, { dia: datos.hoy, persona });
      aviso(`+${cantidadMoneda(t.estrellitas, datos.moneda)} para ${personas.get(persona)?.nombre ?? ''}`);
      listo();
    } catch (e) {
      aviso((e as Error).message);
    }
  };

  return (
    <div className="inicio">
      <Ramita className="esquina-sup" />
      <Ramita className="esquina-inf" />
      <Encabezado datos={datos} ahora={ahora} clima={clima?.clima ?? null} onAjustes={() => ir('/pared/ajustes')} />
      <Semana datos={datos} personas={personas} onSemana={setSemana} onNuevo={() => setVentana('evento')}
        onEvento={(e) => setVentana({ evento: e })} onMes={() => ir('/pared/calendario')} google={google ?? null} />
      <aside className="columna">
        <TarjetaFoto datos={datos} />
        <TarjetaTareas datos={datos} personas={personas} onTocar={tocarTarea} onVer={() => ir('/pared/tareas')} />
        <div className="minis">
          <button className="tarjeta mini" onClick={() => ir('/pared/compras')}>
            <h3>Cena de hoy</h3>
            {(() => {
              const hoyC = datos.cenas.find((c) => c.dia === datos.hoy);
              const man = datos.cenas.find((c) => c.dia === sumar(datos.hoy, 1));
              return (
                <>
                  <div className="grande">{hoyC?.plato ?? 'Sin planear'}</div>
                  <div className="sub">{man ? `Mañana: ${man.plato}` : hoyC?.cocina ? `Cocina ${personas.get(hoyC.cocina)?.nombre ?? ''}` : 'Menú y compras ›'}</div>
                </>
              );
            })()}
          </button>
          <button className="tarjeta mini nota" onClick={() => setVentana('nota')}>
            <h3>Nota</h3>
            {datos.nota?.texto ? (
              <>
                <div className="grande">{datos.nota.texto}</div>
                <div className="sub">{datos.nota.autor ? `— ${personas.get(datos.nota.autor)?.nombre ?? ''}, ` : ''}{haceCuanto(datos.nota.creada, ahora)}</div>
              </>
            ) : (
              <>
                <div className="grande">Pizarra libre</div>
                <div className="sub">Tocá para escribir</div>
              </>
            )}
          </button>
          <div className="tarjeta mini proximamente">
            <h3>Inglés del día</h3>
            <div className="grande">Muy pronto</div>
            <div className="sub">Frases y palabras para repasar</div>
          </div>
          <button className="tarjeta mini musica" onClick={() => setVentana('musica')}>
            <span className="play" aria-hidden="true">▶</span>
            <span className="meta">
              <h3>Música</h3>
              <span className="grande">{datos.musica[0]?.nombre ?? 'Elegí una playlist'}</span>
              <span className="sub">Suena en este equipo</span>
            </span>
          </button>
        </div>
      </aside>

      {ventana === 'evento' && <FormEvento personas={datos.personas} dia={datos.hoy} google={conGoogle} onCerrar={cerrar} onListo={listo} />}
      {ventana && typeof ventana === 'object' && 'evento' in ventana && (
        <FormEvento personas={datos.personas} dia={datos.hoy} evento={ventana.evento} google={conGoogle} onCerrar={cerrar} onListo={listo} />
      )}
      {ventana === 'cena' && <EditarCena personas={datos.personas} hoy={datos.hoy} cenas={datos.cenas} onCerrar={cerrar} onListo={listo} />}
      {ventana === 'nota' && <EscribirNota personas={datos.personas} onCerrar={cerrar} onListo={listo} />}
      {ventana === 'musica' && <ElegirMusica musica={datos.musica} onCerrar={cerrar} onElegir={(m) => { cerrar(); onMusica(m); }} />}
      {ventana && typeof ventana === 'object' && 'quien' in ventana && (
        <ElegirPersona personas={datos.personas} titulo={`¿Quién hizo “${ventana.quien.nombre}”?`} onCerrar={cerrar} onElegir={(p) => marcarPor(ventana.quien, p)} />
      )}
    </div>
  );
}

function Encabezado({ datos, ahora, clima, onAjustes }: { datos: DatosInicio; ahora: Date; clima: Clima | null; onAjustes: () => void }) {
  return (
    <header className="encabezado">
      <div className="reloj">
        <div className="hora">{hora(ahora)}</div>
        <div className="fecha">{fechaLarga(datos.hoy)}<small>Semana {semanaISO(datos.hoy)}</small></div>
      </div>
      {clima && (
        <div className="clima" title={`Sensación ${clima.sensacion}°`}>
          <IconoClima icono={clima.icono} />
          <div className="t">{clima.temperatura}°</div>
          <div className="d">{clima.texto}<br />máx {clima.maxima}° · mín {clima.minima}°{clima.lluvia >= 30 ? ` · 💧${clima.lluvia}%` : ''}</div>
        </div>
      )}
      <div className="espacio" />
      <div className="casa">{datos.casa}<small>{clima?.lugar ?? ''}</small></div>
      <div className="personas">
        {datos.personas.map((p) => <Avatar key={p.id} nombre={p.nombre} color={p.color} />)}
      </div>
      <button className="btn redondo boton-ajustes" aria-label="Ajustes" onClick={onAjustes}>⚙</button>
    </header>
  );
}

function Semana({ datos, personas, onSemana, onNuevo, onEvento, onMes, google }: {
  datos: DatosInicio; personas: Map<string, Persona>; onSemana: (s: string | null) => void; onNuevo: () => void;
  onEvento: (e: Evento) => void; onMes: () => void; google: EstadoGoogle | null;
}) {
  const dias = Array.from({ length: 7 }, (_, i) => sumar(datos.semana.desde, i));
  const mes = nombreMes(aFecha(sumar(datos.semana.desde, 3)).getMonth());
  const vacia = datos.semana.eventos.length === 0;
  return (
    <section className="tarjeta calendario" aria-label="Calendario de la semana">
      <div className="cal-barra">
        <button className="btn redondo" aria-label="Semana anterior" onClick={() => onSemana(sumar(datos.semana.desde, -7))}>‹</button>
        <h2>{mes[0]!.toUpperCase() + mes.slice(1)} <span>{rangoSemana(datos.semana.desde, datos.semana.hasta)}</span></h2>
        <button className="btn redondo" aria-label="Semana siguiente" onClick={() => onSemana(sumar(datos.semana.desde, 7))}>›</button>
        {datos.hoy < datos.semana.desde || datos.hoy > datos.semana.hasta ? (
          <button className="btn suave" onClick={() => onSemana(null)}>Hoy</button>
        ) : null}
        <div className="espacio" />
        {google?.error && <span className="sello alerta" title={google.error}>Google: revisar ajustes</span>}
        <div className="seg" role="group" aria-label="Vista">
          <button aria-pressed="true">Semana</button>
          <button onClick={onMes}>Mes</button>
        </div>
        <button className="btn primario" onClick={onNuevo}><span className="mas">+</span> Evento</button>
      </div>
      <div className="semana">
        {dias.map((d) => {
          const evs = datos.semana.eventos.filter((e) => ocupa(e, d));
          return (
            <div key={d} className={`dia${d === datos.hoy ? ' hoy' : ''}${d < datos.hoy ? ' pasado' : ''}`}>
              <div className="dia-cab"><span className="dn">{diaCorto(d)}</span><span className="num">{numeroDia(d)}</span></div>
              {evs.map((e) => {
                const p = personas.get(e.quien);
                return (
                  <button key={e.id + e.dia} className={`ev p-${p?.color ?? 'todos'} tipo-${e.tipo}${e.hora ? '' : ' todo-el-dia'}`} onClick={() => onEvento(e)}>
                    <span className="tm"><i />{etiquetaHora(e, d)}</span>
                    <span className="ti">{e.tipo === 'cumple' ? '🎂 ' : e.tipo === 'viaje' ? '✈️ ' : ''}{e.titulo}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
        {vacia && (
          <div className="semana-vacia">
            <Ramita />
            <div>Semana tranquila<span>Tocá “+ Evento” para agregar algo</span></div>
          </div>
        )}
      </div>
    </section>
  );
}

function TarjetaFoto({ datos }: { datos: DatosInicio }) {
  return (
    <div className="tarjeta foto">
      <div className="img sin-foto">
        <Ramita />
        <div className="cap"><small>Fotos del álbum</small>Muy pronto</div>
      </div>
      <div className="cuentas">
        {datos.cuentas.length === 0 && <div className="cuenta vacia">Sin fechas especiales cerca</div>}
        {datos.cuentas.slice(0, 3).map((c) => (
          <div key={c.titulo + c.dia} className={`cuenta tipo-${c.tipo}`}>
            <b>{faltanTexto(c.faltan)}</b>
            <span>{c.faltan > 1 ? 'días · ' : ''}{c.titulo}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function TarjetaTareas({ datos, personas, onTocar, onVer }: {
  datos: DatosInicio; personas: Map<string, Persona>; onTocar: (t: TareaDelDia) => void; onVer: () => void;
}) {
  const faltan = datos.tareas.filter((t) => !t.hecha).length;
  const pendientes = datos.tareas.filter((t) => !t.hecha);
  const MAX = 3;
  return (
    <div className="tarjeta tareas">
      <h3>Tareas de hoy <button className="enlace" onClick={onVer}>{faltan ? `faltan ${faltan} ›` : '¡todo listo! ›'}</button></h3>
      <div className="saldos">
        {datos.personas.map((p) => (
          <div key={p.id} className={`saldo p-${p.color}`}>
            <Avatar nombre={p.nombre} color={p.color} className="chico" />
            <div><div className="n">{p.nombre}</div><div className="s"><Estrella />{cantidadMoneda(p.saldo, datos.moneda)}</div></div>
          </div>
        ))}
      </div>
      {datos.tareas.length === 0 ? (
        <div className="todo-hecho"><Ramita /><div>No hay tareas para hoy</div></div>
      ) : faltan === 0 ? (
        <div className="todo-hecho"><Ramita /><div>¡Todo hecho por hoy!</div></div>
      ) : (
        <div className="lista-tareas">
          {pendientes.slice(0, MAX).map((t) => {
            const quien = t.hecha ? personas.get(t.hecha.persona) : t.asignado ? personas.get(t.asignado) : null;
            return (
              <button key={t.id} className={`tarea${t.hecha ? ' hecha' : ''}`} onClick={() => onTocar(t)} aria-pressed={!!t.hecha}>
                <span className="chk">{t.hecha ? '✓' : ''}</span>
                <span className="nm">{t.icono} {t.nombre}</span>
                <span className="por">{quien?.nombre ?? 'Cualquiera'}</span>
                <span className="pts"><Estrella />{t.estrellitas}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function etiquetaHora(e: Evento, d: string): string {
  if (e.dia_fin && e.dia !== d) return e.dia_fin === d ? 'Último día' : 'Sigue';
  if (e.hora) return `${e.hora}${e.hora_fin ? `–${e.hora_fin}` : ''}`;
  return e.tipo === 'feriado' ? 'Feriado' : 'Todo el día';
}
