"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, Check, Clock, MapPin } from "lucide-react";
import Calendario from "./agenda/Calendario";
import { DIAS_ABIERTOS, MAX_DIAS, obtenerHorarios, reservarCita, toISODate } from "../services/reservas";

// Con 48 h de anticipación, hoy y mañana nunca tienen horarios.
const DESDE_DIAS = 2;

const DATOS_INICIALES = { nombre: "", correo: "", telefono: "", sitio: "" };

const formatFecha = (date) =>
  date.toLocaleDateString("es-CR", { weekday: "long", day: "numeric", month: "long" });

// Dominios de correos temporales más comunes.
const CORREOS_TEMPORALES = [
  "mailinator.com", "tempmail.com", "temp-mail.org", "temp-mail.io", "10minutemail.com", "guerrillamail.com",
  "guerrillamail.net", "sharklasers.com", "yopmail.com", "trashmail.com", "getnada.com", "maildrop.cc",
  "dispostable.com", "fakeinbox.com", "throwawaymail.com", "mohmal.com", "emailondeck.com", "mintemail.com",
  "tempail.com", "tempr.email", "discard.email", "mailnesia.com", "burnermail.io", "spamgourmet.com",
];

const nombreValido = (nombre) => {
  const partes = nombre.trim().split(/\s+/);
  if (partes.length < 2) return false; // nombre y apellido
  return partes.every(
    (p) =>
      /^[a-záéíóúüñ'.-]{2,}$/i.test(p) &&     // solo letras
      !/(.)\1{2,}/i.test(p) &&                // sin "aaa"
      /[aeiouáéíóúü]/i.test(p)                 // con alguna vocal (evita "xkcd", "jjkl")
  );
};

const validar = (datos, { fecha, hora }) => {
  const errores = {};
  if (!fecha) errores.fecha = "Elegí una fecha";
  if (!hora) errores.hora = "Elegí una hora";
  if (!nombreValido(datos.nombre)) errores.nombre = "Escribí tu nombre y apellido";
  const correo = datos.correo.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) errores.correo = "Correo no válido";
  else if (CORREOS_TEMPORALES.some((d) => correo.endsWith("@" + d) || correo.endsWith("." + d)))
    errores.correo = "Usá un correo personal, no uno temporal";
  const tel = datos.telefono.replace(/[\s-]/g, "");
  if (!/^\d{8}$/.test(tel)) errores.telefono = "Usá un número de 8 dígitos";
  else if (!/^[245678]/.test(tel) || /^(\d)\1{7}$/.test(tel)) errores.telefono = "Número de Costa Rica no válido";
  return errores;
};

const Paso = ({ numero, titulo, error, children }) => (
  <div className="flex h-full flex-col gap-5">
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
      <span className="font-cp-bold text-sm tracking-widest text-[#D5A153]">{numero}</span>
      <h3 className="font-cp-bold text-sm uppercase tracking-[0.3rem] text-white md:text-base">{titulo}</h3>
      {error && <span className="ml-auto font-futura-medium text-xs tracking-wide text-[#E07A6A]">{error}</span>}
    </div>
    {children}
  </div>
);

const Campo = ({ label, error, children }) => (
  <label className="flex flex-col gap-2">
    <span className="font-futura-medium text-[0.7rem] uppercase tracking-[0.2rem] text-white/50">{label}</span>
    {children}
    {error && <span className="font-futura-medium text-xs tracking-wide text-[#E07A6A]">{error}</span>}
  </label>
);

const inputClass =
  "w-full border-b border-white/20 bg-transparent py-2 font-futura-medium text-base tracking-wide text-white outline-none transition-colors placeholder:text-white/25 focus:border-[#D5A153]";

export default function Calendarhit() {
  // Momento en que se abrió el formulario: un envío en menos de 3 s es de un bot.
  const abierto = useRef(Date.now());
  const [fecha, setFecha] = useState(null);
  const [hora, setHora] = useState(null);
  const [horarios, setHorarios] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [errorHorarios, setErrorHorarios] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const [datos, setDatos] = useState(DATOS_INICIALES);
  const [errores, setErrores] = useState({});
  const [intentoEnvio, setIntentoEnvio] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [confirmada, setConfirmada] = useState(null);

  // Disponibilidad de la fecha elegida (Google Calendar vía Apps Script).
  useEffect(() => {
    if (!fecha) return;
    let cancelado = false;
    setCargando(true);
    setErrorHorarios(false);
    setHora(null);
    obtenerHorarios(fecha)
      .then((slots) => !cancelado && setHorarios(slots))
      .catch(() => {
        if (cancelado) return;
        setHorarios([]);
        setErrorHorarios(true);
      })
      .finally(() => !cancelado && setCargando(false));
    return () => {
      cancelado = true;
    };
  }, [fecha, recarga]);

  useEffect(() => {
    if (intentoEnvio) setErrores((prev) => ({ envio: prev.envio, ...validar(datos, { fecha, hora }) }));
  }, [datos, fecha, hora, intentoEnvio]);

  const onChange = (e) => {
    const { name, value } = e.target;
    setDatos((prev) => ({ ...prev, [name]: value }));
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setIntentoEnvio(true);
    const nuevos = validar(datos, { fecha, hora });
    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0) return;

    setEnviando(true);
    try {
      await reservarCita({
        fecha: toISODate(fecha),
        hora: hora.id,
        nombre: datos.nombre.trim(),
        correo: datos.correo.trim(),
        telefono: "+506 " + datos.telefono.replace(/[\s-]/g, ""),
        sitio: datos.sitio,
        tiempo: Date.now() - abierto.current,
      });
      setConfirmada({ fecha, hora, nombre: datos.nombre.trim(), correo: datos.correo.trim() });
      setDatos(DATOS_INICIALES);
      setIntentoEnvio(false);
      setErrores({});
    } catch (error) {
      if (error.code === "REPETIDA" || error.code === "LIMITE") {
        setErrores({ envio: error.message });
      } else if (error.code === "OCUPADO") {
        setRecarga((n) => n + 1);
        setErrores({ envio: "Alguien acaba de tomar ese horario. Elegí otra hora." });
      } else {
        setErrores({ envio: "No pudimos agendar tu cita. Intentá de nuevo o escribinos por WhatsApp." });
      }
    } finally {
      setEnviando(false);
    }
  };

  const nuevaCita = () => {
    setConfirmada(null);
    setFecha(null);
    setHora(null);
    setHorarios([]);
  };

  const libres = horarios.filter((s) => s.disponible).length;

  return (
    <div id="Calendarhit" className="relative overflow-hidden bg-[#131313] pb-16">
      <div className="px-6 py-16 text-center text-white" data-aos="fade-up">
        <h2 className="font-cp-bold text-2xl font-[800] uppercase tracking-[0.4rem] md:text-3xl">Agendá tu visita</h2>
        <p className="mx-auto mt-4 max-w-xl font-futura-medium text-sm font-[500] tracking-widest md:text-base">
          Elegí el día que te queda mejor y la hora. En minutos tenés tu lugar reservado en Abraham Studio.
        </p>
      </div>

      <section className="relative flex items-stretch py-8 md:py-0">
      {/* Imágenes decorativas a los lados del formulario */}
      <div className="relative hidden w-1/5 shrink-0 md:block" data-aos="fade-right">
        <img loading="lazy" src="/assets/BGcalendarhit1.avif" alt="" className="absolute inset-0 h-full w-full object-cover" />
      </div>
      <div className="relative hidden w-1/5 shrink-0 md:order-last md:block" data-aos="fade-left">
        <img loading="lazy" src="/assets/BGcalendarhit2.avif" alt="" className="absolute inset-0 h-full w-full object-cover" />
      </div>
      <div
        className="relative z-10 mx-4 flex flex-1 flex-col overflow-hidden rounded-lg border border-white/10 bg-[#0c0c0c] md:mx-0 md:rounded-none md:border-0"
        data-aos="fade-up"
      >
        {/* Encabezado de la cita */}
        <header className="flex flex-col gap-4 border-b border-white/10 px-6 py-6 md:flex-row md:items-center md:justify-between md:px-10">
          <div>
            <p className="font-futura-medium text-[0.65rem] uppercase tracking-[0.3rem] text-[#D5A153]">Abraham Studio</p>
            <h3 className="mt-1 font-cp-bold text-lg uppercase tracking-[0.2rem] text-white md:text-xl">Cita con Abraham Corella</h3>
          </div>
          <ul className="flex flex-wrap gap-2 font-futura-medium text-xs tracking-wide text-white/80">
            <li className="flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5">
              <Clock size={14} className="text-[#D5A153]" /> 60 min
            </li>
            <li className="flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5">
              <MapPin size={14} className="text-[#D5A153]" /> San Rafael, Escazú
            </li>
            <li className={`flex items-center gap-2 rounded-full border px-3 py-1.5 transition-colors ${fecha ? "border-[#72140A] bg-[#72140A] text-white" : "border-white/10"}`}>
              <CalendarDays size={14} className={fecha ? "text-white" : "text-[#D5A153]"} />
              <span className="first-letter:uppercase">
                {fecha ? `${formatFecha(fecha)}${hora ? ` · ${hora.label}` : ""}` : "Elegí fecha y hora"}
              </span>
            </li>
          </ul>
        </header>

        {/* Pasos */}
        <div className="p-6 text-white md:p-10">
          {confirmada ? (
            <div className="flex min-h-[28rem] flex-col items-center justify-center gap-6 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#72140A] shadow-lg shadow-[#72140A]/40">
                <Check size={30} />
              </span>
              <div>
                <h3 className="font-cp-bold text-xl uppercase tracking-[0.3rem]">¡Cita agendada!</h3>
                <p className="mt-4 font-futura-medium tracking-wide text-white/80">
                  <span className="first-letter:uppercase inline-block">{formatFecha(confirmada.fecha)}</span> a las{" "}
                  {confirmada.hora.label}
                </p>
                <p className="mx-auto mt-2 max-w-sm font-futura-medium text-sm tracking-wide text-white/50">
                  Te enviamos la confirmación a {confirmada.correo}. Te esperamos, {confirmada.nombre.split(" ")[0]}.
                </p>
                <p className="mx-auto mt-5 max-w-sm rounded-md border border-[#D5A153]/40 bg-[#D5A153]/10 px-4 py-3 font-futura-medium text-xs tracking-wide text-[#D5A153]">
                  ¿No ves el correo? Revisá tu carpeta de spam o promociones y marcalo como &quot;No es spam&quot; para recibir el recordatorio.
                </p>
              </div>
              <button
                type="button"
                onClick={nuevaCita}
                className="font-futura-medium text-xs uppercase tracking-[0.2rem] text-[#D5A153] underline-offset-4 hover:underline"
              >
                Agendar otra cita
              </button>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate className="flex flex-col gap-10">
              <div className="grid gap-10 lg:grid-cols-2 lg:gap-12">
              <Paso numero="01" titulo="Fecha" error={errores.fecha}>
                <Calendario
                  diasAbiertos={DIAS_ABIERTOS}
                  desdeDias={DESDE_DIAS}
                  hastaDias={MAX_DIAS}
                  selected={fecha}
                  onSelect={setFecha}
                />
              </Paso>

              <Paso numero="02" titulo="Hora" error={errores.hora}>
                {!fecha ? (
                  <p className="font-futura-medium text-sm tracking-wide text-white/40">Primero elegí una fecha.</p>
                ) : cargando ? (
                  <div className="grid flex-1 auto-rows-fr grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-2 lg:gap-3">
                    {Array.from({ length: 8 }, (_, i) => (
                      <div key={i} className="h-11 animate-pulse rounded-md bg-white/10 lg:h-full lg:min-h-11" />
                    ))}
                  </div>
                ) : errorHorarios ? (
                  <p className="font-futura-medium text-sm tracking-wide text-[#E07A6A]">
                    No pudimos consultar la disponibilidad.{" "}
                    <button type="button" onClick={() => setRecarga((n) => n + 1)} className="underline hover:text-white">
                      Reintentar
                    </button>
                  </p>
                ) : libres === 0 ? (
                  <p className="font-futura-medium text-sm tracking-wide text-white/50">
                    No quedan horarios este día. Probá con otra fecha.
                  </p>
                ) : (
                  <div className="grid flex-1 auto-rows-fr grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-2 lg:gap-3">
                    {horarios.map((slot) => {
                      const activo = hora?.id === slot.id;
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          disabled={!slot.disponible}
                          onClick={() => setHora(slot)}
                          aria-pressed={activo}
                          className={`h-11 rounded-md border font-futura-medium lg:h-full lg:min-h-11 lg:text-base text-sm tracking-wide transition-all duration-200
                            ${activo
                              ? "border-[#72140A] bg-[#72140A] text-white shadow-lg shadow-[#72140A]/40"
                              : slot.disponible
                                ? "border-white/15 text-white hover:border-[#D5A153] hover:text-[#D5A153]"
                                : "cursor-not-allowed border-white/5 text-white/20 line-through"}`}
                        >
                          {slot.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </Paso>

              </div>

              <Paso numero="03" titulo="Tus datos">
                <div className="grid gap-6 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Campo label="Nombre completo" error={errores.nombre}>
                      <input name="nombre" value={datos.nombre} onChange={onChange} autoComplete="name" className={inputClass} placeholder="Tu nombre" />
                    </Campo>
                  </div>
                  <Campo label="Correo electrónico" error={errores.correo}>
                    <input type="email" name="correo" value={datos.correo} onChange={onChange} autoComplete="email" className={inputClass} placeholder="tu@correo.com" />
                  </Campo>
                  <Campo label="Teléfono" error={errores.telefono}>
                    <div className="flex items-center gap-2">
                      <span className="border-b border-white/20 py-2 font-futura-medium text-base text-white/50">+506</span>
                      <input type="tel" name="telefono" value={datos.telefono} onChange={onChange} autoComplete="tel-national" inputMode="numeric" className={inputClass} placeholder="8888 8888" />
                    </div>
                  </Campo>
                  {/* Campo trampa para bots: fuera de pantalla (no display:none, que muchos bots ignoran). */}
                  <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", top: "auto", width: 1, height: 1, overflow: "hidden" }}>
                    <label htmlFor="sitio">Sitio web (dejar vacío)</label>
                    <input type="text" id="sitio" name="sitio" value={datos.sitio} onChange={onChange} tabIndex={-1} autoComplete="off" />
                  </div>
                </div>
              </Paso>

              <div className="flex flex-col gap-3">
                {errores.envio && (
                  <p className="font-futura-medium text-sm tracking-wide text-[#E07A6A]" role="alert">{errores.envio}</p>
                )}
                <button
                  type="submit"
                  disabled={enviando}
                  className="w-full rounded-md bg-[#72140A] p-4 font-cp-regular uppercase tracking-widest text-white drop-shadow-lg transition-colors hover:bg-[#5C1007] disabled:cursor-wait disabled:opacity-60"
                >
                  {enviando ? "Agendando…" : "Confirmar cita"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
      </section>
    </div>
  );
}
