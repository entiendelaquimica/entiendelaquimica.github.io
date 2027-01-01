/* Panel del profesor */
(function(){
  "use strict";
  var D = null; /* todos los datos */
  var MOTIVOS = { baja: "Baja", fin: "Fin de programa", supresion: "Solicitud de supresión" };

  function vista(id){
    ["cargando","vista-entrar","vista-noprof","vista-panel"].forEach(function(v){ $("#" + v).classList.toggle("hidden", v !== id); });
    $("#salir").classList.toggle("hidden", id === "vista-entrar" || id === "cargando");
  }
  function por(lista, campo, valor){ return lista.filter(function(x){ return x[campo] === valor; }); }
  function alumno(id){ return D.alumnos.filter(function(a){ return a.id === id; })[0]; }
  var CURSOS = ["2º Bachillerato","1º Bachillerato","4º ESO","3º ESO","2º ESO","1º de carrera","Otro"];
  function clasesDe(id){ return por(D.clases, "alumno_id", id).sort(function(a, b){ return a.numero - b.numero; }); }
  function proxDe(id){ return clasesDe(id).filter(function(c){ return c.estado === "next"; })[0]; }
  function hechasDe(id){ return clasesDe(id).filter(function(c){ return c.estado === "done"; }).length; }
  function bloqueado(a){ return !!a.cierre_motivo; }
  function enClases(a){ return !bloqueado(a) && (a.estado === "Activo" || a.estado === "En pausa"); }
  async function admin(accion, alumno_id, extra){
    var cuerpo = Object.assign({ accion: accion, alumno_id: alumno_id, volver: location.origin + "/aula/" }, extra || {});
    var r = await sb.functions.invoke("admin-alumno", { body: cuerpo });
    if(r.error){
      var detalle = "";
      try { detalle = (await r.error.context.json()).error; } catch(e){}
      throw new Error(detalle || r.error.message);
    }
    return r.data;
  }

  /* ---------- acceso ---------- */
  async function iniciar(){
    var s = await sb.auth.getSession();
    if(!s.data.session) return vista("vista-entrar");
    var p = await sb.from("perfiles").select("rol").eq("id", s.data.session.user.id).maybeSingle();
    if(!p.data || p.data.rol !== "profesor") return vista("vista-noprof");
    await cargar();
    vista("vista-panel");
    cargarGuiones();
  }
  $("#form-entrar").addEventListener("submit", async function(ev){
    ev.preventDefault();
    var r = await sb.auth.signInWithPassword({ email: $("#entrar-email").value.trim().toLowerCase(), password: $("#entrar-clave").value });
    $("#entrar-clave").value = "";
    if(r.error) return mostrar("#entrar-msg", textoError(r.error), false);
    vista("cargando"); iniciar();
  });
  $("#salir").addEventListener("click", async function(){ await sb.auth.signOut(); D = null; vista("vista-entrar"); });
  $("#salir-noprof").addEventListener("click", async function(){ await sb.auth.signOut(); D = null; vista("vista-entrar"); });

  /* ---------- datos ---------- */
  async function cargar(){
    var t = ["alumnos","alumnos_privado","perfiles","clases","tareas","tarea_archivos","errores","simulacros","cancelaciones","registro_eliminaciones","pagos"];
    var r = await Promise.all(t.map(function(n){ return sb.from(n).select("*"); }).concat([sb.from("ajustes").select("*")]));
    D = {};
    t.forEach(function(n, i){ D[n] = r[i].data || []; });
    D.libro = (r[t.length].data || []).filter(function(x){ return x.clave === "libro_url"; }).map(function(x){ return x.valor; })[0] || "";
    D.alumnos.sort(function(a, b){ return a.nombre.localeCompare(b.nombre, "es"); });
    pintarTodo();
  }
  function pintarTodo(){
    pintarCorregir(); pintarSelectores(); pintarClase(); pintarEditar(); pintarMaterial(); pintarLista(); pintarRegistro();
  }

  /* ---------- tareas por corregir ---------- */
  function pintarCorregir(){
    var cont = $("#corregir");
    var borr = {};
    cont.querySelectorAll("textarea[data-tarea]").forEach(function(t){ borr[t.getAttribute("data-tarea")] = t.value; });
    var arch = function(t){ return D.tarea_archivos.filter(function(x){ return x.tarea_id === t.id; }).sort(function(x, y){ return x.creado < y.creado ? -1 : 1; }); };
    var lista = D.tareas.filter(function(t){ var a = alumno(t.alumno_id); return t.estado === "entregada" && arch(t).length && a && !bloqueado(a); });
    if(!lista.length){ cont.innerHTML = '<p class="empty-note">No hay tareas esperando corrección.</p>'; return; }
    cont.innerHTML = lista.map(function(t){
      var a = alumno(t.alumno_id);
      var titulo = t.archivada_en != null ? "Tarea guardada con la clase " + t.archivada_en : (t.para_clase ? "Tarea para la clase " + t.para_clase : "Tarea");
      return '<article class="correction"><p class="who">' + esc(a.nombre) + '</p><p class="what">' + esc(titulo) + (t.texto ? ": " + esc(t.texto) : "") + '</p>' +
        '<div class="task-files">' + arch(t).map(function(x, k){
          return '<div>' + (x.tipo === "pdf"
            ? '<a class="pdf-link" data-ruta="' + esc(x.path) + '" target="_blank" rel="noopener noreferrer">Abrir el PDF</a>'
            : '<a data-ruta="' + esc(x.path) + '" target="_blank" rel="noopener noreferrer"><img data-ruta="' + esc(x.path) + '" alt="Hoja ' + (k + 1) + ' de ' + esc(a.nombre) + '"></a>') +
            '<p class="file">' + esc(x.nombre || "") + '</p></div>';
        }).join("") + '</div>' +
        '<div class="field"><label for="c-' + t.id + '">Comentario para ' + esc(a.nombre) + '</label><textarea id="c-' + t.id + '" data-tarea="' + t.id + '" placeholder="Ej.: el planteamiento está bien, revisa el signo en el paso 3">' + esc(borr[t.id] || "") + '</textarea></div>' +
        '<div class="summary-actions"><button class="btn btn-red" type="button" data-corregir="' + t.id + '">Corregida</button>' +
        '<button class="btn btn-plain" type="button" data-repetir="' + t.id + '">Pedir que la repita</button></div><p class="msg hidden" id="cm-' + t.id + '"></p></article>';
    }).join("");
    cont.querySelectorAll("[data-ruta]").forEach(function(el){
      enlaceArchivo(el.getAttribute("data-ruta")).then(function(u){ if(!u) return; if(el.tagName === "IMG") el.src = u; else el.href = u; });
    });
  }
  $("#corregir").addEventListener("click", async function(ev){
    var rb = ev.target.closest && ev.target.closest("[data-repetir]");
    if(rb){
      var rid = rb.getAttribute("data-repetir"), rcom = $("#c-" + rid).value.trim();
      if(!rcom) return mostrar("#cm-" + rid, "Escribe qué tiene que revisar para que sepa qué repetir.", false);
      rb.disabled = true;
      var rr = await sb.rpc("pedir_repetir", { p_tarea: rid, p_comentario: rcom });
      if(rr.error){ rb.disabled = false; return mostrar("#cm-" + rid, textoError(rr.error), false); }
      var ravi = "";
      try { var rv = await sb.functions.invoke("avisos", { body: { accion: "repetir", tarea_id: rid } }); ravi = rv.data && rv.data.enviado ? " Le ha llegado un correo avisándole." : ""; } catch(e){}
      await cargar();
      return avisoCorreccion("Tarea devuelta para que la repita." + ravi);
    }
    var b = ev.target.closest && ev.target.closest("[data-corregir]"); if(!b) return;
    var id = b.getAttribute("data-corregir"), com = $("#c-" + id).value.trim();
    if(!com) return mostrar("#cm-" + id, "Escribe un comentario para que sepa qué mirar.", false);
    b.disabled = true;
    var r = await sb.from("tareas").update({ comentario: com, estado: "corregida", actualizado: new Date().toISOString() }).eq("id", id);
    if(r.error){ b.disabled = false; return mostrar("#cm-" + id, textoError(r.error), false); }
    var aviso = "";
    try {
      var av = await sb.functions.invoke("avisos", { body: { accion: "corregida", tarea_id: id } });
      aviso = av.data && av.data.enviado ? " Le ha llegado un correo avisándole." : "";
    } catch(e){ aviso = " (No se ha podido mandar el correo de aviso.)"; }
    await cargar();
    avisoCorreccion("Tarea corregida." + aviso);
  });
  function avisoCorreccion(t){ var c = $("#corregir"); if(!c) return; var p = document.createElement("p"); p.className = "msg ok"; p.textContent = t; c.prepend(p); setTimeout(function(){ p.remove(); }, 6000); }

  /* ---------- selectores de alumno ---------- */
  function pintarSelectores(){
    var sel = $("#clase-alumno"), antes = sel.value;
    var lista = D.alumnos.filter(enClases);
    sel.innerHTML = lista.length ? lista.map(function(a){ return '<option value="' + a.id + '">' + esc(a.nombre) + (a.estado !== "Activo" ? " (" + esc(a.estado) + ")" : "") + '</option>'; }).join("")
                                 : '<option value="">Sin alumnos en clase</option>';
    if(lista.some(function(a){ return a.id === antes; })) sel.value = antes;
    var fs = $("#fichas-alumno"), af = fs.value;
    var activos = D.alumnos.filter(function(a){ return !bloqueado(a); });
    fs.innerHTML = activos.map(function(a){ return '<option value="' + a.id + '">' + esc(a.nombre) + '</option>'; }).join("") || '<option value="">Sin alumnos</option>';
    if(activos.some(function(a){ return a.id === af; })) fs.value = af;
    var com = $("#alta-comunidad");
    if(!com.options.length) com.innerHTML = '<option value="">Elige una comunidad</option>' + COMUNIDADES.map(function(c){ return "<option>" + esc(c) + "</option>"; }).join("");
  }
  function elegido(){ var a = alumno($("#clase-alumno").value); return a && enClases(a) ? a : null; }
  $("#clase-alumno").addEventListener("change", function(){ $("#clase-visto").value = ""; $("#clase-tarea").value = ""; $("#resumen-caja").classList.add("hidden"); pintarClase(); pintarEditar(); });

  /* ---------- después de cada clase ---------- */
  function filaNueva(){
    var d = document.createElement("div"); d.className = "new-err-row";
    d.innerHTML = '<div class="grow"><input type="text" class="nuevo-texto" placeholder="Ej.: olvidar pasar a kelvin" aria-label="Error nuevo"></div>' +
      '<div class="day-field"><label>Día del libro</label><input type="number" class="nuevo-dia" min="1" max="30" inputmode="numeric" placeholder="Sin día"></div>';
    return d;
  }
  $("#clase-otro").addEventListener("click", function(){ var f = filaNueva(); $("#clase-nuevos").appendChild(f); f.querySelector("input").focus(); });
  /* Grupo reducido: en pareja_con van los nombres de los compañeros, separados por comas */
  function nombresDe(x){ return (x.pareja_con || "").split(",").map(function(n){ return n.trim().toLowerCase(); }).filter(Boolean); }
  function grupoDe(a){
    if(!a || a.modalidad !== "pareja") return [];
    var mios = nombresDe(a);
    return D.alumnos.filter(function(b){
      return b.id !== a.id && b.modalidad === "pareja" && b.estado === "Activo" && !b.cierre_motivo &&
        (mios.indexOf(b.nombre.trim().toLowerCase()) >= 0 || nombresDe(b).indexOf(a.nombre.trim().toLowerCase()) >= 0);
    });
  }
  function yLista(l){ return l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " y " + l[l.length - 1]; }
  function pintarClase(){
    var a = elegido();
    var grupo = grupoDe(a).filter(function(b){ return proxDe(b.id); });
    $("#clase-pareja-campo").classList.toggle("hidden", !grupo.length);
    if(grupo.length){ $("#clase-pareja-texto").textContent = "Guardar también para el resto del grupo: " + yLista(grupo.map(function(b){ return b.nombre + " (su clase " + proxDe(b.id).numero + ")"; })); }
    $("#clase-nuevos").innerHTML = ""; $("#clase-nuevos").appendChild(filaNueva());
    if(!a){ $("#clase-contexto").textContent = "Da de alta a un alumno para usar este formulario."; $("#clase-errores").innerHTML = ""; return; }
    var p = proxDe(a.id);
    $("#clase-contexto").textContent = p ? "Se guardará como la clase " + p.numero + " (" + p.tema + ") de " + a.nombre + "." : a.nombre + " ya tiene todas sus clases hechas.";
    var rojos = por(D.errores, "alumno_id", a.id).filter(function(e){ return e.estado === "pending"; });
    $("#clase-errores").innerHTML = rojos.length ? rojos.map(function(e){
      return '<div class="err-edit" data-error="' + e.id + '"><span class="mark" aria-hidden="true">!</span><span class="body"><span class="t">' + esc(e.texto) + '</span>' +
        '<label class="check"><input type="checkbox" class="dominado"> Ya lo domina</label></span>' +
        '<span class="day-field"><label>Día del libro</label><input type="number" class="dia" min="1" max="30" inputmode="numeric" placeholder="Sin día" value="' + (e.dia || "") + '"></span></div>';
    }).join("") : '<p class="empty-note" style="margin-top:6px">No tiene errores en rojo.</p>';
    var base = fecha(a.proxima); var d = base && base > new Date() ? new Date(base.getTime() + 7 * 864e5) : new Date(Date.now() + 7 * 864e5);
    if(!base || base <= new Date()) d.setHours(17, 30, 0, 0);
    $("#clase-proxima").value = aInput(d);
  }
  function diaOk(v){ return v === "" || (/^\d+$/.test(v) && +v >= 1 && +v <= 30); }

  $("#form-clase").addEventListener("submit", async function(ev){
    ev.preventDefault();
    var a = elegido(); if(!a) return;
    var p = proxDe(a.id);
    if(!p) return mostrar("#clase-msg", a.nombre + " ya tiene todas sus clases hechas.", false);
    var visto = $("#clase-visto").value.trim();
    if(!visto) return mostrar("#clase-msg", "Escribe qué visteis.", false);
    var errores = [], nuevos = [], malo = false;
    document.querySelectorAll("#clase-errores .err-edit").forEach(function(f){
      var dia = f.querySelector(".dia").value.trim(); if(!diaOk(dia)) malo = true;
      errores.push({ id: f.getAttribute("data-error"), dia: dia, dominado: f.querySelector(".dominado").checked });
    });
    document.querySelectorAll("#clase-nuevos .new-err-row").forEach(function(f){
      var tx = f.querySelector(".nuevo-texto").value.trim(), dia = f.querySelector(".nuevo-dia").value.trim();
      if(!diaOk(dia)) malo = true;
      if(tx) nuevos.push({ texto: tx, dia: dia });
    });
    if(malo) return mostrar("#clase-msg", "El día del libro tiene que ser un número del 1 al 30, o quedar en blanco. No se ha guardado nada.", false);
    var prox = deInput($("#clase-proxima").value);
    if(prox && prox <= new Date()) return mostrar("#clase-msg", "La fecha de la próxima clase ya ha pasado.", false);
    var tarea = $("#clase-tarea").value.trim();
    $("#clase-guardar").disabled = true;
    var r = await sb.rpc("registrar_clase", { p_alumno: a.id, p_visto: visto, p_tarea: tarea, p_proxima: prox ? prox.toISOString() : null, p_errores: errores, p_nuevos: nuevos });
    if(r.error){ $("#clase-guardar").disabled = false; return mostrar("#clase-msg", textoError(r.error), false); }
    var notaPareja = "", hechos = [], fallos = [];
    if(!$("#clase-pareja-campo").classList.contains("hidden") && $("#clase-pareja").checked){
      var grupo = grupoDe(a).filter(function(b){ return proxDe(b.id); });
      for(var i = 0; i < grupo.length; i++){
        var r2 = await sb.rpc("registrar_clase", { p_alumno: grupo[i].id, p_visto: visto, p_tarea: tarea, p_proxima: prox ? prox.toISOString() : null, p_errores: [], p_nuevos: [] });
        if(r2.error) fallos.push(grupo[i].nombre + " (" + textoError(r2.error) + ")"); else hechos.push(grupo[i].nombre);
      }
      if(hechos.length) notaPareja += " También se ha guardado para " + yLista(hechos) + ".";
      if(fallos.length) notaPareja += " Atención: no se ha guardado para " + yLista(fallos) + ". Regístrala aparte.";
    }
    $("#clase-guardar").disabled = false;
    var sig = r.data.siguiente;
    var sigClase = sig ? clasesDe(a.id).filter(function(c){ return c.numero === sig; })[0] : null;
    var dominados = errores.filter(function(e){ return e.dominado; }).map(function(e){ return por(D.errores, "id", e.id)[0].texto; });
    var pendientes = por(D.errores, "alumno_id", a.id).filter(function(e){ return e.estado === "pending"; }).length - dominados.length + nuevos.length;
    var l = ["Hola, familia de " + a.nombre + ":", "",
      "Hoy hemos tenido la clase " + p.numero + " de " + clasesDe(a.id).length + " (" + p.tema + "). Hemos visto " + visto.replace(/\.$/, "") + "."];
    if(dominados.length) l.push("Errores que ya domina y pasan a verde en su aula: " + dominados.join("; ") + ".");
    if(nuevos.length) l.push("Errores que han aparecido y quedan apuntados para trabajarlos: " + nuevos.map(function(n){ return n.texto + (n.dia ? " (día " + n.dia + " del libro)" : ""); }).join("; ") + ".");
    if(tarea) l.push("Tarea para la próxima clase: " + tarea.replace(/\.$/, "") + ". Se entrega subiendo una foto o un PDF desde su aula.");
    l.push(sigClase ? "La próxima clase es la " + sig + " (" + sigClase.tema + "), el " + fmtFecha(prox) + "." : "Con esta clase termina su programa. En su aula queda su lista de errores para repasar.");
    if(pendientes > 0) l.push("En su lista quedan " + pendientes + " error" + (pendientes === 1 ? "" : "es") + " en rojo; los iremos pasando a verde clase a clase.");
    l.push("", "Si queréis verlo, podéis entrar en su aula con su misma cuenta: entiendelaquimica.es/aula", "", "Un saludo, David");
    $("#resumen").value = l.join("\n");
    $("#resumen-caja").classList.remove("hidden"); $("#resumen-nota").textContent = "";
    $("#clase-visto").value = ""; $("#clase-tarea").value = "";
    mostrar("#clase-msg", "Guardado. Su aula ya muestra la clase " + (sig || "") + (sig ? " como próxima." : "programa terminado.") + notaPareja, true);
    await cargar();
    $("#resumen-caja").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("#resumen-copiar").addEventListener("click", function(){
    navigator.clipboard.writeText($("#resumen").value).then(function(){ $("#resumen-nota").textContent = "Copiado."; },
      function(){ $("#resumen").select(); $("#resumen-nota").textContent = "Seleccionado: cópialo con el teclado."; });
  });

  /* ---------- editar, cancelar, fecha, extra ---------- */
  function pintarEditar(){
    var a = elegido();
    $("#editar-nombre").textContent = a ? a.nombre : "ninguno";
    var hechas = a ? clasesDe(a.id).filter(function(c){ return c.estado === "done"; }) : [];
    var sel = $("#editar-clase"), antes = sel.value;
    sel.innerHTML = hechas.length ? hechas.map(function(c){ return '<option value="' + c.id + '">Clase ' + c.numero + ': ' + esc(c.tema) + '</option>'; }).join("") : '<option value="">Todavía no hay clases guardadas</option>';
    if(hechas.some(function(c){ return c.id === antes; })) sel.value = antes;
    var c = por(D.clases, "id", sel.value)[0];
    $("#editar-visto").value = c ? (c.visto || "") : "";
    var p = a ? proxDe(a.id) : null;
    $("#cancelar-info").textContent = !a ? "" : p
      ? "Próxima clase de " + a.nombre + ": la " + p.numero + " (" + p.tema + "), " + (a.proxima ? "el " + fmtFecha(fecha(a.proxima)) : "pendiente de fecha") + ". Lleva " + hechasDe(a.id) + " de " + clasesDe(a.id).length + " hechas."
      : a.nombre + " ya tiene todas sus clases hechas.";
    $("#fecha-nueva").value = a && a.proxima ? aInput(fecha(a.proxima)) : "";
  }
  $("#editar-clase").addEventListener("change", function(){ var c = por(D.clases, "id", this.value)[0]; $("#editar-visto").value = c ? (c.visto || "") : ""; });
  $("#form-editar").addEventListener("submit", async function(ev){
    ev.preventDefault();
    var id = $("#editar-clase").value, v = $("#editar-visto").value.trim();
    if(!id || !v) return mostrar("#editar-msg", "Elige una clase y escribe qué visteis.", false);
    var r = await sb.from("clases").update({ visto: v }).eq("id", id);
    if(r.error) return mostrar("#editar-msg", textoError(r.error), false);
    mostrar("#editar-msg", "Cambios guardados.", true); await cargar();
  });
  $("#form-cancelar").addEventListener("submit", async function(ev){
    ev.preventDefault();
    var a = elegido(); if(!a) return;
    var n = deInput($("#cancelar-fecha").value);
    if(n && n <= new Date()) return mostrar("#cancelar-msg", "La nueva fecha ya ha pasado.", false);
    var r = await sb.rpc("cancelar_clase", { p_alumno: a.id, p_motivo: $("#cancelar-motivo").value, p_nueva: n ? n.toISOString() : null });
    if(r.error) return mostrar("#cancelar-msg", textoError(r.error), false);
    $("#cancelar-motivo").value = ""; $("#cancelar-fecha").value = "";
    mostrar("#cancelar-msg", "Clase " + r.data + " cancelada. No gasta clase" + (n ? " y queda para el " + fmtFecha(n) + "." : " y queda pendiente de fecha."), true);
    await cargar();
  });
  $("#cuenta-dada").addEventListener("click", async function(){
    var a = elegido(); if(!a) return;
    var n = deInput($("#cancelar-fecha").value);
    if(n && n <= new Date()) return mostrar("#cancelar-msg", "La nueva fecha ya ha pasado.", false);
    var p = proxDe(a.id); if(!p) return mostrar("#cancelar-msg", "No hay próxima clase.", false);
    if(!confirmarEnPagina(this, "¿Seguro? La clase " + p.numero + " de " + a.nombre + " contará como dada.")) return;
    var base = new Date(Date.now() + 7 * 864e5); base.setHours(17, 30, 0, 0);
    var r = await sb.rpc("contar_como_dada", { p_alumno: a.id, p_motivo: $("#cancelar-motivo").value, p_proxima: (n || base).toISOString() });
    if(r.error) return mostrar("#cancelar-msg", textoError(r.error), false);
    $("#cancelar-motivo").value = ""; $("#cancelar-fecha").value = "";
    mostrar("#cancelar-msg", "Clase " + r.data.numero + " contada como dada. Su tarea pasa a la siguiente.", true);
    await cargar();
  });
  /* confirmación sin ventanas emergentes: el primer clic pide otro */
  function confirmarEnPagina(boton, texto){
    if(boton.getAttribute("data-confirmar") === "1"){ boton.removeAttribute("data-confirmar"); boton.textContent = boton.getAttribute("data-texto"); return true; }
    boton.setAttribute("data-texto", boton.textContent); boton.setAttribute("data-confirmar", "1"); boton.textContent = "Pulsa otra vez para confirmar";
    mostrar("#cancelar-msg", texto, false);
    setTimeout(function(){ if(boton.getAttribute("data-confirmar") === "1"){ boton.removeAttribute("data-confirmar"); boton.textContent = boton.getAttribute("data-texto"); } }, 8000);
    return false;
  }
  $("#form-fecha").addEventListener("submit", async function(ev){
    ev.preventDefault();
    var a = elegido(); if(!a) return;
    var d = deInput($("#fecha-nueva").value);
    if(!d || d <= new Date()) return mostrar("#fecha-msg", "Elige una fecha futura.", false);
    var r = await sb.from("alumnos").update({ proxima: d.toISOString() }).eq("id", a.id);
    if(r.error) return mostrar("#fecha-msg", textoError(r.error), false);
    mostrar("#fecha-msg", "Próxima clase de " + a.nombre + ": " + fmtFecha(d) + ".", true); await cargar();
  });
  $("#form-extra").addEventListener("submit", async function(ev){
    ev.preventDefault();
    var a = elegido(); if(!a) return;
    var t = $("#extra-tema").value.trim(); if(!t) return mostrar("#extra-msg", "Escribe qué se verá.", false);
    var r = await sb.rpc("anadir_clase", { p_alumno: a.id, p_tema: t });
    if(r.error) return mostrar("#extra-msg", textoError(r.error), false);
    $("#extra-tema").value = ""; mostrar("#extra-msg", "Clase " + r.data + " añadida a " + a.nombre + ".", true); await cargar();
  });

  /* ---------- guiones (diagnóstico y mensajes) ---------- */
  async function cargarGuiones(){
    var r = await sb.from("guiones").select("*").order("orden");
    var cont = $("#guiones");
    if(r.error || !r.data){ cont.innerHTML = '<p class="empty-note">No se han podido cargar. Recarga la página.</p>'; return; }
    cont.innerHTML = r.data.map(function(g){
      return '<details class="guion"><summary>' + esc(g.titulo) + '</summary>' +
        '<textarea data-guion="' + esc(g.clave) + '" aria-label="' + esc(g.titulo) + '">' + esc(g.contenido) + '</textarea>' +
        '<div class="summary-actions"><button class="btn btn-red" type="button" data-copiar="' + esc(g.clave) + '">Copiar</button>' +
        '<button class="btn btn-plain" type="button" data-guardar="' + esc(g.clave) + '">Guardar cambios</button>' +
        '<span class="hint" data-nota="' + esc(g.clave) + '" style="margin:0"></span></div></details>';
    }).join("");
  }
  $("#guiones").addEventListener("click", async function(ev){
    var b = ev.target.closest("button"); if(!b) return;
    var clave = b.getAttribute("data-copiar") || b.getAttribute("data-guardar");
    var ta = $('#guiones textarea[data-guion="' + clave + '"]'), nota = $('#guiones [data-nota="' + clave + '"]');
    if(b.hasAttribute("data-copiar")){
      try { await navigator.clipboard.writeText(ta.value); nota.textContent = "Copiado."; }
      catch(e){ ta.select(); nota.textContent = "Selecciónalo y cópialo a mano."; }
      return;
    }
    if(!ta.value.trim()){ nota.textContent = "No puede quedar vacío."; return; }
    b.disabled = true;
    var r = await sb.from("guiones").update({ contenido: ta.value, editado: new Date().toISOString() }).eq("clave", clave);
    b.disabled = false;
    nota.textContent = r.error ? textoError(r.error) : "Guardado.";
  });

  /* ---------- material ---------- */
  function pintarMaterial(){
    $("#libro-estado").textContent = D.libro === "archivo"
      ? "Libro subido. Si subes otro, sustituye al anterior. Solo lo abren los alumnos activos de 2º de Bachillerato, con un enlace que caduca a los 15 minutos."
      : "Todavía no hay libro. Se guarda en privado: solo lo abren los alumnos activos de 2º de Bachillerato, con un enlace que caduca a los 15 minutos.";
    $("#libro-btn").textContent = D.libro === "archivo" ? "Cambiar el libro" : "Subir el libro";
    var a = alumno($("#fichas-alumno").value);
    if(document.activeElement !== $("#fichas-url")) $("#fichas-url").value = a ? (a.fichas_url || "") : "";
  }
  $("#fichas-alumno").addEventListener("change", function(){ var a = alumno(this.value); $("#fichas-url").value = a ? (a.fichas_url || "") : ""; });
  $("#form-libro").addEventListener("submit", async function(ev){
    ev.preventDefault();
    var f = $("#libro-archivo").files[0];
    if(!f) return mostrar("#libro-msg", "Elige primero el PDF del libro.", false);
    if(f.type !== "application/pdf") return mostrar("#libro-msg", "Tiene que ser un PDF.", false);
    if(f.size > 50 * 1024 * 1024) return mostrar("#libro-msg", "El PDF pasa de 50 MB. Prueba con una versión más ligera.", false);
    $("#libro-btn").disabled = true; mostrar("#libro-msg", "Subiendo…", true);
    var up = await sb.storage.from("material").upload("libro.pdf", f, { upsert: true, contentType: "application/pdf" });
    if(!up.error) up = await sb.from("ajustes").update({ valor: "archivo" }).eq("clave", "libro_url");
    $("#libro-btn").disabled = false;
    if(up.error) return mostrar("#libro-msg", textoError(up.error), false);
    $("#libro-archivo").value = "";
    mostrar("#libro-msg", "Libro subido. Ya lo tienen tus alumnos activos de 2º de Bachillerato.", true); await cargar();
  });
  $("#form-fichas").addEventListener("submit", async function(ev){
    ev.preventDefault();
    var a = alumno($("#fichas-alumno").value); if(!a) return;
    var v = $("#fichas-url").value.trim();
    if(v && !esUrl(v)) return mostrar("#fichas-msg", "El enlace tiene que empezar por https://", false);
    var r = await sb.from("alumnos").update({ fichas_url: v || null }).eq("id", a.id);
    if(r.error) return mostrar("#fichas-msg", textoError(r.error), false);
    mostrar("#fichas-msg", "Carpeta de " + a.nombre + " guardada.", true); await cargar();
  });

  /* ---------- alta ---------- */
  document.querySelectorAll('input[name="alta-modo"]').forEach(function(r){
    r.addEventListener("change", function(){ $("#alta-pareja-campo").classList.toggle("hidden", this.value !== "pareja"); });
  });
  (function(){ var d = new Date(Date.now() + 864e5); d.setHours(17, 30, 0, 0); $("#alta-primera").value = aInput(d); })();
  $("#alta-tipo").addEventListener("change", function(){ $("#alta-n-campo").classList.toggle("hidden", this.value !== "bono"); });
  $("#alta-curso").addEventListener("change", function(){
    var pau = /^2º?\s*Bach/i.test(this.value);
    $("#alta-tipo").value = pau ? "pau" : "bono";
    $("#alta-n-campo").classList.toggle("hidden", pau);
  });
  $("#form-alta").addEventListener("submit", async function(ev){
    ev.preventDefault();
    var f = function(s){ return $(s).value.trim(); };
    var email = f("#alta-email").toLowerCase(), modo = document.querySelector('input[name="alta-modo"]:checked').value;
    var np = notaValida(f("#alta-partida")), no = notaValida(f("#alta-objetivo")), primera = deInput($("#alta-primera").value);
    if(!f("#alta-nombre")) return mostrar("#alta-msg", "Escribe el nombre.", false);
    if(!EMAIL_RE.test(email)) return mostrar("#alta-msg", "Escribe un correo válido.", false);
    if(D.alumnos.some(function(a){ return a.email === email; })) return mostrar("#alta-msg", "Ese correo ya tiene un aula.", false);
    var bono = $("#alta-tipo").value === "bono", nClases = parseInt($("#alta-n").value, 10);
    if(!bono && !/^2º?\s*Bach/i.test($("#alta-curso").value)) return mostrar("#alta-msg", "El programa PAU es para 2º de Bachillerato. Para otros cursos, elige el de acompañamiento.", false);
    if(!bono && !$("#alta-comunidad").value) return mostrar("#alta-msg", "Elige su comunidad: hace falta para sus exámenes de la PAU.", false);
    if(bono && !(nClases >= 1 && nClases <= 40)) return mostrar("#alta-msg", "El programa tiene que tener entre 1 y 40 clases.", false);
    if(modo === "pareja" && !f("#alta-pareja")) return mostrar("#alta-msg", "Escribe los nombres de sus compañeros de grupo.", false);
    if(np === null || no === null) return mostrar("#alta-msg", "Las notas tienen que ser números de 0 a 10, por ejemplo 4,5.", false);
    if(f("#alta-meet") && !esUrl(f("#alta-meet"))) return mostrar("#alta-msg", "El enlace de Meet tiene que empezar por https://", false);
    if(primera && primera <= new Date()) return mostrar("#alta-msg", "La primera clase ya ha pasado.", false);
    $("#alta-btn").disabled = true;
    var r = await sb.rpc("alta_alumno", { p: {
      nombre: f("#alta-nombre"), email: email, estado: $("#alta-estado").value, curso: $("#alta-curso").value, comunidad: $("#alta-comunidad").value,
      modalidad: modo, pareja_con: modo === "pareja" ? f("#alta-pareja") : "", meet: f("#alta-meet"), contacto_familia: f("#alta-familia"),
      nota_partida: np, nota_objetivo: no, proxima: primera ? primera.toISOString() : "",
      tipo: bono ? "bono" : "pau", n_clases: bono ? String(nClases) : "" } });
    if(r.error){ $("#alta-btn").disabled = false; return mostrar("#alta-msg", textoError(r.error), false); }
    var texto = f("#alta-nombre") + " dado de alta como " + $("#alta-estado").value + ".";
    if($("#alta-estado").value === "Activo"){
      try { await admin("invitar", r.data); texto += " Le ha llegado la invitación a " + email + "."; }
      catch(e){ texto += " Pero la invitación no se ha podido enviar (" + e.message + "): reenvíala desde su ficha."; }
    }
    $("#form-alta").reset(); $("#alta-pareja-campo").classList.add("hidden"); $("#alta-n-campo").classList.add("hidden");
    $("#alta-btn").disabled = false;
    mostrar("#alta-msg", texto, true);
    await cargar();
  });

  /* ---------- lista de alumnos ---------- */
  function pintarLista(){
    var abierto = document.querySelector("#lista [data-panel-eliminar]:not(.hidden)");
    var abiertoId = abierto ? abierto.getAttribute("data-panel-eliminar") : null;
    $("#lista").innerHTML = D.alumnos.length ? D.alumnos.map(function(a){
      var priv = por(D.alumnos_privado, "alumno_id", a.id)[0] || {};
      var tieneCuenta = D.perfiles.some(function(p){ return p.alumno_id === a.id; });
      var p = proxDe(a.id), id = a.id;
      var meta = esc(a.email) + ", " + esc(a.curso) + ", " + esc(a.comunidad || "sin comunidad") + ", " + (a.modalidad === "pareja" ? "en grupo" + (a.pareja_con ? " con " + esc(a.pareja_con) : "") : "individual") +
        ". " + hechasDe(id) + " de " + clasesDe(id).length + " clases hechas" + (p ? ", próxima la " + p.numero + (a.proxima ? " el " + esc(fmtFecha(fecha(a.proxima))) : " sin fecha") : "") + ".";
      var acceso = bloqueado(a) ? "cerrado." : !tieneCuenta ? "sin invitación todavía." : "invitación enviada; entra con su correo y su contraseña.";
      var sims = por(D.simulacros, "alumno_id", id).sort(function(x, y){ return x.orden - y.orden; });
      var cabecera = '<span class="name">' + esc(a.nombre) + '</span><span class="estado-badge' + (a.estado === "Activo" && !bloqueado(a) ? " activo" : "") + '">' +
        (bloqueado(a) ? "Terminado (" + esc(MOTIVOS[a.cierre_motivo]) + ")" : esc(a.estado)) + '</span>';
      var eliminar = '<div class="delete-panel' + (abiertoId === id ? "" : " hidden") + '" data-panel-eliminar="' + id + '"><h4>Eliminar los datos de ' + esc(a.nombre) + '</h4>' +
        '<p><b>No tiene deshacer.</b> Se borran su cuenta, sus clases, tareas con sus archivos, errores, simulacros, notas y el contacto de la familia. Solo queda la fecha, el alias y el motivo, y sus cobros, que se guardan para Hacienda.</p>' +
        '<fieldset><legend>Motivo</legend><div class="radio-row">' + Object.keys(MOTIVOS).map(function(m){
          return '<label class="radio"><input type="radio" name="mot-' + id + '" value="' + m + '"' + (a.cierre_motivo === m ? " checked" : "") + '> ' + MOTIVOS[m] + '</label>'; }).join("") + '</div></fieldset>' +
        '<div class="field"><label for="alias-' + id + '">Para confirmar, escribe «' + esc(a.nombre) + '»</label><input type="text" id="alias-' + id + '" autocomplete="off"></div>' +
        '<div class="danger-actions"><button class="btn btn-red" type="button" data-accion="eliminar" data-id="' + id + '">Eliminar definitivamente</button>' +
        '<button class="btn btn-plain" type="button" data-accion="cerrar-eliminar" data-id="' + id + '">Cancelar</button></div></div>';
      if(bloqueado(a)){
        return '<li>' + cabecera + '<div class="blocked-note"><b>Acceso cerrado' + (a.cierre_fecha ? " el " + esc(fmtDia(fecha(a.cierre_fecha))) : "") + '.</b> No puede entrar y sus datos están bloqueados. Cuando ya no haga falta conservarlos, elimínalos.</div>' +
          '<div class="danger-actions"><button class="btn btn-danger-outline" type="button" data-accion="abrir-eliminar" data-id="' + id + '">Eliminar sus datos del aula</button>' +
          '<button class="btn btn-plain" type="button" data-accion="reactivar" data-id="' + id + '">Reactivar</button></div>' + eliminar + '</li>';
      }
      return '<li>' + cabecera + '<span class="meta">' + meta + '</span>' +
        '<span class="meta">Contacto de la familia: ' + esc(priv.contacto_familia || "sin apuntar") + '</span>' +
        (function(){ var ta = D.tareas.filter(function(x){ return x.alumno_id === id && x.archivada_en == null && x.estado === "corregida"; })[0];
          return ta ? '<span class="meta">Su tarea actual ya está corregida. <button class="link-btn" type="button" data-accion="reabrir" data-tarea="' + ta.id + '" data-id="' + id + '">Reabrirla para que la repita</button></span>' : ''; })() +
        '<span class="meta">Acceso: ' + acceso + (a.estado === "Activo" ? ' <button class="link-btn" type="button" data-accion="invitar" data-id="' + id + '">' + (tieneCuenta ? "Reenviar la invitación" : "Enviar la invitación") + '</button>' : '') + '</span>' +
        '<span class="student-controls"><label for="est-' + id + '">Estado</label><select id="est-' + id + '" data-campo="estado" data-id="' + id + '">' +
          ["Interesado","Activo","En pausa","Terminado"].map(function(e){ return "<option" + (e === a.estado ? " selected" : "") + ">" + e + "</option>"; }).join("") + '</select>' +
        '<label for="com-' + id + '">Comunidad</label><select id="com-' + id + '" data-campo="comunidad" data-id="' + id + '">' +
          COMUNIDADES.map(function(c){ return "<option" + (c === a.comunidad ? " selected" : "") + ">" + esc(c) + "</option>"; }).join("") + '</select>' +
        '<label for="cur-' + id + '">Curso</label><select id="cur-' + id + '" data-campo="curso" data-id="' + id + '">' +
          CURSOS.concat(CURSOS.indexOf(a.curso) < 0 && a.curso ? [a.curso] : []).map(function(c){ return "<option" + (c === a.curso ? " selected" : "") + ">" + esc(c) + "</option>"; }).join("") + '</select></span>' +
        '<span class="student-controls"><label for="np-' + id + '">Nota de partida</label><input type="text" id="np-' + id + '" data-campo="nota_partida" data-id="' + id + '" value="' + esc(a.nota_partida || "") + '" inputmode="decimal">' +
        '<label for="no-' + id + '">Objetivo</label><input type="text" id="no-' + id + '" data-campo="nota_objetivo" data-id="' + id + '" value="' + esc(a.nota_objetivo || "") + '" inputmode="decimal"></span>' +
        '<span class="student-controls"><label for="mt-' + id + '">Meet</label><input type="url" id="mt-' + id + '" data-campo="meet" data-id="' + id + '" value="' + esc(a.meet || "") + '" placeholder="https://meet.google.com/..."></span>' +
        '<span class="student-controls avisos"><label><input type="checkbox" data-campo="recordatorio_clase" data-id="' + id + '"' + (a.recordatorio_clase !== false ? " checked" : "") + '> Correo la víspera de cada clase</label>' +
        '<label><input type="checkbox" data-campo="recordatorio_correccion" data-id="' + id + '"' + (a.recordatorio_correccion !== false ? " checked" : "") + '> Correo al corregir una tarea</label></span>' +
        '<div style="margin-top:10px"><span class="field-label">Simulacros</span>' + sims.map(function(s){
          return '<div class="sim-edit"><span class="nombre">' + esc(s.nombre) + '</span>' +
            '<input type="text" data-sim="' + s.id + '" data-sc="nota" value="' + esc(s.nota || "") + '" placeholder="Nota" style="width:80px" aria-label="Nota de ' + esc(s.nombre) + '">' +
            '<input type="text" data-sim="' + s.id + '" data-sc="error" value="' + esc(s.error || "") + '" placeholder="Error que más se repite" style="flex:1 1 200px" aria-label="Error de ' + esc(s.nombre) + '"></div>';
        }).join("") + '</div>' +
        cobrosHtml(a) +
        '<div class="danger-zone"><div class="danger-actions">' +
          '<button class="btn btn-plain" type="button" data-accion="baja" data-id="' + id + '">Dar de baja</button>' +
          '<button class="btn btn-plain" type="button" data-accion="fin" data-id="' + id + '">Fin de programa</button>' +
          '<button class="btn btn-danger-outline" type="button" data-accion="abrir-eliminar" data-id="' + id + '">Eliminar sus datos</button></div>' + eliminar + '</div></li>';
    }).join("") : '<li><span class="meta">Todavía no hay alumnos.</span></li>';
  }
  function euros(n){ return Number(n).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €"; }
  function cobrosHtml(a){
    var lista = por(D.pagos, "alumno_id", a.id).sort(function(x, y){ return x.fecha < y.fecha ? -1 : 1; });
    var cobrado = lista.filter(function(p){ return p.estado === "Pagado"; }).reduce(function(s, p){ return s + Number(p.importe); }, 0);
    var pendiente = lista.filter(function(p){ return p.estado === "Pendiente"; }).reduce(function(s, p){ return s + Number(p.importe); }, 0);
    var hoy = new Date().toISOString().slice(0, 10);
    return '<div style="margin-top:14px"><span class="field-label">Cobros</span>' +
      '<span class="meta">Cobrado: <b>' + euros(cobrado) + '</b>' + (pendiente ? ', pendiente: <b style="color:var(--red)">' + euros(pendiente) + '</b>' : '') + '.</span>' +
      (lista.length ? '<ul class="cancel-history">' + lista.map(function(p){
        return '<li>' + esc(fmtDia(new Date(p.fecha + "T12:00"))) + ': ' + esc(p.concepto) + ', ' + euros(p.importe) + ' por ' + esc(p.metodo) + '. ' +
          (p.estado === "Pagado" ? '<b style="color:var(--green)">Pagado</b>' : '<b style="color:var(--red)">Pendiente</b> <button class="link-btn" type="button" data-accion="cobrado" data-pago="' + p.id + '" data-id="' + a.id + '">Marcar como pagado</button>') + '</li>';
      }).join("") + '</ul>' : '') +
      '<div class="sim-edit" data-nuevo-pago="' + a.id + '">' +
        '<input type="text" class="pg-concepto" placeholder="Concepto" value="' + (por(D.simulacros, "alumno_id", a.id).length ? "Programa de 10 clases" : "Acompañamiento, " + clasesDe(a.id).length + " clases") + '" style="flex:1 1 180px" aria-label="Concepto del cobro">' +
        '<input type="text" class="pg-importe" inputmode="decimal" placeholder="Importe" style="width:90px" aria-label="Importe en euros">' +
        '<input type="date" class="pg-fecha" value="' + hoy + '" aria-label="Fecha del cobro">' +
        '<select class="pg-metodo" aria-label="Método"><option>Bizum</option><option>Transferencia</option></select>' +
        '<select class="pg-estado" aria-label="Estado"><option>Pagado</option><option>Pendiente</option></select>' +
        '<button class="btn btn-plain" type="button" data-accion="nuevo-pago" data-id="' + a.id + '" style="min-height:40px;padding:8px 14px">Apuntar</button>' +
      '</div><p class="hint">Los cobros se guardan aunque elimines los datos del alumno: hacen falta para Hacienda.</p></div>';
  }
  function pintarRegistro(){
    $("#registro").innerHTML = D.registro_eliminaciones.length ? D.registro_eliminaciones.slice().reverse().map(function(r){
      return "<li><b>" + esc(r.alias) + "</b>, eliminado el " + esc(fmtDia(fecha(r.fecha))) + ". Motivo: " + esc(MOTIVOS[r.motivo] || r.motivo) + ".</li>";
    }).join("") : "<li>Todavía no se ha eliminado a nadie.</li>";
  }
  function avisoLista(t, ok){ mostrar("#lista-msg", t, ok); $("#lista-msg").focus(); }

  $("#lista").addEventListener("change", async function(ev){
    var el = ev.target;
    if(el.hasAttribute("data-sim")){
      var campo = el.getAttribute("data-sc"), v = el.value.trim();
      if(campo === "nota"){ v = notaValida(v); if(v === null) return avisoLista("La nota tiene que ser un número de 0 a 10.", false); }
      var cambio = {}; cambio[campo] = v || (campo === "error" ? "" : null);
      if(campo === "nota") cambio.fecha = v ? new Date().toISOString().slice(0, 10) : null;
      var rs = await sb.from("simulacros").update(cambio).eq("id", el.getAttribute("data-sim"));
      if(rs.error) return avisoLista(textoError(rs.error), false);
      avisoLista("Simulacro guardado.", true); return cargar();
    }
    var id = el.getAttribute("data-id"), c = el.getAttribute("data-campo"); if(!id || !c) return;
    var a = alumno(id), val = el.value.trim(), upd = {};
    if(el.type === "checkbox") upd[c] = el.checked;
    else if(c === "nota_partida" || c === "nota_objetivo"){ val = notaValida(val); if(val === null) return avisoLista("La nota tiene que ser un número de 0 a 10.", false); upd[c] = val || null; }
    else if(c === "meet"){ if(val && !esUrl(val)) return avisoLista("El enlace de Meet tiene que empezar por https://", false); upd.meet = val || null; }
    else upd[c] = val;
    var r = await sb.from("alumnos").update(upd).eq("id", id);
    if(r.error) return avisoLista(textoError(r.error), false);
    var texto = a.nombre + ": cambio guardado.";
    if(c === "curso") texto = a.nombre + " pasa a " + val + ". " + (/^2º?\s*Bach/i.test(val) ? "En su aula ve lo de la PAU." : "En su aula ya no ve lo de la PAU (simulacros, libro y exámenes).");
    if(c === "estado"){
      try {
        if(val === "Terminado"){ await admin("revocar", id); texto = a.nombre + " queda como Terminado y su acceso, revocado."; }
        else if(val === "Activo" && !D.perfiles.some(function(p){ return p.alumno_id === id; })){ await admin("invitar", id); texto = a.nombre + " queda Activo y le ha llegado la invitación."; }
        else if(val !== "Activo") texto = a.nombre + " queda como " + val + ": no puede entrar mientras tanto.";
        else texto = a.nombre + " vuelve a estar Activo y puede entrar con su contraseña.";
      } catch(e){ texto += " Aviso: " + e.message; }
    }
    avisoLista(texto, true); await cargar();
  });

  $("#lista").addEventListener("click", async function(ev){
    var b = ev.target.closest && ev.target.closest("[data-accion]"); if(!b) return;
    var id = b.getAttribute("data-id"), acc = b.getAttribute("data-accion"), a = alumno(id);
    var panel = document.querySelector('[data-panel-eliminar="' + id + '"]');
    if(acc === "abrir-eliminar"){ panel.classList.toggle("hidden"); return; }
    if(acc === "cerrar-eliminar"){ panel.classList.add("hidden"); return avisoLista("Cancelado. No se ha borrado nada.", true); }
    if(acc === "nuevo-pago" || acc === "cobrado"){
      var rp;
      if(acc === "cobrado"){ rp = await sb.from("pagos").update({ estado: "Pagado" }).eq("id", b.getAttribute("data-pago")); }
      else {
        var caja = document.querySelector('[data-nuevo-pago="' + id + '"]');
        var imp = caja.querySelector(".pg-importe").value.trim().replace(",", ".");
        var con = caja.querySelector(".pg-concepto").value.trim();
        if(!con || !/^\d+(\.\d{1,2})?$/.test(imp)) return avisoLista("Escribe el concepto y el importe, por ejemplo 290 o 35,50.", false);
        rp = await sb.from("pagos").insert({ alumno_id: id, alias: a.nombre, concepto: con, importe: Number(imp),
          fecha: caja.querySelector(".pg-fecha").value || new Date().toISOString().slice(0, 10),
          metodo: caja.querySelector(".pg-metodo").value, estado: caja.querySelector(".pg-estado").value });
      }
      if(rp.error) return avisoLista(textoError(rp.error), false);
      avisoLista(acc === "cobrado" ? "Cobro marcado como pagado." : "Cobro apuntado para " + a.nombre + ".", true);
      return cargar();
    }
    b.disabled = true;
    try {
      if(acc === "invitar"){ await admin("invitar", id); avisoLista("Invitación enviada a " + a.email + ".", true); }
      if(acc === "reabrir"){
        var tid = b.getAttribute("data-tarea"), tt = D.tareas.filter(function(x){ return x.id === tid; })[0];
        var rr2 = await sb.rpc("pedir_repetir", { p_tarea: tid, p_comentario: (tt && tt.comentario) || "Revisa la tarea y vuelve a entregarla." });
        if(rr2.error) throw new Error(textoError(rr2.error));
        try { await sb.functions.invoke("avisos", { body: { accion: "repetir", tarea_id: tid } }); } catch(e){}
        avisoLista("Tarea de " + a.nombre + " reabierta: ya puede volver a entregarla.", true);
      }
      if(acc === "baja" || acc === "fin"){
        var r = await sb.from("alumnos").update({ cierre_motivo: acc, cierre_fecha: new Date().toISOString(), estado: "Terminado" }).eq("id", id);
        if(r.error) throw r.error;
        await admin("revocar", id);
        avisoLista(a.nombre + (acc === "baja" ? " queda de baja" : " termina el programa") + ": acceso cerrado y datos bloqueados." + (a.modalidad === "pareja" ? " Cambia el Meet compartido para el resto del grupo." : ""), true);
      }
      if(acc === "reactivar"){
        var r2 = await sb.from("alumnos").update({ cierre_motivo: null, cierre_fecha: null, estado: "Activo" }).eq("id", id);
        if(r2.error) throw r2.error;
        await admin("invitar", id);
        avisoLista(a.nombre + " vuelve a estar Activo. Le ha llegado una invitación nueva para crear su contraseña.", true);
      }
      if(acc === "eliminar"){
        var m = document.querySelector('input[name="mot-' + id + '"]:checked');
        if(!m){ b.disabled = false; return avisoLista("Elige el motivo. No se ha borrado nada.", false); }
        if($("#alias-" + id).value.trim() !== a.nombre){ b.disabled = false; return avisoLista("El nombre no coincide. No se ha borrado nada.", false); }
        await admin("eliminar", id, { motivo: m.value });
        avisoLista("Datos de " + a.nombre + " eliminados del aula.", true);
      }
    } catch(e){ b.disabled = false; return avisoLista(textoError(e), false); }
    await cargar();
  });

  iniciar();
})();
