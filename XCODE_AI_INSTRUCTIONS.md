# CORA — Nailsoffice | Instrucciones para el Asistente de IA de Xcode

Este archivo le da contexto completo al modelo de IA de **Xcode** para diagnosticar, corregir y compilar la app iOS de **CORA — Nailsoffice** sin romper la arquitectura Capacitor + Web + Supabase.

---

## 1. Arquitectura del Proyecto

- **Tipo de app:** App híbrida **Capacitor 9 (`@capacitor/ios ^9.2.0`)** con frontend **React 19 + TypeScript + Vite 8 + Tailwind CSS v4** empacado dentro de un host nativo **SwiftUI (`WKWebView`)** en `ios/App/`.
- **Sincronización en la nube:** **Supabase** (`https://kctysimznztnfsuvjkht.supabase.co`), compartido en tiempo real (Postgres + Storage + Realtime) entre la versión Web y la app iOS.
- **Compatibilidad objetivo:** **iOS 16.0+** (`IPHONEOS_DEPLOYMENT_TARGET = 16.0`) — debe funcionar desde **iPhone 8 / 8 Plus / X (iOS 16.7)** hasta los modelos más recientes de iPhone e iPad.
- **Gestor de dependencias nativas:** **Swift Package Manager (SPM)** vía `ios/App/CapApp-SPM/Package.swift` (NO usa CocoaPods).

### Plugins nativos de Capacitor instalados
1. `@capacitor/core` & `@capacitor/ios` (`^9.2.0`)
2. `@capacitor/local-notifications` (`^9.0.1`) — recordatorios automáticos 1h y 30m antes de cada cita.
3. `@capacitor/push-notifications` (`^9.0.3`) — registro de token APNs en la tabla `device_tokens` de Supabase.
4. `@capacitor/status-bar` (`^9.0.3`) — barra de estado clara sobre fondo crema `#FAF6F2`.
5. `@capacitor/haptics` (`^9.0.0`)

---

## 2. Reglas Estrictas al Corregir en Xcode

1. **NO edites manualmente archivos dentro de `ios/App/App/public/` ni `ios/App/App/capacitor.config.json`:**
   - Son artefactos generados por `npm run build && npx cap sync ios`.
   - Si el cambio es de UI/lógica web, hazlo en `src/` y luego vuelve a sincronizar con `npm run build && npx cap sync ios`.
2. **NO edites manualmente `ios/App/CapApp-SPM/Package.swift`:**
   - Es administrado por `npx cap sync ios`. Si faltan paquetes o hay errores de symlinks (`CapApp-SPM/symlinks/...`), indica ejecutar en Terminal:
     ```bash
     npm install && npm run build && npx cap sync ios
     ```
     y luego en Xcode: **File → Packages → Reset Package Caches** / **Resolve Package Versions**.
3. **Mantén siempre `IPHONEOS_DEPLOYMENT_TARGET = 16.0`:**
   - No introduzcas APIs exclusivas de iOS 17/18 sin envolverlas en `if #available(iOS 17.0, *) { ... }`.
   - El proyecto debe compilar y correr en **iPhone 8 (iOS 16.7)** y en iPhones modernos por igual.
4. **Respeta la delegación de APNs en `ios/App/App/AppDelegate.swift`:**
   - Conserva los métodos `didRegisterForRemoteNotificationsWithDeviceToken` y `didFailToRegisterForRemoteNotificationsWithError` que reenvían eventos a `NotificationCenter.default` (`.capacitorDidRegisterForRemoteNotifications` / `.capacitorDidFailToRegisterForRemoteNotifications`).
5. **Respeta `ios/App/App/Info.plist`:**
   - Conserva las claves de privacidad y fondo:
     - `NSCameraUsageDescription`
     - `NSPhotoLibraryUsageDescription`
     - `NSPhotoLibraryAddUsageDescription`
     - `UIBackgroundModes` → `remote-notification`
     - `CFBundleDisplayName` = `CORA Nailsoffice`

---

## 3. Archivos Nativos Clave en Xcode

- `ios/App/App/App.swift`: Punto de entrada `@main` en SwiftUI (`WindowGroup` → `CapacitorView().ignoresSafeArea()`).
- `ios/App/App/AppDelegate.swift`: Ciclo de vida UIKit + reenvío de tokens APNs a Capacitor.
- `ios/App/App/SceneDelegate.swift`: Delegado de escena UIKit.
- `ios/App/App/CapacitorView.swift`: Contenedor SwiftUI para el `CAPBridgeViewController` (`WKWebView`).
- `ios/App/App/Info.plist`: Permisos de cámara, galería, nombre visible y background modes.
- `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`: Ícono oficial `1024×1024` de CORA Nailsoffice.

---

## 4. Solución Rápida a Errores Comunes en Xcode

### A) Error de firma / Bundle Identifier (`Failed to register bundle identifier com.cora.nailsoffice`)
- En **Signing & Capabilities** → cambia `PRODUCT_BUNDLE_IDENTIFIER` a uno único (ej. `com.fernando.cora.nailsoffice`) y selecciona el **Team** personal del usuario con **Automatically manage signing** activado.

### B) Error de Push Notifications con cuenta gratuita de Apple ID (`Personal development teams do not support the Push Notifications capability`)
- Las cuentas gratuitas de Apple ID no permiten la capability de **Push Notifications (APNs)** remotas.
- **Solución:** Quita temporalmente la capability *Push Notifications* de *Signing & Capabilities* (NO borres el código de `AppDelegate.swift` ni `Info.plist`). Las **Notificaciones Locales** (`@capacitor/local-notifications`, recordatorios 1h y 30m antes de cada cita) seguirán funcionando normalmente en el iPhone.
- Cuando se use una cuenta pagada de **Apple Developer Program**, vuelve a activar **Push Notifications** en *Signing & Capabilities*.

### C) Error de Swift Package Manager / Módulo `Capacitor` o `CapApp-SPM` no encontrado
- Causado porque el proyecto fue creado originalmente en Windows (donde los symlinks de `CapApp-SPM` requieren regenerarse en macOS).
- **Solución:** Ejecutar en Terminal en la raíz del proyecto:
  ```bash
  npm install
  npm run build
  npx cap sync ios
  ```
  Luego en Xcode: **Product → Clean Build Folder (`⇧⌘K`)** y **File → Packages → Resolve Package Versions**.

### D) Pantalla blanca al abrir en iPhone
- Verifica que `ios/App/App/public/index.html` exista y que las rutas de assets sean relativas (`./assets/...` gracias a `base: './'` en `vite.config.ts`). Si falta `public/`, corre `npm run build && npx cap sync ios`.

### E) Problemas de Safe Area / Notch / Barra inferior / Teclado
- `CapacitorView()` usa `.ignoresSafeArea()` a propósito porque el CSS web ya aplica `env(safe-area-inset-top)` y `env(safe-area-inset-bottom)` (`pt-safe` / `pb-safe`), y `capacitor.config.ts` define `ios.contentInset = 'always'`. Si ves doble espacio superior/inferior en algún modelo de iPhone, ajusta `ios.contentInset` a `'never'` en `capacitor.config.ts` y vuelve a ejecutar `npx cap sync ios`.

---

## 5. Objetivo del Asistente de IA en Xcode

Cuando el usuario te reporte un error de compilación, firma, SPM, permisos, notificaciones o comportamiento en iPhone:
1. Diagnostica primero si el problema es **nativo de Xcode/Swift/SPM/Signing** o del **bundle web de Capacitor**.
2. Aplica la corrección mínima y limpia respetando **iOS 16.0+ (iPhone 8 en adelante)**.
3. Explica en español claro qué archivo modificaste y si hace falta correr `npx cap sync ios` o simplemente compilar con `⌘R`.
