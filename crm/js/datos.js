/* CRM Star Peak · capa de datos (Supabase o modo demostración ?demo=1) */
(function () {
  const API = 'https://dtaoatlzxqepgisuajbq.supabase.co/rest/v1/rpc/';
  const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR0YW9hdGx6eHFlcGdpc3VhamJxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg3MTkzMjEsImV4cCI6MjEwNDI5NTMyMX0.q_TkJggVORa4LsfhuHDIRdU8bjJ58Nh3VA47-VmQmaQ';
  const DEMO = /[?&]demo=1/.test(location.search);
  const ETAPAS = ['nuevo', 'contactado', 'cita', 'visita', 'cerrado'];
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Math.random().toString(16).slice(2) + Date.now());
  const ahora = () => new Date().toISOString();

  async function rpc(fn, body) {
    const r = await fetch(API + fn, {
      method: 'POST',
      headers: { apikey: window.SPE_KEY || KEY, Authorization: 'Bearer ' + (window.SPE_KEY || KEY), 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    });
    const t = await r.text();
    if (!r.ok) {
      let m = t; try { m = JSON.parse(t).message || t; } catch (e) {}
      const err = new Error(m); err.codigo = m; throw err;
    }
    return t ? JSON.parse(t) : null;
  }

  /* ---------------- modo real ---------------- */
  const real = {
    demo: false,
    token: () => localStorage.getItem('spe_crm_token'),
    async ingresar(usuario, pin) {
      const r = await rpc('spe_crm_ingresar', { p_usuario: usuario, p_pin: pin });
      if (!r || r.error || !r.token) throw new Error(r && r.error === 'bloqueado' ? 'bloqueado' : 'credenciales');
      localStorage.setItem('spe_crm_token', r.token); return r;
    },
    async cambiarPin(pin) { await rpc('spe_crm_cambiar_pin', { p_token: this.token(), p_pin: pin }); },
    async salir() { try { await rpc('spe_crm_salir', { p_token: this.token() }); } catch (e) {} localStorage.removeItem('spe_crm_token'); },
    async estado() { return rpc('spe_crm_estado', { p_token: this.token() }); },
    async lead(id, campos) { return rpc('spe_crm_lead', { p_token: this.token(), p_id: id || null, p_campos: campos }); },
    async reg(id, col, lead, datos) { return rpc('spe_crm_reg_guardar', { p_token: this.token(), p_id: id || null, p_col: col, p_lead: lead || null, p_datos: datos }); },
    async borrar(id) { return rpc('spe_crm_reg_borrar', { p_token: this.token(), p_id: id }); },
    async usuario(id, datos) { return rpc('spe_crm_usuario', { p_token: this.token(), p_id: id || null, p_datos: datos }); },
    async importar(filas, etiqueta) { return rpc('spe_crm_importar', { p_token: this.token(), p_filas: filas, p_etiqueta: etiqueta }); },
    async fusionar(a, b) { return rpc('spe_crm_fusionar', { p_token: this.token(), p_principal: a, p_duplicado: b }); }
  };

  /* ---------------- modo demostración (en memoria) ---------------- */
  let D = null;
  const demo = {
    demo: true,
    token: () => 'demo',
    async ingresar() { return { token: 'demo', cambiar_pin: false }; },
    async cambiarPin() {},
    async salir() { location.href = location.pathname + '?demo=1'; },
    async estado() { if (!D) D = generarDemo(); return JSON.parse(JSON.stringify(D)); },
    async lead(id, c) {
      const yo = D.yo.id; let l = D.leads.find(x => x.id === id);
      if (!l) {
        l = { id: id || uid(), creado: ahora(), nombre: c.nombre || 'Sin nombre', telefono: c.telefono || '', fuente: c.fuente || 'Ingreso manual CRM',
          tracking: { canal: 'manual' }, etapa: c.etapa || 'nuevo', estado: 'abierta', area: c.area || D.yo.area, responsable: c.responsable || yo,
          etiquetas: [], proyecto: {}, etapa_desde: ahora() };
        D.leads.unshift(l);
        evento(l.id, { tipo: 'creacion', texto: 'Ingresó por ' + l.fuente });
      }
      const antes = { ...l };
      for (const k of Object.keys(c)) {
        if (k === 'proyecto') l.proyecto = { ...l.proyecto, ...c.proyecto };
        else l[k] = c[k] === '' ? null : c[k];
      }
      if (antes.etapa !== l.etapa) { l.etapa_desde = ahora(); evento(l.id, { tipo: 'etapa', de: antes.etapa, a: l.etapa }); }
      if (antes.estado !== l.estado) evento(l.id, { tipo: 'estado', de: antes.estado, a: l.estado, motivo: l.motivo });
      if (antes.responsable !== l.responsable || antes.area !== l.area)
        evento(l.id, { tipo: 'asignacion', area_de: antes.area, area_a: l.area, resp_de: antes.responsable, resp_a: l.responsable });
      return l.id;
    },
    async reg(id, col, lead, datos) {
      let r = id && D.reg.find(x => x.id === id);
      if (r) { Object.assign(r, datos, { actualizado: ahora() }); return id; }
      r = { id: id || uid(), col, lead, autor: D.yo.id, creado: ahora(), actualizado: ahora(), ...datos };
      D.reg.push(r); return r.id;
    },
    async borrar(id) { D.reg = D.reg.filter(x => x.id !== id); },
    async usuario(id, d) {
      let u = D.usuarios.find(x => x.id === id);
      if (!u) { u = { id: uid(), activo: true, cambiar_pin: true }; D.usuarios.push(u); }
      const { resetear_pin, ...resto } = d; Object.assign(u, resto); if (resetear_pin) u.cambiar_pin = true; return u.id;
    },
    async importar(filas, etiqueta) {
      let imp = 0, dup = 0, inv = 0;
      for (const f of filas) {
        const t = String(f.telefono || '').replace(/\D/g, '').slice(-10);
        if (t.length < 10) { inv++; continue; }
        const ex = D.leads.find(l => String(l.telefono || '').replace(/\D/g, '').slice(-10) === t);
        if (ex) { if (!ex.etiquetas.includes(etiqueta)) ex.etiquetas.push(etiqueta); dup++; continue; }
        const id = uid();
        D.leads.unshift({ id, creado: ahora(), nombre: f.nombre || 'Sin nombre', telefono: '+57' + t, correo: f.correo || null, ciudad: f.ciudad || null,
          solucion: f.solucion || null, factura: f.factura || null, fuente: 'Base del cliente (importación)', tracking: { canal: 'importacion', lote: etiqueta },
          etapa: 'nuevo', estado: 'abierta', area: 'Comercial', responsable: null, etiquetas: [etiqueta], proyecto: {}, etapa_desde: ahora(), notas_viejas: f.notas || null });
        evento(id, { tipo: 'creacion', texto: 'Importado de la base del cliente · ' + etiqueta });
        imp++;
      }
      return { importados: imp, duplicados: dup, invalidos: inv };
    },
    async fusionar(a, b) {
      D.reg.forEach(r => { if (r.lead === b) r.lead = a; });
      const p = D.leads.find(l => l.id === a), d = D.leads.find(l => l.id === b);
      p.correo = p.correo || d.correo; p.ciudad = p.ciudad || d.ciudad; p.etiquetas = [...new Set([...p.etiquetas, ...d.etiquetas])];
      D.leads = D.leads.filter(l => l.id !== b);
      evento(a, { tipo: 'fusion', texto: 'Se unió un registro duplicado' });
    }
  };
  function evento(lead, datos, fecha, autor) {
    D.reg.push({ id: uid(), col: 'evento', lead, autor: autor === undefined ? D.yo.id : autor, creado: fecha || ahora(), actualizado: fecha || ahora(), ...datos });
  }

  function generarDemo() {
    let semilla = 7;
    const rnd = () => { semilla = (semilla * 16807) % 2147483647; return (semilla - 1) / 2147483646; };
    const de = a => a[Math.floor(rnd() * a.length)];
    const hoy = new Date();
    const hace = (dias, h) => { const d = new Date(hoy); d.setDate(d.getDate() - dias); d.setHours(h == null ? 8 + Math.floor(rnd() * 10) : h, Math.floor(rnd() * 60), 0, 0); return d.toISOString(); };
    const en = (dias, h) => { const d = new Date(hoy); d.setDate(d.getDate() + dias); d.setHours(h, 0, 0, 0); return d.toISOString(); };
    const U = [
      { nombre: 'Gerencia', usuario: 'gerencia', cargo: 'Gerente general', area: 'Gerencia', rol: 'administrador' },
      { nombre: 'Daniela Castro', usuario: 'daniela', cargo: 'Directora comercial', area: 'Comercial', rol: 'administrador' },
      { nombre: 'Sebastián Ortiz', usuario: 'sebastian', cargo: 'Asesor comercial', area: 'Comercial', rol: 'asesor' },
      { nombre: 'Valentina Rojas', usuario: 'valentina', cargo: 'Asesora comercial', area: 'Comercial', rol: 'asesor' },
      { nombre: 'Felipe Herrera', usuario: 'felipe', cargo: 'Ingeniero de diseño', area: 'Ingeniería', rol: 'coordinador' },
      { nombre: 'Natalia Suárez', usuario: 'natalia', cargo: 'Gestora de trámites', area: 'Trámites', rol: 'asesor' },
      { nombre: 'Jorge Ramírez', usuario: 'jorge', cargo: 'Jefe de instalaciones', area: 'Instalaciones', rol: 'coordinador' }
    ].map(u => ({ id: uid(), activo: true, cambiar_pin: false, ...u }));
    const asesores = U.filter(u => u.area === 'Comercial');
    const nombres = ['Carolina Méndez', 'Andrés Felipe Gómez', 'Hotel Campestre El Roble', 'Luz Marina Pardo', 'Ricardo Salazar', 'Finca La Esperanza', 'Paola Andrea Vargas',
      'Industrias Metálicas Sabana', 'Hernán Cárdenas', 'Juliana Restrepo', 'Colegio San Gabriel', 'Óscar Iván Molina', 'Diana Patricia León', 'Mauricio Beltrán',
      'Alejandra Quintero', 'Granja Avícola Los Pinos', 'Camilo Andrés Torres', 'Marcela Forero', 'Edificio Torre 93', 'Germán Alfonso Niño', 'Lucía Fernanda Ríos',
      'Santiago Guerrero', 'Restaurante La Fonda', 'Gloria Inés Bermúdez', 'Fabián Espitia', 'Natalia Acosta', 'Hostal Villa del Sol', 'Javier Murillo',
      'Adriana Sandoval', 'Cristian David Rueda', 'Bodegas El Dorado', 'María José Castillo', 'Rodrigo Vélez', 'Sandra Milena Ospina', 'Iglesia Bautista Central',
      'Felipe Arango', 'Viviana Cortés', 'Clínica Dental Sonríe', 'Pedro Pablo Rincón', 'Tatiana Lozano', 'Fernando Ibáñez', 'Ana Lucía Prieto'];
    const ciudades = ['Bogotá', 'Bogotá', 'Bogotá', 'Chía', 'Cajicá', 'Zipaquirá', 'Tunja', 'Villa de Leyva', 'La Mesa', 'Subachoque', 'Sopó', 'Funza', 'Mosquera', 'Paipa', 'Fusagasugá', 'Girardot'];
    const sol = ['Energía solar para mi casa o finca', 'Energía solar para empresa o industria', 'Cargador para carro eléctrico', 'Respaldo cuando se va la luz'];
    const fact = ['Menos de $300.000', '$300.000 a $800.000', '$800.000 a $3.000.000', 'Más de $3.000.000'];
    const camp = [['Meta Ads', 'SPE | FORMULARIO | BF-DIC26', 'general'], ['Meta Ads', 'SPE | CALIFICADOS | DIC26-ENE27', 'fincas'], ['Meta Ads', 'SPE | CALIFICADOS | DIC26-ENE27', 'cargadores'],
      ['Bot WhatsApp', '', ''], ['Instagram', '', ''], ['Referido', '', ''], ['Google', '', '']];
    const leads = [], reg = [];
    const ev = (lead, d, fecha, autor) => reg.push({ id: uid(), col: 'evento', lead, autor: autor || null, creado: fecha, actualizado: fecha, ...d });
    const distrib = ['nuevo', 'nuevo', 'nuevo', 'nuevo', 'nuevo', 'nuevo', 'nuevo', 'nuevo', 'contactado', 'contactado', 'contactado', 'contactado', 'contactado', 'contactado', 'contactado', 'contactado', 'contactado', 'contactado',
      'cita', 'cita', 'cita', 'cita', 'cita', 'cita', 'cita', 'visita', 'visita', 'visita', 'visita', 'visita', 'cerrado', 'cerrado', 'cerrado', 'cerrado', 'cerrado', 'contactado', 'contactado', 'cita', 'nuevo', 'visita', 'contactado', 'cerrado'];
    nombres.forEach((n, i) => {
      const etapa = distrib[i % distrib.length];
      const dias = Math.floor(rnd() * 40) + (etapa === 'nuevo' ? 0 : 3);
      const creado = hace(etapa === 'nuevo' ? Math.floor(rnd() * 4) : dias);
      const c = de(camp), s = /Hotel|Finca|Hostal|Granja/.test(n) ? sol[0] : /Industrias|Bodegas|Edificio|Colegio|Clínica|Restaurante|Iglesia/.test(n) ? sol[1] : de(sol);
      const resp = etapa === 'nuevo' && rnd() < .5 ? null : de(asesores).id;
      const area = etapa === 'visita' ? (rnd() < .6 ? 'Ingeniería' : 'Comercial') : etapa === 'cerrado' ? de(['Instalaciones', 'Trámites', 'Comercial']) : 'Comercial';
      const respFinal = area === 'Comercial' ? resp : U.find(u => u.area === area).id;
      const valor = s === sol[1] ? 60e6 + Math.round(rnd() * 140) * 1e6 : s === sol[2] ? 3.5e6 + Math.round(rnd() * 4) * 5e5 : 14e6 + Math.round(rnd() * 30) * 1e6;
      let estado = 'abierta', motivo = null;
      if (etapa === 'cerrado') estado = 'ganada';
      if ((etapa === 'contactado' || etapa === 'cita') && rnd() < .16) { estado = 'perdida'; motivo = de(['Precio', 'Eligió otra empresa', 'No contesta', 'Sin presupuesto por ahora']); }
      const tel = '+57 3' + (10 + Math.floor(rnd() * 40)) + ' ' + (100 + Math.floor(rnd() * 899)) + ' ' + (1000 + Math.floor(rnd() * 8999));
      const id = uid();
      const desde = new Date(new Date(creado).getTime() + Math.floor(rnd() * Math.max(1, dias - 1)) * 864e5).toISOString();
      const l = { id, creado, nombre: n, telefono: tel, correo: rnd() < .6 ? n.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').split(' ').slice(0, 2).join('.') + '@correo.com' : null,
        ciudad: de(ciudades), solucion: s, inmueble: s === sol[1] ? 'Bodega o planta' : de(['Casa', 'Apartamento', 'Finca', 'Local']), factura: s === sol[2] ? 'No sé / no aplica' : de(fact),
        plazo: de(['Lo antes posible', 'Este mes', 'En 1 a 3 meses', 'Solo estoy averiguando']), fuente: c[0], tracking: c[1] ? { utm_source: 'facebook', utm_campaign: c[1], utm_content: c[2] } : { canal: c[0].toLowerCase() },
        temperatura: de(['caliente', 'tibio', 'tibio', 'frio']), etapa, estado, motivo, area, responsable: respFinal, valor: etapa === 'nuevo' ? null : valor,
        probabilidad: { nuevo: 10, contactado: 20, cita: 40, visita: 60, cerrado: 100 }[etapa], cierre: en(Math.floor(rnd() * 50) + 5, 0).slice(0, 10),
        etiquetas: [c[1].includes('BF') ? 'Black Friday 2026' : c[1] ? 'Campaña dic-ene' : null, /Hotel|Finca|Hostal/.test(n) ? 'Finca u hotel' : null, s === sol[2] ? 'Carro eléctrico' : null].filter(Boolean),
        proyecto: { techo: de(['Teja de barro', 'Placa de concreto', 'Teja termoacústica', 'Cubierta metálica']), operador: de(['Enel', 'EBSA', 'Enel', 'Codensa']), kwp: s === sol[2] ? '' : String(3 + Math.round(rnd() * 20)) },
        etapa_desde: etapa === 'nuevo' ? creado : desde, primera_respuesta: etapa === 'nuevo' ? null : new Date(new Date(creado).getTime() + (2 + Math.floor(rnd() * 40)) * 6e4).toISOString(),
        notas_viejas: c[0] === 'Bot WhatsApp' || rnd() < .4 ? '[Cliente ' + de(['caliente', 'tibio']) + '] Resumen de Estela: le interesa reducir la factura, vive en ' + de(ciudades) + ', pide visita.' : null };
      leads.push(l);
      ev(id, { tipo: 'creacion', texto: 'Ingresó por ' + c[0] + (c[1] ? ' · campaña ' + c[1] : '') }, creado);
      const orden = ['nuevo', 'contactado', 'cita', 'visita', 'cerrado'];
      let t = new Date(creado).getTime();
      for (let k = 1; k <= orden.indexOf(etapa); k++) { t += (4 + rnd() * 50) * 36e5; ev(id, { tipo: 'etapa', de: orden[k - 1], a: orden[k] }, new Date(Math.min(t, Date.now() - 36e5)).toISOString(), respFinal); }
      if (etapa !== 'nuevo') {
        const f1 = new Date(new Date(creado).getTime() + 3e5).toISOString();
        reg.push({ id: uid(), col: 'mensaje', lead: id, creado: f1, actualizado: f1, canal: 'whatsapp', direccion: 'saliente', autor_tipo: 'bot', texto: 'Hola ' + n.split(' ')[0] + ', soy Estela de Star Peak Energy. Vi que te interesa ' + s.toLowerCase() + '. ¿Me cuentas cuánto pagas de luz al mes?' });
        const f2 = new Date(new Date(creado).getTime() + 9e5).toISOString();
        reg.push({ id: uid(), col: 'mensaje', lead: id, creado: f2, actualizado: f2, canal: 'whatsapp', direccion: 'entrante', autor_tipo: 'cliente', texto: de(['Hola, pago como 450 mil', 'Buenas, quiero saber precios', 'Me interesa para la finca', 'Hola, sí, ¿cuándo pueden venir?']) });
      }
      if (estado === 'perdida') ev(id, { tipo: 'estado', de: 'abierta', a: 'perdida', motivo }, hace(Math.floor(rnd() * 3)), respFinal);
      if (rnd() < .55 && etapa !== 'nuevo') {
        const f = hace(Math.floor(rnd() * 6));
        reg.push({ id: uid(), col: 'nota', lead: id, autor: respFinal || asesores[0].id, creado: f, actualizado: f, fijada: rnd() < .2,
          texto: de(['Cliente pide cotización con baterías. Tiene techo en teja de barro, hay que revisar estructura.', 'Prefiere que lo llamen después de las 5 p. m.',
            'Ya tiene otra cotización, hay que mostrar garantía y respaldo.', 'Envié información por WhatsApp, quedó de revisarla con la esposa.', 'Pidió visita técnica para el sábado en la mañana.']) });
      }
      if (estado === 'abierta' && etapa !== 'cerrado' && rnd() < .7) {
        const v = Math.floor(rnd() * 7) - 2;
        reg.push({ id: uid(), col: 'tarea', lead: id, autor: respFinal, creado: hace(2), actualizado: hace(1), titulo: de(['Llamar para confirmar datos de la factura', 'Enviar cotización', 'Hacer seguimiento por WhatsApp', 'Confirmar visita técnica', 'Revisar plano del techo']),
          tipo: de(['llamar', 'cotizacion', 'whatsapp', 'visita']), vence: en(v, 9 + Math.floor(rnd() * 8)), prioridad: de(['alta', 'media', 'media', 'baja']), estado: 'pendiente', responsable: respFinal || asesores[1].id });
      }
      if (etapa === 'cita' || etapa === 'visita' || (etapa === 'cerrado' && rnd() < .7)) {
        const futura = etapa === 'cita';
        const f = futura ? en(Math.floor(rnd() * 12) - 1, 8 + Math.floor(rnd() * 9)) : hace(3 + Math.floor(rnd() * 10), 9 + Math.floor(rnd() * 6));
        reg.push({ id: uid(), col: 'cita', lead: id, autor: respFinal, creado: hace(5), actualizado: hace(2), tipo: etapa === 'cita' && rnd() < .3 ? 'llamada' : 'visita', fecha: f, duracion: 60,
          direccion: de(['Calle 145 # 12-30', 'Vereda El Rosal, finca La Pradera', 'Km 3 vía Chía - Cajicá', 'Carrera 7 # 72-41', 'Centro, frente al parque principal']),
          responsable: U.find(u => u.area === 'Ingeniería').id, estado: futura ? (new Date(f) < hoy ? 'no_asistio' : de(['programada', 'confirmada'])) : de(['asistio', 'asistio', 'asistio', 'no_asistio']) });
      }
      if (etapa === 'cerrado') reg.push({ id: uid(), col: 'resena', lead: id, autor: null, creado: hace(1), actualizado: hace(1), estado: de(['pendiente', 'enviada', 'recibida']) });
    });
    // un par de traspasos y llamadas
    leads.filter(l => l.area === 'Ingeniería').slice(0, 3).forEach(l => {
      ev(l.id, { tipo: 'traspaso', area_de: 'Comercial', area_a: 'Ingeniería', resp_a: l.responsable, texto: 'Cliente calificado, factura alta. Necesita diseño con 10 paneles y revisar techo.' }, l.etapa_desde, asesores[1].id);
    });
    leads.slice(5, 14).forEach(l => ev(l.id, { tipo: 'llamada', resultado: de(['Contestó', 'No contestó', 'Volver a llamar']), texto: 'Llamada de seguimiento.' }, hace(Math.floor(rnd() * 5)), l.responsable || asesores[0].id));
    const yo = U[1];
    const base = [
      ...['Precio', 'Eligió otra empresa', 'No contesta', 'No es viable técnicamente', 'Sin presupuesto por ahora', 'Solo estaba averiguando', 'Fuera de la zona de cobertura'].map(n => ({ col: 'motivo', nombre: n })),
      ...['Black Friday 2026', 'Campaña dic-ene', 'Reactivación', 'Empresa', 'Finca u hotel', 'Carro eléctrico', 'Referido'].map(n => ({ col: 'etiqueta', nombre: n })),
      { col: 'ajuste', empresa: 'Star Peak Energy S.A.S.', enlace_resenas: '', correo_estado: 'pendiente', manychat_estado: 'pendiente' },
      { col: 'inversion', desde: hace(30).slice(0, 10), hasta: hace(13).slice(0, 10), campana: 'SPE | FORMULARIO | BF-DIC26', valor: 1850000 },
      { col: 'inversion', desde: hace(12).slice(0, 10), hasta: hace(0).slice(0, 10), campana: 'SPE | CALIFICADOS | DIC26-ENE27', valor: 1320000 },
      { col: 'campo', nombre: 'Tipo de techo', clave: 'techo', tipo: 'texto' },
      { col: 'campo', nombre: 'Operador de red', clave: 'operador', tipo: 'texto' },
      { col: 'campo', nombre: 'Potencia estimada (kWp)', clave: 'kwp', tipo: 'numero' },
      ...[['primer_contacto', 'Primer contacto por WhatsApp', 'Lead nuevo del formulario o anuncio', 'whatsapp', 1, true, true],
        ['sin_respuesta_1', 'Recordatorio 1 sin respuesta', 'El cliente no contestó el primer mensaje', 'whatsapp', 10, true, true],
        ['sin_respuesta_2', 'Recordatorio 2 sin respuesta', 'Sigue sin contestar', 'whatsapp', 1080, true, true],
        ['sin_respuesta_3', 'Recordatorio 3 sin respuesta', 'Sigue sin contestar', 'whatsapp', 4320, true, true],
        ['cita_24h', 'Confirmación de cita 24 h antes', 'Cita agendada', 'whatsapp', -1440, true, false],
        ['cita_2h', 'Recordatorio de cita 2 h antes', 'Cita agendada', 'whatsapp', -120, true, false],
        ['no_asistio', 'Reprogramar si no asistió', 'Cita marcada como no asistió', 'whatsapp', 60, true, false],
        ['tarea_vencida', 'Aviso de tarea vencida', 'Tarea pasa su fecha sin cumplirse', 'interno', 0, true, true],
        ['resena', 'Solicitud de reseña en Google', 'Oportunidad pasa a Proyecto Cerrado', 'whatsapp', 4320, true, false],
        ['correo_bienvenida', 'Correo de bienvenida', 'Lead nuevo con correo', 'correo', 5, false, false],
        ['instagram_manychat', 'Leads de Instagram (ManyChat)', 'Mensaje o comentario en Instagram', 'instagram', 0, false, false]]
        .map(a => ({ col: 'automatizacion', clave: a[0], nombre: a[1], disparador: a[2], canal: a[3], minutos: a[4], activa: a[5], conectada: a[6], texto: 'Mensaje configurado para ' + a[1].toLowerCase() + '.' }))
    ].map(x => ({ id: uid(), lead: null, autor: null, creado: hace(40), actualizado: hace(40), ...x }));
    reg.push(...base);
    leads.slice(0, 12).forEach(l => {
      if (l.notas_viejas) return;
      const f = hace(Math.floor(rnd() * 3));
      reg.push({ id: uid(), col: 'evento', lead: l.id, autor: null, creado: f, actualizado: f, tipo: 'auto', texto: 'Estela envió el recordatorio de 10 minutos' });
    });
    reg.push({ id: uid(), col: 'notificacion', lead: leads[3].id, autor: asesores[1].id, creado: hace(0, 9), actualizado: hace(0, 9), usuario: yo.id, texto: 'Daniela Castro te mencionó en una nota', leida: false });
    leads.sort((a, b) => b.creado.localeCompare(a.creado));
    return { yo: { id: yo.id, nombre: yo.nombre, usuario: yo.usuario, cargo: yo.cargo, area: yo.area, rol: yo.rol }, usuarios: U, leads, reg };
  }

  window.SPE = { api: DEMO ? demo : real, DEMO, ETAPAS, uid };
})();
