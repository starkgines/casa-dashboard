import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/nunito';
import './estilos/tokens.css';
import './estilos/base.css';
import './estilos/pared.css';
import './estilos/celular.css';
import { Avisos, Escenario, useAhora, useDatos, useRuta, useTemaAutomatico } from './comun.tsx';
import { Inicio } from './pared/Inicio.tsx';
import { Tareas } from './pared/Tareas.tsx';
import { Premios } from './pared/Premios.tsx';
import { Calendario } from './pared/Calendario.tsx';
import { Ajustes } from './pared/Ajustes.tsx';
import { Compras } from './pared/Compras.tsx';
import { deFecha } from './fmt.ts';
import { Celular, esCelular } from './celular/Celular.tsx';

function Reproductor({ musica, onCerrar }: { musica: { nombre: string; src: string }; onCerrar: () => void }) {
  const [chico, setChico] = useState(false);
  return (
    <div className={`reproductor${chico ? ' chico' : ''}`}>
      <div className="rep-barra">
        <span>♫ {musica.nombre}</span>
        <button className="btn suave chico" onClick={() => setChico(!chico)}>{chico ? 'Agrandar' : 'Achicar'}</button>
        <button className="btn suave chico" onClick={onCerrar}>Cerrar</button>
      </div>
      <iframe src={musica.src} title={musica.nombre} allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" />
    </div>
  );
}

function Pared({ ruta, ir, moneda }: { ruta: string; ir: (a: string) => void; moneda: string }) {
  const ahora = useAhora();
  useTemaAutomatico(ahora);
  const [musica, setMusica] = useState<{ nombre: string; src: string } | null>(null);

  let pagina;
  if (ruta.startsWith('/pared/tareas')) pagina = <Tareas ir={ir} moneda={moneda} />;
  else if (ruta.startsWith('/pared/premios')) pagina = <Premios ir={ir} moneda={moneda} />;
  else if (ruta.startsWith('/pared/calendario')) pagina = <Calendario ir={ir} hoy={deFecha(ahora)} />;
  else if (ruta.startsWith('/pared/ajustes')) pagina = <Ajustes ir={ir} />;
  else if (ruta.startsWith('/pared/compras')) pagina = <Compras ir={ir} hoy={deFecha(ahora)} />;
  else pagina = <Inicio ahora={ahora} ir={ir} onMusica={setMusica} />;

  return (
    <Escenario>
      {pagina}
      {musica && <Reproductor musica={musica} onCerrar={() => setMusica(null)} />}
      <Avisos />
    </Escenario>
  );
}

function App() {
  const [ruta, ir] = useRuta();
  const { datos: casa } = useDatos<{ casa: string; moneda: string }>('/api/casa', 10 * 60_000);
  const moneda = casa?.moneda ?? 'Estrellitas';
  useEffect(() => {
    if (casa) document.title = casa.casa;
  }, [casa]);
  useEffect(() => {
    // "/" elige según el tamaño de la pantalla.
    if (!ruta.startsWith('/pared') && !ruta.startsWith('/celular')) ir(esCelular() ? '/celular' : '/pared');
  }, [ruta, ir]);

  if (ruta.startsWith('/celular')) {
    return (
      <>
        <Celular ruta={ruta} ir={ir} moneda={moneda} />
        <Avisos />
      </>
    );
  }
  if (!ruta.startsWith('/pared')) return null;
  return <Pared ruta={ruta} ir={ir} moneda={moneda} />;
}

createRoot(document.getElementById('raiz')!).render(<App />);
