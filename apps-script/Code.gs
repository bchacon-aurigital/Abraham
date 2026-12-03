/**
 * Abraham Studio – agenda de citas con Google Calendar.
 * Web App de Google Apps Script (reemplaza a SimplyMeet):
 *   GET  ?action=horarios&fecha=YYYY-MM-DD   -> { ok, fecha, horas: [{ hora: "10:00", disponible: true }, ...] }
 *   GET  ?action=cancelar&id=...&t=...       -> página HTML para que el cliente cancele su cita (enlace del correo)
 *   POST { action: "reservar", fecha, hora, nombre, correo, telefono } -> crea la cita y envía los correos
 *
 * Qué hace además de agendar:
 *   - Correo de confirmación al cliente (con enlace para cancelar) y aviso a Abraham.
 *   - Recordatorio al cliente el día antes (un activador diario; ver instalarActivadores).
 *   - Aviso a Abraham cuando un cliente cancela.
 *   - Una cita por correo por día, para evitar reservas repetidas o en broma.
 *
 * Cómo bloquear tiempo (desde Google Calendar, en el calendario de CALENDAR_ID):
 *   - Día libre, feriado o vacaciones: evento de "todo el día" (puede abarcar varios días).
 *   - Unas horas (almuerzo, trámite): evento normal en ese horario.
 *   Cualquier evento del calendario bloquea; las citas del sitio también quedan ahí.
 *
 * Despliegue: ver apps-script/README.md.
 */

// ---------- Configuración ----------

// ID del calendario de la agenda (Configuración del calendario -> "Integrar el calendario").
// Vacío = calendario principal de la cuenta que despliega el script.
var CALENDAR_ID = '';
var CORREO_ABRAHAM = '';          // a dónde llegan los avisos de citas nuevas y cancelaciones
var ZONA_HORARIA = 'America/Costa_Rica';
var DURACION_HORAS = 1;           // cada cita dura 1 hora
var ANTICIPACION_HORAS = 48;      // no se puede reservar con menos de 48 h
var MAX_DIAS = 60;                // hasta cuántos días adelante se puede reservar
var CANCELAR_HASTA_HORAS = 12;    // el cliente puede cancelar desde el correo hasta 12 h antes
var HORA_RECORDATORIOS = 9;       // cada día a esta hora se manda el recordatorio de las citas de mañana

var NEGOCIO = {
  nombre: 'Abraham Studio',
  barbero: 'Abraham Corella',
  direccion: 'San Rafael, Escazú',
  mapa: 'https://waze.com/ul?q=Abraham%20Studio%20Escaz%C3%BA',
  whatsapp: 'https://wa.me/50684249981',
  sitio: 'https://abrahamstudio.calendarhit.com'
};

// Bloques de atención por día de la semana (0 = domingo ... 6 = sábado).
// Cada bloque es [hora de inicio, hora de cierre); la última cita empieza una hora antes del cierre.
// Copiado de la configuración que tenía SimplyMeet.
var HORARIO = {
  0: [],                    // domingo: cerrado
  1: [[10, 15], [17, 18]],  // lunes
  2: [[10, 15], [17, 22]],  // martes
  3: [[10, 15], [17, 22]],  // miércoles
  4: [[10, 15], [18, 22]],  // jueves
  5: [[10, 22]],            // viernes
  6: [[8, 16]]              // sábado
};

// ---------- Utilidades ----------

function getCalendar_() {
  var cal = CALENDAR_ID ? CalendarApp.getCalendarById(CALENDAR_ID) : CalendarApp.getDefaultCalendar();
  if (!cal) throw new Error('No se encontró el calendario');
  return cal;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function hh_(h) { return ('0' + h).slice(-2) + ':00'; }

function esc_(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// Fecha "YYYY-MM-DD" + hora entera -> Date en ZONA_HORARIA. Costa Rica no tiene horario de verano.
function fechaHora_(fecha, hora) {
  var inicioDia = Utilities.parseDate(fecha + ' 00:00', ZONA_HORARIA, 'yyyy-MM-dd HH:mm');
  return new Date(inicioDia.getTime() + hora * 3600000);
}

var DIAS_ = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
var MESES_ = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// "viernes 18 de diciembre, 10:00 a. m."
function textoFecha_(date) {
  var f = function (p) { return Utilities.formatDate(date, ZONA_HORARIA, p); };
  var h = Number(f('H')), h12 = h % 12 === 0 ? 12 : h % 12;
  return DIAS_[Number(f('u')) % 7] + ' ' + Number(f('d')) + ' de ' + MESES_[Number(f('M')) - 1] +
    ', ' + h12 + ':00 ' + (h < 12 ? 'a. m.' : 'p. m.');
}

function urlWebApp_() { return ScriptApp.getService().getUrl(); }

// ---------- Horarios ----------

// Horas de inicio que abre el estudio ese día, según HORARIO.
function horasDelDia_(fecha) {
  var dia = Number(Utilities.formatDate(fechaHora_(fecha, 12), ZONA_HORARIA, 'u')) % 7; // 'u': 1 = lunes ... 7 = domingo
  var horas = [];
  (HORARIO[dia] || []).forEach(function (b) {
    for (var h = b[0]; h + DURACION_HORAS <= b[1]; h++) horas.push(h);
  });
  return horas;
}

// Horarios del día con su disponibilidad. Un evento de todo el día bloquea el día completo.
function horarios_(fecha, eventos) {
  var horas = horasDelDia_(fecha);
  if (horas.length === 0) return [];

  var ahora = Date.now();
  // Igual que SimplyMeet: la primera hora válida es la de (ahora + 48 h), redondeada hacia abajo.
  var minimo = Math.floor((ahora + ANTICIPACION_HORAS * 3600000) / 3600000) * 3600000;
  var maximo = ahora + (MAX_DIAS + 1) * 86400000;

  eventos = eventos || getCalendar_().getEvents(fechaHora_(fecha, 0), fechaHora_(fecha, 24));
  var diaBloqueado = eventos.some(function (ev) { return ev.isAllDayEvent(); });

  return horas.map(function (h) {
    var hIni = fechaHora_(fecha, h).getTime();
    var hFin = hIni + DURACION_HORAS * 3600000;
    var ocupada = diaBloqueado || eventos.some(function (ev) {
      return ev.getStartTime().getTime() < hFin && ev.getEndTime().getTime() > hIni;
    });
    return { hora: hh_(h), disponible: !ocupada && hIni >= minimo && hIni <= maximo };
  });
}

// ---------- Reservar ----------

function reservar_(d) {
  if (d.sitio) return { ok: true }; // campo trampa: solo lo llenan los bots
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha || '') || !/^([01]\d|2[0-3]):00$/.test(d.hora || '')) {
    return { ok: false, error: 'Fecha u hora inválidas' };
  }
  var nombre = String(d.nombre || '').trim().slice(0, 80);
  var correo = String(d.correo || '').trim().toLowerCase().slice(0, 120);
  var telefono = String(d.telefono || '').replace(/[^\d+ -]/g, '').slice(0, 20);
  if (nombre.length < 3 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || telefono.replace(/\D/g, '').length < 8) {
    return { ok: false, error: 'Faltan datos' };
  }

  var cal = getCalendar_();
  var eventos = cal.getEvents(fechaHora_(d.fecha, 0), fechaHora_(d.fecha, 24));

  // Una cita por correo por día.
  var repetida = eventos.some(function (ev) { return ev.getTag('correo') === correo; });
  if (repetida) {
    return { ok: false, code: 'REPETIDA', error: 'Ya tenés una cita ese día. Si necesitás otra, escribinos por WhatsApp.' };
  }

  var slot = horarios_(d.fecha, eventos).filter(function (s) { return s.hora === d.hora; })[0];
  if (!slot || !slot.disponible) {
    return { ok: false, code: 'OCUPADO', error: 'Ese horario ya no está disponible' };
  }

  var h = Number(d.hora.slice(0, 2));
  var token = Utilities.getUuid();
  var ev = cal.createEvent('Cita – ' + nombre, fechaHora_(d.fecha, h), fechaHora_(d.fecha, h + DURACION_HORAS), {
    description: [
      'Nombre: ' + nombre,
      'Teléfono: ' + telefono,
      'Correo: ' + correo,
      '',
      'Reservado desde el sitio web.'
    ].join('\n')
  });
  // Datos para cancelar y recordar, guardados en el propio evento (no se ven en el calendario).
  ev.setTag('origen', 'sitio');
  ev.setTag('token', token);
  ev.setTag('correo', correo);
  ev.setTag('nombre', nombre);
  ev.setTag('telefono', telefono);

  // Si un correo falla, la cita igual queda: no se le muestra error al cliente.
  try { correoConfirmacion_(ev); } catch (err) { console.error('Confirmación', err); }
  try { correoAvisoAbraham_(ev, 'nueva'); } catch (err) { console.error('Aviso', err); }
  return { ok: true };
}

// ---------- Cancelar (enlace del correo) ----------

function cancelar_(p) {
  var ev = null;
  try { ev = getCalendar_().getEventById(String(p.id || '')); } catch (x) {}
  if (!ev || !p.t || ev.getTag('token') !== p.t) {
    return pagina_('Enlace no válido', 'Esta cita ya fue cancelada o el enlace no es correcto.');
  }
  var cuando = textoFecha_(ev.getStartTime());
  if (ev.getStartTime().getTime() - Date.now() < CANCELAR_HASTA_HORAS * 3600000) {
    return pagina_('Ya no se puede cancelar en línea',
      'Tu cita del ' + cuando + ' está muy cerca. Escribinos por WhatsApp y lo resolvemos.', true);
  }
  if (p.confirmar !== '1') {
    var url = urlWebApp_() + '?action=cancelar&id=' + encodeURIComponent(p.id) + '&t=' + encodeURIComponent(p.t) + '&confirmar=1';
    return pagina_('¿Cancelar tu cita?', 'Cita del ' + cuando + ' con ' + NEGOCIO.barbero + '.', false,
      '<a href="' + esc_(url) + '" target="_top" style="' + BOTON_ + '">Sí, cancelar la cita</a>');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    try { correoAvisoAbraham_(ev, 'cancelada'); } catch (err) { console.error('Aviso', err); }
    ev.deleteEvent();
  } finally { lock.releaseLock(); }
  return pagina_('Cita cancelada', 'Listo, cancelamos tu cita del ' + cuando + '. ¡Te esperamos otro día!', false,
    '<a href="' + esc_(NEGOCIO.sitio) + '/#Calendarhit" target="_top" style="' + BOTON_ + '">Agendar otra cita</a>');
}

// ---------- Recordatorios ----------

// Lo ejecuta un activador una vez al día (HORA_RECORDATORIOS). Recuerda las citas de mañana.
function enviarRecordatorios() {
  var manana = Utilities.formatDate(new Date(Date.now() + 86400000), ZONA_HORARIA, 'yyyy-MM-dd');
  getCalendar_().getEvents(fechaHora_(manana, 0), fechaHora_(manana, 24)).forEach(function (ev) {
    if (ev.getTag('origen') !== 'sitio' || ev.getTag('recordado') === '1') return;
    try {
      correoRecordatorio_(ev);
      ev.setTag('recordado', '1');
    } catch (err) { console.error('Recordatorio', err); }
  });
}

// Ejecutar UNA vez desde el editor para crear el activador diario de recordatorios.
function instalarActivadores() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'enviarRecordatorios') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('enviarRecordatorios').timeBased()
    .everyDays(1).atHour(HORA_RECORDATORIOS).inTimezone(ZONA_HORARIA).create();
  console.log('Activador de recordatorios instalado (todos los días a las ' + HORA_RECORDATORIOS + ':00).');
}

// ---------- Correos ----------

var BOTON_ = 'display:inline-block;background:#72140A;color:#ffffff;text-decoration:none;padding:14px 26px;' +
  'border-radius:6px;font-size:13px;letter-spacing:3px;text-transform:uppercase;font-family:Arial,sans-serif;';

// Plantilla con los colores del sitio. `filas`: [[etiqueta, valor], ...]
function plantilla_(titulo, intro, filas, botones, nota) {
  var tabla = filas.map(function (f) {
    return '<tr><td style="padding:10px 0;color:#9a9a9a;font-size:12px;letter-spacing:2px;text-transform:uppercase;width:120px;vertical-align:top;">' +
      esc_(f[0]) + '</td><td style="padding:10px 0;color:#ffffff;font-size:15px;">' + f[1] + '</td></tr>';
  }).join('');
  return '' +
    '<div style="background:#131313;padding:32px 12px;font-family:Arial,Helvetica,sans-serif;">' +
    '<div style="max-width:520px;margin:0 auto;background:#0c0c0c;border:1px solid #2a2a2a;border-radius:8px;overflow:hidden;">' +
    '<div style="background:#72140A;padding:22px 28px;color:#ffffff;font-size:18px;letter-spacing:6px;text-transform:uppercase;font-weight:bold;">' +
    esc_(NEGOCIO.nombre) + '</div>' +
    '<div style="padding:28px;">' +
    '<p style="margin:0 0 6px;color:#D5A153;font-size:11px;letter-spacing:4px;text-transform:uppercase;">' + esc_(NEGOCIO.barbero) + '</p>' +
    '<h1 style="margin:0 0 14px;color:#ffffff;font-size:22px;letter-spacing:3px;text-transform:uppercase;">' + esc_(titulo) + '</h1>' +
    '<p style="margin:0 0 18px;color:#cfcfcf;font-size:15px;line-height:1.6;">' + intro + '</p>' +
    '<table style="width:100%;border-collapse:collapse;border-top:1px solid #2a2a2a;border-bottom:1px solid #2a2a2a;margin-bottom:24px;">' + tabla + '</table>' +
    (botones || '') +
    (nota ? '<p style="margin:22px 0 0;color:#7a7a7a;font-size:12px;line-height:1.6;">' + nota + '</p>' : '') +
    '</div></div></div>';
}

function enviar_(para, asunto, html, extra) {
  var opciones = { htmlBody: html, name: NEGOCIO.nombre };
  if (extra && extra.replyTo) opciones.replyTo = extra.replyTo;
  // Versión en texto del mismo contenido: un cuerpo de texto genérico hace que más filtros lo manden a spam.
  var texto = html
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g, '$2 ($1)')
    .replace(/<\/(p|h1|tr|div)>/g, '\n').replace(/<\/td>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
  MailApp.sendEmail(para, asunto, texto, opciones);
}

function filasCita_(ev) {
  return [
    ['Fecha', esc_(textoFecha_(ev.getStartTime()))],
    ['Duración', DURACION_HORAS * 60 + ' minutos'],
    ['Lugar', '<a href="' + esc_(NEGOCIO.mapa) + '" style="color:#D5A153;">' + esc_(NEGOCIO.direccion) + '</a>']
  ];
}

function correoConfirmacion_(ev) {
  var cancelar = urlWebApp_() + '?action=cancelar&id=' + encodeURIComponent(ev.getId()) + '&t=' + encodeURIComponent(ev.getTag('token'));
  var nombre = ev.getTag('nombre').split(' ')[0];
  var html = plantilla_('Cita confirmada',
    '¡Hola ' + esc_(nombre) + '! Tu lugar en ' + esc_(NEGOCIO.nombre) + ' está reservado.',
    filasCita_(ev),
    '<a href="' + esc_(NEGOCIO.whatsapp) + '" style="' + BOTON_ + '">Escribinos por WhatsApp</a>',
    '¿No podés llegar? <a href="' + esc_(cancelar) + '" style="color:#D5A153;">Cancelá tu cita aquí</a> ' +
    '(hasta ' + CANCELAR_HASTA_HORAS + ' h antes). Te mandaremos un recordatorio un día antes.');
  enviar_(ev.getTag('correo'), 'Tu cita en ' + NEGOCIO.nombre + ' · ' + textoFecha_(ev.getStartTime()), html,
    { replyTo: CORREO_ABRAHAM });
}

function correoRecordatorio_(ev) {
  var cancelar = urlWebApp_() + '?action=cancelar&id=' + encodeURIComponent(ev.getId()) + '&t=' + encodeURIComponent(ev.getTag('token'));
  var html = plantilla_('Te esperamos mañana',
    'Hola ' + esc_(ev.getTag('nombre').split(' ')[0]) + ', te recordamos tu cita en ' + esc_(NEGOCIO.nombre) + '.',
    filasCita_(ev),
    '<a href="' + esc_(NEGOCIO.mapa) + '" style="' + BOTON_ + '">Cómo llegar</a>',
    'Si necesitás cambiarla, escribinos por <a href="' + esc_(NEGOCIO.whatsapp) + '" style="color:#D5A153;">WhatsApp</a>' +
    ' o <a href="' + esc_(cancelar) + '" style="color:#D5A153;">cancelala aquí</a>.');
  enviar_(ev.getTag('correo'), 'Recordatorio: tu cita es ' + textoFecha_(ev.getStartTime()), html,
    { replyTo: CORREO_ABRAHAM });
}

function correoAvisoAbraham_(ev, tipo) {
  if (!CORREO_ABRAHAM) return;
  var tel = ev.getTag('telefono') || '';
  var wa = 'https://wa.me/' + tel.replace(/\D/g, '');
  var nueva = tipo === 'nueva';
  var html = plantilla_(nueva ? 'Nueva cita' : 'Cita cancelada',
    nueva ? 'Entró una cita desde el sitio web.' : 'El cliente canceló desde el enlace del correo. El horario quedó libre otra vez.',
    [
      ['Cliente', esc_(ev.getTag('nombre'))],
      ['Fecha', esc_(textoFecha_(ev.getStartTime()))],
      ['Teléfono', '<a href="' + esc_(wa) + '" style="color:#D5A153;">' + esc_(tel) + '</a>'],
      ['Correo', '<a href="mailto:' + esc_(ev.getTag('correo')) + '" style="color:#D5A153;">' + esc_(ev.getTag('correo')) + '</a>']
    ],
    nueva ? '<a href="' + esc_(wa) + '" style="' + BOTON_ + '">Escribirle por WhatsApp</a>' : '');
  enviar_(CORREO_ABRAHAM, (nueva ? 'Nueva cita: ' : 'Cancelada: ') + ev.getTag('nombre') + ' · ' + textoFecha_(ev.getStartTime()),
    html, { replyTo: ev.getTag('correo') });
}

// Página HTML simple (para el enlace de cancelar).
function pagina_(titulo, texto, conWhatsapp, boton) {
  var html = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;background:#131313;font-family:Arial,Helvetica,sans-serif;">' +
    '<div style="max-width:460px;margin:12vh auto;padding:36px 28px;background:#0c0c0c;border:1px solid #2a2a2a;border-radius:8px;text-align:center;color:#fff;">' +
    '<p style="margin:0 0 10px;color:#D5A153;font-size:11px;letter-spacing:4px;text-transform:uppercase;">' + esc_(NEGOCIO.nombre) + '</p>' +
    '<h1 style="margin:0 0 14px;font-size:22px;letter-spacing:3px;text-transform:uppercase;">' + esc_(titulo) + '</h1>' +
    '<p style="margin:0 0 26px;color:#cfcfcf;font-size:15px;line-height:1.6;">' + esc_(texto) + '</p>' +
    (boton || '') +
    (conWhatsapp ? '<a href="' + esc_(NEGOCIO.whatsapp) + '" target="_top" style="' + BOTON_ + '">WhatsApp</a>' : '') +
    '</div></body></html>';
  return HtmlService.createHtmlOutput(html).setTitle(titulo + ' · ' + NEGOCIO.nombre)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ---------- Web App ----------

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action === 'cancelar') return cancelar_(p);
  try {
    if (p.action !== 'horarios' || !/^\d{4}-\d{2}-\d{2}$/.test(p.fecha || '')) {
      return json_({ ok: false, error: 'Parámetros inválidos' });
    }
    return json_({ ok: true, fecha: p.fecha, horas: horarios_(p.fecha) });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  // El lock evita que dos personas reserven la misma hora al mismo tiempo.
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var d = JSON.parse(e.postData.contents);
    if (d.action === 'reservar') return json_(reservar_(d));
    return json_({ ok: false, error: 'Acción inválida' });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

// ---------- Pruebas manuales (editor -> elegir la función -> Ejecutar) ----------

function probarHorarios() {
  var fecha = Utilities.formatDate(new Date(Date.now() + 7 * 86400000), ZONA_HORARIA, 'yyyy-MM-dd');
  console.log(fecha + ': ' + JSON.stringify(horarios_(fecha)));
}

// Manda a CORREO_ABRAHAM una muestra de cada correo, sin crear citas.
function probarCorreos() {
  if (!CORREO_ABRAHAM) throw new Error('Configure CORREO_ABRAHAM primero');
  var inicio = new Date(Date.now() + 3 * 86400000);
  var tags = { token: 'prueba', correo: CORREO_ABRAHAM, nombre: 'Cliente de Prueba', telefono: '+506 8888 8888' };
  var falso = {
    getId: function () { return 'prueba'; },
    getStartTime: function () { return inicio; },
    getTag: function (k) { return tags[k]; }
  };
  correoConfirmacion_(falso);
  correoRecordatorio_(falso);
  correoAvisoAbraham_(falso, 'nueva');
  correoAvisoAbraham_(falso, 'cancelada');
  console.log('Se enviaron 4 correos de muestra a ' + CORREO_ABRAHAM);
}
