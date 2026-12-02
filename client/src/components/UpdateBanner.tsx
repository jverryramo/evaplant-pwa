// ============================================================
// UpdateBanner — Rechargement automatique quand SW mis à jour
// skipWaiting + clientsClaim force l'activation immédiate
// On recharge la page dès que le nouveau SW prend le contrôle
// ============================================================

import { useEffect } from "react";

export function UpdateBanner() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    // Quand le SW prend le contrôle (après skipWaiting + clientsClaim),
    // recharger la page pour charger le nouveau code
    let previous = navigator.serviceWorker.controller;
    let reloading = false;
    const handleControllerChange = () => {
      const current = navigator.serviceWorker.controller;
      const replacing = previous && current && current !== previous;
      previous = current;
      if (!replacing || reloading) return;
      reloading = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
    };
  }, []);

  return null;
}
