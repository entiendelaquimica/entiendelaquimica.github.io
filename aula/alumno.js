/* Aula del alumno (la familia entra con la misma cuenta) */
(function(){
  "use strict";
  var MIN_CLAVE = 8;
  var hashInicial = window.__hashInicial || "";
  var datos = null; /* lo que se ha cargado del aula */

  function vista(id){
    ["cargando","vista-entrar","vista-clave","vista-inactivo","vista-aula"].forEach(function(v){
      $("#" + v).classList.toggle("hidden", v !== id);
    });
    window.scrollTo(0, 0);
  }

  /* ---------- arranque ---------- */
  async function iniciar(){
    var tipo = (hashInicial.match(/type=(invite|recovery|signup|magiclink)/) || [])[1];
    var fallo = (hashInicial.match(/error_description=([^&]+)/) || [])[1];
    var r = await sb.auth.getSession();
    var sesion = r.data && r.data.session;
    if(sesion && (tipo === "invite" || tipo === "recovery" || tipo === "signup")){
      $("#clave-titulo").textContent = tipo === "recovery" ? "Pon una contraseña nueva" : "Crea tu contraseña";
      $("#clave-intro").textContent = tipo === "recovery"
        ? "Después entrarás con tu correo y esta contraseña nueva."
        : "Es la que usarás a partir de ahora para entrar con tu correo.";
      vista("vista-clave");
      $("#clave-nueva").focus();
      return;
    }
    if(sesion){ return cargarAula(); }
    vista("vista-entrar");
    if(fallo){
      mostrar("#entrar-msg", /expired|invalid/i.test(decodeURIComponent(fallo))
        ? "Ese enlace ya no vale: ha caducado o ya se usó. Si tenías que crear tu contraseña, pide a David una invitación nueva; si la habías olvidado, usa «He olvidado mi contraseña»."
        : "No se ha podido abrir el enlace. Pide uno nuevo.", false);
    }
  }

  /* ---------- entrar ---------- */
  $("#form-entrar").addEventListener("submit", async function(ev){
    ev.preventDefault();
    var email = $("#entrar-email").value.trim().toLowerCase(), clave = $("#entrar-clave").value;
    if(!EMAIL_RE.test(email) || !clave) return mostrar("#entrar-msg", "Escribe tu correo y tu contraseña.", false);
    $("#entrar-btn").disabled = true;
    var r = await sb.auth.signInWithPassword({ email: email, password: clave });
    $("#entrar-btn").disabled = false;
    $("#entrar-clave").value = "";
    if(r.error) return mostrar("#entrar-msg", textoError(r.error), false);
    mostrar("#entrar-msg", "", true);
    cargarAula();
  });

  $("#olvido-abrir").addEventListener("click", function(){
    var f = $("#form-olvido"); f.classList.toggle("hidden");
    if(!f.classList.contains("hidden")){ $("#olvido-email").value = $("#entrar-email").value; $("#olvido-email").focus(); }
  });
  $("#form-olvido").addEventListener("submit", async function(ev){
    ev.preventDefault();
    var email = $("#olvido-email").value.trim().toLowerCase();
    if(!EMAIL_RE.test(email)) return mostrar("#olvido-msg", "Escribe un correo válido.", false);
    var r = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + "/aula/" });
    if(r.error && /rate|too many/i.test(r.error.message)) return mostrar("#olvido-msg", textoError(r.error), false);
    /* respuesta neutra: no se dice si el correo existe */
    mostrar("#olvido-msg", "Si ese correo tiene un aula activa, te llegará un enlace para poner una contraseña nueva. Mira también en spam.", true);
  });

  /* ---------- crear o renovar la contraseña ---------- */
  $("#form-clave").addEventListener("submit", async function(ev){
    ev.preventDefault();
    var a = $("#clave-nueva").value, b = $("#clave-repe").value;
    if(a.length < MIN_CLAVE) return mostrar("#clave-msg", "La contraseña tiene que tener al menos " + MIN_CLAVE + " caracteres.", false);
    if(a !== b) return mostrar("#clave-msg", "Las dos contraseñas no coinciden.", false);
    var r = await sb.auth.updateUser({ password: a });
    $("#clave-nueva").value = ""; $("#clave-repe").value = "";
    if(r.error) return mostrar("#clave-msg", textoError(r.error), false);
    history.replaceState(null, "", location.pathname);
    cargarAula();
  });

  /* ---------- cambiar la contraseña desde dentro ---------- */
  $("#form-cambiar").addEventListener("submit", async function(ev){
    ev.preventDefault();
    var actual = $("#cambiar-actual").value, a = $("#cambiar-nueva").value, b = $("#cambiar-repe").value;
    if(a.length < MIN_CLAVE) return mostrar("#cambiar-msg", "La contraseña nueva tiene que tener al menos " + MIN_CLAVE + " caracteres.", false);
    if(a !== b) return mostrar("#cambiar-msg", "Las dos contraseñas nuevas no coinciden.", false);
    var u = await sb.auth.getUser();
    var email = u.data && u.data.user ? u.data.user.email : "";
    var comprobar = await sb.auth.signInWithPassword({ email: email, password: actual });
    if(comprobar.error) { $("#cambiar-actual").value = ""; return mostrar("#cambiar-msg", "La contraseña actual no es correcta. No se ha cambiado nada.", false); }
    var r = await sb.auth.updateUser({ password: a });
    ["#cambiar-actual","#cambiar-nueva","#cambiar-repe"].forEach(function(s){ $(s).value = ""; });
    if(r.error) return mostrar("#cambiar-msg", textoError(r.error), false);
    mostrar("#cambiar-msg", "Contraseña cambiada.", true);
  });

  document.addEventListener("click", async function(ev){
    if(!ev.target.closest || !ev.target.closest("[data-salir]")) return;
    await sb.auth.signOut();
    datos = null;
    $("#entrar-email").value = "";
    vista("vista-entrar");
  });

  /* ---------- cargar el aula ---------- */
  async function cargarAula(){
    vista("cargando");
    var u = await sb.auth.getUser();
    if(!u.data || !u.data.user){ return vista("vista-entrar"); }
    var p = await sb.from("perfiles").select("rol,alumno_id").eq("id", u.data.user.id).maybeSingle();
    if(p.data && p.data.rol === "profesor"){ location.href = "/aula/panel/"; return; }
    if(!p.data || !p.data.alumno_id){ return vista("vista-inactivo"); }
    var a = await sb.from("alumnos").select("*").eq("id", p.data.alumno_id).maybeSingle();
    if(a.error){ vista("vista-entrar"); return mostrar("#entrar-msg", textoError(a.error), false); }
    if(!a.data){ return vista("vista-inactivo"); }
    var id = a.data.id;
    var res = await Promise.all([
      sb.from("clases").select("*").eq("alumno_id", id).order("numero"),
      sb.from("tareas").select("*").eq("alumno_id", id),
      sb.from("tarea_archivos").select("*").eq("alumno_id", id).order("creado"),
      sb.from("errores").select("*").eq("alumno_id", id).order("creado"),
      sb.from("simulacros").select("*").eq("alumno_id", id).order("orden"),
      sb.from("cancelaciones").select("*").eq("alumno_id", id).order("creado"),
      sb.from("ajustes").select("valor").eq("clave", "libro_url").maybeSingle()
    ]);
    var archivos = res.splice(2, 1)[0].data || [];
    var u = await sb.auth.getUser();
    datos = {
      alumno: a.data, clases: res[0].data || [], tareas: res[1].data || [], errores: res[2].data || [],
      simulacros: res[3].data || [], cancelaciones: res[4].data || [], libro: res[5].data ? res[5].data.valor : "", archivos: archivos,
      email: u.data && u.data.user ? u.data.user.email : a.data.email
    };
    pintar();
    vista("vista-aula");
  }

  /* ---------- añadir la próxima clase al calendario ---------- */
  function pintarCalendario(a, prox){
    var caja = $("#cal-links");
    if(!a.proxima){ caja.classList.add("hidden"); return; }
    var ini = new Date(a.proxima), fin = new Date(ini.getTime() + 60 * 60 * 1000);
    var z = function(d){ return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); };
    var titulo = "Clase de Química " + prox.numero + ": " + prox.tema;
    var aula = location.origin + "/aula/";
    var detalles = (a.meet ? "Videollamada: " + a.meet + "\n" : "") + "Tu aula: " + aula + "\nTrae papel, boli y calculadora.";
    $("#cal-google").href = "https://calendar.google.com/calendar/render?action=TEMPLATE" +
      "&text=" + encodeURIComponent(titulo) + "&dates=" + z(ini) + "/" + z(fin) +
      "&details=" + encodeURIComponent(detalles) + (a.meet ? "&location=" + encodeURIComponent(a.meet) : "");
    var ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Entiende la Quimica//Aula//ES", "BEGIN:VEVENT",
      "UID:" + a.id + "-" + prox.numero + "@entiendelaquimica.es", "DTSTAMP:" + z(new Date()),
      "DTSTART:" + z(ini), "DTEND:" + z(fin), "SUMMARY:" + titulo.replace(/[,;]/g, "\\$&"),
      "DESCRIPTION:" + detalles.replace(/[,;]/g, "\\$&").replace(/\n/g, "\\n"),
      (a.meet ? "LOCATION:" + a.meet : ""), "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", "DESCRIPTION:Clase de Química", "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");
    var el = $("#cal-ics");
    if(el.dataset.url) URL.revokeObjectURL(el.dataset.url);
    el.dataset.url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    el.href = el.dataset.url;
    caja.classList.remove("hidden");
  }

  /* ---------- pintar ---------- */
  function pintar(){
    var a = datos.alumno, clases = datos.clases;
    var prox = clases.filter(function(c){ return c.estado === "next"; })[0];
    var hechas = clases.filter(function(c){ return c.estado === "done"; }).length;
    var cuando = fecha(a.proxima);
    $("#hola").textContent = "Hola, " + a.nombre;
    if(prox){
      $("#prox-titulo").textContent = "Próxima clase, la " + prox.numero + " de " + clases.length + ": " + prox.tema;
      $("#prox-cuando").textContent = capitalizar(fmtFecha(cuando));
      $("#prox-desc").textContent = prox.descripcion ? prox.descripcion + "." : "";
      var meet = $("#meet-btn");
      if(a.meet){ meet.href = a.meet; meet.classList.remove("hidden"); }
      else meet.classList.add("hidden");
      $("#meet-nota").textContent = a.meet
        ? (a.modalidad === "pareja" ? "Clase en pareja" + (a.pareja_con ? " con " + a.pareja_con : "") + ": compartís este enlace." : "")
        : "El enlace de Meet aparecerá aquí antes de la clase.";
      pintarCalendario(a, prox);
    } else {
      $("#prox-titulo").textContent = "Programa terminado";
      $("#prox-cuando").textContent = "Todas tus clases están hechas.";
      $("#prox-desc").textContent = "Tu lista de errores y tus clases quedan aquí para repasar.";
      $("#meet-btn").classList.add("hidden"); $("#meet-nota").textContent = "";
      $("#cal-links").classList.add("hidden");
    }
    var canc = prox ? datos.cancelaciones.filter(function(c){ return c.numero === prox.numero; }).pop() : null;
    $("#cancelada").classList.toggle("hidden", !canc);
    if(canc){
      $("#cancelada").innerHTML = "<b>La sesión de esta clase quedó cancelada</b>" + (canc.motivo ? " (" + esc(canc.motivo) + ")" : "") +
        ". No cuenta como clase dada" + (cuando ? ": queda para el " + esc(fmtFecha(cuando)) + "." : " y está pendiente de nueva fecha.");
    }
    $("#progreso").textContent = hechas + " de " + clases.length;
    $("#puntos").innerHTML = clases.map(function(c){ return '<i class="' + (c.estado === "done" ? "done" : c.estado === "next" ? "next" : "") + '"></i>'; }).join("");

    pintarTarea();
    pintarErrores();
    ajustarNivel();
    pintarSimulacros();
    pintarMaterial();
    pintarClases();
    $("#acceso-texto").textContent = "Entras con " + datos.email + " y tu contraseña. Tu familia puede entrar con la misma cuenta para ver cómo vas.";
  }

  function tareaActual(){ return datos.tareas.filter(function(t){ return t.archivada_en == null; })[0] || null; }

  function archivosDe(t){ return t ? datos.archivos.filter(function(x){ return x.tarea_id === t.id; }) : []; }
  function htmlUnArchivo(x){
    return x.tipo === "pdf"
      ? '<a class="pdf-link" data-ruta="' + esc(x.path) + '" target="_blank" rel="noopener noreferrer">Abrir el PDF</a><p class="file">' + esc(x.nombre || "") + '</p>'
      : '<img data-ruta="' + esc(x.path) + '" alt="Hoja de la tarea"><p class="file">' + esc(x.nombre || "") + '</p>';
  }
  function htmlArchivo(t){
    var xs = archivosDe(t); if(!xs.length) return "";
    return '<div class="files">' + xs.map(function(x){ return '<div>' + htmlUnArchivo(x) + '</div>'; }).join("") + '</div>';
  }
  /* los archivos son privados: se abren con enlaces que caducan en 15 minutos */
  function resolverArchivos(raiz){
    raiz.querySelectorAll("[data-ruta]").forEach(function(el){
      enlaceArchivo(el.getAttribute("data-ruta")).then(function(u){
        if(!u) return;
        if(el.tagName === "IMG") el.src = u; else el.href = u;
      });
    });
  }

  function pintarTarea(){
    var t = tareaActual();
    var hay = !!(t && t.texto);
    $("#tarea-texto").textContent = hay ? t.texto : "Sin tarea nueva por ahora.";
    var st = $("#tarea-estado");
    if(!hay){ st.textContent = "Sin tarea"; st.className = "task-state ok"; }
    else if(t.estado === "corregida"){ st.textContent = "Corregida"; st.className = "task-state ok"; }
    else if(t.estado === "repetir"){ st.textContent = "Revísala y vuelve a entregarla"; st.className = "task-state repetir"; }
    else if(t.estado === "entregada"){ st.textContent = "Entregada, pendiente de corrección"; st.className = "task-state ok"; }
    else { st.textContent = "Sin entregar"; st.className = "task-state"; }
    var xs = archivosDe(t), puede = hay && t.estado !== "corregida";
    $("#tarea-archivos").innerHTML = xs.map(function(x){
      return '<li>' + htmlUnArchivo(x) + (puede ? '<button class="link-btn" type="button" data-quitar="' + esc(x.id) + '">Quitar</button>' : '') + '</li>';
    }).join("");
    resolverArchivos($("#tarea-archivos"));
    $("#tarea-comentario").classList.toggle("hidden", !(t && t.comentario));
    if(t && t.comentario) $("#tarea-comentario-texto").textContent = t.comentario;
    var caben = puede && xs.length < 5;
    $("#tarea-subir").classList.toggle("hidden", !caben);
    $("#tarea-subir").textContent = xs.length ? "Añadir otra hoja" : "Subir foto o PDF de la tarea";
    $("#tarea-ayuda").classList.toggle("hidden", !puede);
  }

  function pintarErrores(){
    var lista = datos.errores.slice().sort(function(x, y){ return x.estado === y.estado ? 0 : (x.estado === "pending" ? -1 : 1); });
    $("#errores").innerHTML = lista.length ? lista.map(function(e){
      return '<li class="err ' + e.estado + '"><span class="mark" aria-hidden="true">' + (e.estado === "mastered" ? "✓" : "!") + '</span>' +
        '<span class="sr-only">' + (e.estado === "mastered" ? "Dominado: " : "Pendiente: ") + '</span>' +
        '<span class="body"><span class="t">' + esc(e.texto) + '</span>' + (e.detalle ? '<span class="s" style="display:block">' + esc(e.detalle) + '</span>' : '') + '</span>' +
        (e.dia && esPAU() ? '<span class="day">Libro<b>Día ' + e.dia + '</b></span>' : '<span class="day"></span>') + '</li>';
    }).join("") : '<li class="err"><span class="body"><span class="s">Todavía no hay errores apuntados. Aparecerán aquí según avancemos.</span></span></li>';
    var pend = datos.errores.filter(function(e){ return e.estado === "pending"; }).length, dom = datos.errores.length - pend;
    $("#errores-resumen").innerHTML = datos.errores.length
      ? "<b>" + dom + "</b> dominado" + (dom === 1 ? "" : "s") + ", <b>" + pend + "</b> pendiente" + (pend === 1 ? "" : "s") + ". Un error pasa a verde cuando David ve que ya no te falla."
      : "";
  }

  /* Lo de la PAU (simulacros, libro, exámenes de la comunidad) solo para 2º de Bachillerato */
  function esPAU(){ return /^2º?\s*Bach/i.test((datos.alumno && datos.alumno.curso) || ""); }
  function ajustarNivel(){
    var pau = esPAU();
    if(!pau){
      $("#errores-lede").textContent = "En verde, los que ya dominas. En rojo, los que todavía se te resisten.";
      $("#material-lede").textContent = "Tu carpeta de fichas y ejercicios.";
      $("#cond-caduca").textContent = "Las clases se pueden usar hasta el final del curso y después caducan.";
    }
  }
  function pintarSimulacros(){
    $("#banda-simulacros").classList.toggle("hidden", !esPAU() || !datos.simulacros.length);
    var a = datos.alumno, p = a.nota_partida || "", o = a.nota_objetivo || "";
    $("#objetivo").innerHTML = (p || o)
      ? '<div class="goal-nums">' + (p ? '<span><span class="k">Nota de partida</span><span class="v">' + esc(p) + '</span></span>' : '') +
        (o ? '<span><span class="k">Nota objetivo</span><span class="v">' + esc(o) + '</span></span>' : '') +
        '</div><p>Es la meta que guía el plan, no una nota prometida: la nota la decides tú con el trabajo de cada semana.</p>'
      : '<p>Todavía no hay nota de partida ni objetivo. Los pondremos tras el diagnóstico.</p>';
    $("#simulacros").innerHTML = datos.simulacros.map(function(s){
      var hecho = !!s.nota;
      return '<li class="sim"><div class="sim-head"><span class="t">' + esc(s.nombre) + '</span><span class="when">' +
        esc(hecho && s.fecha ? fmtDia(new Date(s.fecha + "T12:00")) : s.cuando) + '</span></div><div class="sim-grid">' +
        '<span><span class="k">Nota</span>' + (hecho ? '<span class="nota">' + esc(s.nota) + '</span>' : '<span class="pendiente">Pendiente</span>') + '</span>' +
        '<span><span class="k">Error que más se repite</span>' + (hecho && s.error ? esc(s.error) : '<span class="pendiente">Se apuntará al hacerlo</span>') + '</span>' +
        '</div></li>';
    }).join("");
  }

  document.addEventListener("click", async function(ev){
    if(!ev.target || ev.target.id !== "abrir-libro") return;
    var b = ev.target, w = window.open("", "_blank");
    b.disabled = true; b.textContent = "Abriendo…";
    var r = await sb.storage.from("material").createSignedUrl("libro.pdf", 900);
    b.disabled = false; b.textContent = "Abrir el libro";
    if(r.error || !r.data){ if(w) w.close(); alertaLibro(); return; }
    if(w) w.location = r.data.signedUrl; else location.href = r.data.signedUrl;
  });
  function alertaLibro(){
    var b = document.getElementById("abrir-libro");
    if(b) b.insertAdjacentHTML("afterend", '<span class="s">No se ha podido abrir. Recarga la página y prueba otra vez.</span>');
  }

  function pintarMaterial(){
    var a = datos.alumno, items = [];
    if(esPAU()) items.push('<li><span class="t">El libro «30 días, 30 errores»</span>' + (datos.libro ? '' : '<span class="estado-material">Pendiente</span>') +
      '<span class="s">Tu copia, incluida en tus clases, para repasar el día que toque según tus errores en rojo.</span>' +
      (datos.libro === "archivo" ? '<button type="button" class="link-btn" id="abrir-libro">Abrir el libro</button>'
       : datos.libro ? '<a href="' + esc(datos.libro) + '" target="_blank" rel="noopener noreferrer">Abrir el libro</a>'
                   : '<span class="s">David la dejará aquí muy pronto. No tienes que comprarlo.</span>') + '</li>');
    var pau = a.comunidad && esPAU() ? MATERIAL_PAU[a.comunidad] : null;
    if(pau){
      items.push('<li><span class="t">Exámenes PAU de ' + esc(a.comunidad) + ', con criterios</span>' +
        '<span class="s">Sitio oficial: ' + esc(pau.organismo) + '.</span>' +
        '<span class="enlace-linea"><a href="' + esc(pau.url) + '" target="_blank" rel="noopener noreferrer">Exámenes PAU de ' + esc(a.comunidad) + '</a></span>' +
        (pau.guia ? '<span class="enlace-linea"><a href="' + esc(pau.guia) + '" target="_blank" rel="noopener noreferrer">Guía oficial de Química (PDF)</a></span>' : '') +
        '<span class="s">' + esc(pau.nota) + '</span><span class="s">' + esc(CONSEJO_PAU) + '</span></li>');
    }
    items.push('<li><span class="t">Tu carpeta de fichas y ejercicios</span>' + (a.fichas_url ? '' : '<span class="estado-material">Pendiente</span>') +
      '<span class="s">Las fichas y ejercicios que vamos trabajando, por temas. Solo la ves tú.</span>' +
      (a.fichas_url ? '<a href="' + esc(a.fichas_url) + '" target="_blank" rel="noopener noreferrer">Abrir la carpeta</a>'
                    : '<span class="s">David la dejará aquí en cuanto la prepare.</span>') + '</li>');
    $("#material").innerHTML = items.join("");
  }

  function pintarClases(){
    var arch = {};
    datos.tareas.forEach(function(t){ if(t.archivada_en != null) arch[t.archivada_en] = t; });
    $("#clases").innerHTML = datos.clases.map(function(c){
      var estado = c.estado === "done" ? "Hecha" : c.estado === "next" ? "Próxima" : "Pendiente";
      var t = arch[c.numero], extra = "";
      if(t && (t.texto || archivosDe(t).length)){
        extra = '<div class="archived"><p class="archived-title">Tarea de esta clase</p>' + (t.texto ? '<p class="s">' + esc(t.texto) + '</p>' : '') +
          htmlArchivo(t) + (t.comentario ? '<p class="comment"><b>Comentario de David:</b> ' + esc(t.comentario) + '</p>' : (t.estado === "entregada" ? '<p class="comment">Entregada, pendiente de corrección.</p>' : '')) + '</div>';
      }
      var canc = datos.cancelaciones.filter(function(x){ return x.numero === c.numero; }).length;
      return '<li class="class-row ' + c.estado + '"><span class="class-num" aria-hidden="true">' + (c.estado === "done" ? "✓" : c.numero) + '</span>' +
        '<span class="body"><span class="t">Clase ' + c.numero + ': ' + esc(c.tema) + '</span><span class="s" style="display:block">' +
        esc(c.estado === "done" && c.visto ? c.visto : c.descripcion) + '</span>' +
        (canc ? '<span class="class-cancelled" style="display:block">Sesión cancelada' + (canc > 1 ? " " + canc + " veces" : "") + '. No cuenta como clase dada.</span>' : '') +
        extra + '</span><span class="class-state">' + estado + '</span></li>';
    }).join("");
    resolverArchivos($("#clases"));
  }

  /* ---------- entregar la tarea ---------- */
  var MAX = 10 * 1024 * 1024;
  $("#tarea-subir").addEventListener("click", function(){ $("#tarea-archivo").click(); });

  function reducirFoto(f){
    /* fotos del cuaderno a 1600 px como mucho, en JPEG: ocupan diez veces menos */
    return createImageBitmap(f, { imageOrientation: "from-image" }).then(function(img){
      var k = Math.min(1, 1600 / Math.max(img.width, img.height));
      var c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return new Promise(function(ok){ c.toBlob(ok, "image/jpeg", 0.82); });
    });
  }

  async function subirUno(f){
    var esPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
    var esImagen = /^image\//.test(f.type);
    if(!esPdf && !esImagen) throw new Error(f.name + ": sube fotos (JPG o PNG) o PDF.");
    var cuerpo = f, ext = "pdf", tipo = "application/pdf";
    if(esImagen){
      try { cuerpo = await reducirFoto(f); ext = "jpg"; tipo = "image/jpeg"; }
      catch(e){ throw new Error(f.name + ": no he podido leer esa foto. Prueba con otra o hazla en JPG."); }
    }
    if(cuerpo.size > MAX) throw new Error(f.name + " pesa más de 10 MB. Comprímelo y vuelve a intentarlo.");
    var ruta = datos.alumno.id + "/" + crypto.randomUUID() + "." + ext;
    var up = await sb.storage.from("tareas").upload(ruta, cuerpo, { contentType: tipo, upsert: false });
    if(up.error) throw new Error(textoError(up.error));
    var nombre = esImagen ? f.name.replace(/\.[^.]+$/, "") + ".jpg" : f.name;
    var rpc = await sb.rpc("entregar_archivo", { p_path: ruta, p_nombre: nombre, p_tipo: esPdf ? "pdf" : "imagen" });
    if(rpc.error){ await sb.storage.from("tareas").remove([ruta]); throw new Error(textoError(rpc.error)); }
  }

  $("#tarea-archivo").addEventListener("change", async function(){
    var fs = Array.prototype.slice.call(this.files || []); this.value = "";
    if(!fs.length || !datos) return;
    var hueco = 5 - archivosDe(tareaActual()).length;
    if(fs.length > hueco){ mostrar("#tarea-msg", "Caben " + hueco + " archivo" + (hueco === 1 ? "" : "s") + " más. Sube solo " + (hueco === 1 ? "uno" : hueco) + " o quita alguno.", false); return; }
    $("#tarea-subir").disabled = true;
    var ok = 0, fallo = "";
    for(var k = 0; k < fs.length; k++){
      mostrar("#tarea-msg", "Subiendo " + (k + 1) + " de " + fs.length + "…", true);
      try { await subirUno(fs[k]); ok++; } catch(e){ fallo = e.message; break; }
    }
    $("#tarea-subir").disabled = false;
    await recargarTareas();
    if(fallo) return mostrar("#tarea-msg", (ok ? "Se han subido " + ok + ". " : "") + fallo, false);
    mostrar("#tarea-msg", "Entregada. David la verá en su panel. Si te falta alguna hoja, puedes añadirla.", true);
  });

  $("#tarea-archivos").addEventListener("click", async function(ev){
    var b = ev.target.closest && ev.target.closest("[data-quitar]"); if(!b) return;
    b.disabled = true;
    var r = await sb.rpc("quitar_archivo", { p_id: b.getAttribute("data-quitar") });
    if(r.error){ b.disabled = false; return mostrar("#tarea-msg", textoError(r.error), false); }
    if(r.data) await sb.storage.from("tareas").remove([r.data]);
    mostrar("#tarea-msg", "Archivo quitado.", true);
    await recargarTareas();
  });

  async function recargarTareas(){
    var r = await Promise.all([
      sb.from("tareas").select("*").eq("alumno_id", datos.alumno.id),
      sb.from("tarea_archivos").select("*").eq("alumno_id", datos.alumno.id).order("creado")
    ]);
    datos.tareas = r[0].data || []; datos.archivos = r[1].data || [];
    pintarTarea(); pintarClases();
  }

  sb.auth.onAuthStateChange(function(evento){
    if(evento === "SIGNED_OUT" && datos){ datos = null; vista("vista-entrar"); }
  });

  iniciar();
})();
