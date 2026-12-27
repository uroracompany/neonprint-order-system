# Puesta en marcha de NeonPrint (salida de Monday)

Lista para dejar Monday sin periodo en paralelo. Cada punto dice quién lo hace y cómo se comprueba. Estado al 2026-12-16 (día 7 del programa de calidad).

## 1. Decisiones del dueño (antes de la fecha)

| # | Decisión | Por qué importa | Recomendación |
|---|---|---|---|
| D1 | **Plan de Vercel.** Hoy está en Hobby | Las condiciones de Vercel limitan Hobby a uso personal no comercial, y NeonPrint es un negocio. Además Hobby guarda solo 1 hora de registros, así que un fallo de anoche ya no se puede investigar | Pasar a Pro antes de la salida |
| D2 | **Retención de órdenes.** Una tarea diaria (3:00 a. m.) borra definitivamente, con sus archivos, las órdenes **entregadas, canceladas o archivadas con más de 3 meses** | Con datos reales se pierde el historial de trabajos y vouchers después de 3 meses | Confirmar los 3 meses, ampliar el plazo o pausar la tarea hasta decidirlo |
| D3 | **Archivos en carpetas públicas** (`order-docs`, `order-previews`) | Quien tenga el enlace exacto de un archivo puede abrirlo sin iniciar sesión. Los enlaces no se pueden adivinar ni listar | Resuelto con la migración `20261227130000`: las carpetas son privadas y cada archivo se abre con un enlace temporal |
| D4 | **Pruebas automáticas con sesión** | Automatizar el guion de regresión exige guardar las contraseñas de las cuentas de prueba de staging como secretos de GitHub | Opcional; mientras tanto, el guion se repite a mano |
| D5 | **Órdenes que siguen abiertas en Monday el día del cambio** | Sin periodo en paralelo, cada orden en curso debe vivir en un solo sistema | Terminar en Monday las que estén en Producción o Entrega, y crear en NeonPrint todas las nuevas desde el primer día |
| D6 | **Servidor de Supabase.** Producción y staging están en el plan gratis | En la prueba con la sala completa las esperas llegaron a más de un minuto, y el plan gratis no hace copias de seguridad (ADR 0017) | Plan Pro y cómputo Small antes de enero; repetir la prueba después del cambio |

## 2. Configuración que hace el dueño

- [ ] **Supabase → Authentication → Protección de contraseñas filtradas: activar.** El asesor de seguridad de producción la marca desactivada. Impide usar contraseñas que aparecen en filtraciones públicas.
- [ ] **Vercel:** plan según D1.
- [ ] Revisar que los correos de las 22 cuentas de producción sean los correctos. Hay 4 cuentas que nunca han iniciado sesión.

## 3. Personas y equipos (semana previa)

- [ ] Cada persona inicia sesión en producción con su cuenta y confirma que entra a su módulo.
- [ ] Repartir el manual (`docs/manual-por-rol.md`) y hacer una práctica corta por puesto en staging.
- [ ] **En cada computadora y tablet:** abrir la campana → **Permitir alertas** → aceptar en el navegador. Hoy en producción hay **0** equipos con alertas activadas; sin esto, nadie recibe avisos con NeonPrint cerrado.
- [ ] Comprobar que cada tablet abre NeonPrint en Chrome o Edge actualizado.

## 4. Datos (semana previa)

- [ ] Clientes: producción tiene 16. Cargar o revisar los clientes habituales que vienen de Monday.
- [ ] Materiales: producción tiene 24. Revisar que estén los que se usan.
- [ ] Las 14 órdenes que hay hoy en producción: decidir si son de prueba (archivarlas o cancelarlas) o reales.

## 5. Día del cambio

1. A primera hora, el administrador entra y revisa que la portada carga y que no hay avisos de error.
2. Desde ese momento, toda orden nueva se crea en NeonPrint.
3. Se hace el recorrido del guion (`docs/quality/guion-regresion-por-rol.md`) con la **primera orden real** y una persona de cada puesto presente.
4. A media mañana y al cierre: revisar en Supabase (Logs → Postgres) que no haya errores y que las tareas programadas corrieron.

## 6. Si algo sale mal

| Situación | Acción |
|---|---|
| Una publicación nueva rompe algo | En Vercel → Deployments, "Promote" del despliegue anterior. Es inmediato y no toca la base de datos |
| Un usuario no puede entrar | El administrador revisa su cuenta (activa, rol correcto) y le cambia la contraseña desde el módulo de empleados |
| Un mensaje con "(Ref. XXXX)" | Anotar la referencia, la hora y el usuario; con eso se encuentra el error en los registros (requiere D1 para tener más de 1 hora) |
| Se cae la conexión | La app muestra "Sin conexión con el servidor" y no guarda nada hasta que vuelve; no hay que repetir acciones a ciegas |

Las migraciones de base de datos de este programa solo agregan (índices, avisos, permisos); ninguna borra datos, así que volver a un despliegue anterior no exige revertirlas.

## 7. Congelamiento

Desde la salida y durante la primera semana:

- Solo se publican correcciones de defectos encontrados en el uso real; nada de funciones nuevas.
- Toda corrección pasa CI (Quality checks y Food Taster gate) y el guion de regresión en staging antes de publicarse.
- Los cambios de base de datos se aplican primero en staging y luego en producción, después del despliegue.

## 8. Primera semana

- [ ] Cada día: revisar que la cola de alertas push se vacía (si hay equipos suscritos) y que no hay errores repetidos.
- [ ] Medir la carga del voucher en producción: en pruebas locales tardó de 3 a 4 s. Con D1 se ve en Vercel → Observability.
- [ ] Al final de la semana: reunión corta con cada puesto para recoger problemas de uso.

## Pendientes conocidos (no bloquean la salida)

- **F1-05:** la primera carga de un voucher tarda varios segundos; se mide en producción en la primera semana.
- **F2-02, F2-06, R6-09:** el motivo de devolución se repite en Diseño, las métricas de Caja se repintan y las tarjetas de Diseño no tienen descripción. Son detalles de uso para después de la salida.
- **12 políticas de seguridad** que el asesor sugiere optimizar. Hoy no se nota en el rendimiento y conviene no tocarlas antes de salir.
- **Módulos de vendedor, semi_admin y administrador:** fuera de este programa, por decisión del dueño.
