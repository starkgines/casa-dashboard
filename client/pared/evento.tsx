import { useState } from 'react';
import { api, type Evento, type Persona } from '../api.ts';
import { Avatar, Modal, aviso } from '../comun.tsx';
import { fechaLarga, nombreDia } from '../fmt.ts';
import { Interruptor } from './ventanas.tsx';

type Tipo = 'evento' | 'cumple' | 'viaje';

/** Crear (sin `evento`) o editar un evento. Los feriados y cumples de la familia solo se muestran. */
export function FormEvento({ personas, dia, evento, google, onListo, onCerrar }: {
  personas: Persona[]; dia: string; evento?: Evento; google: boolean; onListo: () => void; onCerrar: () => void;
}) {
  if (evento && (evento.origen === 'sistema' || evento.origen === 'ical')) return <VerEvento evento={evento} personas={personas} onCerrar={onCerrar} />;
  return <Formulario personas={personas} dia={dia} evento={evento} google={google} onListo={onListo} onCerrar={onCerrar} />;
}

function Formulario({ personas, dia, evento, google, onListo, onCerrar }: {
  personas: Persona[]; dia: string; evento?: Evento; google: boolean; onListo: () => void; onCerrar: () => void;
}) {
  const e = evento;
  const [titulo, setTitulo] = useState(e?.titulo ?? '');
  const [fecha, setFecha] = useState(e?.dia ?? dia);
  const [fechaFin, setFechaFin] = useState(e?.dia_fin ?? '');
  const [todoElDia, setTodoElDia] = useState(e ? !e.hora : false);
  const [horaIni, setHoraIni] = useState(e?.hora ?? '19:00');
  const [horaFin, setHoraFin] = useState(e?.hora_fin ?? '');
  const [quien, setQuien] = useState(e?.quien ?? 'todos');
  const [tipo, setTipo] = useState<Tipo>(e && e.tipo !== 'feriado' ? e.tipo : 'evento');
  const [cuenta, setCuenta] = useState(e?.cuenta_regresiva ?? false);
  const [anual, setAnual] = useState(e ? e.anual || e.serie : false);
  const [varios, setVarios] = useState(!!e?.dia_fin);
  const [guardando, setGuardando] = useState(false);
  const [confirmarBorrar, setConfirmarBorrar] = useState(false);
  const serie = !!e?.serie;

  const elegirTipo = (t: Tipo) => {
    setTipo(t);
    if (t === 'cumple') {
      setTodoElDia(true);
      setAnual(true);
      setCuenta(true);
      setVarios(false);
    }
    if (t === 'viaje') {
      setTodoElDia(true);
      setVarios(true);
      setAnual(false);
      setCuenta(true);
    }
  };

  const guardar = async () => {
    setGuardando(true);
    try {
      const cuerpo = {
        titulo, dia: fecha, dia_fin: varios && fechaFin ? fechaFin : null,
        hora: todoElDia ? null : horaIni, hora_fin: todoElDia || !horaFin ? null : horaFin,
        quien, tipo, anual: anual && !varios, cuenta_regresiva: cuenta,
      };
      if (e) await api.put(`/api/eventos/${e.id}`, cuerpo);
      else await api.post('/api/eventos', cuerpo);
      aviso(e ? 'Evento actualizado' : google ? 'Evento guardado en Google Calendar' : 'Evento guardado');
      onListo();
    } catch (err) {
      aviso((err as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  const borrar = async () => {
    if (!e) return;
    setGuardando(true);
    try {
      await api.del(`/api/eventos/${e.id}`);
      aviso(serie ? 'Se borró el evento y sus repeticiones' : 'Evento borrado');
      onListo();
    } catch (err) {
      aviso((err as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  const resumen = titulo
    ? `${titulo} · ${fecha ? nombreDia(fecha) : ''}${varios && fechaFin ? ` a ${nombreDia(fechaFin)}` : ''}${todoElDia ? '' : ` ${horaIni}`}`
    : 'Escribí qué es para guardar';

  return (
    <Modal onCerrar={onCerrar} className="hoja-editor">
      <div className="hoja-cabeza">
        <h2>{e ? 'Editar evento' : 'Nuevo evento'}</h2>
        {e?.origen === 'google' && <span className="sello">Google Calendar</span>}
        <button className="btn fantasma" onClick={onCerrar}>Cancelar</button>
      </div>
      <label className="campo">
        <span className="etiqueta">¿Qué es?</span>
        <input className="entrada" autoFocus={!e} value={titulo} maxLength={120} placeholder={tipo === 'cumple' ? 'Cumple de…' : 'Ej. Control prenatal'} onChange={(ev) => setTitulo(ev.target.value)} />
      </label>
      <div className="dos-columnas">
        <div className="campo">
          <span className="etiqueta">{varios ? 'Desde – hasta' : 'Día'}</span>
          <div className="fila-horas">
            <input className="entrada" type="date" value={fecha} disabled={serie} onChange={(ev) => setFecha(ev.target.value)} aria-label="Día" />
            {varios && (
              <>
                <span>a</span>
                <input className="entrada" type="date" value={fechaFin} min={fecha} onChange={(ev) => setFechaFin(ev.target.value)} aria-label="Hasta" />
              </>
            )}
          </div>
          <span className="pista">{serie ? 'Se repite: la fecha se cambia en Google Calendar' : fecha ? fechaLarga(fecha) : ''}</span>
        </div>
        <div className="campo">
          <span className="etiqueta">Hora</span>
          {todoElDia ? (
            <div className="entrada falsa">Todo el día</div>
          ) : (
            <div className="fila-horas">
              <input className="entrada" type="time" value={horaIni} disabled={serie} onChange={(ev) => setHoraIni(ev.target.value)} aria-label="Desde" />
              <span>a</span>
              <input className="entrada" type="time" value={horaFin} disabled={serie} onChange={(ev) => setHoraFin(ev.target.value)} aria-label="Hasta" />
            </div>
          )}
        </div>
        <div className="campo">
          <span className="etiqueta">¿Quién?</span>
          <div className="chips">
            {personas.map((p) => (
              <button key={p.id} className="chip" aria-pressed={quien === p.id} onClick={() => setQuien(p.id)}>
                <Avatar nombre={p.nombre} color={p.color} className="mini" />{p.nombre}
              </button>
            ))}
            <button className="chip" aria-pressed={quien === 'todos'} onClick={() => setQuien('todos')}>
              <span className="avatar mini p-todos">{personas.length}</span>Todos
            </button>
          </div>
        </div>
        <div className="campo">
          <span className="etiqueta">Tipo</span>
          <div className="chips">
            <button className="chip" aria-pressed={tipo === 'evento'} onClick={() => elegirTipo('evento')}>Evento</button>
            <button className="chip" aria-pressed={tipo === 'cumple'} onClick={() => elegirTipo('cumple')}>🎂 Cumpleaños</button>
            <button className="chip" aria-pressed={tipo === 'viaje'} onClick={() => elegirTipo('viaje')}>✈️ Viaje</button>
          </div>
        </div>
      </div>
      <div className="interruptores">
        <Interruptor activo={cuenta} onCambiar={setCuenta}>Cuenta regresiva</Interruptor>
        {!serie && <Interruptor activo={todoElDia} onCambiar={setTodoElDia}>Todo el día</Interruptor>}
        {!serie && <Interruptor activo={varios} onCambiar={(v) => { setVarios(v); if (v) setAnual(false); }}>Varios días</Interruptor>}
        {!serie && !varios && <Interruptor activo={anual} onCambiar={setAnual}>Repetir cada año</Interruptor>}
      </div>
      <div className="hoja-pie">
        {e && (confirmarBorrar ? (
          <>
            <span className="resumen peligro">{serie ? '¿Borrar el evento y todas sus repeticiones?' : '¿Borrar este evento?'}</span>
            <button className="btn suave" onClick={() => setConfirmarBorrar(false)}>No</button>
            <button className="btn peligro" disabled={guardando} onClick={borrar}>Sí, borrar</button>
          </>
        ) : (
          <button className="btn suave" onClick={() => setConfirmarBorrar(true)}>Borrar</button>
        ))}
        {!confirmarBorrar && (
          <>
            <span className="resumen">{google && !e ? `${resumen} · se guarda en Google Calendar` : resumen}</span>
            <button className="btn primario" disabled={!titulo.trim() || !fecha || (varios && !fechaFin) || guardando} onClick={guardar}>Guardar</button>
          </>
        )}
      </div>
    </Modal>
  );
}

function VerEvento({ evento, personas, onCerrar }: { evento: Evento; personas: Persona[]; onCerrar: () => void }) {
  const p = personas.find((x) => x.id === evento.quien);
  return (
    <Modal onCerrar={onCerrar} className="hoja-media">
      <div className="hoja-cabeza"><h2>{evento.tipo === 'cumple' ? '🎂 ' : ''}{evento.titulo}</h2></div>
      <p className="texto-grande">{fechaLarga(evento.dia)}</p>
      {evento.hora && <p className="texto-grande">{evento.hora}{evento.hora_fin ? ` a ${evento.hora_fin}` : ''}</p>}
      {evento.dia_fin && <p className="texto-grande">Hasta el {fechaLarga(evento.dia_fin)}</p>}
      <p className="pista">
        {evento.origen === 'ical'
          ? 'Viene de Google Calendar. Para cambiarlo o borrarlo, hacelo en Google Calendar (en el celular o la compu); acá se actualiza en unos minutos.'
          : evento.tipo === 'feriado'
          ? 'Feriado nacional de Paraguay.'
          : `Sale de la fecha de nacimiento de ${p?.nombre ?? 'la familia'}. Se cambia en data/familia.local.json.`}
      </p>
      <button className="btn suave ancho" onClick={onCerrar}>Cerrar</button>
    </Modal>
  );
}
