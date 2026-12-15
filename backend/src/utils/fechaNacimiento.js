/**
 * Fecha de nacimiento creíble — regla única para la solicitud de ingreso, la ficha del trabajador y el
 * contrato. Espejo de frontend/src/utils/fechaNacimiento.ts (mismos topes y mismos textos).
 *
 * Caso real (2026-12-14): dos solicitudes llenadas desde un Android llegaron con el día y el mes bien y
 * el AÑO EN CURSO (12-03-2026 en vez de 1985): el calendario del celular abre en la fecha de hoy y nadie
 * cambió el año. Bóveda lo aceptó y el contrato salió «nacido el 12 de marzo de 2026».
 *
 * Topes (decisión de RR.HH., 2026-12-15): mínimo 18 años; SOLO el cargo de practicante (alumnos en práctica
 * de liceo, que pueden tener 15 a 17) baja a 15. Máximo 80 (atrapa un 1926 por 1996). La edad se mide al
 * día de HOY: es lo que el contrato y la ficha afirman ahora.
 */
const { hoyChile } = require('./fechaChile');

const EDAD_MINIMA = 18;
const EDAD_MINIMA_PRACTICANTE = 15;
const EDAD_MAXIMA = 80;

/**
 * ¿El cargo es de practicante? Por NOMBRE (en prod es «PRACTICANTES», id 105; el id cambia entre
 * entornos): sin tildes ni mayúsculas, cualquier cargo que diga «practicante».
 */
function esCargoPracticante(nombre) {
    if (nombre == null) return false;
    return /PRACTICANTE/.test(String(nombre).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase());
}

/** 'YYYY-MM-DD' (o ISO / Date) de un día real → { y, m, d, s }; si no, null. */
function _partes(v) {
    if (v == null || v === '') return null;
    const s = v instanceof Date
        ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
        : String(v).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const [y, m, d] = s.split('-').map(Number);
    if (new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) !== s) return null;
    return { y, m, d, s };
}

/** Años cumplidos en `ref` para quien nació en `nac`; null si alguna fecha no es válida. */
function edadEn(nac, ref) {
    const a = _partes(nac);
    const b = _partes(ref);
    if (!a || !b) return null;
    let edad = b.y - a.y;
    if (b.m < a.m || (b.m === a.m && b.d < a.d)) edad -= 1;
    return edad;
}

const _dmy = (p) => `${String(p.d).padStart(2, '0')}-${String(p.m).padStart(2, '0')}-${p.y}`;

/**
 * null si la fecha sirve; si no, el mensaje para la persona (dice qué fecha leyó Bóveda y qué edad daría,
 * para que se vea de inmediato que el problema es el año). Vacío = null: el dato es opcional en la ficha
 * (el contrato lo exige por su cuenta). `practicante`: el cargo es de practicante → desde 15 años.
 */
function problemaFechaNacimiento(nac, hoy = hoyChile(), { practicante = false } = {}) {
    if (nac == null || String(nac).trim() === '') return null;
    const p = _partes(nac);
    if (!p) return 'La fecha de nacimiento no es una fecha válida (usa el calendario o AAAA-MM-DD).';
    const h = _partes(hoy);
    if (!h) return null;
    if (p.s > h.s) return `La fecha de nacimiento ${_dmy(p)} es una fecha futura: revisa el año.`;
    const edad = edadEn(p.s, h.s);
    if (edad < EDAD_MINIMA_PRACTICANTE) {
        const minima = practicante ? EDAD_MINIMA_PRACTICANTE : EDAD_MINIMA;
        return `Con la fecha de nacimiento ${_dmy(p)} tendría ${edad} ${edad === 1 ? 'año' : 'años'}: revisa el año (la edad mínima es ${minima}).`;
    }
    if (edad < EDAD_MINIMA && !practicante) {
        return `Con la fecha de nacimiento ${_dmy(p)} tendría ${edad} años: es menor de edad. Solo con el cargo de practicante se puede ingresar a un menor de 18; si no lo es, revisa el año.`;
    }
    if (edad > EDAD_MAXIMA) return `Con la fecha de nacimiento ${_dmy(p)} tendría ${edad} años: revisa el año.`;
    return null;
}

/**
 * La regla completa cuando el cargo hay que buscarlo: `cargoNombre` es el nombre o una función async que lo
 * trae. Solo se llama si la respuesta depende del cargo (menos de 18 años): una fecha inválida, futura o de
 * más de 80 años da el mismo mensaje para todos y no consulta la base.
 */
async function problemaFechaNacimientoSegunCargo(nac, cargoNombre, hoy = hoyChile()) {
    const general = problemaFechaNacimiento(nac, hoy);
    if (!general) return null;
    const comoPracticante = problemaFechaNacimiento(nac, hoy, { practicante: true });
    if (comoPracticante === general) return general;
    const nombre = typeof cargoNombre === 'function' ? await cargoNombre() : cargoNombre;
    return esCargoPracticante(nombre) ? comoPracticante : general;
}

module.exports = {
    EDAD_MINIMA, EDAD_MINIMA_PRACTICANTE, EDAD_MAXIMA,
    esCargoPracticante, edadEn, problemaFechaNacimiento, problemaFechaNacimientoSegunCargo,
};
