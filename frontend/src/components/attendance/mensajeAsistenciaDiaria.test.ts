import { mensajeAsistenciaDiaria } from './mensajeAsistenciaDiaria';

const estados = [
    { id: 1, codigo: 'A', es_presente: true }, { id: 2, codigo: 'F', es_presente: false },
    { id: 3, codigo: 'AL', es_presente: false }, { id: 4, codigo: 'TO', es_presente: true },
    { id: 5, codigo: 'AT', es_presente: true }, { id: 6, codigo: 'ZZ', es_presente: true },
];
const persona = (id: number, apellido_paterno: string, nombres: string) => ({ id, apellido_paterno, nombres });
const workers = [persona(1, 'PÉREZ', 'JUAN'), persona(2, 'SOTO', 'ANA'), persona(3, 'ROJAS', 'LUIS'), persona(4, 'DÍAZ', 'EVA')];
const con = (...ids: number[]) => Object.fromEntries(ids.map((estado_id, i) => [i + 1, { estado_id }]));
const base = { obra: 'OBRA EJEMPLO', fecha: '2026-12-21', workers, estados };

describe('mensajeAsistenciaDiaria', () => {
    test('totales en una línea sin ceros, y solo nombra a quienes faltaron', () => {
        expect(mensajeAsistenciaDiaria({
            ...base, attendance: con(1, 2, 3, 4),
            periodos: [{ trabajador_id: 3, estado_id: 3, fecha_inicio: '2026-12-16T03:00:00.000Z', fecha_fin: '2026-12-27' }],
        })).toBe([
            '*Asistencia OBRA EJEMPLO*', '21-12-2026', '',
            'Total 4 · A 1 · F 1 · TO 1 · AL 1', '',
            '*Ausencias (2)*', '- SOTO ANA (F)', '- ROJAS LUIS (AL) 12 días: 16/12/2026 → 27/12/2026',
        ].join('\n'));
    });

    test('una ausencia por período sin fechas registradas muestra el día del reporte', () => {
        expect(mensajeAsistenciaDiaria({ ...base, attendance: con(1, 1, 3, 1) })).toContain('- ROJAS LUIS (AL) 1 día: 21/12/2026');
    });

    test('AT cuenta como JI y un código desconocido igual suma', () => {
        expect(mensajeAsistenciaDiaria({ ...base, attendance: con(5, 6, 1, 1) })).toContain('Total 4 · A 2 · JI 1 · ZZ 1');
    });

    test('«Sin ausencias» solo si todos tienen estado', () => {
        expect(mensajeAsistenciaDiaria({ ...base, attendance: con(1, 1, 1, 4) })).toContain('*Sin ausencias*');
        expect(mensajeAsistenciaDiaria({ ...base, attendance: con(1, 1) })).not.toContain('ausencias');
    });

    test('mantiene el aviso de faltas reiteradas, solo de quienes tienen alerta', () => {
        const texto = mensajeAsistenciaDiaria({
            ...base, attendance: con(1, 1, 1, 1),
            alertas: [
                { nombres: 'ANA', apellido_paterno: 'SOTO', fechas: ['2026-12-14', '2026-12-21'], alertas: [{}] },
                { nombres: 'LUIS', apellido_paterno: 'ROJAS', fechas: ['2026-12-14'], alertas: [] },
            ],
        });
        expect(texto).toContain('⚠️ *VERIFICAR ASISTENCIA* (posibles faltas reiteradas)\n- SOTO ANA: faltas el 14/12/2026, 21/12/2026');
        expect(texto).not.toContain('ROJAS');
    });
});
