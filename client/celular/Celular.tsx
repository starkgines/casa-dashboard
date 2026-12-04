import { useEffect, useState } from 'react';
import {
  api, ocupa, type Cena, type Clima, type DiaTareas, type EstadoGoogle, type Evento, type Inicio as DatosInicio,
  type Persona, type Premios as DatosPremios, type TareaDelDia,
} from '../api.ts';
import { Avatar, Estrella, IconoClima, Ramita, aviso, useDatos } from '../comun.tsx';
import { MOMENTO_TEXTO, cantidadMoneda, diaCorto, fechaLarga, haceCuanto, numeroDia, sumar } from '../fmt.ts';
import { ListaCompras, MenuSemana, pasarALista, useCompras } from '../compartido/compras.tsx';
import { FormEvento } from '../pared/evento.tsx';
import { NuevaTarea } from '../pared/Tareas.tsx';
import { EditarCena, ElegirPersona } from '../pared/ventanas.tsx';
import { etiquetaHora } from '../pared/Inicio.tsx';

type Pestana = 'inicio' | 'calendario' | 'tareas' | 'compras' | 'premios';
const PESTANAS: [Pestana, string, string][] = [
  ['inicio', '🏠', 'Inicio'], ['calendario', '📅', 'Calendario'], ['tareas', '✅', 'Tareas'], ['compras', '🛒', 'Compras'], ['premios', '⭐', 'Premios'],
];
const CLAVE_PERSONA = 'casa-persona';

function useTemaSistema() {
  useEffect(() => {
    const forzado = new URLSearchParams(location.search).get('tema');
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const aplicar = () => {
      document.documentElement.dataset.tema = forzado === 'dia' || forzado === 'noche' ? forzado : mq.matches ? 'noche' : 'dia';
    };
    aplicar();
    mq.addEventListener('change', aplicar);
    return () => mq.removeEventListener('change', aplicar);
  }, []);
}

export function Celular({ ruta, ir, moneda }: { ruta: string; ir: (a: string) => void; moneda: string }) {
  useTemaSistema();
  const { datos, recargar } = useDatos<DatosInicio>('/api/inicio', 60_000);
  const [yo, setYo] = useState<string | null>(() => localStorage.getItem(CLAVE_PERSONA));
  const [cambiar, setCambiar] = useState(false);
  const pestana = (PESTANAS.find(([p]) => ruta.startsWith(`/celular/${p}`))?.[0] ?? 'inicio') as Pestana;

  if (!datos) return <div className="cel"><div className="cargando">Cargando…</div></div>;
  const persona = datos.personas.find((p) => p.id === yo);
  if (!persona || cambiar) {
    return (
      <div className="cel">
        <div className="bienvenida">
          <Ramita />
          <h1>{datos.casa}</h1>
          <p>¿Quién sos?</p>
          <div className="elegir-persona">
            {datos.personas.map((p) => (
              <button key={p.id} className="boton-persona" onClick={() => { localStorage.setItem(CLAVE_PERSONA, p.id); setYo(p.id); setCambiar(false); }}>
                <Avatar nombre={p.nombre} color={p.color} className="grande" />{p.nombre}
              </button>
            ))}
          </div>
          <p className="pista">Se recuerda en este celular. Se cambia tocando tu inicial arriba.</p>
        </div>
      </div>
    );
  }

  const props = { datos, yo: persona, moneda, recargarInicio: recargar };
  return (
    <div className="cel">
      <header className="cel-cab">
        <h1>{PESTANAS.find(([p]) => p === pestana)![2] === 'Inicio' ? `Hola, ${persona.nombre}` : PESTANAS.find(([p]) => p === pestana)![2]}
          <small>{fechaLarga(datos.hoy)}</small></h1>
        <button aria-label="Cambiar de persona" onClick={() => setCambiar(true)}><Avatar nombre={persona.nombre} color={persona.color} className="chico" /></button>
      </header>
      <main className="cel-cuerpo">
        {pestana === 'inicio' && <InicioCel {...props} ir={ir} />}
        {pestana === 'calendario' && <AgendaCel {...props} />}
        {pestana === 'tareas' && <TareasCel {...props} />}
        {pestana === 'compras' && <ComprasCel {...props} />}
        {pestana === 'premios' && <PremiosCel {...props} />}
      </main>
      <nav className="barra-pestanas">
        {PESTANAS.map(([p, ic, txt]) => (
          <button key={p} aria-current={p === pestana ? 'page' : undefined} onClick={() => ir(p === 'inicio' ? '/celular' : `/celular/${p}`)}>
            <span>{ic}</span>{txt}
          </button>
        ))}
      </nav>
    </div>
  );
}

type Props = { datos: DatosInicio; yo: Persona; moneda: string; recargarInicio: () => void };

async function tocarTarea(t: TareaDelDia, dia: string, yo: Persona, moneda: string, listo: () => void) {
  try {
    if (t.hecha) await api.del(`/api/tareas/${t.id}/hecha?dia=${dia}`);
    else {
      const quien = t.asignado ?? yo.id;
      await api.post(`/api/tareas/${t.id}/hecha`, { dia, persona: quien });
      aviso(`+${cantidadMoneda(t.estrellitas, moneda)}${quien === yo.id ? '' : ' para el otro'}`);
    }
    listo();
  } catch (e) {
    aviso((e as Error).message);
  }
}

function FilaCel({ t, onTocar, sub }: { t: TareaDelDia; onTocar: () => void; sub?: string }) {
  return (
    <button className={`fila-tarea${t.hecha ? ' hecha' : ''}${t.modo === 'ambos' ? ' compartida' : ''}`} onClick={onTocar} aria-pressed={!!t.hecha}>
      <span className="chk">{t.hecha ? '✓' : ''}</span>
      <span className="ic">{t.icono}</span>
      <span className="tx"><b>{t.nombre}</b>{sub && <span>{sub}</span>}</span>
      <span className="pts"><Estrella />{t.estrellitas}</span>
    </button>
  );
}

// ── Inicio ──────────────────────────────────────────────────────────────────

function InicioCel({ datos, yo, moneda, recargarInicio, ir }: Props & { ir: (a: string) => void }) {
  const { datos: clima } = useDatos<{ clima: Clima | null }>('/api/clima', 15 * 60_000);
  const mias = datos.tareas.filter((t) => t.asignado === yo.id || t.modo === 'ambos');
  const faltan = mias.filter((t) => !t.hecha);
  const hoyEv = datos.semana.eventos.filter((e) => ocupa(e, datos.hoy));
  const cena = datos.cenas.find((c) => c.dia === datos.hoy);
  const c = clima?.clima;
  return (
    <div className="pila">
      <div className="tarjeta resumen-cel">
        {c && <div className="clima-cel"><IconoClima icono={c.icono} /><b>{c.temperatura}°</b><span>{c.texto}<br />máx {c.maxima}° · mín {c.minima}°</span></div>}
        <div className="saldo-cel"><Estrella /><b>{yo.saldo}</b><span>{moneda}{yo.racha ? ` · 🔥 ${yo.racha}` : ''}</span></div>
      </div>
      <section className="tarjeta bloque-cel">
        <h2>Hoy en el calendario</h2>
        {hoyEv.length === 0 ? <p className="pista">Nada agendado.</p> : hoyEv.map((e) => (
          <div key={e.id} className={`aev p-${datos.personas.find((p) => p.id === e.quien)?.color ?? 'todos'} tipo-${e.tipo}`}>
            <span className="tm">{etiquetaHora(e, datos.hoy)}</span><span><b>{e.titulo}</b></span>
          </div>
        ))}
      </section>
      <section className="tarjeta bloque-cel">
        <h2>Mis tareas <button className="enlace" onClick={() => ir('/celular/tareas')}>{faltan.length ? `faltan ${faltan.length} ›` : 'ver ›'}</button></h2>
        {faltan.length === 0 ? <p className="pista">{mias.length ? '¡Todo hecho por hoy!' : 'No tenés tareas hoy.'}</p>
          : faltan.slice(0, 3).map((t) => <FilaCel key={t.id} t={t} onTocar={() => tocarTarea(t, datos.hoy, yo, moneda, recargarInicio)} />)}
      </section>
      <section className="tarjeta bloque-cel" onClick={() => ir('/celular/compras')}>
        <h2>Cena de hoy</h2>
        <p className="texto-grande">{cena?.plato ?? 'Sin planear'}</p>
      </section>
      {datos.nota?.texto && (
        <section className="tarjeta bloque-cel nota-cel">
          <h2>Nota</h2>
          <p className="texto-grande">{datos.nota.texto}</p>
          <p className="pista">{haceCuanto(datos.nota.creada)}</p>
        </section>
      )}
    </div>
  );
}

// ── Calendario ──────────────────────────────────────────────────────────────

function AgendaCel({ datos }: Props) {
  const hasta = sumar(datos.hoy, 20);
  const { datos: evs, recargar } = useDatos<{ eventos: Evento[] }>(`/api/eventos?desde=${datos.hoy}&hasta=${hasta}`, 5 * 60_000);
  const { datos: google } = useDatos<EstadoGoogle>('/api/google', 10 * 60_000);
  const [ventana, setVentana] = useState<null | 'nuevo' | Evento>(null);
  const eventos = evs?.eventos ?? [];
  const dias = Array.from({ length: 21 }, (_, i) => sumar(datos.hoy, i));
  const color = (id: string) => datos.personas.find((p) => p.id === id)?.color ?? 'todos';
  return (
    <div className="pila">
      <div className="tira-cel">
        {dias.slice(0, 7).map((d) => (
          <div key={d} className={d === datos.hoy ? 'hoy' : ''}><small>{diaCorto(d)}</small>{numeroDia(d)}{eventos.some((e) => ocupa(e, d)) && <i />}</div>
        ))}
      </div>
      {dias.map((d) => {
        const del = eventos.filter((e) => ocupa(e, d));
        if (!del.length) return null;
        return (
          <section key={d} className="dia-cel">
            <h3 className={d === datos.hoy ? 'hoy' : ''}>{d === datos.hoy ? 'Hoy · ' : d === sumar(datos.hoy, 1) ? 'Mañana · ' : ''}{fechaLarga(d)}</h3>
            {del.map((e) => (
              <button key={e.id} className={`aev p-${color(e.quien)} tipo-${e.tipo}`} onClick={() => setVentana(e)}>
                <span className="tm">{etiquetaHora(e, d)}</span>
                <span><b>{e.tipo === 'cumple' ? '🎂 ' : e.tipo === 'viaje' ? '✈️ ' : ''}{e.titulo}</b>
                  <span>{datos.personas.find((p) => p.id === e.quien)?.nombre ?? 'Todos'}</span></span>
              </button>
            ))}
          </section>
        );
      })}
      {eventos.length === 0 && <div className="todo-hecho"><Ramita /><div>Tres semanas tranquilas</div></div>}
      <button className="fab" onClick={() => setVentana('nuevo')}>+ Evento</button>
      {ventana && (
        <FormEvento personas={datos.personas} dia={datos.hoy} evento={ventana === 'nuevo' ? undefined : ventana}
          google={!!(google?.conectado && google.calendario)} onCerrar={() => setVentana(null)} onListo={() => { setVentana(null); recargar(); }} />
      )}
    </div>
  );
}

// ── Tareas ──────────────────────────────────────────────────────────────────

function TareasCel({ yo, moneda, recargarInicio }: Props) {
  const { datos, recargar } = useDatos<DiaTareas>('/api/tareas/dia', 60_000);
  const [nueva, setNueva] = useState(false);
  const [elegir, setElegir] = useState<TareaDelDia | null>(null);
  if (!datos) return <div className="cargando">Cargando…</div>;
  const listo = () => { recargar(); recargarInicio(); };
  const mias = datos.tareas.filter((t) => t.asignado === yo.id);
  const ambos = datos.tareas.filter((t) => t.modo === 'ambos');
  const otros = datos.tareas.filter((t) => t.asignado && t.asignado !== yo.id);
  const yoAhora = datos.personas.find((p) => p.id === yo.id) ?? yo;
  const tocar = (t: TareaDelDia) => (t.modo === 'ambos' && !t.hecha && datos.personas.length > 1 ? setElegir(t) : tocarTarea(t, datos.dia, yo, moneda, listo));
  return (
    <div className="pila">
      <div className="tarjeta resumen-cel">
        <div className="saldo-cel"><Estrella /><b>{yoAhora.saldo}</b><span>{moneda}</span></div>
        <div className="saldo-cel"><b>🔥 {yoAhora.racha}</b><span>{yoAhora.racha === 1 ? 'día' : 'días'} de racha</span></div>
      </div>
      {(['manana', 'tarde', 'noche', 'cualquiera'] as const).map((m) => {
        const ts = mias.filter((t) => t.momento === m);
        return ts.length ? (
          <section key={m} className="grupo-cel">
            <h3>{MOMENTO_TEXTO[m]}</h3>
            {ts.map((t) => <FilaCel key={t.id} t={t} sub={t.turno ? '🔁 Hoy te toca' : undefined} onTocar={() => tocar(t)} />)}
          </section>
        ) : null;
      })}
      {mias.length === 0 && <p className="pista centrada">Hoy no tenés tareas propias.</p>}
      {ambos.length > 0 && (
        <section className="grupo-cel">
          <h3>Entre los dos</h3>
          {ambos.map((t) => <FilaCel key={t.id} t={t} sub={t.hecha ? `Hecha por ${datos.personas.find((p) => p.id === t.hecha!.persona)?.nombre}` : 'Cualquiera'} onTocar={() => tocar(t)} />)}
        </section>
      )}
      {otros.length > 0 && (
        <section className="grupo-cel">
          <h3>Lo de {datos.personas.filter((p) => p.id !== yo.id).map((p) => p.nombre).join(' y ')}</h3>
          {otros.map((t) => <FilaCel key={t.id} t={t} onTocar={() => tocar(t)} />)}
        </section>
      )}
      <button className="fab" onClick={() => setNueva(true)}>+ Tarea</button>
      {nueva && <NuevaTarea personas={datos.personas} moneda={moneda} onCerrar={() => setNueva(false)} onListo={() => { setNueva(false); listo(); }} />}
      {elegir && (
        <ElegirPersona personas={datos.personas} titulo={`¿Quién hizo “${elegir.nombre}”?`} onCerrar={() => setElegir(null)}
          onElegir={async (p) => {
            try {
              await api.post(`/api/tareas/${elegir.id}/hecha`, { dia: datos.dia, persona: p });
              aviso(`+${cantidadMoneda(elegir.estrellitas, moneda)}`);
            } catch (e) {
              aviso((e as Error).message);
            }
            setElegir(null);
            listo();
          }} />
      )}
    </div>
  );
}

// ── Compras ─────────────────────────────────────────────────────────────────

function ComprasCel({ datos: inicio }: Props) {
  const [vista, setVista] = useState<'lista' | 'menu'>('lista');
  const { datos, recargar, pendientes } = useCompras();
  const hoy = inicio.hoy;
  const { datos: menu, recargar: recargarMenu } = useDatos<{ cenas: Cena[] }>(`/api/cenas?desde=${hoy}&hasta=${sumar(hoy, 6)}`, 60_000);
  const [editar, setEditar] = useState<string | null>(null);
  return (
    <div className="pila">
      <div className="seg ancho" role="tablist">
        <button aria-pressed={vista === 'lista'} onClick={() => setVista('lista')}>Lista{pendientes ? ` (${pendientes})` : ''}</button>
        <button aria-pressed={vista === 'menu'} onClick={() => setVista('menu')}>Menú</button>
      </div>
      {vista === 'lista'
        ? <ListaCompras compras={datos?.compras ?? []} recargar={recargar} />
        : <MenuSemana hoy={hoy} cenas={menu?.cenas ?? []} personas={inicio.personas} onElegir={setEditar} onALaLista={(d) => pasarALista(d, recargar)} />}
      {editar && (
        <EditarCena personas={inicio.personas} hoy={hoy} dia={editar} cenas={menu?.cenas ?? []}
          onCerrar={() => setEditar(null)} onListo={() => { setEditar(null); recargarMenu(); recargar(); }} />
      )}
    </div>
  );
}

// ── Premios ─────────────────────────────────────────────────────────────────

function PremiosCel({ yo, moneda, recargarInicio }: Props) {
  const { datos, recargar } = useDatos<DatosPremios>('/api/premios', 60_000);
  if (!datos) return <div className="cargando">Cargando…</div>;
  const yoP = datos.personas.find((p) => p.id === yo.id);
  if (!yoP) return null;
  const disponible = yoP.saldo - yoP.reservado;
  const listo = () => { recargar(); recargarInicio(); };
  const nombre = (id: string) => datos.personas.find((p) => p.id === id)?.nombre ?? '';
  const paraMi = datos.pendientes.filter((c) => c.persona !== yo.id);
  const mios = datos.pendientes.filter((c) => c.persona === yo.id);
  return (
    <div className="pila">
      <div className="tarjeta resumen-cel">
        <div className="saldo-cel"><Estrella /><b>{disponible}</b><span>{moneda} disponibles</span></div>
      </div>
      {paraMi.length > 0 && (
        <section className="tarjeta bloque-cel">
          <h2>Te piden aprobar</h2>
          {paraMi.map((c) => (
            <div key={c.id} className="pendiente">
              <span>{c.icono}</span>
              <div className="tx"><b>{nombre(c.persona)}</b> quiere <b>{c.nombre}</b></div>
              <button className="btn suave chico" onClick={() => api.post(`/api/canjes/${c.id}`, { por: yo.id, aprobar: false }).then(() => aviso('Rechazado')).catch((e) => aviso(e.message)).finally(listo)}>No</button>
              <button className="btn primario chico" onClick={() => api.post(`/api/canjes/${c.id}`, { por: yo.id, aprobar: true }).then(() => aviso('¡Aprobado!')).catch((e) => aviso(e.message)).finally(listo)}>Sí</button>
            </div>
          ))}
        </section>
      )}
      {mios.length > 0 && <p className="pista centrada">Esperando aprobación: {mios.map((c) => c.nombre).join(', ')}</p>}
      <div className="premios-cel">
        {datos.premios.map((pr) => {
          const ok = disponible >= pr.costo;
          return (
            <div key={pr.id} className={`tarjeta premio-cel${ok ? '' : ' bloqueado'}`}>
              <span className="ic">{pr.icono}</span>
              <b>{pr.nombre}</b>
              <span className="costo"><Estrella />{pr.costo}</span>
              <button className={`btn chico ${ok ? 'primario' : 'suave'}`} disabled={!ok}
                onClick={() => api.post(`/api/premios/${pr.id}/canje`, { persona: yo.id }).then(() => aviso('Pedido. Lo tiene que aprobar el otro.')).catch((e) => aviso(e.message)).finally(listo)}>
                {ok ? 'Canjear' : `Faltan ${pr.costo - disponible}`}
              </button>
            </div>
          );
        })}
      </div>
      <section className="tarjeta bloque-cel">
        <h2>Mis movimientos</h2>
        {yoP.movimientos.length === 0 && <p className="pista">Todavía nada.</p>}
        {yoP.movimientos.slice(0, 10).map((m, i) => (
          <div key={i} className="mov">
            <div className="tx">{m.motivo}<small>{haceCuanto(m.cuando)}</small></div>
            <span className={m.cantidad > 0 ? 'mas' : 'menos'}>{m.cantidad > 0 ? `+${m.cantidad}` : `−${-m.cantidad}`}</span>
          </div>
        ))}
      </section>
    </div>
  );
}

export const esCelular = () => matchMedia('(max-width: 820px)').matches;
