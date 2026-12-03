// Capa de servicio de la agenda.
//
// Habla con el Web App de Google Apps Script (ver apps-script/Code.gs), que lee
// y escribe en Google Calendar. La URL se define en NEXT_PUBLIC_RESERVAS_URL
// (.env.local). Si no está definida, horarios y reservas se simulan para poder
// desarrollar sin backend.

const RESERVAS_URL = process.env.NEXT_PUBLIC_RESERVAS_URL || "";

/** Días que se pueden elegir en el calendario (0 = domingo). El horario real vive en el Apps Script. */
export const DIAS_ABIERTOS = [1, 2, 3, 4, 5, 6];
/** Debe coincidir con MAX_DIAS de apps-script/Code.gs. */
export const MAX_DIAS = 60;

const pad = (n) => String(n).padStart(2, "0");

export const toISODate = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const formatHora = (hour) => {
  const h = hour % 24;
  const suffix = h < 12 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${suffix}`;
};

// ---------- Límites por navegador (anti spam manual) ----------
// Solo frenan el abuso casual: se saltan borrando los datos del navegador.

const CLAVE_CITAS = "abraham_citas";
const MAX_CITAS_ACTIVAS = 2;          // citas futuras a la vez desde este navegador
const ESPERA_MS = 10 * 60 * 1000;     // tiempo mínimo entre una reserva y la siguiente

const leerCitas = () => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_CITAS)) || [];
  } catch {
    return [];
  }
};

/** Devuelve un mensaje de error si este navegador no puede reservar ahora, o null. */
export function revisarLimite() {
  if (typeof window === "undefined") return null;
  const ahora = Date.now();
  const citas = leerCitas().filter((c) => c.inicio > ahora); // solo las que no han pasado
  const ultima = Math.max(0, ...citas.map((c) => c.creada));
  if (ahora - ultima < ESPERA_MS) {
    const min = Math.ceil((ESPERA_MS - (ahora - ultima)) / 60000);
    return `Acabás de agendar una cita. Esperá ${min} min para agendar otra.`;
  }
  if (citas.length >= MAX_CITAS_ACTIVAS) {
    return `Ya tenés ${MAX_CITAS_ACTIVAS} citas pendientes. Para agendar otra, escribinos por WhatsApp.`;
  }
  return null;
}

const registrarCita = (fecha, hora) => {
  try {
    const inicio = new Date(`${fecha}T${hora}:00`).getTime();
    const citas = leerCitas().filter((c) => c.inicio > Date.now());
    citas.push({ inicio, creada: Date.now() });
    localStorage.setItem(CLAVE_CITAS, JSON.stringify(citas));
  } catch {
    // Sin localStorage (modo privado estricto): no se limita.
  }
};

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Solo para desarrollo sin backend.
const simularHorarios = (date) => {
  const horas = date.getDay() === 6 ? [8, 9, 10, 11, 12, 13, 14, 15] : [10, 11, 12, 13, 14, 17, 18, 19];
  return horas.map((h, i) => ({ hora: `${pad(h)}:00`, disponible: i % 4 !== 1 }));
};

/**
 * Horarios de una fecha (Date): [{ id: "10:00", start: 10, label, disponible }].
 * Lanza Error si no se pudo consultar (mejor no mostrar nada que arriesgar doble reserva).
 */
export async function obtenerHorarios(date) {
  let horas;
  if (RESERVAS_URL) {
    const res = await fetch(`${RESERVAS_URL}?action=horarios&fecha=${toISODate(date)}`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "Respuesta inválida");
    horas = data.horas ?? [];
  } else {
    await esperar(500);
    horas = simularHorarios(date);
  }

  return horas.map(({ hora, disponible }) => {
    const start = Number(hora.slice(0, 2));
    return { id: hora, start, label: formatHora(start), disponible };
  });
}

/**
 * Crea la cita. payload: { fecha (YYYY-MM-DD), hora ("10:00"), nombre, correo, telefono, comentarios, sitio (trampa), tiempo (ms en el formulario) }.
 * Lanza Error con `code === "OCUPADO"` si alguien tomó el horario mientras tanto.
 */
export async function reservarCita(payload) {
  // Trampas para bots: llenó el campo oculto o envió en menos de 3 s.
  // Se finge éxito sin llamar al script, así el bot no se entera.
  if (payload.sitio || payload.tiempo < 3000) {
    await esperar(900);
    return { ok: true };
  }

  const limite = revisarLimite();
  if (limite) {
    const error = new Error(limite);
    error.code = "LIMITE";
    throw error;
  }

  if (!RESERVAS_URL) {
    await esperar(900);
    registrarCita(payload.fecha, payload.hora);
    return { ok: true, simulado: true };
  }

  // text/plain evita el preflight CORS, que Apps Script no soporta.
  const res = await fetch(RESERVAS_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "reservar", ...payload }),
  });
  const texto = await res.text();
  let data;
  try {
    data = JSON.parse(texto);
  } catch {
    // Apps Script devolvió HTML (faltan permisos o el despliegue es viejo).
    data = { ok: false, error: "Respuesta no válida del script" };
  }
  if (!data.ok) {
    const error = new Error(data.error || "No se pudo reservar");
    error.code = data.code;
    throw error;
  }
  registrarCita(payload.fecha, payload.hora);
  return data;
}
