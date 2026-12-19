#!/usr/bin/env python3
"""Prepara o projeto Android gerado pelo Capacitor (pasta android/, não versionada).

Roda no CI depois de `npx cap add android` + `npx cap sync android`:
1. Gera os ícones do launcher a partir do ícone do PWA
   (public/icons/icon-512x512.png) em todas as densidades, incluindo
   foreground do ícone adaptativo (com respiro na zona segura, para a
   máscara do launcher não cortar a logo) e versão redonda.
2. Ajusta a cor de fundo do ícone adaptativo para o fundo do ícone.
3. Declara no AndroidManifest as permissões de localização (fina e
   aproximada) e de notificações. A geolocalização da WebView funciona
   com isso: o BridgeWebChromeClient do Capacitor pede a permissão em
   tempo de execução quando o site chama navigator.geolocation.
4. Carimba a versão no build.gradle (versionCode e versionName).
5. Liga o Firebase Cloud Messaging: copia o google-services.json da raiz
   do repo (se existir) para android/app/ e garante o plugin do Google
   Services nos build.gradle; cria o canal de notificação "alertas" no
   MainActivity e declara ícone/cor padrão das notificações FCM.
6. Assinatura de lançamento: se as variáveis ANDROID_KEYSTORE_PATH,
   ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS e ANDROID_KEY_PASSWORD
   estiverem no ambiente (secrets do GitHub Actions), injeta o
   signingConfig release no build.gradle. A keystore nunca vai no repo.

Requer Pillow (pip install pillow).
"""
import os
import re
import shutil
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android" / "app" / "src" / "main" / "res"
MANIFEST = ROOT / "android" / "app" / "src" / "main" / "AndroidManifest.xml"
FONTE = ROOT / "public" / "icons" / "icon-512x512.png"
BUILD_GRADLE = ROOT / "android" / "app" / "build.gradle"

# Versão oficial do APK (link na página /sobre).
# Ao subir a versão, atualizar junto: appendUserAgent em
# capacitor.config.ts e public/apk.json (é o que faz o aviso de
# atualização aparecer dentro do APK já instalado).
VERSAO_CODIGO = 202612183
VERSAO_NOME = "1.2.2"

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


# O launcher só mostra o centro do foreground adaptativo (72dp de
# 108dp) e ainda mascara em círculo/squircle. Sem respiro, a logo
# sai com zoom e cortada nas bordas na gaveta de aplicativos.
ESCALA_FOREGROUND = 0.72


def com_respiro(fonte: Image.Image, tamanho: int, escala: float) -> Image.Image:
    arte = fonte.resize((round(tamanho * escala),) * 2, Image.LANCZOS)
    img = Image.new("RGB", (tamanho, tamanho), fonte.getpixel((2, 2)))
    img.paste(arte, ((tamanho - arte.width) // 2, (tamanho - arte.height) // 2))
    return img


def gerar_icones() -> str:
    fonte = Image.open(FONTE).convert("RGB")
    fundo = "#%02X%02X%02X" % fonte.getpixel((2, 2))
    for densidade, (legado, foreground) in DENSIDADES.items():
        pasta = RES / f"mipmap-{densidade}"
        pasta.mkdir(parents=True, exist_ok=True)
        fonte.resize((legado, legado), Image.LANCZOS).save(pasta / "ic_launcher.png")
        redondo(fonte, legado).save(pasta / "ic_launcher_round.png")
        com_respiro(fonte, foreground, ESCALA_FOREGROUND).save(
            pasta / "ic_launcher_foreground.png"
        )
    valores = RES / "values" / "ic_launcher_background.xml"
    if valores.exists():
        texto = valores.read_text(encoding="utf-8")
        texto = re.sub(r"#[0-9A-Fa-f]{6,8}", fundo, texto, count=1)
        valores.write_text(texto, encoding="utf-8")
    return fundo


# Ícone pequeno da notificação: silhueta branca de frente de ônibus
# sobre transparente (o Android tinge com a cor da notificação).
# Ícone colorido aqui vira círculo genérico na barra de status.
DENSIDADES_NOTIFICACAO = {"mdpi": 24, "hdpi": 36, "xhdpi": 48,
                          "xxhdpi": 72, "xxxhdpi": 96}


def gerar_icone_notificacao() -> None:
    escala = 4
    for densidade, tamanho in DENSIDADES_NOTIFICACAO.items():
        t = tamanho * escala
        img = Image.new("RGBA", (t, t), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        branco = (255, 255, 255, 255)
        transparente = (0, 0, 0, 0)
        # Espelhos
        d.rounded_rectangle([t * 0.04, t * 0.30, t * 0.16, t * 0.46],
                            radius=t * 0.04, fill=branco)
        d.rounded_rectangle([t * 0.84, t * 0.30, t * 0.96, t * 0.46],
                            radius=t * 0.04, fill=branco)
        # Carroceria
        d.rounded_rectangle([t * 0.14, t * 0.10, t * 0.86, t * 0.82],
                            radius=t * 0.14, fill=branco)
        # Para-brisa (recorte)
        d.rounded_rectangle([t * 0.24, t * 0.22, t * 0.76, t * 0.44],
                            radius=t * 0.06, fill=transparente)
        # Faixa da grade (recorte)
        d.rounded_rectangle([t * 0.34, t * 0.56, t * 0.66, t * 0.64],
                            radius=t * 0.03, fill=transparente)
        # Faróis (recortes)
        for x in (0.27, 0.73):
            d.ellipse([t * (x - 0.055), t * 0.645, t * (x + 0.055), t * 0.755],
                      fill=transparente)
        # Rodas
        d.rounded_rectangle([t * 0.20, t * 0.80, t * 0.34, t * 0.94],
                            radius=t * 0.04, fill=branco)
        d.rounded_rectangle([t * 0.66, t * 0.80, t * 0.80, t * 0.94],
                            radius=t * 0.04, fill=branco)
        pasta = RES / f"drawable-{densidade}"
        pasta.mkdir(parents=True, exist_ok=True)
        img.resize((tamanho, tamanho), Image.LANCZOS).save(
            pasta / "ic_stat_onibus.png")
    # Cor de tingimento (amarelo do app)
    valores = RES / "values"
    valores.mkdir(parents=True, exist_ok=True)
    (valores / "cores_notificacao.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        "<resources>\n"
        '    <color name="cor_notificacao">#FACC15</color>\n'
        "</resources>\n",
        encoding="utf-8",
    )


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


def ajustar_versao() -> str:
    texto = BUILD_GRADLE.read_text(encoding="utf-8")
    texto, n_codigo = re.subn(
        r"versionCode\s+\d+", f"versionCode {VERSAO_CODIGO}", texto, count=1
    )
    texto, n_nome = re.subn(
        r'versionName\s+"[^"]*"', f'versionName "{VERSAO_NOME}"', texto, count=1
    )
    if not n_codigo or not n_nome:
        raise SystemExit("versionCode/versionName não encontrados no build.gradle")
    BUILD_GRADLE.write_text(texto, encoding="utf-8")
    return VERSAO_NOME



def preparar_fcm() -> list[str]:
    feitos = []
    origem = ROOT / "google-services.json"
    destino = ROOT / "android" / "app" / "google-services.json"
    if origem.exists() and not destino.exists():
        shutil.copyfile(origem, destino)
        feitos.append("google-services.json copiado")
    if not destino.exists():
        print("AVISO: google-services.json ausente; push FCM não vai funcionar",
              file=sys.stderr)
    # Plugin do Google Services (classpath na raiz, apply no app)
    raiz = ROOT / "android" / "build.gradle"
    if raiz.exists():
        texto = raiz.read_text(encoding="utf-8")
        if "com.google.gms:google-services" not in texto:
            texto = texto.replace(
                "dependencies {",
                "dependencies {\n        classpath 'com.google.gms:google-services:4.4.2'",
                1,
            )
            raiz.write_text(texto, encoding="utf-8")
            feitos.append("classpath google-services")
    app = BUILD_GRADLE.read_text(encoding="utf-8")
    if "com.google.gms.google-services" not in app:
        app += "\napply plugin: 'com.google.gms.google-services'\n"
        BUILD_GRADLE.write_text(app, encoding="utf-8")
        feitos.append("apply google-services")
    # Ícone/cor padrão da notificação FCM + canal padrão
    manifest = MANIFEST.read_text(encoding="utf-8")
    metas = {
        "com.google.firebase.messaging.default_notification_icon":
            "@drawable/ic_stat_onibus",
        "com.google.firebase.messaging.default_notification_color":
            "@color/cor_notificacao",
        "com.google.firebase.messaging.default_notification_channel_id":
            "alertas",
    }
    for nome, valor in metas.items():
        if nome not in manifest:
            linha = (f'        <meta-data android:name="{nome}" '
                     f'android:value="{valor}" />\n')
            manifest = manifest.replace("</application>", linha + "    </application>")
            feitos.append(f"meta {nome.rsplit('.', 1)[-1]}")
    MANIFEST.write_text(manifest, encoding="utf-8")
    # Canal "alertas" criado na abertura do app
    for main_activity in (ROOT / "android" / "app" / "src" / "main" / "java").rglob("MainActivity.java"):
        texto = main_activity.read_text(encoding="utf-8")
        if "alertas" in texto:
            continue
        texto = texto.replace(
            "import com.getcapacitor.BridgeActivity;",
            "import com.getcapacitor.BridgeActivity;\n"
            "import android.app.NotificationChannel;\n"
            "import android.app.NotificationManager;\n"
            "import android.os.Build;\n"
            "import android.os.Bundle;",
        )
        texto = texto.replace(
            "public class MainActivity extends BridgeActivity {}",
            "public class MainActivity extends BridgeActivity {\n"
            "    @Override\n"
            "    public void onCreate(Bundle savedInstanceState) {\n"
            "        super.onCreate(savedInstanceState);\n"
            "        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {\n"
            "            NotificationChannel canal = new NotificationChannel(\n"
            "                \"alertas\", \"Alertas de ônibus\",\n"
            "                NotificationManager.IMPORTANCE_HIGH);\n"
            "            canal.setDescription(\"Aviso quando o ônibus está chegando\");\n"
            "            NotificationManager nm = getSystemService(NotificationManager.class);\n"
            "            if (nm != null) nm.createNotificationChannel(canal);\n"
            "        }\n"
            "    }\n"
            "}",
        )
        main_activity.write_text(texto, encoding="utf-8")
        feitos.append("canal alertas no MainActivity")
    return feitos


def preparar_assinatura() -> bool:
    caminho = os.environ.get("ANDROID_KEYSTORE_PATH")
    if not caminho:
        return False
    texto = BUILD_GRADLE.read_text(encoding="utf-8")
    if "signingConfigs" in texto:
        return True
    bloco = (
        "\nandroid {\n"
        "    signingConfigs {\n"
        "        release {\n"
        "            storeFile file(System.getenv('ANDROID_KEYSTORE_PATH'))\n"
        "            storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')\n"
        "            keyAlias System.getenv('ANDROID_KEY_ALIAS')\n"
        "            keyPassword System.getenv('ANDROID_KEY_PASSWORD')\n"
        "        }\n"
        "    }\n"
        "    buildTypes {\n"
        "        release { signingConfig signingConfigs.release }\n"
        "    }\n"
        "}\n"
    )
    BUILD_GRADLE.write_text(texto + bloco, encoding="utf-8")
    return True

def main() -> int:
    if not MANIFEST.exists():
        print(f"AndroidManifest não encontrado: {MANIFEST}", file=sys.stderr)
        return 1
    fundo = gerar_icones()
    gerar_icone_notificacao()
    adicionadas = declarar_permissoes()
    versao = ajustar_versao()
    fcm = preparar_fcm()
    assinatura = preparar_assinatura()
    print(
        f"Ícones gerados (fundo {fundo}); permissões adicionadas: {adicionadas}; "
        f"versão {versao} ({VERSAO_CODIGO}); FCM: {fcm}; "
        f"assinatura release: {assinatura}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
