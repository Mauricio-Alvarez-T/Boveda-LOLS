/**
 * Ficha de ingreso digital — lógica PURA del form (sin DOM): qué exige el schema
 * de terreno vs. el de la oficina, y cómo se traducen los opcionales a la API.
 */
import {
    datosPersonalesSchema,
    solicitudIngresoSchema, aprobarSolicitudSchema,
    crearSolicitudIngresoSchema, nombreDeCargo, resolverSegunCargo,
    normalizarDatosPersonales, buildSolicitudPayload, buildAprobarPayload,
    datosPersonalesDefaults, listarDatosPersonales,
    avisoRutExiste, AVISO_SOLICITUD_PENDIENTE,
} from './solicitudIngresoSchema';

describe('avisos del check de RUT (texto acordado con el dueño, sin link)', () => {
    it('trabajador existente: nombre entre paréntesis + instrucción de WhatsApp', () => {
        expect(avisoRutExiste('Juan Pérez')).toBe(
            'Ya existe un trabajador con este RUT (Juan Pérez). Revisa si hay un error en la digitación; si el RUT es correcto, contacta a administración vía WhatsApp.'
        );
    });
    it('solicitud pendiente', () => {
        expect(AVISO_SOLICITUD_PENDIENTE).toBe('Ya hay una solicitud de ingreso pendiente para este RUT.');
    });
});

// RUT con dígito verificador válido (módulo 11).
const RUT_OK = '12.345.678-5';

const fichaTerreno = {
    rut: RUT_OK,
    nombres: ' Juan Andrés ',
    apellido_paterno: 'Pérez',
    apellido_materno: '',
    cargo_id: 3,
    obra_id: 7,
    fecha_ingreso: '2026-09-15',
    observaciones: '  ',
    fecha_nacimiento: '',
    estado_civil: 'Soltero/a',
    direccion: ' Los Aromos 123 ',
    comuna: '',
    afp: '',
    salud: 'FONASA',
    nacionalidad: '',
    telefono: '',
    cargas_familiares: '2',
};

describe('solicitudIngresoSchema (terreno)', () => {
    it('acepta la ficha con solo los ○ obligatorios y opcionales vacíos', () => {
        expect(solicitudIngresoSchema.safeParse(fichaTerreno).success).toBe(true);
    });

    it('rechaza RUT con dígito verificador malo', () => {
        const r = solicitudIngresoSchema.safeParse({ ...fichaTerreno, rut: '12.345.678-9' });
        expect(r.success).toBe(false);
    });

    it('exige cargo, obra y fecha de ingreso (los IDs en 0 = sin selección)', () => {
        expect(solicitudIngresoSchema.safeParse({ ...fichaTerreno, cargo_id: 0 }).success).toBe(false);
        expect(solicitudIngresoSchema.safeParse({ ...fichaTerreno, obra_id: 0 }).success).toBe(false);
        expect(solicitudIngresoSchema.safeParse({ ...fichaTerreno, fecha_ingreso: '' }).success).toBe(false);
    });

    it('NO exige empresa: la define la oficina al aprobar', () => {
        expect('empresa_id' in solicitudIngresoSchema.shape).toBe(false);
    });

    it('cargas familiares solo acepta enteros ≥ 0 (o vacío)', () => {
        expect(solicitudIngresoSchema.safeParse({ ...fichaTerreno, cargas_familiares: '' }).success).toBe(true);
        expect(solicitudIngresoSchema.safeParse({ ...fichaTerreno, cargas_familiares: '0' }).success).toBe(true);
        expect(solicitudIngresoSchema.safeParse({ ...fichaTerreno, cargas_familiares: '-1' }).success).toBe(false);
        expect(solicitudIngresoSchema.safeParse({ ...fichaTerreno, cargas_familiares: 'dos' }).success).toBe(false);
    });
});

describe('fecha de nacimiento según el cargo (RR.HH. 2026-12-15)', () => {
    const fecha17 = `${new Date().getFullYear() - 17}-01-01`;
    const CARGOS = [{ value: 3, label: 'Jornal' }, { value: 9, label: 'PRACTICANTES' }];

    it('el schema general pide 18; el de practicante acepta 17', () => {
        const general = solicitudIngresoSchema.safeParse({ ...fichaTerreno, fecha_nacimiento: fecha17 });
        expect(general.success).toBe(false);
        expect(general.error?.issues[0].message).toMatch(/es menor de edad/);
        expect(crearSolicitudIngresoSchema(true).safeParse({ ...fichaTerreno, fecha_nacimiento: fecha17 }).success).toBe(true);
    });

    it('nombreDeCargo: el nombre de la lista del form; sin cargo o desconocido → null', () => {
        expect(nombreDeCargo(CARGOS, 9)).toBe('PRACTICANTES');
        expect(nombreDeCargo(CARGOS, '3')).toBe('Jornal');
        expect(nombreDeCargo(CARGOS, 0)).toBeNull();
        expect(nombreDeCargo(CARGOS, 42)).toBeNull();
    });

    it('resolverSegunCargo elige la regla por el cargo elegido en el mismo formulario', async () => {
        const resolver = resolverSegunCargo(crearSolicitudIngresoSchema, id => nombreDeCargo(CARGOS, id));
        const opts = { fields: {}, shouldUseNativeValidation: false } as never;
        const comoPracticante = await resolver({ ...fichaTerreno, cargo_id: 9, fecha_nacimiento: fecha17 }, undefined, opts);
        expect(comoPracticante.errors).toEqual({});
        const otro = await resolver({ ...fichaTerreno, cargo_id: 3, fecha_nacimiento: fecha17 }, undefined, opts);
        expect(otro.errors.fecha_nacimiento?.message).toMatch(/es menor de edad/);
    });
});

describe('aprobarSolicitudSchema (oficina)', () => {
    it('exige empresa y categoría de reporte además de la ficha de terreno', () => {
        expect(aprobarSolicitudSchema.safeParse({ ...fichaTerreno, empresa_id: 0, categoria_reporte: 'obra' }).success).toBe(false);
        expect(aprobarSolicitudSchema.safeParse({ ...fichaTerreno, empresa_id: 2, categoria_reporte: '' }).success).toBe(false);
        expect(aprobarSolicitudSchema.safeParse({ ...fichaTerreno, empresa_id: 2, categoria_reporte: 'rotativo' }).success).toBe(true);
    });
});

describe('normalizarDatosPersonales / payloads', () => {
    it("'' y espacios → null; cargas → número; textos sin espacios en los bordes", () => {
        const n = normalizarDatosPersonales(fichaTerreno);
        expect(n).toEqual({
            fecha_nacimiento: null,
            estado_civil: 'Soltero/a',
            direccion: 'Los Aromos 123',
            comuna: null,
            afp: null,
            salud: 'FONASA',
            nacionalidad: null,
            telefono: null,
            cargas_familiares: 2,
            talla_calzado: null,
            talla_pantalon: null,
            talla_polera: null,
            cuenta_rut: null,
            banco: null,
            tipo_cuenta: null,
            numero_cuenta: null,
        });
    });

    it('tallas → número; polera texto; vacías → null', () => {
        const n = normalizarDatosPersonales({ ...fichaTerreno, talla_calzado: '42', talla_pantalon: '44', talla_polera: 'XL' });
        expect(n.talla_calzado).toBe(42);
        expect(n.talla_pantalon).toBe(44);
        expect(n.talla_polera).toBe('XL');
    });

    it("cuenta RUT 'si' → true + BancoEstado/vista, número null (lo deriva el backend del RUT) aunque el form traiga otro banco", () => {
        const n = normalizarDatosPersonales({ ...fichaTerreno, cuenta_rut: 'si', banco: 'Santander', tipo_cuenta: 'corriente', numero_cuenta: '999' });
        expect(n).toMatchObject({ cuenta_rut: true, banco: 'BancoEstado', tipo_cuenta: 'vista', numero_cuenta: null });
    });

    it("cuenta RUT 'no' → false y conserva banco/tipo/número; '' → null en todo", () => {
        const n = normalizarDatosPersonales({ ...fichaTerreno, cuenta_rut: 'no', banco: 'Santander', tipo_cuenta: 'corriente', numero_cuenta: '0-123' });
        expect(n).toMatchObject({ cuenta_rut: false, banco: 'Santander', tipo_cuenta: 'corriente', numero_cuenta: '0-123' });
        expect(normalizarDatosPersonales({ ...fichaTerreno, cuenta_rut: '', tipo_cuenta: '' })).toMatchObject({ cuenta_rut: null, tipo_cuenta: null });
    });

    it('schema: tallas fuera de rango y tipo_cuenta inválido rebotan', () => {
        expect(datosPersonalesSchema.safeParse({ talla_calzado: '34' }).success).toBe(false);
        expect(datosPersonalesSchema.safeParse({ talla_calzado: '47', talla_pantalon: '38' }).success).toBe(true);
        expect(datosPersonalesSchema.safeParse({ talla_pantalon: '51' }).success).toBe(false);
        expect(datosPersonalesSchema.safeParse({ tipo_cuenta: 'ahorro' }).success).toBe(false);
        expect(datosPersonalesSchema.safeParse({ cuenta_rut: 'si' }).success).toBe(true);
        expect(datosPersonalesSchema.safeParse({ numero_cuenta: '12 34' }).success).toBe(false);
    });

    it('cargas vacías → null (no 0): "sin dato" ≠ "cero cargas"', () => {
        expect(normalizarDatosPersonales({ ...fichaTerreno, cargas_familiares: '' }).cargas_familiares).toBeNull();
        expect(normalizarDatosPersonales({ ...fichaTerreno, cargas_familiares: '0' }).cargas_familiares).toBe(0);
    });

    it('buildSolicitudPayload arma el body del POST sin empresa y con nombres limpios EN MAYÚSCULA', () => {
        const p = buildSolicitudPayload(fichaTerreno);
        expect(p.nombres).toBe('JUAN ANDRÉS');
        expect(p.apellido_paterno).toBe('PÉREZ');
        expect(p.apellido_materno).toBeNull();
        expect(p.observaciones).toBeNull();
        expect(p.cargo_id).toBe(3);
        expect(p.obra_id).toBe(7);
        expect('empresa_id' in p).toBe(false);
    });

    it('buildAprobarPayload suma empresa_id y categoria_reporte', () => {
        const p = buildAprobarPayload({ ...fichaTerreno, apellido_materno: 'muñoz', empresa_id: 4, categoria_reporte: 'obra' });
        expect(p.apellido_materno).toBe('MUÑOZ');
        expect(p.empresa_id).toBe(4);
        expect(p.categoria_reporte).toBe('obra');
        expect(p.rut).toBe(RUT_OK);
    });
});

describe('datosPersonalesDefaults / listarDatosPersonales', () => {
    it('defaults: API (null/number/ISO) → strings de form; sin fuente → todo vacío', () => {
        const d = datosPersonalesDefaults({ fecha_nacimiento: '1990-05-20T00:00:00.000Z', cargas_familiares: 1, afp: null });
        expect(d.fecha_nacimiento).toBe('1990-05-20');
        expect(d.cargas_familiares).toBe('1');
        expect(d.afp).toBe('');
        expect(Object.values(datosPersonalesDefaults(null)).every(v => v === '')).toBe(true);
        // boolean de la API → select 'si'/'no'; tallas numéricas → string.
        expect(datosPersonalesDefaults({ cuenta_rut: true, talla_calzado: 42 })).toMatchObject({ cuenta_rut: 'si', talla_calzado: '42' });
        expect(datosPersonalesDefaults({ cuenta_rut: false }).cuenta_rut).toBe('no');
    });

    it('listar: cuenta_rut → Sí/No (false NO se omite), tipo_cuenta legible', () => {
        const items = listarDatosPersonales({ cuenta_rut: false, banco: 'Santander', tipo_cuenta: 'corriente', numero_cuenta: '0-123' });
        expect(items.map(i => `${i.label}=${i.value}`)).toEqual(['Cuenta RUT=No', 'Banco=Santander', 'Tipo de cuenta=Cuenta corriente', 'N° de cuenta=0-123']);
        expect(listarDatosPersonales({ cuenta_rut: true })[0].value).toBe('Sí');
    });

    it('listar: solo los presentes, en orden de la ficha, con 0 cargas como dato válido', () => {
        const items = listarDatosPersonales({ salud: 'ISAPRE', cargas_familiares: 0, comuna: '', afp: null });
        expect(items.map(i => i.key)).toEqual(['salud', 'cargas_familiares']);
        expect(items[1].value).toBe('0');
        expect(listarDatosPersonales(null)).toEqual([]);
    });
});
