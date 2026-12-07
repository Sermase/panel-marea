// Marco Familia · Apps Script (versión 2)
// Entrega fotos de Drive, agenda de Google Calendar y mensajes de la familia; recibe mensajes, fotos, vídeos y citas.
// Implementar → Gestionar implementaciones → lápiz → Versión nueva → Implementar (así la URL no cambia).
// LAS CLAVES SOLO SE ESCRIBEN AQUÍ, EN APPS SCRIPT. NUNCA EN GITHUB.

const FOLDER_ID = '1oCFWb_3293H2AyGkKEHOyRJhokQNbPDS';
const CALENDARIOS = ['primary'];
const CLAVE = 'PON_AQUI_TU_CLAVE';                 // la del marco: lo ve todo
const CLAVE_FAMILIA = 'PON_AQUI_LA_CLAVE_FAMILIA'; // la de la web "Enviar al marco": manda cosas y gestiona la agenda

function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function rol(k) {
  if (k && k === CLAVE && CLAVE.indexOf('PON_AQUI') < 0) return 'marco';
  if (k && k === CLAVE_FAMILIA && CLAVE_FAMILIA.indexOf('PON_AQUI') < 0) return 'familia';
  return '';
}

function doGet(e) {
  const p = (e && e.parameter) || {}, r = rol(p.k);
  if (!r) return json({ error: 'no autorizado' });
  try {
    if (p.accion === 'cita') return json(nuevaCita(p.titulo, p.fecha, p.hora));
    if (p.accion === 'borrarCita') return json(borrarCita(p.id));
    if (p.accion === 'mensaje') return json(guardarMensaje({ de: p.de, texto: p.texto, video: p.video }));
    if (p.accion === 'borrarMensaje') return json(borrarMensaje(p.id));
    return json({ photos: r === 'marco' ? fotos() : [], events: eventos(), mensajes: mensajes(), updated: new Date().toISOString() });
  } catch (err) { return json({ error: String(err) }); }
}

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents), r = rol(d.k);
    if (!r) return json({ error: 'no autorizado' });
    if (d.accion === 'foto') {
      const f = (d.fecha || Utilities.formatDate(new Date(), 'Europe/Madrid', 'yyyy-MM-dd')).replace(/-/g, '');
      const nombre = f + '_' + Utilities.formatDate(new Date(), 'Europe/Madrid', 'HHmmss') + '_' + String(d.de || 'familia').replace(/[^\wáéíóúñÁÉÍÓÚÑ]/g, '') + '.jpg';
      const blob = Utilities.newBlob(Utilities.base64Decode(d.data), 'image/jpeg', nombre);
      const file = DriveApp.getFolderById(FOLDER_ID).createFile(blob);
      if (d.texto || d.de) guardarMensaje({ de: d.de, texto: d.texto || '', foto: 'https://lh3.googleusercontent.com/d/' + file.getId() + '=w1600' });
      return json({ ok: true });
    }
    return json({ error: 'acción desconocida' });
  } catch (err) { return json({ error: String(err) }); }
}

/* ---------- Fotos: fecha sacada del nombre (20261011_...) o del año de la subcarpeta ("1985 Boda") ---------- */
function fechaDe(nombre) {
  const m = /((?:19|20)\d{2})[-_]?(\d{2})[-_]?(\d{2})/.exec(nombre);
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return m[1] + '-' + m[2] + '-' + m[3];
  return null;
}
function fotos() {
  const out = [];
  const add = (folder, anioCarpeta) => {
    const files = folder.getFiles();
    while (files.hasNext()) {
      const f = files.next(), m = f.getMimeType(), id = f.getId();
      let date = fechaDe(f.getName());
      if (!date && anioCarpeta) date = anioCarpeta + '-07-01';
      if (m.indexOf('image/') === 0) out.push({ type: 'image', url: 'https://lh3.googleusercontent.com/d/' + id + '=w1600', date: date });
      else if (m.indexOf('video/') === 0) out.push({ type: 'video', url: 'https://drive.google.com/uc?export=download&id=' + id, date: date });
    }
  };
  const root = DriveApp.getFolderById(FOLDER_ID);
  add(root, null);
  const subs = root.getFolders();
  while (subs.hasNext()) { const s = subs.next(), y = /((?:19|20)\d{2})/.exec(s.getName()); add(s, y ? y[1] : null); }
  return out;
}

/* ---------- Agenda ---------- */
function eventos() {
  const now = new Date(), ini = new Date(now.getFullYear(), now.getMonth(), 1), end = new Date(now);
  end.setDate(end.getDate() + 120);
  const out = [];
  CALENDARIOS.forEach(function (cid) {
    const cal = cid === 'primary' ? CalendarApp.getDefaultCalendar() : CalendarApp.getCalendarById(cid);
    if (!cal) return;
    cal.getEvents(ini, end).forEach(function (e) {
      out.push({ id: e.getId(), title: e.getTitle(), start: e.getStartTime().toISOString(), allDay: e.isAllDayEvent() });
    });
  });
  return out.sort(function (a, b) { return a.start < b.start ? -1 : 1; });
}
function nuevaCita(titulo, fecha, hora) {
  titulo = String(titulo || '').slice(0, 120);
  if (!titulo || !/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return { error: 'faltan datos' };
  const cal = CalendarApp.getDefaultCalendar(), p = fecha.split('-').map(Number);
  if (hora && /^\d{2}:\d{2}$/.test(hora)) {
    const h = hora.split(':').map(Number), ini = new Date(p[0], p[1] - 1, p[2], h[0], h[1]);
    cal.createEvent(titulo, ini, new Date(ini.getTime() + 3600000));
  } else cal.createAllDayEvent(titulo, new Date(p[0], p[1] - 1, p[2]));
  return { ok: true };
}
function borrarCita(id) { const ev = CalendarApp.getDefaultCalendar().getEventById(id); if (!ev) return { error: 'no existe' }; ev.deleteEvent(); return { ok: true }; }

/* ---------- Mensajes (se guardan en las propiedades del script; los 25 últimos, máximo 30 días) ---------- */
function mensajes() {
  const all = JSON.parse(PropertiesService.getScriptProperties().getProperty('MENSAJES') || '[]');
  return all.filter(function (x) { return Date.now() - new Date(x.fecha).getTime() < 30 * 864e5; });
}
function guardarMensajes(list) {
  let s = JSON.stringify(list.slice(-25));
  while (s.length > 8500 && list.length) { list.shift(); s = JSON.stringify(list.slice(-25)); }
  PropertiesService.getScriptProperties().setProperty('MENSAJES', s);
}
function guardarMensaje(m) {
  const yt = /(?:youtu\.be\/|[?&]v=|shorts\/|embed\/)([\w-]{11})/.exec(String(m.video || m.texto || ''));
  const msg = { id: String(Date.now()), de: String(m.de || 'Familia').slice(0, 30), texto: String(m.texto || '').replace(/https?:\/\/\S*youtu\S*/g, '').trim().slice(0, 300), fecha: new Date().toISOString() };
  if (yt) msg.video = yt[1];
  if (m.foto) msg.foto = m.foto;
  if (!msg.texto && !msg.video && !msg.foto) return { error: 'mensaje vacío' };
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try { const list = mensajes(); list.push(msg); guardarMensajes(list); } finally { lock.releaseLock(); }
  return { ok: true };
}
function borrarMensaje(id) {
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try { guardarMensajes(mensajes().filter(function (x) { return x.id !== id; })); } finally { lock.releaseLock(); }
  return { ok: true };
}
