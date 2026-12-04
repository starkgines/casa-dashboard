import { useState } from 'react';
import { api, type Premios as DatosPremios } from '../api.ts';
import { Avatar, Estrella, aviso, useDatos } from '../comun.tsx';
import { haceCuanto } from '../fmt.ts';

export function Premios({ ir, moneda }: { ir: (a: string) => void; moneda: string }) {
  const { datos, error, recargar } = useDatos<DatosPremios>('/api/premios', 60_000);
  const [elegida, setElegida] = useState<string | null>(null);
  if (!datos) return <div className="cargando">{error ?? 'Cargando…'}</div>;
  const yo = datos.personas.find((p) => p.id === elegida) ?? datos.personas[0];
  if (!yo) return <div className="cargando">No hay personas cargadas.</div>;
  const disponible = yo.saldo - yo.reservado;
  const nombreDe = (id: string) => datos.personas.find((p) => p.id === id)?.nombre ?? '';

  const canjear = async (id: string, nombre: string) => {
    try {
      await api.post(`/api/premios/${id}/canje`, { persona: yo.id });
      aviso(`Pedido: ${nombre}. Falta que lo apruebe la otra persona.`);
      recargar();
    } catch (e) {
      aviso((e as Error).message);
    }
  };
  const decidir = async (id: string, persona: string, aprobar: boolean) => {
    const por = datos.personas.find((p) => p.id !== persona)?.id;
    if (!por) return aviso('Hace falta otra persona para aprobar');
    try {
      await api.post(`/api/canjes/${id}`, { por, aprobar });
      aviso(aprobar ? '¡Aprobado! A disfrutar.' : 'Pedido rechazado');
      recargar();
    } catch (e) {
      aviso((e as Error).message);
    }
  };

  return (
    <div className="pagina">
      <div className="pagina-cab">
        <button className="btn redondo" aria-label="Volver" onClick={() => ir('/pared/tareas')}>‹</button>
        <h1>Premios<small>canjeá tus {moneda}</small></h1>
        <div className="espacio" />
        <div className="quien-barra">
          {datos.personas.map((p) => (
            <button key={p.id} className="quien" aria-pressed={p.id === yo.id} onClick={() => setElegida(p.id)}>
              <Avatar nombre={p.nombre} color={p.color} className="chico" />{p.nombre} · <Estrella />{p.saldo - p.reservado}
            </button>
          ))}
        </div>
      </div>
      <div className="premios-grid">
        <div className="premios">
          {datos.premios.map((pr) => {
            const ok = disponible >= pr.costo;
            return (
              <div key={pr.id} className={`tarjeta premio${ok ? '' : ' bloqueado'}`}>
                <div className="ic">{pr.icono}</div>
                <b>{pr.nombre}</b>
                {!ok && (
                  <>
                    <div className="barra"><i style={{ width: `${Math.max(0, Math.min(100, Math.round((disponible / pr.costo) * 100)))}%` }} /></div>
                    <div className="pista">Te faltan {pr.costo - disponible}</div>
                  </>
                )}
                <div className="costo"><Estrella />{pr.costo}</div>
                <button className={`btn ${ok ? 'primario' : 'suave'}`} disabled={!ok} onClick={() => canjear(pr.id, pr.nombre)}>{ok ? 'Canjear' : 'Todavía no'}</button>
              </div>
            );
          })}
        </div>
        <div className="tarjeta libro">
          <h2 className="etiqueta">Por aprobar</h2>
          {datos.pendientes.length === 0 && <p className="pista">Nada pendiente.</p>}
          {datos.pendientes.map((c) => (
            <div key={c.id} className="pendiente">
              <span>{c.icono}</span>
              <div className="tx"><b>{nombreDe(c.persona)}</b> quiere <b>{c.nombre}</b><small>{haceCuanto(c.pedido)}</small></div>
              <button className="btn suave chico" onClick={() => decidir(c.id, c.persona, false)}>No</button>
              <button className="btn primario chico" onClick={() => decidir(c.id, c.persona, true)}>Aprobar</button>
            </div>
          ))}
          <h2 className="etiqueta separado">Movimientos de {yo.nombre}</h2>
          {yo.movimientos.length === 0 && <p className="pista">Todavía no hay movimientos.</p>}
          {yo.movimientos.slice(0, 7).map((m, i) => (
            <div key={i} className="mov">
              <div className="tx">{m.motivo}<small>{haceCuanto(m.cuando)}</small></div>
              <span className={m.cantidad > 0 ? 'mas' : 'menos'}>{m.cantidad > 0 ? `+${m.cantidad}` : `−${-m.cantidad}`}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
