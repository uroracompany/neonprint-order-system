# ADR 0007 — Cartera compartida de créditos de Caja

## Contexto

La obligación de crédito tiene seguimiento propio por orden y puede continuar después de Producción, Entrega o archivo. La responsabilidad operativa de la orden y el cobro de una factura corresponden a capacidades distintas. Caja requiere compartir el seguimiento con los demás cajeros activos.

## Decisión

`quote_credit_workspace` expone una proyección financiera limitada a Caja activa, con paginación por clave. El comando de liquidación comprueba la versión confirmada bajo locks y emite evidencia transaccional antes de marcar la orden pagada, preservando sus asignaciones y estado operativo. El permiso no amplía el acceso general a órdenes ni archivos. Los recordatorios compartidos se serializan por cliente con las operaciones de crédito y registran versiones y destinatarios. Las invalidaciones se emiten a los canales privados que ya consume el coordinador Realtime (ADR 0003), sin datos financieros en el payload.

## Consecuencias

La cartera debe reconciliarse después de cambios cruzados, fallos y reconexión. Las mutaciones financieras se realizan mediante RPC protegidas y las tablas de evidencia no admiten escrituras directas de usuarios de aplicación. El seguimiento continúa sin montos internos y conserva eventos históricos. La migración requiere pruebas de SQL, ACL, concurrencia y regresión financiera antes de activar en producción.

## Alternativas

Mantener cartera por propietario impediría el seguimiento compartido. Ampliar RLS de todas las órdenes daría acceso adicional fuera del propósito financiero. Se eligió una proyección mínima con comandos específicos.
