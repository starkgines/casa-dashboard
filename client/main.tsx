import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/nunito';
import './estilos/tokens.css';
import './estilos/base.css';
import './estilos/pared.css';
import { Avisos, Escenario, useAhora, useDatos, useRuta, useTemaAutomatico } from './comun.tsx';
import { Inicio } from './pared/Inicio.tsx';
import { Tareas } from './pared/Tareas.tsx';
import { Premios } from './pared/Premios.tsx';
import { Calendario } from './pared/Calendario.tsx';
import { Ajustes } from './pared/Ajustes.tsx';
import { deFecha } from './fmt.ts';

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

function App() {
  const [ruta, ir] = useRuta();
  const ahora = useAhora();
  useTemaAutomatico(ahora);
  const { datos: casa } = useDatos<{ casa: string; moneda: string }>('/api/casa', 10 * 60_000);
  const [musica, setMusica] = useState<{ nombre: string; src: string } | null>(null);
  const moneda = casa?.moneda ?? 'Estrellitas';

  if (!ruta.startsWith('/pared')) {
    // Por ahora la versión celular usa la misma pantalla escalada.
    history.replaceState(null, '', '/pared');
  }

  let pagina;
  if (ruta.startsWith('/pared/tareas')) pagina = <Tareas ir={ir} moneda={moneda} />;
  else if (ruta.startsWith('/pared/premios')) pagina = <Premios ir={ir} moneda={moneda} />;
  else if (ruta.startsWith('/pared/calendario')) pagina = <Calendario ir={ir} hoy={deFecha(ahora)} />;
  else if (ruta.startsWith('/pared/ajustes')) pagina = <Ajustes ir={ir} />;
  else pagina = <Inicio ahora={ahora} ir={ir} onMusica={setMusica} />;

  return (
    <Escenario>
      {pagina}
      {musica && <Reproductor musica={musica} onCerrar={() => setMusica(null)} />}
      <Avisos />
    </Escenario>
  );
}

createRoot(document.getElementById('raiz')!).render(<App />);
