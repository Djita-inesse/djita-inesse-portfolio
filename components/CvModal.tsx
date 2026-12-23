"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { CV_OPEN_EVENT } from "@/components/CvButton";
import type { CvOpenDetail } from "@/components/CvButton";
import { cvs } from "@/content/data";
import type { Cv } from "@/content/data";

/**
 * Fenêtre des CV : étape 1, choix entre les deux CV (avec aperçu) ;
 * étape 2, lecture du PDF avec téléchargement ou ouverture dans un onglet.
 */
export default function CvModal() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titreRef = useRef<HTMLHeadingElement>(null);
  const [selected, setSelected] = useState<Cv | null>(null);

  const close = useCallback(() => dialogRef.current?.close(), []);

  // Le bouton cliqué (une carte ou « Retour ») disparaît quand la vue change :
  // le focus passe sur le titre de la nouvelle vue au lieu d'être perdu.
  useEffect(() => {
    if (dialogRef.current?.open) titreRef.current?.focus();
  }, [selected]);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const { id } = (event as CustomEvent<CvOpenDetail>).detail ?? {};
      const cv = id ? cvs.find((item) => item.id === id && item.file) : undefined;
      setSelected(cv ?? null);
      const dialog = dialogRef.current;
      if (dialog && !dialog.open) {
        dialog.showModal();
        titreRef.current?.focus();
        document.body.style.overflow = "hidden";
      }
    };
    window.addEventListener(CV_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(CV_OPEN_EVENT, onOpen);
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="cv-modal"
      aria-labelledby="cv-modal-titre"
      onClose={() => {
        document.body.style.overflow = "";
        setSelected(null);
      }}
      onClick={(event) => {
        // Clic sur le fond (hors de la boîte) : fermeture
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="cv-modal__boite">
        <div className="cv-modal__tete">
          {selected ? (
            <button type="button" className="cv-modal__retour" onClick={() => setSelected(null)}>
              ← Retour
            </button>
          ) : (
            <p className="etiquette">MES CV</p>
          )}
          <button type="button" className="cv-modal__fermer" onClick={close} aria-label="Fermer">
            ✕
          </button>
        </div>

        {selected?.file ? (
          <div className="cv-lecteur">
            <div className="cv-lecteur__barre">
              <div>
                <h2 id="cv-modal-titre" className="cv-modal__titre" ref={titreRef} tabIndex={-1}>
                  {selected.title.toUpperCase()}
                </h2>
                <p className="cv-modal__sous-titre">{selected.subtitle}</p>
              </div>
              <div className="cv-lecteur__actions">
                <a
                  className="bouton bouton--contour bouton--50 cv-lecteur__ouvrir"
                  href={selected.file}
                  target="_blank"
                  rel="noreferrer"
                >
                  OUVRIR
                </a>
                <a
                  className="bouton bouton--plein bouton--50 cv-lecteur__telecharger"
                  href={selected.file}
                  download={selected.downloadName}
                >
                  TÉLÉCHARGER
                </a>
              </div>
            </div>
            <div className="cv-lecteur__document">
              <iframe
                className="cv-lecteur__pdf"
                src={`${selected.file}#view=FitH&toolbar=0&navpanes=0`}
                title={`Aperçu du ${selected.title}`}
              />
              {/* Les navigateurs mobiles n'affichent pas toujours un PDF intégré :
                  on y montre l'image de la première page, qui ouvre le PDF au toucher. */}
              {selected.preview ? (
                <a
                  className="cv-lecteur__image"
                  href={selected.file}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Ouvrir le ${selected.title} en PDF`}
                >
                  <img src={selected.preview} alt="" />
                </a>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="cv-choix">
            <h2 id="cv-modal-titre" className="cv-modal__titre" ref={titreRef} tabIndex={-1}>
              QUEL CV CONSULTER ?
            </h2>
            <ul className="cv-choix__liste">
              {cvs.map((cv) => (
                <li key={cv.id}>
                  <button
                    type="button"
                    className="cv-carte"
                    disabled={!cv.file}
                    onClick={() => setSelected(cv)}
                  >
                    <span className="cv-carte__apercu">
                      {cv.preview ? (
                        <img src={cv.preview} alt="" />
                      ) : (
                        <span className="cv-carte__vide">Bientôt disponible</span>
                      )}
                    </span>
                    <span className="cv-carte__texte">
                      <span className="cv-carte__titre">{cv.title}</span>
                      <span className="cv-carte__sous-titre">{cv.subtitle}</span>
                    </span>
                    {cv.file ? (
                      <span className="cv-carte__action" aria-hidden="true">
                        VISUALISER →
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </dialog>
  );
}
