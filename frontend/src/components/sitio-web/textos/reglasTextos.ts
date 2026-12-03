/**
 * Textos del sitio (Etapa B, mig 166): el formulario de cada documento sale del contrato que publica lols.cl
 * (src/esquemas/sitio.schema.json, JSON Schema de zod). Aquí, puro y probado (reglasTextos.test.ts):
 *   · `camposDe`: las hojas del esquema como campos del formulario, en orden y agrupados;
 *   · `leer` / `escribir`: punteros JSON («/cifras/0/valor»);
 *   · `cambiosEntre`: lo que se manda a PUT /documentos/:clave ({ ruta, antes, despues } por campo cambiado).
 * El backend valida todo de nuevo (utils/esquemaJson.js): esto solo arma la pantalla y ayuda antes de guardar.
 */

export type EsquemaJson = {
    type?: string | string[];
    title?: string;
    description?: string;
    properties?: Record<string, EsquemaJson>;
    required?: string[];
    prefixItems?: EsquemaJson[];
    items?: EsquemaJson | false;
    enum?: (string | number | boolean | null)[];
    minLength?: number;
    maxLength?: number;
    minItems?: number;
    maxItems?: number;
    minimum?: number;
    maximum?: number;
    pattern?: string;
    'x-formato'?: string;
    'x-permiso'?: string;
    /** Bloque 3a: ancho mínimo (px) de la foto de un medio. */
    'x-ancho-min'?: number;
};

export type Valor = string | number | boolean | null | string[];

export type CampoTexto = {
    puntero: string;
    titulo: string;
    ayuda?: string;
    /** Título del grupo (objeto o tupla) que lo contiene, si no es la raíz. */
    grupo?: string;
    /**
     * `lista`: arreglo de textos de largo variable (bloque 4: ítems del equipamiento). `max` = largo de cada texto.
     * `medio`: una foto del sitio (bloque 3a, `x-formato: "medio"`): no se escribe, se sube y se aprueba (CampoMedio).
     */
    tipo: 'texto' | 'entero' | 'booleano' | 'opcion' | 'lista' | 'medio';
    /** Solo medios: ancho mínimo de la foto en px. */
    anchoMin?: number;
    opciones?: Valor[];
    max?: number;
    min?: number;
    patron?: string;
    /** Solo listas: cuántos textos como mínimo y como máximo. */
    minItems?: number;
    maxItems?: number;
    obligatorio: boolean;
    /**
     * Texto que el sitio acepta vacío (sin `minLength`): vacío = PENDIENTE, el sitio muestra un ejemplo marcado y no
     * puede salir a lols.cl hasta completarlo (bloque 2: servicios, pasos, bajadas). No es un error de la Bóveda.
     */
    pendienteSiVacio?: boolean;
    /** `x-permiso: "administrar"`: lo cambia solo quien tiene sitio_web.administrar. */
    admin: boolean;
};

const escapar = (k: string) => k.replace(/~/g, '~0').replace(/\//g, '~1');
const tipoDe = (s: EsquemaJson) => (Array.isArray(s.type) ? s.type.find(t => t !== 'null') : s.type);

/** Las hojas del esquema de un documento, en el orden del contrato. */
export function camposDe(esquema: EsquemaJson): CampoTexto[] {
    const out: CampoTexto[] = [];
    const visitar = (s: EsquemaJson, puntero: string, grupo: string | undefined, obligatorio: boolean, admin: boolean) => {
        const esAdmin = admin || s['x-permiso'] === 'administrar';
        const t = tipoDe(s);
        if (s['x-formato'] === 'medio') {
            out.push({ puntero, titulo: s.title || puntero, ayuda: s.description, grupo, obligatorio, admin: esAdmin, tipo: 'medio', anchoMin: s['x-ancho-min'] ?? 800 });
            return;
        }
        if (t === 'object' && s.properties) {
            const g = puntero ? s.title || grupo : grupo;
            for (const [k, sub] of Object.entries(s.properties)) visitar(sub, `${puntero}/${escapar(k)}`, g, (s.required || []).includes(k), esAdmin);
            return;
        }
        if (t === 'array' && s.prefixItems) {
            s.prefixItems.forEach((sub, i) => visitar(sub, `${puntero}/${i}`, sub.title || s.title || grupo, true, esAdmin));
            return;
        }
        const base = { puntero, titulo: s.title || puntero, ayuda: s.description, grupo, obligatorio, admin: esAdmin };
        if (t === 'array' && s.items && tipoDe(s.items) === 'string') {
            out.push({ ...base, tipo: 'lista', max: s.items.maxLength, patron: s.items.pattern, minItems: s.minItems, maxItems: s.maxItems });
            return;
        }
        if (s.enum) out.push({ ...base, tipo: 'opcion', opciones: s.enum });
        else if (t === 'integer' || t === 'number') out.push({ ...base, tipo: 'entero', min: s.minimum, max: s.maximum });
        else if (t === 'boolean') out.push({ ...base, tipo: 'booleano' });
        else out.push({ ...base, tipo: 'texto', max: s.maxLength, patron: s.pattern, pendienteSiVacio: (s.minLength ?? 0) === 0 });
    };
    visitar(esquema, '', undefined, true, false);
    return out;
}

const partes = (puntero: string) => puntero.slice(1).split('/').map(p => p.replace(/~1/g, '/').replace(/~0/g, '~'));

export function leer(valor: unknown, puntero: string): Valor | undefined {
    let v: unknown = valor;
    for (const p of partes(puntero)) {
        if (v === null || typeof v !== 'object' || !Object.prototype.hasOwnProperty.call(v, p)) return undefined;
        v = (v as Record<string, unknown>)[p];
    }
    return v as Valor;
}

export function escribir<T>(valor: T, puntero: string, nuevo: Valor): T {
    const raiz = structuredClone(valor ?? {}) as Record<string, unknown>;
    const ps = partes(puntero);
    let v: Record<string, unknown> = raiz;
    ps.slice(0, -1).forEach((p, i) => {
        if (v[p] === null || typeof v[p] !== 'object') v[p] = /^\d+$/.test(ps[i + 1]) ? [] : {};
        v = v[p] as Record<string, unknown>;
    });
    v[ps[ps.length - 1]] = nuevo;
    return raiz as T;
}

/** Los textos pendientes (vacíos que el sitio muestra como [PENDIENTE]) de un documento. */
export const pendientesDe = (campos: CampoTexto[], valores: unknown) =>
    campos.filter(c => c.pendienteSiVacio && (leer(valores, c.puntero) ?? '') === '');

/** Los cambios de `borrador` contra `original` (lo guardado), solo en los campos del formulario (no las fotos). */
export function cambiosEntre(original: unknown, borrador: unknown, campos: CampoTexto[]) {
    return campos
        .filter(c => c.tipo !== 'medio')
        .map(c => ({ ruta: c.puntero, antes: leer(original, c.puntero) ?? null, despues: leer(borrador, c.puntero) ?? null }))
        .filter(c => JSON.stringify(c.antes) !== JSON.stringify(c.despues));
}

/** Qué le pasa a un valor antes de guardarlo (la misma regla que el backend, para avisar al escribir). */
export function problemaDe(c: CampoTexto, v: Valor | undefined): string | null {
    if (c.tipo === 'medio') return null;
    if (c.tipo === 'lista') {
        const lista = Array.isArray(v) ? v : [];
        if (c.minItems !== undefined && lista.length < c.minItems) return `Al menos ${c.minItems} ítem${c.minItems === 1 ? '' : 's'}.`;
        if (c.maxItems !== undefined && lista.length > c.maxItems) return `Máximo ${c.maxItems} ítems.`;
        const i = lista.findIndex(x => problemaDe({ ...c, tipo: 'texto', pendienteSiVacio: false }, x) !== null);
        return i < 0 ? null : `Ítem ${i + 1}: ${problemaDe({ ...c, tipo: 'texto', pendienteSiVacio: false }, lista[i])}`;
    }
    if (v === undefined || v === null || v === '') return c.obligatorio && !c.pendienteSiVacio ? 'Falta (no sale al sitio hasta completarlo).' : null;
    if (c.tipo === 'texto' && typeof v === 'string') {
        if (/[\r\n]/.test(v) || v !== v.trim()) return 'Una sola línea, sin espacios al principio ni al final.';
        if (c.max && [...v].length > c.max) return `Máximo ${c.max} caracteres.`;
        if (c.patron && !new RegExp(c.patron).test(v)) return 'No tiene el formato pedido.';
    }
    if (c.tipo === 'entero') {
        if (typeof v !== 'number' || !Number.isInteger(v)) return 'Tiene que ser un número entero.';
        if (c.min !== undefined && v < c.min) return `Mínimo ${c.min}.`;
        if (c.max !== undefined && v > c.max) return `Máximo ${c.max}.`;
    }
    return null;
}

/**
 * Lo que el puente del sitio necesita de un documento para editarlo en el lugar (editor visual, etapa B): el largo
 * máximo de cada campo de TEXTO (solo esos se escriben en el sitio) y los que esta persona no puede cambiar.
 */
export function paraPuente(campos: CampoTexto[], valores: Record<string, unknown>, { editar, administrar }: { editar: boolean; administrar: boolean }) {
    const max: Record<string, number> = {};
    const bloqueados: string[] = [];
    for (const c of campos) {
        const bloqueado = !editar || (c.admin && !administrar);
        // Una lista se escribe en el lugar ítem por ítem (su índice); agregar o quitar va por el panel.
        const punteros = c.tipo === 'texto' ? [c.puntero]
            : c.tipo === 'lista' ? (Array.isArray(leer(valores, c.puntero)) ? (leer(valores, c.puntero) as string[]).map((_, i) => `${c.puntero}/${i}`) : [])
                : [];
        for (const p of punteros) {
            max[p] = c.max ?? 200;
            if (bloqueado) bloqueados.push(p);
        }
    }
    return { valores, max, bloqueados };
}

/**
 * El campo del formulario al que apunta un puntero que manda el sitio: el campo mismo o, en una lista, uno de sus
 * ítems (`/categorias/vehiculos/items/2` → la lista, índice 2). null si el contrato no lo declara.
 */
export function campoDePuntero(campos: CampoTexto[], puntero: string): { campo: CampoTexto; indice: number | null } | null {
    const exacto = campos.find(c => c.puntero === puntero);
    if (exacto) return { campo: exacto, indice: null };
    const m = puntero.match(/^(.*)\/(0|[1-9]\d{0,2})$/);
    const lista = m && campos.find(c => c.tipo === 'lista' && c.puntero === m[1]);
    return lista ? { campo: lista, indice: Number(m![2]) } : null;
}
