"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

import { CLASSE_CHARGEMENT, CLE_CHARGEMENT_VU } from "@/components/chargement-commun";

/* --------------------------------------------------------------------------
   Écran de chargement, inspiré de celui de Floral Flossy et passé à l'anime.
   Sur fond noir encre, « INESSE DJITA » passe de fin à gras lettre par
   lettre au rythme du vrai chargement (polices et images). Des lignes de
   vitesse de manga partent des bords, se resserrent sur le nom et vibrent
   comme un dessin animé ; leur point de fuite suit un peu la souris.
   À 100, un coup de lame rouge tranche l'écran en diagonale, une image
   d'impact s'inverse, puis les deux moitiés s'écartent et révèlent le site.
   Il n'apparaît qu'une fois par visite (voir SCRIPT_CHARGEMENT) et se passe
   d'un clic, d'une touche ou d'un tour de molette.
   -------------------------------------------------------------------------- */

const MOTS = ["INESSE", "DJITA"];
const GRAISSES = [100, 300, 500, 700, 900]; // graisses de Barlow Condensed chargées dans layout.tsx

// Durées comptées depuis l'ouverture de la page (performance.now()), pour que
// le temps de chargement de React compte aussi.
const DUREE_MIN = 1900; // ms : même si tout est prêt, le temps de voir l'animation
const DUREE_MAX = 4000; // ms : on ne fait jamais attendre plus longtemps
// Comptée depuis l'apparition du nom : les lignes ont le temps d'arriver.
const ANIMATION_MIN = 1100; // ms
const PAUSE_FIN = 200; // ms entre 100 et le coup de lame

// Sortie : ces durées suivent les transitions de globals.css
const DUREE_TRAIT = 160; // ms : la lame traverse l'écran (.chargement__lame)
const DUREE_IMPACT = 80; // ms : image d'impact aux couleurs inversées
const DUREE_OUVERTURE = 800; // ms : les deux moitiés s'écartent (.chargement__volet)

const IMAGES_PAR_SECONDE = 12; // les lignes vibrent au rythme d'un dessin animé
const BEIGE = "232, 220, 207";
const ROUGE = "212, 52, 42";

type Ligne = {
  angle: number;
  epaisseur: number; // px, côté bord de l'écran
  portee: number; // ≥ 1 : où la ligne s'arrête, par rapport à la zone du nom
  seuil: number; // progression à partir de laquelle elle arrive
  opacite: number;
  rouge: boolean;
};

const borne = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const sortieDouce = (t: number) => 1 - (1 - t) ** 3;

/** Bruit fixe dans [0, 1[ : une ligne tremble pareil pendant tout un pas de dessin. */
const bruit = (a: number, b: number) => {
  const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/** Les lignes, tirées au hasard une fois pour toutes. */
function tracer(nombre: number): Ligne[] {
  return Array.from({ length: nombre }, () => ({
    angle: Math.random() * Math.PI * 2,
    epaisseur: 2 + 16 * Math.random() ** 2.5,
    portee: 1 + 0.8 * Math.random() ** 1.5,
    seuil: Math.random() * 0.8,
    opacite: 0.25 + 0.6 * Math.random(),
    rouge: Math.random() < 0.07,
  }));
}

export default function Chargement() {
  const racine = useRef<HTMLDivElement>(null);
  const voletHaut = useRef<HTMLDivElement>(null);
  const toile = useRef<HTMLCanvasElement>(null);
  const toileBas = useRef<HTMLCanvasElement>(null);
  const compteur = useRef<HTMLSpanElement>(null);

  // En développement, React retire la classe de <html> quand il remonte les
  // composants : on la remet avant l'affichage. Sans effet en production.
  useLayoutEffect(() => {
    if (window.__chargement) document.documentElement.classList.add(CLASSE_CHARGEMENT);
  }, []);

  useEffect(() => {
    const boite = racine.current;
    const volet = voletHaut.current;
    const canvas = toile.current;
    const canvasBas = toileBas.current;
    const nombre = compteur.current;
    if (!window.__chargement || !boite || !volet || !canvas || !canvasBas || !nombre) return;
    const ctx = canvas.getContext("2d");
    const centre = volet.querySelector<HTMLElement>(".chargement__centre");
    const lettres = [...volet.querySelectorAll<HTMLElement>(".chargement__lettre")];
    const graisses = lettres.map(() => 0);

    /* ------------------- ce qu'on attend vraiment : polices et images */
    let faits = 0;
    const total = 2;
    const fait = () => {
      faits += 1;
    };
    // L'animation part quand le nom devient visible, police prête : sinon
    // on manquerait son passage de fin à gras.
    let polices = false;
    let debut = 0;
    const montrer = () => {
      if (polices) return;
      polices = true;
      debut = performance.now();
      boite.classList.add("chargement--polices");
      fait();
    };
    document.fonts.ready.then(montrer, montrer);
    if (document.readyState === "complete") fait();
    else window.addEventListener("load", fait, { once: true });

    /* ------------------------------------------------ lignes de vitesse */
    let largeur = 0;
    let hauteur = 0;
    let echelle = 1;
    let lignes: Ligne[] = [];
    // zone libre autour du nom, où les lignes s'arrêtent
    const zone = { cy: 0, rx: 1, ry: 1 };
    const mesurer = () => {
      if (!centre) return;
      const r = centre.getBoundingClientRect();
      zone.cy = r.top + r.height / 2;
      zone.rx = r.width / 2 + 24;
      zone.ry = r.height / 2 + 36;
    };
    const dimensionner = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      largeur = canvas.clientWidth;
      hauteur = canvas.clientHeight;
      canvas.width = Math.round(largeur * dpr);
      canvas.height = Math.round(hauteur * dpr);
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      // sur téléphone, pas moins de 160 lignes ni de traits trop fins
      echelle = Math.max(0.8, Math.hypot(largeur, hauteur) / 1700);
      lignes = tracer(Math.max(160, Math.round((largeur + hauteur) / 10)));
      mesurer();
    };
    dimensionner();
    window.addEventListener("resize", dimensionner);

    // le point de fuite se décale un peu vers la souris
    const cible = { x: 0, y: 0 };
    const vise = { x: 0, y: 0 };
    const bouger = (event: PointerEvent) => {
      cible.x = borne((event.clientX - largeur / 2) * 0.06, -40, 40);
      cible.y = borne((event.clientY - hauteur / 2) * 0.06, -40, 40);
    };
    window.addEventListener("pointermove", bouger);

    const dessiner = (t: number, p: number) => {
      if (!ctx) return;
      ctx.clearRect(0, 0, largeur, hauteur);
      vise.x += (cible.x - vise.x) * 0.08;
      vise.y += (cible.y - vise.y) * 0.08;
      const cx = largeur / 2 + vise.x;
      const cy = zone.cy + vise.y;
      const pas = Math.floor(t * IMAGES_PAR_SECONDE);
      const serre = 1.9 - 0.9 * sortieDouce(p); // les lignes se resserrent sur le nom
      const tremble = 0.04 + 0.05 * p; // et s'agitent de plus en plus
      const loin = Math.hypot(largeur, hauteur);

      lignes.forEach((l, i) => {
        const arrivee = sortieDouce(borne((p - l.seuil) / 0.18));
        if (arrivee <= 0.01) return;
        const angle = l.angle + (bruit(i, pas) - 0.5) * 0.008;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        // distance du bord de la zone (une ellipse) dans cette direction
        const bord = 1 / Math.sqrt((cos / zone.rx) ** 2 + (sin / zone.ry) ** 2);
        const k = serre * l.portee * (1 + (bruit(i + 0.5, pas) - 0.5) * tremble * 2);
        // la ligne arrive depuis le bord de l'écran
        const distance = loin - (loin - bord * k) * arrivee;
        const demi = (l.epaisseur * echelle) / 2;
        const baseX = cx + cos * loin;
        const baseY = cy + sin * loin;
        ctx.beginPath();
        ctx.moveTo(baseX - sin * demi, baseY + cos * demi);
        ctx.lineTo(cx + cos * distance, cy + sin * distance);
        ctx.lineTo(baseX + sin * demi, baseY - cos * demi);
        ctx.closePath();
        const alpha = l.opacite * arrivee * (0.75 + 0.25 * bruit(i + 0.25, pas));
        ctx.fillStyle = `rgba(${l.rouge ? ROUGE : BEIGE}, ${alpha})`;
        ctx.fill();
      });
    };

    /* -------------------------------------------- progression et sortie */
    let p = 0;
    const lancement = performance.now();
    let precedent = lancement;
    let avantNom = 0; // les premières lignes arrivent pendant qu'on attend la police
    let raf = 0;
    let saute = false;
    let sortie = false;
    let fige = false;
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

    // Coup de lame : l'image se fige, la moitié basse en reçoit une copie,
    // puis impact et ouverture (voir .chargement--coupe dans globals.css).
    const couper = () => {
      fige = true;
      cancelAnimationFrame(raf);
      canvasBas.width = canvas.width;
      canvasBas.height = canvas.height;
      canvasBas.getContext("2d")?.drawImage(canvas, 0, 0);
      const l = boite.clientWidth;
      const h = boite.clientHeight;
      boite.style.setProperty("--lame-angle", `${Math.atan2(-0.5 * h, l)}rad`);
      boite.style.setProperty("--lame-longueur", `${Math.hypot(l, 0.5 * h)}px`);
      boite.classList.add("chargement--coupe");
      minuterie = window.setTimeout(() => {
        boite.classList.add("chargement--impact");
        minuterie = window.setTimeout(() => {
          boite.classList.remove("chargement--impact");
          boite.classList.add("chargement--sortie");
          minuterie = window.setTimeout(terminer, DUREE_OUVERTURE);
        }, DUREE_IMPACT);
      }, DUREE_TRAIT);
    };

    const image = (maintenant: number) => {
      const dt = Math.min(0.05, (maintenant - precedent) / 1000);
      precedent = maintenant;
      // La progression attend que le nom soit visible ; si sa police tarde
      // trop, on le montre quand même.
      if (!polices && maintenant > DUREE_MAX) montrer();
      if (!polices) {
        avantNom = 0.15 * (1 - Math.exp(-(maintenant - lancement) / 700));
        dessiner(maintenant / 1000, avantNom);
        raf = requestAnimationFrame(image);
        return;
      }
      // maintenant compte depuis l'ouverture de la page, ecoule depuis l'apparition du nom
      const ecoule = maintenant - debut;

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
      let change = false;
      lettres.forEach((lettre, i) => {
        const k = borne((p * (lettres.length + 1.5) - i) / 1.5);
        const graisse = GRAISSES[Math.round(k * (GRAISSES.length - 1))];
        if (graisse !== graisses[i]) {
          graisses[i] = graisse;
          lettre.style.fontWeight = String(graisse);
          change = true;
        }
      });
      if (change) mesurer(); // le nom s'élargit en grossissant
      dessiner(maintenant / 1000, Math.max(p, avantNom));

      if (p === 1 && !sortie) {
        sortie = true;
        minuterie = window.setTimeout(couper, saute ? 0 : PAUSE_FIN);
      }
      if (!fige) raf = requestAnimationFrame(image);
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

  /** Le nom et le compteur ; la copie de la moitié basse est déjà à 100, tout en gras. */
  const nom = (copie: boolean) => (
    <div className="chargement__centre">
      <p className="chargement__nom">
        {MOTS.map((mot) => (
          <span key={mot} className="chargement__mot">
            {[...mot].map((lettre, i) => (
              <span key={i} className="chargement__lettre" style={copie ? { fontWeight: 900 } : undefined}>
                {lettre}
              </span>
            ))}
          </span>
        ))}
      </p>
      <p className="chargement__compteur">{copie ? "100" : <span ref={compteur}>0</span>}</p>
    </div>
  );

  return (
    <div ref={racine} className="chargement" role="status" aria-label="Chargement du portfolio">
      <div ref={voletHaut} className="chargement__volet chargement__volet--haut" aria-hidden="true">
        <canvas ref={toile} className="chargement__lignes" />
        {nom(false)}
      </div>
      <div className="chargement__volet chargement__volet--bas" aria-hidden="true">
        <canvas ref={toileBas} className="chargement__lignes" />
        {nom(true)}
      </div>
      <span className="chargement__lame" aria-hidden="true" />
    </div>
  );
}
