# Registro de decisiones de arquitectura (ADR)

Cada ADR recoge una decisión vigente, su motivo y sus consecuencias. Se escriben
cuando algo ya está decidido o en uso; una decisión que cambia genera un ADR
nuevo que sustituye al anterior (el anterior se marca como "Reemplazado").

| ADR | Decisión | Estado |
|---|---|---|
| [0001](0001-vercel-functions-y-server.md) | Vercel Functions delgadas que delegan en `server/` | Vigente |
| [0002](0002-almacenamiento-hibrido-supabase-r2.md) | Almacenamiento híbrido Supabase + Cloudflare R2 | Vigente |
| [0003](0003-coordinador-realtime.md) | Un coordinador único para suscripciones Realtime | Vigente |
| [0004](0004-css-por-pagina.md) | CSS por página junto con Tailwind | Vigente, con deuda |
| [0005](0005-staging-aislado-de-produccion.md) | Staging en un proyecto Supabase separado | Vigente |
| [0006](0006-red-y-sesion-en-el-cliente-supabase.md) | Errores de red y sesión vencida se resuelven en el cliente de Supabase | Vigente |
| [0007](0007-cartera-creditos-compartida-caja.md) | Cartera compartida y comandos específicos de crédito para Caja | Vigente; el 0009 reemplaza "sin montos" en las órdenes con factura |
| [0008](0008-interfaz-por-componentes-reutilizables.md) | Interfaz por componentes reutilizables que se adaptan a cada apartado | Vigente; migración por etapas |
| [0009](0009-factura-de-la-orden.md) | La factura de la orden va a Caja y autoriza Producción | Vigente; el 0023 quita el interruptor y el envío a mano |
| [0010](0010-produccion-por-archivo-e-impresora.md) | Producción trabaja por archivo, y Ploteo reparte a una impresora | Vigente |
| [0011](0011-quien-entrega-la-orden.md) | Entregan Entrega, Diseño y el Semi-Administrador, que trabaja con las pantallas de cada etapa | Vigente |
| [0012](0012-administracion-para-el-dueno.md) | Administración es para el dueño: primero el negocio, después las órdenes | Vigente |
| [0013](0013-factura-express.md) | La factura express crea la orden, se cobra y pasa sola a Producción | Vigente; con el 0023 lleva su archivo desde el principio |
| [0014](0014-analitica-del-negocio.md) | Analítica: cada orden deja una línea que no se borra, y el dueño escribe sus gastos | Vigente |
| [0015](0015-administracion-con-el-rol-de-la-etapa.md) | Administración trabaja cualquier orden con el rol de su etapa, y quien la tiene ve qué cambió | Vigente |
| [0016](0016-avisos-en-vivo-y-lecturas-repartidas.md) | Los avisos en vivo llegan solo a quien le toca, y las pantallas no leen todas a la vez | Vigente |
| [0017](0017-servidor-lento.md) | Cuando el servidor va lento, las pantallas lo dicen y nadie pierde lo que hizo | Vigente |
| [0018](0018-lo-que-se-decia-por-fuera.md) | El pedido del cliente, los problemas de Producción, el cuadre y las correcciones quedan en el sistema | Vigente |
| [0019](0019-trabajo-parado-y-cartas-pequenas.md) | Un trabajo de Producción se puede parar con su motivo, y sus cartas son pequeñas | Vigente |
| [0020](0020-equipo-y-productividad.md) | El equipo se ve por departamento, y lo que hace cada persona e impresora se guarda y se compara | Vigente |
| [0021](0021-los-numeros-dicen-lo-mismo.md) | Los apartados de Administración suman con las mismas reglas, y una prueba los compara | Vigente |
| [0022](0022-control-de-facturacion.md) | Los diseñadores atienden y venden, y Control de facturación revisa antes de Caja | Reemplazado por el 0023; sigue que Diseño atiende y vende |
| [0023](0023-control-de-caja.md) | Un solo puesto, Control de caja, confirma y la orden pasa sola a Producción | Vigente |

Formato: Contexto, Decisión, Consecuencias, Alternativas. Máximo una página.
