/* Común al aula del alumno y al panel del profesor */
var AULA_URL = "https://rzfdamliopsvtfsgaxvj.supabase.co";
var AULA_CLAVE = "sb_publishable_poJBQ-aBizixp2F_oBT9Sg_m9V046XS"; /* clave pública: los datos los protegen las reglas de la base de datos */
var sb = supabase.createClient(AULA_URL, AULA_CLAVE, { auth: { persistSession: true, detectSessionInUrl: true, flowType: "implicit" } });

function $(s){ return document.querySelector(s); }
function esc(s){
  return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
function capitalizar(s){ return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
var DIAS = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
var MESES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
function fecha(v){ return v ? new Date(v) : null; }
function fmtFecha(d){
  if(!d) return "fecha por concretar";
  var m = d.getMinutes();
  var anio = d.getFullYear() !== new Date().getFullYear() ? " de " + d.getFullYear() : "";
  return DIAS[d.getDay()] + " " + d.getDate() + " de " + MESES[d.getMonth()] + anio + " a las " + d.getHours() + ":" + (m < 10 ? "0" + m : m);
}
function fmtDia(d){
  if(!d) return "";
  var anio = d.getFullYear() !== new Date().getFullYear() ? " de " + d.getFullYear() : "";
  return d.getDate() + " de " + MESES[d.getMonth()] + anio;
}
function aInput(d){
  if(!d) return "";
  function p(n){ return (n < 10 ? "0" : "") + n; }
  return d.getFullYear() + "-" + p(d.getMonth()+1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
}
function deInput(v){ if(!v) return null; var d = new Date(v); return isNaN(d.getTime()) ? null : d; }
function mostrar(sel, texto, ok){
  var e = $(sel); if(!e) return;
  e.textContent = texto; e.className = "msg " + (ok ? "ok" : "error"); e.classList.toggle("hidden", !texto);
}
function esUrl(v){ try { var u = new URL(v); return u.protocol === "https:"; } catch(e){ return false; } }
var EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
function notaValida(v){
  v = String(v == null ? "" : v).trim().replace(".", ",");
  if(v === "") return "";
  if(!/^\d{1,2}(,\d{1,2})?$/.test(v)) return null;
  var n = Number(v.replace(",", "."));
  return (n < 0 || n > 10) ? null : v.replace(/,0+$/, "").replace(/(,\d)0$/, "$1");
}
function enlaceArchivo(path){
  return sb.storage.from("tareas").createSignedUrl(path, 900).then(function(r){ return r.data ? r.data.signedUrl : null; });
}
/* mensajes de error de Supabase en cristiano */
function textoError(err){
  var m = (err && (err.message || err.error_description || err.error)) || String(err || "");
  if(/Invalid login credentials/i.test(m)) return "Correo o contraseña incorrectos.";
  if(/Email not confirmed/i.test(m)) return "Todavía no has activado tu acceso: usa el enlace de la invitación.";
  if(/rate limit|too many/i.test(m)) return "Demasiados intentos seguidos. Espera unos minutos.";
  if(/should be at least|weak/i.test(m)) return "La contraseña tiene que tener al menos 8 caracteres.";
  if(/same.*password|different from the old/i.test(m)) return "La contraseña nueva tiene que ser distinta de la anterior.";
  if(/Failed to fetch|NetworkError/i.test(m)) return "No hay conexión. Revisa internet y vuelve a intentarlo.";
  return "Algo ha fallado: " + m;
}

/* Exámenes PAU oficiales por comunidad, comprobados el 29-12-2026 */
var COMUNIDADES = ["Andalucía","Aragón","Asturias","Baleares","Canarias","Cantabria",
  "Castilla-La Mancha","Castilla y León","Cataluña","Ceuta","Comunidad Valenciana",
  "Extremadura","Galicia","La Rioja","Madrid","Melilla","Murcia","Navarra","País Vasco"];
var NOTA_PAU_GENERAL = "Busca Química en cada convocatoria y descarga el examen y sus criterios de corrección.";
var CONSEJO_PAU = "Empieza por los más recientes, desde 2025 cuando los haya, hazlo con reloj y sin apuntes, corrígete con los criterios y apunta el error que cometas con su día del libro.";
var ANDALUCIA_PAU = {
  organismo: "Distrito Único Andaluz",
  url: "https://www.juntadeandalucia.es/economiaconocimientoempresasyuniversidad/sguit/?q=grados&d=g_b_examenes_anteriores.php",
  nota: NOTA_PAU_GENERAL
};
var MATERIAL_PAU = {
  "Andalucía": ANDALUCIA_PAU,
  "Aragón": { organismo: "Universidad de Zaragoza", url: "https://academico.unizar.es/acceso-admision-grado/pau/exame", nota: NOTA_PAU_GENERAL },
  "Asturias": { organismo: "Universidad de Oviedo", url: "https://www.uniovi.es/estudia/grados/sobrelosgrados/pau", nota: NOTA_PAU_GENERAL },
  "Baleares": { organismo: "Universitat de les Illes Balears", url: "https://estudis.uib.cat/estudis-de-grau/Com-hi-pots-accedir/acces/batxiller/materies/quimica/", nota: "Es la página de la materia de Química, en catalán. Descarga el examen y sus criterios de corrección en cada convocatoria." },
  "Canarias": { organismo: "Gobierno de Canarias", url: "https://www.gobiernodecanarias.org/educacion/web/bachillerato/pau/pau/examenes-recursos-coordin-materias/materias-pau/quimica/recursos/", nota: "Es la página de recursos de Química. Busca el examen de cada convocatoria y sus criterios de corrección." },
  "Cantabria": { organismo: "Universidad de Cantabria", url: "https://web.unican.es/admision/pau/materias-de-la-pau/detalle?cod=QUIMICA", nota: "Es la página de la materia de Química. Busca el examen de cada convocatoria y sus criterios de corrección." },
  "Castilla-La Mancha": { organismo: "Universidad de Castilla-La Mancha", url: "https://www.uclm.es/perfiles/preuniversitario/orientadores/coordinacionmaterias", nota: "Es la página de coordinación de materias del curso, no un archivo de exámenes. Entra en Química para ver lo que se publica de este curso." },
  "Castilla y León": { organismo: "Junta de Castilla y León", url: "https://www.educa.jcyl.es/universidad/es/servicio-ensenanza-universitaria/acceso-universidades-publicas-castilla-leon", nota: "Es el portal de acceso a las universidades públicas de Castilla y León, no un archivo de exámenes. Busca allí la PAU del curso y, dentro, Química con sus criterios." },
  "Cataluña": { organismo: "Canal Universitats", url: "https://universitats.gencat.cat/es/pau/index.html", nota: NOTA_PAU_GENERAL },
  "Ceuta": { organismo: "Distrito Único Andaluz", url: ANDALUCIA_PAU.url, nota: "Ceuta se examina con el Distrito Único Andaluz, así que es el mismo enlace oficial que Andalucía. " + NOTA_PAU_GENERAL },
  "Comunidad Valenciana": { organismo: "Generalitat Valenciana", url: "https://universitats.gva.es/es/prova-acces-universitat-pau", nota: NOTA_PAU_GENERAL },
  "Extremadura": { organismo: "Universidad de Extremadura", url: "https://vrestudiantes.unex.es/funciones/coordinacion-ebau/", nota: NOTA_PAU_GENERAL },
  "Galicia": { organismo: "CiUG", url: "https://ciug.gal/pau/exames", nota: "Archivo de exámenes de la CiUG, hasta 2024 en la comprobación del 29 de diciembre de 2026. Busca Química y descarga el examen y sus criterios de corrección." },
  "La Rioja": { organismo: "Universidad de La Rioja", url: "https://www.unirioja.es/administracion-y-servicios/oficina-del-estudiante/pau/examenes-y-criterios/", nota: NOTA_PAU_GENERAL },
  "Madrid": { organismo: "Universidad Carlos III de Madrid, distrito único", url: "https://www.uc3m.es/pruebasacceso/modelos-examenes&idioma=es", nota: "Madrid es distrito único y los modelos y exámenes se publican en común. Busca Química en cada convocatoria y descarga el examen y sus criterios de corrección." },
  "Melilla": { organismo: "Distrito Único Andaluz", url: ANDALUCIA_PAU.url, nota: "Melilla se examina con el Distrito Único Andaluz, así que es el mismo enlace oficial que Andalucía. " + NOTA_PAU_GENERAL },
  "Murcia": { organismo: "Universidad de Murcia", url: "https://www.um.es/web/estudios/acceso/estudiantes-bachillerato-y-ciclos-formativos/materias-y-coordinadores/quimica/examenes-anteriores", nota: "Son los exámenes anteriores de Química. Descarga el examen y sus criterios de corrección en cada convocatoria." },
  "Navarra": { organismo: "Universidad Pública de Navarra", url: "https://www.unavarra.es/sites/estudios/acceso-y-admision/evau-para-estudiantes.html", guia: "https://www2.unavarra.es/gesadj/Estudios/acceso_matricula/PAU/Asignaturas_CAS/Quimica_es.pdf", nota: "La página oficial de acceso y exámenes de la UPNA, y además la guía oficial de Química en PDF. " + NOTA_PAU_GENERAL },
  "País Vasco": { organismo: "UPV/EHU", url: "https://www.ehu.eus/es/web/unibertsitaterako-sarbidea/vias-de-acceso/bachillerato-y-ciclos-formativos-de-grado-superior/pau/nuevos-modelos-examenes", nota: "Son los modelos oficiales de examen de la UPV/EHU. Busca Química y descarga el modelo y sus criterios de corrección." }
};
