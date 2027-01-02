# NeonPrint Order System

Sistema interno de órdenes de una imprenta: Diseño atiende, crea la orden y la factura, Control de facturación la revisa, Caja cobra, Producción lo hace, Entrega lo entrega y el cliente lo sigue con un enlace. React 19 + Vite, Supabase y funciones de Vercel.

## Empezar

Hace falta Node 22 y las claves del proyecto Supabase de **staging** (nunca las de producción).

```bash
npm ci
cp .env.example .env.local   # y escribir las claves de staging
npm run env:check            # sin aviso = no apunta a producción
npm run dev                  # http://localhost:5173
```

Se entra con un usuario de prueba por rol; cómo crearlos está en [docs/staging-setup.md](docs/staging-setup.md).

**Si es tu primera vez aquí, sigue con la [guía para programadores](docs/guia-programador.md):** dónde va cada cosa, cómo se hace un cambio y cómo se publica.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | La aplicación en local, con las funciones de `/api` incluidas |
| `npm test` | Todas las pruebas; `npx vitest run <nombre>` corre solo algunas |
| `npm run lint` · `npm run build` | Revisión del código y compilación, con el control de variables y secretos |
| `npm run env:check` | Avisa si el entorno local apunta a producción |
| `npm run db:bootstrap-staging` | Crea completa una base de datos nueva y vacía |
| `npm run db:verify-staging` | Comprueba que a esa base no le falte nada |
| `npm run db:seed-staging-users` | Crea un usuario de prueba por rol |
| `npm run test:e2e:smoke` | Prueba corta en un navegador real |

## Pantallas y roles

| Dirección | Quién entra (`profiles.role`) |
|---|---|
| `/` | Inicio de sesión; lleva a cada quien a su pantalla |
| `/dashboard` | Administración (`admin`) |
| `/page-seller` | Semi-Administrador (`semi_admin`) |
| `/billing` | Control de facturación (`billing`) |
| `/designer` | Diseño (`designer`) |
| `/quote` | Caja (`quote`) |
| `/production` | Producción (`digital_producer`, `dtf_producer`, `ploteo_producer`) |
| `/delivery` | Entrega (`delivery`) |
| `/track/:token` | Seguimiento del cliente, público |

## Reglas que no se negocian

- `SUPABASE_SERVICE_ROLE_KEY` y las claves de R2 viven solo en el servidor. Ninguna clave secreta lleva el prefijo `VITE_`, porque Vite la mandaría al navegador.
- Quién puede hacer qué lo decide `public.profiles.role` en la base de datos, nunca `user_metadata` ni la pantalla.
- El desarrollo usa staging. Una migración se prueba allí antes de llegar a producción.
- Nadie sube directo a `main`: todo pasa por un pull request con sus pruebas en verde, y unirlo publica.

## Documentación

| Para | Leer |
|---|---|
| Empezar a programar | [Guía para programadores](docs/guia-programador.md) |
| Entender cómo está hecho | [Arquitectura](docs/architecture.md) y [decisiones (ADR)](docs/adr/README.md) |
| Entornos, migraciones y publicación | [Entornos](docs/environments.md), [Supabase](supabase/README.md), [puerta de calidad](docs/food-taster.md) |
| Alertas del navegador | [Configuración de Push](docs/browser-push-setup.md) |
| Usar el sistema | [Manual por puesto](docs/manual-por-rol.md) |
| Lo que falta por hacer | [Funcionalidades pendientes](docs/funcionalidades-pendientes.md) y [puesta en marcha](docs/puesta-en-marcha.md) |
| Trabajar con asistentes de código | [AGENTS.md](AGENTS.md) |
