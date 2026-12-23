# ADR-0003: Un coordinador único para suscripciones Realtime

**Estado:** Vigente

## Contexto
Varias pantallas y hooks necesitan reaccionar a cambios de órdenes. Suscribirse por
componente multiplica canales, duplica eventos y deja datos viejos tras perder la
conexión o volver a una pestaña oculta.

## Decisión
`src/utils/realtimeCoordinator.js` es el único punto que abre canales de Supabase
Realtime. Agrupa suscriptores por grupo, junta ráfagas de cambios (ventana de 100 ms),
agrupa duplicados recientes (750 ms), con una reconciliación final para no perder
un segundo cambio genuino durante esa ventana, y **reconcilia** (vuelve a consultar) cuando
la pestaña pasa a visible, la ventana recupera el foco, hay `online`, o un canal
falla (`CHANNEL_ERROR`, `TIMED_OUT`). Los hooks (`useOrdersRealtimeSync`,
`useFlowTrackerRealtime`) son clientes del coordinador.

## Consecuencias
- (+) Menos canales y menos renders; recuperación coherente tras desconexiones.
- (+) La reconciliación no depende de que no se pierda ningún evento.
- (−) El coordinador es estado global del módulo (un `Map` de grupos), lo que
  complica aislarlo en las pruebas.
- Regla: no abrir `supabase.channel(...)` directamente en componentes nuevos.

## Alternativas descartadas
- Polling periódico: más carga y más latencia.
- Una suscripción por componente: duplicados y fugas al desmontar.
