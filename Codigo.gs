// Panel Marea · Apps Script: entrega fotos de una carpeta de Drive y tu agenda de Google Calendar
// 1) script.google.com → Nuevo proyecto → pega esto
// 2) Cambia FOLDER_ID por el ID de tu carpeta (lo que va tras /folders/ en la URL)
// 3) Implementar → Nueva implementación → Aplicación web → Ejecutar como: Yo · Acceso: Cualquier usuario
// 4) Copia la URL /exec y pégala en CONFIG.appsScriptUrl del panel
// La carpeta debe estar compartida como "Cualquier persona con el enlace: lector" para que el marco pueda ver las fotos.

const FOLDER_ID = '1oCFWb_3293H2AyGkKEHOyRJhokQNbPDS';
const CALENDARIOS = ['primary']; // añade otros IDs de calendario si quieres

function doGet() {
  const out = { photos: [], events: [], updated: new Date().toISOString() };

  const files = DriveApp.getFolderById(FOLDER_ID).getFiles();
  while (files.hasNext()) {
    const f = files.next(), m = f.getMimeType(), id = f.getId();
    if (m.indexOf('image/') === 0) out.photos.push({ type: 'image', url: 'https://lh3.googleusercontent.com/d/' + id + '=w1600' });
    else if (m.indexOf('video/') === 0) out.photos.push({ type: 'video', url: 'https://drive.google.com/uc?export=download&id=' + id });
  }

  const now = new Date(), ini = new Date(now.getFullYear(), now.getMonth(), 1); // desde el día 1 del mes
  const end = new Date(now); end.setDate(end.getDate() + 60); // hasta dentro de 2 meses
  CALENDARIOS.forEach(function (cid) {
    const cal = cid === 'primary' ? CalendarApp.getDefaultCalendar() : CalendarApp.getCalendarById(cid);
    if (!cal) return;
    cal.getEvents(ini, end).forEach(function (e) {
      out.events.push({ title: e.getTitle(), start: e.getStartTime().toISOString(), allDay: e.isAllDayEvent(), color: cal.getColor() });
    });
  });
  out.events.sort(function (a, b) { return a.start < b.start ? -1 : 1; });

  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
