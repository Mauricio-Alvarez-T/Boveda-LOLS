import React, { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useOcultarAlBajar } from '../../hooks/useOcultarAlBajar';
import { pedirSalida } from '../../utils/salidaProtegida';
import { BuzonIdeas } from '../ideas/BuzonIdeas';
import { BarraPropia } from './BarraPropia';
import { TodoMovil, type GestosBaldosa } from './TodoMovil';
import { estaEnTodo, guardarPuestos, leerPuestos, ponerEnPuesto, puestoBajoElDedo, puestosDe, seccionDeRuta, type ClaveModulo } from './puestosBarra';
import { veBuzonIdeas } from './menuLateral';
import type { ItemMenu } from './useMenuPrincipal';

/** Desde cuánto movimiento es un arrastre y no un toque. */
const ARRASTRE_PX = 8;
/** El clic que llega justo después de soltar no cuenta como tocar el módulo. */
const TRAS_SOLTAR_MS = 350;

const AYUDA = 'Arrastre un módulo a la barra para dejarlo fijo';

/**
 * Navegación del celular (Marcos y Mauricio 2026-12-16, opción 9 «Su barra»; diseno.md §9.22): la barra de abajo en todas
 * las secciones y la pantalla «Todo». Solo se monta bajo 768 px; en el computador sigue el menú lateral.
 *
 * - «Todo» es un paso del historial (`state.todo`) sobre la misma dirección: el botón Atrás del teléfono lo cierra y la
 *   sección de abajo sigue como estaba (no se desmonta).
 * - Lo que la persona deja fijo se guarda en su teléfono. Con «Ver como» no se guarda nada: se mira la de partida.
 * - Mientras se arrastra no se re-renderiza por cada movimiento del dedo: lo que lleva se mueve por referencia.
 */
export const NavegacionMovil: React.FC<{
    items: ItemMenu[];
    /** Caja donde se deslizan las secciones (para esconder la barra al bajar). */
    caja: RefObject<HTMLElement | null>;
}> = ({ items, caja }) => {
    const { user, hasPermission, verComo } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const todoAbierto = estaEnTodo(location.state);
    const activa = seccionDeRuta(items, location.pathname);

    const usuario = user?.id ?? null;
    const [guardados, setGuardados] = useState<{ usuario: number | null; puestos: unknown }>({ usuario: null, puestos: null });
    if (guardados.usuario !== usuario) setGuardados({ usuario, puestos: usuario && !verComo ? leerPuestos(usuario) : null });
    const puestos = puestosDe(guardados.puestos, items.map(i => i.clave));
    const deClave = (c: ClaveModulo | null) => items.find(i => i.clave === c) ?? null;

    const barra = useRef<HTMLElement>(null);
    const fantasma = useRef<HTMLDivElement>(null);
    const gesto = useRef<{ clave: ClaveModulo; x0: number; y0: number; x: number; y: number; activo: boolean; sobre: number; cajas: DOMRect[] } | null>(null);
    const soltado = useRef(false);
    const [llevando, setLlevando] = useState<ClaveModulo | null>(null);
    const [arrastrando, setArrastrando] = useState(false);
    const [sobre, setSobre] = useState(-1);
    const [eligiendo, setEligiendo] = useState(false);
    /** El que recién quedó fijo: cae en su puesto y la ayuda lo dice. */
    const [quedo, setQuedo] = useState<ClaveModulo | null>(null);
    const [ideas, setIdeas] = useState(false);

    useOcultarAlBajar(caja, `${location.pathname}${location.search}`, todoAbierto);

    // El espacio de abajo (`--alto-barra`, `--fondo-panel`) existe solo mientras hay barra.
    useLayoutEffect(() => {
        const raiz = document.documentElement;
        raiz.classList.add('con-barra');
        return () => raiz.classList.remove('con-barra');
    }, []);

    const limpiar = () => {
        gesto.current = null;
        setLlevando(null);
        setArrastrando(false);
        setSobre(-1);
        setEligiendo(false);
    };
    // «Todo» se cerró (Atrás, o se entró a una sección): nada queda a medio elegir.
    const [estabaAbierto, setEstabaAbierto] = useState(todoAbierto);
    if (estabaAbierto !== todoAbierto) {
        setEstabaAbierto(todoAbierto);
        setLlevando(null);
        setArrastrando(false);
        setSobre(-1);
        setEligiendo(false);
        setQuedo(null);
    }

    const dejarEn = (clave: ClaveModulo, i: number) => {
        const nuevos = ponerEnPuesto(puestos, clave, i);
        setGuardados({ usuario, puestos: nuevos });
        if (usuario && !verComo) guardarPuestos(usuario, nuevos);
        setQuedo(clave);
        try { navigator.vibrate?.(12); } catch { /* sin vibración */ }
        limpiar();
    };

    const moverFantasma = () => {
        const g = gesto.current;
        if (g && fantasma.current) fantasma.current.style.transform = `translate3d(${g.x}px, ${g.y}px, 0)`;
    };
    useLayoutEffect(moverFantasma, [arrastrando]);

    const gestos: GestosBaldosa = {
        onPointerDown: (e, clave) => {
            if (eligiendo || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
            gesto.current = { clave, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, activo: false, sobre: -1, cajas: [] };
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* sin captura igual se arrastra */ }
        },
        onPointerMove: e => {
            const g = gesto.current;
            if (!g) return;
            g.x = e.clientX;
            g.y = e.clientY;
            if (!g.activo) {
                if (Math.hypot(g.x - g.x0, g.y - g.y0) < ARRASTRE_PX) return;
                g.activo = true;
                g.cajas = [...(barra.current?.querySelectorAll('[data-puesto]') ?? [])].map(el => el.getBoundingClientRect());
                setQuedo(null);
                setLlevando(g.clave);
                setArrastrando(true);
            }
            moverFantasma();
            const en = puestoBajoElDedo(g.cajas, g.x, g.y);
            if (en !== g.sobre) {
                g.sobre = en;
                setSobre(en);
            }
        },
        onPointerUp: () => {
            const g = gesto.current;
            gesto.current = null;
            if (!g?.activo) return;
            soltado.current = true;
            window.setTimeout(() => { soltado.current = false; }, TRAS_SOLTAR_MS);
            if (g.sobre >= 0) dejarEn(g.clave, g.sobre);
            else limpiar();
        },
        onPointerCancel: () => { if (gesto.current) limpiar(); },
    };

    const cerrarTodo = () => navigate(-1);
    /** Entra a una sección. Desde «Todo» ocupa su lugar en el historial: Atrás vuelve a donde se estaba, no a «Todo». */
    const ir = (item: ItemMenu) => {
        const aqui = `${location.pathname}${location.search}`;
        if (item.path === aqui) {
            if (todoAbierto) cerrarTodo();
            else {
                // Ya está ahí: sube al comienzo, como en las demás aplicaciones.
                const panel = (caja.current ? [caja.current, ...caja.current.querySelectorAll<HTMLElement>('*')] : [])
                    .find(el => el.scrollTop > 0 && el.clientHeight >= window.innerHeight * 0.35);
                panel?.scrollTo({ top: 0, behavior: 'smooth' });
            }
            return;
        }
        // Con cambios sin guardar en la pantalla abierta, ella pregunta antes de salir (utils/salidaProtegida).
        if (pedirSalida(item.path)) return;
        navigate(item.path, { replace: todoAbierto });
    };
    const tocarBaldosa = (item: ItemMenu) => {
        if (soltado.current) return;
        if (eligiendo) {
            setLlevando(item.clave as ClaveModulo);
            return;
        }
        ir(item);
    };

    const enMano = deClave(llevando);
    const ayuda = arrastrando ? (sobre >= 0 ? 'Suelte para dejarlo aquí' : 'Llévelo hasta la barra')
        : eligiendo ? (enMano ? `Ahora toque el lugar de ${enMano.label} en la barra` : 'Toque el módulo que quiere dejar fijo')
            : quedo ? `${deClave(quedo)?.label ?? 'El módulo'} quedó en su barra` : AYUDA;
    const inicio = items.find(i => i.clave === 'inicio');
    if (!inicio) return null;

    return (
        <>
            {todoAbierto && (
                <TodoMovil
                    items={items}
                    onTocar={tocarBaldosa}
                    gestos={gestos}
                    llevando={llevando}
                    arrastrando={arrastrando}
                    eligiendo={eligiendo}
                    onElegir={() => { setQuedo(null); setLlevando(null); setEligiendo(v => !v); }}
                    ayuda={ayuda}
                    onIdea={veBuzonIdeas(hasPermission) ? () => setIdeas(true) : undefined}
                />
            )}
            <BarraPropia
                ref={barra}
                inicio={inicio}
                fijos={puestos.map(deClave).filter((i): i is ItemMenu => !!i)}
                activa={activa?.clave ?? null}
                todoAbierto={todoAbierto}
                onTodo={() => {
                    if (todoAbierto) cerrarTodo();
                    else navigate(`${location.pathname}${location.search}`, { state: { ...(location.state as object | null), todo: true } });
                }}
                onIr={(item, e) => { e.preventDefault(); ir(item); }}
                llevando={enMano}
                sobre={sobre}
                recien={quedo}
                onDejarEn={eligiendo && llevando ? i => dejarEn(llevando, i) : undefined}
            />
            {/* Lo que lleva el dedo. Va sobre la barra y no recibe toques. */}
            {arrastrando && enMano && (
                <div ref={fantasma} aria-hidden className="pointer-events-none fixed left-0 top-0 z-50 md:hidden">
                    <span className="flex h-[4.25rem] w-[4.25rem] -translate-x-1/2 -translate-y-[60%] items-center justify-center rounded-[1.4rem] bg-brand-primary text-white shadow-[var(--shadow-dense)]">
                        <enMano.icon className="h-8 w-8" />
                    </span>
                </div>
            )}
            <BuzonIdeas abierto={ideas} onCerrar={() => setIdeas(false)} />
        </>
    );
};
