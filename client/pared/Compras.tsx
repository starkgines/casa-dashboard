import { useState } from 'react';
import type { Cena, Persona } from '../api.ts';
import { useDatos } from '../comun.tsx';
import { sumar } from '../fmt.ts';
import { ListaCompras, MenuSemana, pasarALista, useCompras } from '../compartido/compras.tsx';
import { EditarCena } from './ventanas.tsx';

export function Compras({ ir, hoy }: { ir: (a: string) => void; hoy: string }) {
  const { datos, recargar, pendientes } = useCompras();
  const { datos: menu, recargar: recargarMenu } = useDatos<{ cenas: Cena[] }>(`/api/cenas?desde=${hoy}&hasta=${sumar(hoy, 6)}`, 60_000);
  const { datos: fam } = useDatos<{ personas: Persona[] }>('/api/tareas/dia', 10 * 60_000);
  const [editar, setEditar] = useState<string | null>(null);

  return (
    <div className="pagina">
      <div className="pagina-cab">
        <button className="btn redondo" aria-label="Volver" onClick={() => ir('/pared')}>‹</button>
        <h1>Compras y cena<small>{pendientes ? `${pendientes} ${pendientes === 1 ? 'cosa' : 'cosas'} por comprar` : 'nada por comprar'}</small></h1>
      </div>
      <div className="compras-grid">
        <div className="tarjeta bloque">
          <ListaCompras compras={datos?.compras ?? []} recargar={recargar} columnas={2} />
        </div>
        <div className="tarjeta bloque">
          <h2 className="titulo-bloque">🍲 Menú de la semana <small>tocá un día para cambiarlo</small></h2>
          <MenuSemana hoy={hoy} cenas={menu?.cenas ?? []} personas={fam?.personas ?? []} onElegir={setEditar}
            onALaLista={(d) => pasarALista(d, recargar)} />
        </div>
      </div>
      {editar && fam && (
        <EditarCena personas={fam.personas} hoy={hoy} dia={editar} cenas={menu?.cenas ?? []}
          onCerrar={() => setEditar(null)} onListo={() => { setEditar(null); recargarMenu(); recargar(); }} />
      )}
    </div>
  );
}
