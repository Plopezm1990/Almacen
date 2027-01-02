(() => {
  "use strict";

  // Fase 1: dentro de La Suite, CUADRA PRO vive en un marco generado (srcdoc) y recibe su
  // contexto en data-* del marco. Fuera del marco (banco de pruebas) se lee de la dirección.
  const frameData = (() => { try { const f = window.frameElement; return f && f.dataset && f.dataset.cuadraPro === "1" ? f.dataset : null; } catch { return null; } })();
  const params = new URLSearchParams(location.search);
  const contextValue = (key) => String((frameData ? frameData[key] : params.get(key)) || "").trim();
  const empresaId = contextValue("empresaId");
  const localId = contextValue("localId");
  const ownScheduleMode = contextValue("vista") === "mi-cuadrante";
  if (frameData && !window.__CUADRA_PRO_API_URL) {
    const apiUrl = contextValue("apiUrl");
    if (/^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?(\/[A-Za-z0-9._~\/-]*)?$/.test(apiUrl)) window.__CUADRA_PRO_API_URL = apiUrl.replace(/\/+$/, "");
  }
  const dayNames = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  const blankDay = () => ({ abierto: false, apertura: "", cierre: "", preparacionAntesMin: 0, cierreDespuesMin: 0 });
  const emptyConfig = () => ({
    version: 1,
    perfilBase: { minutosSemanalesObjetivo: 2400, minutosDiariosOrientativos: 480, descansosSemanales: 2 },
    horarioLocal: { dias: Object.fromEntries(dayNames.map((_, i) => [i + 1, blankDay()])) },
    puestos: [],
    plantillas: [
      { id: "continuo-8", nombre: "Continuo de 8 horas", codigo: "C8", duracionesMinutos: [480], color: "#2868a8" },
      { id: "partido-4-4", nombre: "Partido de 4 + 4 horas", codigo: "P44", duracionesMinutos: [240, 240], color: "#d29420" }
    ],
    necesidades: []
  });

  let state = { config: emptyConfig(), revision: 0, configDirty: false, weekDirty: false, step: 0, view: ownScheduleMode ? "self" : "setup", weekStart: mondayIso(new Date()), ownAssignments: [], ownLoading: false, ownRequestSeq: 0, cuadrante: null, editor: null, availabilityEditor: null, qualificationEditor: null, revalidating: false, revalidateSeq: 0, availabilitySaving: false, contractEditor: null, contractRequestSeq: 0, contractSaving: false, proposal: null, proposalLoading: false, proposalAccepting: false, proposalAcceptanceOperationId: null, proposalRequestSeq: 0, busy: true, weekSaving: false, localName: "", team: null, teamLoading: false, teamError: null, notice: null, absenceRequests: null, absenceRequestsError: null, absenceRequestsLoading: false, absenceRequestSeq: 0, resolvingRequest: null, rejectEditor: null, ownRequests: null, ownRequestsError: null, ownRequestsLoading: false, ownRequestsSeq: 0, ownRequestForm: { tipo: "Vacaciones", fechaInicio: "", fechaFin: "", nota: "" }, ownRequestOp: null, ownRequestSending: false, ownRequestNotice: null, ownWithdrawing: null };
  const root = document.getElementById("app");
  const escapeHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const getClient = () => {
    try { return window.parent && window.parent.__nubeCliente ? window.parent.__nubeCliente : null; }
    catch { return null; }
  };
  function isoDate(date) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`; }
  function mondayIso(date) { const d = new Date(date.getFullYear(),date.getMonth(),date.getDate()); d.setDate(d.getDate() - ((d.getDay()+6)%7)); return isoDate(d); }
  function addIsoDays(iso, amount) { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate()+amount); return isoDate(d); }
  function displayDate(iso, options = { weekday:"short", day:"2-digit", month:"2-digit" }) { return new Intl.DateTimeFormat("es-ES",options).format(new Date(`${iso}T12:00:00`)); }
  function localParts(timestamp) {
    const zone=state.config.zonaHoraria||"Europe/Madrid";const d=new Date(timestamp);
    const parts=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(d);
    const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return {date:`${p.year}-${p.month}-${p.day}`,time:`${p.hour}:${p.minute}`};
  }
  function timeLabel(timestamp) { try { return new Intl.DateTimeFormat("es-ES",{timeZone:state.config.zonaHoraria||"Europe/Madrid",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(timestamp)); } catch { return "--:--"; } }
  function proposalSegmentLabel(segment,baseDate){try{const start=localParts(segment.start),end=localParts(segment.end);const offset=(value)=>Math.round((Date.parse(`${value}T12:00:00Z`)-Date.parse(`${baseDate}T12:00:00Z`))/86400000);const suffix=(value)=>value?` (+${value} día${value===1?"":"s"})`:"";const startOffset=offset(start.date),endOffset=offset(end.date);return `${start.time}${suffix(startOffset)}–${end.time}${suffix(endOffset)}`;}catch{return `${timeLabel(segment.start)}–${timeLabel(segment.end)}`;}}
  const parseValue = (value) => {
    if (typeof value !== "string") return value;
    try { return JSON.parse(value); } catch { return value; }
  };
  const showNotice = (kind, message) => { state.notice = { kind, message }; render(); };
  function invalidateProposal(){state.proposal=null;state.proposalAcceptanceOperationId=null;state.proposalRequestSeq++;}

  async function getLocalName() {
    try {
      const store = window.parent.storage;
      if (!store || !localId) return;
      const response = await store.get("locales");
      const rows = parseValue(response?.value);
      const local = Array.isArray(rows) ? rows.find((x) => String(x?.id) === localId) : null;
      if (local?.nombre) state.localName = local.nombre;
    } catch { /* el identificador de local sigue siendo válido si la lectura no está disponible */ }
  }

  async function load() {
    if (ownScheduleMode) { state.busy = false; state.view = "self"; loadOwnRequests(); await loadOwnSchedule(); return; }
    if (!empresaId || !localId) {
      state.busy = false;
      state.notice = { kind: "error", message: "No se ha podido identificar la empresa y el local seleccionados. Vuelve a abrir CUADRA PRO desde La Suite después de elegir un local." };
      render();
      return;
    }
    let client = getClient();
    for (let i = 0; !client && i < 30; i++) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      client = getClient();
    }
    if (!client) {
      state.busy = false;
      state.notice = { kind: "error", message: "No se ha encontrado la sesión de La Suite. Recarga la página e inténtalo de nuevo." };
      render();
      return;
    }
    const { data, error } = await client.rpc("cp_leer_config_local", { p_empresa_id: empresaId, p_local_id: localId });
    if (error) {
      state.busy = false;
      const message = /function .* does not exist|schema cache|cp_leer_config_local/i.test(error.message || "")
        ? "La base de datos de CUADRA PRO todavía no está activada en este entorno. No se ha guardado ningún dato."
        : "No se ha podido cargar la configuración. Comprueba que tienes acceso a este local e inténtalo otra vez.";
      state.notice = { kind: "error", message };
      render();
      return;
    }
    state.revision = Number(data?.revision || 0);
    state.configDirty = false;
    state.config = { ...emptyConfig(), ...(data?.configuracion || {}) };
    state.config.perfilBase = { ...emptyConfig().perfilBase, ...(data?.configuracion?.perfilBase || {}) };
    state.config.horarioLocal = { ...emptyConfig().horarioLocal, ...(data?.configuracion?.horarioLocal || {}) };
    state.config.horarioLocal.dias = { ...emptyConfig().horarioLocal.dias, ...(data?.configuracion?.horarioLocal?.dias || {}) };
    state.config.zonaHoraria = data?.zonaHoraria || data?.configuracion?.zonaHoraria || "Europe/Madrid";
    state.config.intervaloCoberturaMin = Number(data?.intervaloCoberturaMin || data?.configuracion?.intervaloCoberturaMin || 30);
    state.busy = false;
    await getLocalName();
    render();
    loadTeam(client);
  }

  function ownTimeLabel(value, zone){try{return new Intl.DateTimeFormat("es-ES",{timeZone:zone||"Europe/Madrid",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(value));}catch{return "--:--";}}
  async function loadOwnSchedule(){
    const requestSeq=++state.ownRequestSeq,requestWeek=state.weekStart;state.ownLoading=true;state.ownAssignments=[];state.notice=null;render();
    const api=String(window.__CUADRA_PRO_API_URL||"").trim().replace(/\/$/,"");
      if(!api){if(state.ownRequestSeq===requestSeq){state.ownLoading=false;state.notice={kind:"error",message:"El servicio de consulta del cuadrante no está conectado en este entorno."};render();}return;}
    let client=getClient();for(let i=0;!client?.auth?.getSession&&i<30;i++){await new Promise((resolve)=>setTimeout(resolve,200));client=getClient();}if(!client?.auth?.getSession){state.ownLoading=false;state.notice={kind:"error",message:"No se encontró la sesión de La Suite."};render();return;}
    try{
      const session=await client.auth.getSession(),token=session?.data?.session?.access_token;
      if(!token)throw new Error("Inicia sesión en La Suite para ver tu cuadrante.");
      const query=new URLSearchParams({fecha_inicio:requestWeek,fecha_fin:addIsoDays(requestWeek,6)});if(localId)query.set("local_id",localId);
      const response=await fetch(`${api}/v1/mi-cuadrante?${query}`,{headers:{Authorization:`Bearer ${token}`}});let payload={};try{payload=await response.json();}catch{}
      if(!response.ok)throw new Error(payload.detail||"No se ha podido cargar tu cuadrante.");
      if(state.ownRequestSeq===requestSeq&&state.weekStart===requestWeek){state.ownAssignments=Array.isArray(payload.asignaciones)?payload.asignaciones:[];state.ownNotices=Array.isArray(payload.avisos)?payload.avisos:[];}
    }catch(error){if(state.ownRequestSeq===requestSeq)state.notice={kind:"error",message:(error?.name==="TypeError"||!error?.message)?"No se ha podido conectar con el servicio de cuadrantes. Comprueba la conexión e inténtalo otra vez.":error.message};}
    finally{if(state.ownRequestSeq===requestSeq){state.ownLoading=false;render();}}
  }

  function ownNoticesHtml(){
    const list=state.ownNotices||[];
    if(!list.length)return "";
    const item=(a)=>`<li class="own-notice" data-aviso="${escapeHtml(a.id)}"><div><strong>${a.tipo==="modificado"?"Ha cambiado tu cuadrante":"Se ha publicado tu cuadrante"}</strong><span>Semana del ${escapeHtml(shortDate(a.fechaInicio))} al ${escapeHtml(shortDate(a.fechaFin))} · ${escapeHtml(a.localNombre||"Establecimiento")}</span></div><div class="buttons"><button class="button" type="button" data-action="notice-open-week" data-aviso-id="${escapeHtml(a.id)}">Ver esa semana</button><button class="button" type="button" data-action="notice-read" data-aviso-id="${escapeHtml(a.id)}" ${state.ownNoticesMarking?"disabled":""}>Marcar como leído</button></div></li>`;
    return `<section class="panel own-notices" data-avisos-cuadrante aria-labelledby="cp-avisos-titulo"><div class="panelhead"><div><h3 id="cp-avisos-titulo">Avisos de tu cuadrante (${list.length})</h3><p>Se publicó un cuadrante con turnos tuyos o cambió uno que ya estaba publicado.</p></div>${list.length>1?`<button class="button" type="button" data-action="notice-read-all" ${state.ownNoticesMarking?"disabled":""}>Marcar todos como leídos</button>`:""}</div>${state.ownNoticesError?`<div class="notice error" role="alert">${escapeHtml(state.ownNoticesError)}</div>`:""}<ul class="own-notice-list">${list.map(item).join("")}</ul></section>`;
  }
  async function markOwnNotices(ids){
    const list=(ids||[]).filter(Boolean);
    if(state.ownNoticesMarking||!list.length)return;
    const client=getClient();if(!client)return showNotice("error","La sesión de La Suite ya no está disponible.");
    state.ownNoticesMarking=true;state.ownNoticesError=null;render();
    let result;try{result=await client.rpc("cp_marcar_avisos_cuadrante_leidos",{p_ids:list});}catch{result={error:{message:"conexion"}};}
    state.ownNoticesMarking=false;
    if(result.error){state.ownNoticesError="No se han podido marcar los avisos como leídos. Inténtalo otra vez.";render();return;}
    state.ownNotices=(state.ownNotices||[]).filter((a)=>!list.includes(a.id));
    render();
    (root.querySelector('[data-avisos-cuadrante] [data-action="notice-read"]')||root.querySelector('[data-action="own-week-now"]'))?.focus();
  }
  function renderOwnSchedule(){
    const rows=(state.ownAssignments||[]).map((a)=>{const date=String(a.fecha||"").slice(0,10),times=(a.tramos||[]).map((t)=>`${ownTimeLabel(t.inicio,a.zonaHoraria)}–${ownTimeLabel(t.fin,a.zonaHoraria)}`).join(" · ");const label=({trabajo:a.nombre||a.codigo||"Turno",libre:"Libre",vacaciones:"Vacaciones",ausencia:"Ausencia",formacion:"Formación"})[a.estadoVisible]||"Turno";return `<tr><td><strong>${escapeHtml(displayDate(date,{weekday:"long",day:"2-digit",month:"long"}))}</strong></td><td>${escapeHtml(a.localNombre||"Establecimiento")}</td><td>${escapeHtml(label)}</td><td>${escapeHtml(times||"—")}</td></tr>`;}).join("");
    return `<div class="shell"><header class="top"><div class="brand"><div class="brandmark" aria-hidden="true">C</div><div><div class="eyebrow">Planificación de equipo</div><h1>CUADRA PRO</h1></div></div><div class="local-pill">Mi cuadrante</div></header><section class="intro"><h2>Mis turnos publicados</h2><p>Solo aparecen tus asignaciones en cuadrantes publicados. Las notas internas y la información de otros trabajadores no se muestran aquí.</p></section>${noticeHtml()}${ownNoticesHtml()}<section class="panel"><div class="toolbar"><div class="buttons"><button class="button" data-action="own-week-prev" type="button" ${state.ownLoading?"disabled":""}>← Semana anterior</button><button class="button" data-action="own-week-now" type="button" ${state.ownLoading?"disabled":""}>Esta semana</button><button class="button" data-action="own-week-next" type="button" ${state.ownLoading?"disabled":""}>Siguiente semana →</button></div><strong>${escapeHtml(displayDate(state.weekStart))} — ${escapeHtml(displayDate(addIsoDays(state.weekStart,6)))}</strong></div>${state.ownLoading?`<div class="empty">Cargando tus turnos…</div>`:rows?`<div class="tablewrap section"><table><thead><tr><th>Día</th><th>Local</th><th>Asignación</th><th>Horario</th></tr></thead><tbody>${rows}</tbody></table></div>`:`<div class="empty section">No hay turnos publicados para esta semana.</div>`}<p class="footer-note">Si esperabas ver un turno, confirma con tu encargado que el cuadrante ya esté publicado.</p></section>${ownRequestsHtml()}</div>`;
  }

  async function loadTeam(client) {
    state.teamLoading = true;
    render();
    const start = new Date();
    const end = new Date(start);
    end.setDate(end.getDate() + 30);
    const fmtDate = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    const { data, error } = await client.rpc("cp_leer_equipo_planificacion", {
      p_empresa_id: empresaId, p_local_id: localId, p_fecha_inicio: fmtDate(start), p_fecha_fin: fmtDate(end)
    });
    state.teamLoading = false;
    if (error) state.teamError = /function .* does not exist|schema cache|cp_leer_equipo_planificacion/i.test(error.message || "")
      ? "La lectura de equipo estará disponible cuando se active la migración de CUADRA PRO."
      : "No se ha podido leer el equipo autorizado para este local.";
    else { state.team = Array.isArray(data?.empleados) ? data.empleados : []; state.teamError = null; }
    render();
  }

  function noticeHtml() {
    return state.notice && !state.notice.where ? `<div class="notice ${escapeHtml(state.notice.kind)}" role="status">${escapeHtml(state.notice.message)}</div>` : "";
  }
  function stepButtons() {
    const labels = ["Horario del local", "Jornadas y turnos", "Puestos y cobertura"];
    return labels.map((label, i) => `<button class="step ${state.step === i ? "active" : ""}" data-step="${i}" type="button"><span class="num">${i + 1}</span><span>${label}</span></button>`).join("");
  }
  function openingStep() {
    const dias = state.config.horarioLocal?.dias || {};
    return `<div class="panelhead"><div><h2>Horario del local</h2><p>Indica los días y las horas reales de apertura. Puedes dejar días sin configurar y volver a este asistente cuando tengas el dato.</p></div><span class="badge">Paso 1 de 3</span></div>
      <div class="daytable"><table><thead><tr><th>Día</th><th>Abre</th><th>Apertura</th><th>Cierre</th><th>Preparación antes</th><th>Cierre después</th></tr></thead><tbody>
      ${dayNames.map((name, i) => { const d = dias[i + 1] || blankDay(); return `<tr><td class="dayname">${name}</td><td><input class="check" type="checkbox" aria-label="Abierto ${name}" data-bind="day-open" data-day="${i + 1}" ${d.abierto ? "checked" : ""}></td><td><input class="compact" type="time" data-bind="day-open-time" data-day="${i + 1}" value="${escapeHtml(d.apertura)}" ${d.abierto ? "" : "disabled"}></td><td><input class="compact" type="time" data-bind="day-close-time" data-day="${i + 1}" value="${escapeHtml(d.cierre)}" ${d.abierto ? "" : "disabled"}></td><td><input class="compact" type="number" min="0" max="240" step="5" data-bind="day-prep" data-day="${i + 1}" value="${Number(d.preparacionAntesMin) || 0}" ${d.abierto ? "" : "disabled"}></td><td><input class="compact" type="number" min="0" max="240" step="5" data-bind="day-close-buffer" data-day="${i + 1}" value="${Number(d.cierreDespuesMin) || 0}" ${d.abierto ? "" : "disabled"}></td></tr>`; }).join("")}
      </tbody></table></div><p class="mobile-help">Desliza la tabla horizontalmente para ver todos los campos.</p>
      <div class="grid section"><div class="field"><label for="cp-timezone">Zona horaria</label><select id="cp-timezone" data-bind="timezone"><option value="Europe/Madrid" ${state.config.zonaHoraria !== "Europe/Madrid" ? "" : "selected"}>Europe/Madrid</option><option value="Atlantic/Canary" ${state.config.zonaHoraria === "Atlantic/Canary" ? "selected" : ""}>Atlantic/Canary</option></select><div class="hint">Los turnos nocturnos y los cambios de hora se calcularán en esta zona.</div></div><div class="field"><label for="cp-interval">Intervalo de cobertura</label><select id="cp-interval" data-bind="interval"><option value="15" ${Number(state.config.intervaloCoberturaMin) === 15 ? "selected" : ""}>15 minutos</option><option value="30" ${Number(state.config.intervaloCoberturaMin || 30) === 30 ? "selected" : ""}>30 minutos</option><option value="60" ${Number(state.config.intervaloCoberturaMin) === 60 ? "selected" : ""}>60 minutos</option></select></div></div>`;
  }
  function shiftsStep() {
    const profile = state.config.perfilBase || {};
    const shifts = state.config.plantillas || [];
    return `<div class="panelhead"><div><h2>Jornadas y turnos</h2><p>Estos valores describen perfiles de planificación. Cada trabajador podrá tener un contrato y una pauta distinta.</p></div><span class="badge">Paso 2 de 3</span></div>
      <div class="grid"><div class="field"><label>Objetivo semanal del perfil completo (horas)</label><input type="number" min="0" max="168" step="0.5" data-bind="weekly-hours" value="${Number(profile.minutosSemanalesObjetivo ?? 2400) / 60}"><div class="hint">Valor inicial indicado por el encargado: 40 h. Se puede ajustar.</div></div><div class="field"><label>Jornada diaria orientativa (horas)</label><input type="number" min="0" max="24" step="0.25" data-bind="daily-hours" value="${Number(profile.minutosDiariosOrientativos ?? 480) / 60}"><div class="hint">Se aplica como perfil operativo, no como una regla legal universal.</div></div><div class="field"><label>Días de descanso semanales del perfil</label><input type="number" min="0" max="7" step="1" data-bind="rest-days" value="${Number(profile.descansosSemanales ?? 2)}"></div></div>
      <div class="section"><h3>Plantillas de jornada</h3><p>Define horas concretas para que el generador pueda proponer jornadas. Los horarios de ejemplo no se rellenan automáticamente: cada local debe configurarlos.</p><div class="cards">${shifts.map((shift, i) => {const durations=shift.duracionesMinutos||[];const times=shift.tramosHorarios||[];return `<article class="shiftcard"><div class="shiftcardhead"><strong>${escapeHtml(shift.nombre || "Turno")}</strong><button class="button danger" type="button" data-action="delete-shift" data-index="${i}">Quitar</button></div><div class="grid"><div class="field"><label>Nombre</label><input data-shift-field="nombre" data-index="${i}" value="${escapeHtml(shift.nombre)}"></div><div class="field"><label>Código</label><input data-shift-field="codigo" data-index="${i}" value="${escapeHtml(shift.codigo)}" maxlength="8"></div><div class="field"><label>Duración total</label><div class="compact" style="display:flex;align-items:center;border:1px solid #e1e8ef;border-radius:9px;color:#516477;background:#f7f9fb">${durations.reduce((a,b)=>a+(Number(b)||0),0)/60} h · ${durations.length} tramo(s)</div></div><div class="field"><label>Tramos (horas separados por +)</label><input data-shift-segments="${i}" value="${durations.map((m)=>Number(m)/60).join(" + ")}"><div class="hint">Ejemplo de jornada partida: 4 + 4.</div></div></div><div class="grid shift-times">${durations.map((_,j)=>{const window=times[j]||{};const endDay=window.finDia==null&&window.inicio&&window.fin&&window.fin<=window.inicio?1:Number(window.finDia||0);return `<div class="field"><label>Tramo ${j+1} · entrada</label><input type="time" data-shift-time="inicio" data-index="${i}" data-segment-index="${j}" value="${escapeHtml(window.inicio||"")}"><select class="compact" aria-label="Día de entrada del tramo ${j+1}" data-shift-offset="inicioDia" data-index="${i}" data-segment-index="${j}">${[0,1,2].map(d=>`<option value="${d}" ${Number(window.inicioDia||0)===d?"selected":""}>Día +${d}</option>`).join("")}</select></div><div class="field"><label>Tramo ${j+1} · salida</label><input type="time" data-shift-time="fin" data-index="${i}" data-segment-index="${j}" value="${escapeHtml(window.fin||"")}"><select class="compact" aria-label="Día de salida del tramo ${j+1}" data-shift-offset="finDia" data-index="${i}" data-segment-index="${j}">${[0,1,2].map(d=>`<option value="${d}" ${endDay===d?"selected":""}>Día +${d}</option>`).join("")}</select></div>`;}).join("")}</div></article>`;}).join("") || `<div class="empty">Todavía no hay plantillas de turno.</div>`}</div><div class="toolbar"><div class="toolbarleft">Cada plantilla admite hasta cuatro tramos. Día +1 permite jornadas nocturnas y partidos que continúan después de medianoche.</div><div class="buttons"><button class="button" type="button" data-action="add-shift">Añadir plantilla</button></div></div></div>`;
  }
  function coverageStep() {
    const puestos = state.config.puestos || [];
    const needs = state.config.necesidades || [];
    const teamHtml = state.teamLoading ? `<div class="notice info">Cargando el equipo autorizado para este local…</div>` : state.teamError ? `<div class="notice warn">${escapeHtml(state.teamError)}</div>` : state.team ? `<div class="tablewrap"><table><thead><tr><th>Trabajador</th><th>Puesto de ficha</th><th>Horas semanales</th><th>Disponibilidad registrada</th><th>Puestos que puede cubrir</th><th></th></tr></thead><tbody>${state.team.map((e) => { const today=localParts(new Date().toISOString()).date;const contract = (e.contratos || []).find((c) => c.vigenteDesde <= today && (!c.vigenteHasta || c.vigenteHasta >= today)); const hours = contract ? Number(contract.minutosSemanalesObjetivo)/60 : e.horasSemanalesLegacy; return `<tr><td class="dayname">${escapeHtml(e.nombre || "—")}</td><td>${escapeHtml(e.puesto || "Sin puesto indicado")}</td><td>${hours == null ? "Por configurar" : `${escapeHtml(hours)} h`}</td><td>${(e.disponibilidades || []).length || (e.diasDisponiblesLegacy || []).length ? "Registrada" : "Pendiente"}</td><td>${(e.puestosCualificados || []).length ? escapeHtml(e.puestosCualificados.join(", ")) : "Sin indicar"}</td><td><div class="buttons"><button class="button" type="button" data-action="edit-contract" data-employee="${escapeHtml(e.id)}">Contrato</button><button class="button" type="button" data-action="edit-availability" data-employee="${escapeHtml(e.id)}">Disponibilidad</button><button class="button" type="button" data-action="edit-qualifications" data-employee="${escapeHtml(e.id)}">Puestos</button></div></td></tr>`; }).join("") || `<tr><td colspan="6"><div class="empty">No hay trabajadores activos adscritos o asignados a este local.</div></td></tr>`}</tbody></table></div>` : `<div class="notice info">Se comprobará el equipo al activar la base de CUADRA PRO.</div>`;
    return `<div class="panelhead"><div><h2>Puestos y cobertura</h2><p>Configura funciones y el mínimo/máximo de personas para cada franja y día. La generación se bloqueará si faltan necesidades obligatorias.</p></div><span class="badge">Paso 3 de 3</span></div>
      <div class="section" style="border-top:0;margin-top:0;padding-top:0"><h3>Equipo disponible en este local</h3><p>Solo se muestra la información de planificación necesaria. Los salarios, motivos médicos y observaciones privadas no forman parte de esta vista.</p>${teamHtml}</div>
      <div class="field"><label for="cp-roles">Puestos o funciones (uno por línea)</label><textarea id="cp-roles" data-bind="roles">${escapeHtml(puestos.join("\n"))}</textarea><div class="hint">Ejemplos editables: barra, sala, churrería y responsable.</div></div>
      ${needsSectionHtml(puestos, needs)}
      <div class="notice info">Aún no se ha generado ningún cuadrante. La cobertura se calculará cuando estén configurados los horarios del local, las jornadas de las personas y las necesidades por franja.</div>${renderAvailabilityModal()}${renderContractModal()}${renderQualificationModal()}`;
  }

  function minuteTime(value){if(value==null||value==="")return "";const n=Number(value);return `${String(Math.floor(n/60)%24).padStart(2,"0")}:${String(n%60).padStart(2,"0")}`;}
  function timeMinute(value){if(!value)return null;const [h,m]=value.split(":").map(Number);return h*60+m;}
  function renderAvailabilityModal(){
    const ed=state.availabilityEditor;if(!ed)return "";const days=dayNames.map((name,i)=>`<option value="${i+1}">${name}</option>`).join("");
    const dayOptions=`<option value="">Elige día</option>${days}`;
    return `<div class="editor-backdrop" role="presentation"><section class="editor-dialog" role="dialog" aria-modal="true" aria-labelledby="availability-title"><div class="panelhead"><div><h2 id="availability-title">Disponibilidad · ${escapeHtml(ed.nombre)}</h2><p>Estas reglas se aplican al trabajador en todos los locales donde esté asignado.</p></div><button class="button" data-action="close-availability" type="button">Cerrar</button></div><div class="notice warn">Guarda solo restricciones y preferencias confirmadas. La disponibilidad global puede afectar a otros locales y el servidor comprobará tus permisos en todos ellos.</div><div class="notice info"><strong>Cómo se aplican las reglas.</strong> Una regla de una fecha concreta sustituye ese día a las reglas semanales del mismo tipo (por ejemplo, «este lunes sí puede» anula «los lunes no puede»). Si una regla obligatoria dice que puede trabajar con horas, el turno tiene que caber dentro de esas horas; si dice que no puede, no se le asigna. Las preferencias solo avisan y no impiden publicar.</div>${ed.loading?`<div class="empty">Cargando reglas…</div>`:`<div class="tablewrap"><table><thead><tr><th>Tipo</th><th>Día o fecha concreta</th><th>Puede trabajar</th><th>Desde hora</th><th>Hasta hora</th><th>Termina al día siguiente</th><th>Vigente desde</th><th>Vigente hasta</th><th></th></tr></thead><tbody>${ed.rules.map((r,i)=>`<tr><td><select class="compact" data-avail-field="tipo" data-index="${i}"><option value="obligatoria" ${r.tipo==="obligatoria"?"selected":""}>Obligatoria</option><option value="preferencia" ${r.tipo==="preferencia"?"selected":""}>Preferencia</option></select></td><td><select class="compact" data-avail-field="diaSemana" data-index="${i}">${dayOptions.replace(`value="${Number(r.diaSemana)}"`, `value="${Number(r.diaSemana)}" selected`)}</select><input class="compact" type="date" data-avail-field="fecha" data-index="${i}" value="${escapeHtml(r.fecha||"")}"></td><td><select class="compact" data-avail-field="disponible" data-index="${i}"><option value="false" ${r.disponible===false?"selected":""}>No disponible</option><option value="true" ${r.disponible===true?"selected":""}>Disponible</option></select></td><td><input class="compact" type="time" data-avail-field="minutoInicio" data-index="${i}" value="${escapeHtml(minuteTime(r.minutoInicio))}"></td><td><input class="compact" type="time" data-avail-field="minutoFin" data-index="${i}" value="${escapeHtml(minuteTime(r.minutoFin))}"></td><td><input class="check" type="checkbox" aria-label="La regla termina al día siguiente" data-avail-field="finDiaSiguiente" data-index="${i}" ${Number(r.minutoFin)>=1440?"checked":""}></td><td><input class="compact" type="date" data-avail-field="vigenteDesde" data-index="${i}" value="${escapeHtml(r.vigenteDesde||"")}"></td><td><input class="compact" type="date" data-avail-field="vigenteHasta" data-index="${i}" value="${escapeHtml(r.vigenteHasta||"")}"></td><td><button class="button danger" type="button" data-action="delete-availability" data-index="${i}">Quitar</button></td></tr>`).join("")||`<tr><td colspan="9"><div class="empty">No hay reglas guardadas para este trabajador.</div></td></tr>`}</tbody></table></div><p class="hint">Elige un día de la semana o una fecha concreta. Deja ambas horas vacías para aplicar la regla al día completo. Marca «Termina al día siguiente» para conservar intervalos de hasta casi 48 horas. Las vigencias se conservan al editar.</p><div class="toolbar"><div class="toolbarleft">Revisión ${Number(ed.revision||0)}</div><div class="buttons"><button class="button" type="button" data-action="add-availability">Añadir regla</button><button class="button primary" type="button" data-action="save-availability" ${state.availabilitySaving?"disabled":""}>${state.availabilitySaving?"Guardando…":"Guardar disponibilidad"}</button></div></div>`}</section></div>`;
  }
  async function openAvailability(employeeId){
    const employee=(state.team||[]).find(e=>e.id===employeeId);if(!employee)return;
    state.availabilityEditor={employeeId,nombre:employee.nombre||"Trabajador",revision:0,rules:[],loading:true};render();
    const client=getClient();if(!client){state.availabilityEditor=null;return showNotice("error","La sesión de La Suite ya no está disponible.");}
    const {data,error}=await client.rpc("cp_leer_disponibilidades_empleado",{p_empresa_id:empresaId,p_local_id:localId,p_empleado_id:employeeId});
    if(error){state.availabilityEditor=null;return showNotice("error",/function .* does not exist|schema cache|cp_leer_disponibilidades_empleado/i.test(error.message||"")?"La gestión de disponibilidad estará disponible cuando se active su migración de base de datos.":"No se pudieron leer las disponibilidades. Comprueba el acceso a todos los locales del trabajador.");}
    state.availabilityEditor={employeeId,nombre:employee.nombre||"Trabajador",revision:Number(data?.revision||0),rules:(data?.reglas||[]).map(r=>({...r,fecha:r.fecha?String(r.fecha).slice(0,10):"",minutoInicio:r.minutoInicio==null?null:Number(r.minutoInicio),minutoFin:r.minutoFin==null?null:Number(r.minutoFin)})),loading:false};render();
  }
  function collectAvailability(){
    const ed=state.availabilityEditor;if(!ed)return;
    root.querySelectorAll("[data-avail-field]").forEach(el=>{const rule=ed.rules[Number(el.dataset.index)];if(!rule)return;const field=el.dataset.availField;let value=el.value;if(field==="disponible"||field==="finDiaSiguiente")value=field==="finDiaSiguiente"?el.checked:value==="true";if(field==="diaSemana"||field==="fecha"||field==="vigenteDesde"||field==="vigenteHasta"||field==="minutoInicio"||field==="minutoFin")value=value===""?null:field.startsWith("minuto")?timeMinute(value):field==="diaSemana"?Number(value):value;rule[field]=value;});
    ed.rules.forEach((rule,index)=>{const end=root.querySelector(`[data-avail-field="minutoFin"][data-index="${index}"]`);if(end&&rule.minutoInicio!=null&&end.value){rule.minutoFin=timeMinute(end.value)+(root.querySelector(`[data-avail-field="finDiaSiguiente"][data-index="${index}"]`)?.checked?1440:0);}});
  }
  async function saveAvailability(){
    const ed=state.availabilityEditor;if(!ed||state.availabilitySaving)return;collectAvailability();
    for(const rule of ed.rules){if((rule.fecha==null)===(rule.diaSemana==null))return showNotice("warn","En cada regla, indica un día semanal o una fecha concreta, pero no ambos.");if((rule.minutoInicio==null)!==(rule.minutoFin==null))return showNotice("warn","Completa las dos horas o déjalas vacías para el día completo.");if(rule.minutoInicio!=null&&rule.minutoFin<=rule.minutoInicio)return showNotice("warn","La hora final de disponibilidad debe ser posterior a la inicial.");}
    invalidateProposal();
    const payload=ed.rules.map(r=>({tipo:r.tipo,disponible:!!r.disponible,fecha:r.fecha||null,diaSemana:r.fecha?null:r.diaSemana,minutoInicio:r.minutoInicio,minutoFin:r.minutoFin,vigenteDesde:r.vigenteDesde||null,vigenteHasta:r.vigenteHasta||null}));
    const client=getClient();if(!client)return showNotice("error","La sesión de La Suite ya no está disponible.");state.availabilitySaving=true;render();
    let result;try{result=await client.rpc("cp_guardar_disponibilidades_empleado",{p_empresa_id:empresaId,p_local_id:localId,p_empleado_id:ed.employeeId,p_revision_esperada:ed.revision,p_reglas:payload});}catch{result={error:{message:"network"}};}
    state.availabilitySaving=false;
    if(result.error){const message=/revision_desactualizada/i.test(result.error.message||"")?"Otra persona ha cambiado estas reglas. Cierra y vuelve a abrir la ficha antes de guardar.":/alcance_global_no_autorizado|local_no_autorizado/i.test(result.error.message||"")?"No tienes permisos para cambiar la disponibilidad global de esta persona en todos sus locales.":/disponibilidad_duplicada/i.test(result.error.message||"")?"Hay una regla repetida. Elimina el duplicado y vuelve a guardar.":/disponibilidad_invalida/i.test(result.error.message||"")?"Hay una regla de disponibilidad incompleta o con un intervalo incorrecto.":"No se ha podido guardar la disponibilidad. Comprueba que la migración está activa y que sigues teniendo acceso.";state.notice={kind:"error",message};render();return;}
    const name=ed.nombre;state.availabilityEditor=null;state.notice={kind:"ok",message:`Disponibilidad global de ${name} guardada en revisión ${Number(result.data?.revision||ed.revision+1)}.`};render();const live=getClient();if(live)loadTeam(live);
  }
  function renderQualificationModal(){
    const ed=state.qualificationEditor;if(!ed)return "";
    const localPosts=(state.config.puestos||[]).map(p=>String(p).trim()).filter(Boolean);
    const extra=ed.puestos.filter(p=>!localPosts.includes(p));
    const boxes=[...localPosts.map(p=>[p,""]),...extra.map(p=>[p," (ya no está en la lista del local)"])].map(([p,note])=>`<label class="field qualification-option"><input class="check" type="checkbox" data-qualification="${escapeHtml(p)}" ${ed.puestos.includes(p)?"checked":""}> ${escapeHtml(p)}${escapeHtml(note)}</label>`).join("");
    const body=localPosts.length?`<fieldset class="section" style="border:0;margin:0;padding:0"><legend class="hint">Marca los puestos que esta persona puede cubrir en este local.</legend>${boxes}</fieldset><div class="hint">Si no marcas ninguno, no se comprueba su cualificación y el cuadrante avisa de que falta. Si marcas alguno, un turno en otro puesto impide publicar.</div>`:`<div class="notice warn">Primero añade los puestos del local en «Puestos o funciones» y guarda la configuración. Después podrás indicar los puestos de cada persona.</div>`;
    return `<div class="editor-backdrop" role="presentation"><section class="editor-dialog" role="dialog" aria-modal="true" aria-labelledby="qualification-title"><div class="panelhead"><div><h2 id="qualification-title">Puestos que puede cubrir · ${escapeHtml(ed.nombre)}</h2><p>Se aplican solo a este local.</p></div><button class="button" data-action="close-qualifications" type="button">Cerrar</button></div>${body}<div class="toolbar"><div></div><div class="buttons"><button class="button" type="button" data-action="close-qualifications">Cancelar</button>${localPosts.length?`<button class="button primary" type="button" data-action="save-qualifications" ${ed.saving?"disabled":""}>${ed.saving?"Guardando…":"Guardar puestos"}</button>`:""}</div></div></section></div>`;
  }
  function openQualifications(employeeId){
    const employee=(state.team||[]).find(e=>e.id===employeeId);if(!employee)return;
    state.notice=null;
    state.qualificationEditor={employeeId,nombre:employee.nombre||"Trabajador",revision:Number(employee.revisionCualificaciones||0),puestos:[...(employee.puestosCualificados||[])],saving:false};render();
  }
  async function saveQualifications(){
    const ed=state.qualificationEditor;if(!ed||ed.saving)return;
    ed.puestos=[...root.querySelectorAll("[data-qualification]")].filter(x=>x.checked).map(x=>x.dataset.qualification);
    const client=getClient();if(!client)return showNotice("error","La sesión de La Suite ya no está disponible.");
    ed.saving=true;render();
    let result;
    try{result=await client.rpc("cp_guardar_cualificaciones_empleado",{p_empresa_id:empresaId,p_local_id:localId,p_empleado_id:ed.employeeId,p_revision_esperada:ed.revision,p_puestos:ed.puestos});}
    catch{ed.saving=false;state.notice={kind:"error",message:"La conexión se interrumpió y no se ha podido confirmar el guardado de los puestos. Vuelve a abrir la ficha antes de guardar otra vez."};render();return;}
    if(result.error){
      const m=result.error.message||"";
      if(/revision_desactualizada/i.test(m)){state.qualificationEditor=null;state.notice={kind:"warn",message:"Otra persona cambió los puestos de esta persona. Se ha vuelto a leer el equipo; revisa los puestos y vuelve a guardar."};await loadTeam(client);return;}
      ed.saving=false;
      state.notice={kind:"error",message:/puesto_no_configurado/i.test(m)?"Alguno de los puestos no está guardado en la configuración del local. Guarda la configuración y vuelve a intentarlo.":/cualificaciones_invalidas/i.test(m)?"La lista de puestos no es válida. Revisa que no haya puestos repetidos.":/empleado_local_no_autorizado/i.test(m)?"Esta persona ya no está activa en este local.":/local_no_autorizado/i.test(m)?"Tu cargo no permite cambiar el personal de este local.":/function .* does not exist|schema cache/i.test(m)?"La ficha de puestos estará disponible cuando se active su migración de base de datos.":"No se han podido guardar los puestos. Inténtalo otra vez."};
      render();return;
    }
    state.qualificationEditor=null;
    state.notice={kind:"ok",message:`Puestos guardados para ${ed.nombre}.`};
    await loadTeam(client);
  }
  function renderContractModal(){
    const ed=state.contractEditor;if(!ed)return "";
    if(ed.loading)return `<div class="editor-backdrop" role="presentation"><section class="editor-dialog" role="dialog" aria-modal="true" aria-labelledby="contract-title"><h2 id="contract-title">Contrato · ${escapeHtml(ed.nombre)}</h2><div class="empty">Leyendo todas las vigencias guardadas…</div><button class="button" type="button" data-action="close-contract">Cerrar</button></section></div>`;
    const disabled=ed.puedeEditar?"":"disabled";
    const selector=ed.contracts?.length?`<div class="field section"><label>Vigencia guardada</label><select data-contract-select>${!ed.id?`<option value="" selected>Selecciona una vigencia para consultar</option>`:""}${ed.contracts.map(c=>`<option value="${escapeHtml(c.id)}" ${String(c.id)===String(ed.id)?"selected":""}>${escapeHtml(displayDate(c.vigenteDesde,{day:"2-digit",month:"2-digit",year:"numeric"}))} — ${escapeHtml(c.vigenteHasta?displayDate(c.vigenteHasta,{day:"2-digit",month:"2-digit",year:"numeric"}):"Sin fecha final")} · ${escapeHtml(c.situacion)} · revisión ${Number(c.revision)}</option>`).join("")}</select><div class="hint">Se han cargado ${ed.contracts.length} vigencias completas de esta persona.</div></div>`:"";
    return `<div class="editor-backdrop" role="presentation"><section class="editor-dialog" role="dialog" aria-modal="true" aria-labelledby="contract-title"><div class="panelhead"><div><h2 id="contract-title">Contrato · ${escapeHtml(ed.nombre)}</h2><p>Estas horas describen el objetivo guardado para esta persona. No activan por sí solas un límite legal o de convenio.</p></div><button class="button" type="button" data-action="close-contract">Cerrar</button></div>${ed.aviso?`<div class="notice info">${escapeHtml(ed.aviso)}</div>`:""}<div class="notice ${ed.puedeEditar?"warn":"info"}">${ed.puedeEditar?"El contrato es global para la persona y puede afectar a sus cuadrantes en otros locales. La regla de cómputo y la fuente se guardan para revisarlas antes de usarlas como obligación.":"Tu acceso permite consultar estos objetivos, pero no modificarlos en todos los locales asignados a la persona."}</div>${ed.conflictos?.length?`<div class="notice warn">Hay ${ed.conflictos.length} solapamiento(s) de vigencias guardadas. Se muestran todos para revisión.</div>`:""}${selector}<div class="grid"><div class="field"><label>Tipo de contrato</label><input data-contract-field="tipoContrato" maxlength="80" value="${escapeHtml(ed.tipoContrato)}" placeholder="Indefinido, temporal…" ${disabled}></div><div class="field"><label>Modalidad de jornada</label><select data-contract-field="modalidadJornada" ${disabled}><option value="completa" ${ed.modalidadJornada==="completa"?"selected":""}>Completa</option><option value="parcial" ${ed.modalidadJornada==="parcial"?"selected":""}>Parcial</option><option value="otra" ${ed.modalidadJornada==="otra"?"selected":""}>Otra / por revisar</option></select></div><div class="field"><label>Horas semanales objetivo</label><input type="number" min="0" max="168" step="0.25" data-contract-field="horasSemanales" value="${escapeHtml(ed.horasSemanales)}" ${disabled}></div><div class="field"><label>Horas anuales objetivo (opcional)</label><input type="number" min="0" max="8736" step="0.25" data-contract-field="horasAnuales" value="${escapeHtml(ed.horasAnuales)}" ${disabled}></div><div class="field"><label>Vigente desde</label><input type="date" data-contract-field="vigenteDesde" value="${escapeHtml(ed.vigenteDesde)}" ${disabled}></div><div class="field"><label>Vigente hasta (opcional)</label><input type="date" data-contract-field="vigenteHasta" value="${escapeHtml(ed.vigenteHasta)}" ${disabled}></div><div class="field" style="grid-column:1/-1"><label>Fuente contractual (referencia interna)</label><input data-contract-field="fuenteContractual" maxlength="500" value="${escapeHtml(ed.fuenteContractual)}" placeholder="Contrato firmado, acuerdo o artículo revisado" ${disabled}></div></div><div class="toolbar"><div class="toolbarleft">${ed.id?`Revisión ${ed.revision}`:"Nueva vigencia"}</div><div class="buttons">${ed.puedeEditar?`<button class="button" type="button" data-action="new-contract-term">Añadir nueva vigencia</button><button class="button primary" type="button" data-action="save-contract" ${state.contractSaving?"disabled":""}>${state.contractSaving?"Guardando…":"Guardar contrato"}</button>`:""}</div></div></section></div>`;
  }
  async function openContract(employeeId,preferredId=null,aviso=""){
    const employee=(state.team||[]).find(e=>e.id===employeeId);if(!employee)return;
    const request=++state.contractRequestSeq;
    state.contractEditor={employeeId,nombre:employee.nombre||"Trabajador",loading:true};state.notice=null;render();
    const client=getClient();if(!client){state.contractEditor=null;return showNotice("error","La sesión de La Suite ya no está disponible.");}
    let result;try{result=await client.rpc("cp_leer_contratos_empleado",{p_empresa_id:empresaId,p_local_id:localId,p_empleado_id:employeeId});}catch{result={error:{message:"network"}};}
    if(request!==state.contractRequestSeq)return;
    if(result.error){state.contractEditor=null;return showNotice("error",/alcance_global_no_autorizado/i.test(result.error.message||"")?"Tu acceso solo permite consultar este contrato en el local actual; no se han devuelto datos globales.":/function .* does not exist|schema cache/i.test(result.error.message||"")?"La lectura contractual estará disponible cuando se active su migración de base de datos.":"No se pudieron cargar las vigencias contractuales actuales.");}
    const today=localParts(new Date().toISOString()).date;
    const contracts=(result.data?.contratos||[]).slice().sort((a,b)=>String(a.vigenteDesde||"").localeCompare(String(b.vigenteDesde||"")));
    const current=contracts.find(c=>String(c.vigenteDesde||"")<=today&&(!c.vigenteHasta||String(c.vigenteHasta)>=today));
    const firstFuture=contracts.find(c=>String(c.vigenteDesde||"")>today);const contract=current||firstFuture||null;
    const selected=contracts.find(c=>String(c.id)===String(preferredId))||contract;
    state.contractEditor={employeeId,nombre:employee.nombre||"Trabajador",contracts,conflictos:result.data?.conflictos||[],puedeEditar:!!result.data?.puedeEditar,aviso,id:selected?.id||null,revision:Number(selected?.revision||0),tipoContrato:selected?.tipoContrato||employee.tipoContratoLegacy||"",modalidadJornada:selected?.modalidadJornada||"otra",horasSemanales:selected?Number(selected.minutosSemanalesObjetivo)/60:(employee.horasSemanalesLegacy??""),horasAnuales:selected?.minutosAnualesObjetivo==null?"":Number(selected.minutosAnualesObjetivo)/60,vigenteDesde:selected?.vigenteDesde||today,vigenteHasta:selected?.vigenteHasta||"",fuenteContractual:selected?.fuenteContractual||"",reglasComputo:selected?.reglasComputo||{}};
    invalidateProposal();render();
  }
  function selectContract(){const ed=state.contractEditor;if(!ed)return;collectContract();const chosen=ed.contracts.find(c=>String(c.id)===String(root.querySelector("[data-contract-select]")?.value));if(!chosen)return;Object.assign(ed,{id:chosen.id,revision:Number(chosen.revision),tipoContrato:chosen.tipoContrato||"",modalidadJornada:chosen.modalidadJornada||"otra",horasSemanales:Number(chosen.minutosSemanalesObjetivo)/60,horasAnuales:chosen.minutosAnualesObjetivo==null?"":Number(chosen.minutosAnualesObjetivo)/60,vigenteDesde:chosen.vigenteDesde,vigenteHasta:chosen.vigenteHasta||"",fuenteContractual:chosen.fuenteContractual||"",reglasComputo:chosen.reglasComputo||{}});render();}
  function collectContract(){
    const ed=state.contractEditor;if(!ed)return;
    root.querySelectorAll("[data-contract-field]").forEach(el=>{ed[el.dataset.contractField]=el.value;});
  }
  function newContractTerm(){
    const ed=state.contractEditor;if(!ed)return;collectContract();
    state.contractEditor={employeeId:ed.employeeId,nombre:ed.nombre,contracts:ed.contracts,conflictos:ed.conflictos,puedeEditar:ed.puedeEditar,id:null,revision:0,tipoContrato:ed.tipoContrato,modalidadJornada:ed.modalidadJornada,horasSemanales:"",horasAnuales:"",vigenteDesde:"",vigenteHasta:"",fuenteContractual:"",reglasComputo:{}};
    state.notice={kind:"info",message:"Para evitar periodos solapados, primero cierra la vigencia actual con su fecha final. Después indica aquí el primer día de la nueva vigencia."};render();
  }
  async function saveContract(){
    const ed=state.contractEditor;if(!ed||state.contractSaving)return;collectContract();
    if(!ed.puedeEditar)return showNotice("error","Este usuario tiene acceso de consulta. No puede cambiar el contrato global.");
    if(String(ed.horasSemanales).trim()==="")return showNotice("warn","Indica las horas semanales objetivo o escribe 0 si corresponde.");
    const weekly=Number(ed.horasSemanales),annual=ed.horasAnuales===""?null:Number(ed.horasAnuales);
    if(!ed.tipoContrato.trim())return showNotice("warn","Indica el tipo de contrato.");
    if(!ed.vigenteDesde||ed.vigenteHasta&&ed.vigenteHasta<ed.vigenteDesde)return showNotice("warn","Revisa las fechas de vigencia.");
    if(!Number.isFinite(weekly)||weekly<0||weekly>168||!Number.isInteger(weekly*60)||annual!==null&&(!Number.isFinite(annual)||annual<0||annual>8736||!Number.isInteger(annual*60)))return showNotice("warn","Revisa las horas. Se admiten fracciones de 15 minutos; 8.736 h es un máximo técnico de almacenamiento anual.");
    const payload={vigenteDesde:ed.vigenteDesde,vigenteHasta:ed.vigenteHasta||null,tipoContrato:ed.tipoContrato.trim(),modalidadJornada:ed.modalidadJornada,minutosSemanalesObjetivo:Math.round(weekly*60),minutosAnualesObjetivo:annual===null?null:Math.round(annual*60),reglasComputo:ed.reglasComputo,fuenteContractual:ed.fuenteContractual.trim()||null};
    const client=getClient();if(!client)return showNotice("error","La sesión de La Suite ya no está disponible.");
    state.contractSaving=true;state.notice=null;render();let result;
    try{result=await client.rpc("cp_guardar_contrato_empleado",{p_empresa_id:empresaId,p_local_id:localId,p_empleado_id:ed.employeeId,p_contrato_id:ed.id,p_revision_esperada:ed.revision,p_contrato:payload});}catch{result={error:{message:"network"}};}
    state.contractSaving=false;
    if(result.error){if(/revision_desactualizada/i.test(result.error.message||"")){openContract(ed.employeeId,ed.id,"Otra persona cambió esta vigencia. Se ha vuelto a leer el servidor; revisa la versión actual antes de volver a guardar.");return;}const message=/vigencia_solapada/i.test(result.error.message||"")?"Este periodo se solapa con otro contrato guardado.":/alcance_global_no_autorizado/i.test(result.error.message||"")?"No tienes permisos para cambiar el contrato global en todos los locales de esta persona.":/function .* does not exist|schema cache/i.test(result.error.message||"")?"La gestión de contratos estará disponible cuando se active su migración de base de datos.":"No se ha podido guardar el contrato. Comprueba los datos y tus permisos.";state.notice={kind:"error",message};render();return;}
    const name=ed.nombre;state.contractEditor=null;invalidateProposal();state.notice={kind:"ok",message:`Contrato de ${name} guardado en revisión ${Number(result.data?.revision||1)}.`};render();loadWeek();
  }
  async function generateProposal({onlyEmpty=false,scope=null}={}){
    if(state.proposalLoading)return;
    if(state.configDirty||state.weekDirty)return showNotice("warn","Guarda primero los cambios pendientes de configuración y cuadrante; el generador lee la última versión confirmada por el servidor.");
    const api=String(window.__CUADRA_PRO_API_URL||"").trim().replace(/\/$/,"");
    if(!api)return showNotice("warn","El servicio de propuestas CP-SAT no está conectado en este entorno.");
    const client=getClient();if(!client?.auth?.getSession)return showNotice("error","No se pudo acceder a la sesión de La Suite.");
    const requestWeek=state.weekStart, requestEmpresa=empresaId, requestLocal=localId;const requestSeq=++state.proposalRequestSeq;
    state.proposalLoading=true;state.proposal=null;state.proposalAcceptanceOperationId=null;state.notice=null;render();
    try{
      const sessionResult=await client.auth.getSession();const token=sessionResult?.data?.session?.access_token;
      if(!token)throw new Error("Inicia sesión de nuevo en La Suite para generar la propuesta.");
      const response=await fetch(`${api}/v1/propuestas/generar`,{method:"POST",headers:{"Authorization":`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify({empresa_id:empresaId,local_id:localId,fecha_inicio:state.weekStart,fecha_fin:addIsoDays(state.weekStart,6),solo_celdas_vacias:onlyEmpty,...(scope?{regenerar_desde:scope.desde,regenerar_hasta:scope.hasta}:{})})});
      let payload;try{payload=await response.json();}catch{payload={};}
      if(!response.ok)throw new Error(payload.detail||"No se pudo calcular la propuesta.");
      if(state.proposalRequestSeq===requestSeq&&state.weekStart===requestWeek&&empresaId===requestEmpresa&&localId===requestLocal)state.proposal=payload;
    }catch(error){state.notice={kind:"error",message:error?.message||"No se pudo conectar con el servicio de propuestas."};}
    finally{state.proposalLoading=false;render();}
  }
  async function acceptProposal(){
    const proposal=state.proposal;if(state.proposalAccepting||!proposal?.proposalId)return;
    const client=getClient();if(!client?.rpc)return showNotice("error","La sesión de La Suite ya no está disponible.");
    if(!state.proposalAcceptanceOperationId){if(!globalThis.crypto?.randomUUID)return showNotice("error","Este navegador no permite confirmar la operación de forma segura.");state.proposalAcceptanceOperationId=crypto.randomUUID();}
    state.proposalAccepting=true;state.notice=null;render();
    let result;
    try{result=await client.rpc("cp_aceptar_propuesta",{p_propuesta_id:proposal.proposalId,p_operation_id:state.proposalAcceptanceOperationId});}
    catch{state.proposalAccepting=false;state.notice={kind:"error",message:"No se pudo confirmar la operación. Puedes reintentar; el servidor usará el mismo identificador para evitar duplicados."};render();return;}
    state.proposalAccepting=false;
    if(result.error){const stale=/cuadra_entradas_desactualizadas|cuadra_propuesta_caducada|cuadra_propuesta_ya_aceptada/i.test(result.error.message||"");state.notice={kind:"error",message:stale?"La propuesta ya no se puede aceptar porque cambiaron los datos o caducó. Genera otra propuesta con la información actual.":"No se ha podido aceptar la propuesta. Comprueba el acceso al local e inténtalo de nuevo."};if(stale){state.proposal=null;state.proposalAcceptanceOperationId=null;}render();return;}
    const data=result.data||{};state.proposal=null;state.proposalAcceptanceOperationId=null;await loadWeek();
    state.notice={kind:"ok",message:`Propuesta aceptada y guardada como borrador v${Number(data.revision||0)}. Sigue pendiente de validación y no está publicada.`};render();
  }
  function loadProposalIntoDraft(){
    const proposal=state.proposal;
    if(!proposal||!Array.isArray(proposal.propuestas)||!proposal.propuestas.length)return showNotice("warn","No hay una propuesta cargada que se pueda copiar al borrador.");
    if(weekReadOnly())return showNotice("warn","Este cuadrante es de consulta y no se puede sustituir desde esta vista.");
    const prior=state.cuadrante?.asignaciones||[];
    const protectedStates=new Set(["vacaciones","ausencia","baja","formacion"]);
    const assignments=proposal.propuestas.filter(c=>!prior.some(a=>a.empleadoId===c.employeeId&&a.fecha===c.date&&(a.bloqueado||protectedStates.has(a.estado)))).map(c=>{const previous=prior.find(a=>a.empleadoId===c.employeeId&&a.fecha===c.date);return {empleadoId:c.employeeId,fecha:c.date,estado:"asignado",plantillaId:c.templateId||null,bloqueado:!!previous?.bloqueado,comentario:previous?.comentario||"",tramos:(c.segments||[]).map(s=>{const start=localParts(s.start),end=localParts(s.end);return {inicio:s.start,fin:s.end,inicioLocal:`${start.date}T${start.time}`,finLocal:`${end.date}T${end.time}`,instanteConservado:true,minutosEfectivos:Number(s.effectiveMinutes||0),pausaMinutos:Number(s.breakMinutes||0),pausaRemunerada:!!s.pausaRemunerada,aportaCobertura:s.aportaCobertura!==false,puestoId:s.position||null,zonaId:s.zone||null};})};});
    const proposedCells=new Set(assignments.map(a=>`${a.empleadoId}|${a.fecha}`));
    for(const old of prior){if(old.bloqueado||protectedStates.has(old.estado)||(!proposedCells.has(`${old.empleadoId}|${old.fecha}`)&&old.estado!=="asignado"))assignments.push(old);}
    state.cuadrante={...(state.cuadrante||{}),asignaciones:assignments,validacion:null};state.weekDirty=true;state.proposal=null;state.notice={kind:"info",message:"Propuesta copiada al borrador. Revisa los cambios y pulsa Guardar borrador; el servidor volverá a validar la cobertura, los bloqueos y los datos actuales."};render();
  }

  async function loadWeek() {
    state.view = "week"; state.weekLoading = true; state.notice = null; state.absenceRequests = null; state.absenceRequestsError = null; state.rejectEditor = null; render();
    const client=getClient();
    if(!client){state.weekLoading=false;state.notice={kind:"error",message:"La sesión de La Suite ya no está disponible."};render();return;}
    const start=state.weekStart,end=addIsoDays(start,6);
    const args={p_empresa_id:empresaId,p_local_id:localId,p_fecha_inicio:start,p_fecha_fin:end};
    const teamResult=await client.rpc("cp_leer_equipo_planificacion",args);
    if(teamResult.error){state.weekLoading=false;state.teamError="No se pudo cargar el equipo autorizado para esta semana.";state.notice={kind:"error",message:state.teamError};render();return;}
    const rotaResult=await client.rpc("cp_leer_cuadrante",args);
    if(rotaResult.error){state.weekLoading=false;state.notice={kind:"error",message:"No se pudo cargar el borrador del cuadrante. Comprueba que la migración de CUADRA PRO está activa."};render();return;}
    state.team=Array.isArray(teamResult.data?.empleados)?teamResult.data.empleados:[];
    state.teamError=null;
    state.cuadrante={cuadranteId:rotaResult.data?.cuadranteId||null,revision:Number(rotaResult.data?.revision||0),configRevision:Number(rotaResult.data?.snapshotRevision?.configLocal||0),disponibilidadDesactualizada:!!rotaResult.data?.validacionDesactualizada,estado:rotaResult.data?.estado||"borrador",versionEstado:rotaResult.data?.versionEstado??null,versionPublicada:rotaResult.data?.versionPublicada??null,publicadoAt:rotaResult.data?.publicadoAt||null,validacion:rotaResult.data?.validacion||null,asignaciones:(rotaResult.data?.asignaciones||[]).map((a)=>({...a,tramos:(a.tramos||[]).map((t)=>{const a1=localParts(t.inicio),b1=localParts(t.fin);return {...t,inicioLocal:`${a1.date}T${a1.time}`,finLocal:`${b1.date}T${b1.time}`,instanteConservado:!!(t.inicio&&t.fin)};})}))};
    state.weekDirty=false;
    state.weekLoading=false;render();
    await loadAbsenceRequests(client);render();
  }
  function wallMinutes(t){const a=String(t.inicioLocal||"").slice(11,16),b=String(t.finLocal||"").slice(11,16);if(!a||!b)return 0;const [ah,am]=a.split(":").map(Number),[bh,bm]=b.split(":").map(Number);let n=bh*60+bm-(ah*60+am);if(n<=0)n+=1440;return n;}
  function assignmentFor(employeeId,date){return (state.cuadrante?.asignaciones||[]).find((a)=>a.empleadoId===employeeId&&a.fecha===date)||null;}
  function conflictLabel(conflict){const employee=(state.team||[]).find((e)=>e.id===conflict.empleadoId);const date=conflict.fecha?displayDate(String(conflict.fecha).slice(0,10),{weekday:"long",day:"2-digit",month:"2-digit"}):"";const time=conflict.desde&&conflict.hasta?`${conflict.desde}–${conflict.hasta}`:"";const week=!conflict.fecha&&conflict.semanaInicio?`semana del ${shortDate(conflict.semanaInicio)}`:"";return [conflict.texto||conflict.codigo||"Conflicto",conflictDetail(conflict),employee?.nombre,date||week,time].filter(Boolean).join(" · ");}
  function shortDate(value){const d=String(value||"").slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(d)?`${d.slice(8,10)}/${d.slice(5,7)}`:"";}
  function joinList(items){const list=(items||[]).map(String);return list.length<2?list.join(""):`${list.slice(0,-1).join(", ")} y ${list[list.length-1]}`;}
  function hoursText(minutes){const n=Math.abs(Math.round(Number(minutes)||0)),h=Math.floor(n/60),m=n%60;if(!h&&m)return `${m} min`;return m?`${h} h ${m} min`:`${h} h`;}
  function severityOf(conflict){return ["rojo","naranja","azul"].includes(conflict.severidad)?conflict.severidad:"naranja";}
  function warningGroupsHtml(conflicts){
    const groups=[["rojo","Impiden publicar","error"],["naranja","Revisar","warn"],["azul","Información","info"]];
    return groups.map(([sev,title,kind])=>{const items=conflicts.filter(c=>severityOf(c)===sev);return items.length?`<section class="notice ${kind}" data-grupo-avisos="${sev}"><strong>${title} (${items.length})</strong><ul>${items.map((c)=>`<li>${escapeHtml(conflictLabel(c))}</li>`).join("")}</ul></section>`:"";}).join("");
  }
  function hoursTableHtml(validation){
    if(!validation)return "";
    const rows=validation.horas||[];
    const labels={supera:"Supera el contrato",por_debajo:"Por debajo del contrato",correcto:"Cuadra con el contrato",sin_contrato:"Sin contrato",contrato_cambia:"El contrato cambia esta semana",pendiente_ausencias:"Pendiente de ausencias"};
    const name=(id)=>(state.team||[]).find(e=>e.id===id)?.nombre||"Persona sin nombre";
    const diff=(r)=>r.diferenciaMinutos==null?"—":Number(r.diferenciaMinutos)>0?`+${hoursText(r.diferenciaMinutos)}`:Number(r.diferenciaMinutos)<0?`−${hoursText(r.diferenciaMinutos)}`:"0 h";
    return `<section class="section" data-tabla-horas><h3>Horas de la semana</h3><p>Calculadas por el servidor con el contrato vigente de cada persona, por semanas completas de lunes a domingo.</p>${rows.length?`<div class="tablewrap"><table><thead><tr><th>Persona</th><th>Semana</th><th>Planificadas</th><th>Contrato</th><th>Diferencia</th><th>Estado</th></tr></thead><tbody>${rows.map(r=>`<tr><td class="dayname">${escapeHtml(name(r.empleadoId))}</td><td>${escapeHtml(shortDate(r.semanaInicio))} – ${escapeHtml(shortDate(r.semanaFin))}</td><td>${escapeHtml(hoursText(r.minutosPlanificados))}</td><td>${r.minutosObjetivo==null?"—":escapeHtml(hoursText(r.minutosObjetivo))}</td><td>${escapeHtml(diff(r))}</td><td>${escapeHtml(labels[r.estado]||r.estado||"—")}${r.minutosAusencias?` · incluye ${escapeHtml(durText(r.minutosAusencias))} de ausencias`:""}</td></tr>`).join("")}</tbody></table></div>`:`<div class="empty">No hay semanas completas con personas que comprobar en este borrador.</div>`}</section>`;
  }
  function validationBarHtml(){
    const v=state.cuadrante?.validacion;const when=v?.validadoAt?`Comprobado a las ${timeLabel(v.validadoAt)} del ${shortDate(localParts(v.validadoAt).date)}`:"Sin comprobación guardada";
    const blocked=!state.cuadrante?.cuadranteId||state.weekDirty||state.weekLoading||state.weekSaving||state.revalidating;
    const reason=state.weekDirty?"Guarda el borrador para comprobar los cambios.":!state.cuadrante?.cuadranteId?"Guarda el borrador para que el servidor lo compruebe.":"";
    return `<div class="toolbar validation-bar"><div class="toolbarleft" role="status">${escapeHtml(when)}${reason?` · ${escapeHtml(reason)}`:""}</div><div class="buttons"><button class="button" type="button" data-action="revalidate-week" ${blocked?"disabled":""}>${state.revalidating?"Comprobando…":"Comprobar de nuevo"}</button></div></div>`;
  }
  // Fase 5: una versión publicada se puede seguir editando (lo nuevo es un borrador); solo es de
  // consulta un cuadrante archivado o una base sin la fase 5 (no devuelve versionEstado).
  function hasPublication(){return state.cuadrante?.versionEstado!=null;}
  function weekReadOnly(){const c=state.cuadrante;return c?.estado==="archivado"||(!hasPublication()&&c?.estado==="publicado");}
  function currentIsPublished(){const c=state.cuadrante;return c?.versionEstado==="publicada"||(!hasPublication()&&c?.estado==="publicado");}
  function publishedWhen(value){return value?`el ${shortDate(localParts(value).date)} a las ${timeLabel(value)}`:"";}
  function publishStatusHtml(){
    const c=state.cuadrante;
    if(currentIsPublished())return hasPublication()
      ?`<div class="notice ok" data-estado-publicacion>Publicada ${escapeHtml(publishedWhen(c.publicadoAt))}. El equipo la ve en «Mi cuadrante». Si cambias algo, se guarda como borrador nuevo y el equipo sigue viendo esta versión hasta que publiques otra.</div>`
      :`<div class="notice warn">Esta versión está publicada y aparece en modo consulta. Para cambiarla hace falta activar la fase 5 de CUADRA PRO en el servidor.</div>`;
    const v=c?.validacion;
    const before=c?.versionPublicada?`<div class="notice info" data-estado-publicacion>El equipo sigue viendo la versión ${Number(c.versionPublicada)}, publicada ${escapeHtml(publishedWhen(c.publicadoAt))}. Este borrador no le llega hasta que lo publiques.</div>`:"";
    let status;
    if(!v)status=`<div class="notice warn">Este borrador todavía no se ha comprobado. Guárdalo para que el servidor lo compruebe.</div>`;
    else if(v.validoParaPublicar)status=`<div class="notice ok">El servidor no encuentra problemas ni comprobaciones pendientes en este borrador.</div>`;
    else{
      const reds=Number(v.resumen?.rojo??(v.conflictos||[]).filter(x=>severityOf(x)==="rojo").length);
      const pending=v.pendientes||[];
      const rulesLink=pending.some((p)=>ruleLabelsPending.includes(p))?` <button class="button" type="button" data-view="rules">Abrir reglas laborales</button>`:"";
      status=`<div class="notice warn">Todavía no se puede publicar.${reds?` Hay ${reds} ${reds===1?"problema que lo impide":"problemas que lo impiden"}.`:""}${pending.length?` Pendiente: ${escapeHtml(joinList(pending))}.`:""}${rulesLink}</div>`;
    }
    return before+status+publishActionsHtml();
  }
  function publishActionsHtml(){
    const c=state.cuadrante;
    if(!c?.cuadranteId||!hasPublication()||currentIsPublished()||weekReadOnly())return "";
    const blocked=!c.validacion?.validoParaPublicar||state.weekDirty||state.weekLoading||state.weekSaving||state.revalidating||state.publishing;
    const reason=state.weekDirty?"Guarda el borrador antes de publicarlo.":"";
    if(state.publishConfirm&&!blocked){
      const who=c.versionPublicada?`Se avisará solo a quien tenga cambios respecto a la versión ${Number(c.versionPublicada)}.`:"Se avisará a cada persona que aparece en este cuadrante.";
      return `<section class="notice warn publish-confirm" data-confirmar-publicacion role="group" aria-labelledby="cp-publicar-titulo"><strong id="cp-publicar-titulo">Publicar la versión ${Number(c.revision)}</strong><p>El equipo verá esta versión en «Mi cuadrante». ${who} El servidor lo vuelve a comprobar justo antes de publicar.</p><div class="buttons"><button class="button primary" type="button" data-action="publish-confirm">Publicar versión ${Number(c.revision)}</button><button class="button" type="button" data-action="publish-cancel">Volver sin publicar</button></div></section>`;
    }
    return `<div class="toolbar publish-bar"><div class="toolbarleft">${escapeHtml(reason)}</div><div class="buttons"><button class="button primary" type="button" data-action="publish-week" ${blocked?"disabled":""}>${state.publishing?"Publicando…":"Publicar cuadrante"}</button></div></div>`;
  }
  function focusAction(action){root.querySelector(`[data-action="${action}"]`)?.focus();}
  function openPublish(){state.publishConfirm=true;state.notice=null;render();focusAction("publish-confirm");}
  function closePublish(){state.publishConfirm=false;render();focusAction("publish-week");}
  function publishErrorText(message){
    const m=String(message||"");
    if(/function .* does not exist|schema cache|Could not find the function/i.test(m))return "La publicación estará disponible cuando se active la fase 5 de CUADRA PRO en el servidor.";
    if(/revision_desactualizada/i.test(m))return "Otra persona cambió este cuadrante mientras lo revisabas. Vuelve a cargar la semana antes de publicar.";
    if(/version_ya_publicada/i.test(m))return "Esta versión ya está publicada. Vuelve a cargar la semana para ver su estado.";
    if(/version_no_publicable|cuadrante_archivado/i.test(m))return "Esta versión ya no se puede publicar. Vuelve a cargar la semana.";
    if(/local_no_autorizado|cuadrante_no_autorizado/i.test(m))return "Tu cargo no permite publicar el cuadrante de este local.";
    return "No se ha podido publicar el cuadrante. Inténtalo otra vez.";
  }
  async function publishWeek(){
    const c=state.cuadrante;
    if(state.publishing||!c?.cuadranteId||state.weekDirty||!c.validacion?.validoParaPublicar)return;
    const client=getClient();if(!client)return showNotice("error","La sesión de La Suite ya no está disponible.");
    // La misma operación para el mismo cuadrante y revisión: si se repite tras un fallo de red,
    // el servidor devuelve el resultado guardado en lugar de publicar otra vez.
    const key=`${c.cuadranteId}:${c.revision}`;
    if(!state.publishOp||state.publishOp.key!==key){if(!globalThis.crypto?.randomUUID)return showNotice("error","Este navegador no permite publicar de forma segura.");state.publishOp={key,id:globalThis.crypto.randomUUID()};}
    const requestWeek=state.weekStart;state.publishing=true;state.publishConfirm=false;state.notice=null;render();
    let result;
    try{result=await client.rpc("cp_publicar_cuadrante",{p_empresa_id:empresaId,p_local_id:localId,p_cuadrante_id:c.cuadranteId,p_revision_esperada:c.revision,p_operation_id:state.publishOp.id});}
    catch{result={network:true};}
    state.publishing=false;
    if(state.weekStart!==requestWeek){render();return;}
    if(result.network){state.notice={kind:"error",message:"No se ha podido conectar con el servidor. Vuelve a pulsar «Publicar cuadrante»: no se publicará dos veces."};render();focusAction("publish-week");return;}
    state.publishOp=null;
    if(result.error){state.notice={kind:"error",message:publishErrorText(result.error.message)};render();return;}
    const d=result.data||{};
    if(d.publicado){
      const n=Number(d.avisos||0);
      await loadWeek();
      state.notice={kind:"ok",message:`Cuadrante publicado (versión ${Number(d.versionPublicada||c.revision)}). ${n?`Se ha avisado a ${n} ${n===1?"persona":"personas"}.`:"Nadie tenía cambios, así que no se ha enviado ningún aviso."}`};
      render();return;
    }
    state.cuadrante={...state.cuadrante,validacion:d.validacion||state.cuadrante.validacion};
    state.notice={kind:"warn",message:"No se ha publicado: el servidor encontró problemas al volver a comprobarlo. Revísalos abajo."};
    render();
  }
  async function revalidateWeek(){
    if(state.revalidating||state.weekDirty||!state.cuadrante?.cuadranteId)return;
    const client=getClient();if(!client)return showNotice("error","La sesión de La Suite ya no está disponible.");
    const requestWeek=state.weekStart,seq=++state.revalidateSeq;state.revalidating=true;state.notice=null;render();
    let result;
    try{result=await client.rpc("cp_validar_cuadrante",{p_empresa_id:empresaId,p_local_id:localId,p_fecha_inicio:requestWeek,p_fecha_fin:addIsoDays(requestWeek,6)});}
    catch{result={error:{message:"conexion"}};}
    if(seq!==state.revalidateSeq||state.weekStart!==requestWeek)return;
    state.revalidating=false;
    if(result.error){state.notice={kind:"error",message:/function .* does not exist|schema cache/i.test(result.error.message||"")?"La comprobación estará disponible cuando se active la migración de la fase 2.":/local_no_autorizado/i.test(result.error.message||"")?"Tu cargo no permite consultar el cuadrante de este local.":"No se ha podido comprobar el cuadrante. Inténtalo otra vez."};render();return;}
    const data=result.data||{};
    if(data.existe===false){state.notice={kind:"info",message:"Todavía no hay un borrador guardado para esta semana."};render();return;}
    if(Number(data.revision||0)!==Number(state.cuadrante.revision||0)){await loadWeek();state.notice={kind:"warn",message:"Otra persona guardó una versión más reciente. Se ha vuelto a cargar la semana con su comprobación."};render();return;}
    const {existe,cuadranteId,revision,estadoCuadrante,...validation}=data;
    state.cuadrante.validacion=validation;
    state.notice={kind:"ok",message:"Comprobación actualizada."};render();
  }
  function localInterval(t){const start=String(t.inicioLocal||"").slice(0,16);let end=String(t.finLocal||"").slice(0,16);if(!start||!end)return null;if(end<=start)end=`${addIsoDays(start.slice(0,10),1)}${end.slice(10)}`;return {start,end};}
  function draftDiagnostics(){
    const assignments=state.cuadrante?.asignaciones||[],out=[];
    for(let i=0;i<assignments.length;i++)for(let j=i+1;j<assignments.length;j++){
      const a=assignments[i],b=assignments[j];if(a.empleadoId!==b.empleadoId||a.estado!=="asignado"||b.estado!=="asignado")continue;
      for(const ta of a.tramos||[])for(const tb of b.tramos||[]){const x=localInterval(ta),y=localInterval(tb);if(x&&y&&x.start<y.end&&y.start<x.end)out.push({severidad:"rojo",empleadoId:a.empleadoId,fecha:b.fecha,texto:`Solapamiento con el turno del ${displayDate(a.fecha,{weekday:"long",day:"2-digit",month:"2-digit"})}.`});}
    }
    // Fase 2: la jornada del contrato la calcula el servidor (validacion.horas); aquí solo se
    // avisa al momento de los solapes de lo que aún no se ha guardado.
    return [...new Map(out.map(x=>[`${x.severidad}|${x.empleadoId}|${x.fecha||""}|${x.texto}`,x])).values()];
  }
  function assignmentText(a){if(!a)return "";if(a.estado!=="asignado")return ({libre:"Libre",vacaciones:"Vacaciones",ausencia:"Ausencia",baja:"Baja",formacion:"Formación"})[a.estado]||a.estado;return (a.tramos||[]).map((t)=>`${String(t.inicioLocal||"").slice(11,16)}–${String(t.finLocal||"").slice(11,16)}`).join(" · ");}
  function weeklyView(){
    const dates=Array.from({length:7},(_,i)=>addIsoDays(state.weekStart,i));
    const rows=(state.team||[]).map((e)=>{const items=dates.map((d)=>{const a=assignmentFor(e.id,d);const cls=!a?"cell-empty":a.estado==="libre"?"cell-off":a.estado==="vacaciones"?"cell-holiday":"cell-shift";const ab=absenceFor(e,d),pend=pendingRequestFor(e,d);return `<td${ab?` data-ausencia="${escapeHtml(ab.estadoCelda||"ausencia")}"`:""}><button type="button" class="rota-cell ${cls}" data-action="edit-cell" data-employee="${escapeHtml(e.id)}" data-date="${d}" ${weekReadOnly()||a?.bloqueado?"disabled":""}>${a?`<strong>${escapeHtml(assignmentText(a))}</strong><small>${escapeHtml(a.bloqueado?"Bloqueado":a.estado==="asignado"?(e.puesto||"Turno"):" ")}</small>`:`<span aria-hidden="true">＋</span><small>Añadir</small>`}</button>${ab?`<span class="absence-tag">${escapeHtml(absenceCellLabels[ab.estadoCelda]||"Ausencia")} en Personal</span>`:""}${pend?`<span class="absence-tag pending">Solicitud pendiente</span>`:""}${a?.bloqueado&&!weekReadOnly()?`<button class="button" type="button" data-action="unlock-cell" data-employee="${escapeHtml(e.id)}" data-date="${d}">Desbloquear</button>`:""}</td>`;}).join("");const hours=(state.cuadrante?.asignaciones||[]).filter((a)=>a.empleadoId===e.id).flatMap((a)=>a.tramos||[]).reduce((sum,t)=>sum+(t.minutosEfectivos==null?wallMinutes(t):Number(t.minutosEfectivos)),0)/60;return `<tr><th class="employee-cell"><strong>${escapeHtml(e.nombre||"—")}</strong><small>${escapeHtml(e.puesto||"Puesto pendiente")}</small><small>${hours.toFixed(2).replace(".",",")} h ${state.cuadrante?.validacion?"calculadas":"provisionales"}</small></th>${items}</tr>`;}).join("");
    const conflictList=[...(state.cuadrante?.validacion?.conflictos||[]),...(state.weekDirty||!state.cuadrante?.validacion?draftDiagnostics():[])];
    const coverage=state.cuadrante?.validacion?.cobertura||[];
    const coverageHtml=state.cuadrante?.validacion?.coberturaConfigurada?`<section class="section coverage-summary"><h3>Cobertura comprobada al guardar</h3>${coverage.length?`${coverageMapHtml(coverage)}${alternativesHintHtml()}<div class="tablewrap"><table data-tabla-cobertura><thead><tr><th>Fecha</th><th>Puesto</th><th>Tipo</th><th>Franja</th><th>Necesarios</th><th>Asignados</th><th>Resultado</th><th>Minutos-persona sin cubrir</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>${coverage.map((c,ci)=>`<tr><td>${escapeHtml(displayDate(c.fecha,{weekday:"short",day:"2-digit",month:"2-digit"}))}</td><td>${escapeHtml(c.puesto||"Todos")}</td><td>${escapeHtml(needOriginText(c))}</td><td>${escapeHtml(c.desde)}–${escapeHtml(c.hasta)}</td><td>${Number(c.minimo)}${c.maximo==null?"":`–${Number(c.maximo)}`}</td><td>${Number(c.asignados)}</td><td><span class="coverage-state ${c.estado==="correcto"?"good":c.estado==="falta"?"bad":"warn"}">${c.estado==="correcto"?"Correcto":c.estado==="falta"?`Faltan ${Number(c.falta)}`:c.estado==="falta_potencial"?`Falta potencial ${Number(c.falta)}`:`Sobran ${Number(c.exceso)}`}</span></td><td>${Number(c.minutosSinCubrir||0)}</td><td>${c.estado==="falta"?`<button class="button" type="button" data-action="find-alternatives" data-index="${ci}" ${alternativesBlocked()?"disabled":""}>Ver alternativas</button>`:""}</td></tr>`).join("")}</tbody></table></div>`:`<div class="notice info">No hay franjas de cobertura configuradas para esta semana.</div>`}${state.cuadrante?.validacion?.pausasSinPosicion?`<div class="notice warn">Hay pausas cuya posición no está configurada. Se excluyeron de la cobertura; cualquier déficit marcado como potencial necesita revisión.</div>`:""}<p class="hint">El cálculo divide cada franja en los cambios exactos de turno y usa el intervalo configurado para presentar los resultados. Tras editar, vuelve a guardar para actualizar esta comprobación.</p></section>`:`<section class="section coverage-summary"><h3>Cobertura</h3><div class="notice warn">Todavía no hay una comprobación guardada. Configura las franjas en el asistente y guarda el borrador.</div></section>`;
    const editorHtml=(state.editor?renderEditor():"")+(state.rejectEditor?renderRejectDialog():"")+(state.alternatives?renderAlternativesDialog():"");
    const apiConfigured=!!window.__CUADRA_PRO_API_URL;
    const absenceCells=weekAbsenceCells();
    const unreadable=(state.team||[]).filter((e)=>e.ausenciasLegibles===false).map((e)=>e.nombre||"Persona sin nombre");
    const absenceBar=absenceCells.length&&!state.weekLoading?`<div class="toolbar absence-bar"><div class="toolbarleft">${absenceCells.length} ${absenceCells.length===1?"día":"días"} de esta semana con ausencia registrada en Personal.</div><div class="buttons"><button class="button" type="button" data-action="apply-absences" ${weekReadOnly()||state.weekSaving?"disabled":""}>Pasar las ausencias de Personal al borrador</button></div></div>`:"";
    const unreadableHtml=unreadable.length?`<div class="notice warn">No se pueden leer las ausencias de Personal de ${escapeHtml(joinList(unreadable))}. Revísalas en Personal: mientras tanto no se comprueban esos días.</div>`:"";
    const proposalHtml=state.proposal?`<section class="section"><h3>Propuesta CP-SAT · ${escapeHtml(state.proposal.solverStatus||"Sin estado")}</h3><p>Periodo ${escapeHtml(displayDate(state.proposal.periodo?.fechaInicio||state.weekStart))} — ${escapeHtml(displayDate(state.proposal.periodo?.fechaFin||addIsoDays(state.weekStart,6)))}</p><div class="notice warn">Propuesta guardada en servidor para aceptación. Al aceptarla, el servidor la comprueba como cualquier borrador y no se publica automáticamente. Los días con ausencia registrada en Personal no reciben turno. Los descansos aún no se comprueban.</div>${state.proposal.diagnostics?.length?`<ul>${state.proposal.diagnostics.map(d=>`<li>${escapeHtml(d.texto||d.code)}</li>`).join("")}</ul>`:""}${state.proposal.propuestas?.length?`<div class="tablewrap"><table><thead><tr><th>Trabajador</th><th>Fecha</th><th>Turno propuesto</th></tr></thead><tbody>${state.proposal.propuestas.map(c=>`<tr><td>${escapeHtml((state.team||[]).find(e=>e.id===c.employeeId)?.nombre||c.employeeId)}</td><td>${escapeHtml(displayDate(c.date,{weekday:"short",day:"2-digit",month:"2-digit"}))}</td><td>${escapeHtml(c.templateId)} · ${c.segments.map(s=>escapeHtml(proposalSegmentLabel(s,c.date))).join(" · ")}</td></tr>`).join("")}</tbody></table></div><div class="buttons section"><button class="button primary" type="button" data-action="accept-proposal" ${!state.proposal.proposalId||state.proposalAccepting||weekReadOnly()?"disabled":""}>${state.proposalAccepting?"Guardando borrador…":"Aceptar y guardar borrador"}</button><button class="button" type="button" data-action="load-proposal" ${weekReadOnly()?"disabled":""}>Copiar para revisar antes de guardar</button></div>`:`<div class="empty">La API no devolvió asignaciones para esta propuesta.</div>`}<p class="hint">Estado de aplicación: ${escapeHtml(state.proposal.applicationStatus||"desconocido")} · Guardada en servidor: ${state.proposal.persistida?"sí":"no"}.</p></section>`:"";
    return `<section class="panel rota-panel"><div class="panelhead"><div><h2>Cuadrante semanal</h2><p>Asigna jornadas por trabajador y día. Los cambios se guardan como borrador versionado y el servidor lo comprueba cada vez que guardas.</p></div><span class="badge">${currentIsPublished()?"Publicada":"Borrador"} v${Number(state.cuadrante?.revision||0)}</span></div>
      <div class="weekbar"><div class="buttons"><button class="button" data-action="week-prev" type="button" ${state.weekSaving?"disabled":""}>← Semana anterior</button><button class="button" data-action="week-now" type="button" ${state.weekSaving?"disabled":""}>Esta semana</button><button class="button" data-action="week-next" type="button" ${state.weekSaving?"disabled":""}>Siguiente semana →</button></div><strong>${escapeHtml(displayDate(dates[0]))} — ${escapeHtml(displayDate(dates[6]))}</strong><div class="buttons"><button class="button" data-action="generate-proposal" type="button" ${state.proposalLoading||!apiConfigured||state.weekLoading?"disabled":""}>${state.proposalLoading?"Calculando…":"Generar propuesta CP-SAT"}</button><button class="button" data-action="generate-empty-proposal" type="button" ${state.proposalLoading||!apiConfigured||state.weekLoading?"disabled":""}>Regenerar solo celdas vacías</button><button class="button primary" data-action="save-week" type="button" ${state.weekLoading||state.weekSaving||weekReadOnly()?"disabled":""}>${state.weekSaving?"Guardando…":"Guardar borrador"}</button></div></div>
      ${!apiConfigured?`<div class="notice info">El servicio CP-SAT todavía no está conectado en este entorno. Al desplegar la API, configura window.__CUADRA_PRO_API_URL para habilitar la propuesta automática.</div>`:""}${proposalHtml}
      ${state.weekLoading?`<div class="empty">Cargando cuadrante…</div>`:state.team?.length?`<div class="rota-scroll"><table class="rota-table"><thead><tr><th class="employee-cell">Equipo</th>${dates.map((d)=>`<th>${escapeHtml(displayDate(d))}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`:`<div class="empty">No hay trabajadores activos disponibles para esta semana. Comprueba la adscripción al local y las asignaciones entre locales.</div>`}
      ${absenceBar}${unreadableHtml}
      ${validationBarHtml()}${publishStatusHtml()}
      ${state.cuadrante?.configRevision&&state.cuadrante.configRevision!==state.revision?`<div class="notice warn">La configuración del local cambió después de esta versión. Vuelve a guardar el borrador para recalcular su cobertura.</div>`:""}
      ${state.cuadrante?.disponibilidadDesactualizada?`<div class="notice warn">Las disponibilidades del equipo cambiaron después de esta versión. Vuelve a guardar el borrador para recalcular los conflictos.</div>`:""}
      ${state.cuadrante?.validacion?.cualificacionPendiente?`<div class="notice info">Falta indicar los puestos que puede cubrir alguna persona, o la lista de puestos del local. Se indican en Configuración → Puestos y cobertura. Mientras falten, no se comprueba su cualificación.</div>`:""}
      ${warningGroupsHtml(conflictList)}
      ${hoursTableHtml(state.cuadrante?.validacion)}
      ${absenceRequestsHtml(apiConfigured)}
      ${state.weekDirty&&!state.cuadrante?.validacion?`<div class="notice info">Guarda el borrador para buscar alternativas: hay cambios sin guardar y la cobertura se recalcula al guardar.</div>`:""}${coverageHtml}
      <div class="toolbar"><div class="toolbarleft">${state.cuadrante?.revision?`Última revisión guardada: ${state.cuadrante.revision}`:"Sin borrador guardado todavía"}</div><div class="buttons"><button class="button" type="button" data-view="setup">Volver a configuración</button></div></div></section>${editorHtml}`;
  }
  function renderEditor(){
    const ed=state.editor;const roles=state.config.puestos||[];
    return `<div class="editor-backdrop" role="presentation"><section class="editor-dialog" role="dialog" aria-modal="true" aria-labelledby="editor-title"><div class="panelhead"><div><h2 id="editor-title">Turno · ${escapeHtml(displayDate(ed.fecha,{weekday:"long",day:"2-digit",month:"long"}))}</h2><p>${escapeHtml(ed.nombre||"")}</p></div><button class="button" data-action="close-editor" type="button">Cerrar</button></div>${(()=>{const ab=absenceFor((state.team||[]).find((x)=>x.id===ed.empleadoId),ed.fecha);return ab?`<div class="notice warn">Personal tiene registrada una ausencia este día (${escapeHtml(absenceCellLabels[ab.estadoCelda]||"Ausencia")}). Un turno de trabajo aquí impide publicar.</div>`:"";})()}<div class="field"><label>Tipo de asignación</label><select data-editor="estado"><option value="asignado" ${ed.estado==="asignado"?"selected":""}>Turno de trabajo</option><option value="libre" ${ed.estado==="libre"?"selected":""}>Libre</option><option value="vacaciones" ${ed.estado==="vacaciones"?"selected":""}>Vacaciones</option><option value="ausencia" ${ed.estado==="ausencia"?"selected":""}>Ausencia</option><option value="baja" ${ed.estado==="baja"?"selected":""}>Baja</option><option value="formacion" ${ed.estado==="formacion"?"selected":""}>Formación</option></select></div>${ed.estado==="asignado"?`<div class="segment-list">${ed.tramos.map((t,i)=>`<div class="segment-row"><div class="field"><label>Entrada · tramo ${i+1}</label><input type="time" data-segment="inicio" data-index="${i}" value="${escapeHtml(t.horaInicio||String(t.inicioLocal||"").slice(11,16))}"></div><div class="field"><label>Salida</label><input type="time" data-segment="fin" data-index="${i}" value="${escapeHtml(t.horaFin||String(t.finLocal||"").slice(11,16))}"></div><div class="field"><label>Puesto</label><select data-segment="puestoId" data-index="${i}"><option value="">Sin asignar</option>${roles.map((p)=>`<option value="${escapeHtml(p)}" ${t.puestoId===p?"selected":""}>${escapeHtml(p)}</option>`).join("")}</select></div><div class="buttons"><button class="button" type="button" data-action="find-substitute-segment" data-index="${i}" ${substituteBlocked(t)?"disabled":""}>Buscar sustituto</button><button class="button danger" type="button" data-action="delete-segment" data-index="${i}">Quitar tramo</button></div></div>`).join("")}</div><button class="button" type="button" data-action="add-segment">Añadir tramo (jornada partida)</button><div class="hint">Los tramos permiten turnos partidos y salidas al día siguiente. El cómputo de pausas y descansos se validará en el siguiente paso.</div>`:""}<div class="field" style="margin-top:14px"><label>Comentario visible en planificación</label><input data-editor="comentario" maxlength="500" value="${escapeHtml(ed.comentario||"")}"></div><label class="field"><input type="checkbox" data-editor="bloqueado" ${ed.bloqueado?"checked":""}> Bloquear esta celda</label><div class="toolbar"><div></div><div class="buttons"><button class="button danger" type="button" data-action="remove-cell">Quitar asignación</button><button class="button primary" type="button" data-action="apply-cell">Aplicar al borrador</button></div></div></section></div>`;
  }

  // Fase 3: ausencias de Personal y solicitudes de ausencia.
  const absenceCellLabels={vacaciones:"Vacaciones",baja:"Baja",ausencia:"Ausencia"};
  const requestStateLabels={pendiente:"Pendiente",aprobada:"Aprobada",rechazada:"Rechazada",retirada:"Retirada"};
  const isoDay=(v)=>String(v||"").slice(0,10);
  function rangeText(a,b){const x=isoDay(a),y=isoDay(b);return x===y?shortDate(x):`${shortDate(x)} – ${shortDate(y)}`;}
  function daysText(n){const d=Number(n)||0;return `${d} ${d===1?"día":"días"}`;}
  function absenceFor(employee,date){return (employee?.ausencias||[]).find((a)=>isoDay(a.fechaInicio)<=date&&isoDay(a.fechaFin)>=date)||null;}
  function pendingRequestFor(employee,date){return (employee?.solicitudesAusencia||[]).find((s)=>s.estado==="pendiente"&&isoDay(s.fechaInicio)<=date&&isoDay(s.fechaFin)>=date)||null;}
  function weekAbsenceCells(){const dates=Array.from({length:7},(_,i)=>addIsoDays(state.weekStart,i));return (state.team||[]).flatMap((e)=>dates.map((d)=>({employee:e,date:d,absence:absenceFor(e,d)})).filter((x)=>x.absence));}
  function applyAbsencesToDraft(){
    if(!state.cuadrante||weekReadOnly())return showNotice("warn","Este cuadrante es de consulta y no se puede cambiar desde esta vista.");
    const assignments=state.cuadrante.asignaciones||[];let moved=0,kept=0;
    for(const {employee,date,absence} of weekAbsenceCells()){
      const current=assignments.find((a)=>a.empleadoId===employee.id&&a.fecha===date);
      const target=absenceCellLabels[absence.estadoCelda]?absence.estadoCelda:"ausencia";
      if(current&&(current.bloqueado||current.estado==="asignado"||current.estado==="formacion")){kept++;continue;}
      if(current&&current.estado!=="libre")continue;
      const next={empleadoId:employee.id,fecha:date,estado:target,comentario:current?.comentario||"",plantillaId:null,bloqueado:false,tramos:[]};
      if(current)assignments[assignments.indexOf(current)]=next;else assignments.push(next);
      moved++;
    }
    if(!moved&&!kept)return showNotice("info","No hay días vacíos o libres con ausencia registrada que pasar al borrador.");
    if(moved){state.cuadrante={...state.cuadrante,asignaciones:assignments,validacion:null};state.weekDirty=true;invalidateProposal();}
    const parts=[moved?`${moved} ${moved===1?"día pasado":"días pasados"} al borrador.`:"No había días vacíos o libres que pasar."];
    if(kept)parts.push(`${kept} ${kept===1?"día tiene turno y no se ha cambiado":"días tienen turno y no se han cambiado"}: revísalos en «Impiden publicar».`);
    if(moved)parts.push("Guarda el borrador para confirmarlo.");
    state.notice={kind:kept?"warn":"info",message:parts.join(" ")};render();
  }
  function absenceRequestsError(message){return /function .* does not exist|schema cache|cp_leer_solicitudes_ausencia/i.test(message||"")?"Las solicitudes de ausencia estarán disponibles cuando se active la fase 3 de CUADRA PRO en la base de datos.":/local_no_autorizado/i.test(message||"")?"No tienes acceso a las ausencias del personal de este local. Las gestiona quien tiene permiso en Personal.":"No se han podido leer las solicitudes de ausencia. Vuelve a cargar la semana.";}
  async function loadAbsenceRequests(client){
    const requestWeek=state.weekStart,seq=++state.absenceRequestSeq;state.absenceRequestsLoading=true;
    let result;
    try{result=await client.rpc("cp_leer_solicitudes_ausencia",{p_empresa_id:empresaId,p_local_id:localId,p_fecha_inicio:requestWeek,p_fecha_fin:addIsoDays(requestWeek,6)});}
    catch{result={error:{message:"conexion"}};}
    if(seq!==state.absenceRequestSeq||requestWeek!==state.weekStart)return;
    state.absenceRequestsLoading=false;
    if(result.error){state.absenceRequests=null;state.absenceRequestsError=absenceRequestsError(result.error.message);}
    else{state.absenceRequests=Array.isArray(result.data?.solicitudes)?result.data.solicitudes:[];state.absenceRequestsError=null;}
  }
  // Tras aprobar o rechazar: vuelve a leer el equipo (ausencias) y las solicitudes, sin tocar el borrador.
  async function refreshAbsences(){
    const client=getClient();if(!client?.rpc)return;
    const start=state.weekStart;
    const teamResult=await client.rpc("cp_leer_equipo_planificacion",{p_empresa_id:empresaId,p_local_id:localId,p_fecha_inicio:start,p_fecha_fin:addIsoDays(start,6)});
    if(start===state.weekStart&&!teamResult.error&&Array.isArray(teamResult.data?.empleados))state.team=teamResult.data.empleados;
    await loadAbsenceRequests(client);
  }
  async function resolveRequest(id,decision,motivo=null){
    const request=(state.absenceRequests||[]).find((s)=>s.id===id);if(!request||state.resolvingRequest)return;
    const client=getClient();if(!client?.rpc)return showNotice("error","La sesión de La Suite ya no está disponible.");
    state.resolvingRequest=id;state.notice=null;render();
    let result;
    try{result=await client.rpc("cp_resolver_solicitud_ausencia",{p_solicitud_id:id,p_decision:decision,p_motivo:motivo||null,p_revision_esperada:Number(request.revision||0)});}
    catch{state.resolvingRequest=null;state.notice={kind:"error",message:"La conexión se cortó y no se ha podido confirmar la respuesta. Puedes repetirla: si ya llegó, no se aplicará dos veces."};render();return;}
    state.resolvingRequest=null;
    if(result.error){
      const m=result.error.message||"";
      const reread=/revision_desactualizada|no_pendiente|no_encontrada/i.test(m);
      const message=/revision_desactualizada/i.test(m)?"Otra persona cambió esta solicitud. Se ha vuelto a leer.":/no_pendiente|no_encontrada/i.test(m)?"Esta solicitud ya no está pendiente. Se ha vuelto a leer.":/no_autorizada/i.test(m)?"No tienes permiso para resolver esta solicitud. La resuelve quien gestiona Personal en el local de esa persona.":/motivo_requerido/i.test(m)?"Escribe el motivo del rechazo.":/motivo_largo/i.test(m)?"El motivo no puede pasar de 300 caracteres.":decision==="aprobar"?"Personal no ha podido registrar la ausencia. Revisa si la persona ya tiene otra ausencia en esas fechas.":"No se ha podido rechazar la solicitud. Inténtalo otra vez.";
      if(state.rejectEditor&&!reread){state.rejectEditor.error=message;render();return;}
      state.rejectEditor=null;if(reread)await refreshAbsences();
      state.notice={kind:"error",message};render();return;
    }
    state.rejectEditor=null;await refreshAbsences();
    const turns=(request.turnosAfectados||[]).length;
    state.notice=decision==="aprobar"?{kind:turns?"warn":"ok",message:`Solicitud aprobada y registrada en Personal.${turns?` Tiene ${turns} ${turns===1?"turno":"turnos"} en el cuadrante esos días: cámbialos o busca sustituto.`:""}`}:{kind:"ok",message:"Solicitud rechazada. La persona verá el motivo en «Mi cuadrante»."};
    render();
  }
  function openReject(id){const request=(state.absenceRequests||[]).find((s)=>s.id===id);if(!request)return;state.rejectEditor={id,nombre:request.empleadoNombre||"",motivo:"",error:""};render();root.querySelector("textarea[data-reject-reason]")?.focus();}
  function confirmReject(){
    const ed=state.rejectEditor;if(!ed)return;
    ed.motivo=String(root.querySelector("textarea[data-reject-reason]")?.value||"");
    const reason=ed.motivo.trim();
    if(!reason){ed.error="Escribe el motivo del rechazo.";render();return;}
    if(reason.length>300){ed.error="El motivo no puede pasar de 300 caracteres.";render();return;}
    ed.error="";resolveRequest(ed.id,"rechazar",reason);
  }
  function renderRejectDialog(){
    const ed=state.rejectEditor;
    return `<div class="editor-backdrop" role="presentation"><section class="editor-dialog" role="dialog" aria-modal="true" aria-labelledby="reject-title"><div class="panelhead"><div><h2 id="reject-title">Rechazar la solicitud · ${escapeHtml(ed.nombre)}</h2><p>La persona verá este motivo en «Mi cuadrante».</p></div><button class="button" type="button" data-action="close-reject">Cerrar</button></div><div class="field"><label for="reject-reason">Motivo del rechazo</label><textarea id="reject-reason" data-reject-reason maxlength="300" aria-describedby="reject-hint">${escapeHtml(ed.motivo)}</textarea><div class="hint" id="reject-hint">Hasta 300 caracteres. No escribas datos de salud.</div></div>${ed.error?`<div class="notice error" role="alert">${escapeHtml(ed.error)}</div>`:""}<div class="toolbar"><div></div><div class="buttons"><button class="button" type="button" data-action="close-reject">Cancelar</button><button class="button danger" type="button" data-action="confirm-reject" ${state.resolvingRequest?"disabled":""}>${state.resolvingRequest?"Rechazando…":"Rechazar solicitud"}</button></div></div></section></div>`;
  }
  function findSubstitute(id){
    const request=(state.absenceRequests||[]).find((s)=>s.id===id);if(!request)return;
    const weekEnd=addIsoDays(state.weekStart,6);
    const desde=isoDay(request.fechaInicio)>state.weekStart?isoDay(request.fechaInicio):state.weekStart;
    const hasta=isoDay(request.fechaFin)<weekEnd?isoDay(request.fechaFin):weekEnd;
    if(desde>hasta)return showNotice("info","Esa ausencia no toca esta semana.");
    generateProposal({scope:{desde,hasta}});
  }
  function requestCardHtml(s,apiConfigured){
    const weekEnd=addIsoDays(state.weekStart,6);
    const turns=s.turnosAfectados||[],turnsInWeek=turns.filter((t)=>isoDay(t.fecha)>=state.weekStart&&isoDay(t.fecha)<=weekEnd);
    const matches=s.coincidencias||[];
    const actions=s.estado==="pendiente"?(s.puedeResolver?`<div class="buttons"><button class="button primary" type="button" data-action="approve-request" data-request="${escapeHtml(s.id)}" ${state.resolvingRequest?"disabled":""}>${state.resolvingRequest===s.id&&!state.rejectEditor?"Aprobando…":"Aprobar"}</button><button class="button" type="button" data-action="reject-request" data-request="${escapeHtml(s.id)}" ${state.resolvingRequest?"disabled":""}>Rechazar</button></div>`:`<p class="hint">No puedes resolverla: la resuelve quien gestiona Personal en el local de esta persona.</p>`):s.estado==="aprobada"&&apiConfigured&&turnsInWeek.length&&!weekReadOnly()?`<div class="buttons"><button class="button" type="button" data-action="find-substitute" data-request="${escapeHtml(s.id)}" ${state.proposalLoading?"disabled":""}>Buscar sustituto para esos días</button></div>`:"";
    return `<article class="request-card" data-solicitud="${escapeHtml(s.id)}"><div class="request-head"><strong>${escapeHtml(s.empleadoNombre||"Persona sin nombre")}</strong><span class="status-pill ${escapeHtml(s.estado)}">${escapeHtml(requestStateLabels[s.estado]||s.estado)}</span></div><p>${escapeHtml(s.tipo||"Ausencia")} · ${escapeHtml(rangeText(s.fechaInicio,s.fechaFin))} · ${escapeHtml(daysText(s.dias))}</p>${s.nota?`<p>Nota: ${escapeHtml(s.nota)}</p>`:""}${s.estado==="rechazada"&&s.motivoRespuesta?`<p>Motivo del rechazo: ${escapeHtml(s.motivoRespuesta)}</p>`:""}${matches.length?`<p>Coincide con: ${escapeHtml(joinList(matches.map((c)=>`${c.empleadoNombre||"otra persona"} (${c.origen==="registrada"?"ausencia registrada":"solicitud pendiente"}, ${rangeText(c.fechaInicio,c.fechaFin)})`)))}</p>`:""}${turns.length?`<p>${turns.length} ${turns.length===1?"turno":"turnos"} en el cuadrante: ${escapeHtml(joinList(turns.map((t)=>`${shortDate(t.fecha)} (${t.estadoCuadrante==="publicado"?"publicado":"borrador"})`)))}</p>`:""}${actions}</article>`;
  }
  function absenceRequestsHtml(apiConfigured){
    const list=state.absenceRequests||[];
    const body=state.absenceRequestsError?`<div class="notice info">${escapeHtml(state.absenceRequestsError)}</div>`:state.absenceRequestsLoading&&!state.absenceRequests?`<div class="empty">Leyendo las solicitudes…</div>`:list.length?`<div class="request-list">${list.map((s)=>requestCardHtml(s,apiConfigured)).join("")}</div>`:`<div class="empty">No hay solicitudes pendientes ni respondidas para esta semana.</div>`;
    return `<section class="section absence-requests" data-panel-solicitudes><h3>Solicitudes de ausencia</h3><p>Salen todas las pendientes del equipo y las respondidas que tocan esta semana. Aprobar registra la ausencia en Personal y no cambia el borrador.</p>${body}</section>`;
  }

  // «Mi cuadrante»: pedir vacaciones u otra ausencia y seguir las solicitudes propias.
  const ownRequestsError=(m)=>/function .* does not exist|schema cache|cp_leer_mis_solicitudes_ausencia/i.test(m||"")?"Las solicitudes de ausencia estarán disponibles cuando se active la fase 3 de CUADRA PRO.":/trabajador_no_vinculado/i.test(m||"")?"Tu usuario no está vinculado a una ficha de Personal. Pide a tu encargado que lo vincule para poder pedir vacaciones o ausencias.":/sesion_no_autorizada/i.test(m||"")?"Inicia sesión en La Suite para pedir vacaciones o ausencias.":"No se han podido leer tus solicitudes. Inténtalo otra vez más tarde.";
  async function loadOwnRequests(){
    let client=getClient();for(let i=0;!client?.rpc&&i<30;i++){await new Promise((resolve)=>setTimeout(resolve,200));client=getClient();}
    if(!client?.rpc){state.ownRequestsError="No se encontró la sesión de La Suite.";render();return;}
    const seq=++state.ownRequestsSeq;state.ownRequestsLoading=true;render();
    let result;try{result=await client.rpc("cp_leer_mis_solicitudes_ausencia",{});}catch{result={error:{message:"conexion"}};}
    if(seq!==state.ownRequestsSeq)return;
    state.ownRequestsLoading=false;
    if(result.error){state.ownRequests=null;state.ownRequestsError=ownRequestsError(result.error.message);}
    else{state.ownRequests=result.data||{};state.ownRequestsError=null;}
    render();
  }
  function collectOwnForm(){const f=state.ownRequestForm;root.querySelectorAll("[data-request-field]").forEach((el)=>{f[el.dataset.requestField]=el.value;});}
  async function sendOwnRequest(){
    if(state.ownRequestSending)return;collectOwnForm();
    const f=state.ownRequestForm,hoy=isoDay(state.ownRequests?.hoy),nota=String(f.nota||"").trim();
    const fail=(message)=>{state.ownRequestNotice={kind:"warn",message};render();};
    if(!f.fechaInicio||!f.fechaFin)return fail("Indica la fecha de inicio y la de fin.");
    if(f.fechaFin<f.fechaInicio)return fail("La fecha de fin no puede ser anterior a la de inicio.");
    if(hoy&&f.fechaInicio<hoy)return fail("No se pueden pedir días que ya han pasado.");
    if((new Date(`${f.fechaFin}T12:00:00`)-new Date(`${f.fechaInicio}T12:00:00`))/86400000>60)return fail("Se pueden pedir como mucho 61 días seguidos. Divide la petición en varias.");
    if(nota.length>300)return fail("La nota no puede pasar de 300 caracteres.");
    if(!["Vacaciones","Otro"].includes(f.tipo))return fail("Elige Vacaciones u Otro.");
    const signature=[f.tipo,f.fechaInicio,f.fechaFin,nota].join("|");
    if(!state.ownRequestOp||state.ownRequestOp.signature!==signature){if(!globalThis.crypto?.randomUUID)return fail("Este navegador no permite enviar la solicitud de forma segura.");state.ownRequestOp={id:crypto.randomUUID(),signature};}
    const client=getClient();if(!client?.rpc)return fail("La sesión de La Suite ya no está disponible.");
    state.ownRequestSending=true;state.ownRequestNotice=null;render();
    let result;
    try{result=await client.rpc("cp_solicitar_ausencia",{p_tipo:f.tipo,p_fecha_inicio:f.fechaInicio,p_fecha_fin:f.fechaFin,p_nota:nota||null,p_operation_id:state.ownRequestOp.id});}
    catch{state.ownRequestSending=false;state.ownRequestNotice={kind:"error",message:"No se ha podido confirmar el envío por la conexión. Vuelve a pulsar «Enviar solicitud»: no se duplicará."};render();return;}
    state.ownRequestSending=false;state.ownRequestOp=null;
    if(result.error){const m=result.error.message||"";state.ownRequestNotice={kind:"error",message:/solicitud_solapada/i.test(m)?"Ya tienes una solicitud pendiente o aprobada en esas fechas. Retírala o cambia las fechas.":/ya_registrada/i.test(m)?"Esos días ya tienen una ausencia registrada en Personal.":/fecha_pasada/i.test(m)?"No se pueden pedir días que ya han pasado.":/fechas_invalidas/i.test(m)?"Revisa las fechas: como mucho 61 días seguidos y la de fin no antes que la de inicio.":/nota_larga/i.test(m)?"La nota no puede pasar de 300 caracteres.":/tipo_invalido/i.test(m)?"Elige Vacaciones u Otro.":/trabajador_no_vinculado|sesion_no_autorizada/i.test(m)?ownRequestsError(m):"No se ha podido enviar la solicitud. Inténtalo otra vez."};render();return;}
    state.ownRequestForm={tipo:"Vacaciones",fechaInicio:"",fechaFin:"",nota:""};
    state.ownRequestNotice={kind:"ok",message:"Solicitud enviada. Tu encargado la verá para aprobarla o rechazarla."};
    await loadOwnRequests();
  }
  async function withdrawOwnRequest(id){
    const request=(state.ownRequests?.solicitudes||[]).find((s)=>s.id===id);if(!request||state.ownWithdrawing)return;
    const client=getClient();if(!client?.rpc)return;
    state.ownWithdrawing=id;state.ownRequestNotice=null;render();
    let result;try{result=await client.rpc("cp_retirar_solicitud_ausencia",{p_solicitud_id:id,p_revision_esperada:Number(request.revision||0)});}catch{result={error:{message:"conexion"}};}
    state.ownWithdrawing=null;
    if(result.error){const m=result.error.message||"";state.ownRequestNotice={kind:"error",message:/revision_desactualizada|no_pendiente|no_encontrada/i.test(m)?"Esta solicitud ya cambió (quizá ya se ha respondido). Se ha vuelto a leer.":m==="conexion"?"La conexión se cortó. Vuelve a leer tus solicitudes antes de repetirlo.":"No se ha podido retirar la solicitud. Inténtalo otra vez."};await loadOwnRequests();return;}
    state.ownRequestNotice={kind:"ok",message:"Solicitud retirada."};await loadOwnRequests();
  }
  function ownRequestsHtml(){
    const notice=state.ownRequestNotice?`<div class="notice ${escapeHtml(state.ownRequestNotice.kind)}" role="status">${escapeHtml(state.ownRequestNotice.message)}</div>`:"";
    if(state.ownRequestsError)return `<section class="panel section own-requests"><h2>Vacaciones y ausencias</h2>${notice}<div class="notice info">${escapeHtml(state.ownRequestsError)}</div></section>`;
    if(!state.ownRequests)return `<section class="panel section own-requests"><h2>Vacaciones y ausencias</h2><div class="empty">Leyendo tus solicitudes…</div></section>`;
    const data=state.ownRequests,hoy=isoDay(data.hoy),f=state.ownRequestForm;
    const requests=data.solicitudes||[],absences=(data.ausencias||[]).filter((a)=>!hoy||isoDay(a.fechaFin)>=hoy);
    const form=`<form class="request-form" data-form-solicitud novalidate onsubmit="return false"><h3>Pedir vacaciones o una ausencia</h3><div class="grid"><div class="field"><label for="req-tipo">Tipo</label><select id="req-tipo" data-request-field="tipo"><option value="Vacaciones" ${f.tipo==="Vacaciones"?"selected":""}>Vacaciones</option><option value="Otro" ${f.tipo==="Otro"?"selected":""}>Otro</option></select></div><div class="field"><label for="req-inicio">Desde</label><input id="req-inicio" type="date" data-request-field="fechaInicio" min="${escapeHtml(hoy)}" value="${escapeHtml(f.fechaInicio)}"></div><div class="field"><label for="req-fin">Hasta (incluido)</label><input id="req-fin" type="date" data-request-field="fechaFin" min="${escapeHtml(hoy)}" value="${escapeHtml(f.fechaFin)}"></div></div><div class="field"><label for="req-nota">Nota para tu encargado (opcional)</label><textarea id="req-nota" data-request-field="nota" maxlength="300" aria-describedby="req-nota-hint">${escapeHtml(f.nota)}</textarea><div class="hint" id="req-nota-hint">Hasta 300 caracteres. No escribas datos de salud: una baja médica se entrega por el cauce habitual.</div></div><div class="toolbar"><div class="toolbarleft">Como mucho 61 días seguidos. La solicitud no cambia tu cuadrante hasta que se apruebe.</div><div class="buttons"><button class="button primary" type="button" data-action="send-request" ${state.ownRequestSending?"disabled":""}>${state.ownRequestSending?"Enviando…":"Enviar solicitud"}</button></div></div></form>`;
    const list=`<section class="section" data-mis-solicitudes><h3>Mis solicitudes</h3>${requests.length?`<div class="request-list">${requests.map((s)=>`<article class="request-card" data-solicitud="${escapeHtml(s.id)}"><div class="request-head"><strong>${escapeHtml(s.tipo||"Ausencia")} · ${escapeHtml(rangeText(s.fechaInicio,s.fechaFin))}</strong><span class="status-pill ${escapeHtml(s.estado)}">${escapeHtml(requestStateLabels[s.estado]||s.estado)}</span></div><p>${escapeHtml(daysText(s.dias))}${s.nota?` · Nota: ${escapeHtml(s.nota)}`:""}</p>${s.motivoRespuesta&&s.estado==="rechazada"?`<p>Motivo: ${escapeHtml(s.motivoRespuesta)}</p>`:""}${s.estado==="pendiente"?`<div class="buttons"><button class="button" type="button" data-action="withdraw-request" data-request="${escapeHtml(s.id)}" ${state.ownWithdrawing?"disabled":""}>${state.ownWithdrawing===s.id?"Retirando…":"Retirar"}</button></div>`:""}</article>`).join("")}</div>`:`<div class="empty">Todavía no has pedido vacaciones ni ausencias.</div>`}</section>`;
    const registered=`<section class="section"><h3>Ausencias registradas en Personal</h3>${data.ausenciasLegibles===false?`<div class="notice warn">Tus ausencias de Personal no se pueden leer ahora mismo. Pregunta a tu encargado.</div>`:absences.length?`<ul>${absences.map((a)=>`<li>${escapeHtml(a.tipo||"Ausencia")} · ${escapeHtml(rangeText(a.fechaInicio,a.fechaFin))}</li>`).join("")}</ul>`:`<div class="empty">No tienes ausencias registradas a partir de hoy.</div>`}</section>`;
    return `<section class="panel section own-requests"><h2>Vacaciones y ausencias</h2>${notice}${form}${list}${registered}</section>`;
  }

  // Fase 4: reglas laborales confirmadas por el Propietario para cada local.
  function tabsHtml(active){return `<nav class="view-tabs" aria-label="Secciones de CUADRA PRO">${[["setup","Configuración"],["week","Cuadrante semanal"],["hours","Control de horas"],["rules","Reglas laborales"]].map(([v,l])=>`<button type="button" class="view-tab${v===active?" active":""}" data-view="${v}"${v===active?' aria-current="page"':""}>${l}</button>`).join("")}</nav>`;}
  const ruleAmbitoLabels={legal:"Legal",convenio:"Convenio",interna:"Interna del local"};
  const ruleStateLabels={verificada:"Confirmada",pendiente:"Pendiente",no_aplicable:"No aplica"};
  const ruleParamLabels={minutosMinimos:"Descanso mínimo entre jornadas",minutosMaximos:"Trabajo efectivo máximo al día",umbralMinutos:"Trabajo seguido a partir del cual hay pausa",pausaMinutos:"Pausa mínima",periodoDias:"Periodo de cómputo",diasLibresMinimos:"Días libres mínimos en el periodo",minutosContinuosMinimos:"Descanso seguido mínimo en el periodo",diasLaborablesSemana:"Días laborables por semana",formacionComputa:"La formación sin horas cuenta como ausencia"};
  const ruleLabelsPending=["descanso entre jornadas","jornada diaria máxima","pausa en jornada continuada","descanso semanal","cómputo de ausencias","marco laboral del local"];
  function durText(minutes){const n=Math.max(0,Math.round(Number(minutes)||0));if(n<60)return `${n} min`;const h=Math.floor(n/60),m=n%60;return m?`${h} h ${m} min`:`${h} h`;}
  function fullDate(value){const d=String(value||"").slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(d)?`${d.slice(8,10)}/${d.slice(5,7)}/${d.slice(0,4)}`:"";}
  function validityText(desde,hasta){return `Desde ${fullDate(desde)}${hasta?` hasta ${fullDate(hasta)}`:" · sin fecha de fin"}`;}
  function ruleParamsText(codigo,p){
    p=p||{};const n=(k)=>Number(p[k]);
    if(codigo==="descanso_entre_jornadas")return p.minutosMinimos==null?"":`${durText(n("minutosMinimos"))} entre jornadas`;
    if(codigo==="jornada_diaria_maxima")return p.minutosMaximos==null?"":`Hasta ${durText(n("minutosMaximos"))} de trabajo al día`;
    if(codigo==="pausa_jornada_continuada")return p.pausaMinutos==null?"":`Pausa de ${durText(n("pausaMinutos"))} si se trabajan más de ${durText(n("umbralMinutos"))} seguidas`;
    if(codigo==="descanso_semanal")return p.periodoDias==null?"":`${n("diasLibresMinimos")} ${n("diasLibresMinimos")===1?"día libre":"días libres"} y ${durText(n("minutosContinuosMinimos"))} seguidas cada ${n("periodoDias")} días`;
    if(codigo==="computo_ausencias")return p.diasLaborablesSemana==null?"":`${n("diasLaborablesSemana")} días laborables por semana; la formación sin horas ${p.formacionComputa?"cuenta":"no cuenta"}`;
    return "";
  }
  function conflictDetail(c){
    if(c.codigo==="descanso_entre_jornadas_insuficiente")return `${durText(c.minutosDescanso)} de descanso; mínimo ${durText(c.minutosMinimos)}`;
    if(c.codigo==="jornada_diaria_superada")return `${durText(c.minutosEfectivos)} de trabajo; máximo ${durText(c.minutosMaximos)}`;
    if(c.codigo==="pausa_insuficiente")return `bloque de ${durText(c.minutosBloque)} con ${durText(c.minutosPausa)} de pausa; mínimo ${durText(c.pausaMinutos)}`;
    if(c.codigo==="descanso_semanal_insuficiente"){const d=Number(c.diasLibres);return `${d} ${d===1?"día libre":"días libres"} (mínimo ${Number(c.diasLibresMinimos)}) · ${durText(c.minutosContinuos)} seguidas (mínimo ${durText(c.minutosContinuosMinimos)})`;}
    if((c.codigo==="jornada_contrato_superada"||c.codigo==="jornada_contrato_por_debajo")&&c.minutosAusencias)return `incluye ${durText(c.minutosAusencias)} de ausencias`;
    return "";
  }
  function emptyMarcoForm(){return {vigenteDesde:"",vigenteHasta:"",convenio:"",convenioCodigo:"",categoriaCentro:"",plantillaCentro:"",contratosRevisados:false,otrasCondicionesRevisadas:false,fuente:"",nota:""};}
  function ruleForm(codigo){state.ruleForms=state.ruleForms||{};if(!state.ruleForms[codigo])state.ruleForms[codigo]={id:null,revision:0,ambito:"legal",aplicabilidad:"pendiente",parametros:{},fuente:"",articulo:"",nota:"",vigenteDesde:"",vigenteHasta:"",referenciaUsada:false};return state.ruleForms[codigo];}
  function placedNoticeHtml(where){const n=state.notice;return n&&n.where===where?`<div class="notice ${escapeHtml(n.kind)}" role="${n.kind==="error"?"alert":"status"}">${escapeHtml(n.message)}</div>`:"";}
  function rulesNotice(where,kind,message){state.notice={kind,message,where};render();}
  function catalogItem(codigo){return (state.rules?.catalogo||[]).find((c)=>c.codigo===codigo)||null;}
  async function loadRules(){
    state.view="rules";const client=getClient();
    if(!client){state.rules=null;state.rulesError="La sesión de La Suite ya no está disponible. Vuelve a abrir CUADRA PRO.";render();return;}
    const seq=state.rulesSeq=(state.rulesSeq||0)+1;state.rulesLoading=true;state.rulesError=null;render();
    let result;
    try{result=await client.rpc("cp_leer_reglas_local",{p_empresa_id:empresaId,p_local_id:localId});}catch{result={error:{message:"conexion"}};}
    if(seq!==state.rulesSeq)return;
    state.rulesLoading=false;
    if(result.error){const m=result.error.message||"";state.rules=null;state.rulesError=/does not exist|schema cache|could not find the function/i.test(m)?"Las reglas laborales estarán disponibles cuando se active la fase 4 en la base de datos.":/local_no_autorizado/i.test(m)?"Tu cargo no permite consultar las reglas laborales de este local.":"No se han podido leer las reglas laborales. Inténtalo otra vez.";}
    else state.rules=result.data||{};
    render();
  }
  function marcoCardHtml(m,can){
    const centro=[m.categoriaCentro,m.plantillaCentro?`${Number(m.plantillaCentro)} personas en plantilla`:""].filter(Boolean).join(" · ");
    return `<article class="rule-card" data-marco-id="${escapeHtml(m.id)}"><div class="request-head"><strong>${escapeHtml(m.convenio)}${m.convenioCodigo?` (${escapeHtml(m.convenioCodigo)})`:""}</strong><span class="status-pill ${m.estado==="confirmado"?"aprobada":"rechazada"}">${m.estado==="confirmado"?"Confirmado":"Retirado"}</span></div><p>${escapeHtml(validityText(m.vigenteDesde,m.vigenteHasta))}</p><p>Centro: ${escapeHtml(centro)}</p><p>Fuente: ${escapeHtml(m.fuente)}</p><p>${m.contratosRevisados&&m.otrasCondicionesRevisadas?"Contratos y demás condiciones revisados":"Falta revisar contratos o condiciones"}</p>${m.nota?`<p>${escapeHtml(m.nota)}</p>`:""}${can&&m.estado==="confirmado"?`<div class="buttons"><button class="button danger" type="button" data-action="marco-retirar" data-id="${escapeHtml(m.id)}">Retirar</button></div>`:""}</article>`;
  }
  function marcoFormHtml(){
    const f=state.marcoForm||(state.marcoForm=emptyMarcoForm());
    const input=(k,label,type="text",extra="")=>`<div class="field"><label for="marco-${k}">${label}</label><input id="marco-${k}" type="${type}" data-marco="${k}" value="${escapeHtml(f[k])}" ${extra}></div>`;
    return `<form class="rule-form" data-form-marco novalidate onsubmit="return false"><h3>Confirmar un marco laboral</h3><p class="hint">Indica el convenio que aplica a este centro y desde cuándo. Solo se usa para activar reglas legales y de convenio en esas fechas.</p><div class="grid">${input("vigenteDesde","Desde","date")}${input("vigenteHasta","Hasta (opcional)","date")}${input("convenio","Convenio colectivo","text",'maxlength="200"')}${input("convenioCodigo","Código del convenio (opcional)","text",'maxlength="40"')}${input("categoriaCentro","Categoría del centro","text",'maxlength="120"')}${input("plantillaCentro","Personas en plantilla","number",'min="1" step="1"')}${input("fuente","Fuente (boletín o documento)","text",'maxlength="300"')}${input("nota","Nota (opcional)","text",'maxlength="300"')}</div><label class="field rule-check"><input type="checkbox" class="check" data-marco="contratosRevisados" ${f.contratosRevisados?"checked":""}> He revisado los contratos del equipo</label><label class="field rule-check"><input type="checkbox" class="check" data-marco="otrasCondicionesRevisadas" ${f.otrasCondicionesRevisadas?"checked":""}> He revisado las demás condiciones (pactos, acuerdos de empresa)</label>${placedNoticeHtml("marco")}<div class="buttons"><button class="button primary" type="button" data-action="marco-guardar" ${state.rulesSaving?"disabled":""}>Confirmar marco laboral</button></div></form>`;
  }
  function ruleVersionHtml(r,can){
    const text=[ruleStateLabels[r.aplicabilidad]||r.aplicabilidad,ruleAmbitoLabels[r.ambito]||r.ambito,ruleParamsText(r.codigo,r.parametros),validityText(r.vigenteDesde,r.vigenteHasta),r.fuente?`Fuente: ${r.fuente}${r.articulo?`, ${r.articulo}`:""}`:"",r.nota||""].filter(Boolean).join(" · ");
    return `<li>${escapeHtml(text)}${can?` <button class="button" type="button" data-action="regla-editar" data-id="${escapeHtml(r.id)}">Editar</button>`:""}</li>`;
  }
  function ruleParamInputHtml(c,param,f){
    const v=f.parametros[param.clave],id=`cpr-${c.codigo}-${param.clave}`,label=ruleParamLabels[param.clave]||param.clave;
    if(param.tipo==="si_no")return `<label class="field rule-check"><input id="${id}" type="checkbox" class="check" data-regla="param:${param.clave}" ${v?"checked":""}> ${escapeHtml(label)}</label>`;
    if(param.tipo==="opcion")return `<div class="field"><label for="${id}">${escapeHtml(label)}</label><select id="${id}" data-regla="param:${param.clave}"><option value="">Elige</option>${(param.opciones||[]).map((o)=>`<option value="${Number(o)}" ${String(v)===String(o)?"selected":""}>${Number(o)} días</option>`).join("")}</select></div>`;
    const unit=param.tipo==="minutos"?"minutos":"días";
    const hint=param.tipo==="minutos"&&v!==""&&v!=null&&Number.isFinite(Number(v))?`<div class="hint">${escapeHtml(durText(v))}</div>`:"";
    return `<div class="field"><label for="${id}">${escapeHtml(label)} (${unit})</label><input id="${id}" type="number" step="1" min="${Number(param.min)}" max="${Number(param.max)}" data-regla="param:${param.clave}" value="${escapeHtml(v??"")}">${hint}</div>`;
  }
  function ruleFormHtml(c){
    const f=ruleForm(c.codigo),id=(k)=>`cpr-${c.codigo}-${k}`;
    const text=(k,label,type="text",extra="")=>`<div class="field"><label for="${id(k)}">${label}</label><input id="${id(k)}" type="${type}" data-regla="${k}" value="${escapeHtml(f[k]??"")}" ${extra}></div>`;
    return `<div class="rule-form" data-form-regla><h4>${f.id?"Editar versión":"Nueva versión"}</h4>${f.referenciaUsada?`<p class="hint">Valores del Estatuto de los Trabajadores rellenados. Revisa los valores con tu convenio y elige «Confirmada» para aplicarlos.</p>`:""}<div class="grid"><div class="field"><label for="${id("ambito")}">Origen</label><select id="${id("ambito")}" data-regla="ambito">${Object.entries(ruleAmbitoLabels).map(([k,l])=>`<option value="${k}" ${f.ambito===k?"selected":""}>${l}</option>`).join("")}</select></div><div class="field"><label for="${id("aplicabilidad")}">Estado</label><select id="${id("aplicabilidad")}" data-regla="aplicabilidad">${Object.entries(ruleStateLabels).map(([k,l])=>`<option value="${k}" ${f.aplicabilidad===k?"selected":""}>${l}</option>`).join("")}</select></div>${(c.parametros||[]).map((p)=>ruleParamInputHtml(c,p,f)).join("")}${text("fuente","Fuente","text",'maxlength="300"')}${text("articulo","Artículo (obligatorio si es legal o de convenio)","text",'maxlength="120"')}${text("vigenteDesde","Desde","date")}${text("vigenteHasta","Hasta (opcional)","date")}${text("nota","Nota (obligatoria si no aplica)","text",'maxlength="300"')}</div>${placedNoticeHtml(`regla:${c.codigo}`)}<div class="buttons">${c.referencia?`<button class="button" type="button" data-action="regla-referencia">Usar la referencia del Estatuto</button>`:""}${f.id?`<button class="button" type="button" data-action="regla-cancelar">Cancelar edición</button>`:""}<button class="button primary" type="button" data-action="regla-guardar" ${state.rulesSaving?"disabled":""}>Guardar regla</button></div></div>`;
  }
  function rulesView(){
    if(state.rulesError)return `<section class="panel section"><h2>Reglas laborales del local</h2><div class="notice info">${escapeHtml(state.rulesError)}</div></section>`;
    if(!state.rules)return `<section class="panel section"><h2>Reglas laborales del local</h2><div class="empty">Leyendo las reglas laborales…</div></section>`;
    const data=state.rules,can=!!data.puedeConfirmar,marcos=data.marcos||[],versions=data.reglas||[];
    const intro=`<section class="panel section rules-intro"><h2>Reglas laborales del local</h2><p>CUADRA PRO solo comprueba las reglas confirmadas aquí para este local. Solo el Propietario confirma el marco y las reglas. CUADRA PRO no decide qué convenio aplica: confírmalo con tu asesoría laboral antes de activar nada.</p>${can?"":`<div class="notice info">Solo consulta: el Propietario del local confirma el marco laboral y las reglas.</div>`}</section>`;
    const marco=`<section class="panel section" data-panel-marco><h3>Marco laboral del local</h3><p>Las reglas legales y de convenio solo se aplican en los días con un marco confirmado.</p>${can?"":placedNoticeHtml("marco")}${marcos.length?`<div class="request-list">${marcos.map((m)=>marcoCardHtml(m,can)).join("")}</div>`:`<div class="empty">Todavía no hay un marco laboral confirmado para este local.</div>`}${can?marcoFormHtml():""}</section>`;
    const rules=`<section class="panel section" data-panel-reglas><h3>Reglas</h3><p>Cada regla tiene versiones con fechas. Una regla sin confirmar queda pendiente y el cuadrante no se puede publicar.</p><div class="request-list">${(data.catalogo||[]).map((c)=>{const own=versions.filter((r)=>r.codigo===c.codigo);return `<article class="rule-card" data-regla-codigo="${escapeHtml(c.codigo)}"><div class="request-head"><strong>${escapeHtml(c.titulo)}</strong></div>${own.length?`<ul class="rule-versions">${own.map((r)=>ruleVersionHtml(r,can)).join("")}</ul>`:`<p class="rule-missing">Sin confirmar todavía.</p>`}${can?ruleFormHtml(c):placedNoticeHtml(`regla:${c.codigo}`)}</article>`;}).join("")}</div></section>`;
    const nope=`<section class="panel section"><h3>No se comprueba</h3><p>CUADRA PRO no comprueba todavía: ${escapeHtml(joinList(data.noSeComprueba||[]))}. Revísalo por tu cuenta.</p></section>`;
    return `${intro}${noticeHtml()}${marco}${rules}${nope}`;
  }
  function collectRulesInput(el){
    if(el.dataset.marco!=null){state.marcoForm=state.marcoForm||emptyMarcoForm();state.marcoForm[el.dataset.marco]=el.type==="checkbox"?el.checked:el.value;return true;}
    if(el.dataset.regla!=null){const card=el.closest("[data-regla-codigo]");if(!card)return true;const f=ruleForm(card.dataset.reglaCodigo),k=el.dataset.regla;
      if(k.startsWith("param:"))f.parametros[k.slice(6)]=el.type==="checkbox"?el.checked:el.value;else f[k]=el.value;return true;}
    return false;
  }
  const trimOrNull=(v)=>{const t=String(v??"").trim();return t?t:null;};
  function rulesErrorMessage(m){
    if(/regla_solapada/.test(m))return "Ya hay una versión de esta regla en esas fechas. Pon fecha de fin a la anterior o edítala.";
    if(/marco_solapado/.test(m))return "Ya hay un marco confirmado en esas fechas. Pon fecha de fin al anterior o retíralo.";
    if(/regla_fuente_requerida/.test(m))return "Para confirmar una regla indica la fuente y, si es legal o de convenio, el artículo.";
    if(/regla_parametros_invalidos/.test(m))return "Algún valor está fuera de los límites admitidos. Revísalo.";
    if(/regla_motivo_requerido/.test(m))return "Para marcar que una regla no aplica, explica el motivo en la nota.";
    if(/marco_confirmaciones_requeridas/.test(m))return "Marca que has revisado los contratos del equipo y las demás condiciones antes de confirmar el marco.";
    if(/revision_desactualizada/.test(m))return "Otra persona cambió las reglas mientras las editabas. Se han vuelto a leer.";
    if(/local_no_autorizado/.test(m))return "Solo el Propietario del local puede confirmar el marco laboral y las reglas.";
    if(/marco_invalido/.test(m))return "Revisa los datos del marco: hay algún campo vacío, demasiado largo o con fechas al revés.";
    return "No se ha podido guardar. Revisa los datos e inténtalo otra vez.";
  }
  async function sendRules(where,name,args,okMessage,after){
    const client=getClient();if(!client)return rulesNotice(where,"error","La sesión de La Suite ya no está disponible.");
    state.rulesSaving=true;state.notice=null;render();
    let result;try{result=await client.rpc(name,{p_empresa_id:empresaId,p_local_id:localId,...args});}catch{result={error:{message:"conexion"}};}
    state.rulesSaving=false;
    if(result.error){const m=result.error.message||"";if(/revision_desactualizada/.test(m))await loadRules();rulesNotice(where,"error",rulesErrorMessage(m));return;}
    after?.();await loadRules();rulesNotice(where,"ok",okMessage);
  }
  function saveMarco(){
    const f=state.marcoForm||emptyMarcoForm();
    if(!f.vigenteDesde||!String(f.convenio).trim()||!String(f.categoriaCentro).trim()||!String(f.fuente).trim()||!(Number(f.plantillaCentro)>=1))return rulesNotice("marco","error","Completa la fecha de inicio, el convenio, la categoría del centro, las personas en plantilla y la fuente.");
    if(!Number.isInteger(Number(f.plantillaCentro)))return rulesNotice("marco","error","Las personas en plantilla deben ser un número entero.");
    if(!f.contratosRevisados||!f.otrasCondicionesRevisadas)return rulesNotice("marco","error","Marca que has revisado los contratos del equipo y las demás condiciones antes de confirmar el marco.");
    const marco={vigenteDesde:f.vigenteDesde,vigenteHasta:f.vigenteHasta||null,convenio:String(f.convenio).trim(),convenioCodigo:trimOrNull(f.convenioCodigo),categoriaCentro:String(f.categoriaCentro).trim(),plantillaCentro:Number(f.plantillaCentro),contratosRevisados:true,otrasCondicionesRevisadas:true,fuente:String(f.fuente).trim(),nota:trimOrNull(f.nota),estado:"confirmado"};
    sendRules("marco","cp_guardar_marco_laboral",{p_marco:marco,p_revision_esperada:0},"Marco laboral confirmado. El validador lo usará al guardar o comprobar el cuadrante.",()=>{state.marcoForm=emptyMarcoForm();});
  }
  function retireMarco(id){
    const m=(state.rules?.marcos||[]).find((x)=>x.id===id);if(!m)return;
    const marco={id:m.id,vigenteDesde:m.vigenteDesde,vigenteHasta:m.vigenteHasta||null,convenio:m.convenio,convenioCodigo:m.convenioCodigo||null,categoriaCentro:m.categoriaCentro,plantillaCentro:Number(m.plantillaCentro),contratosRevisados:!!m.contratosRevisados,otrasCondicionesRevisadas:!!m.otrasCondicionesRevisadas,fuente:m.fuente,nota:m.nota||null,estado:"retirado"};
    sendRules("marco","cp_guardar_marco_laboral",{p_marco:marco,p_revision_esperada:Number(m.revision||0)},"Marco laboral retirado. Las reglas legales y de convenio dejan de aplicarse en esas fechas.");
  }
  function saveRule(codigo){
    const c=catalogItem(codigo),f=ruleForm(codigo);if(!c)return;
    const where=`regla:${codigo}`;
    if(!f.vigenteDesde)return rulesNotice(where,"error","Indica desde qué fecha rige la regla.");
    const parametros={};let complete=true;
    for(const p of c.parametros||[]){const raw=f.parametros[p.clave];if(p.tipo==="si_no"){parametros[p.clave]=!!raw;continue;}if(raw===""||raw==null){complete=false;continue;}const n=Number(raw);if(!Number.isInteger(n))return rulesNotice(where,"error",`«${ruleParamLabels[p.clave]||p.clave}» debe ser un número entero.`);parametros[p.clave]=n;}
    if(f.aplicabilidad==="verificada"&&!complete)return rulesNotice(where,"error","Completa todos los valores antes de confirmar la regla.");
    const regla={codigo,ambito:f.ambito,aplicabilidad:f.aplicabilidad,parametros:f.aplicabilidad==="no_aplicable"||!complete?{}:parametros,fuente:trimOrNull(f.fuente),articulo:trimOrNull(f.articulo),nota:trimOrNull(f.nota),vigenteDesde:f.vigenteDesde,vigenteHasta:f.vigenteHasta||null};
    if(f.id)regla.id=f.id;
    sendRules(where,"cp_guardar_regla_local",{p_regla:regla,p_revision_esperada:f.id?Number(f.revision||0):0},"Regla guardada. El validador la aplicará al guardar o comprobar el cuadrante.",()=>{delete state.ruleForms[codigo];});
  }
  function editRule(card,id){
    const r=(state.rules?.reglas||[]).find((x)=>x.id===id);if(!r)return;
    state.ruleForms=state.ruleForms||{};
    state.ruleForms[r.codigo]={id:r.id,revision:Number(r.revision||0),ambito:r.ambito,aplicabilidad:r.aplicabilidad,parametros:Object.fromEntries(Object.entries(r.parametros||{}).map(([k,v])=>[k,typeof v==="boolean"?v:String(v)])),fuente:r.fuente||"",articulo:r.articulo||"",nota:r.nota||"",vigenteDesde:String(r.vigenteDesde||"").slice(0,10),vigenteHasta:String(r.vigenteHasta||"").slice(0,10),referenciaUsada:false};
    state.notice=null;render();
  }
  function useReference(codigo){
    const c=catalogItem(codigo);if(!c?.referencia)return;const f=ruleForm(codigo);
    f.ambito="legal";f.aplicabilidad="pendiente";f.fuente=c.referencia.fuente||"";f.articulo=c.referencia.articulo||"";
    f.parametros={...f.parametros,...Object.fromEntries(Object.entries(c.referencia.parametros||{}).map(([k,v])=>[k,typeof v==="boolean"?v:String(v)]))};
    f.referenciaUsada=true;state.notice=null;render();
  }


  // Fase 6: necesidades por tipo, mapa de cobertura, alternativas y control de horas.
  const needKindLabels={general:"Cada semana",temporada:"Temporada",especial:"Día concreto"};
  function isoDateValid(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(String(v||"")))return false;const d=new Date(`${v}T12:00:00`);return !Number.isNaN(d.getTime())&&isoDate(d)===v;}
  function needKind(n){return n?._tipo||(n?.fecha?"especial":(n?.vigenteDesde||n?.vigenteHasta)?"temporada":"general");}
  function normalizeNeed(n){
    const kind=needKind(n);const out={...n,_tipo:kind};
    if(kind==="especial"){delete out.diaSemana;delete out.vigenteDesde;delete out.vigenteHasta;out.fecha=out.fecha||"";}
    else{delete out.fecha;out.diaSemana=Number(out.diaSemana)||1;if(kind==="general"){delete out.vigenteDesde;delete out.vigenteHasta;}else{out.vigenteDesde=out.vigenteDesde||"";out.vigenteHasta=out.vigenteHasta||"";}}
    return out;
  }
  function needForServer(n){const out=normalizeNeed(n);delete out._tipo;const label=String(out.etiqueta||"").trim();if(label)out.etiqueta=label;else delete out.etiqueta;return out;}
  function needOriginText(c){const label=needKindLabels[c?.origen]||"Cada semana";return c?.etiqueta?`${label} · ${c.etiqueta}`:label;}
  function needRowHtml(n,i,puestos){
    const kind=needKind(n);const num=i+1;
    const when=kind==="especial"
      ?`<input class="compact" type="date" data-need-field="fecha" data-index="${i}" value="${escapeHtml(n.fecha||"")}" aria-label="Fecha del día concreto · necesidad ${num}">`
      :`<select class="compact" data-need-field="diaSemana" data-index="${i}" aria-label="Día de la semana · necesidad ${num}">${dayNames.map((name,j)=>`<option value="${j+1}" ${Number(n.diaSemana)===j+1?"selected":""}>${name}</option>`).join("")}</select>`;
    const season=kind==="temporada"
      ?`<div class="season-range"><input class="compact" type="date" data-need-field="vigenteDesde" data-index="${i}" value="${escapeHtml(n.vigenteDesde||"")}" aria-label="Inicio de la temporada · necesidad ${num}"><input class="compact" type="date" data-need-field="vigenteHasta" data-index="${i}" value="${escapeHtml(n.vigenteHasta||"")}" aria-label="Fin de la temporada · necesidad ${num}"></div>`
      :`<span class="muted-dash" aria-hidden="true">—</span>`;
    return `<tr data-necesidad="${i}"><td><select class="compact" data-need-field="tipo" data-index="${i}" aria-label="Tipo · necesidad ${num}">${Object.entries(needKindLabels).map(([v,l])=>`<option value="${v}" ${kind===v?"selected":""}>${l}</option>`).join("")}</select></td><td>${when}</td><td>${season}</td><td><select class="compact" data-need-field="puesto" data-index="${i}" aria-label="Puesto · necesidad ${num}">${puestos.map((p)=>`<option ${n.puesto===p?"selected":""}>${escapeHtml(p)}</option>`).join("")}</select></td><td><input class="compact" type="time" data-need-field="desde" data-index="${i}" value="${escapeHtml(n.desde)}" aria-label="Desde · necesidad ${num}"></td><td><input class="compact" type="time" data-need-field="hasta" data-index="${i}" value="${escapeHtml(n.hasta)}" aria-label="Hasta · necesidad ${num}"></td><td><input class="compact" type="number" min="0" max="99" data-need-field="minimo" data-index="${i}" value="${Number(n.minimo)||0}" aria-label="Mínimo de personas · necesidad ${num}"></td><td><input class="compact" type="number" min="0" max="99" data-need-field="maximo" data-index="${i}" value="${n.maximo==null?"":Number(n.maximo)}" aria-label="Máximo de personas · necesidad ${num}"></td><td><input class="compact" data-need-field="etiqueta" data-index="${i}" maxlength="60" value="${escapeHtml(n.etiqueta||"")}" placeholder="Opcional" aria-label="Etiqueta · necesidad ${num}"></td><td><button class="button danger" type="button" data-action="delete-need" data-index="${i}">Quitar</button></td></tr>`;
  }
  function needsSectionHtml(puestos,needs){
    return `<div class="section" data-necesidades><h3>Necesidades por franja</h3><p>Cada necesidad es de uno de estos tipos. <strong>Cada semana</strong>: se repite todas las semanas ese día. <strong>Temporada</strong>: solo entre dos fechas; ese día sustituye a las de cada semana. <strong>Día concreto</strong>: una fecha (un festivo, un evento); ese día sustituye a todas las demás. La etiqueta sirve para reconocerla en los avisos, por ejemplo «Verano» o «Fiestas del barrio».</p><div class="tablewrap"><table><thead><tr><th>Tipo</th><th>Día o fecha</th><th>Temporada</th><th>Puesto</th><th>Desde</th><th>Hasta</th><th>Mínimo</th><th>Máximo</th><th>Etiqueta</th><th><span class="sr-only">Acciones</span></th></tr></thead><tbody>
        ${needs.map((n,i)=>needRowHtml(n,i,puestos)).join("") || `<tr><td colspan="10"><div class="empty">No hay necesidades configuradas. Añade las franjas reales para poder calcular cobertura.</div></td></tr>`}
      </tbody></table></div><p class="mobile-help">Desliza la tabla horizontalmente para editar todas las columnas.</p><div class="toolbar"><div class="toolbarleft">La franja final debe ser posterior a la inicial. Si cruza medianoche, define una franja separada.</div><div class="buttons"><button class="button" type="button" data-action="add-need">Añadir franja</button></div></div></div>`;
  }
  function clockMinutes(v){const m=/^(\d{2}):(\d{2})$/.exec(String(v||""));return m?Number(m[1])*60+Number(m[2]):null;}
  function coverageMapHtml(coverage){
    const interval=[15,30,60].includes(Number(state.config.intervaloCoberturaMin))?Number(state.config.intervaloCoberturaMin):30;
    const puestos=[...new Set(coverage.map((c)=>c.puesto).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"es"));
    const filtro=puestos.includes(state.mapPuesto)?state.mapPuesto:"";
    const items=coverage.map((c)=>{const a=clockMinutes(c.desde),b0=clockMinutes(c.hasta);return a==null||b0==null?null:{...c,a,b:b0<=a?1440:b0};}).filter((c)=>c&&(!filtro||c.puesto===filtro));
    if(!items.length)return "";
    const first=Math.floor(Math.min(...items.map((c)=>c.a))/interval)*interval,last=Math.ceil(Math.max(...items.map((c)=>c.b))/interval)*interval;
    const dates=Array.from({length:7},(_,k)=>addIsoDays(state.weekStart,k));
    const slots=[];for(let m=first;m<last;m+=interval)slots.push(m);
    const cell=(m,d)=>{
      const hits=items.filter((c)=>c.fecha===d&&c.a<m+interval&&m<c.b);const hora=minuteTime(m);
      if(!hits.length)return `<td class="heat-none" data-hora="${hora}" data-fecha="${d}" title="Sin necesidad configurada" aria-label="Sin necesidad configurada"><span aria-hidden="true">—</span></td>`;
      const porPuesto={};hits.forEach((c)=>{const p=porPuesto[c.puesto||""]||={falta:0,exceso:0,revisar:false};if(c.estado==="falta")p.falta=Math.max(p.falta,Number(c.falta)||0);if(c.estado==="exceso")p.exceso=Math.max(p.exceso,Number(c.exceso)||0);if(c.estado==="falta_potencial")p.revisar=true;});
      const falta=Object.values(porPuesto).reduce((x,p)=>x+p.falta,0),exceso=Object.values(porPuesto).reduce((x,p)=>x+p.exceso,0),revisar=Object.values(porPuesto).some((p)=>p.revisar);
      const [cls,text]=falta?["heat-bad",`Falta ${falta}`]:revisar?["heat-warn","Revisar"]:exceso?["heat-warn",`Sobra ${exceso}`]:["heat-good","Bien"];
      const title=hits.map((c)=>`${c.puesto||"Todos"} ${c.desde}–${c.hasta}: ${c.estado==="falta"?`faltan ${Number(c.falta)}`:c.estado==="exceso"?`sobran ${Number(c.exceso)}`:c.estado==="falta_potencial"?"depende de una pausa sin posición":"cubierto"} (${needOriginText(c)})`).join(" · ");
      return `<td class="${cls}" data-hora="${hora}" data-fecha="${d}" title="${escapeHtml(title)}">${text}</td>`;
    };
    return `<div class="heatmap-block" data-mapa-cobertura><div class="heatmap-head"><h4>Mapa de cobertura</h4><label class="heatmap-filter">Puesto <select class="compact" data-mapa-puesto aria-label="Puesto del mapa de cobertura"><option value="">Todos los puestos</option>${puestos.map((p)=>`<option value="${escapeHtml(p)}" ${p===filtro?"selected":""}>${escapeHtml(p)}</option>`).join("")}</select></label></div><div class="tablewrap" tabindex="0" role="region" aria-label="Mapa de cobertura por hora"><table class="heatmap"><thead><tr><th scope="col">Hora</th>${dates.map((d)=>`<th scope="col">${escapeHtml(displayDate(d))}</th>`).join("")}</tr></thead><tbody>${slots.map((m)=>`<tr><th scope="row">${minuteTime(m)}</th>${dates.map((d)=>cell(m,d)).join("")}</tr>`).join("")}</tbody></table></div><p class="heat-legend"><span class="heat-key heat-good">Bien</span><span class="heat-key heat-bad">Falta</span><span class="heat-key heat-warn">Sobra o revisar</span><span class="heat-key heat-none">— Sin necesidad</span> Cada casilla es un intervalo de ${interval} minutos. Pasa el ratón o mantén pulsada una casilla para ver las franjas.</p></div>`;
  }
  function alternativesBlocked(){return !state.cuadrante?.cuadranteId||state.weekDirty||weekReadOnly()||currentIsPublished();}
  function alternativesHintHtml(){
    if(currentIsPublished())return `<div class="notice info">Las alternativas se buscan sobre un borrador: cambia algo y guarda para crear uno.</div>`;
    if(state.weekDirty)return `<div class="notice info">Guarda el borrador para buscar alternativas: hay cambios sin guardar.</div>`;
    return "";
  }
  function substituteBlocked(t){return alternativesBlocked()||!t?.horaInicioOriginal||!t?.horaFinOriginal;}
  function alternativesError(message){
    const m=String(message||"");
    if(/function .* does not exist|schema cache|cp_alternativas_turno/i.test(m))return "La búsqueda de alternativas todavía no está activada en este entorno.";
    if(/revision_desactualizada/.test(m))return "Otra persona ha cambiado este cuadrante. Vuelve a cargar la semana antes de buscar alternativas.";
    if(/requiere_borrador/.test(m))return "Las alternativas se buscan sobre un borrador: cambia algo y guarda para crear uno.";
    if(/no_autorizado/.test(m))return "No tienes permiso para buscar alternativas en este local.";
    if(/hora_invalida|periodo_invalido|hora_local_inexistente/.test(m))return "Esa franja no se puede comprobar. Revisa las horas del turno.";
    if(/configuracion_local_requerida/.test(m))return "Guarda primero la configuración del local.";
    return "No se han podido buscar alternativas. Inténtalo otra vez.";
  }
  async function requestAlternatives(ctx){
    state.alternatives={...ctx,loading:true,data:null,error:null};state.notice=null;render();focusAlternatives();
    const client=getClient();
    if(!client){state.alternatives.loading=false;state.alternatives.error="La sesión de La Suite ya no está disponible.";render();focusAlternatives();return;}
    const seq=(state.alternativesSeq=(state.alternativesSeq||0)+1);
    let result;
    try{
      result=await client.rpc("cp_alternativas_turno",{p_empresa_id:empresaId,p_local_id:localId,p_cuadrante_id:state.cuadrante.cuadranteId,p_revision_esperada:Number(state.cuadrante.revision||0),
        p_fecha:ctx.fecha,p_desde:ctx.desde,p_hasta:ctx.hasta,p_puesto:ctx.puesto||null,p_excluir_empleado_id:ctx.excluir||null});
    }catch{result={error:{message:"red"}};}
    if(seq!==state.alternativesSeq||!state.alternatives)return;
    state.alternatives.loading=false;
    if(result.error){state.alternatives.error=result.error.message==="red"?"Se ha perdido la conexión. Inténtalo otra vez.":alternativesError(result.error.message);}
    else state.alternatives.data=result.data||{candidatos:[]};
    render();focusAlternatives();
  }
  function focusAlternatives(){const d=root.querySelector("[data-alternativas]");if(!d)return;(d.querySelector('[data-action="alternative-pick"]')||d.querySelector('[data-action="close-alternatives"]'))?.focus();}
  function openCoverageAlternatives(index){
    const c=(state.cuadrante?.validacion?.cobertura||[])[index];
    if(!c||alternativesBlocked())return;
    requestAlternatives({mode:"cubrir",fecha:String(c.fecha).slice(0,10),desde:c.desde,hasta:c.hasta,puesto:c.puesto||null,excluir:null,etiqueta:c.etiqueta||null,origen:c.origen||null,returnFocus:`[data-action="find-alternatives"][data-index="${index}"]`});
  }
  function openSubstituteAlternatives(index){
    collectEditor();const ed=state.editor;const t=ed?.tramos?.[index];if(!ed||!t)return;
    if(substituteBlocked(t))return;
    if(t.horaInicio!==t.horaInicioOriginal||t.horaFin!==t.horaFinOriginal)return showNotice("warn","Aplica y guarda el turno antes de buscarle sustituto.");
    const employee=(state.team||[]).find((e)=>e.id===ed.empleadoId);
    const editor=state.editor;state.editor=null;
    requestAlternatives({mode:"sustituir",fecha:ed.fecha,desde:t.horaInicio,hasta:t.horaFin,puesto:t.puestoId||employee?.puesto||null,excluir:ed.empleadoId,excluirNombre:ed.nombre||employee?.nombre||"",segmento:index,editor,returnFocus:`[data-action="find-substitute-segment"][data-index="${index}"]`});
  }
  function closeAlternatives(){const ctx=state.alternatives;state.alternatives=null;state.alternativesSeq=(state.alternativesSeq||0)+1;if(ctx?.editor)state.editor=ctx.editor;render();if(ctx?.returnFocus)root.querySelector(ctx.returnFocus)?.focus();}
  function weekHoursText(h){if(!h||h.minutosObjetivo==null||h.diferenciaMinutos==null)return "";const d=Number(h.diferenciaMinutos);return d<0?`Con este turno: ${hoursText(-d)} por debajo de su jornada semanal`:d>0?`Con este turno: ${hoursText(d)} por encima de su jornada semanal`:"Con este turno: justo su jornada semanal";}
  function renderAlternativesDialog(){
    const ctx=state.alternatives;const data=ctx.data;
    const franja=`${displayDate(ctx.fecha,{weekday:"short",day:"2-digit",month:"2-digit"})} · ${ctx.desde}–${ctx.hasta}${ctx.puesto?` · ${ctx.puesto}`:""}`;
    const title=ctx.mode==="sustituir"?`Sustituir a ${ctx.excluirNombre||"esta persona"}`:"Alternativas para cubrir la franja";
    const list=(data?.candidatos||[]).map((c)=>`<li class="alt-item${c.apto?"":" alt-no"}" data-candidato="${escapeHtml(c.empleadoId)}"><div class="alt-main"><strong>${escapeHtml(c.nombre||"Persona sin nombre")}</strong><span class="coverage-state ${c.apto?"good":"bad"}">${c.apto?"Puede cubrirlo":"No puede cubrirlo"}</span></div>${c.apto&&Number(c.mejoraCoberturaMinutos)>0?`<p>Cubre ${escapeHtml(hoursText(c.mejoraCoberturaMinutos))} que faltan.</p>`:""}${weekHoursText(c.horasSemana)?`<p>${escapeHtml(weekHoursText(c.horasSemana))}.</p>`:""}${(c.motivos||[]).length?`<ul class="alt-reasons">${c.motivos.map((m)=>`<li>${escapeHtml(m.texto||m.codigo)}</li>`).join("")}</ul>`:""}${(c.avisos||[]).length?`<ul class="alt-warnings">${c.avisos.map((m)=>`<li>${escapeHtml(m.texto||m.codigo)}</li>`).join("")}</ul>`:""}${c.apto?`<div class="buttons"><button class="button primary" type="button" data-action="alternative-pick" data-employee="${escapeHtml(c.empleadoId)}">${ctx.mode==="sustituir"?"Elegir como sustituto":"Añadir al borrador"}</button></div>`:""}</li>`).join("");
    const body=ctx.loading?`<div class="notice info" role="status">Buscando personas que puedan cubrirlo…</div>`
      :ctx.error?`<div class="notice error" role="alert">${escapeHtml(ctx.error)}</div>`
      :list?`<ul class="alt-list">${list}</ul>`:`<div class="empty">No hay nadie más en este local para esa franja.</div>`;
    const pend=(data?.pendientes||[]).length?`<p class="hint">Todavía no se comprueba: ${escapeHtml(joinList(data.pendientes))}.</p>`:"";
    return `<div class="editor-backdrop" role="presentation"><section class="editor-dialog" role="dialog" aria-modal="true" aria-labelledby="alt-title" data-alternativas><div class="panelhead"><div><h2 id="alt-title">${escapeHtml(title)}</h2><p>${escapeHtml(franja)}${ctx.etiqueta?` · ${escapeHtml(ctx.etiqueta)}`:""}</p></div><button class="button" type="button" data-action="close-alternatives">Cerrar</button></div>${body}${pend}${data?.nota?`<p class="hint">${escapeHtml(data.nota)}</p>`:""}</section></div>`;
  }
  function pickAlternative(employeeId){
    const ctx=state.alternatives;const cand=(ctx?.data?.candidatos||[]).find((c)=>c.empleadoId===employeeId&&c.apto);
    if(!ctx||!cand||!state.cuadrante)return;
    const assignments=state.cuadrante.asignaciones||(state.cuadrante.asignaciones=[]);
    if(ctx.mode==="sustituir"){
      const prev=assignments.find((a)=>a.empleadoId===ctx.excluir&&a.fecha===ctx.fecha);
      if(prev){prev.tramos=(prev.tramos||[]).filter((_,k)=>k!==ctx.segmento);if(!prev.tramos.length)state.cuadrante.asignaciones=assignments.filter((a)=>a!==prev);}
    }
    const endDate=ctx.hasta<=ctx.desde?addIsoDays(ctx.fecha,1):ctx.fecha;
    const tramo={inicioLocal:`${ctx.fecha}T${ctx.desde}:00`,finLocal:`${endDate}T${ctx.hasta}:00`,instanteConservado:false,minutosEfectivos:null,puestoId:ctx.puesto||null,pausaMinutos:0,pausaRemunerada:false,aportaCobertura:true};
    const list=state.cuadrante.asignaciones;const found=list.find((a)=>a.empleadoId===employeeId&&a.fecha===ctx.fecha);
    if(found&&found.estado==="asignado")found.tramos=[...(found.tramos||[]),tramo].sort((x,y)=>String(x.inicioLocal).localeCompare(String(y.inicioLocal)));
    else if(found){found.estado="asignado";found.tramos=[tramo];}
    else list.push({empleadoId:employeeId,fecha:ctx.fecha,estado:"asignado",comentario:"",plantillaId:null,bloqueado:false,tramos:[tramo]});
    invalidateProposal();
    state.cuadrante={...state.cuadrante,validacion:null};state.weekDirty=true;state.alternatives=null;state.editor=null;
    state.notice={kind:"warn",message:`${cand.nombre||"La persona"} ${ctx.mode==="sustituir"?`sustituye a ${ctx.excluirNombre||"la otra persona"}`:"queda añadida"} de ${ctx.desde} a ${ctx.hasta} en el borrador. Guarda el borrador para comprobarlo.`};
    render();
  }

  // Control de horas: planificado publicado frente a lo fichado en el local.
  const hoursStateLabels={libre:"Libre",vacaciones:"Vacaciones",ausencia:"Ausencia",baja:"Baja",formacion:"Formación"};
  function signedHours(m){const n=Math.round(Number(m)||0);return n===0?"0 h":`${n<0?"−":"+"}${hoursText(n)}`;}
  function hoursError(message){
    const m=String(message||"");
    if(/function .* does not exist|schema cache|cp_leer_control_horas/i.test(m))return "El control de horas todavía no está activado en este entorno.";
    if(/no_autorizado/.test(m))return "No tienes permiso para ver el control de horas de este local.";
    if(/periodo_invalido/.test(m))return "Ese periodo no se puede consultar. Elige otra semana.";
    if(/configuracion_local_requerida/.test(m))return "Guarda primero la configuración del local.";
    return "No se ha podido cargar el control de horas. Inténtalo otra vez.";
  }
  async function loadHours({keepMessage=false}={}){
    state.view="hours";state.hoursWeekStart=state.hoursWeekStart||mondayIso(new Date());state.hoursLoading=true;state.hoursError=null;state.notice=null;
    if(!keepMessage)state.toleranceMessage=null;
    render();
    const client=getClient();
    if(!client){state.hoursLoading=false;state.hoursError="La sesión de La Suite ya no está disponible.";render();return;}
    const seq=(state.hoursSeq=(state.hoursSeq||0)+1);const desde=state.hoursWeekStart,hasta=addIsoDays(desde,6);
    let result;
    try{result=await client.rpc("cp_leer_control_horas",{p_empresa_id:empresaId,p_local_id:localId,p_desde:desde,p_hasta:hasta});}
    catch{result={error:{message:"red"}};}
    if(seq!==state.hoursSeq)return;
    state.hoursLoading=false;
    if(result.error){state.hours=null;state.hoursError=result.error.message==="red"?"Se ha perdido la conexión. Inténtalo otra vez.":hoursError(result.error.message);}
    else{state.hours=result.data||null;state.toleranceForm=null;}
    render();
  }
  function toleranceMessageHtml(){const n=state.toleranceMessage;return n?`<div class="notice ${escapeHtml(n.kind)}" role="${n.kind==="error"||n.kind==="warn"?"alert":"status"}">${escapeHtml(n.message)}</div>`:"";}
  async function saveTolerance(){
    const read=(k)=>String(root.querySelector(`[data-tolerancia="${k}"]`)?.value??"").trim();
    const entrada=read("entrada"),salida=read("salida");
    const valid=(v)=>/^\d{1,3}$/.test(v)&&Number(v)<=120;
    if(!valid(entrada)||!valid(salida)){state.toleranceForm={entrada,salida};state.toleranceMessage={kind:"warn",message:"Indica la tolerancia en minutos, entre 0 y 120, para la entrada y para la salida."};render();return;}
    const client=getClient();if(!client){state.toleranceMessage={kind:"error",message:"La sesión de La Suite ya no está disponible."};render();return;}
    state.toleranceSaving=true;render();
    let result;
    try{result=await client.rpc("cp_guardar_tolerancia_fichaje",{p_empresa_id:empresaId,p_local_id:localId,p_entrada_minutos:Number(entrada),p_salida_minutos:Number(salida),p_revision_esperada:Number(state.hours?.tolerancia?.revision||0)});}
    catch{result={error:{message:"red"}};}
    state.toleranceSaving=false;
    if(result.error){
      const m=String(result.error.message||"");
      if(/revision_desactualizada/.test(m)){state.toleranceMessage={kind:"warn",message:"Otra persona cambió la tolerancia mientras la editabas. Se ha vuelto a leer; revisa los valores y guarda de nuevo."};await loadHours({keepMessage:true});return;}
      state.toleranceForm={entrada,salida};
      state.toleranceMessage={kind:"error",message:m==="red"?"Se ha perdido la conexión y no se ha guardado la tolerancia.":/no_autorizado/.test(m)?"No tienes permiso para cambiar la tolerancia de este local.":/function .* does not exist|schema cache/i.test(m)?"El control de horas todavía no está activado en este entorno.":"No se ha guardado la tolerancia. Inténtalo otra vez."};
      render();return;
    }
    state.toleranceMessage={kind:"ok",message:`Tolerancia guardada: ${Number(entrada)} min en la entrada y ${Number(salida)} min en la salida.`};
    await loadHours({keepMessage:true});
  }
  function tolerancePanelHtml(h){
    const t=h?.tolerancia||{};const f=state.toleranceForm||{};
    const val=(k,v)=>escapeHtml(f[k]??(v==null?"":String(v)));
    const estado=t.configurada?`Tolerancia: ${Number(t.entradaMinutos)} min en la entrada y ${Number(t.salidaMinutos)} min en la salida. Las diferencias menores no se avisan.`:"Sin tolerancia configurada: se avisa de cualquier diferencia con la hora planificada.";
    return `<section class="section tolerance-panel" data-tolerancia-panel aria-labelledby="cp-tol-titulo"><h3 id="cp-tol-titulo">Tolerancia de fichaje</h3><p>${escapeHtml(estado)}</p><div class="grid"><div class="field"><label for="cp-tol-entrada">Entrada (minutos)</label><input id="cp-tol-entrada" type="number" min="0" max="120" step="1" inputmode="numeric" data-tolerancia="entrada" value="${val("entrada",t.entradaMinutos)}"></div><div class="field"><label for="cp-tol-salida">Salida (minutos)</label><input id="cp-tol-salida" type="number" min="0" max="120" step="1" inputmode="numeric" data-tolerancia="salida" value="${val("salida",t.salidaMinutos)}"></div></div>${toleranceMessageHtml()}<div class="buttons section-actions"><button class="button primary" type="button" data-action="save-tolerance" ${state.toleranceSaving?"disabled":""}>${state.toleranceSaving?"Guardando…":"Guardar tolerancia"}</button></div></section>`;
  }
  function punchText(f){return `${f.entrada||"—"}–${f.salida||"sin salida"}${f.fechaSalida&&f.fechaSalida>String(f.fechaEntrada||"")&&f.salida&&f.entrada&&f.salida<f.entrada?" (día siguiente)":""}${f.manual?" (manual)":""}`;}
  function hoursView(){
    const start=state.hoursWeekStart||mondayIso(new Date()),end=addIsoDays(start,6);const h=state.hours;
    const bar=`<div class="weekbar"><div class="buttons"><button class="button" type="button" data-action="hours-prev" ${state.hoursLoading?"disabled":""}>← Semana anterior</button><button class="button" type="button" data-action="hours-now" ${state.hoursLoading?"disabled":""}>Esta semana</button><button class="button" type="button" data-action="hours-next" ${state.hoursLoading?"disabled":""}>Siguiente semana →</button></div><strong>${escapeHtml(displayDate(start))} — ${escapeHtml(displayDate(end))}</strong></div>`;
    const head=`<div class="panelhead"><div><h2>Control de horas</h2><p>Compara los turnos publicados con los fichajes de este local. Solo consulta: aquí no se cambia ningún fichaje.</p></div></div>`;
    if(state.hoursLoading)return `<section class="panel rota-panel">${head}${bar}<div class="empty" role="status">Cargando el control de horas…</div></section>`;
    if(state.hoursError)return `<section class="panel rota-panel">${head}${bar}<div class="notice error" role="alert">${escapeHtml(state.hoursError)}</div></section>`;
    if(!h)return `<section class="panel rota-panel">${head}${bar}</section>`;
    const names=Object.fromEntries((h.personas||[]).map((p)=>[p.empleadoId,p.nombre||"Persona sin nombre"]));
    const naranja=Number(h.resumen?.naranja||0),azul=Number(h.resumen?.azul||0);
    const resumen=`<div class="hours-summary" role="status"><span class="coverage-state ${naranja?"warn":"good"}">${naranja===1?"1 alerta para revisar":`${naranja} alertas para revisar`}</span><span class="coverage-state info">${azul===1?"1 aviso informativo":`${azul} avisos informativos`}</span></div>`;
    const weeks=(h.semanas||[]).slice().sort((a,b)=>String(a.semanaInicio).localeCompare(String(b.semanaInicio))||String(names[a.empleadoId]).localeCompare(String(names[b.empleadoId]),"es"));
    const weeksHtml=weeks.length?`<section class="section"><h3>Horas de la semana</h3><div class="tablewrap" tabindex="0" role="region" aria-label="Horas de la semana por persona"><table data-horas-semanas><thead><tr><th>Persona</th><th>Semana</th><th>Planificado</th><th>Fichado</th><th>Diferencia</th><th>Jornada del contrato</th></tr></thead><tbody>${weeks.map((s)=>`<tr data-persona="${escapeHtml(s.empleadoId)}"><td class="dayname">${escapeHtml(names[s.empleadoId]||"Persona sin nombre")}</td><td>${escapeHtml(shortDate(s.semanaInicio))}–${escapeHtml(shortDate(s.semanaFin))}</td><td>${escapeHtml(hoursText(s.minutosEfectivosPlanificados))}</td><td>${s.minutosFichados==null?"No se compara: ficha de otro local":escapeHtml(hoursText(s.minutosFichados))}</td><td>${s.diferenciaFichadoMinutos==null?"—":escapeHtml(signedHours(s.diferenciaFichadoMinutos))}</td><td>${s.minutosObjetivo==null?"Sin contrato":escapeHtml(hoursText(s.minutosObjetivo))}</td></tr>`).join("")}</tbody></table></div><p class="hint">Planificado: tiempo de trabajo efectivo de los turnos publicados. Fichado: suma de las parejas de entrada y salida. La diferencia compara lo fichado con la presencia planificada.</p></section>`:"";
    const sev=(i)=>i.severidad==="naranja"?`<span class="hours-flag warn">Revisar</span>`:`<span class="hours-flag info">Información</span>`;
    const allDays=(h.dias||[]).slice().sort((a,b)=>String(a.fecha).localeCompare(String(b.fecha))||String(names[a.empleadoId]).localeCompare(String(names[b.empleadoId]),"es"));
    const days=state.hoursOnlyAlerts?allDays.filter((d)=>(d.incidencias||[]).some((i)=>i.severidad==="naranja")):allDays;
    const planned=(d)=>d.planificacion!=="publicada"?"Sin cuadrante publicado":d.estadoPlanificado==="asignado"?`${d.inicioPlanificado||"—"}–${d.finPlanificado||"—"}`:hoursStateLabels[d.estadoPlanificado]||"Sin turno";
    const daysHtml=allDays.length?`<section class="section"><div class="heatmap-head"><h3>Día a día</h3><label class="check-inline"><input type="checkbox" data-horas-solo-alertas ${state.hoursOnlyAlerts?"checked":""}> Solo días para revisar</label></div>${days.length?`<div class="tablewrap" tabindex="0" role="region" aria-label="Fichajes día a día"><table><thead><tr><th>Fecha</th><th>Persona</th><th>Planificado</th><th>Fichajes</th><th>Fichado</th><th>Diferencia</th><th>Alertas</th></tr></thead><tbody>${days.map((d)=>`<tr data-horas-dia><td>${escapeHtml(displayDate(String(d.fecha).slice(0,10),{weekday:"short",day:"2-digit",month:"2-digit"}))}</td><td class="dayname">${escapeHtml(names[d.empleadoId]||"Persona sin nombre")}</td><td>${escapeHtml(planned(d))}</td><td>${(d.fichajes||[]).length?escapeHtml(d.fichajes.map(punchText).join(", ")):"Sin fichajes"}</td><td>${d.minutosFichados==null?"—":escapeHtml(hoursText(d.minutosFichados))}</td><td>${d.diferenciaMinutos==null?"—":escapeHtml(signedHours(d.diferenciaMinutos))}</td><td>${(d.incidencias||[]).length?`<ul class="hours-flags">${d.incidencias.map((i)=>`<li>${sev(i)} ${escapeHtml(i.texto||i.codigo)}</li>`).join("")}</ul>`:"Sin alertas"}</td></tr>`).join("")}</tbody></table></div><p class="mobile-help">Desliza la tabla horizontalmente para ver todas las columnas.</p>`:`<div class="empty">No hay días para revisar en esta semana.</div>`}</section>`
      :`<div class="empty">No hay turnos publicados ni fichajes en este periodo.</div>`;
    return `<section class="panel rota-panel">${head}${bar}${resumen}${tolerancePanelHtml(h)}${weeksHtml}${daysHtml}${h.nota?`<p class="hint">${escapeHtml(h.nota)}</p>`:""}</section>`;
  }
  function render() {
    if (state.busy) { root.innerHTML = `<div class="loading">${state.notice ? escapeHtml(state.notice.message) : "Cargando configuración…"}</div>`; return; }
    if (state.view === "self") { root.innerHTML = renderOwnSchedule(); return; }
    if (state.view === "rules") {
      root.innerHTML = `<div class="shell"><header class="top"><div class="brand"><div class="brandmark" aria-hidden="true">C</div><div><div class="eyebrow">Planificación de equipo</div><h1>CUADRA PRO</h1></div></div><div class="local-pill" title="Local activo">${escapeHtml(state.localName || localId)}</div></header>${tabsHtml("rules")}${rulesView()}</div>`;
      return;
    }
    if (state.view === "hours") {
      root.innerHTML = `<div class="shell"><header class="top"><div class="brand"><div class="brandmark" aria-hidden="true">C</div><div><div class="eyebrow">Planificación de equipo</div><h1>CUADRA PRO</h1></div></div><div class="local-pill" title="Local activo">${escapeHtml(state.localName || localId)}</div></header>${tabsHtml("hours")}${noticeHtml()}${hoursView()}</div>`;
      return;
    }
    if (state.view === "week") {
      root.innerHTML = `<div class="shell"><header class="top"><div class="brand"><div class="brandmark" aria-hidden="true">C</div><div><div class="eyebrow">Planificación de equipo</div><h1>CUADRA PRO</h1></div></div><div class="local-pill" title="Local activo">${escapeHtml(state.localName || localId)}</div></header><section class="intro"><h2>Planifica la semana del equipo</h2><p>El cuadrante se guarda como borrador versionado. Solo se puede publicar cuando el servidor no encuentra problemas ni comprobaciones pendientes.</p></section>${tabsHtml("week")}${noticeHtml()}${weeklyView()}</div>`;
      return;
    }
    const screens = [openingStep, shiftsStep, coverageStep];
    root.innerHTML = `<div class="shell"><header class="top"><div class="brand"><div class="brandmark" aria-hidden="true">C</div><div><div class="eyebrow">Planificación de equipo</div><h1>CUADRA PRO</h1></div></div><div class="local-pill" title="Local activo">${escapeHtml(state.localName || localId)}</div></header>
      <section class="intro"><h2>Vamos a preparar el cuadrante de este local</h2><p>Esta configuración es independiente para cada establecimiento. Puedes volver a modificarla cuando cambien los horarios, los puestos o las necesidades de personal.</p></section>
      ${tabsHtml("setup")}${noticeHtml()}<div class="layout"><nav class="steps" aria-label="Pasos de configuración">${stepButtons()}</nav><section class="panel">${screens[state.step]()}<div class="toolbar"><div class="toolbarleft">${state.revision ? `Guardado · revisión ${state.revision}` : "Configuración todavía sin guardar"}</div><div class="buttons">${state.step > 0 ? `<button class="button" type="button" data-action="prev">Anterior</button>` : ""}${state.step < 2 ? `<button class="button primary" type="button" data-action="next">Siguiente</button>` : ""}<button class="button primary" type="button" data-action="save" ${state.saving ? "disabled" : ""}>${state.saving ? "Guardando…" : "Guardar configuración"}</button></div></div><p class="footer-note">La disponibilidad obligatoria, las preferencias y las condiciones contractuales se registrarán por persona. Los valores de este local no sustituyen la comprobación de convenio y contrato.</p></section></div></div>`;
  }

  function setDay(day, key, value) {
    state.config.horarioLocal ||= { dias: {} };
    state.config.horarioLocal.dias ||= {};
    state.config.horarioLocal.dias[day] ||= blankDay();
    state.config.horarioLocal.dias[day][key] = value;
  }
  function collect() {
    invalidateProposal();
    root.querySelectorAll("[data-bind]").forEach((el) => {
      const key = el.dataset.bind;
      if (key === "day-open") setDay(el.dataset.day, "abierto", el.checked);
      else if (key === "day-open-time") setDay(el.dataset.day, "apertura", el.value);
      else if (key === "day-close-time") setDay(el.dataset.day, "cierre", el.value);
      else if (key === "day-prep") setDay(el.dataset.day, "preparacionAntesMin", Number(el.value) || 0);
      else if (key === "day-close-buffer") setDay(el.dataset.day, "cierreDespuesMin", Number(el.value) || 0);
      else if (key === "timezone") state.config.zonaHoraria = el.value;
      else if (key === "interval") state.config.intervaloCoberturaMin = Number(el.value);
      else if (key === "weekly-hours") state.config.perfilBase.minutosSemanalesObjetivo = Math.round(Number(el.value) * 60);
      else if (key === "daily-hours") state.config.perfilBase.minutosDiariosOrientativos = Math.round(Number(el.value) * 60);
      else if (key === "rest-days") state.config.perfilBase.descansosSemanales = Number(el.value);
      else if (key === "roles") state.config.puestos = el.value.split("\n").map((x) => x.trim()).filter(Boolean);
    });
    root.querySelectorAll("[data-shift-field]").forEach((el) => { state.config.plantillas[Number(el.dataset.index)][el.dataset.shiftField] = el.value.trim(); });
    root.querySelectorAll("[data-shift-segments]").forEach((el) => { state.config.plantillas[Number(el.dataset.shiftSegments)].duracionesMinutos = el.value.split("+").map((x) => Math.round(Number(x.trim()) * 60)).filter((x) => Number.isFinite(x) && x > 0); });
    root.querySelectorAll("[data-shift-time]").forEach((el) => { const shift=state.config.plantillas[Number(el.dataset.index)];shift.tramosHorarios||=[];const segment=Number(el.dataset.segmentIndex);shift.tramosHorarios[segment]||={inicio:"",fin:""};shift.tramosHorarios[segment][el.dataset.shiftTime]=el.value; });
    root.querySelectorAll("[data-shift-offset]").forEach((el) => { const shift=state.config.plantillas[Number(el.dataset.index)];shift.tramosHorarios||=[];const segment=Number(el.dataset.segmentIndex);shift.tramosHorarios[segment]||={inicio:"",fin:""};shift.tramosHorarios[segment][el.dataset.shiftOffset]=Number(el.value); });
    root.querySelectorAll("[data-need-field]").forEach((el) => {
      const need = state.config.necesidades[Number(el.dataset.index)];
      if (!need) return;
      let value = el.value;
      if (["diaSemana", "minimo", "maximo"].includes(el.dataset.needField)) value = value === "" ? null : Number(value);
      if (el.dataset.needField === "tipo") need._tipo = value; else need[el.dataset.needField] = value;
    });
    state.config.necesidades = (state.config.necesidades || []).map(normalizeNeed);
  }
  function validate() {
    const config = state.config;
    if (!Array.isArray(config.puestos) || !config.puestos.length) return "Añade al menos un puesto o función.";
    for (const [k, d] of Object.entries(config.horarioLocal?.dias || {})) {
      if (!d.abierto) continue;
      if (!d.apertura || !d.cierre) return `Completa la apertura y el cierre del ${dayNames[Number(k)-1]}.`;
      if (d.apertura === d.cierre) return `La apertura y el cierre del ${dayNames[Number(k)-1]} no pueden ser iguales. Si el local abre 24 horas, indica el horario mediante una excepción.`;
    }
    for (const n of config.necesidades || []) {
      if (!n.desde || !n.hasta || n.desde >= n.hasta) return "Revisa las franjas de cobertura: la hora de cierre debe ser posterior a la hora de inicio.";
      if (n.maximo != null && Number(n.maximo) < Number(n.minimo)) return "En una franja, el máximo no puede ser menor que el mínimo.";
      if (!n.puesto) return "Selecciona un puesto para cada franja de cobertura.";
      const kind = needKind(n);
      if (kind === "especial" && !isoDateValid(n.fecha)) return "Indica la fecha del día concreto en cada necesidad de ese tipo.";
      if (kind === "temporada" && (!isoDateValid(n.vigenteDesde) || !isoDateValid(n.vigenteHasta))) return "Indica la fecha de inicio y la de fin de cada temporada.";
      if (kind === "temporada" && n.vigenteHasta < n.vigenteDesde) return "En una temporada, la fecha de fin no puede ser anterior a la de inicio.";
      if (String(n.etiqueta || "").trim().length > 60) return "La etiqueta de una necesidad puede tener como mucho 60 caracteres.";
    }
    for (const s of config.plantillas || []) {
      if (!s.nombre || !s.codigo || !s.duracionesMinutos?.length || s.duracionesMinutos.length > 4) return "Completa el nombre, el código y los tramos de cada plantilla (máximo cuatro).";
    }
    return "";
  }
  async function save() {
    collect();
    const invalid = validate();
    if (invalid) return showNotice("warn", invalid);
    const client = getClient();
    if (!client) return showNotice("error", "La sesión de La Suite ya no está disponible. Recarga antes de guardar.");
    state.saving = true; state.notice = null; render();
    const payload = {
      p_empresa_id: empresaId,
      p_local_id: localId,
      p_revision_esperada: state.revision,
      p_zona_horaria: state.config.zonaHoraria || "Europe/Madrid",
      p_intervalo_cobertura_min: Number(state.config.intervaloCoberturaMin || 30),
      p_configuracion: { ...state.config, necesidades: (state.config.necesidades || []).map(needForServer) }
    };
    const { data, error } = await client.rpc("cp_guardar_config_local", payload);
    state.saving = false;
    if (error) {
      state.notice = { kind: "error", message: /function .* does not exist|schema cache|cp_guardar_config_local/i.test(error.message || "") ? "La base de datos de CUADRA PRO todavía no está activada en este entorno. Tus cambios siguen en esta pantalla, pero no se han guardado." : /revision_desactualizada/i.test(error.message || "") ? "Otra persona ha cambiado esta configuración. Pulsa recargar para ver la versión actual y vuelve a aplicar tus cambios." : "No se ha guardado la configuración. Comprueba el acceso al local y vuelve a intentarlo." };
      render(); return;
    }
    state.revision = Number(data?.revision || state.revision + 1);
    state.configDirty=false;
    state.notice = { kind: "ok", message: "Configuración guardada para este local." };
    render();
  }
  function openCell(employeeId,date){
    const employee=(state.team||[]).find((x)=>x.id===employeeId);const current=assignmentFor(employeeId,date);
    if(current?.bloqueado)return showNotice("warn","Este turno está bloqueado. Desbloquéalo en la gestión del cuadrante antes de editarlo.");
    state.editor={empleadoId:employeeId,fecha:date,nombre:employee?.nombre||"",estado:current?.estado||"asignado",comentario:current?.comentario||"",plantillaId:current?.plantillaId||null,bloqueado:!!current?.bloqueado,tramos:(current?.tramos||[]).map((t)=>({...t,horaInicio:String(t.inicioLocal||"").slice(11,16),horaFin:String(t.finLocal||"").slice(11,16),horaInicioOriginal:String(t.inicioLocal||"").slice(11,16),horaFinOriginal:String(t.finLocal||"").slice(11,16),instanteConservado:!!t.instanteConservado}))};
    if(state.editor.estado==="asignado"&&!state.editor.tramos.length)state.editor.tramos=[{horaInicio:"",horaFin:"",puestoId:employee?.puesto||""}];
    render();
  }
  function collectEditor(){
    const ed=state.editor;if(!ed)return;
    ed.estado=root.querySelector('[data-editor="estado"]')?.value||ed.estado;
    ed.comentario=root.querySelector('[data-editor="comentario"]')?.value||"";
    ed.bloqueado=!!root.querySelector('[data-editor="bloqueado"]')?.checked;
    root.querySelectorAll("[data-segment]").forEach((el)=>{const index=Number(el.dataset.index);if(!ed.tramos[index])return;const key=el.dataset.segment;ed.tramos[index][key==="inicio"?"horaInicio":key==="fin"?"horaFin":key]=el.value;});
  }
  function applyEditor(){
    collectEditor();const ed=state.editor;if(!ed)return;
    const status=ed.estado,comment=ed.comentario;
    const tramos=ed.tramos.map((t)=>({...t}));
    if(status==="asignado"){
      for(const t of tramos){if(!t.horaInicio||!t.horaFin)return showNotice("warn","Completa la entrada y salida de cada tramo.");if(t.horaInicio===t.horaFin)return showNotice("warn","La entrada y la salida no pueden coincidir.");}
      const sorted=tramos.map((t)=>{const next= t.horaFin<=t.horaInicio?addIsoDays(ed.fecha,1):ed.fecha;return {...t,start:`${ed.fecha}T${t.horaInicio}:00`,end:`${next}T${t.horaFin}:00`};}).sort((a,b)=>a.start.localeCompare(b.start));
      for(let i=1;i<sorted.length;i++)if(sorted[i].start<sorted[i-1].end)return showNotice("warn","Los tramos de una jornada no pueden solaparse.");
    }
    const normalized=tramos.map((t)=>{
      if(status!=="asignado")return t;
      const startTime=t.horaInicio,endTime=t.horaFin;
      const starts=`${ed.fecha}T${startTime}:00`;const endDate=endTime<=startTime?addIsoDays(ed.fecha,1):ed.fecha;
      const conservado=t.instanteConservado&&startTime===t.horaInicioOriginal&&endTime===t.horaFinOriginal;
      return {...t,inicioLocal:starts,finLocal:`${endDate}T${endTime}:00`,instanteConservado:conservado,minutosEfectivos:conservado?t.minutosEfectivos:null,puestoId:t.puestoId||null,pausaMinutos:Number(t.pausaMinutos)||0,pausaRemunerada:!!t.pausaRemunerada,aportaCobertura:t.aportaCobertura!==false};
    });
    const next={empleadoId:ed.empleadoId,fecha:ed.fecha,estado:status,comentario:comment,plantillaId:ed.plantillaId,bloqueado:!!ed.bloqueado,tramos:status==="asignado"?normalized:[]};
    const assignments=state.cuadrante?.asignaciones||[];const found=assignments.findIndex((a)=>a.empleadoId===ed.empleadoId&&a.fecha===ed.fecha);
    if(found>=0)assignments[found]=next;else assignments.push(next);
    state.cuadrante={...(state.cuadrante||{}),asignaciones:assignments,validacion:null};state.weekDirty=true;state.editor=null;state.notice=null;render();
  }
  async function saveWeek(){
    if(state.weekSaving)return;
    const invalid=validate();if(invalid)return showNotice("warn",invalid);
    if(!state.cuadrante)return;
    const client=getClient();if(!client)return showNotice("error","La sesión de La Suite ya no está disponible.");
    state.weekSaving=true;state.notice=null;render();
    let result;
    try {
      result=await client.rpc("cp_guardar_borrador",{
        p_empresa_id:empresaId,p_local_id:localId,p_fecha_inicio:state.weekStart,p_fecha_fin:addIsoDays(state.weekStart,6),
        p_cuadrante_id:state.cuadrante.cuadranteId,p_revision_esperada:Number(state.cuadrante.revision||0),
        p_asignaciones:(state.cuadrante.asignaciones||[]).map((a)=>({empleadoId:a.empleadoId,fecha:a.fecha,estado:a.estado,plantillaId:null,bloqueado:!!a.bloqueado,comentario:a.comentario||"",tramos:(a.tramos||[]).map((t)=>({...(t.instanteConservado&&t.inicio&&t.fin?{inicio:t.inicio,fin:t.fin}:{inicioLocal:t.inicioLocal,finLocal:t.finLocal}),pausaMinutos:t.pausaMinutos||0,pausaRemunerada:!!t.pausaRemunerada,aportaCobertura:t.aportaCobertura!==false,puestoId:t.puestoId||null,zonaId:t.zonaId||null}))}))
      });
    } catch {
      state.weekSaving=false;state.notice={kind:"error",message:"La conexión se interrumpió y no se ha podido confirmar el guardado. Recarga la semana antes de volver a guardar."};render();return;
    }
    state.weekSaving=false;
    if(result.error){const msg=/turno_bloqueado_modificado/i.test(result.error.message||"")?"Un turno bloqueado ha cambiado o desaparecido. Conserva su contenido o desbloquéalo explícitamente antes de sustituirlo.":/representacion_tramo_ambigua/i.test(result.error.message||"")?"El turno incluye dos formatos de hora incompatibles. Conserva una sola representación horaria y vuelve a guardar.":/hora_local_ambigua/i.test(result.error.message||"")?"Ese horario cae en la hora repetida del cambio estacional. Esta pantalla todavía no permite elegir entre las dos horas; conserva el horario anterior o usa otra hora.":/hora_local_inexistente/i.test(result.error.message||"")?"Ese horario no existe por el cambio al horario de verano. Elige otra hora.":/tramo_(inicio|fin)_fuera_de_fecha|duracion_o_fecha_invalida|pausa_supera_tramo/i.test(result.error.message||"")?"El tramo debe empezar en la fecha asignada, terminar ese día o al siguiente, durar como máximo 24 horas y tener una pausa que quepa en el tramo.":/necesidad_configuracion_invalida|necesidades_solapadas_ambiguas/i.test(result.error.message||"")?"Hay franjas con horas, puestos o límites inválidos, o dos necesidades que se solapan. Corrígelas en configuración.":/configuracion_local_requerida/i.test(result.error.message||"")?"Configura y guarda primero los horarios básicos de este local.":/revision_desactualizada/i.test(result.error.message||"")?"Otra persona guardó una versión más reciente. Recarga esta semana antes de volver a guardar.":/version_publicada_no_editable/i.test(result.error.message||"")?"La versión publicada es de consulta. La creación de una nueva versión todavía no está disponible.":"No se ha podido guardar el borrador. Revisa que la migración esté activa y que el equipo pertenezca a este local.";state.notice={kind:"error",message:msg};render();return;}
    const saved=result.data||{};const reds=Number(saved.resumen?.rojo??(saved.conflictos||[]).filter(c=>severityOf(c)==="rojo").length);const pending=saved.pendientes||[];
    const savedMessage=reds?`Borrador v${saved.revision} guardado con ${reds} ${reds===1?"problema que impide":"problemas que impiden"} publicar. Revísalos en «Impiden publicar».`:`Borrador v${saved.revision} guardado sin ningún problema que impida publicar.${pending.length?` Pendiente: ${joinList(pending)}.`:""}`;
    const savedKind=reds?"error":pending.length?"warn":"ok";
    state.weekDirty=false;
    state.weekSaving=false;
    await loadWeek();
    state.notice={kind:savedKind,message:savedMessage};render();
  }
  function handleChange(event) {
    const el = event.target;
    if(state.view==="rules"&&collectRulesInput(el))return;
    if(el.dataset.contractSelect!=null){selectContract();return;}
    if(el.dataset.bind!=null||el.dataset.shiftField!=null||el.dataset.shiftSegments!=null||el.dataset.shiftTime!=null||el.dataset.shiftOffset!=null||el.dataset.needField!=null)state.configDirty=true;
    if(el.dataset.editor==="estado"){collectEditor();render();return;}
    if(el.dataset.needField==="tipo"){collect();render();return;}
    if(el.dataset.mapaPuesto!=null){state.mapPuesto=el.value;render();return;}
    if(el.dataset.tolerancia!=null){state.toleranceForm={...(state.toleranceForm||{}),[el.dataset.tolerancia]:el.value};return;}
    if(el.dataset.horasSoloAlertas!=null){state.hoursOnlyAlerts=!!el.checked;render();return;}
    if(el.dataset.shiftSegments!=null){collect();render();return;}
    if (el.dataset.bind === "day-open") {
      setDay(el.dataset.day, "abierto", el.checked);
      render();
    }
  }
  function handleClick(event) {
    const view=event.target.closest("[data-view]");
    if(view){state.notice=null;if(view.dataset.view==="week"){state.weekStart=mondayIso(new Date(`${state.weekStart}T12:00:00`));loadWeek();}else if(view.dataset.view==="rules"){loadRules();}else if(view.dataset.view==="hours"){loadHours({keepMessage:false});}else{state.view="setup";render();}return;}
    const step = event.target.closest("[data-step]");
    if (step) { collect(); state.step = Number(step.dataset.step); state.notice = null; render(); return; }
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    if(state.view==="self")collectOwnForm();
    if(action==="marco-guardar"){saveMarco();return;}
    if(action==="marco-retirar"){retireMarco(button.dataset.id);return;}
    if(action==="regla-guardar"){const card=button.closest("[data-regla-codigo]");if(card)saveRule(card.dataset.reglaCodigo);return;}
    if(action==="regla-editar"){editRule(button.closest("[data-regla-codigo]"),button.dataset.id);return;}
    if(action==="regla-cancelar"){const card=button.closest("[data-regla-codigo]");if(card&&state.ruleForms)delete state.ruleForms[card.dataset.reglaCodigo];render();return;}
    if(action==="regla-referencia"){const card=button.closest("[data-regla-codigo]");if(card)useReference(card.dataset.reglaCodigo);return;}
    if(action==="send-request"){sendOwnRequest();return;}
    if(action==="withdraw-request"){withdrawOwnRequest(button.dataset.request);return;}
    if(action==="apply-absences"){applyAbsencesToDraft();return;}
    if(action==="approve-request"){resolveRequest(button.dataset.request,"aprobar");return;}
    if(action==="reject-request"){openReject(button.dataset.request);return;}
    if(action==="close-reject"){state.rejectEditor=null;render();return;}
    if(action==="confirm-reject"){confirmReject();return;}
    if(action==="find-substitute"){findSubstitute(button.dataset.request);return;}
    if(action==="own-week-prev"||action==="own-week-next"){state.weekStart=addIsoDays(state.weekStart,action==="own-week-prev"?-7:7);loadOwnSchedule();return;}
    if(action==="own-week-now"){state.weekStart=mondayIso(new Date());loadOwnSchedule();return;}
    if(action==="edit-availability"){openAvailability(button.dataset.employee);return;}
    if(action==="edit-contract"){openContract(button.dataset.employee);return;}
    if(action==="new-contract-term"){newContractTerm();return;}
    if(action==="close-contract"){state.contractRequestSeq++;state.contractEditor=null;render();return;}
    if(action==="save-contract"){saveContract();return;}
    if(action==="close-availability"){state.availabilityEditor=null;state.notice=null;render();return;}
    if(action==="add-availability"){collectAvailability();state.availabilityEditor.rules.push({tipo:"obligatoria",diaSemana:1,fecha:"",disponible:false,minutoInicio:null,minutoFin:null,finDiaSiguiente:false,vigenteDesde:"",vigenteHasta:""});render();return;}
    if(action==="delete-availability"){collectAvailability();state.availabilityEditor.rules.splice(Number(button.dataset.index),1);render();return;}
    if(action==="save-availability"){saveAvailability();return;}
    if(action==="edit-qualifications"){openQualifications(button.dataset.employee);return;}
    if(action==="close-qualifications"){state.qualificationEditor=null;render();return;}
    if(action==="save-qualifications"){saveQualifications();return;}
    if(action==="revalidate-week"){revalidateWeek();return;}
    if(action==="find-alternatives"){openCoverageAlternatives(Number(button.dataset.index));return;}
    if(action==="find-substitute-segment"){openSubstituteAlternatives(Number(button.dataset.index));return;}
    if(action==="close-alternatives"){closeAlternatives();return;}
    if(action==="alternative-pick"){pickAlternative(button.dataset.employee);return;}
    if(action==="save-tolerance"){saveTolerance();return;}
    if(action==="hours-prev"||action==="hours-next"){state.hoursWeekStart=addIsoDays(state.hoursWeekStart||mondayIso(new Date()),action==="hours-prev"?-7:7);loadHours({keepMessage:false});return;}
    if(action==="hours-now"){state.hoursWeekStart=mondayIso(new Date());loadHours({keepMessage:false});return;}
    if(action==="publish-week"){openPublish();return;}
    if(action==="publish-cancel"){closePublish();return;}
    if(action==="publish-confirm"){publishWeek();return;}
    if(action==="notice-read"){markOwnNotices([button.dataset.avisoId]);return;}
    if(action==="notice-read-all"){markOwnNotices((state.ownNotices||[]).map((a)=>a.id));return;}
    if(action==="notice-open-week"){const a=(state.ownNotices||[]).find((x)=>x.id===button.dataset.avisoId);if(a?.fechaInicio){state.weekStart=mondayIso(new Date(`${String(a.fechaInicio).slice(0,10)}T12:00:00`));loadOwnSchedule();}return;}
    if(action==="generate-proposal"){generateProposal();return;}
    if(action==="generate-empty-proposal"){generateProposal({onlyEmpty:true});return;}
    if(action==="accept-proposal"){acceptProposal();return;}
    if(action==="load-proposal"){loadProposalIntoDraft();return;}
    if(action==="week-prev"||action==="week-next"){invalidateProposal();state.weekStart=addIsoDays(state.weekStart,action==="week-prev"?-7:7);loadWeek();return;}
    if(action==="week-now"){invalidateProposal();state.weekStart=mondayIso(new Date());loadWeek();return;}
    if(action==="edit-cell"){invalidateProposal();openCell(button.dataset.employee,button.dataset.date);return;}
    if(action==="unlock-cell"){const assignment=assignmentFor(button.dataset.employee,button.dataset.date);if(assignment?.bloqueado){assignment.bloqueado=false;state.weekDirty=true;invalidateProposal();state.notice={kind:"warn",message:"Turno desbloqueado en el borrador. Guarda para confirmar el cambio antes de editar o regenerar."};render();}return;}
    if(action==="close-editor"){state.editor=null;state.notice=null;render();return;}
    if(action==="add-segment"){collectEditor();state.editor.tramos.push({horaInicio:"",horaFin:"",puestoId:""});render();return;}
    if(action==="delete-segment"){collectEditor();state.editor.tramos.splice(Number(button.dataset.index),1);if(!state.editor.tramos.length)state.editor.tramos.push({horaInicio:"",horaFin:"",puestoId:""});render();return;}
    if(action==="apply-cell"){invalidateProposal();applyEditor();return;}
    if(action==="remove-cell"){const ed=state.editor;state.cuadrante.asignaciones=(state.cuadrante.asignaciones||[]).filter((a)=>!(a.empleadoId===ed.empleadoId&&a.fecha===ed.fecha));state.cuadrante.validacion=null;state.weekDirty=true;state.editor=null;render();return;}
    if(action==="save-week"){saveWeek();return;}
    if (action === "save") { save(); return; }
    if (action === "prev" || action === "next") { collect(); state.step = Math.max(0, Math.min(2, state.step + (action === "next" ? 1 : -1))); state.notice = null; render(); return; }
    if (action === "add-shift") {
      state.configDirty=true;
      collect(); state.config.plantillas.push({ id: `personalizado-${Date.now()}`, nombre: "Nuevo turno", codigo: "NUE", duracionesMinutos: [240], color: "#2d8e80" }); render(); return;
    }
    if (action === "delete-shift") { state.configDirty=true;collect(); state.config.plantillas.splice(Number(button.dataset.index), 1); render(); return; }
    if (action === "add-need") {
      state.configDirty=true;
      collect(); const firstRole = state.config.puestos?.[0] || ""; state.config.necesidades.push({ diaSemana: 1, puesto: firstRole, desde: "", hasta: "", minimo: 1, maximo: null }); render(); return;
    }
    if (action === "delete-need") { state.configDirty=true;collect(); state.config.necesidades.splice(Number(button.dataset.index), 1); render(); }
  }

  root.addEventListener("change", handleChange);
  root.addEventListener("click", handleClick);
  load();
})();

