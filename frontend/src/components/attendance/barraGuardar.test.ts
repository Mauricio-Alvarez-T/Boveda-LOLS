import { barraGuardar, motivoFallo, type EntradaBarra } from './barraGuardar';

const base: EntradaBarra = {
    estado: 'sin_guardar', guardando: false, fallo: null, cambiados: 0, hayCambios: false, listaGuardada: false,
    horaTelefono: null, horaGuardada: null, puedeWhatsApp: true, puedeGuardar: true, noLaboral: false, trabajadores: 40,
};

describe('barra de abajo de «Pasar lista» en el celular: un solo botón, Guardar → Enviar por WhatsApp', () => {
    test('lista del día sin guardar y sin tocar: «Lista sin guardar», Guardar en rojo (regla de Marcos)', () => {
        expect(barraGuardar(base)).toEqual({ tipo: 'guardar', titulo: 'Lista sin guardar', detalle: 'Las «A» son propuestas hasta que guardes', rojo: true });
    });

    test('con cambios dice cuántos y a qué hora quedaron en el teléfono; nunca «0 cambios»', () => {
        expect(barraGuardar({ ...base, hayCambios: true, cambiados: 3, horaTelefono: '15:42' }))
            .toEqual({ tipo: 'guardar', titulo: '3 cambios sin guardar', detalle: 'A salvo en este teléfono · 15:42', rojo: true });
        expect(barraGuardar({ ...base, hayCambios: true, cambiados: 1, listaGuardada: true, horaTelefono: '09:05' }).titulo).toBe('1 cambio sin guardar');
        // Sin borrador (Ver como): no promete el teléfono. Cambios sin contar (ej. «Repetir día anterior» antes de cargar):
        const sinConteo = barraGuardar({ ...base, hayCambios: true, cambiados: 0, listaGuardada: true });
        expect(sinConteo).toEqual({ tipo: 'guardar', titulo: 'Cambios sin guardar', detalle: null, rojo: true });
    });

    test('guardada: el botón pasa a «Enviar por WhatsApp», con la hora si se guardó recién', () => {
        expect(barraGuardar({ ...base, estado: 'guardada', listaGuardada: true, horaGuardada: '15:43' }))
            .toEqual({ tipo: 'guardada', titulo: 'Lista guardada', detalle: 'En Bóveda · 15:43', whatsapp: true });
        // Al volver a entrar a un día ya guardado no hay hora de esta sesión.
        expect(barraGuardar({ ...base, estado: 'guardada', listaGuardada: true }).detalle).toBe('En Bóveda');
        // Sin permiso de WhatsApp: dice que está guardada, sin botón.
        expect(barraGuardar({ ...base, estado: 'guardada', puedeWhatsApp: false })).toMatchObject({ tipo: 'guardada', whatsapp: false });
    });

    test('guardando, y si falla: «Sin señal» solo cuando el servidor no respondió', () => {
        expect(barraGuardar({ ...base, guardando: true, fallo: 'sin_senal' })).toEqual({ tipo: 'guardando', titulo: 'Guardando…', detalle: null });
        expect(barraGuardar({ ...base, hayCambios: true, cambiados: 2, fallo: 'sin_senal', horaTelefono: '15:42' })).toEqual({
            tipo: 'fallo', titulo: 'Sin señal: no se pudo guardar', detalle: 'Tus cambios siguen a salvo en este teléfono. Reintenta cuando tengas señal.',
        });
        expect(barraGuardar({ ...base, fallo: 'sin_senal' }).detalle).toBe('Reintenta cuando tengas señal.');
        expect(barraGuardar({ ...base, fallo: 'rechazo' })).toEqual({ tipo: 'fallo', titulo: 'No se pudo guardar', detalle: 'Revisa el mensaje y reintenta.' });
        expect(motivoFallo(new Error('Network Error'))).toBe('sin_senal');
        expect(motivoFallo({ response: { status: 403, data: { error: 'Este día ya cerró' } } })).toBe('rechazo');
        expect(motivoFallo(undefined)).toBe('sin_senal');
    });

    test('sin botón: día cerrado, fin de semana o feriado, y quien no puede guardar', () => {
        expect(barraGuardar({ ...base, estado: 'cerrado', puedeGuardar: false, fallo: 'rechazo' }))
            .toEqual({ tipo: 'info', titulo: 'Día cerrado', detalle: 'Solo RR.HH. puede marcarlo o corregirlo', candado: true });
        expect(barraGuardar({ ...base, estado: 'normal', noLaboral: true })).toEqual({ tipo: 'info', titulo: '40 trabajadores', detalle: 'Día no laboral' });
        expect(barraGuardar({ ...base, estado: 'normal', puedeGuardar: false, trabajadores: 1 })).toEqual({ tipo: 'info', titulo: '1 trabajador', detalle: null });
    });

    test('Reporte Global (estado «normal» con permiso): Guardar sin rojo, como el botón de arriba', () => {
        expect(barraGuardar({ ...base, estado: 'normal', puedeWhatsApp: false })).toEqual({ tipo: 'guardar', titulo: '40 trabajadores', detalle: null, rojo: false });
        expect(barraGuardar({ ...base, estado: 'normal', hayCambios: true, cambiados: 5, horaTelefono: '10:00' }))
            .toEqual({ tipo: 'guardar', titulo: '5 cambios sin guardar', detalle: 'A salvo en este teléfono · 10:00', rojo: false });
    });
});
