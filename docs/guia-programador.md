# Guía para programadores

Lo que hace falta saber para hacer el primer cambio. El detalle de cada pieza está en la [arquitectura](architecture.md), y el porqué de cada decisión, en los [ADR](adr/README.md).

## 1. Dejarlo corriendo

1. Node 22 (la misma versión que usan las pruebas de GitHub) y `npm ci`.
2. Copiar `.env.example` como `.env.local` y escribir la dirección y las claves de **staging**. Con `NEONPRINT_DEV_STRICT=1` el sistema no arranca si apunta a producción.
3. `npm run dev` y entrar con un usuario de prueba. Sin `SUPABASE_SERVICE_ROLE_KEY` de staging, lo que pasa por `/api` (la lista de Ventas, los archivos y los usuarios) responde con error; lo demás funciona.

## 2. Dónde está cada cosa

```text
api/          Funciones de Vercel. Solo limitan la frecuencia y llaman a server/
server/       Lo que necesita la clave de servicio: usuarios, archivos, acciones de Ventas
src/
  pages/        Una por rol. Solo unen componentes y ejecutan acciones
  components/
    workbench/    Piezas de todas las pantallas: listas, orden abierta, ventanas, formularios
    ui/           Otras piezas compartidas
    <apartado>/   Lo propio de cada uno: seller, designer, quote, production, delivery, admin…
  hooks/        Estado y lecturas que se mantienen al día
  services/     Llamadas a la base de datos. Lo que escribe pasa por aquí
  utils/        Funciones sin pantalla: reglas, textos, filtros, fechas
  __tests__/    Las pruebas
supabase/
  baseline/     Con qué empieza una base nueva
  migrations/   Cada cambio de la base, en orden
  rollback/     Cómo deshacer cada uno
  tests/        Pruebas en SQL (nunca en producción)
scripts/      Entorno, base de datos y publicación
docs/         Documentación
```

Los nombres dicen qué hay dentro. En `utils/`, para el apartado `designer`: `designerOrderRules.js` dice **qué se puede hacer** con una orden, `designerOrderView.js` **qué se lee** (textos, colores y botones) y `designerOrderFilters.js` **cómo se busca**. Los demás apartados siguen el mismo patrón.

## 3. Cómo viaja un cambio

```text
botón → página → servicio → función de la base de datos → aviso en vivo → hook → pantalla
```

La pantalla nunca decide sola: las funciones de la base de datos vuelven a revisar quién es, en qué etapa está la orden y si alguien la cambió antes (`updated_at`).

Ejemplo, un botón nuevo en Diseño:

1. La regla en `designerOrderRules.js`, con su prueba.
2. Su texto y lugar en `designerOrderView.js`.
3. La llamada en `designerOrdersService.js`; si la base no sabe hacerlo, una migración.
4. Una línea en `page-designer.jsx` que une el botón con la llamada.

## 4. Reglas del código

- **Reutilizar antes de crear.** Listas, ventanas, campos y avisos ya existen en `components/workbench/`. Una página no declara componentes ([ADR 0008](adr/0008-interfaz-por-componentes-reutilizables.md)).
- **Colores y tamaños** solo de `workbench/tokens.css`. Cada componente lleva su hoja al lado, con su prefijo ([ADR 0004](adr/0004-css-por-pagina.md)).
- **La hora** es la del servidor: `getNow()`, nunca `new Date()`. Las fechas sin hora se muestran con `toDisplayDate`.
- **Los errores** se muestran con `toUserMessage`, nunca `error.message`.
- **Los avisos en vivo** pasan por `realtimeCoordinator.js`; ningún componente abre un canal.
- **Las listas largas** se leen con `readAllRows.js`: Supabase corta en 1,000 filas sin decirlo.
- **Lo que no se usa se borra.** Git lo recuerda.

## 5. Cambiar la base de datos

1. Un archivo nuevo en `supabase/migrations/` (`AAAAMMDDHHMMSS_que_hace.sql`). Uno ya aplicado no se toca nunca.
2. Su reverso en `supabase/rollback/` y su prueba en `supabase/tests/`.
3. Toda tabla nueva con RLS; toda función `security definer` con `set search_path = ''` y permisos solo para quien la usa.
4. Aplicarla en staging, correr su prueba y usar la pantalla.
5. En producción, siempre **la migración primero y el código después**. El código que ya está publicado tiene que funcionar con las dos versiones.

Las pruebas en SQL se deshacen solas al terminar y necesitan una base con clientes, órdenes y usuarios. Para una base nueva y vacía: [supabase/README.md](../supabase/README.md).

## 6. Probar y publicar

- Mientras se trabaja: `npx vitest run <nombre>`. Antes de subir: `npm test`, `npm run lint` y `npm run build`.
- Probar lo que hace la persona, no el texto del archivo. Hay pruebas antiguas que leen el código como texto: si un cambio las rompe sin romper nada, se cambian por una que use la pantalla.
- Lo que se ve se mira en 1270 × 560 (las computadoras del taller son pequeñas) y en un celular.
- La rama `staging` publica el entorno de prueba. A `main` se llega con un pull request y **unirlo lo publica en producción**; hace falta el permiso del dueño.
- Si algo sale mal: en Vercel, *Promote* del despliegue anterior; en la base, su archivo de `supabase/rollback/`.
- Una decisión que cambia cómo se trabaja se escribe en un ADR de una página, en el mismo pull request.

## 7. Palabras del negocio

| Se dice | En el código |
|---|---|
| Caja | `quote`, `in_Quote` |
| Diseño externo (el cliente trae el arte) | `EXTERNAL_DESING` (escrito así en la base) |
| 911 | Una orden urgente |
| Express | Una orden que nace de su factura y pasa sola a Producción al cobrarse |
| Terminación | El acabado, después de imprimir |
| Parado | Un trabajo de Producción detenido, con su motivo |
| Sombrero (`hats/`) | Administración trabajando una orden con el rol de su etapa |
