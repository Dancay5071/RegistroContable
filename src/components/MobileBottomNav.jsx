import React from "react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useQuickMovement } from "../context/QuickMovementContext";

export default function MobileBottomNav() {
  const { user } = useAuth();
  const { openQuickModal } = useQuickMovement();

  if (!user) return null;

  return (
    <nav className="mobile-bottom-nav d-md-none" aria-label="Navegación móvil inferior">
      <NavLink
        to="/"
        end
        className={({ isActive }) => `mobile-bottom-nav-item ${isActive ? "active" : ""}`}
      >
        <i className="bi bi-house-door-fill"></i>
        <span>Inicio</span>
      </NavLink>

      <NavLink
        to="/gastos/consultar"
        className={({ isActive }) => `mobile-bottom-nav-item ${isActive ? "active" : ""}`}
      >
        <i className="bi bi-receipt"></i>
        <span>Gastos</span>
      </NavLink>

      <button
        type="button"
        className="mobile-bottom-nav-fab"
        onClick={() => openQuickModal("gasto")}
        aria-label="Registrar nuevo movimiento rápido"
        title="Nuevo movimiento rápido"
      >
        <i className="bi bi-plus-lg"></i>
      </button>

      <NavLink
        to="/ingresos/consultar"
        className={({ isActive }) => `mobile-bottom-nav-item ${isActive ? "active" : ""}`}
      >
        <i className="bi bi-cash-coin"></i>
        <span>Ingresos</span>
      </NavLink>

      <NavLink
        to="/ahorros"
        className={({ isActive }) => `mobile-bottom-nav-item ${isActive ? "active" : ""}`}
      >
        <i className="bi bi-piggy-bank-fill"></i>
        <span>Ahorros</span>
      </NavLink>
    </nav>
  );
}
