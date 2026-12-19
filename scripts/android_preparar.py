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
6. Plugin nativo LoginGoogle: seletor de conta do Android (Credential
   Manager) dentro do app, sem abrir o navegador; devolve o idToken
   para o site entregar ao Firebase Auth. Exige as impressões digitais
   SHA-1/SHA-256 da chave de assinatura registradas no app Android do
   Firebase (projeto cademeubau-login); sem isso o seletor abre mas
   o Google recusa o token.
7. Plugin nativo AtualizacaoApk: baixa a casca nova dentro do app (com
   progresso) e abre o instalador do Android, sem navegador; declara a
   permissão de instalar pacotes e o FileProvider do arquivo baixado.
8. Atalhos ao pressionar e segurar o ícone (Buscar, Favoritos,
   SitPass), equivalentes aos do PWA: shortcuts.xml estático +
   MainActivity abrindo a aba pedida (?tab=...) no site.
9. Assinatura de lançamento: se as variáveis ANDROID_KEYSTORE_PATH,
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
VERSAO_CODIGO = 202612190
VERSAO_NOME = "1.2.9"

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
    "android.permission.REQUEST_INSTALL_PACKAGES",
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


# Ícone pequeno da notificação: silhueta branca sobre transparente
# (o Android tinge com a cor da notificação; ícone colorido aqui vira
# círculo genérico na barra de status). O desenho segue a composição
# da logo oficial: ônibus de frente com o relógio sobreposto no canto
# inferior esquerdo, ponteiros às 9h e às 12h como na arte. A versão
# anterior era só um ônibus genérico e não lembrava a logo.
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
        # Carroceria do ônibus (deslocada para a direita, como na logo,
        # para o relógio caber sobreposto à esquerda)
        d.rounded_rectangle([t * 0.20, t * 0.06, t * 0.94, t * 0.78],
                            radius=t * 0.13, fill=branco)
        # Para-brisa (recorte)
        d.rounded_rectangle([t * 0.30, t * 0.17, t * 0.84, t * 0.40],
                            radius=t * 0.05, fill=transparente)
        # Grade (recorte)
        d.rounded_rectangle([t * 0.46, t * 0.50, t * 0.68, t * 0.58],
                            radius=t * 0.03, fill=transparente)
        # Faróis (recortes; o esquerdo fica atrás do relógio)
        for x in (0.36, 0.78):
            d.ellipse([t * (x - 0.045), t * 0.55, t * (x + 0.045), t * 0.64],
                      fill=transparente)
        # Relógio sobreposto: anel transparente separa do ônibus
        cx, cy, r = t * 0.30, t * 0.68, t * 0.27
        d.ellipse([cx - r - t * 0.035, cy - r - t * 0.035,
                   cx + r + t * 0.035, cy + r + t * 0.035], fill=transparente)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=branco)
        # Ponteiros recortados às 9h e às 12h, como na logo
        largura = max(2, round(t * 0.055))
        d.line([cx, cy, cx, cy - r * 0.62], fill=transparente, width=largura)
        d.line([cx, cy, cx - r * 0.62, cy], fill=transparente, width=largura)
        d.ellipse([cx - largura * 0.8, cy - largura * 0.8,
                   cx + largura * 0.8, cy + largura * 0.8], fill=transparente)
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


PLUGIN_ATUALIZACAO_JAVA = '''package __PACOTE__;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Atualizacao da casca dentro do proprio app: baixa o APK oficial com
 * progresso e abre o instalador do Android, sem passar pelo navegador.
 * O site (utils/apkUpdate.ts) chama via ponte do Capacitor.
 */
@CapacitorPlugin(name = "AtualizacaoApk")
public class AtualizacaoApkPlugin extends Plugin {

    private File arquivoApk() {
        File pasta = new File(getContext().getCacheDir(), "atualizacao");
        if (!pasta.exists()) pasta.mkdirs();
        return new File(pasta, "cade-meu-bau.apk");
    }

    @PluginMethod
    public void info(PluginCall call) {
        try {
            PackageInfo pacote = getContext().getPackageManager()
                .getPackageInfo(getContext().getPackageName(), 0);
            JSObject resultado = new JSObject();
            resultado.put("versionName", pacote.versionName);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                resultado.put("versionCode", pacote.getLongVersionCode());
            } else {
                resultado.put("versionCode", pacote.versionCode);
            }
            call.resolve(resultado);
        } catch (Exception e) {
            call.reject("Nao foi possivel ler a versao instalada.");
        }
    }


    @PluginMethod
    public void baixado(PluginCall call) {
        // Versao do APK ja baixado e guardado no aparelho, para nao
        // baixar de novo se a pessoa adiou a instalacao. Arquivo
        // incompleto/corrompido ou de outro pacote: versionCode null.
        JSObject resultado = new JSObject();
        File apk = arquivoApk();
        if (apk.exists() && apk.length() > 0) {
            PackageInfo info = getContext().getPackageManager()
                .getPackageArchiveInfo(apk.getAbsolutePath(), 0);
            if (info != null
                    && getContext().getPackageName().equals(info.packageName)) {
                resultado.put("versionName", info.versionName);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    resultado.put("versionCode", info.getLongVersionCode());
                } else {
                    resultado.put("versionCode", info.versionCode);
                }
            }
        }
        if (!resultado.has("versionCode")) {
            resultado.put("versionCode", JSObject.NULL);
        }
        call.resolve(resultado);
    }

    @PluginMethod
    public void baixar(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith(
                "https://github.com/Dhiego16/CADE-MEU-BAU/releases/download/android/")) {
            call.reject("Endereco de download nao permitido.");
            return;
        }
        new Thread(() -> {
            HttpURLConnection conexao = null;
            try {
                conexao = (HttpURLConnection) new URL(url).openConnection();
                conexao.setInstanceFollowRedirects(true);
                conexao.setConnectTimeout(20000);
                conexao.setReadTimeout(60000);
                conexao.setRequestProperty("User-Agent", "CadeMeuBauAPK");
                conexao.connect();
                if (conexao.getResponseCode() != HttpURLConnection.HTTP_OK) {
                    call.reject("Download falhou (HTTP " + conexao.getResponseCode() + ").");
                    return;
                }
                long total = conexao.getContentLengthLong();
                File destino = arquivoApk();
                File temporario = new File(destino.getParentFile(), "cade-meu-bau.apk.parcial");
                long baixados = 0;
                int ultimoPercentual = -1;
                try (InputStream entrada = conexao.getInputStream();
                     FileOutputStream saida = new FileOutputStream(temporario)) {
                    byte[] bloco = new byte[64 * 1024];
                    int lidos;
                    while ((lidos = entrada.read(bloco)) != -1) {
                        saida.write(bloco, 0, lidos);
                        baixados += lidos;
                        int percentual = total > 0
                            ? (int) Math.min(100, baixados * 100 / total) : 0;
                        if (percentual != ultimoPercentual) {
                            ultimoPercentual = percentual;
                            JSObject progresso = new JSObject();
                            progresso.put("percentual", percentual);
                            progresso.put("baixados", baixados);
                            progresso.put("total", total);
                            notifyListeners("progresso", progresso);
                        }
                    }
                }
                if (destino.exists()) destino.delete();
                if (!temporario.renameTo(destino)) {
                    call.reject("Nao foi possivel guardar o arquivo baixado.");
                    return;
                }
                JSObject resultado = new JSObject();
                resultado.put("baixado", true);
                call.resolve(resultado);
            } catch (Exception e) {
                call.reject("Download falhou. Confira a internet e tente de novo.");
            } finally {
                if (conexao != null) conexao.disconnect();
            }
        }).start();
    }

    @PluginMethod
    public void instalar(PluginCall call) {
        File apk = arquivoApk();
        if (!apk.exists()) {
            call.reject("Arquivo de atualizacao nao encontrado. Baixe de novo.");
            return;
        }
        // Android 8+: instalar fora da loja exige permissao por app.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent permissao = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName()));
            permissao.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(permissao);
            JSObject resultado = new JSObject();
            resultado.put("precisaPermissao", true);
            call.resolve(resultado);
            return;
        }
        Uri uri = FileProvider.getUriForFile(
            getContext(), getContext().getPackageName() + ".fileprovider", apk);
        Intent instalar = new Intent(Intent.ACTION_VIEW);
        instalar.setDataAndType(uri, "application/vnd.android.package-archive");
        instalar.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
            | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(instalar);
        JSObject resultado = new JSObject();
        resultado.put("instalando", true);
        call.resolve(resultado);
    }
}
'''


def preparar_atualizacao() -> list[str]:
    """Plugin de download/instalação da casca nova dentro do app."""
    feitos = []
    java_raiz = ROOT / "android" / "app" / "src" / "main" / "java"
    main_activities = list(java_raiz.rglob("MainActivity.java"))
    if not main_activities:
        return feitos
    main_activity = main_activities[0]
    pacote = ".".join(main_activity.parent.relative_to(java_raiz).parts)
    destino = main_activity.parent / "AtualizacaoApkPlugin.java"
    destino.write_text(
        PLUGIN_ATUALIZACAO_JAVA.replace("__PACOTE__", pacote), encoding="utf-8"
    )
    feitos.append("plugin AtualizacaoApk")

    texto = main_activity.read_text(encoding="utf-8")
    if "AtualizacaoApkPlugin" not in texto:
        if "super.onCreate(savedInstanceState);" in texto:
            texto = texto.replace(
                "super.onCreate(savedInstanceState);",
                "registerPlugin(AtualizacaoApkPlugin.class);\n"
                "        super.onCreate(savedInstanceState);",
                1,
            )
        else:
            texto = texto.replace(
                "public class MainActivity extends BridgeActivity {}",
                "public class MainActivity extends BridgeActivity {\n"
                "    @Override\n"
                "    public void onCreate(android.os.Bundle savedInstanceState) {\n"
                "        registerPlugin(AtualizacaoApkPlugin.class);\n"
                "        super.onCreate(savedInstanceState);\n"
                "    }\n"
                "}",
                1,
            )
        main_activity.write_text(texto, encoding="utf-8")
        feitos.append("plugin registrado no MainActivity")

    # FileProvider para entregar o APK baixado ao instalador
    xml = RES / "xml"
    xml.mkdir(parents=True, exist_ok=True)
    file_paths = xml / "file_paths.xml"
    entrada = '<cache-path name="atualizacao" path="atualizacao/" />'
    if file_paths.exists():
        conteudo = file_paths.read_text(encoding="utf-8")
        if "cache-path" not in conteudo:
            conteudo = conteudo.replace("</paths>", f"    {entrada}\n</paths>")
            file_paths.write_text(conteudo, encoding="utf-8")
            feitos.append("cache-path no file_paths")
    else:
        file_paths.write_text(
            '<?xml version="1.0" encoding="utf-8"?>\n<paths>\n'
            f"    {entrada}\n</paths>\n",
            encoding="utf-8",
        )
        feitos.append("file_paths criado")

    manifest = MANIFEST.read_text(encoding="utf-8")
    if ".fileprovider" not in manifest:
        provider = (
            '        <provider\n'
            '            android:name="androidx.core.content.FileProvider"\n'
            '            android:authorities="${applicationId}.fileprovider"\n'
            '            android:exported="false"\n'
            '            android:grantUriPermissions="true">\n'
            '            <meta-data\n'
            '                android:name="android.support.FILE_PROVIDER_PATHS"\n'
            '                android:resource="@xml/file_paths" />\n'
            '        </provider>\n'
        )
        manifest = manifest.replace("</application>", provider + "    </application>")
        MANIFEST.write_text(manifest, encoding="utf-8")
        feitos.append("FileProvider no manifest")
    return feitos



PLUGIN_LOGIN_GOOGLE_JAVA = '''package __PACOTE__;

import android.os.CancellationSignal;

import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

/**
 * Login Google dentro do proprio app: abre o seletor de conta do
 * Android (Credential Manager), sem sair para o navegador, e devolve
 * o idToken para o site entregar ao Firebase Auth. O site
 * (utils/cloud.ts) chama via ponte do Capacitor.
 */
@CapacitorPlugin(name = "LoginGoogle")
public class LoginGooglePlugin extends Plugin {

    // Cliente OAuth web do projeto Firebase (client_type 3 do
    // google-services.json). E identificador publico, nao segredo.
    private static final String CLIENTE_WEB = "__CLIENTE_WEB__";

    @PluginMethod
    public void entrar(PluginCall call) {
        GetGoogleIdOption opcao = new GetGoogleIdOption.Builder()
            .setServerClientId(CLIENTE_WEB)
            .setFilterByAuthorizedAccounts(false)
            .setAutoSelectEnabled(false)
            .build();
        GetCredentialRequest pedido = new GetCredentialRequest.Builder()
            .addCredentialOption(opcao)
            .build();
        CredentialManager gerente = CredentialManager.create(getContext());
        gerente.getCredentialAsync(
            getActivity(),
            pedido,
            new CancellationSignal(),
            ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse resposta) {
                    Credential credencial = resposta.getCredential();
                    if (credencial instanceof CustomCredential
                            && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                                .equals(credencial.getType())) {
                        try {
                            GoogleIdTokenCredential google =
                                GoogleIdTokenCredential.createFrom(credencial.getData());
                            JSObject resultado = new JSObject();
                            resultado.put("idToken", google.getIdToken());
                            call.resolve(resultado);
                        } catch (Exception e) {
                            call.reject("Nao foi possivel ler a conta Google.");
                        }
                    } else {
                        call.reject("Conta Google nao reconhecida.");
                    }
                }

                @Override
                public void onError(GetCredentialException e) {
                    if (e instanceof GetCredentialCancellationException) {
                        call.reject("cancelado");
                    } else {
                        call.reject("Login Google falhou: " + e.getMessage());
                    }
                }
            });
    }

    @PluginMethod
    public void sair(PluginCall call) {
        CredentialManager gerente = CredentialManager.create(getContext());
        gerente.clearCredentialStateAsync(
            new ClearCredentialStateRequest(),
            new CancellationSignal(),
            ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<Void, ClearCredentialException>() {
                @Override
                public void onResult(Void resultado) {
                    call.resolve();
                }

                @Override
                public void onError(ClearCredentialException e) {
                    call.resolve();
                }
            });
    }
}
'''


def preparar_login_google() -> list[str]:
    """Plugin de login Google nativo (Credential Manager)."""
    import json

    feitos = []
    java_raiz = ROOT / "android" / "app" / "src" / "main" / "java"
    main_activities = list(java_raiz.rglob("MainActivity.java"))
    if not main_activities:
        return feitos
    main_activity = main_activities[0]
    pacote = ".".join(main_activity.parent.relative_to(java_raiz).parts)

    # Cliente OAuth web (client_type 3) do google-services.json da raiz
    cliente_web = ""
    gs = ROOT / "google-services.json"
    if gs.exists():
        dados = json.loads(gs.read_text(encoding="utf-8"))
        for cliente in dados.get("client", []):
            for oauth in cliente.get("oauth_client", []):
                if oauth.get("client_type") == 3:
                    cliente_web = oauth.get("client_id", "")
    if not cliente_web:
        print("AVISO: cliente OAuth web ausente; login Google nativo "
              "nao vai funcionar", file=sys.stderr)
        return feitos

    destino = main_activity.parent / "LoginGooglePlugin.java"
    destino.write_text(
        PLUGIN_LOGIN_GOOGLE_JAVA.replace("__PACOTE__", pacote)
        .replace("__CLIENTE_WEB__", cliente_web),
        encoding="utf-8",
    )
    feitos.append("plugin LoginGoogle")

    texto = main_activity.read_text(encoding="utf-8")
    if "LoginGooglePlugin" not in texto:
        texto = texto.replace(
            "registerPlugin(AtualizacaoApkPlugin.class);",
            "registerPlugin(AtualizacaoApkPlugin.class);\n"
            "        registerPlugin(LoginGooglePlugin.class);",
            1,
        )
        main_activity.write_text(texto, encoding="utf-8")
        feitos.append("plugin registrado no MainActivity")

    # Dependencias do Credential Manager no build.gradle do app
    app = BUILD_GRADLE.read_text(encoding="utf-8")
    dependencias = [
        "androidx.credentials:credentials:1.3.0",
        "androidx.credentials:credentials-play-services-auth:1.3.0",
        "com.google.android.libraries.identity.googleid:googleid:1.1.1",
    ]
    faltando = [d for d in dependencias if d not in app]
    if faltando:
        bloco = "\ndependencies {\n" + "".join(
            f"    implementation '{d}'\n" for d in faltando
        ) + "}\n"
        BUILD_GRADLE.write_text(app + bloco, encoding="utf-8")
        feitos.append("dependencias Credential Manager")
    return feitos


ATALHOS = [
    ("buscar", "Buscar", "Buscar ônibus por ponto",
     "shortcut-buscar.png", "search"),
    ("favoritos", "Favoritos", "Ver suas linhas favoritas",
     "shortcut-favoritos.png", "favs"),
    ("sitpass", "SitPass", "Consultar saldo do SitPass",
     "shortcut-sitpass.png", "sitpass"),
]


def preparar_atalhos() -> list[str]:
    """Atalhos estáticos do ícone, iguais aos do PWA (manifest)."""
    feitos = []
    java_raiz = ROOT / "android" / "app" / "src" / "main" / "java"
    main_activities = list(java_raiz.rglob("MainActivity.java"))
    if not main_activities:
        return feitos
    main_activity = main_activities[0]
    pacote = ".".join(main_activity.parent.relative_to(java_raiz).parts)

    # Ícones dos atalhos (mesmos arquivos do PWA)
    drawable = RES / "drawable-nodpi"
    drawable.mkdir(parents=True, exist_ok=True)
    for atalho_id, _nome, _desc, icone, _aba in ATALHOS:
        origem = ROOT / "public" / "icons" / icone
        if origem.exists():
            shutil.copyfile(origem, drawable / f"ic_shortcut_{atalho_id}.png")
    feitos.append("ícones dos atalhos")

    xml = RES / "xml"
    xml.mkdir(parents=True, exist_ok=True)
    itens = []
    for atalho_id, nome, descricao, _icone, aba in ATALHOS:
        itens.append(
            f'    <shortcut\n'
            f'        android:shortcutId="{atalho_id}"\n'
            f'        android:enabled="true"\n'
            f'        android:icon="@drawable/ic_shortcut_{atalho_id}"\n'
            f'        android:shortcutShortLabel="@string/atalho_{atalho_id}_curto"\n'
            f'        android:shortcutLongLabel="@string/atalho_{atalho_id}_longo">\n'
            f'        <intent\n'
            f'            android:action="android.intent.action.VIEW"\n'
            f'            android:data="https://cademeubau.com.br/?tab={aba}"\n'
            f'            android:targetPackage="{pacote}"\n'
            f'            android:targetClass="{pacote}.MainActivity" />\n'
            f'    </shortcut>'
        )
    (xml / "shortcuts.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<shortcuts '
        'xmlns:android="http://schemas.android.com/apk/res/android">\n'
        + "\n".join(itens) + "\n</shortcuts>\n",
        encoding="utf-8",
    )
    feitos.append("shortcuts.xml")

    # Rótulos dos atalhos como recursos de string
    valores = RES / "values"
    valores.mkdir(parents=True, exist_ok=True)
    strings = valores / "atalhos_strings.xml"
    entradas = "".join(
        f'    <string name="atalho_{atalho_id}_curto">{nome}</string>\n'
        f'    <string name="atalho_{atalho_id}_longo">{descricao}</string>\n'
        for atalho_id, nome, descricao, _icone, _aba in ATALHOS
    )
    strings.write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
        + entradas + "</resources>\n",
        encoding="utf-8",
    )
    feitos.append("strings dos atalhos")

    # meta-data na activity principal do manifest
    manifest = MANIFEST.read_text(encoding="utf-8")
    if "android.app.shortcuts" not in manifest:
        meta = ('            <meta-data android:name="android.app.shortcuts"\n'
                '                android:resource="@xml/shortcuts" />\n')
        # entra dentro da <activity ...MainActivity>, antes do fechamento
        marcador = "</activity>"
        if marcador in manifest:
            manifest = manifest.replace(marcador, meta + "        " + marcador, 1)
            MANIFEST.write_text(manifest, encoding="utf-8")
            feitos.append("meta-data shortcuts no manifest")

    # MainActivity abre a aba pedida pelo atalho (o site lê ?tab=...)
    texto = main_activity.read_text(encoding="utf-8")
    if "abrirAtalho" not in texto:
        if "import android.content.Intent;" not in texto:
            texto = texto.replace(
                "import com.getcapacitor.BridgeActivity;",
                "import com.getcapacitor.BridgeActivity;\n"
                "import android.content.Intent;\n"
                "import android.net.Uri;",
                1,
            )
        metodo = (
            "\n    @Override\n"
            "    protected void onNewIntent(Intent intent) {\n"
            "        super.onNewIntent(intent);\n"
            "        setIntent(intent);\n"
            "        abrirAtalho(intent);\n"
            "    }\n\n"
            "    private void abrirAtalho(Intent intent) {\n"
            "        if (intent == null) return;\n"
            "        Uri dados = intent.getData();\n"
            "        if (dados == null) return;\n"
            "        if (!\"cademeubau.com.br\".equals(dados.getHost())) return;\n"
            "        String aba = dados.getQueryParameter(\"tab\");\n"
            "        if (aba == null) return;\n"
            "        if (!aba.equals(\"search\") && !aba.equals(\"favs\")\n"
            "                && !aba.equals(\"sitpass\") && !aba.equals(\"route\")) return;\n"
            "        String url = \"https://cademeubau.com.br/?tab=\" + aba;\n"
            "        if (getBridge() != null && getBridge().getWebView() != null) {\n"
            "            getBridge().getWebView().post(() ->\n"
            "                getBridge().getWebView().loadUrl(url));\n"
            "        }\n"
            "    }\n"
        )
        # fecha a classe: insere o método antes da última chave
        texto = texto.rstrip()
        assert texto.endswith("}")
        texto = texto[: texto.rfind("}")] + metodo + "}\n"
        texto = texto.replace(
            "super.onCreate(savedInstanceState);",
            "super.onCreate(savedInstanceState);\n        abrirAtalho(getIntent());",
            1,
        )
        main_activity.write_text(texto, encoding="utf-8")
        feitos.append("MainActivity abre a aba do atalho")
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
    atualizacao = preparar_atualizacao()
    login_google = preparar_login_google()
    atalhos = preparar_atalhos()
    assinatura = preparar_assinatura()
    print(
        f"Ícones gerados (fundo {fundo}); permissões adicionadas: {adicionadas}; "
        f"versão {versao} ({VERSAO_CODIGO}); FCM: {fcm}; "
        f"atualização no app: {atualizacao}; "
        f"login Google nativo: {login_google}; atalhos: {atalhos}; "
        f"assinatura release: {assinatura}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
