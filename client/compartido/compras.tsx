import { useState } from 'react';
import { api, type Cena, type Compra, type Persona } from '../api.ts';
import { Ramita, aviso, useDatos } from '../comun.tsx';
import { diaCorto, numeroDia, sumar } from '../fmt.ts';

const ORDEN = ['Verdulería', 'Carnicería', 'Almacén', 'Lácteos', 'Panadería', 'Bebé', 'Limpieza', 'Farmacia', 'Otros'];

export function useCompras() {
  const r = useDatos<{ compras: Compra[] }>('/api/compras', 30_000);
  const pendientes = (r.datos?.compras ?? []).filter((c) => !c.comprado).length;
  return { ...r, pendientes };
}

/** Lista de compras agrupada por sección, con alta rápida. */
export function ListaCompras({ compras, recargar, columnas = 1 }: { compras: Compra[]; recargar: () => void; columnas?: number }) {
  const [texto, setTexto] = useState('');
  const [cantidad, setCantidad] = useState('');
  const agregar = async () => {
    if (!texto.trim()) return;
    try {
      await api.post('/api/compras', { nombre: texto, cantidad });
      setTexto('');
      setCantidad('');
      recargar();
    } catch (e) {
      aviso((e as Error).message);
    }
  };
  const alternar = async (c: Compra) => {
    try {
      await api.patch(`/api/compras/${c.id}`, { comprado: !c.comprado });
      recargar();
    } catch (e) {
      aviso((e as Error).message);
    }
  };
  const borrar = async (c: Compra) => {
    await api.del(`/api/compras/${c.id}`).catch((e) => aviso(e.message));
    recargar();
  };
  const limpiar = async () => {
    const r = await api.post<{ borrados: number }>('/api/compras/limpiar').catch((e) => (aviso(e.message), null));
    if (r) aviso(`${r.borrados} quitados de la lista`);
    recargar();
  };
  const secciones = ORDEN.map((s) => [s, compras.filter((c) => c.seccion === s)] as const).filter(([, l]) => l.length);
  const comprados = compras.filter((c) => c.comprado).length;

  return (
    <div className="lista-compras">
      <form className="fila-agregar" onSubmit={(e) => { e.preventDefault(); agregar(); }}>
        <input className="entrada" value={texto} maxLength={80} placeholder="Agregar algo a la lista…" onChange={(e) => setTexto(e.target.value)} enterKeyHint="done" />
        <input className="entrada cantidad" value={cantidad} maxLength={30} placeholder="Cant." onChange={(e) => setCantidad(e.target.value)} aria-label="Cantidad" />
        <button className="btn primario" type="submit" disabled={!texto.trim()}>Agregar</button>
      </form>
      {compras.length === 0 ? (
        <div className="todo-hecho"><Ramita /><div>La lista está vacía</div></div>
      ) : (
        <div className="secciones" style={{ columnCount: columnas }}>
          {secciones.map(([s, l]) => (
            <div key={s} className="seccion">
              <h3>{s}</h3>
              {l.map((c) => (
                <div key={c.id} className={`item${c.comprado ? ' comprado' : ''}`}>
                  <button className="item-toque" onClick={() => alternar(c)} aria-pressed={!!c.comprado}>
                    <span className="caja">{c.comprado ? '✓' : ''}</span>
                    <span className="nm">{c.nombre}</span>
                    {c.cantidad && <small>{c.cantidad}</small>}
                  </button>
                  <button className="quitar" aria-label={`Quitar ${c.nombre}`} onClick={() => borrar(c)}>×</button>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {comprados > 0 && <button className="enlace limpiar" onClick={limpiar}>Quitar {comprados} {comprados === 1 ? 'comprado' : 'comprados'}</button>}
    </div>
  );
}

/** Menú de los próximos 7 días. */
export function MenuSemana({ hoy, cenas, personas, onElegir, onALaLista }: {
  hoy: string; cenas: Cena[]; personas: Persona[]; onElegir: (dia: string) => void; onALaLista: (dia: string) => void;
}) {
  const nombre = (id: string | null) => personas.find((p) => p.id === id)?.nombre;
  return (
    <div className="menu-semana">
      {Array.from({ length: 7 }, (_, i) => sumar(hoy, i)).map((d, i) => {
        const c = cenas.find((x) => x.dia === d);
        return (
          <div key={d} className={`plato${i === 0 ? ' hoy' : ''}${c ? '' : ' vacio'}`}>
            <button className="plato-toque" onClick={() => onElegir(d)}>
              <span className="d">{i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : `${diaCorto(d)} ${numeroDia(d)}`}</span>
              <span className="tx">
                <b>{c?.plato ?? 'Sin planear'}</b>
                {c && (c.cocina || c.ingredientes.length > 0) && (
                  <span>{[c.cocina ? `Cocina ${nombre(c.cocina)}` : '', c.ingredientes.length ? `${c.ingredientes.length} ingredientes` : ''].filter(Boolean).join(' · ')}</span>
                )}
              </span>
            </button>
            {c?.ingredientes.length ? <button className="pildora-accion" onClick={() => onALaLista(d)}>+ a la lista</button> : !c ? <span className="pildora-accion fantasma">Elegir</span> : null}
          </div>
        );
      })}
    </div>
  );
}

export async function pasarALista(dia: string, recargar: () => void) {
  try {
    const r = await api.post<{ agregados: number }>(`/api/cenas/${dia}/a-la-lista`);
    aviso(r.agregados ? `${r.agregados} cosas agregadas a la lista` : 'Ya estaba todo en la lista');
    recargar();
  } catch (e) {
    aviso((e as Error).message);
  }
}
