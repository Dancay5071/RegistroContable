import React, { useState, useEffect } from "react";
import { useSubscription } from "../context/SubscriptionContext";
import { useAuth } from "../context/AuthContext";
import { getRandomSponsor, logSponsorClick } from "../services/sponsorshipService";

export default function SponsorBanner({ placement = "dashboard", currentSponsorId = null }) {
  const { subscription, openSubscriptionModal } = useSubscription();
  const { user, isDemo } = useAuth();
  const [sponsor, setSponsor] = useState(null);

  useEffect(() => {
    setSponsor(getRandomSponsor(currentSponsorId));
  }, [currentSponsorId]);

  if (!subscription || subscription.isPro || !subscription.hasAds) {
    return null;
  }

  if (!sponsor) return null;

  const handleCTA = () => {
    logSponsorClick(sponsor.id, isDemo, user?.uid);
    if (sponsor.isInternalPro) {
      openSubscriptionModal();
    } else if (sponsor.link) {
      window.open(sponsor.link, "_blank", "noopener,noreferrer,sponsored");
    }
  };

  return (
    <div className={`sponsor-banner-card sponsor-${placement} p-3 rounded-4 border shadow-sm my-3 position-relative`}>
      <div className="d-flex align-items-center justify-content-between mb-2">
        <span className={`badge bg-${sponsor.badgeVariant} bg-opacity-10 text-${sponsor.badgeVariant} px-2 py-1 rounded-pill small fw-semibold d-inline-flex align-items-center gap-1`}>
          <i className="bi bi-megaphone-fill" style={{ fontSize: "0.75rem" }}></i>
          <span>{sponsor.badge}</span>
        </span>
        <button
          type="button"
          className="btn btn-link text-muted p-0 text-decoration-none small d-inline-flex align-items-center gap-1 sponsor-ad-remover-btn"
          style={{ fontSize: "0.76rem" }}
          onClick={openSubscriptionModal}
          title="Eliminar publicidad pasando a FinTrack Pro"
        >
          <i className="bi bi-shield-slash"></i>
          <span>Quitar publicidad</span>
        </button>
      </div>

      <div className="d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between gap-3">
        <div className="d-flex align-items-center gap-3">
          <div 
            className="rounded-circle d-flex align-items-center justify-content-center shadow-sm flex-shrink-0"
            style={{ width: "42px", height: "42px", backgroundColor: `${sponsor.color}18`, color: sponsor.color }}
          >
            <i className={`bi ${sponsor.icon} fs-5`}></i>
          </div>
          <div>
            <h6 className="fw-bold mb-1 text-dark sponsor-title">{sponsor.title}</h6>
            <p className="text-muted small mb-0 sponsor-desc">{sponsor.description}</p>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-sm px-3 py-2 fw-semibold rounded-pill flex-shrink-0 align-self-stretch align-self-md-center shadow-sm d-flex align-items-center justify-content-center gap-2"
          style={{ backgroundColor: sponsor.color, color: "#ffffff", border: "none" }}
          onClick={handleCTA}
        >
          <span>{sponsor.ctaText}</span>
          <i className="bi bi-arrow-right"></i>
        </button>
      </div>
    </div>
  );
}
