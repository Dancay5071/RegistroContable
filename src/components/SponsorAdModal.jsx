import React, { useState, useEffect, useRef, useCallback } from "react";
import { useAuth } from "../context/AuthContext";
import { useSubscription } from "../context/SubscriptionContext";
import { useFocusTrap } from "../hooks/useFocusTrap";
import {
  getRandomSponsor,
  getCachedAffiliateOverrides,
  loadAffiliateOverrides,
  logSponsorClick
} from "../services/sponsorshipService";

const AD_INITIAL_DELAY_MS = 25 * 1000;
const AD_COOLDOWN_MS = 3 * 60 * 1000;
const AD_RESUME_GRACE_MS = 1500;
const AD_STORAGE_KEY = "fintrack_ad_modal_last_shown";

function readLastShownTimestamp(uid) {
  try {
    const raw = sessionStorage.getItem(AD_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.uid === uid && typeof parsed.timestamp === "number") {
      return parsed.timestamp;
    }
    return null;
  } catch {
    return null;
  }
}

function writeLastShownTimestamp(uid, timestamp = Date.now()) {
  try {
    sessionStorage.setItem(AD_STORAGE_KEY, JSON.stringify({ uid, timestamp }));
  } catch {
    // Ignorar errores de almacenamiento en navegación privada
  }
}

export default function SponsorAdModal({ isBlocked = false }) {
  const { user, isDemo } = useAuth();
  const {
    subscription,
    loadingSubscription,
    isAdModalOpen,
    openAdModal,
    closeAdModal,
    openSubscriptionModal
  } = useSubscription();

  const modalRef = useFocusTrap(isAdModalOpen);
  const [isPageHidden, setIsPageHidden] = useState(() =>
    typeof document !== "undefined" ? document.hidden : false
  );
  const [sponsor, setSponsor] = useState(() =>
    getRandomSponsor(null, getCachedAffiliateOverrides(isDemo))
  );
  const overridesRef = useRef(getCachedAffiliateOverrides(isDemo));
  const lastSponsorIdRef = useRef(null);
  const wasOpenRef = useRef(false);

  const shouldShowAds = Boolean(
    user &&
    !loadingSubscription &&
    subscription &&
    !subscription.isPro &&
    !subscription.isAdmin &&
    subscription.hasAds
  );

  useEffect(() => {
    let mounted = true;
    const refreshOverrides = async () => {
      const overrides = await loadAffiliateOverrides(isDemo, false);
      if (!mounted) return;
      overridesRef.current = overrides;
      setSponsor((prev) => getRandomSponsor(prev?.id || null, overrides));
    };

    refreshOverrides();

    const handleUpdated = (e) => {
      const nextOverrides = e?.detail || getCachedAffiliateOverrides(isDemo);
      overridesRef.current = nextOverrides;
      if (mounted) {
        setSponsor(getRandomSponsor(lastSponsorIdRef.current, nextOverrides));
      }
    };

    window.addEventListener("fintrack:affiliatesUpdated", handleUpdated);
    return () => {
      mounted = false;
      window.removeEventListener("fintrack:affiliatesUpdated", handleUpdated);
    };
  }, [isDemo]);

  const handleClose = useCallback(() => {
    closeAdModal();
  }, [closeAdModal]);

  useEffect(() => {
    if (wasOpenRef.current && !isAdModalOpen && user?.uid) {
      writeLastShownTimestamp(user.uid, Date.now());
    }
    wasOpenRef.current = isAdModalOpen;
  }, [isAdModalOpen, user?.uid]);

  useEffect(() => {
    if (!shouldShowAds && isAdModalOpen) {
      closeAdModal();
    }
  }, [shouldShowAds, isAdModalOpen, closeAdModal]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      setIsPageHidden(document.hidden);
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  useEffect(() => {
    if (!shouldShowAds || isAdModalOpen || isBlocked || isPageHidden) return;

    const uid = user?.uid || "anonymous";
    const lastShownAt = readLastShownTimestamp(uid);
    let delayMs = AD_INITIAL_DELAY_MS;

    if (lastShownAt !== null) {
      const elapsed = Date.now() - lastShownAt;
      delayMs = elapsed >= AD_COOLDOWN_MS
        ? AD_RESUME_GRACE_MS
        : Math.max(AD_RESUME_GRACE_MS, AD_COOLDOWN_MS - elapsed);
    }

    const timer = setTimeout(() => {
      const nextSponsor = getRandomSponsor(lastSponsorIdRef.current, overridesRef.current);
      lastSponsorIdRef.current = nextSponsor?.id || null;
      setSponsor(nextSponsor);
      writeLastShownTimestamp(uid, Date.now());
      openAdModal();
    }, delayMs);

    return () => clearTimeout(timer);
  }, [shouldShowAds, isAdModalOpen, isBlocked, isPageHidden, user?.uid, openAdModal]);

  if (!isAdModalOpen || !shouldShowAds || !sponsor) {
    return null;
  }

  const handlePrimaryCTA = () => {
    logSponsorClick(sponsor.id, isDemo, user?.uid);
    handleClose();
    if (sponsor.isInternalPro) {
      openSubscriptionModal();
    } else if (sponsor.link) {
      window.open(sponsor.link, "_blank", "noopener,noreferrer,sponsored");
    }
  };

  const handleUpgradeToPro = () => {
    handleClose();
    openSubscriptionModal();
  };

  return (
    <div
      ref={modalRef}
      className="modal d-block fade-in"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sponsor-ad-modal-title"
      style={{
        zIndex: 1054,
        backgroundColor: "rgba(15, 23, 42, 0.72)",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
        overflowY: "auto"
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="modal-dialog modal-dialog-centered my-4" style={{ maxWidth: "480px" }}>
        <div
          className="modal-content border-0 rounded-4 shadow-lg p-4 position-relative"
          style={{
            backgroundColor: "var(--bg-card)",
            color: "var(--text-main)"
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="btn-close position-absolute top-0 end-0 m-3"
            onClick={handleClose}
            aria-label="Cerrar anuncio"
          ></button>

          <div className="d-flex align-items-center gap-2 mb-3">
            <span className={`badge bg-${sponsor.badgeVariant} bg-opacity-10 text-${sponsor.badgeVariant} px-2 py-1 rounded-pill small fw-semibold d-inline-flex align-items-center gap-1`}>
              <i className="bi bi-megaphone-fill" style={{ fontSize: "0.75rem" }}></i>
              <span>{sponsor.badge}</span>
            </span>
            <span className="text-muted" style={{ fontSize: "0.72rem" }}>
              Plan Gratuito • Espacio patrocinado
            </span>
          </div>

          <div className="text-center px-1 mb-4">
            <div
              className="rounded-circle d-inline-flex align-items-center justify-content-center shadow-sm mb-3"
              style={{ width: "64px", height: "64px", backgroundColor: `${sponsor.color}18`, color: sponsor.color }}
            >
              <i className={`bi ${sponsor.icon} fs-2`}></i>
            </div>
            <h5 id="sponsor-ad-modal-title" className="fw-bold mb-2 sponsor-title">
              {sponsor.title}
            </h5>
            <p className="text-muted small mb-0 sponsor-desc">
              {sponsor.description}
            </p>
          </div>

          <div className="d-flex flex-column gap-2">
            <button
              type="button"
              className="btn fw-semibold rounded-pill py-2 shadow-sm d-flex align-items-center justify-content-center gap-2"
              style={{ backgroundColor: sponsor.color, color: "#ffffff", border: "none" }}
              onClick={handlePrimaryCTA}
            >
              <span>{sponsor.ctaText}</span>
              <i className={`bi ${sponsor.isInternalPro ? "bi-arrow-right" : "bi-box-arrow-up-right"}`}></i>
            </button>

            {!sponsor.isInternalPro && (
              <button
                type="button"
                className="btn btn-outline-warning btn-sm rounded-pill py-2 fw-semibold d-flex align-items-center justify-content-center gap-2"
                onClick={handleUpgradeToPro}
              >
                <i className="bi bi-stars"></i>
                <span>Quitar publicidad con FinTrack Pro</span>
              </button>
            )}

            <button
              type="button"
              className="btn btn-link btn-sm text-muted text-decoration-none mt-1"
              onClick={handleClose}
            >
              Continuar en Plan Gratuito
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
