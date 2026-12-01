import {
    perfilInicio, modulosVisibles, filaSolicitudes, filaAlertaInventario, itemsGestiones,
    tonoAsistencia, tonoPendientes, contarVencidos, resumenVehiculos, rutaModulo, colaVisible, plural,
    type FilaPendiente,
} from './inicio.modelo';

const fila = (severity: FilaPendiente['severity'], title: string): FilaPendiente => ({ severity, title, description: '', ruta: '/x' });

describe('perfilInicio + modulosVisibles', () => {
    it('sin permisos no ve ningún módulo', () => {
        expect(modulosVisibles(perfilInicio([]))).toEqual([]);
    });

    it('quien tiene todo ve las cuatro tarjetas en el orden de siempre', () => {
        const p = perfilInicio(['asistencia.ver', 'trabajadores.ver', 'inventario.ver', 'vehiculos.ver',
            'documentos.entrega.registrar', 'documentos.entrega.portar', 'trabajadores.solicitud.crear', 'trabajadores.solicitud.aprobar']);
        expect(modulosVisibles(p)).toEqual(['asistencia', 'gestiones', 'inventario', 'vehiculos']);
        // Registra entregas: no es portador ni terreno aunque tenga esos permisos.
        expect(p).toMatchObject({ canRegistrarEntregas: true, esPortador: false, creaFichas: false, esTerreno: false, gestionesPrimero: false });
    });

    it('portador que no registra: Gestiones va primero', () => {
        const p = perfilInicio(['documentos.entrega.portar', 'asistencia.ver']);
        expect(p).toMatchObject({ esPortador: true, esTerreno: false, verGestiones: true, gestionesPrimero: true });
        expect(modulosVisibles(p)).toEqual(['gestiones', 'asistencia']);
    });

    it('terreno (crea fichas, no aprueba ni registra, no porta): Gestiones va primero', () => {
        const p = perfilInicio(['trabajadores.solicitud.crear', 'asistencia.ver', 'inventario.ver']);
        expect(p).toMatchObject({ creaFichas: true, esTerreno: true, esPortador: false, gestionesPrimero: true });
        expect(modulosVisibles(p)).toEqual(['gestiones', 'asistencia', 'inventario']);
    });

    it('portador que además crea fichas: es portador, no terreno, y conserva creaFichas', () => {
        const p = perfilInicio(['documentos.entrega.portar', 'trabajadores.solicitud.crear']);
        expect(p).toMatchObject({ esPortador: true, creaFichas: true, esTerreno: false });
    });

    it('quien aprueba solicitudes no cuenta como terreno aunque también cree fichas', () => {
        const p = perfilInicio(['trabajadores.solicitud.crear', 'trabajadores.solicitud.aprobar']);
        expect(p).toMatchObject({ creaFichas: false, esTerreno: false, verGestiones: true, gestionesPrimero: false });
    });

    it('cada tarjeta depende de su permiso', () => {
        expect(modulosVisibles(perfilInicio(['asistencia.ver']))).toEqual(['asistencia']);
        expect(modulosVisibles(perfilInicio(['vehiculos.ver']))).toEqual(['vehiculos']);
        expect(modulosVisibles(perfilInicio(['inventario.ver']))).toEqual(['inventario']);
        expect(modulosVisibles(perfilInicio(['trabajadores.ver']))).toEqual(['gestiones']);
        expect(perfilInicio(['trabajadores.ver']).verRanking).toBe(true);
        expect(perfilInicio(['asistencia.actividades_sugeridas.ver']).canActividades).toBe(true);
    });
});

describe('filas de pendientes', () => {
    it('solicitudes: una fila solo para quien aprueba y solo si hay algo; singular y plural', () => {
        expect(filaSolicitudes(3, false)).toEqual([]);
        expect(filaSolicitudes(0, true)).toEqual([]);
        expect(filaSolicitudes(1, true)).toEqual([{
            severity: 'warning', title: '1 solicitud de ingreso pendiente',
            description: 'Fichas de terreno por revisar: aprobar crea al trabajador', ruta: '/consultas?tab=solicitudes',
        }]);
        expect(filaSolicitudes(4, true)[0].title).toBe('4 solicitudes de ingreso pendientes');
    });

    it('alerta de inventario: diferencia = crítica; estancada, faltante o rechazo = aviso; el resto, informativa', () => {
        const a = (tipo: string, estancada?: boolean) => filaAlertaInventario({ tipo, estancada, titulo: 'T', detalle: 'D' });
        expect(a('discrepancia')).toEqual({ severity: 'critical', title: 'T', description: 'D', ruta: '/inventario' });
        expect(a('pendiente', true).severity).toBe('warning');
        expect(a('faltante').severity).toBe('warning');
        expect(a('rechazo').severity).toBe('warning');
        expect(a('pendiente').severity).toBe('info');
        expect(a('transito').severity).toBe('info');
    });

    it('Gestiones: junta todo y pone lo más grave primero, sin desordenar los de igual gravedad', () => {
        const items = itemsGestiones({
            solicitudItems: [fila('warning', 'solicitudes')],
            documentosFisicosItems: [fila('info', 'lotes')],
            otrasTareas: [
                { severity: 'critical', title: 'documento vencido', description: 'd', action: { ruta: '/consultas?doc_vigencia=vencido' } },
                { severity: 'warning', title: 'contrato 10 meses', description: 'd', action: { ruta: '/consultas?aniversario10m=2026-12' } },
            ],
            sinDocs: 2,
            registraEntregas: false,
        });
        expect(items.map(i => i.title)).toEqual([
            'documento vencido', 'solicitudes', 'contrato 10 meses', '2 trabajadores sin documentos obligatorios', 'lotes',
        ]);
        expect(items[0].ruta).toBe('/consultas?doc_vigencia=vencido');
        expect(items[3]).toEqual({
            severity: 'warning', title: '2 trabajadores sin documentos obligatorios',
            description: 'Completar su carpeta en Gestiones', ruta: '/consultas?completitud=faltantes',
        });
    });

    it('Gestiones: quien registra entregas no repite sus documentos físicos; sin trabajadores sin documentos no hay fila', () => {
        const items = itemsGestiones({
            solicitudItems: [], documentosFisicosItems: [fila('critical', 'lotes')], otrasTareas: [], sinDocs: 0, registraEntregas: true,
        });
        expect(items).toEqual([]);
        expect(itemsGestiones({ solicitudItems: [], documentosFisicosItems: [], otrasTareas: [], sinDocs: 1, registraEntregas: false })[0].title)
            .toBe('1 trabajador sin documentos obligatorios');
    });
});

describe('colores y cifras de las tarjetas', () => {
    it('Asistencia: rojo con reiterados u obras sin lista; ámbar si falta guardar hoy; verde si no', () => {
        const hoy = (sinGuardar: number, finDeSemana = false) => ({ finDeSemana, sinGuardar: Array(sinGuardar).fill('obra') });
        expect(tonoAsistencia(2, 0, hoy(0))).toBe('rojo');
        expect(tonoAsistencia(0, 1, hoy(0))).toBe('rojo');
        expect(tonoAsistencia(0, 0, hoy(3))).toBe('ambar');
        expect(tonoAsistencia(0, 0, hoy(3, true))).toBe('verde');   // fin de semana: no se exige
        expect(tonoAsistencia(null, 0, null)).toBe('verde');        // todavía cargando
        expect(tonoAsistencia(0, 0, hoy(0))).toBe('verde');
    });

    it('pendientes: rojo si hay un crítico, ámbar si queda algo, verde si no', () => {
        expect(tonoPendientes([fila('warning', 'a'), fila('critical', 'b')], 2)).toBe('rojo');
        expect(tonoPendientes([fila('warning', 'a')], 1)).toBe('ambar');
        expect(tonoPendientes([], 3)).toBe('ambar');   // el total también cuenta lo que no viene como fila
        expect(tonoPendientes([], 0)).toBe('verde');
    });

    it('vehículos: manda lo vencido; si no hay, lo que está por vencer', () => {
        expect(contarVencidos([{ dias_restantes: -3 }, { dias_restantes: '-1' }, { dias_restantes: 0 }, { dias_restantes: '12' }])).toBe(2);
        expect(resumenVehiculos(3, 5, false)).toEqual({ tono: 'rojo', cifra: 3, detalle: 'vencidos' });
        expect(resumenVehiculos(1, 5, false)).toEqual({ tono: 'rojo', cifra: 1, detalle: 'vencido' });
        expect(resumenVehiculos(0, 5, false)).toEqual({ tono: 'ambar', cifra: 5, detalle: 'por vencer' });
        expect(resumenVehiculos(0, 0, false)).toEqual({ tono: 'verde', cifra: 0, detalle: 'por vencer' });
    });

    it('vehículos: sin cifra solo mientras carga y aún no hay nada', () => {
        expect(resumenVehiculos(0, 0, true).cifra).toBeNull();
        expect(resumenVehiculos(0, 4, true).cifra).toBe(4);   // refresco con datos previos: se siguen mostrando
    });
});

describe('navegación y forma', () => {
    it('ruta de cada módulo; Gestiones depende del perfil', () => {
        const nadie = { esPortador: false, esTerreno: false };
        expect(rutaModulo('asistencia', nadie)).toBe('/asistencia');
        expect(rutaModulo('inventario', nadie)).toBe('/inventario?tab=transferencias');
        expect(rutaModulo('vehiculos', nadie)).toBe('/vehiculos');
        expect(rutaModulo('gestiones', nadie)).toBe('/consultas?tab=inicio');
        expect(rutaModulo('gestiones', { esPortador: true, esTerreno: false })).toBe('/consultas?tab=fisicos');
        expect(rutaModulo('gestiones', { esPortador: false, esTerreno: true })).toBe('/consultas?tab=solicitudes');
    });

    it('la cola de la tarjeta elegida: nunca con una, desde 640 px con dos, desde 1280 px con tres o cuatro', () => {
        expect([1, 2, 3, 4].map(colaVisible)).toEqual(['', 'hidden sm:block', 'hidden xl:block', 'hidden xl:block']);
        expect(colaVisible(0)).toBe('');
    });

    it('plural', () => {
        expect(plural(1, 'pendiente', 'pendientes')).toBe('pendiente');
        expect(plural(0, 'pendiente', 'pendientes')).toBe('pendientes');
    });
});
