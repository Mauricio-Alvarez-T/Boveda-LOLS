import {
    FILTROS_VACIOS, conteosPorEmpresa, contarFiltros, filtrarVehiculos, opcionesDeFiltro, vehiculosDeEmpresa,
    vencimientosPorEmpresa, vencimientosPorVehiculo,
} from './vehiculos.modelo';

const V = [
    { id: 1, empresa_id: 10, patente: 'AB-CD-11', marca: 'Toyota', modelo: 'Hilux', tipo: 'camioneta' as const, anio: 2020 },
    { id: 2, empresa_id: 10, patente: 'ZZ-XX-22', marca: 'Hyundai', modelo: 'Porter', tipo: 'camion' as const, anio: 2018 },
    { id: 3, empresa_id: 20, patente: 'KK-LL-33', marca: 'Toyota', modelo: 'Yaris', tipo: 'auto' as const, anio: 2022 },
    { id: 4, empresa_id: null, patente: 'MM-NN-44', marca: 'Kia', modelo: 'Frontier', tipo: 'camioneta' as const, anio: 2015 },
    { id: 5, empresa_id: 99, patente: 'PP-QQ-55', marca: 'JAC', modelo: 'X200', tipo: 'camion' as const, anio: 2021 }, // empresa desactivada
];
const ACTIVAS = new Set([10, 20]);
const empresa = (id: number) => ({ id, nombre: `E${id}`, color: '#000000', activo: true });

describe('vencimientos de la página Vehículos', () => {
    const items = [
        { vehiculo_id: 1, dias_restantes: -3, categoria: 'revision' as const, subtipo: 'gases' },
        { vehiculo_id: 1, dias_restantes: 12, categoria: 'documento' as const, subtipo: 'permiso_circulacion' },
        { vehiculo_id: 3, dias_restantes: 0, categoria: 'mantencion' as const, subtipo: null },
        { vehiculo_id: 4, dias_restantes: -1, categoria: 'leasing' as const, subtipo: 'fin_leasing' },
        { vehiculo_id: null, dias_restantes: 5, categoria: 'documento' as const, subtipo: null }, // sin vehículo: se ignora
    ];
    const porVehiculo = vencimientosPorVehiculo(items as never);

    it('por vehículo: total, vencidos (< 0) y el detalle del tooltip', () => {
        expect(porVehiculo.get(1)).toEqual({ total: 2, vencidos: 1, detalle: ['Revisión de gases: venció hace 3d', 'Permiso de circulación: vence en 12d'] });
        expect(porVehiculo.get(3)).toEqual({ total: 1, vencidos: 0, detalle: ['Mantención: vence hoy'] });
        expect(porVehiculo.size).toBe(3);
    });

    it('por empresa: suma los de sus vehículos; sin empresa va a «sin»; la empresa desactivada conserva su id', () => {
        const porEmpresa = vencimientosPorEmpresa(V, porVehiculo);
        expect(porEmpresa.get(10)).toEqual({ total: 2, vencidos: 1 });
        expect(porEmpresa.get(20)).toEqual({ total: 1, vencidos: 0 });
        expect(porEmpresa.get('sin')).toEqual({ total: 1, vencidos: 1 });
        expect(porEmpresa.has(99)).toBe(false);
    });
});

describe('empresas y lista de vehículos', () => {
    it('conteos: la empresa nula o desactivada cuenta como «Sin empresa»', () => {
        const c = conteosPorEmpresa(V, ACTIVAS);
        expect(Object.fromEntries(c.porEmpresa)).toEqual({ 10: 2, 20: 1 });
        expect(c.sin).toBe(2);
    });

    it('vehículos del nivel 2 según la selección', () => {
        expect(vehiculosDeEmpresa(V, ACTIVAS, null)).toEqual([]);
        expect(vehiculosDeEmpresa(V, ACTIVAS, 'vendidos')).toEqual([]);
        expect(vehiculosDeEmpresa(V, ACTIVAS, 'sin').map(v => v.id)).toEqual([4, 5]);
        expect(vehiculosDeEmpresa(V, ACTIVAS, empresa(10)).map(v => v.id)).toEqual([1, 2]);
    });
});

describe('filtros', () => {
    it('opciones únicas y ordenadas por campo', () => {
        expect(opcionesDeFiltro(V)).toEqual({
            patente: ['AB-CD-11', 'KK-LL-33', 'MM-NN-44', 'PP-QQ-55', 'ZZ-XX-22'],
            marca: ['Hyundai', 'JAC', 'Kia', 'Toyota'],
            modelo: ['Frontier', 'Hilux', 'Porter', 'X200', 'Yaris'],
            tipo: ['auto', 'camion', 'camioneta'],
        });
    });

    it('texto libre (patente, marca, modelo, año o tipo; sin mayúsculas) y listas en AND', () => {
        const con = (f: Partial<typeof FILTROS_VACIOS>) => filtrarVehiculos(V, { ...FILTROS_VACIOS, ...f }).map(v => v.id);
        expect(con({})).toEqual([1, 2, 3, 4, 5]);
        expect(con({ q: '  toyota ' })).toEqual([1, 3]);
        expect(con({ q: '2018' })).toEqual([2]);
        expect(con({ q: 'CAMION' })).toEqual([1, 2, 4, 5]); // «camion» también está dentro de «camioneta»
        expect(con({ q: 'kk-ll' })).toEqual([3]);
        expect(con({ marca: 'Toyota', tipo: 'auto' })).toEqual([3]);
        expect(con({ q: 'hilux', marca: 'Kia' })).toEqual([]);
        expect(con({ patente: 'PP-QQ-55' })).toEqual([5]);
    });

    it('contarFiltros: el texto en blanco no cuenta', () => {
        expect(contarFiltros(FILTROS_VACIOS)).toBe(0);
        expect(contarFiltros({ ...FILTROS_VACIOS, q: '   ' })).toBe(0);
        expect(contarFiltros({ ...FILTROS_VACIOS, q: 'x', marca: 'Kia', tipo: 'auto' })).toBe(3);
    });
});
