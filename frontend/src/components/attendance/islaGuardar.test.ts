import { alSoltarDeslizador, asistenciaSinBarra, islaGuardar, listaBloqueada, type EntradaIsla } from './islaGuardar';

const base: EntradaIsla = {
    barra: { tipo: 'guardar', titulo: 'Lista sin guardar', detalle: 'Las «A» son propuestas hasta que guardes', rojo: true },
    cargando: false, sinTrabajadores: false,
    corrigiendo: false, puedeWhatsApp: true, listaGuardada: false, hayCambios: false, noLaboral: false, horaGuardada: null,
};
const PRIMERO = { estado: 'bloqueado', aviso: 'Primero guarda la lista de esta obra: WhatsApp se activa al guardar.' };

describe('isla blanca del celular: deslizar para guardar, WhatsApp con candado hasta guardar', () => {
    test('sin guardar: deslizar, y el WhatsApp con candado dice que primero hay que guardar', () => {
        expect(islaGuardar(base)).toEqual({ tipo: 'deslizar', texto: 'Desliza para guardar', corto: 'Guardar', fallo: null, whatsapp: PRIMERO });
        // Sin permiso de WhatsApp (o Reporte Global, sin obra): no aparece.
        expect(islaGuardar({ ...base, puedeWhatsApp: false }).whatsapp).toEqual({ estado: 'oculto' });
    });

    test('guardando: el WhatsApp sigue con candado', () => {
        expect(islaGuardar({ ...base, barra: { tipo: 'guardando', titulo: 'Guardando…', detalle: null } }))
            .toEqual({ tipo: 'guardando', whatsapp: { estado: 'bloqueado', aviso: 'Guardando la lista: WhatsApp se activa al terminar.' } });
    });

    test('si falla: deslizar para reintentar, con la franja del motivo', () => {
        const barra = { tipo: 'fallo', titulo: 'Sin señal: no se pudo guardar', detalle: 'Reintenta cuando tengas señal.' } as const;
        expect(islaGuardar({ ...base, barra })).toEqual({
            tipo: 'deslizar', texto: 'Desliza para reintentar', corto: 'Reintentar', fallo: { titulo: barra.titulo, detalle: barra.detalle }, whatsapp: PRIMERO,
        });
    });

    test('guardada: «Guardada HH:MM · Corregir» y el WhatsApp activo; al corregir vuelve a deslizar con candado', () => {
        const guardada: EntradaIsla = { ...base, barra: { tipo: 'guardada', titulo: 'Lista guardada', detalle: 'En Bóveda · 10:24', whatsapp: true }, listaGuardada: true, horaGuardada: '10:24' };
        expect(islaGuardar(guardada)).toEqual({ tipo: 'guardada', hora: '10:24', whatsapp: { estado: 'activo' } });
        // Al volver a un día ya guardado no hay hora de esta sesión.
        expect(islaGuardar({ ...guardada, horaGuardada: null })).toMatchObject({ tipo: 'guardada', hora: null });
        expect(islaGuardar({ ...guardada, puedeWhatsApp: false }).whatsapp).toEqual({ estado: 'oculto' });
        expect(islaGuardar({ ...guardada, corrigiendo: true })).toEqual({ tipo: 'deslizar', texto: 'Desliza para guardar', corto: 'Guardar', fallo: null, whatsapp: PRIMERO });
    });

    test('día cerrado, no laboral o sin permiso de guardar: sin deslizar; el WhatsApp solo si la lista está guardada', () => {
        const cerrado: EntradaIsla = { ...base, barra: { tipo: 'info', titulo: 'Día cerrado', detalle: 'Solo RR.HH. puede marcarlo o corregirlo', candado: true } };
        expect(islaGuardar({ ...cerrado, listaGuardada: true }))
            .toEqual({ tipo: 'info', titulo: 'Día cerrado', candado: true, whatsapp: { estado: 'activo' } });
        expect(islaGuardar(cerrado).whatsapp).toEqual({ estado: 'bloqueado', aviso: 'Este día no tiene la lista guardada: no hay nada que enviar.' });

        const sinPermiso: EntradaIsla = { ...base, barra: { tipo: 'info', titulo: '40 trabajadores', detalle: null } };
        expect(islaGuardar({ ...sinPermiso, listaGuardada: true })).toMatchObject({ tipo: 'info', candado: false, whatsapp: { estado: 'activo' } });
        // Quien no puede guardar no recibe «primero guarda»: se le dice que la guarda quien pasa la lista.
        expect(islaGuardar(sinPermiso).whatsapp).toEqual({
            estado: 'bloqueado', aviso: 'La lista de este día aún no está guardada: quien pasa la lista tiene que guardarla primero.',
        });

        const noLaboral: EntradaIsla = { ...base, noLaboral: true, listaGuardada: true, barra: { tipo: 'info', titulo: '40 trabajadores', detalle: 'Día no laboral' } };
        expect(islaGuardar(noLaboral)).toEqual({
            tipo: 'info', titulo: 'Día no laboral', candado: false, whatsapp: { estado: 'bloqueado', aviso: 'Día no laboral: no hay lista que enviar.' },
        });
    });

    test('mientras carga el día o sin trabajadores la isla sigue (es la única salida), sin nada que deslizar', () => {
        expect(islaGuardar({ ...base, cargando: true, sinTrabajadores: true })).toEqual({
            tipo: 'cargando', whatsapp: { estado: 'bloqueado', aviso: 'Todavía está cargando la lista de este día.' },
        });
        expect(islaGuardar({ ...base, sinTrabajadores: true })).toEqual({
            tipo: 'info', titulo: 'Sin trabajadores', candado: false,
            whatsapp: { estado: 'bloqueado', aviso: 'Esta obra no tiene trabajadores: no hay lista que enviar.' },
        });
    });

    test('sin barra arriba solo donde hay isla: nunca se queda sin menú ni selector de obra', () => {
        expect(asistenciaSinBarra({ obra: { participa: true }, puedeGlobal: false })).toBe(true);
        expect(asistenciaSinBarra({ obra: { participa: false }, puedeGlobal: true })).toBe(false);
        expect(asistenciaSinBarra({ obra: null, puedeGlobal: false })).toBe(false);
        expect(asistenciaSinBarra({ obra: null, puedeGlobal: true })).toBe(true);
    });

    test('la lista se bloquea solo en el celular, guardada y sin «Corregir»', () => {
        expect(listaBloqueada({ esCelular: true, estado: 'guardada', corrigiendo: false })).toBe(true);
        expect(listaBloqueada({ esCelular: true, estado: 'guardada', corrigiendo: true })).toBe(false);
        expect(listaBloqueada({ esCelular: true, estado: 'sin_guardar', corrigiendo: false })).toBe(false);
        expect(listaBloqueada({ esCelular: true, estado: 'cerrado', corrigiendo: false })).toBe(false);
        // El computador no cambia.
        expect(listaBloqueada({ esCelular: false, estado: 'guardada', corrigiendo: false })).toBe(false);
    });

    test('deslizar: guarda solo arrastrando desde el botón hasta el final; un toque en el riel nunca guarda', () => {
        expect(alSoltarDeslizador({ desdeElBoton: true, avance: 1 })).toBe('guardar');
        expect(alSoltarDeslizador({ desdeElBoton: true, avance: 0.92 })).toBe('guardar');
        expect(alSoltarDeslizador({ desdeElBoton: true, avance: 0.9 })).toBe('volver');
        expect(alSoltarDeslizador({ desdeElBoton: true, avance: 0 })).toBe('volver');
        expect(alSoltarDeslizador({ desdeElBoton: false, avance: 1 })).toBe('volver');
    });
});
