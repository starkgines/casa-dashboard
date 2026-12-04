import { useEffect, useState } from 'react';
import { api, type EstadoGoogle, type EstadoIcal } from '../api.ts';
import { aviso, useDatos } from '../comun.tsx';
import { haceCuanto } from '../fmt.ts';

type Cal = { id: string; nombre: string; principal: boolean; color: string | null };
type Accion = (fn: () => Promise<unknown>, ok?: string) => Promise<void>;

export function Ajustes({ ir }: { ir: (a: string) => void }) {
  const { datos: ic, recargar: recargarIcal } = useDatos<EstadoIcal>('/api/ical', 30_000);
  const { datos: g, recargar: recargarGoogle } = useDatos<EstadoGoogle>('/api/google', 30_000);
  const [ocupado, setOcupado] = useState(false);
  const [avanzado, setAvanzado] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get('google') === 'ok') aviso('¡Google conectado! Ahora elegí el calendario.');
    if (q.get('google') === 'error') aviso(q.get('msj') ?? 'No se pudo conectar');
    if (q.get('google')) setAvanzado(true);
  }, []);

  const accion: Accion = async (fn, ok) => {
    setOcupado(true);
    try {
      await fn();
      if (ok) aviso(ok);
    } catch (e) {
      aviso((e as Error).message);
    } finally {
      setOcupado(false);
      recargarIcal();
      recargarGoogle();
    }
  };

  const oauthActivo = !!(g?.conectado && g.calendario);

  return (
    <div className="pagina">
      <div className="pagina-cab">
        <button className="btn redondo" aria-label="Volver" onClick={() => ir('/pared')}>‹</button>
        <h1>Ajustes</h1>
      </div>
      <div className="ajustes">
        <section className="tarjeta bloque">
          <h2 className="etiqueta">Calendario de Google</h2>
          {!ic ? <p className="pista">Cargando…</p> : ic.conectado ? (
            <div className="pasos">
              <p className="texto-grande">Mostrando “{ic.nombre ?? 'Calendario'}” <span className="pista">({ic.direccion})</span></p>
              {ic.error && <p className="sello alerta">{ic.error}</p>}
              <p className="pista">
                {ic.ultimaSincronizacion ? `Última actualización ${haceCuanto(ic.ultimaSincronizacion)}. Se actualiza cada 5 minutos.` : 'Todavía no se actualizó.'}
                {' '}Es de solo lectura: lo que se crea acá queda solo en el dashboard.
              </p>
              <div className="chips">
                <button className="btn suave" disabled={ocupado} onClick={() => accion(() => api.post('/api/ical/sincronizar'), 'Actualizado')}>Actualizar ahora</button>
                <button className="btn suave" disabled={ocupado} onClick={() => accion(() => api.post('/api/ical/desconectar'), 'Calendario quitado')}>Quitar</button>
              </div>
            </div>
          ) : (
            <ConectarIcal ocupado={ocupado} onConectar={(url) => accion(async () => {
              const r = await api.post<{ nombre: string | null; eventos: number }>('/api/ical', { url });
              aviso(`¡Listo! ${r.eventos} eventos de “${r.nombre ?? 'tu calendario'}”`);
            })} />
          )}
        </section>

        {g?.configurado && (
          <section className="tarjeta bloque">
            <button className="plegable" aria-expanded={avanzado} onClick={() => setAvanzado(!avanzado)}>
              <span className="etiqueta">Conexión completa con Google (avanzado)</span><span>{avanzado ? '▴' : '▾'}</span>
            </button>
            {avanzado && <ConexionOAuth g={g} ocupado={ocupado} accion={accion} />}
            {!avanzado && oauthActivo && <p className="pista">Activa: lo que se crea acá se guarda en Google.</p>}
          </section>
        )}
      </div>
    </div>
  );
}

function ConectarIcal({ ocupado, onConectar }: { ocupado: boolean; onConectar: (url: string) => void }) {
  const [url, setUrl] = useState('');
  return (
    <div className="pasos">
      <p className="texto-grande">Mostrá el calendario familiar de Google en la pantalla.</p>
      <ol className="lista-pasos">
        <li>En la computadora, abrí <b>calendar.google.com</b> → ⚙ <b>Configuración</b>.</li>
        <li>A la izquierda, en <b>Configuración de mis calendarios</b>, tocá el calendario familiar.</li>
        <li>Bajá hasta <b>Integrar el calendario</b> y copiá la <b>Dirección secreta en formato iCal</b>.</li>
        <li>Pegala acá abajo.</li>
      </ol>
      <div className="fila-horas ancho-total">
        <input className="entrada" value={url} placeholder="https://calendar.google.com/calendar/ical/…/private-…/basic.ics" onChange={(e) => setUrl(e.target.value)} />
        <button className="btn primario" disabled={!url.trim() || ocupado} onClick={() => onConectar(url)}>Conectar</button>
      </div>
      <p className="pista">La dirección es secreta: queda guardada solo en esta máquina. Si alguna vez la compartís por error, en Google podés tocar “Restablecer”.</p>
    </div>
  );
}

function ConexionOAuth({ g, ocupado, accion }: { g: EstadoGoogle; ocupado: boolean; accion: Accion }) {
  const [pegado, setPegado] = useState('');
  const [esperando, setEsperando] = useState(false);
  const [calendarios, setCalendarios] = useState<Cal[] | null>(null);

  useEffect(() => {
    if (g.conectado && !g.calendario && !calendarios) {
      api.get<{ calendarios: Cal[] }>('/api/google/calendarios').then((r) => setCalendarios(r.calendarios)).catch((e) => aviso(e.message));
    }
  }, [g, calendarios]);

  if (!g.conectado) {
    return (
      <div className="pasos">
        {g.error && <p className="sello alerta">{g.error}</p>}
        <p className="pista">Permite crear y editar eventos de Google desde acá. Con la app de Google Cloud en modo prueba el permiso vence cada 7 días. Ver docs/GOOGLE.md.</p>
        <button className="btn suave" disabled={ocupado} onClick={() => accion(async () => {
          const { url } = await api.post<{ url: string }>('/api/google/conectar');
          window.open(url, '_blank', 'noopener');
          setEsperando(true);
        })}>Conectar con Google</button>
        {esperando && (
          <div className="pegar">
            <p className="pista">Al terminar, si la página <code>{g.redireccion}</code> no abre, copiá la dirección completa y pegala acá.</p>
            <div className="fila-horas">
              <input className="entrada" value={pegado} placeholder="http://127.0.0.1:7790/api/google/volver?…" onChange={(e) => setPegado(e.target.value)} />
              <button className="btn primario" disabled={!pegado.trim() || ocupado} onClick={() => accion(async () => {
                await api.post('/api/google/codigo', { url: pegado });
                setPegado('');
                setEsperando(false);
                setCalendarios(null);
              }, '¡Google conectado! Ahora elegí el calendario.')}>Listo</button>
            </div>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="pasos">
      <p>Conectado{g.cuenta ? ` como ${g.cuenta}` : ''}.</p>
      {g.error && <p className="sello alerta">{g.error}</p>}
      {g.calendario && !calendarios ? (
        <>
          <p>Calendario: <b>{g.calendario.nombre}</b> · {g.ultimaSincronizacion ? `sincronizado ${haceCuanto(g.ultimaSincronizacion)}` : 'sin sincronizar'}</p>
          <div className="chips">
            <button className="btn suave" disabled={ocupado} onClick={() => accion(() => api.post('/api/google/sincronizar'), 'Sincronizado')}>Sincronizar</button>
            <button className="btn suave" disabled={ocupado} onClick={() => accion(async () => setCalendarios((await api.get<{ calendarios: Cal[] }>('/api/google/calendarios')).calendarios))}>Cambiar calendario</button>
            <button className="btn suave" disabled={ocupado} onClick={() => accion(() => api.post('/api/google/desconectar'), 'Google desconectado')}>Desconectar</button>
          </div>
        </>
      ) : (
        <div className="lista-calendarios">
          {(calendarios ?? []).map((c) => (
            <button key={c.id} className="fila-cal" disabled={ocupado} onClick={() => accion(async () => {
              const r = await api.post<{ eventos: number }>('/api/google/calendario', { id: c.id, nombre: c.nombre });
              setCalendarios(null);
              aviso(`Listo: ${r.eventos} eventos de “${c.nombre}”`);
            })}>
              <i style={{ background: c.color ?? undefined }} />{c.nombre}{c.principal ? ' (principal)' : ''}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
