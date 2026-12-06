import React, { useState, useRef, useEffect } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { usePrivacy } from "../context/PrivacyContext";
import { useSecurity } from "../context/SecurityContext";
import { useVencimientos } from "../context/VencimientosContext";
import { usePowerBiExport } from "../context/PowerBiExportContext";
import { useSubscription } from "../context/SubscriptionContext";
import { useCurrency } from "../context/CurrencyContext";
import { useToast } from "../context/ToastContext";
import { useDolar } from "../hooks/useDolar";
import { logActivity } from "../services/auditService";
import { getUserEmail } from "../services/dbService";
import { formatoMoneda } from "../utils/formatters";
import FinTrackLogo from "./FinTrackLogo";
import CurrencyFlag from "./CurrencyFlag";

export default function Navbar() {
  const { user, isDemo, logout } = useAuth();
  const { openCustomizeModal } = useTheme();
  const { isPrivate, togglePrivacy } = usePrivacy();
  const { lockScreen, openAuditModal } = useSecurity();
  const { blue, oficial, mep, getRate, refresh: refreshDolar } = useDolar();
  const { vencidos, porVencer, openVencimientosModal } = useVencimientos();
  const { openPowerBiExport } = usePowerBiExport();
  const { subscription, openSubscriptionModal } = useSubscription();
  const { showToast } = useToast();
  const { 
    monedaPrincipal, 
    monedaInfo, 
    activeComparisonCurrency, 
    comparisonCurrencyInfo, 
    openCurrencyModal 
  } = useCurrency();
  const [isOpen, setIsOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [imgError, setImgError] = useState(false);
  const navbarRef = useRef(null);
  const userMenuRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserMenuOpen(false);
      }
      if (navbarRef.current && !navbarRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setUserMenuOpen(false);
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  if (!user) return null;

  const handleLogout = async () => {
    try {
      await logActivity(user?.uid, isDemo, {
        action: "CIERRE_SESION",
        category: "SEGURIDAD",
        details: "Cierre de sesión de usuario"
      });
      await logout();
      navigate("/");
    } catch (error) {
      console.error("Error al cerrar sesión:", error);
      showToast("Hubo un problema al cerrar sesión.", "error");
    }
  };

  const closeMenu = () => {
    setIsOpen(false);
    setUserMenuOpen(false);
  };

  const nombreUsuario = user?.displayName || (isDemo ? "Daniela" : (user?.email?.split("@")[0] || "Usuario"));
  const nombreCorto = user?.displayName 
    ? user.displayName.split(" ")[0] 
    : (user?.email 
        ? (() => {
            const raw = user.email.split("@")[0].split(".")[0].replace(/[0-9]/g, "");
            return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : user.email.split("@")[0];
          })() 
        : (isDemo ? "Daniela" : "Usuario"));
  const inicial = nombreCorto.charAt(0).toUpperCase();
  const userPhoto = !isDemo ? user?.photoURL : null;
  const alertasCount = (vencidos?.length || 0) + (porVencer?.length || 0);
  const hasVencidos = (vencidos?.length || 0) > 0;

  return (
    <nav className="navbar navbar-expand-lg" id="navbar" ref={navbarRef}>
      <div className="container-fluid">
        <div className="d-flex align-items-center gap-1 gap-sm-2">
          <Link className="navbar-brand d-flex align-items-center me-1" to="/" onClick={closeMenu}>
            <FinTrackLogo size={30} showText={true} />
          </Link>

          {(() => {
            const rateComp = getRate ? getRate(activeComparisonCurrency) : (blue?.venta || 1550);
            const isARS = activeComparisonCurrency === "ARS";
            return (
              <button 
                type="button"
                className="navbar-dolar-pill d-flex align-items-center gap-1 gap-sm-2 text-nowrap"
                title={isARS 
                  ? `Cotizaciones Dólar en Argentina:\n• Dólar Blue: $${blue.venta.toLocaleString('es-AR')}\n• Oficial: $${oficial.venta.toLocaleString('es-AR')}\n• MEP: $${mep.venta.toLocaleString('es-AR')}\n\nHaz clic para ver comparativa o cambiar divisa`
                  : `Cotización en tiempo real:\n• 1 USD = ${formatoMoneda(rateComp, activeComparisonCurrency)} (${comparisonCurrencyInfo?.nombre})\n\nHaz clic para cambiar moneda o ver comparativa`
                }
                aria-label={isARS ? `Dólar Blue: $${blue.venta.toLocaleString('es-AR')}` : `1 USD = ${formatoMoneda(rateComp, activeComparisonCurrency)}`}
                onClick={() => openCurrencyModal("comparativa")}
              >
                <span className="dot dot-dolar-pulse"></span>
                <span className="small fw-semibold text-muted d-none d-sm-inline">USD</span>
                <strong className="text-dolar-value">
                  {isARS ? `$${blue.venta.toLocaleString("es-AR")}` : formatoMoneda(rateComp, activeComparisonCurrency)}
                </strong>
              </button>
            );
          })()}

          <button
            type="button"
            className="navbar-dolar-pill d-none d-sm-flex align-items-center gap-1 border-0 shadow-sm text-nowrap"
            style={{ cursor: "pointer", background: "var(--bg-card)" }}
            onClick={() => openCurrencyModal("principal")}
            title={`Moneda principal de cuenta: ${monedaInfo?.nombre}. Clic para cambiar.`}
            aria-label={`Moneda principal: ${monedaInfo?.nombre}`}
          >
            <CurrencyFlag currencyId={monedaPrincipal} size={16} />
            <span className="small fw-bold text-dark">{monedaPrincipal}</span>
          </button>
        </div>

        <div className="d-flex align-items-center gap-1 gap-sm-2 ms-auto d-lg-none">
          <button
            className={`btn btn-privacy-toggle d-flex align-items-center justify-content-center rounded-circle shadow-sm ${isPrivate ? 'active' : ''}`}
            type="button"
            onClick={togglePrivacy}
            title={isPrivate ? "Mostrar saldos" : "Ocultar saldos"}
            aria-label={isPrivate ? "Mostrar saldos" : "Ocultar saldos"}
          >
            <i className={`bi ${isPrivate ? "bi-eye-slash-fill text-warning" : "bi-eye"}`}></i>
          </button>

          <button
            className="btn btn-notification-bell d-flex align-items-center justify-content-center rounded-circle shadow-sm position-relative"
            type="button"
            onClick={openVencimientosModal}
            aria-label={alertasCount > 0 ? `${alertasCount} vencimientos pendientes` : "Sin vencimientos pendientes"}
            title={alertasCount > 0 ? `${alertasCount} vencimientos pendientes (Alt + V)` : "Sin vencimientos (Alt + V)"}
          >
            <i className={`bi ${alertasCount > 0 ? "bi-bell-fill" : "bi-bell"} ${hasVencidos ? "text-danger" : (alertasCount > 0 ? "text-warning" : "text-muted")}`}></i>
            {alertasCount > 0 && (
              <span className={`bell-badge-count ${hasVencidos ? 'bg-danger text-white bell-pulse-red' : 'bg-warning text-dark'}`}>
                {alertasCount}
              </span>
            )}
          </button>

          <button 
            className="navbar-toggler border-0 p-1 ms-1" 
            type="button" 
            onClick={() => setIsOpen(!isOpen)}
            aria-controls="navbarSupportedContent" 
            aria-expanded={isOpen} 
            aria-label="Toggle navigation"
          >
            <i className={`bi ${isOpen ? "bi-x-lg" : "bi-list"} fs-2`}></i>
          </button>
        </div>

        <div className={`collapse navbar-collapse ${isOpen ? "show" : ""}`} id="navbarSupportedContent">
          <ul className="navbar-nav d-none d-md-flex ms-auto mb-2 mb-lg-0 align-items-lg-center gap-lg-1">
            <li className="nav-item">
              <NavLink className="nav-link d-inline-flex align-items-center text-nowrap" to="/gastos/consultar" onClick={closeMenu}>
                <i className="bi bi-arrow-down-circle text-danger me-1"></i>
                <span>Gastos</span>
              </NavLink>
            </li>

            <li className="nav-item">
              <NavLink className="nav-link d-inline-flex align-items-center text-nowrap" to="/ingresos/consultar" onClick={closeMenu}>
                <i className="bi bi-arrow-up-circle text-success me-1"></i>
                <span>Ingresos</span>
              </NavLink>
            </li>

            <li className="nav-item">
              <NavLink className="nav-link d-inline-flex align-items-center text-nowrap" to="/ahorros" onClick={closeMenu}>
                <i className="bi bi-piggy-bank me-1 text-warning"></i>
                <span>Ahorros</span>
              </NavLink>
            </li>

            <li className="nav-item">
              <NavLink className="nav-link d-inline-flex align-items-center text-nowrap" to="/resumen" onClick={closeMenu}>
                <i className="bi bi-bar-chart-line me-1 text-primary"></i>
                <span>Resumen</span>
              </NavLink>
            </li>

            <li className="nav-item">
              <NavLink className="nav-link d-inline-flex align-items-center text-nowrap" to="/calendario" onClick={closeMenu}>
                <i className="bi bi-calendar3 me-1 text-info"></i>
                <span>Calendario</span>
              </NavLink>
            </li>
          </ul>

          <div className="d-none d-lg-flex align-items-center gap-2 ms-lg-3">
            {subscription && (
              <button
                className={`btn btn-subscription-badge text-nowrap d-flex align-items-center gap-1 rounded-pill px-2 py-1 shadow-sm subscription-${subscription.badgeVariant}`}
                type="button"
                onClick={openSubscriptionModal}
                title="Estado de tu cuenta FinTrack (Clic para ver planes)"
              >
                <i className={`bi ${subscription.hasAds ? 'bi-megaphone text-secondary' : (subscription.isExpired ? 'bi-exclamation-triangle-fill text-danger' : (subscription.status === 'active' ? 'bi-patch-check-fill text-success' : 'bi-clock-history text-primary'))}`}></i>
                <span className="subscription-badge-text text-nowrap fw-semibold small">{subscription.badgeText}</span>
              </button>
            )}

            <button
              className="btn btn-notification-bell d-flex align-items-center justify-content-center rounded-circle shadow-sm position-relative"
              type="button"
              onClick={openVencimientosModal}
              title={alertasCount > 0 ? `${alertasCount} vencimientos pendientes (Alt + V)` : "Sin vencimientos pendientes (Alt + V)"}
              aria-label={alertasCount > 0 ? `${alertasCount} vencimientos pendientes` : "Sin vencimientos pendientes"}
            >
              <i className={`bi ${alertasCount > 0 ? "bi-bell-fill" : "bi-bell"} ${hasVencidos ? "text-danger" : (alertasCount > 0 ? "text-warning" : "text-muted")}`}></i>
              {alertasCount > 0 && (
                <span className={`bell-badge-count ${hasVencidos ? 'bg-danger text-white bell-pulse-red' : 'bg-warning text-dark'}`}>
                  {alertasCount}
                </span>
              )}
            </button>

            <button
              className={`btn btn-privacy-toggle d-flex align-items-center justify-content-center rounded-circle shadow-sm ${isPrivate ? 'active' : ''}`}
              type="button"
              onClick={togglePrivacy}
              title={isPrivate ? "Mostrar saldos (Alt + P)" : "Ocultar saldos (Modo privacidad - Alt + P)"}
              aria-label="Alternar privacidad de saldos"
            >
              <i className={`bi ${isPrivate ? "bi-eye-slash-fill text-warning" : "bi-eye"}`}></i>
            </button>

            <div className="position-relative" ref={userMenuRef}>
              <button
                className="btn btn-user-profile d-flex align-items-center gap-2 rounded-pill px-2 py-1 shadow-sm text-nowrap"
                type="button"
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                title="Opciones de cuenta y personalización"
                aria-expanded={userMenuOpen}
                aria-haspopup="true"
                aria-label="Menú de opciones de cuenta y personalización"
              >
                {userPhoto && !imgError ? (
                  <img 
                    src={userPhoto} 
                    alt={nombreCorto} 
                    referrerPolicy="no-referrer"
                    className="user-avatar-img"
                    onError={() => setImgError(true)}
                  />
                ) : (
                  <span className="user-avatar-badge">{inicial}</span>
                )}
                <span className="user-name-text fw-semibold small text-truncate" style={{ maxWidth: "110px" }}>{nombreCorto}</span>
                <i className="bi bi-chevron-down text-muted" style={{ fontSize: "0.75rem" }}></i>
              </button>

              {userMenuOpen && (
                <ul 
                  className="dropdown-menu dropdown-menu-end shadow-lg rounded-4 p-2 border show" 
                  style={{ minWidth: "220px", position: "absolute", top: "115%", right: 0, zIndex: 1050 }}
                >
                  <li className="px-3 py-2 border-bottom mb-1">
                    <div className="d-flex align-items-center gap-2">
                      {userPhoto && !imgError ? (
                        <img 
                          src={userPhoto} 
                          alt={nombreUsuario} 
                          referrerPolicy="no-referrer"
                          className="user-avatar-img"
                          onError={() => setImgError(true)}
                        />
                      ) : (
                        <span className="user-avatar-badge">{inicial}</span>
                      )}
                      <div>
                        <div className="fw-bold small dropdown-user-name">{nombreUsuario}</div>
                        <div className="text-muted" style={{ fontSize: "0.75rem" }}>
                          {isDemo ? "Modo Demo activo" : (getUserEmail(user) || "daniela.cabrera5071@gmail.com")}
                        </div>
                      </div>
                    </div>
                    {subscription && (
                      <div className="mt-2 pt-2 border-top">
                        <div className="d-flex align-items-center justify-content-between mb-1">
                          <span className="text-muted fw-semibold" style={{ fontSize: "0.7rem" }}>
                            {subscription.isAdmin ? "CUENTA ADMIN" : (subscription.status === "active" ? "PLAN PRO" : "PRUEBA 60 DÍAS")}
                          </span>
                          <span className={`badge rounded-pill ${subscription.isExpired ? 'bg-danger text-white' : (subscription.status === 'active' ? 'bg-success text-white' : (subscription.daysLeft <= 7 ? 'bg-warning text-dark' : 'bg-primary text-white'))}`} style={{ fontSize: "0.68rem" }}>
                            {subscription.badgeText}
                          </span>
                        </div>
                        {subscription.status === "trial" && !subscription.isAdmin && (
                          <div className="progress my-1" style={{ height: "4px" }}>
                            <div 
                              className={`progress-bar ${subscription.daysLeft <= 7 ? 'bg-warning' : 'bg-primary'}`} 
                              style={{ width: `${subscription.percentUsed}%` }}
                            ></div>
                          </div>
                        )}
                        <button 
                          className="btn btn-sm btn-outline-primary w-100 rounded-pill py-1 mt-1 fw-semibold d-flex align-items-center justify-content-center gap-1"
                          style={{ fontSize: "0.74rem" }}
                          onClick={() => { setUserMenuOpen(false); openSubscriptionModal(); }}
                        >
                          <i className="bi bi-shield-check"></i>
                          <span>{subscription.isAdmin ? "Gestionar cuenta Admin" : (subscription.status === "active" ? "Gestionar plan" : "Ver planes Pro")}</span>
                        </button>
                      </div>
                    )}
                  </li>

                  <li>
                    <button 
                      className="dropdown-item d-flex align-items-center justify-content-between py-2 rounded-3 user-menu-item"
                      onClick={() => { togglePrivacy(); setUserMenuOpen(false); }}
                    >
                      <div className="d-flex align-items-center gap-2">
                        <i className={`bi ${isPrivate ? "bi-eye-slash-fill text-warning" : "bi-eye text-primary"}`}></i>
                        <span>Modo privacidad</span>
                      </div>
                      <span className={`badge rounded-pill ${isPrivate ? 'bg-warning text-dark' : 'bg-secondary bg-opacity-25 text-secondary'}`} style={{ fontSize: "0.68rem" }}>
                        {isPrivate ? "Activo" : "Off"}
                      </span>
                    </button>
                  </li>

                  <li>
                    <button 
                      className="dropdown-item d-flex align-items-center justify-content-between py-2 rounded-3 user-menu-item"
                      onClick={() => { setUserMenuOpen(false); openCurrencyModal(); }}
                      title="Configurar moneda principal y divisas de Latinoamérica"
                    >
                      <div className="d-flex align-items-center gap-2">
                        <i className="bi bi-cash-coin text-success"></i>
                        <span>Moneda y divisas</span>
                      </div>
                      <span className="badge badge-theme-neutral small d-inline-flex align-items-center gap-1">
                        <CurrencyFlag currencyId={monedaPrincipal} size={14} />
                        <span>{monedaPrincipal}</span>
                      </span>
                    </button>
                  </li>

                  <li>
                    <button 
                      className="dropdown-item d-flex align-items-center gap-2 py-2 rounded-3 user-menu-item"
                      onClick={() => { setUserMenuOpen(false); openCustomizeModal(); }}
                    >
                      <i className="bi bi-palette2 text-primary"></i>
                      <span>Personalizar tema</span>
                    </button>
                  </li>

                  <li>
                    <button 
                      className="dropdown-item d-flex align-items-center gap-2 py-2 rounded-3 user-menu-item"
                      onClick={() => { setUserMenuOpen(false); lockScreen(); }}
                      title="Bloquear pantalla temporalmente"
                    >
                      <i className="bi bi-shield-lock text-warning"></i>
                      <span>Bloquear pantalla</span>
                    </button>
                  </li>

                  <li>
                    <button 
                      className="dropdown-item d-flex align-items-center gap-2 py-2 rounded-3 user-menu-item"
                      onClick={() => { setUserMenuOpen(false); openAuditModal(); }}
                      title="Copias de seguridad y bitácora de auditoría"
                    >
                      <i className="bi bi-shield-shaded text-success"></i>
                      <span>Auditoría y respaldos</span>
                    </button>
                  </li>

                  <li>
                    <button 
                      className="dropdown-item d-flex align-items-center gap-2 py-2 rounded-3 user-menu-item"
                      onClick={() => { setUserMenuOpen(false); openPowerBiExport(); }}
                      title="Exportar dataset y fórmulas DAX para Microsoft Power BI y Excel"
                    >
                      <i className="bi bi-file-earmark-bar-graph-fill text-warning"></i>
                      <span>Power BI y Excel Hub</span>
                    </button>
                  </li>

                  <li><hr className="dropdown-divider my-1 opacity-50" /></li>

                  <li>
                    <button 
                      className="dropdown-item d-flex align-items-center gap-2 py-2 rounded-3 text-danger"
                      onClick={() => { setUserMenuOpen(false); handleLogout(); }}
                    >
                      <i className="bi bi-box-arrow-right"></i>
                      <span>{isDemo ? "Salir del Demo" : "Cerrar sesión"}</span>
                    </button>
                  </li>
                </ul>
              )}
            </div>
          </div>

          <div className="d-lg-none mt-2 pt-2 border-top mobile-drawer-body">
            <div className="mobile-drawer-profile-card p-2 px-3 rounded-4 border mb-2 d-flex align-items-center justify-content-between gap-2">
              <div className="d-flex align-items-center gap-2 min-width-0">
                {userPhoto && !imgError ? (
                  <img 
                    src={userPhoto} 
                    alt={nombreUsuario} 
                    referrerPolicy="no-referrer"
                    className="user-avatar-img flex-shrink-0"
                    onError={() => setImgError(true)}
                  />
                ) : (
                  <span className="user-avatar-badge flex-shrink-0">{inicial}</span>
                )}
                <div className="min-width-0">
                  <div className="fw-bold small dropdown-user-name text-truncate">{nombreUsuario}</div>
                  <div className="text-muted text-truncate" style={{ fontSize: "0.72rem" }}>
                    {isDemo ? "Modo Demo activo" : (getUserEmail(user) || "Cuenta FinTrack")}
                  </div>
                </div>
              </div>

              {subscription && (
                <button
                  type="button"
                  className={`badge border-0 rounded-pill px-2 py-1 flex-shrink-0 ${subscription.hasAds ? 'bg-secondary text-white' : (subscription.isExpired ? 'bg-danger text-white' : (subscription.status === 'active' ? 'bg-success text-white' : (subscription.daysLeft <= 7 ? 'bg-warning text-dark' : 'bg-primary text-white')))}`}
                  style={{ fontSize: "0.7rem" }}
                  onClick={() => { closeMenu(); openSubscriptionModal(); }}
                >
                  {subscription.badgeText}
                </button>
              )}
            </div>

            <div className="row g-2 mb-2 d-md-none">
              <div className="col-6">
                <NavLink
                  to="/resumen"
                  onClick={closeMenu}
                  className={({ isActive }) => `mobile-drawer-tile text-decoration-none ${isActive ? "active" : ""}`}
                >
                  <i className="bi bi-bar-chart-line text-primary"></i>
                  <span>Resumen anual</span>
                </NavLink>
              </div>
              <div className="col-6">
                <NavLink
                  to="/calendario"
                  onClick={closeMenu}
                  className={({ isActive }) => `mobile-drawer-tile text-decoration-none ${isActive ? "active" : ""}`}
                >
                  <i className="bi bi-calendar3 text-info"></i>
                  <span>Calendario</span>
                </NavLink>
              </div>
              <div className="col-6">
                <button
                  type="button"
                  className="mobile-drawer-tile w-100"
                  onClick={() => { closeMenu(); openVencimientosModal(); }}
                >
                  <i className={`bi ${alertasCount > 0 ? "bi-bell-fill text-warning" : "bi-bell text-muted"}`}></i>
                  <span>Vencimientos{alertasCount > 0 ? ` (${alertasCount})` : ""}</span>
                </button>
              </div>
              <div className="col-6">
                <button
                  type="button"
                  className="mobile-drawer-tile w-100"
                  onClick={() => { closeMenu(); openCurrencyModal("principal"); }}
                >
                  <CurrencyFlag currencyId={monedaPrincipal} size={16} />
                  <span>Moneda ({monedaPrincipal})</span>
                </button>
              </div>
            </div>

            <div className="mobile-menu-group rounded-4 border overflow-hidden mb-2">
              {subscription && (
                <button
                  type="button"
                  className="mobile-menu-row"
                  onClick={() => { closeMenu(); openSubscriptionModal(); }}
                >
                  <span className="d-flex align-items-center gap-2">
                    <i className="bi bi-shield-check text-primary"></i>
                    <span>{subscription.isAdmin ? "Gestionar cuenta Admin" : "Planes y suscripción"}</span>
                  </span>
                  <i className="bi bi-chevron-right text-muted small"></i>
                </button>
              )}
              <button
                type="button"
                className="mobile-menu-row"
                onClick={() => { closeMenu(); openCustomizeModal(); }}
              >
                <span className="d-flex align-items-center gap-2">
                  <i className="bi bi-palette2 text-primary"></i>
                  <span>Personalizar tema</span>
                </span>
                <i className="bi bi-chevron-right text-muted small"></i>
              </button>
              <button
                type="button"
                className="mobile-menu-row"
                onClick={() => { closeMenu(); openAuditModal(); }}
              >
                <span className="d-flex align-items-center gap-2">
                  <i className="bi bi-shield-shaded text-success"></i>
                  <span>Auditoría y respaldos</span>
                </span>
                <i className="bi bi-chevron-right text-muted small"></i>
              </button>
              <button
                type="button"
                className="mobile-menu-row"
                onClick={() => { closeMenu(); openPowerBiExport(); }}
              >
                <span className="d-flex align-items-center gap-2">
                  <i className="bi bi-file-earmark-bar-graph-fill text-warning"></i>
                  <span>Power BI y Excel Hub</span>
                </span>
                <i className="bi bi-chevron-right text-muted small"></i>
              </button>
              <button
                type="button"
                className="mobile-menu-row"
                onClick={() => { closeMenu(); lockScreen(); }}
              >
                <span className="d-flex align-items-center gap-2">
                  <i className="bi bi-shield-lock text-warning"></i>
                  <span>Bloquear pantalla</span>
                </span>
                <i className="bi bi-chevron-right text-muted small"></i>
              </button>
            </div>

            <button 
              type="button"
              className="btn btn-outline-danger btn-sm w-100 d-flex align-items-center justify-content-center gap-2 rounded-pill py-2 fw-semibold" 
              onClick={handleLogout}
            >
              <i className="bi bi-box-arrow-right"></i>
              <span>{isDemo ? "Salir del Demo" : "Cerrar sesión"}</span>
            </button>
          </div>

        </div>
      </div>
    </nav>
  );
}
