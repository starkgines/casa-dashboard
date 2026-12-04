import { useEffect, useState } from 'react';
import { api, type EstadoGoogle } from '../api.ts';
import { aviso, useDatos } from '../comun.tsx';
import { haceCuanto } from '../fmt.ts';

type Cal = { id: string; nombre: string; principal: boolean; color: string | null };

export function Ajustes({ ir }: { ir: (a: string) => void }) {
  const { datos: g, recargar } = useDatos<EstadoGoogle>('/api/google', 30_000);
  const [pegado, setPegado] = useState('');
  const [esperando, setEsperando] = useState(false);
  const [calendarios, setCalendarios] = useState<Cal[] | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get('google') === 'ok') aviso('¡Google conectado! Ahora elegí el calendario.');
    if (q.get('google') === 'error') aviso(q.get('msj') ?? 'No se pudo conectar');
  }, []);

  useEffect(() => {
    if (g?.conectado && !g.calendario && !calendarios) {
      api.get<{ calendarios: Cal[] }>('/api/google/calendarios').then((r) => setCalendarios(r.calendarios)).catch((e) => aviso(e.message));
    }
  }, [g, calendarios]);

  const accion = async (fn: () => Promise<unknown>, ok?: string) => {
    setOcupado(true);
    try {
      await fn();
      if (ok) aviso(ok);
      await recargar();
    } catch (e) {
      aviso((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const conectar = () =>
    accion(async () => {
      const { url } = await api.post<{ url: string }>('/api/google/conectar');
      window.open(url, '_blank', 'noopener');
      setEsperando(true);
    });
  const pegar = () =>
    accion(async () => {
      await api.post('/api/google/codigo', { url: pegado });
      setPegado('');
      setEsperando(false);
      setCalendarios(null);
    }, '¡Google conectado! Ahora elegí el calendario.');
  const elegir = (c: Cal) =>
    accion(async () => {
      const r = await api.post<{ eventos: number }>('/api/google/calendario', { id: c.id, nombre: c.nombre });
      aviso(`Listo: ${r.eventos} eventos de “${c.nombre}”`);
    });
  const cambiar = () =>
    accion(async () => {
      const r = await api.get<{ calendarios: Cal[] }>('/api/google/calendarios');
      setCalendarios(r.calendarios);
    });

  return (
    <div className="pagina">
      <div className="pagina-cab">
        <button className="btn redondo" aria-label="Volver" onClick={() => ir('/pared')}>‹</button>
        <h1>Ajustes</h1>
      </div>
      <div className="ajustes">
        <section className="tarjeta bloque">
          <h2 className="etiqueta">Google Calendar</h2>
          {!g ? <p className="pista">Cargando…</p> : !g.configurado ? (
            <div className="pasos">
              <p className="texto-grande">Falta configurar las credenciales de Google en esta máquina.</p>
              <p className="pista">Agregá <code>GOOGLE_CLIENT_ID</code> y <code>GOOGLE_CLIENT_SECRET</code> en el archivo <code>.env</code> y reiniciá el servidor. La guía está en <code>docs/GOOGLE.md</code>.</p>
            </div>
          ) : !g.conectado ? (
            <div className="pasos">
              {g.error && <p className="sello alerta">{g.error}</p>}
              <p className="texto-grande">Conectá el calendario familiar para ver y crear eventos desde acá.</p>
              <button className="btn primario" disabled={ocupado} onClick={conectar}>Conectar con Google</button>
              {esperando && (
                <div className="pegar">
                  <p className="pista">
                    Cuando Google termine te lleva a una página que empieza con <code>{g.redireccion}</code>.
                    Si estás en otra computadora esa página no abre: <b>copiá la dirección completa</b> de la barra y pegala acá.
                  </p>
                  <div className="fila-horas">
                    <input className="entrada" value={pegado} placeholder="http://127.0.0.1:7790/api/google/volver?…" onChange={(e) => setPegado(e.target.value)} />
                    <button className="btn primario" disabled={!pegado.trim() || ocupado} onClick={pegar}>Listo</button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="pasos">
              <p className="texto-grande">Conectado{g.cuenta ? ` como ${g.cuenta}` : ''}.</p>
              {g.error && <p className="sello alerta">{g.error}</p>}
              {g.calendario && !calendarios ? (
                <>
                  <p>Calendario: <b>{g.calendario.nombre}</b></p>
                  <p className="pista">{g.ultimaSincronizacion ? `Última sincronización ${haceCuanto(g.ultimaSincronizacion)}. Se actualiza cada 5 minutos.` : 'Todavía no sincronizó.'}</p>
                  <div className="chips">
                    <button className="btn suave" disabled={ocupado} onClick={() => accion(() => api.post('/api/google/sincronizar'), 'Sincronizado')}>Sincronizar ahora</button>
                    <button className="btn suave" disabled={ocupado} onClick={cambiar}>Cambiar calendario</button>
                    <button className="btn suave" disabled={ocupado} onClick={() => accion(() => api.post('/api/google/desconectar'), 'Google desconectado')}>Desconectar</button>
                  </div>
                </>
              ) : (
                <>
                  <p>¿Qué calendario usamos? Lo que creen desde el dashboard se guarda ahí.</p>
                  <div className="lista-calendarios">
                    {(calendarios ?? []).map((c) => (
                      <button key={c.id} className="fila-cal" disabled={ocupado} onClick={() => elegir(c)}>
                        <i style={{ background: c.color ?? undefined }} />{c.nombre}{c.principal ? ' (principal)' : ''}
                      </button>
                    ))}
                    {calendarios?.length === 0 && <p className="pista">No hay calendarios con permiso de escritura.</p>}
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
