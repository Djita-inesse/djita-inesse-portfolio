"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

import { finDuChargement } from "@/components/chargement-commun";
import { compagnon } from "@/content/data";

/* --------------------------------------------------------------------------
   Ymir : personnage au style anime, en illustration peinte (très longs
   cheveux blond pâle, bandeau et bijoux dorés, robe blanche), une image par
   pose. Quand elle parle, sa bulle montre un portrait de son visage.
   Squelette articulé (hanches, genoux, épaules, coudes), expressions,
   regard qui suit la souris, marche, course, gestes au repos, saut avec
   anticipation, et on peut l'attraper puis le lâcher (gravité).
   -------------------------------------------------------------------------- */

type Etat =
  | "repos"
  | "marche"
  | "course"
  | "regarde"
  | "etire"
  | "assis"
  | "baille"
  | "sommeil"
  | "salut"
  | "accroupi"
  | "saut"
  | "atterrit"
  | "porte"
  | "chute"
  | "grimpe" // saut jusqu'à la barre de navigation flottante
  | "perche" // assise sur la barre
  | "invoque"; // « Grand Terrassement »

type Expression = "neutre" | "joie" | "surprise" | "dort" | "baille";
type Bulle = { texte: string };
type Poussiere = { id: number; x: number; sens: 1 | -1 };

const CLE_STOCKAGE = "compagnon-masque";
const VITESSE_MARCHE = 78; // px/s
const VITESSE_COURSE = 230; // px/s
const DISTANCE_COURSE = 320; // au-delà, il court
const GRAVITE = 2600; // px/s²
const IMPULSION_SAUT = 680; // px/s
const SOMMEIL_APRES = 18_000; // ms d'inactivité
const PERCHOIR_TOP = 108; // position (px) de la barre quand Ymir est assise dessus
/** Écran compact (téléphone, en portrait ou à l'horizontale) : même requête que dans globals.css. */
const ECRAN_COMPACT = "(max-width: 600px), (max-height: 500px)";
const MARGE_BULLE = 8; // espace minimal entre la bulle et le bord de l'écran
const BULLE_COTE_MIN = 180; // largeur minimale d'une bulle placée à côté d'Ymir

const HANCHES_ASSISE = 96 / 168; // hauteur de l'assise depuis le haut de la boîte, dans l'image assise
const DUREE_GRIMPE = 850; // ms
const PAUSE_TERRASSEMENT = 120_000; // au plus un Grand Terrassement spontané toutes les 2 min

/** États où Ymir peut légitimement être en l'air. */
const ETATS_EN_L_AIR: Etat[] = ["saut", "chute", "grimpe", "perche", "porte", "sommeil", "baille", "accroupi"];

/** Portraits montrés dans la bulle, selon l'expression (surprise et bâillement reprennent le neutre). */
const PORTRAITS: Record<Expression, string> = {
  neutre: "/ymir/portrait-neutre.jpg",
  joie: "/ymir/portrait-joie.jpg",
  surprise: "/ymir/portrait-neutre.jpg",
  dort: "/ymir/portrait-dort.jpg",
  baille: "/ymir/portrait-neutre.jpg",
};

const hasard = (min: number, max: number) => min + Math.random() * (max - min);

export default function Compagnon() {
  const [monte, setMonte] = useState(false);
  const [masque, setMasque] = useState(false);
  const [etat, setEtatAffiche] = useState<Etat>("repos");
  const [expression, setExpressionAffichee] = useState<Expression>("neutre");
  const [regardeGauche, setRegardeGauche] = useState(false);
  const [bulle, setBulle] = useState<Bulle | null>(null);
  const [salto, setSalto] = useState(false);
  const [poussieres, setPoussieres] = useState<Poussiere[]>([]);
  const [terrassement, setTerrassement] = useState(false);

  const racine = useRef<HTMLDivElement>(null);
  const bulleRef = useRef<HTMLParagraphElement>(null);
  const dessin = useRef<HTMLSpanElement>(null);
  const x = useRef(0);
  const y = useRef(0); // hauteur au-dessus du sol
  const vy = useRef(0);
  const cible = useRef(0);
  const etatRef = useRef<Etat>("repos");
  const gaucheRef = useRef(false);
  const prochaineAction = useRef(0);
  const finEtat = useRef(0);
  const apresEtat = useRef<(() => void) | null>(null);
  const derniereActivite = useRef(0);
  const souris = useRef<{ x: number; y: number; t: number } | null>(null);
  const parle = useRef(false);
  const minuterieBulle = useRef<number | undefined>(undefined);
  const minuterieExpression = useRef<number | undefined>(undefined);
  const clics = useRef(0);
  const reduit = useRef(false);
  const glisse = useRef<{ id: number; x0: number; y0: number; deplace: boolean } | null>(null);
  const ignoreClic = useRef(false);
  const derniereBouffee = useRef(0);
  const idPoussiere = useRef(0);
  const perchee = useRef(false);
  const grimpe = useRef<{ t0: number; x0: number; x1: number; y1: number } | null>(null);
  const dernierTerrassement = useRef(-PAUSE_TERRASSEMENT);
  const minuterieClic = useRef<number | undefined>(undefined);

  /* ---------------------------------------------------------------- outils */

  const largeur = () => racine.current?.offsetWidth ?? 112;
  const hauteur = () => dessin.current?.getBoundingClientRect().height ?? 168;

  const setEtat = useCallback((suivant: Etat, duree?: number, ensuite?: () => void) => {
    etatRef.current = suivant;
    setEtatAffiche(suivant);
    finEtat.current = duree ? performance.now() + duree : 0;
    apresEtat.current = ensuite ?? null;
  }, []);

  const setExpression = useCallback((exp: Expression, duree?: number) => {
    setExpressionAffichee(exp);
    window.clearTimeout(minuterieExpression.current);
    if (duree) {
      minuterieExpression.current = window.setTimeout(() => setExpressionAffichee("neutre"), duree);
    }
  }, []);

  const tourner = useCallback((gauche: boolean) => {
    if (gauche === gaucheRef.current) return;
    gaucheRef.current = gauche;
    setRegardeGauche(gauche);
  }, []);

  const souffler = useCallback((sens: 1 | -1) => {
    const id = ++idPoussiere.current;
    setPoussieres((liste) => [...liste.slice(-6), { id, x: x.current + largeur() / 2, sens }]);
    window.setTimeout(() => setPoussieres((liste) => liste.filter((p) => p.id !== id)), 650);
  }, []);

  /** Bulle de dialogue ; Ymir s’arrête pendant qu’elle parle. */
  const dire = useCallback(
    (texte: string, duree = 3800) => {
      parle.current = true;
      const e = etatRef.current;
      if (e === "marche" || e === "course") setEtat("repos");
      setBulle({ texte });
      window.clearTimeout(minuterieBulle.current);
      minuterieBulle.current = window.setTimeout(() => {
        setBulle(null);
        parle.current = false;
        prochaineAction.current = performance.now() + hasard(1200, 2500);
      }, duree);
    },
    [setEtat]
  );

  /* Place la bulle pour qu'elle reste dans l'écran. Sur un écran compact, elle se met à côté
     d'Ymir, à hauteur de son visage, pour ne pas recouvrir les boutons au-dessus d'elle. */
  useLayoutEffect(() => {
    const p = bulleRef.current;
    const boite = racine.current;
    if (!p || !boite) return;
    const vw = window.innerWidth;
    const l = boite.offsetWidth;
    p.style.maxWidth = "";
    p.style.removeProperty("--queue");
    if (window.matchMedia(ECRAN_COMPACT).matches) {
      const espaceGauche = x.current - 10 - MARGE_BULLE;
      const espaceDroite = vw - (x.current + l) - 10 - MARGE_BULLE;
      const espace = Math.max(espaceGauche, espaceDroite);
      if (espace >= BULLE_COTE_MIN) {
        p.style.maxWidth = `${Math.min(p.offsetWidth, espace)}px`;
        const aGauche = espaceGauche >= espaceDroite;
        p.dataset.place = aGauche ? "gauche" : "droite";
        p.style.left = aGauche ? `${-p.offsetWidth - 10}px` : `${l + 10}px`;
        return;
      }
    }
    const bw = p.offsetWidth;
    const centre = x.current + l / 2;
    const gauche = Math.min(Math.max(centre - bw / 2, MARGE_BULLE), vw - MARGE_BULLE - bw);
    p.dataset.place = "dessus";
    p.style.left = `${gauche - x.current}px`;
    p.style.setProperty("--queue", `${Math.min(Math.max(centre - gauche - 8, 16), bw - 32)}px`);
  }, [bulle]);

  /* ------------------------------------- perchoir sur la barre flottante */

  const quitterPerchoir = useCallback(() => {
    perchee.current = false;
    grimpe.current = null;
    delete document.documentElement.dataset.perchoir;
  }, []);

  /** Saute de la barre et retombe au sol (la gravité fait le reste). */
  const descendre = useCallback(() => {
    if (!perchee.current) return;
    quitterPerchoir();
    vy.current = 260;
    setExpression("joie", 1200);
    setEtat("chute");
  }, [quitterPerchoir, setEtat, setExpression]);

  /** Grimpe s'asseoir sur le coin droit de la barre flottante, si elle est affichée. */
  const monterSurBarre = useCallback(() => {
    const barre = document.querySelector<HTMLElement>(".barre--visible .barre__inner");
    if (!barre || reduit.current) return false;
    const r = barre.getBoundingClientRect();
    const l = largeur();
    const max = window.innerWidth - l - 8;
    const x1 = Math.min(Math.max(r.right - l * 0.4, 8), max);
    // La barre descend à PERCHOIR_TOP ; les hanches se posent sur son bord haut
    const y1 = window.innerHeight - (PERCHOIR_TOP + 6) - hauteur() * (1 - HANCHES_ASSISE);
    perchee.current = true;
    document.documentElement.dataset.perchoir = "1";
    tourner(x1 < x.current);
    setExpression("joie", 1400);
    setEtat("accroupi", 160, () => {
      grimpe.current = { t0: performance.now(), x0: x.current, x1, y1 };
      setEtat("grimpe");
    });
    return true;
  }, [setEtat, setExpression, tourner]);

  /* ------------------------------------------------ Grand Terrassement */

  const invoquer = useCallback(() => {
    const e = etatRef.current;
    if (["porte", "grimpe", "saut", "chute", "invoque", "accroupi"].includes(e)) return;
    if (perchee.current) {
      descendre();
      return;
    }
    dernierTerrassement.current = performance.now();
    tourner(false);
    setExpression("joie");
    dire(compagnon.titans.appel, 3600);
    setEtat("invoque", 4300, () => {
      setExpression("neutre");
      setEtat("repos");
      prochaineAction.current = performance.now() + 4000;
      dire(compagnon.titans.fin, 3400);
    });
    if (!reduit.current) {
      window.setTimeout(() => {
        if (etatRef.current !== "invoque") return;
        setTerrassement(true);
        document.documentElement.classList.add("terrassement");
      }, 700);
    }
  }, [descendre, dire, setEtat, setExpression, tourner]);

  /* -------------------------------------------------------------- actions */

  const choisirAction = useCallback(() => {
    const maintenant = performance.now();
    const max = window.innerWidth - largeur() - 8;
    const s = souris.current;
    const r = Math.random();

    // Parfois, elle grimpe sur la barre de navigation (si elle est affichée)
    if (r < 0.14 && monterSurBarre()) return;
    // Très rarement, et pas plus d'une fois toutes les 2 minutes : les titans
    if (r > 0.975 && maintenant - dernierTerrassement.current > PAUSE_TERRASSEMENT) {
      invoquer();
      return;
    }

    if (r < 0.55) {
      cible.current =
        s && Date.now() - s.t < 4000
          ? Math.min(Math.max(s.x - largeur() / 2, 8), max)
          : hasard(8, max);
      const distance = Math.abs(cible.current - x.current);
      tourner(cible.current < x.current);
      setEtat(distance > DISTANCE_COURSE ? "course" : "marche");
      return;
    }
    const retour = () => {
      setEtat("repos");
      prochaineAction.current = performance.now() + hasard(1500, 4000);
    };
    if (r < 0.7) {
      setEtat("regarde", 2600, retour);
    } else if (r < 0.82) {
      setExpression("joie", 2000);
      setEtat("etire", 2200, retour);
    } else if (r < 0.94) {
      setEtat("assis", hasard(6000, 10000), retour);
    } else {
      setExpression("joie", 1500);
      setEtat("salut", 1500, retour);
    }
    prochaineAction.current = maintenant + 99_999; // l'action en cours décide de la suite
  }, [invoquer, monterSurBarre, setEtat, setExpression, tourner]);

  const sauter = useCallback(
    (avecSalto: boolean) => {
      if (reduit.current) return;
      setExpression("surprise");
      setSalto(avecSalto);
      setEtat("accroupi", 130, () => {
        vy.current = IMPULSION_SAUT * (avecSalto ? 1.15 : 1);
        y.current = 0.1;
        setEtat("saut");
      });
    },
    [setEtat, setExpression]
  );

  const atterrir = useCallback(() => {
    souffler(1);
    souffler(-1);
    setSalto(false);
    setExpression("joie", 1400);
    setEtat("atterrit", 220, () => {
      setEtat("repos");
      prochaineAction.current = performance.now() + hasard(1500, 3000);
    });
  }, [setEtat, setExpression, souffler]);

  /* ------------------------------------------------- montage et préférences */

  useEffect(() => {
    try {
      if (localStorage.getItem(CLE_STOCKAGE) === "1") setMasque(true);
    } catch {
      /* stockage indisponible : on affiche Ymir */
    }
    reduit.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Portraits de la bulle chargés à l'avance, pour qu'ils s'affichent avec le texte
    for (const src of new Set(Object.values(PORTRAITS))) new Image().src = src;
    const depart = reduit.current ? window.innerWidth - 130 : window.innerWidth * hasard(0.55, 0.85);
    x.current = depart;
    cible.current = depart;
    derniereActivite.current = Date.now();
    prochaineAction.current = performance.now() + 3000;
    setMonte(true);
  }, []);

  /* -------------------------------------------------- boucle d'animation */

  useEffect(() => {
    if (!monte || masque) return;
    let image = 0;
    let avant = performance.now();

    const tour = (maintenant: number) => {
      const dt = Math.min((maintenant - avant) / 1000, 0.05);
      avant = maintenant;
      const e = etatRef.current;
      const l = largeur();
      const max = window.innerWidth - l - 8;

      // Fin d'un état temporisé
      if (finEtat.current && maintenant >= finEtat.current) {
        finEtat.current = 0;
        const suite = apresEtat.current;
        apresEtat.current = null;
        suite?.();
      }

      // Gravité (saut, chute après avoir été lâché)
      if ((e === "saut" || e === "chute") && !glisse.current) {
        vy.current -= GRAVITE * dt;
        y.current += vy.current * dt;
        if (y.current <= 0) {
          y.current = 0;
          vy.current = 0;
          atterrir();
        }
      }

      // Saut en arc jusqu'à la barre
      if (e === "grimpe" && grimpe.current) {
        const g = grimpe.current;
        const p = Math.min(1, (maintenant - g.t0) / DUREE_GRIMPE);
        x.current = g.x0 + (g.x1 - g.x0) * p;
        y.current = g.y1 * p + Math.sin(Math.PI * p) * 90;
        if (p >= 1) {
          grimpe.current = null;
          y.current = g.y1;
          setExpression("joie", 1500);
          setEtat("perche", hasard(10_000, 15_000), descendre);
          dire(compagnon.perche[Math.floor(Math.random() * compagnon.perche.length)], 3400);
        }
      }

      // Si la barre disparaît (retour en haut de page), elle redescend
      if (perchee.current && e === "perche" && !document.querySelector(".barre--visible")) {
        descendre();
      }

      // Garde-fou : jamais en lévitation hors des états prévus pour
      if (y.current > 0 && !glisse.current && !ETATS_EN_L_AIR.includes(etatRef.current)) {
        if (perchee.current) {
          setEtat("perche", hasard(5000, 9000), descendre);
        } else {
          vy.current = 0;
          setEtat("chute");
        }
      }

      // Fin du tremblement si le Grand Terrassement a été interrompu
      if (etatRef.current !== "invoque" && document.documentElement.classList.contains("terrassement")) {
        document.documentElement.classList.remove("terrassement");
        setTerrassement(false);
      }

      // Déplacement
      if (!reduit.current && (e === "marche" || e === "course")) {
        const ecart = cible.current - x.current;
        const vitesse = e === "course" ? VITESSE_COURSE : VITESSE_MARCHE;
        if (Math.abs(ecart) < 2) {
          setEtat("repos");
          prochaineAction.current = maintenant + hasard(1800, 5000);
        } else {
          x.current += Math.sign(ecart) * Math.min(Math.abs(ecart), vitesse * dt);
          tourner(ecart < 0);
          if (e === "course" && maintenant - derniereBouffee.current > 170) {
            derniereBouffee.current = maintenant;
            souffler(ecart < 0 ? 1 : -1);
          }
        }
      } else if (
        !reduit.current &&
        e === "repos" &&
        !parle.current &&
        maintenant > prochaineAction.current
      ) {
        choisirAction();
      }

      // Sommeil après inactivité (bâillement d'abord), au sol ou sur la barre
      if (
        (e === "repos" || e === "assis" || e === "regarde" || e === "perche") &&
        !parle.current &&
        Date.now() - derniereActivite.current > SOMMEIL_APRES
      ) {
        setExpression("baille");
        setEtat("baille", 1500, () => {
          setExpression("dort");
          setEtat("sommeil");
        });
      }

      // Au repos, elle se tourne vers la souris
      const el = racine.current;
      if (el) {
        const s = souris.current;
        if (s && e === "repos") {
          const centreX = x.current + l / 2;
          if (Math.abs(s.x - centreX) > 60) tourner(s.x < centreX);
        }
        el.style.setProperty("--saut", `${y.current.toFixed(1)}px`);
        el.style.setProperty("--ombre", Math.max(0.35, 1 - y.current / 220).toFixed(3));

        x.current = Math.min(Math.max(x.current, 8), max);
        el.style.transform = `translate3d(${x.current.toFixed(1)}px, ${(-y.current).toFixed(1)}px, 0)`;
      }

      image = requestAnimationFrame(tour);
    };

    image = requestAnimationFrame(tour);
    return () => {
      cancelAnimationFrame(image);
      quitterPerchoir();
      document.documentElement.classList.remove("terrassement");
    };
  }, [monte, masque, atterrir, choisirAction, descendre, dire, quitterPerchoir, setEtat, setExpression, souffler, tourner]);

  /* -------------------------------- activité : réveil, position de la souris */

  useEffect(() => {
    if (!monte || masque) return;
    const activite = () => {
      derniereActivite.current = Date.now();
      const e = etatRef.current;
      if (e === "sommeil" || e === "baille") {
        setExpression("surprise", 900);
        setEtat("repos");
        prochaineAction.current = performance.now() + 2500;
        dire(compagnon.reveil, 2600);
      }
    };
    const bouge = (event: PointerEvent) => {
      souris.current = { x: event.clientX, y: event.clientY, t: Date.now() };
      activite();
    };
    window.addEventListener("pointermove", bouge, { passive: true });
    window.addEventListener("scroll", activite, { passive: true });
    window.addEventListener("keydown", activite);
    return () => {
      window.removeEventListener("pointermove", bouge);
      window.removeEventListener("scroll", activite);
      window.removeEventListener("keydown", activite);
    };
  }, [monte, masque, dire, setEtat, setExpression]);

  /* ------------------------------ une réplique par section, à la première vue */

  useEffect(() => {
    if (!monte || masque || typeof IntersectionObserver === "undefined") return;
    const dejaVues = new Set<string>();
    const observateur = new IntersectionObserver(
      (entrees) => {
        for (const entree of entrees) {
          const id = entree.target.id;
          if (!entree.isIntersecting || dejaVues.has(id)) continue;
          dejaVues.add(id);
          const replique = compagnon.sections[id];
          if (!replique) continue;
          const e = etatRef.current;
          if (["porte", "saut", "chute", "grimpe", "invoque"].includes(e)) continue;
          setExpression("joie", 2000);
          if (!perchee.current) setEtat("salut", 1500, () => setEtat("repos"));
          dire(replique);
        }
      },
      { rootMargin: "-40% 0px -50% 0px" }
    );
    // Elle attend que l'écran de chargement ait disparu, sinon sa première réplique serait cachée dessous
    let annule = false;
    let depart: number | undefined;
    finDuChargement().then(() => {
      if (annule) return;
      depart = window.setTimeout(() => {
        Object.keys(compagnon.sections).forEach((id) => {
          const section = document.getElementById(id);
          if (section) observateur.observe(section);
        });
      }, 1200);
    });
    return () => {
      annule = true;
      window.clearTimeout(depart);
      observateur.disconnect();
    };
  }, [monte, masque, dire, setEtat, setExpression]);

  /* ------------------------------------------- attraper, lâcher, cliquer */

  const surAppui = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (reduit.current || event.button !== 0) return;
    glisse.current = { id: event.pointerId, x0: event.clientX, y0: event.clientY, deplace: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const surDeplacement = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const g = glisse.current;
    if (!g || g.id !== event.pointerId) return;
    if (!g.deplace) {
      if (Math.hypot(event.clientX - g.x0, event.clientY - g.y0) < 8) return;
      g.deplace = true;
      vy.current = 0;
      quitterPerchoir();
      setSalto(false);
      setExpression("surprise");
      setEtat("porte");
      dire(compagnon.attrape, 2400);
    }
    // On le tient par le col
    x.current = event.clientX - largeur() / 2;
    y.current = Math.max(0, window.innerHeight - event.clientY - hauteur() * 0.62);
    derniereActivite.current = Date.now();
  };

  const surRelache = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const g = glisse.current;
    if (!g || g.id !== event.pointerId) return;
    glisse.current = null;
    if (!g.deplace) return; // simple clic : géré par onClick
    ignoreClic.current = true;
    if (y.current > 2) {
      vy.current = 0;
      setEtat("chute");
    } else {
      y.current = 0;
      atterrir();
    }
    window.setTimeout(() => dire(compagnon.lache, 2000), 350);
  };

  /** Clic simple : saut (ou descente si elle est sur la barre). */
  const actionClic = () => {
    const e = etatRef.current;
    if (["saut", "chute", "accroupi", "grimpe", "invoque"].includes(e)) return;
    if (perchee.current) {
      descendre();
      dire(compagnon.lache, 2000);
      return;
    }
    clics.current += 1;
    const avecSalto = clics.current % 4 === 0;
    sauter(avecSalto);
    dire(avecSalto ? compagnon.salto : compagnon.clics[(clics.current - 1) % compagnon.clics.length], 2600);
  };

  /** Un clic attend 240 ms : un second clic entre-temps = double-clic = titans. */
  const surClic = () => {
    if (ignoreClic.current) {
      ignoreClic.current = false;
      return;
    }
    derniereActivite.current = Date.now();
    if (minuterieClic.current !== undefined) {
      window.clearTimeout(minuterieClic.current);
      minuterieClic.current = undefined;
      invoquer();
      return;
    }
    minuterieClic.current = window.setTimeout(() => {
      minuterieClic.current = undefined;
      actionClic();
    }, 240);
  };

  /* ------------------------------------------------------ masquer, rappeler */

  const masquer = () => {
    quitterPerchoir();
    y.current = 0;
    setEtat("repos");
    setMasque(true);
    setBulle(null);
    try {
      localStorage.setItem(CLE_STOCKAGE, "1");
    } catch {
      /* rien à faire */
    }
  };

  const rappeler = () => {
    setMasque(false);
    derniereActivite.current = Date.now();
    try {
      localStorage.removeItem(CLE_STOCKAGE);
    } catch {
      /* rien à faire */
    }
    window.setTimeout(() => dire(compagnon.retour, 2400), 300);
  };

  if (!monte) return null;

  if (masque) {
    return (
      <button type="button" className="compagnon-rappel" onClick={rappeler} aria-label={`Faire revenir ${compagnon.nom}`}>
        <img src={PORTRAITS.neutre} alt="" width={40} height={40} />
      </button>
    );
  }

  const classes = [
    "compagnon",
    `compagnon--${etat}`,
    `exp-${expression}`,
    regardeGauche ? "compagnon--gauche" : "",
    salto ? "compagnon--salto" : "",
    bulle ? "compagnon--parle" : "",
    perchee.current ? "compagnon--perchee" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      <div className="sumi-poussieres" aria-hidden="true">
        {poussieres.map((p) => (
          <span key={p.id} className="sumi-poussiere" style={{ left: p.x, ["--sens" as string]: p.sens }} />
        ))}
      </div>

      {terrassement ? (
        <div className="terrassement-sfx" aria-hidden="true">
          <span>BOUM</span>
          <span>BOUM</span>
          <span>DOUM…</span>
        </div>
      ) : null}

      <div
        ref={racine}
        className={classes}
        style={{ transform: `translate3d(${x.current.toFixed(1)}px, ${(-y.current).toFixed(1)}px, 0)` }}
      >
        {bulle ? (
          <p ref={bulleRef} className="compagnon__bulle" role="status">
            <img className="compagnon__portrait" src={PORTRAITS[expression]} alt="" width={56} height={56} />
            <span>{bulle.texte}</span>
          </p>
        ) : null}

        {etat === "sommeil" ? (
          <span className="compagnon__zzz" aria-hidden="true">
            z<span>z</span>
            <span>z</span>
          </span>
        ) : null}

        <span className="compagnon__ombre" aria-hidden="true" />

        <button
          type="button"
          className="compagnon__corps"
          onClick={surClic}
          onPointerDown={surAppui}
          onPointerMove={surDeplacement}
          onPointerUp={surRelache}
          onPointerCancel={surRelache}
          aria-label={`${compagnon.nom}, le compagnon du site. Cliquer pour le faire sauter, glisser pour le déplacer.`}
        >
          <Personnage ref={dessin} pose={poseDe(etat)} />
        </button>

        <button type="button" className="compagnon__masquer" onClick={masquer} aria-label={`Masquer ${compagnon.nom}`}>
          ×
        </button>
      </div>
    </>
  );
}

/* ==========================================================================
   L'illustration d'Ymir : une image peinte par pose (public/ymir), toutes à
   la même échelle. Chaque image est calée sur le pendentif bleu, au centre
   de la boîte, pour que le corps ne saute pas quand la pose change. Les
   mouvements (respiration, pas, saut, sommeil…) sont faits en CSS.
   ========================================================================== */

type Pose = "debout" | "marche" | "assise" | "endormie" | "salut";

/** Taille d'affichage sur ordinateur (px CSS) et position du pendentif dans l'image (0 à 1, depuis la gauche). */
const POSES: { nom: Pose; l: number; h: number; repere: number }[] = [
  { nom: "debout", l: 44.5, h: 161, repere: 0.573 },
  { nom: "marche", l: 72.5, h: 159, repere: 0.604 },
  { nom: "assise", l: 54.5, h: 148.5, repere: 0.453 },
  { nom: "endormie", l: 53, h: 142.5, repere: 0.446 },
  { nom: "salut", l: 53.5, h: 160.5, repere: 0.446 },
];

const BOITE_L = 112; // taille de la boîte d'Ymir sur ordinateur
const BOITE_H = 168;
const SOL = 4; // les pieds se posent 4 px au-dessus du bas de la boîte

function poseDe(etat: Etat): Pose {
  switch (etat) {
    case "marche":
    case "course":
      return "marche";
    case "assis":
    case "baille":
    case "perche":
      return "assise";
    case "sommeil":
      return "endormie";
    case "salut":
    case "invoque":
      return "salut";
    default:
      return "debout";
  }
}

function Personnage({ ref, pose }: { ref: React.Ref<HTMLSpanElement>; pose: Pose }) {
  return (
    <span ref={ref} className="compagnon__dessin" aria-hidden="true">
      {POSES.map((p) => {
        const largeur = (p.l / BOITE_L) * 100;
        return (
          <img
            key={p.nom}
            className={`compagnon__pose compagnon__pose--${p.nom}${p.nom === pose ? " compagnon__pose--active" : ""}`}
            src={`/ymir/${p.nom}.webp`}
            alt=""
            draggable={false}
            style={{
              left: `${(50 - p.repere * largeur).toFixed(2)}%`,
              bottom: `${((SOL / BOITE_H) * 100).toFixed(2)}%`,
              width: `${largeur.toFixed(2)}%`,
              height: `${((p.h / BOITE_H) * 100).toFixed(2)}%`,
            }}
          />
        );
      })}
    </span>
  );
}
