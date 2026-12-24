# Guía para compilar CORA — Nailsoffice en Xcode e instalar en iPhone

El proyecto ya incluye la carpeta nativa `ios/`, sincronización en tiempo real con **Supabase** (Web ↔ iPhone) y soporte para **Notificaciones Locales y Push (APNs)**.

---

## 1. Abrir en tu Mac (3 comandos)

En tu Mac, clona o actualiza el repositorio desde GitHub y ejecuta:

```bash
git clone https://github.com/FernandoReyes04/cora-nailsoffice.git
cd cora-nailsoffice
npm install
npm run build
npx cap sync ios
npx cap open ios
```

> `npx cap sync ios` vincula los plugins Swift Package Manager (`PushNotifications`, `LocalNotifications`, `StatusBar`, `Haptics`) y abre automáticamente `ios/App/App.xcodeproj` en **Xcode**.

---

## 2. Configurar firma y correr en tu iPhone (Xcode)

1. En Xcode, selecciona el proyecto **App** (icono azul a la izquierda) → target **App** → pestaña **Signing & Capabilities**.
2. En **Team**, selecciona tu cuenta de Apple ID.
3. Si el Bundle Identifier `com.cora.nailsoffice` marca conflicto, cámbialo por uno único (ej. `com.fernando.cora.nailsoffice`).
4. Conecta tu iPhone por cable USB, selecciónalo arriba como destino y presiona **Run (⌘R)**.
5. En tu iPhone (primera vez con cuenta gratuita): ve a **Ajustes → General → VPN y gestión de dispositivos** y confía en tu certificado de desarrollador.

---

## 3. Notificaciones en iPhone

### A) Recordatorios Locales Automáticos (funcionan de inmediato, incluso con Apple ID gratis)
- Al abrir la app en iPhone, te pedirá permiso para notificaciones.
- Cada cita agendada (desde iPhone o desde la Web vía sincronización en tiempo real) programa automáticamente recordatorios nativos **1 hora antes** y **30 minutos antes** de la cita.
- En la pestaña **Ajustes** (dentro de la app iOS) tienes el botón **"Probar notificación (3s)"** para verificarlo al instante.

### B) Notificaciones Push Remotas APNs (Web → iPhone, requiere cuenta Apple Developer)
La base de datos (`device_tokens`) y la Edge Function (`send-ios-push`) ya están desplegadas en tu Supabase. Para activar push remotas cuando se agende desde la Web:

1. En Xcode → **Signing & Capabilities** → clic en **+ Capability** → agrega **Push Notifications** y **Background Modes** (marca *Remote notifications*).
2. En [Apple Developer Portal](https://developer.apple.com/account/resources/authkeys/list) crea una llave **APNs (.p8)** y anota:
   - Contenido del archivo `.p8`
   - **Key ID** (10 caracteres)
   - **Team ID** (10 caracteres)
3. En tu proyecto de Supabase (`CORA Nailsoffice`) → **Edge Functions → Secrets**, agrega:
   - `APNS_KEY_P8` = contenido completo de tu archivo `.p8`
   - `APNS_KEY_ID` = tu Key ID
   - `APNS_TEAM_ID` = tu Team ID
   - `APNS_BUNDLE_ID` = tu Bundle Identifier (ej. `com.cora.nailsoffice`)
   - `APNS_SANDBOX` = `true` (para pruebas desde Xcode) o `false` (para TestFlight / App Store)

---

## 4. Sincronización Web ↔ iPhone
- Tanto la versión web (https://fernandoreyes04.github.io/cora-nailsoffice/) como la app de iPhone apuntan al mismo proyecto de **Supabase (`CORA Nailsoffice`)**.
- Todos los cambios en citas, clientas, anticipos, tipos de uñas y fotos de referencia se sincronizan automáticamente en tiempo real.
