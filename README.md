# mitbol · Menú digital

Menú web para el restaurante **mitbol**. Los comensales pueden escanear un código QR desde su teléfono para consultar platillos, precios y disponibilidad. El personal autorizado puede mantener el catálogo al día desde un panel privado. El proyecto se desarrolló como parte de la materia de Desarrollo de Sistemas Web.

## Demo

Abre el [menú local](http://localhost:5173/) después de iniciar el proyecto. Selecciona un platillo para ver su descripción, elegir una presentación y consultar cuánto cuestan los complementos disponibles.

## Stack tecnológico

- **React 19 y TypeScript** para la interfaz y los tipos del catálogo.
- **Vite 8** para desarrollo y compilación, **React Router** para las rutas y **CSS** para el diseño adaptable.
- **npm, ESLint y Node Test Runner** para dependencias, análisis estático y pruebas.
- **GitHub Actions y Render** para validar cambios y publicar el frontend estático.

## Instalación local

Necesitas Git, npm y Node.js 22.13 o posterior dentro de la serie 22, o Node.js 24. La versión fijada en `.node-version` para CI es **24.22.1**. El frontend usa la API compartida en Render, por lo que puedes probar el menú sin levantar el backend localmente.

```powershell
git clone --branch feature/fe2-menu-movil https://github.com/Integracion-Continua-y-Entrega/mitbol-frontend.git
cd mitbol-frontend
npm ci
Copy-Item .env.example .env.local
npm run dev
```

En macOS o Linux, usa `cp .env.example .env.local` en lugar de `Copy-Item`. Si ya tienes un archivo `.env.local`, conserva su configuración.

| Ruta | Qué puedes hacer |
| --- | --- |
| [`/`](http://localhost:5173/) | Consultar el menú público sin cuenta. Abre un producto, elige una presentación y revisa el precio estimado al seleccionar complementos. |
| [`/admin`](http://localhost:5173/admin) | Iniciar sesión con el correo y la contraseña de una cuenta administrativa u operativa. |
| [`/admin/dashboard`](http://localhost:5173/admin/dashboard) | Gestionar disponibilidad, descripciones, etiquetas y fotografías según el rol. También permite consultar descuentos y generar el QR del menú según los permisos asignados. |

`.env.example` configura `VITE_API_BASE_URL=https://mitbol-backend.onrender.com`. Si necesitas otra API compatible, modifica `.env.local` y reinicia Vite. Las instalaciones anteriores pueden seguir usando `VITE_API_URL`. Cuando ambas variables están definidas, se usa `VITE_API_BASE_URL`. Las variables `VITE_*` son visibles en el navegador.

### Probar desde un teléfono

Conecta el teléfono y la computadora a la misma red Wi-Fi y abre en el teléfono la dirección **Network** que imprime Vite, por ejemplo `http://192.168.1.25:5173`. Vite reenvía las consultas del catálogo a Render mediante el proxy `/backend`. Para probar el acceso administrativo durante el desarrollo, usa `http://localhost:5173/admin` desde la computadora. La autenticación desde otro origen depende de la configuración de CORS y cookies del backend.

## Organización del código

| Ubicación | Responsabilidad |
| --- | --- |
| [`src/App.tsx`](src/App.tsx) | Rutas públicas y administrativas. |
| [`src/pages/public/`](src/pages/public/) y [`src/components/`](src/components/) | Catálogo móvil, tarjetas de producto y detalle de presentaciones y complementos. |
| [`src/pages/admin/`](src/pages/admin/), [`src/context/`](src/context/) y [`src/routes/`](src/routes/) | Panel, estado de sesión y protección de rutas administrativas. |
| [`src/services/`](src/services/) | Clientes HTTP, lectura y actualización del catálogo y operaciones administrativas. |
| [`src/utils/qr.ts`](src/utils/qr.ts) | Generación y descarga del QR del menú. |
| [`tests/api.test.ts`](tests/api.test.ts) | Pruebas del cliente HTTP, los datos del catálogo y la validación de variantes, complementos y precios. |

El catálogo consulta `GET /api/menu` y `GET /api/menu/{product_id}` sin sesión. El panel usa cookies de sesión y protección CSRF en las escrituras. El menú permite reintentar una consulta si el servicio tarda en responder.

## Pruebas y contribuciones

Crea una rama para tu cambio y abre un pull request hacia `develop`. Describe qué cambió y cómo lo verificaste. Si el cambio se ve en el navegador, revisa también un ancho móvil y la navegación con teclado.

```powershell
npm test
npm run lint
npm run build
```

`npm run build` comprueba TypeScript y genera `dist/`. Para ejecutar solo la comprobación de tipos, usa `npm run typecheck`. El workflow [CI frontend](.github/workflows/ci.yml) ejecuta las pruebas y la compilación en los pull requests y pushes a `develop`. Las pruebas usan datos locales y se ejecutan sin credenciales.

## Despliegue

El [Blueprint de Render](render.yaml) define un sitio estático conectado a `develop`. Render ejecuta `npm ci && npm run build`, publica `dist/` después de que pasen los checks de CI y reescribe las rutas a `/index.html` para que funcionen al recargar. Este flujo requiere conectar el servicio a GitHub.

Configura `VITE_API_BASE_URL` antes de compilar y registra el origen HTTPS del frontend en CORS del backend. En producción, el navegador consulta directamente esa API. Una vez publicado, comprueba el catálogo, la recarga de `/admin` y el inicio de sesión con una cuenta autorizada. Para publicar el QR del restaurante, configura la URL pública del menú en el backend.

## Equipo y licencia

- Carlos de Jesús Miranda Becerra
- Rene Emiliano Sanchez Saucedo

El repositorio aún no incluye un archivo de licencia. Consulta al equipo las condiciones de reutilización.
