# Agenda de citas – Google Apps Script

El sitio consulta horarios y crea citas en Google Calendar por medio de `Code.gs`, publicado como Web App. Reemplaza a SimplyMeet.

## Qué hace

- Muestra los horarios libres según `HORARIO`, los eventos del calendario, 48 h de anticipación y 60 días hacia adelante.
- Crea la cita en Google Calendar ("Cita – Nombre", con teléfono y correo en la descripción).
- **Correo de confirmación al cliente**, con dirección, botón de WhatsApp y enlace para cancelar.
- **Aviso a Abraham** (`CORREO_ABRAHAM`) por cada cita nueva, con botón para escribirle al cliente por WhatsApp.
- **Recordatorio al cliente** el día antes: todos los días a las 9 a. m. (`HORA_RECORDATORIOS`) salen los de las citas de mañana.
- **Cancelación en línea**: el cliente cancela desde el correo (hasta 12 h antes); el evento se borra, el horario se libera y Abraham recibe aviso.
- Una cita por correo por día, para frenar reservas repetidas. Campo trampa contra bots.

Los correos salen de la cuenta que despliega el script (límite de Google: 100 correos al día en cuentas gratuitas, 1500 en Workspace).

## Despliegue

1. Con la cuenta de Google del estudio, crear un calendario aparte (por ejemplo "Agenda Abraham Studio"). Así los eventos personales no bloquean citas.
2. En la configuración de ese calendario, copiar el **ID del calendario** (sección "Integrar el calendario").
3. Ir a <https://script.google.com>, crear un proyecto y pegar el contenido de `Code.gs`.
4. Completar `CALENDAR_ID` y `CORREO_ABRAHAM`; revisar `HORARIO`, `NEGOCIO` y los demás valores de configuración.
5. Ejecutar `probarHorarios` una vez para autorizar los permisos (Calendar, Gmail y activadores).
6. Ejecutar `instalarActivadores` **una vez** para activar los recordatorios.
7. **Implementar → Nueva implementación → Aplicación web**:
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier persona**
8. Ejecutar `probarCorreos` para recibir en `CORREO_ABRAHAM` una muestra de los 4 correos.
9. Copiar la URL que termina en `/exec` y ponerla en el sitio como variable de entorno al compilar:

   ```
   NEXT_PUBLIC_RESERVAS_URL=https://script.google.com/macros/s/XXXX/exec
   ```

   En local va en `.env.local`. Sin esa variable, el sitio simula horarios y reservas (útil para desarrollo).

Cada vez que se cambie `Code.gs`: **Implementar → Gestionar implementaciones → Editar → Versión nueva**. Así la URL (y los enlaces de cancelar ya enviados) se mantienen.

## Uso diario (desde Google Calendar)

| Necesidad | Qué hacer |
| --- | --- |
| Día libre, feriado o vacaciones | Crear un evento de **todo el día** (puede abarcar varios días) |
| Bloquear unas horas | Crear un evento normal en ese horario |
| Cancelar una cita | Borrar el evento; el horario vuelve a quedar libre (avisarle al cliente por WhatsApp) |
| Cambiar el horario de atención | Editar `HORARIO` en `Code.gs` y publicar una versión nueva |
