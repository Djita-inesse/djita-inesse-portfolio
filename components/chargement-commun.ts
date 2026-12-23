/**
 * Écran de chargement : ce que partagent le script en ligne du <head>
 * (app/layout.tsx), le composant Chargement et Ymir.
 * Ce module n'a pas de directive "use client" : la mise en page, côté
 * serveur, doit pouvoir lire SCRIPT_CHARGEMENT comme une simple chaîne.
 */

/** Classe posée sur <html> tant que l'écran de chargement est affiché. */
export const CLASSE_CHARGEMENT = "chargement-actif";

/** Clé de sessionStorage : l'écran ne s'affiche qu'une fois par visite. */
export const CLE_CHARGEMENT_VU = "chargement-vu";

declare global {
  interface Window {
    /** Vrai tant que l'écran de chargement doit s'afficher ou s'affiche. */
    __chargement?: boolean;
    /** Résolue quand l'écran a disparu. */
    __finChargement?: Promise<void>;
    __terminerChargement?: () => void;
  }
}

/**
 * Exécuté pendant la lecture du HTML, avant le premier affichage : décide si
 * l'écran de chargement couvre la page dès la première image. Il ne s'affiche
 * pas si la visite l'a déjà montré, sur un lien vers une section (#projets…),
 * en revenant en arrière, ni si le système demande de réduire les animations.
 * Filet de sécurité : si le JavaScript du site ne se charge pas, l'écran se
 * retire seul après 8 s au lieu de cacher la page pour toujours.
 */
export const SCRIPT_CHARGEMENT = `(function(){try{var n=performance.getEntriesByType("navigation")[0];if(sessionStorage.getItem("${CLE_CHARGEMENT_VU}")||location.hash||matchMedia("(prefers-reduced-motion: reduce)").matches||(n&&n.type==="back_forward"))return;var h=document.documentElement;h.classList.add("${CLASSE_CHARGEMENT}");window.__chargement=true;window.__finChargement=new Promise(function(r){window.__terminerChargement=r});setTimeout(function(){if(!window.__chargement)return;h.classList.remove("${CLASSE_CHARGEMENT}");window.__chargement=false;window.__terminerChargement()},8000)}catch(e){}})()`;

/** Résolue quand l'écran de chargement a disparu, ou tout de suite s'il n'y en a pas. */
export function finDuChargement(): Promise<void> {
  return window.__finChargement ?? Promise.resolve();
}
