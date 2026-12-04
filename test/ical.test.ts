import { afterEach, describe, expect, test } from 'bun:test';
import { abrirBase, type DB } from '../server/db.ts';
import { sembrar } from '../server/seed.ts';
import { eventosEntre } from '../server/modulos/eventos.ts';
import * as ical from '../server/modulos/ical.ts';

// Formato real de Google: VTIMEZONE, TZID, RRULE, EXDATE, excepción con RECURRENCE-ID.
const ICS = `BEGIN:VCALENDAR
PRODID:-//Google Inc//Google Calendar 70.9054//EN
VERSION:2.0
X-WR-CALNAME:Familia
X-WR-TIMEZONE:America/Asuncion
BEGIN:VTIMEZONE
TZID:America/Asuncion
X-LIC-LOCATION:America/Asuncion
BEGIN:STANDARD
TZOFFSETFROM:-0300
TZOFFSETTO:-0300
TZNAME:-03
DTSTART:19700101T000000
END:STANDARD
END:VTIMEZONE
BEGIN:VEVENT
DTSTART;TZID=America/Asuncion:20261211T100000
DTEND;TZID=America/Asuncion:20261211T110000
UID:eco@google.com
SUMMARY:Ecografía
END:VEVENT
BEGIN:VEVENT
DTSTART:20261204T230000Z
DTEND:20261205T003000Z
UID:utc@google.com
SUMMARY:Cena tarde
END:VEVENT
BEGIN:VEVENT
DTSTART;VALUE=DATE:20261226
DTEND;VALUE=DATE:20261229
UID:viaje@google.com
SUMMARY:Vacaciones en Encarnación
END:VEVENT
BEGIN:VEVENT
DTSTART;VALUE=DATE:19900312
DTEND;VALUE=DATE:19900313
RRULE:FREQ=YEARLY
UID:cumple@google.com
SUMMARY:Cumple de la abuela
END:VEVENT
BEGIN:VEVENT
DTSTART;TZID=America/Asuncion:20261207T190000
DTEND;TZID=America/Asuncion:20261207T200000
RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=6
EXDATE;TZID=America/Asuncion:20261209T190000
UID:ingles@google.com
SUMMARY:Clase de inglés
END:VEVENT
BEGIN:VEVENT
DTSTART;TZID=America/Asuncion:20261216T200000
DTEND;TZID=America/Asuncion:20261216T210000
RECURRENCE-ID;TZID=America/Asuncion:20261216T190000
UID:ingles@google.com
SUMMARY:Clase de inglés (cambiada)
END:VEVENT
BEGIN:VEVENT
DTSTART;TZID=America/Asuncion:20261212T100000
DTEND;TZID=America/Asuncion:20261212T110000
STATUS:CANCELLED
UID:cancelado@google.com
SUMMARY:Cancelado
END:VEVENT
END:VCALENDAR`.replace(/\n/g, '\r\n');

function base(): DB {
  const db = abrirBase(':memory:');
  sembrar(db, { casa: 'X', diario: 'X', moneda: 'E', personas: [{ nombre: 'Ana', color: 'oliva' }], tareas: [], premios: [], cumpleanios: [], musica: [] });
  return db;
}

describe('iCal', () => {
  afterEach(() => ical.usarFetch(fetch));

  test('lee eventos, zonas horarias, varios días y repeticiones', () => {
    const { nombre, filas } = ical.leerIcs(ICS, '2026-12-01', '2027-03-31');
    expect(nombre).toBe('Familia');
    const por = (t: string) => filas.filter((f) => f.titulo === t);
    expect(por('Ecografía')[0]).toMatchObject({ dia: '2026-12-11', hora: '10:00', hora_fin: '11:00' });
    expect(por('Cena tarde')[0]).toMatchObject({ dia: '2026-12-04', hora: '20:00', hora_fin: '21:30' });
    expect(por('Vacaciones en Encarnación')[0]).toMatchObject({ dia: '2026-12-26', dia_fin: '2026-12-28', tipo: 'viaje' });
    expect(por('Cumple de la abuela').map((f) => f.dia)).toEqual(['2027-03-12']);
    expect(por('Cumple de la abuela')[0]).toMatchObject({ tipo: 'cumple', cuenta_regresiva: true });
    // 6 ocurrencias lun/mié desde el 7/12, sin el 9/12 (EXDATE); el 16/12 se movió a las 20:00
    const ingles = filas.filter((f) => f.titulo.startsWith('Clase de inglés')).map((f) => `${f.dia} ${f.hora}`);
    expect(ingles).toEqual(['2026-12-07 19:00', '2026-12-14 19:00', '2026-12-16 20:00', '2026-12-21 19:00', '2026-12-23 19:00']);
    expect(por('Clase de inglés (cambiada)')).toHaveLength(1);
    expect(por('Cancelado')).toHaveLength(0);
  });

  test('respeta la ventana', () => {
    const { filas } = ical.leerIcs(ICS, '2026-12-27', '2026-12-31');
    expect(filas.map((f) => f.titulo)).toEqual(['Vacaciones en Encarnación']);
  });

  test('valida la dirección', () => {
    expect(ical.normalizarUrl('webcal://p01-caldav.icloud.com/x.ics')).toStartWith('https://');
    expect(() => ical.normalizarUrl('hola')).toThrow('no parece una dirección');
    expect(() => ical.normalizarUrl('http://calendar.google.com/x.ics')).toThrow('https');
    expect(ical.enmascarar('https://calendar.google.com/calendar/ical/a%40gmail.com/private-abcdef123456/basic.ics')).not.toContain('abcdef');
  });

  test('conectar, sincronizar y ver los eventos; un evento quitado desaparece', async () => {
    const db = base();
    let texto = ICS;
    ical.usarFetch((async () => new Response(texto)) as unknown as typeof fetch);
    const r = await ical.conectar(db, 'https://calendar.google.com/calendar/ical/x/private-secreto/basic.ics', '2026-12-04');
    expect(r.nombre).toBe('Familia');
    expect(ical.estado(db)).toMatchObject({ conectado: true, nombre: 'Familia' });
    expect(JSON.stringify(ical.estado(db))).not.toContain('private-secreto');
    const dic = eventosEntre(db, '2026-12-11', '2026-12-11').filter((e) => e.origen === 'ical');
    expect(dic.map((e) => e.titulo)).toEqual(['Ecografía']);
    texto = ICS.replace(/BEGIN:VEVENT\r\nDTSTART;TZID=America\/Asuncion:20261211T100000[\s\S]*?END:VEVENT\r\n/, '');
    await ical.sincronizar(db, '2026-12-04');
    expect(eventosEntre(db, '2026-12-11', '2026-12-11').some((e) => e.titulo === 'Ecografía')).toBe(false);
    ical.desconectar(db);
    expect(eventosEntre(db, '2026-12-01', '2026-12-31').some((e) => e.origen === 'ical')).toBe(false);
  });

  test('dirección vencida deja un error visible', async () => {
    const db = base();
    ical.usarFetch((async () => new Response(ICS)) as unknown as typeof fetch);
    await ical.conectar(db, 'https://example.com/private-x/basic.ics', '2026-12-04');
    ical.usarFetch((async () => new Response('no', { status: 404 })) as unknown as typeof fetch);
    await expect(ical.sincronizar(db, '2026-12-04')).rejects.toThrow('no es válida');
    expect(ical.estado(db).error).toContain('no es válida');
  });
});
