/**
 * Ventana «Videos nuevos» al entrar (Marcos 22-12-2026: «que todos… según su perfil de trabajo le llegue la notificación
 * de los videos nuevos… pero solo una vez que le aparezca, si quieren ver o si no cerrar ventana»). Sale una vez por
 * persona, en el celular y en el computador, con los videos de SU cargo; queda anotado en su cuenta (`avisoVideos.ts`).
 *
 * Espera a que no haya otra ventana (documentos fuera de plazo, obras sin lista, novedades…) y a que la app esté a la
 * vista. No sale en «Ver como» (es de solo lectura y la marcaría por el otro) ni dentro de Ayuda. El catálogo de videos
 * se baja solo si le toca. Si no se puede saber si ya le salió, no sale: se intenta la próxima vez que entre.
 */
import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Play, PlayCircle } from 'lucide-react';

import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { hoyChile } from '../../utils/fechaChile';
import { CLAVE_AVISO, claveLocal, listaSecciones, tituloAviso, yaEsHora, yaLeSalio } from './avisoVideos';

const EN_TEST = import.meta.env.VITE_ENTORNO === 'staging';
const leer = (clave: string) => { try { return localStorage.getItem(clave); } catch { return null; } };
const guardar = (clave: string) => { try { localStorage.setItem(clave, '1'); } catch { /* queda en su cuenta */ } };
/** Baja las portadas antes de abrir la ventana, para que no salga con recuadros en blanco (5 s como mucho). */
const bajar = (rutas: string[]) => Promise.race([
    Promise.all(rutas.map(src => new Promise<void>(listo => { const i = new Image(); i.onload = i.onerror = () => listo(); i.src = src; }))),
    new Promise(listo => { window.setTimeout(listo, 5000); }),
]);
/** Otra ventana de la app abierta (ui/Modal pinta su fondo con esta capa). */
const hayOtraVentana = () => !!document.querySelector('div.fixed.inset-0[class*="z-[1000]"]');

interface Resumen { cuantos: number; secciones: string; portadas: string[] }

export const AvisoVideosNuevos: React.FC = () => {
    const { user, hasPermission, verComo } = useAuth();
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const [resumen, setResumen] = useState<Resumen | null>(null);
    const [abierta, setAbierta] = useState(false);
    const usuarioId = user?.id;
    const enAyuda = pathname.startsWith('/ayuda');
    // Lo último de la sesión sin volver a preguntar cada vez que cambia el objeto.
    const sesion = useRef({ user, hasPermission });
    useEffect(() => { sesion.current = { user, hasPermission }; });

    useEffect(() => {
        if (usuarioId == null || verComo || !yaEsHora(hoyChile(), EN_TEST) || leer(claveLocal(usuarioId))) return;
        let vivo = true;
        (async () => {
            const { data } = await api.get<{ tutorial_id: string }[]>('/tutoriales-progreso');
            if (!vivo || !Array.isArray(data)) return;
            if (yaLeSalio(data)) { guardar(claveLocal(usuarioId)); return; }
            const [{ JOURNEYS, rutaVideo }, { conVideo, journeysVisibles }, { carpetasDeVideos }, { MENUS_NUEVOS }] = await Promise.all([
                import('./journey/journeys'), import('./journey/journeysVisibles'), import('./journey/carpetasVideos'), import('./menusNuevos'),
            ]);
            if (!vivo) return;
            const suyos = conVideo(journeysVisibles(JOURNEYS, sesion.current.hasPermission, sesion.current.user), MENUS_NUEVOS);
            if (!suyos.length) return;
            const carpetas = carpetasDeVideos(suyos);
            // Una portada por sección (hasta tres); si son menos secciones, se completa con las que siguen.
            const elegidas = [...new Set([...carpetas.map(c => c.videos[0]), ...suyos])].slice(0, 3);
            const portadas = elegidas.map(j => rutaVideo(j, 'jpg')).filter((r): r is string => !!r);
            await bajar(portadas);
            if (!vivo) return;
            setResumen({
                cuantos: suyos.length,
                secciones: listaSecciones(carpetas.map(c => c.clave)),
                portadas,
            });
        })().catch(() => { /* sin aviso esta vez; se intenta la próxima vez que entre */ });
        return () => { vivo = false; };
    }, [usuarioId, verComo]);

    // Espera su turno. Parte un poco después que las demás ventanas de entrada, para no abrirse encima.
    useEffect(() => {
        if (!resumen || abierta || usuarioId == null || enAyuda) return;
        const id = window.setInterval(() => {
            if (document.visibilityState !== 'visible' || hayOtraVentana()) return;
            window.clearInterval(id);
            guardar(claveLocal(usuarioId));
            api.put(`/tutoriales-progreso/${CLAVE_AVISO}`).catch(() => { /* queda la marca de este equipo */ });
            setAbierta(true);
        }, 1500);
        return () => window.clearInterval(id);
    }, [resumen, abierta, usuarioId, enAyuda]);

    if (!resumen || !abierta) return null;
    const cerrar = () => { setAbierta(false); setResumen(null); };
    const [centro, izq, der] = resumen.portadas;
    const foto = 'absolute top-2 aspect-[9/16] w-[86px] rounded-xl border border-border bg-card object-cover shadow-lg';

    return (
        <Modal isOpen onClose={cerrar} icon={PlayCircle} size="sm" title={tituloAviso(resumen.cuantos)}
            footer={(
                <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <Button variant="ghost" onClick={cerrar}>Cerrar</Button>
                    <Button leftIcon={<Play className="h-4 w-4 fill-current" />} onClick={() => { cerrar(); navigate('/ayuda'); }}>Ver los videos</Button>
                </div>
            )}>
            <div className="flex flex-col items-center gap-4 text-center">
                <div aria-hidden className="relative h-[172px] w-[190px]">
                    {izq && <img src={izq} alt="" width={540} height={960} className={`${foto} left-1 -rotate-[9deg]`} />}
                    {der && <img src={der} alt="" width={540} height={960} className={`${foto} right-1 rotate-[9deg]`} />}
                    {centro && <img src={centro} alt="" width={540} height={960} className={`${foto} left-[52px] z-10`} />}
                </div>
                <div className="space-y-2">
                    <p className="text-body text-brand-dark">
                        Si tienes una duda, mira cómo se hace: cada video muestra una tarea en el celular, con voz y en menos de un minuto.
                    </p>
                    <p className="text-sm text-muted-foreground">
                        {resumen.cuantos > 1 && <>Son de {resumen.secciones}. </>}Quedan siempre en el menú, en «Ayuda».
                    </p>
                </div>
            </div>
        </Modal>
    );
};

export default AvisoVideosNuevos;
