#!/usr/bin/env python3
"""
scripts/extract_chupito.py
Extrae los sprites de CHUPITO! desde el boceto a color (assets/chupito/boceto/chupito_mockup.webp).

A diferencia de las láminas de GAROZO (sólo lápiz), este arte tiene rellenos amarillos claros,
así que el papel se detecta por color (poca saturación + mucha luz) y no por luminancia:
así el amarillo de la botella y del trago no se vuelve transparente.
"""

import os
import cv2
import numpy as np

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE_DIR, "assets", "chupito", "boceto", "chupito_mockup.webp")
OUT = os.path.join(BASE_DIR, "assets", "chupito")

PAPER_BGR = (226, 240, 247)  # crema del papel, para borrar zonas


def cut_out(img, x1, y1, x2, y2, erase=(), erase_polys=(), fix=None, sat_max=48, val_min=185, pad=4):
    """
    Recorta y vuelve transparente el papel conectado al borde del recorte.
    erase:       rectángulos (x1, y1, x2, y2) a pintar de papel, en coordenadas de la lámina.
    erase_polys: polígonos [(x, y), ...] a pintar de papel (para seguir contornos).
    fix:         función fix(crop_bgr, xs_abs, ys_abs) que limpia por color antes de recortar.
    """
    crop = img[y1:y2, x1:x2].copy()
    for (ex1, ey1, ex2, ey2) in erase:
        crop[max(0, ey1 - y1):max(0, ey2 - y1), max(0, ex1 - x1):max(0, ex2 - x1)] = PAPER_BGR
    for poly in erase_polys:
        pts = np.array([[px - x1, py - y1] for px, py in poly], np.int32)
        cv2.fillPoly(crop, [pts], PAPER_BGR)
    if fix:
        ys_abs, xs_abs = np.mgrid[y1:y2, x1:x2]
        fix(crop, xs_abs, ys_abs)

    h, w = crop.shape[:2]
    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    paper = ((hsv[:, :, 1] <= sat_max) & (hsv[:, :, 2] >= val_min)).astype(np.uint8)

    _n, labels = cv2.connectedComponents(paper)
    border = np.concatenate([labels[0, :], labels[-1, :], labels[:, 0], labels[:, -1]])
    outside_ids = set(np.unique(border)) - {0}
    outside = np.isin(labels, list(outside_ids)) & (paper == 1)

    alpha = np.full((h, w), 255, np.uint8)
    alpha[outside] = 0
    # Borde suave para que no se vea dentado
    alpha = cv2.GaussianBlur(alpha, (3, 3), 0)

    rgba = np.dstack([crop, alpha])
    ys, xs = np.where(alpha > 20)
    if len(ys):
        rgba = rgba[max(0, ys.min() - pad):ys.max() + pad, max(0, xs.min() - pad):xs.max() + pad]
    return rgba


def save(name, rgba, scale=1.0):
    if scale != 1.0:
        rgba = cv2.resize(rgba, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
    cv2.imwrite(os.path.join(OUT, name), rgba, [cv2.IMWRITE_PNG_COMPRESSION, 9])
    print(f"  [OK] {name} {rgba.shape[1]}x{rgba.shape[0]}")


def main():
    img = cv2.imread(SRC)
    if img is None:
        raise FileNotFoundError(SRC)
    os.makedirs(OUT, exist_ok=True)
    print("[*] Extrayendo sprites de CHUPITO!...")

    # Logo "CHUPITO!" completo (letras y=76..205) con TODO su subrayado rojo (hasta y≈222).
    # Se limpia por color para no tocar las letras:
    #  - rayos rojos de arriba: pixeles rojizos por encima de y=108
    #  - texto "PARTY GAME": pixeles oscuros por debajo de y=202 a la derecha de x=105
    def fix_logo(crop, xs, ys):
        hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
        # El negro del boceto es cálido (tono marrón), así que el rojo exige además brillo
        reddish = (hsv[:, :, 1] > 90) & (hsv[:, :, 2] > 140) & ((hsv[:, :, 0] < 20) | (hsv[:, :, 0] > 160))
        dark = hsv[:, :, 2] < 150
        crop[~dark & (ys < 108)] = PAPER_BGR                     # rayos (no toca letras negras)
        crop[~reddish & (ys >= 202) & (xs >= 105)] = PAPER_BGR   # todo lo que no es subrayado

    save("logo_chupito.png", cut_out(img, 20, 70, 374, 226, fix=fix_logo))

    # Botella corriendo con el chupito (pantalla 1). Se borra el cartel "¡Rápido Chupito...!"
    # con un polígono que sigue el hombro de la botella, dejando el chupito y sus gotas.
    run_box = [(207, 248), (374, 248), (374, 386), (288, 386), (288, 401),
               (262, 401), (250, 376), (212, 334)]
    def fix_run(crop, xs, ys):
        # Restos amarillos del cartel pegados al hombro de la botella: en cada fila, se borra
        # el amarillo que queda a la DERECHA del contorno negro (el relleno de la botella está a la izquierda).
        hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
        dark = hsv[:, :, 2] < 110
        yellow = (hsv[:, :, 0] >= 12) & (hsv[:, :, 0] <= 40) & (hsv[:, :, 1] > 60)
        oy, ox = ys[0, 0], xs[0, 0]
        for y in range(330, 411):
            r = y - oy
            seg = np.where(dark[r, 190 - ox:268 - ox])[0]
            if len(seg) == 0:
                continue
            right = 190 - ox + seg.max() + 1
            row = slice(right, 292 - ox)
            crop[r, row][yellow[r, row]] = PAPER_BGR
        # Motitas amarillas sueltas del cartel, lejos de la botella (el chupito empieza en y=388)
        crop[yellow & (xs >= 250) & (ys < 386)] = PAPER_BGR
        crop[yellow & (xs >= 198) & (ys < 335)] = PAPER_BGR

    save("bottle_run.png", cut_out(img, 18, 263, 374, 597, fix=fix_run, erase_polys=[run_box],
                                   erase=[(140, 579, 374, 597)]))

    # Botella caminando y brindando (pantalla 3) — la pose más limpia, se usa en reposo
    save("bottle_idle.png", cut_out(img, 828, 738, 1138, 1000))

    # Botella guiñando y levantando el trago (pantalla 4) — festejo
    save("bottle_cheer.png", cut_out(img, 1184, 104, 1508, 380,
                                     erase=[(1184, 100, 1336, 130), (1424, 100, 1508, 120)]))

    # Objetos sueltos (son pequeños en el boceto: se agrandan x2)
    save("shot.png", cut_out(img, 476, 524, 540, 594), scale=2.0)
    save("crown.png", cut_out(img, 476, 614, 554, 680), scale=2.0)
    save("triple_shots.png", cut_out(img, 436, 774, 562, 868, erase=[(400, 760, 472, 819)]), scale=2.0)
    save("shots_cheers.png", cut_out(img, 98, 918, 308, 1000), scale=1.6)

    print("[SUCCESS] Listo.")


if __name__ == "__main__":
    main()
