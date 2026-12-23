"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

import { CLASSE_CHARGEMENT, CLE_CHARGEMENT_VU } from "@/components/chargement-commun";

/* --------------------------------------------------------------------------
   Écran de chargement, inspiré de celui de Floral Flossy et adapté au site.
   Sur fond noir encre, « INESSE DJITA » passe de fin à gras lettre par
   lettre au rythme du vrai chargement (polices et images). Des herbes au
   trait d'encre poussent depuis le bas, ondulent au vent et s'écartent sous
   la souris. Puis tout l'écran s'enfonce et laisse le site en place.
   Il n'apparaît qu'une fois par visite (voir SCRIPT_CHARGEMENT) et se passe
   d'un clic, d'une touche ou d'un tour de molette.
   -------------------------------------------------------------------------- */

const MOTS = ["INESSE", "DJITA"];
const GRAISSES = [100, 300, 500, 700, 900]; // graisses de Barlow Condensed chargées dans layout.tsx
// Durées comptées depuis l'ouverture de la page (performance.now()), pour que
// le temps de chargement de React compte aussi.
const DUREE_MIN = 1900; // ms : même si tout est prêt, le temps de voir l'animation
const DUREE_MAX = 4000; // ms : on ne fait jamais attendre plus longtemps
// Comptée depuis le démarrage de ce composant : les herbes ont le temps de pousser.
const ANIMATION_MIN = 1100; // ms
const PAUSE_FIN = 200; // ms entre 100 et la sortie
const DUREE_SORTIE = 950; // ms, égale à la transition .chargement--sortie dans globals.css
const RAYON_SOURIS = 90; // px : portée de la souris dans les herbes

// Herbes : de l'encre au fond jusqu'au beige devant, et quelques brins rouges
const FOND = [46, 42, 38];
const DEVANT = [232, 220, 207];
const ROUGE = "rgb(212, 52, 42)";

type Brin = {
  x: number;
  hauteur: number;
  largeur: number;
  penche: number;
  courbe: number;
  phase: number;
  retard: number;
  profondeur: number;
  couleur: string;
};

const borne = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const sortieDouce = (t: number) => 1 - (1 - t) ** 3;

/** Un brin tous les 4,5 px, triés du fond vers l'avant pour être peints dans l'ordre. */
function semer(largeur: number, hauteur: number): Brin[] {
  const brins: Brin[] = [];
  const nombre = Math.round(largeur / 4.5);
  for (let i = 0; i < nombre; i++) {
    const z = Math.random(); // 0 au fond, 1 devant
    const rouge = z > 0.55 && Math.random() < 0.06;
    const [r, v, b] = FOND.map((f, k) => Math.round(f + (DEVANT[k] - f) * z ** 1.4));
    brins.push({
      x: Math.random() * largeur,
      hauteur: hauteur * (0.28 + 0.62 * z) * (0.65 + 0.35 * Math.random()),
      largeur: 1.4 + 3.2 * z,
      penche: (Math.random() - 0.5) * 0.5,
      courbe: (Math.random() - 0.5) * 0.6,
      phase: Math.random() * Math.PI * 2,
      retard: Math.random() * 0.35 + (1 - z) * 0.1,
      profondeur: z,
      couleur: rouge ? ROUGE : `rgb(${r}, ${v}, ${b})`,
    });
  }
  return brins.sort((a, b) => a.profondeur - b.profondeur);
}

export default function Chargement() {
  const racine = useRef<HTMLDivElement>(null);
  const toile = useRef<HTMLCanvasElement>(null);
  const compteur = useRef<HTMLSpanElement>(null);

  // En développement, React retire la classe de <html> quand il remonte les
  // composants : on la remet avant l'affichage. Sans effet en production.
  useLayoutEffect(() => {
    if (window.__chargement) document.documentElement.classList.add(CLASSE_CHARGEMENT);
  }, []);

  useEffect(() => {
    const boite = racine.current;
    const canvas = toile.current;
    const nombre = compteur.current;
    if (!window.__chargement || !boite || !canvas || !nombre) return;
    const ctx = canvas.getContext("2d");
    const lettres = [...boite.querySelectorAll<HTMLElement>(".chargement__lettre")];
    const graisses = lettres.map(() => 0);

    /* ------------------- ce qu'on attend vraiment : polices et images */
    let faits = 0;
    const total = 2;
    const fait = () => {
      faits += 1;
    };
    document.fonts.ready.then(
      () => {
        boite.classList.add("chargement--polices");
        fait();
      },
      fait
    );
    if (document.readyState === "complete") fait();
    else window.addEventListener("load", fait, { once: true });

    /* --------------------------------------------------------- herbes */
    let largeur = 0;
    let hauteur = 0;
    let brins: Brin[] = [];
    const dimensionner = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      largeur = canvas.clientWidth;
      hauteur = canvas.clientHeight;
      canvas.width = Math.round(largeur * dpr);
      canvas.height = Math.round(hauteur * dpr);
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      brins = semer(largeur, hauteur);
    };
    dimensionner();
    window.addEventListener("resize", dimensionner);

    const souris = { x: -1e4, lisse: -1e4, proche: false };
    const bouger = (event: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      souris.x = event.clientX - r.left;
      souris.proche = event.clientY > r.top - 80;
    };
    window.addEventListener("pointermove", bouger);

    const dessiner = (t: number, p: number) => {
      if (!ctx) return;
      ctx.clearRect(0, 0, largeur, hauteur);
      souris.lisse += (souris.x - souris.lisse) * 0.25;
      for (const b of brins) {
        const pousse = sortieDouce(borne(p * 1.45 - b.retard));
        if (pousse <= 0.01) continue;
        const longueur = b.hauteur * pousse;
        const vent = Math.sin(t * 1.1 + b.x * 0.008 + b.phase) * 0.1 + Math.sin(t * 2.4 + b.phase * 2) * 0.035;
        let ecart = 0;
        if (souris.proche) {
          const dx = b.x - souris.lisse;
          const d = Math.abs(dx);
          if (d < RAYON_SOURIS) ecart = Math.sign(dx) * (1 - d / RAYON_SOURIS) ** 2 * 0.9;
        }
        const angle = b.penche + vent + ecart;
        const pointeX = b.x + Math.sin(angle) * longueur;
        const pointeY = hauteur - Math.cos(angle) * longueur;
        const ctrlX = b.x + Math.sin(angle * 0.45 + b.courbe) * longueur * 0.45;
        const ctrlY = hauteur - longueur * 0.55;
        ctx.beginPath();
        ctx.moveTo(b.x - b.largeur / 2, hauteur);
        ctx.quadraticCurveTo(ctrlX - b.largeur * 0.3, ctrlY, pointeX, pointeY);
        ctx.quadraticCurveTo(ctrlX + b.largeur * 0.3, ctrlY, b.x + b.largeur / 2, hauteur);
        ctx.closePath();
        ctx.fillStyle = b.couleur;
        ctx.fill();
      }
    };

    /* -------------------------------------------- progression et sortie */
    const debut = performance.now();
    let p = 0;
    let precedent = debut;
    let raf = 0;
    let saute = false;
    let sortie = false;
    let minuterie: number | undefined;

    const passer = () => {
      saute = true;
    };
    boite.addEventListener("pointerdown", passer);
    window.addEventListener("keydown", passer);
    window.addEventListener("wheel", passer, { passive: true });

    const terminer = () => {
      cancelAnimationFrame(raf);
      document.documentElement.classList.remove(CLASSE_CHARGEMENT);
      window.__chargement = false;
      try {
        sessionStorage.setItem(CLE_CHARGEMENT_VU, "1");
      } catch {
        /* stockage indisponible : l'écran reviendra à la prochaine visite */
      }
      window.__terminerChargement?.();
    };

    const image = (maintenant: number) => {
      // maintenant compte depuis l'ouverture de la page, ecoule depuis le démarrage du composant
      const ecoule = maintenant - debut;
      const dt = Math.min(0.05, (maintenant - precedent) / 1000);
      precedent = maintenant;

      // En attendant, la jauge avance doucement sans jamais finir seule ;
      // elle ne dépasse pas non plus les temps minimaux.
      const reel = faits / total;
      const attente = 0.85 * (1 - Math.exp(-maintenant / 1400));
      let objectif = reel >= 1 ? 1 : Math.min(0.95, Math.max(reel * 0.9, attente));
      objectif = Math.min(objectif, maintenant / DUREE_MIN, ecoule / ANIMATION_MIN);
      if (saute || maintenant > DUREE_MAX) objectif = 1;
      p += (objectif - p) * Math.min(1, dt * (saute ? 14 : 5));
      if (objectif === 1 && p > 0.995) p = 1;

      nombre.textContent = String(Math.round(p * 100));
      // chaque lettre passe de fin à gras à son tour, en chevauchant la suivante
      lettres.forEach((lettre, i) => {
        const k = borne((p * (lettres.length + 1.5) - i) / 1.5);
        const graisse = GRAISSES[Math.round(k * (GRAISSES.length - 1))];
        if (graisse !== graisses[i]) {
          graisses[i] = graisse;
          lettre.style.fontWeight = String(graisse);
        }
      });
      dessiner(maintenant / 1000, p);

      if (p === 1 && !sortie) {
        sortie = true;
        minuterie = window.setTimeout(
          () => {
            boite.classList.add("chargement--sortie");
            minuterie = window.setTimeout(terminer, DUREE_SORTIE);
          },
          saute ? 0 : PAUSE_FIN
        );
      }
      raf = requestAnimationFrame(image);
    };
    raf = requestAnimationFrame(image);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(minuterie);
      window.removeEventListener("load", fait);
      window.removeEventListener("resize", dimensionner);
      window.removeEventListener("pointermove", bouger);
      window.removeEventListener("keydown", passer);
      window.removeEventListener("wheel", passer);
      boite.removeEventListener("pointerdown", passer);
    };
  }, []);

  return (
    <div ref={racine} className="chargement" role="status" aria-label="Chargement du portfolio">
      <div className="chargement__centre" aria-hidden="true">
        <p className="chargement__nom">
          {MOTS.map((mot) => (
            <span key={mot} className="chargement__mot">
              {[...mot].map((lettre, i) => (
                <span key={i} className="chargement__lettre">
                  {lettre}
                </span>
              ))}
            </span>
          ))}
        </p>
        <p className="chargement__compteur">
          <span ref={compteur}>0</span>
        </p>
      </div>
      <canvas ref={toile} className="chargement__herbes" aria-hidden="true" />
    </div>
  );
}
