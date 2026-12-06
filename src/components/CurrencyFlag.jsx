import React, { useId } from "react";

export default function CurrencyFlag({ currencyId = "ARS", size = 18, className = "" }) {
  const clipId = useId();
  const code = String(currencyId || "ARS").toUpperCase();
  const width = Number(size) || 18;
  const height = Math.round(width * 0.72);

  const renderFlagGraphic = () => {
    switch (code) {
      case "ARS":
        return (
          <>
            <rect width="28" height="20" fill="#74ACDF" />
            <rect y="6.6" width="28" height="6.8" fill="#FFFFFF" />
            <circle cx="14" cy="10" r="2.2" fill="#F6B40E" />
          </>
        );
      case "USD":
        return (
          <>
            <rect width="28" height="20" fill="#FFFFFF" />
            <rect y="0" width="28" height="2.8" fill="#B22234" />
            <rect y="5.6" width="28" height="2.8" fill="#B22234" />
            <rect y="11.2" width="28" height="2.8" fill="#B22234" />
            <rect y="16.8" width="28" height="3.2" fill="#B22234" />
            <rect width="12.5" height="11.2" fill="#3C3B6E" />
            <circle cx="3.5" cy="3.2" r="0.8" fill="#FFFFFF" />
            <circle cx="6.5" cy="3.2" r="0.8" fill="#FFFFFF" />
            <circle cx="9.5" cy="3.2" r="0.8" fill="#FFFFFF" />
            <circle cx="5" cy="5.8" r="0.8" fill="#FFFFFF" />
            <circle cx="8" cy="5.8" r="0.8" fill="#FFFFFF" />
            <circle cx="3.5" cy="8.4" r="0.8" fill="#FFFFFF" />
            <circle cx="6.5" cy="8.4" r="0.8" fill="#FFFFFF" />
            <circle cx="9.5" cy="8.4" r="0.8" fill="#FFFFFF" />
          </>
        );
      case "EUR":
        return (
          <>
            <rect width="28" height="20" fill="#003399" />
            <circle cx="14" cy="4.2" r="0.9" fill="#FFCC00" />
            <circle cx="17.8" cy="5.8" r="0.9" fill="#FFCC00" />
            <circle cx="19.5" cy="10" r="0.9" fill="#FFCC00" />
            <circle cx="17.8" cy="14.2" r="0.9" fill="#FFCC00" />
            <circle cx="14" cy="15.8" r="0.9" fill="#FFCC00" />
            <circle cx="10.2" cy="14.2" r="0.9" fill="#FFCC00" />
            <circle cx="8.5" cy="10" r="0.9" fill="#FFCC00" />
            <circle cx="10.2" cy="5.8" r="0.9" fill="#FFCC00" />
          </>
        );
      case "BRL":
        return (
          <>
            <rect width="28" height="20" fill="#009B3A" />
            <polygon points="14,2.5 25,10 14,17.5 3,10" fill="#FEDF00" />
            <circle cx="14" cy="10" r="3.8" fill="#002776" />
          </>
        );
      case "MXN":
        return (
          <>
            <rect x="0" width="9.4" height="20" fill="#006847" />
            <rect x="9.3" width="9.4" height="20" fill="#FFFFFF" />
            <rect x="18.6" width="9.4" height="20" fill="#CE1126" />
            <circle cx="14" cy="10" r="2" fill="#8B5E34" />
          </>
        );
      case "CLP":
        return (
          <>
            <rect y="0" width="28" height="10" fill="#FFFFFF" />
            <rect y="10" width="28" height="10" fill="#D52B1E" />
            <rect width="11" height="10" fill="#0039A6" />
            <circle cx="5.5" cy="5" r="2" fill="#FFFFFF" />
          </>
        );
      case "COP":
        return (
          <>
            <rect y="0" width="28" height="10" fill="#FCD116" />
            <rect y="10" width="28" height="5" fill="#003893" />
            <rect y="15" width="28" height="5" fill="#CE1126" />
          </>
        );
      case "PEN":
        return (
          <>
            <rect x="0" width="9.4" height="20" fill="#D91023" />
            <rect x="9.3" width="9.4" height="20" fill="#FFFFFF" />
            <rect x="18.6" width="9.4" height="20" fill="#D91023" />
          </>
        );
      case "UYU":
        return (
          <>
            <rect width="28" height="20" fill="#FFFFFF" />
            <rect y="4.2" width="28" height="2.4" fill="#0038A8" />
            <rect y="9" width="28" height="2.4" fill="#0038A8" />
            <rect y="13.8" width="28" height="2.4" fill="#0038A8" />
            <rect width="10.5" height="9.2" fill="#FFFFFF" />
            <circle cx="5.2" cy="4.6" r="2.3" fill="#FCD116" />
          </>
        );
      case "USDT":
        return (
          <>
            <rect width="28" height="20" fill="#26A17B" />
            <rect x="8.5" y="4.5" width="11" height="2.2" rx="0.6" fill="#FFFFFF" />
            <rect x="12.8" y="6.2" width="2.4" height="9.3" rx="0.6" fill="#FFFFFF" />
            <ellipse cx="14" cy="10.4" rx="5.2" ry="1.5" fill="none" stroke="#FFFFFF" strokeWidth="1.3" />
          </>
        );
      default:
        return (
          <>
            <rect width="28" height="20" fill="#334155" />
            <circle cx="14" cy="10" r="4" fill="#94A3B8" />
          </>
        );
    }
  };

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 28 20"
      aria-hidden="true"
      className={`d-inline-block flex-shrink-0 align-middle ${className}`}
      style={{
        borderRadius: "3px",
        boxShadow: "0 0 0 1px rgba(148, 163, 184, 0.35)"
      }}
    >
      <defs>
        <clipPath id={clipId}>
          <rect width="28" height="20" rx="2.5" ry="2.5" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>{renderFlagGraphic()}</g>
    </svg>
  );
}
