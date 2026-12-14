#!/usr/bin/env python3
"""Prepara o projeto Android gerado pelo Capacitor (pasta android/, não versionada).

Roda no CI depois de `npx cap add android` + `npx cap sync android`:
1. Gera os ícones do launcher a partir do ícone maskable do PWA
   (public/icons/icon-512x512-maskable.png) em todas as densidades,
   incluindo foreground do ícone adaptativo e versão redonda.
2. Ajusta a cor de fundo do ícone adaptativo para o fundo do ícone.
3. Declara no AndroidManifest as permissões de localização (fina e
   aproximada) e de notificações. A geolocalização da WebView funciona
   com isso: o BridgeWebChromeClient do Capacitor pede a permissão em
   tempo de execução quando o site chama navigator.geolocation.

Requer Pillow (pip install pillow).
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android" / "app" / "src" / "main" / "res"
MANIFEST = ROOT / "android" / "app" / "src" / "main" / "AndroidManifest.xml"
FONTE = ROOT / "public" / "icons" / "icon-512x512-maskable.png"

# densidade -> (launcher legado, foreground adaptativo)
DENSIDADES = {
    "mdpi": (48, 108),
    "hdpi": (72, 162),
    "xhdpi": (96, 216),
    "xxhdpi": (144, 324),
    "xxxhdpi": (192, 432),
}

PERMISSOES = [
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.ACCESS_COARSE_LOCATION",
    "android.permission.POST_NOTIFICATIONS",
]


def redondo(img: Image.Image, tamanho: int) -> Image.Image:
    base = img.resize((tamanho, tamanho), Image.LANCZOS).convert("RGBA")
    mascara = Image.new("L", (tamanho * 4, tamanho * 4), 0)
    ImageDraw.Draw(mascara).ellipse((0, 0, tamanho * 4, tamanho * 4), fill=255)
    base.putalpha(mascara.resize((tamanho, tamanho), Image.LANCZOS))
    return base


def gerar_icones() -> str:
    fonte = Image.open(FONTE).convert("RGB")
    fundo = "#%02X%02X%02X" % fonte.getpixel((2, 2))
    for densidade, (legado, foreground) in DENSIDADES.items():
        pasta = RES / f"mipmap-{densidade}"
        pasta.mkdir(parents=True, exist_ok=True)
        fonte.resize((legado, legado), Image.LANCZOS).save(pasta / "ic_launcher.png")
        redondo(fonte, legado).save(pasta / "ic_launcher_round.png")
        fonte.resize((foreground, foreground), Image.LANCZOS).save(
            pasta / "ic_launcher_foreground.png"
        )
    valores = RES / "values" / "ic_launcher_background.xml"
    if valores.exists():
        texto = valores.read_text(encoding="utf-8")
        import re

        texto = re.sub(r"#[0-9A-Fa-f]{6,8}", fundo, texto, count=1)
        valores.write_text(texto, encoding="utf-8")
    return fundo


def declarar_permissoes() -> list[str]:
    texto = MANIFEST.read_text(encoding="utf-8")
    adicionadas = []
    for permissao in PERMISSOES:
        if permissao in texto:
            continue
        linha = f'    <uses-permission android:name="{permissao}" />\n'
        texto = texto.replace("</manifest>", linha + "</manifest>")
        adicionadas.append(permissao)
    MANIFEST.write_text(texto, encoding="utf-8")
    return adicionadas


def main() -> int:
    if not MANIFEST.exists():
        print(f"AndroidManifest não encontrado: {MANIFEST}", file=sys.stderr)
        return 1
    fundo = gerar_icones()
    adicionadas = declarar_permissoes()
    print(f"Ícones gerados (fundo {fundo}); permissões adicionadas: {adicionadas}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
