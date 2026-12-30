import React, { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { MainLayout } from './components/layout/MainLayout';
import { SiluetaLogin } from './components/layout/SiluetaApp';
import { CargaIsotipo } from './components/ui/CargaIsotipo';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { cargarPagina } from './paginas';
import { recordarEntrada } from './utils/entradaPorEnlace';

// Antes de que el router lea la dirección: se entró por el enlace de un WhatsApp.
recordarEntrada();

// Code-splitting: las páginas pesadas (recharts, dnd-kit, xlsx, etc.) se cargan
// al entrar a su ruta, no en el bundle inicial. Login y el layout quedan eager
// porque son el punto de entrada. `lazyWithRetry` auto-recupera el "chunk viejo
// tras deploy" (reintento + recarga única) en vez de mostrar "Algo salió mal".
// Login también va aparte (2026-10-21, celular lento): trae zod + react-hook-form (~70 KB) que quien ya
// tiene sesión —casi todas las aperturas— no necesita.
const LoginPage = lazyWithRetry(cargarPagina.login);
const Dashboard = lazyWithRetry(cargarPagina.dashboard);
const AttendancePage = lazyWithRetry(cargarPagina.asistencia);
const ConsultasPage = lazyWithRetry(cargarPagina.consultas);
const InventarioPage = lazyWithRetry(cargarPagina.inventario);
const VehiculosPage = lazyWithRetry(cargarPagina.vehiculos);
const ObrasFinalizadasPage = lazyWithRetry(cargarPagina.obrasFinalizadas);
const CentroAyudaPage = lazyWithRetry(cargarPagina.ayuda);
const SettingsPage = lazyWithRetry(cargarPagina.configuracion);
const IdeasPage = lazyWithRetry(cargarPagina.ideas);
const CostosPage = lazyWithRetry(cargarPagina.costos);
// Sitio web (mig 147): las obras de lols.cl.
const SitioWebPage = lazyWithRetry(cargarPagina.sitioWeb);
// Soporte · usuarios (2026-10-23): solo Super Administrador; el servidor lo verifica en cada petición.
const SoportePage = lazyWithRetry(cargarPagina.soporte);
// Historial de actividad (2026-12-16): sección propia; la página revisa `sistema.logs.ver` (el servidor también).
const HistorialPage = lazyWithRetry(cargarPagina.historial);

// Mientras abre (Marcos 2026-10-30, reemplaza a la silueta de la app del 29-10): el isotipo de LOLS se arma
// al centro (diseno.md §9.18). En /login sigue la silueta del formulario. El Suspense de arriba solo espera
// la pantalla de inicio de sesión (las secciones tienen el suyo, con siluetas, en MainLayout).
const PantallaInicial: React.FC = () => (window.location.pathname.startsWith('/login') ? <SiluetaLogin /> : <CargaIsotipo />);

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <CargaIsotipo />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Suspense fallback={<PantallaInicial />}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          {/* Protected Routes inside Layout */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <MainLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="asistencia" element={<AttendancePage />} />
            <Route path="consultas" element={<ConsultasPage />} />
            <Route path="inventario" element={<InventarioPage />} />
            <Route path="vehiculos" element={<VehiculosPage />} />
            <Route path="obras-finalizadas" element={<ObrasFinalizadasPage />} />
            <Route path="ayuda" element={<CentroAyudaPage />} />
            <Route path="configuracion" element={<SettingsPage />} />
            <Route path="ideas" element={<IdeasPage />} />
            <Route path="costos" element={<CostosPage />} />
            <Route path="sitio-web" element={<SitioWebPage />} />
            <Route path="soporte" element={<SoportePage />} />
            <Route path="historial" element={<HistorialPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
};

export default App;
