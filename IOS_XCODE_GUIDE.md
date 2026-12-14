# Guía para portar CORA — Nailsoffice a iPhone (Xcode)

Este proyecto está construido con **React + Vite + Capacitor**, lo que permite usar el mismo código tanto en **Web (PC y móvil)** como en una **app nativa para iPhone** mediante Xcode en tu Mac.

## Requisitos en tu Mac
1. **Xcode** instalado desde la App Store.
2. **Node.js** (v20+) y **CocoaPods** (`brew install cocoapods`).
3. Tu proyecto copiado o clonado en la Mac.

## Pasos para abrir en Xcode e instalar en iPhone

```bash
# 1. Instalar dependencias
npm install

# 2. Compilar la versión web optimizada
npm run build

# 3. Generar el proyecto nativo de iOS (solo la primera vez)
npx cap add ios

# 4. Sincronizar los cambios web hacia el proyecto iOS (cada vez que actualices la app)
npx cap sync ios

# 5. Abrir directamente en Xcode
npx cap open ios
```

## Dentro de Xcode
1. Selecciona el target **App** > pestaña **Signing & Capabilities** y elige tu cuenta de Apple ID (Team).
2. En `Info.plist`, agrega los permisos si deseas tomar fotos de referencia directamente con la cámara:
   - `NSCameraUsageDescription`: "CORA necesita acceso a la cámara para tomar fotos de referencia de uñas."
   - `NSPhotoLibraryUsageDescription`: "CORA necesita acceso a tu galería para anexar fotos al expediente de tus clientas."
3. Conecta tu iPhone por cable (o elige un simulador de iPhone) y presiona **Run (⌘R)**.

## Sincronización entre PC y iPhone
Al configurar tus credenciales de **Supabase** (`.env` o en la pestaña **Ajustes** de la app), todas las citas, expedientes, tipos de uñas y fotos de referencia se sincronizan automáticamente en la nube entre tu computadora y tu iPhone.
