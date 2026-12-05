import React, { useEffect, useRef } from "react";
import {
  Chart as ChartJS,
  ArcElement,
  Tooltip,
  Legend,
  DoughnutController
} from "chart.js";
import { formatoMoneda } from "../../utils/formatters";
import { getCategoriaGasto } from "../../utils/categories";
import { useTheme } from "../../context/ThemeContext";

ChartJS.register(ArcElement, Tooltip, Legend, DoughnutController);

function getThemeColors(theme) {
  const isDark = theme === "dark";
  if (typeof window === "undefined") {
    return {
      textMain: isDark ? "#f1f5f9" : "#1e293b",
      tooltipBg: "#1e293b"
    };
  }
  const styles = getComputedStyle(document.documentElement);
  return {
    textMain: isDark ? "#f1f5f9" : (styles.getPropertyValue("--text-main").trim() || "#1e293b"),
    tooltipBg: isDark ? "#0f172a" : "#1e293b"
  };
}

export default function ExpenseCategoryChart({ gastos = [], mes = "", anio = "" }) {
  const canvasRef = useRef(null);
  const chartInstanceRef = useRef(null);
  const { theme } = useTheme();

  const categoriasMap = {};
  (gastos || []).forEach((g) => {
    const catId = g.categoria || "Otros";
    categoriasMap[catId] = (categoriasMap[catId] || 0) + (Number(g.monto) || 0);
  });

  const sortedEntries = Object.entries(categoriasMap).sort((a, b) => b[1] - a[1]);
  const MAX_VISIBLE_SLICES = 5;
  const chartEntries =
    sortedEntries.length > MAX_VISIBLE_SLICES + 1
      ? [
          ...sortedEntries.slice(0, MAX_VISIBLE_SLICES),
          [
            "__otros_agrupados__",
            sortedEntries.slice(MAX_VISIBLE_SLICES).reduce((sum, [, val]) => sum + val, 0)
          ]
        ]
      : sortedEntries;

  const labels = chartEntries.map(([id]) => id);
  const dataValues = chartEntries.map(([, val]) => val);
  const total = dataValues.reduce((a, b) => a + b, 0);

  const backgroundColors = labels.map((catId) => {
    if (catId === "__otros_agrupados__") return "rgba(148, 163, 184, 0.25)";
    return getCategoriaGasto(catId).bg || "#e2e8f0";
  });

  const borderColors = labels.map((catId) => {
    if (catId === "__otros_agrupados__") return "#64748b";
    return getCategoriaGasto(catId).color || "#475569";
  });

  useEffect(() => {
    if (!canvasRef.current || labels.length === 0) return;

    if (chartInstanceRef.current) {
      chartInstanceRef.current.destroy();
    }

    const ctx = canvasRef.current.getContext("2d");
    const { textMain, tooltipBg } = getThemeColors(theme);

    chartInstanceRef.current = new ChartJS(ctx, {
      type: "doughnut",
      data: {
        labels: labels.map((l) => (l === "__otros_agrupados__" ? "Otras categorías" : getCategoriaGasto(l).nombre)),
        datasets: [
          {
            data: dataValues,
            backgroundColor: backgroundColors,
            borderColor: borderColors,
            borderWidth: 2,
            hoverOffset: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              boxWidth: 10,
              usePointStyle: true,
              pointStyle: "circle",
              padding: 12,
              color: textMain,
              font: {
                family: "'Plus Jakarta Sans', sans-serif",
                size: 11,
                weight: "600"
              }
            }
          },
          tooltip: {
            backgroundColor: tooltipBg,
            titleColor: "#ffffff",
            bodyColor: "#ffffff",
            titleFont: { family: "'Plus Jakarta Sans', sans-serif", size: 12 },
            bodyFont: { family: "'Plus Jakarta Sans', sans-serif", size: 12 },
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              label: (context) => {
                const val = context.raw || 0;
                const pct = total > 0 ? ((val / total) * 100).toFixed(1) : 0;
                return ` ${formatoMoneda(val)} (${pct}%)`;
              }
            }
          }
        },
        cutout: "68%"
      }
    });

    return () => {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
      }
    };
  }, [gastos, theme]);

  if (labels.length === 0) {
    return (
      <div className="d-flex flex-column align-items-center justify-content-center p-4 text-center h-100">
        <i className="bi bi-pie-chart fs-1 mb-2 opacity-75" style={{ color: "var(--text-muted)" }}></i>
        <p className="small mb-0" style={{ color: "var(--text-muted)" }}>
          Sin gastos registrados en {mes} {anio} para graficar.
        </p>
      </div>
    );
  }

  const summaryLabel = `Gráfico circular de gastos de ${mes} ${anio}: total ${formatoMoneda(total)} distribuido en ${sortedEntries.length} categorías.`;

  return (
    <div className="position-relative w-100" style={{ height: "260px" }}>
      <canvas ref={canvasRef} role="img" aria-label={summaryLabel} />
    </div>
  );
}
