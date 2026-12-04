import React from "react";

export default function CategoryChipSelector({
  categories = [],
  selectedId,
  onSelect,
  disabled = false
}) {
  return (
    <div className="d-flex flex-wrap gap-1">
      {categories.map((cat) => {
        const isSelected = selectedId === cat.id;
        return (
          <button
            key={cat.id}
            type="button"
            aria-pressed={isSelected}
            disabled={disabled}
            className={`btn btn-sm px-2 py-1 rounded-pill d-inline-flex align-items-center gap-1 small transition-all ${
              isSelected ? "fw-bold border-2 shadow-sm" : "opacity-85"
            }`}
            style={{
              backgroundColor: isSelected ? cat.bg : "var(--bg-card-alt)",
              color: isSelected ? cat.color : "var(--text-main)",
              borderColor: isSelected ? cat.border : "var(--border-subtle)",
              fontSize: "0.8rem"
            }}
            onClick={() => onSelect(cat.id)}
          >
            <i className={`bi ${cat.icon}`} style={{ color: isSelected ? cat.color : "var(--text-muted)" }}></i>
            <span>{cat.nombre.split(" ")[0]}</span>
          </button>
        );
      })}
    </div>
  );
}
