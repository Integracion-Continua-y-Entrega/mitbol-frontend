# MITBOL · Frontend

<img src="./public/mitbol-logo.png" alt="Logotipo de MITBOL" width="88">

MITBOL es el menú digital y sistema de pedidos web de un restaurante. Desde el celular, los comensales pueden abrir la carta con un QR, personalizar platillos, enviar pedidos y consultar sus beneficios de lealtad. El personal usa un panel privado para mantener el catálogo y atender los pedidos.

Este frontend se desarrolló para la materia **Desarrollo de Sistemas Web** y consume la API del [backend de MITBOL](https://github.com/Integracion-Continua-y-Entrega/mitbol-backend).

[Funcionalidades](#funcionalidades) · [Inicio rápido](#inicio-rápido) · [Rutas](#rutas) · [Arquitectura](#arquitectura) · [Pruebas y contribuciones](#pruebas-y-contribuciones) · [Despliegue](#despliegue)

## Funcionalidades

| Módulo | Qué permite hacer |
| --- | --- |
| Menú público | Explorar la carta sin iniciar sesión, buscar platillos, filtrar por categoría y consultar precios, presentaciones, complementos y disponibilidad. |
| Carrito y pedidos | Agregar platillos, revisar el total calculado por la API y enviar una solicitud como invitado o con cuenta. Admite consumo en el restaurante y pedidos para recoger. Los invitados consultan el seguimiento en **Mis solicitudes** desde el carrito. |
| Cuenta de cliente | Registrarse, iniciar sesión, recuperar la contraseña, editar el nombre y teléfono, y consultar el historial y detalle de sus pedidos. |
| Lealtad y cupones | Consultar visitas, nivel y próxima meta, generar un QR personal para identificarse en el restaurante y ver vigencias y condiciones en la billetera. En el carrito, los clientes con cuenta pueden elegir un cupón y comprobar si aplica al pedido. |
| Panel del restaurante | Consultar el catálogo sincronizado, actualizar disponibilidad y, según los permisos, gestionar descripciones, destacados, etiquetas y fotos, consultar descuentos y generar el QR público del menú. |
| Operación de pedidos | Revisar, aceptar o rechazar solicitudes y actualizar su estado durante la preparación, el servicio o la entrega. El personal registra por separado el pago que ya verificó. |

## Inicio rápido

Necesitas **Git**, **npm** y **Node.js 22.13 o posterior dentro de la serie 22**, o **Node.js 24.x**. La versión de CI está fijada en [`.node-version`](./.node-version).

1. Clona la rama e instala las dependencias.

   ```bash
   git clone --branch feature/fe2-menu-lealtad https://github.com/Integracion-Continua-y-Entrega/mitbol-frontend.git
   cd mitbol-frontend
   npm ci
   ```

2. Crea `.env.local` a partir de [`.env.example`](./.env.example). Si ya tienes el archivo local, conserva su configuración.

   **PowerShell**

   ```powershell
   Copy-Item .env.example .env.local
   ```

   **macOS, Linux o Git Bash**

   ```bash
   cp .env.example .env.local
   ```

3. Inicia Vite y abre el [menú en localhost](http://localhost:5173/).

   ```bash
   npm run dev
   ```

4. Abre un platillo, elige una presentación y agrégalo al carrito. Selecciona **Consumo local** o **Para recoger** para revisar el resumen. La configuración inicial usa la API compartida en Render. Para enviar pedidos de prueba o modificar el catálogo, usa una API de pruebas.

### Variables de entorno

| Variable | Uso | Valor inicial |
| --- | --- | --- |
| `VITE_API_BASE_URL` | URL base del backend. Se puede cambiar por la de otra API de MITBOL compatible. | `https://mitbol-backend.onrender.com` |
| `VITE_API_URL` | Nombre anterior de la URL de la API. Se usa cuando `VITE_API_BASE_URL` está vacía o ausente. | Sin valor |
| `VITE_DEMO_PROFILE` | Activa el modo local de prueba de la cuenta y la lealtad con `true`. | Desactivado |
| `VITE_LOCAL_MENU_URL` | Rellena la URL de prueba para generar el QR del menú desde el panel de desarrollo. Usa la dirección **Network** de Vite. | Sin valor |

Reinicia Vite después de editar `.env.local`. Las variables `VITE_*` son visibles en el navegador. Guarda las credenciales privadas en el backend.

### Probar desde un teléfono

Conecta el teléfono y la computadora a la misma red Wi-Fi. En el teléfono, abre la dirección **Network** que imprimió Vite, por ejemplo `http://192.168.1.25:5173/`. Para probar la sesión con la API compartida, usa `http://localhost:5173` en la computadora. El acceso desde otras direcciones depende de la política de origen y cookies de esa API.

### Probar perfil y lealtad con datos locales

1. Añade `VITE_DEMO_PROFILE=true` a `.env.local` y reinicia Vite.
2. Abre [Mi perfil](http://localhost:5173/perfil) e inicia sesión con el usuario ficticio `cliente@mitbol.example.test` y la contraseña inicial `Mitbol-Prueba-2026!`.
3. Selecciona **Editar perfil** para probar la edición de datos. En **Mi lealtad**, puedes ver el progreso de ejemplo, consultar la billetera y generar el QR personal de prueba.

El modo local también permite registrar una cuenta con correo `.test` y probar la recuperación de contraseña mediante un enlace en pantalla. El catálogo y el carrito siguen consultando la API configurada. Para probar pedidos vinculados a una cuenta, aplicar cupones en el carrito o usar el panel del restaurante, ejecuta el frontend con el modo local desactivado y usa la cuenta correspondiente.

## Rutas

| Ruta | Acceso y contenido |
| --- | --- |
| `/` | Menú público con búsqueda, filtros y detalle de platillos. |
| `/?vista=carrito` | Carrito, resumen del pedido y seguimiento de solicitudes de invitados. |
| `/perfil` | Inicio de sesión y edición del perfil del cliente. |
| `/registro` | Creación de una cuenta de cliente. |
| `/recuperar-contrasena` | Solicitud de recuperación y formulario de restablecimiento al abrir el enlace. |
| `/perfil/pedidos` y `/perfil/pedidos/:orderId` | Historial y detalle con sesión de cliente. |
| `/perfil/lealtad` | Progreso, identificación QR y billetera con sesión de cliente. |
| `/admin` | Inicio de sesión del personal. |
| `/admin/dashboard` | Panel operativo y de catálogo. Requiere una sesión con el permiso `catalog:read`. |

## Arquitectura

La interfaz usa **React 19**, **TypeScript**, **React Router** y **CSS**. **Vite 8** sirve el frontend en desarrollo y genera la aplicación estática para producción.

En desarrollo, Vite reenvía las solicitudes de `/backend` a la API configurada. En producción, el navegador consulta directamente la URL del backend. Las operaciones con cuenta usan cookies de sesión y tokens CSRF para las escrituras autenticadas.

| Ubicación | Responsabilidad |
| --- | --- |
| [`src/App.tsx`](./src/App.tsx) y [`src/routes/`](./src/routes/) | Rutas públicas, de cliente y del personal, con protección del panel. |
| [`src/pages/public/`](./src/pages/public/) | Carta, perfil, historial de pedidos y lealtad. |
| [`src/pages/admin/`](./src/pages/admin/) | Inicio de sesión del personal y panel administrativo. |
| [`src/components/`](./src/components/) | Tarjetas de productos, carrito, selector de cupones y operación de pedidos. |
| [`src/context/`](./src/context/) | Estado de la sesión y del carrito. |
| [`src/services/`](./src/services/) | Comunicación con la API para catálogo, cuentas, pedidos y lealtad. |
| [`src/utils/qr.ts`](./src/utils/qr.ts) | Generación de códigos QR para el menú y la identificación del cliente. |
| [`dev/demoProfile.ts`](./dev/demoProfile.ts) | Datos y operaciones de prueba para el perfil y la lealtad en desarrollo. |

## Pruebas y contribuciones

| Comando | Qué verifica o ejecuta |
| --- | --- |
| `npm test` | Ejecuta las [pruebas automatizadas](./tests/api.test.ts) del cliente HTTP y la lógica del catálogo, las variantes, los complementos y los precios. Funcionan con datos de prueba y sin credenciales. |
| `npm run lint` | Analiza el código con ESLint. |
| `npm run typecheck` | Comprueba los tipos con TypeScript. |
| `npm run build` | Comprueba los tipos y compila la aplicación a `dist/`. |
| `npm run preview` | Sirve localmente la compilación que generaste con `npm run build`. |

El workflow de [GitHub Actions](./.github/workflows/ci.yml) ejecuta `npm test` y `npm run build` en los pull requests hacia `develop` y en los pushes a esa rama.

Para contribuir, crea una rama de trabajo, ejecuta las pruebas, el análisis estático y la compilación, y abre un pull request hacia `develop`. Describe el cambio y cómo lo verificaste. Si modificaste una pantalla, pruébala en un ancho móvil y con navegación por teclado.

## Despliegue

El [Blueprint de Render](./render.yaml) define un sitio estático conectado a `develop`. Instala con `npm ci`, compila con `npm run build` y publica `dist/` cuando pasan los checks de GitHub. La reescritura a `/index.html` permite abrir directamente o recargar rutas como `/perfil/lealtad` y `/admin`.

Configura `VITE_API_BASE_URL` antes de compilar y registra el origen HTTPS del frontend en CORS del backend para permitir las solicitudes con cookies. El QR público del menú usa la dirección que el backend entrega en `GET /api/menu/config`.

## Equipo y licencia

- Carlos de Jesús Miranda Becerra
- Rene Emiliano Sanchez Saucedo

El repositorio aún no incluye un archivo de licencia. Para dudas sobre el proyecto o sus condiciones de reutilización, consulta al equipo.
