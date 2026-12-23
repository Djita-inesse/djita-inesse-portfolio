// Génère les PDF des CV et leurs aperçus PNG dans public/ à partir des
// fichiers HTML de ce dossier.
// Usage : node cv/generer.mjs
// Il faut Chrome ou Edge (ou CHROME_PATH) et une connexion : la police Inter
// vient de Google Fonts.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ici = dirname(fileURLToPath(import.meta.url));
const dossierPublic = join(ici, "..", "public");
const cvs = ["cv-fullstack", "cv-gestion-projet"];

const navigateur = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((chemin) => chemin && existsSync(chemin));

if (!navigateur) {
  throw new Error("Chrome ou Edge introuvable : indiquer son chemin dans CHROME_PATH.");
}

const profil = mkdtempSync(join(tmpdir(), "cv-chrome-"));
const options = [
  "--headless=new",
  "--disable-gpu",
  "--hide-scrollbars",
  `--user-data-dir=${profil}`,
  // Laisse le temps à la police de se charger avant l'impression
  "--virtual-time-budget=8000",
];
const lancer = (args) => execFileSync(navigateur, [...options, ...args], { stdio: "ignore", timeout: 120_000 });

try {
  for (const nom of cvs) {
    const source = pathToFileURL(join(ici, `${nom}.html`)).href;
    const pdf = join(dossierPublic, `${nom}.pdf`);

    lancer(["--no-pdf-header-footer", `--print-to-pdf=${pdf}`, source]);
    // Une page A4 fait 794 × 1123 px CSS : × 1,146 donne un aperçu de 910 px de large.
    lancer([
      "--window-size=794,1123",
      "--force-device-scale-factor=1.146",
      `--screenshot=${join(dossierPublic, `${nom}-apercu.png`)}`,
      source,
    ]);

    const pages = (readFileSync(pdf, "latin1").match(/\/Type\s*\/Page\b/g) ?? []).length;
    console.log(`${nom}.pdf : ${pages} page${pages > 1 ? "s" : ""}`);
    if (pages !== 1) {
      console.error(`  ${nom} déborde sur une deuxième page : raccourcir le texte ou réduire --corps dans cv.css.`);
      process.exitCode = 1;
    }
  }
} finally {
  rmSync(profil, { recursive: true, force: true });
}
