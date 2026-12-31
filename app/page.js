'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '../lib/supabaseClient';
import TopNav from './components/TopNav';
import Icon from './components/Icon';
import { leerTodo } from '../lib/paginar';

const diasEntre = (desde) =>
  Math.max(0, Math.floor((Date.now() - new Date(desde).getTime()) / 86400000));

// ¿La factura está estancada en ese eje? (entró a su etapa actual hace más
// días que el umbral de alertas_config para ese circuito/estatus).
function ejeEstancado(hist, circuito, valor, umbralMap) {
  const propias = hist.filter((h) => h.circuito === circuito && h.estatus === valor);
  if (!propias.length) return false;
  const entrada = propias.reduce((m, h) => (h.fecha > m ? h.fecha : m), propias[0].fecha);
  const lim = umbralMap[`${circuito}:${valor}`];
  return lim != null && diasEntre(entrada) > lim;
}

export default function Portal() {
  const router = useRouter();
  const [cargando, setCargando] = useState(true);
  const [usuario, setUsuario] = useState(null);
  const [c, setC] = useState({});

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { router.replace('/login'); return; }

      // Si quien entra es un jefe de servicio (por correo), va directo a su panel de validación.
      // Si es un administrador (Subdirector), va directo a su panel /admin.
      try {
        const email = (session.user?.email || '').toLowerCase();
        if (email) {
          const matricula = email.includes('@') ? email.split('@')[0] : email;
          const { data: adm } = await supabase.from('administradores').select('id')
            .or(`email.eq.${email},matricula.eq.${matricula}`).eq('activo', true).limit(1);
          if (adm && adm.length) { router.replace('/admin'); return; }
          const { data: js } = await supabase.from('jefes_servicio').select('id')
            .or(`email.eq.${email},matricula.eq.${matricula}`).eq('activo', true).limit(1);
          if (js && js.length) { router.replace('/validacion'); return; }
        }
      } catch { /* si la tabla no existe aún, seguir normal */ }

      const { data: u } = await supabase
        .from('usuarios')
        .select('nombre, rol')
        .eq('auth_id', session.user.id)
        .single();
      setUsuario(u);

      // Cuenta filas de una tabla; 0 si falla (tabla faltante, etc.).
      const n = async (tabla, filtro) => {
        try {
          let q = supabase.from(tabla).select('*', { count: 'exact', head: true });
          if (filtro) q = filtro(q);
          const { count, error } = await q;
          if (error) return 0;
          return count ?? 0;
        } catch { return 0; }
      };

      // Seguimiento: facturas activas (no 'gasto_reflejado') y estancadas
      // (cualquiera de los 3 ejes supera su umbral). Resiliente si el
      // esquema de 3 ejes aún no se migró.
      const seguimiento = async () => {
        try {
          const [rF, rA, rH] = await Promise.all([
            // Por páginas: Supabase corta en 1,000 filas (facturas e historial ya pasan de eso).
            leerTodo((d, h) => supabase.from('facturas').select('id, estatus_general, estatus_firmas, estatus_pedido_recepcion').eq('anulada', false).order('id').range(d, h)),
            leerTodo((d, h) => supabase.from('alertas_config').select('circuito, estatus, dias_umbral').range(d, h)),
            leerTodo((d, h) => supabase.from('factura_estatus_historial').select('factura_id, circuito, estatus, fecha').order('id').range(d, h)),
          ]);
          if (rF.error) return { activas: 0, estancadas: 0 };
          const umbralMap = {};
          (rA.data || []).forEach((a) => (umbralMap[`${a.circuito}:${a.estatus}`] = a.dias_umbral));
          const histByF = {};
          (rH.data || []).forEach((h) => (histByF[h.factura_id] ||= []).push(h));

          let activas = 0, estancadas = 0;
          for (const f of rF.data || []) {
            if (f.estatus_general !== 'gasto_reflejado') activas++;
            const hist = histByF[f.id] || [];
            const est =
              ejeEstancado(hist, 'general', f.estatus_general, umbralMap) ||
              ejeEstancado(hist, 'firmas', f.estatus_firmas, umbralMap) ||
              ejeEstancado(hist, 'pedido_recepcion', f.estatus_pedido_recepcion, umbralMap);
            if (est) estancadas++;
          }
          return { activas, estancadas };
        } catch { return { activas: 0, estancadas: 0 }; }
      };

      const [facturas, contratos, cuentas, seg] = await Promise.all([
        n('facturas'),
        n('contratos'),
        n('disponibilidad_presupuestal'),
        seguimiento(),
      ]);

      setC({ facturas, contratos, cuentas, activas: seg.activas, estancadas: seg.estancadas });
      setCargando(false);
    })();
  }, [router]);

  const salir = async () => {
    await supabase.auth.signOut();
    router.replace('/login');
  };

  if (cargando) return <p className="cargando">Cargando…</p>;

  const tarjetas = [
    // ---- Facturas ----
    { grupo: 'Facturas', icon: 'facturas', titulo: 'Seguimiento', desc: 'Estatus general + circuitos de firmas y pedido-recepción, con alertas de estancamiento.', cifra: c.estancadas, etiqueta: `estancada(s) · ${c.activas} en seguimiento`, alerta: true, ruta: '/facturas' },
    { grupo: 'Facturas', icon: 'mas', titulo: 'Capturar factura', desc: 'Ingreso de las facturas recibidas del proveedor.', cifra: c.facturas, etiqueta: 'facturas capturadas', ruta: '/facturas/nueva' },
    { grupo: 'Facturas', icon: 'validacion', titulo: 'Validación del servicio', desc: 'El jefe valida las facturas que se le enviaron y genera el oficio de cumplimiento/incumplimiento.', cifra: '—', etiqueta: 'bandeja de jefes', ruta: '/validacion' },
    { grupo: 'Facturas', icon: 'oficios', titulo: 'Oficios emitidos', desc: 'Envío a pago, devolución y validación. Busca por folio.', cifra: '—', etiqueta: 'buscar por folio', ruta: '/oficios' },
    // ---- Presupuesto ----
    { grupo: 'Presupuesto', icon: 'presupuesto', titulo: 'Cédula de gasto', desc: 'Avance presupuestal por cuenta (presupuesto, gasto, pasivo, disponible) — la cédula que ya usan.', cifra: c.cuentas, etiqueta: 'cuenta(s) con datos', ruta: '/cedula' },
    { grupo: 'Presupuesto', icon: 'carpeta', titulo: 'Contratos', desc: 'Cédula de contratos: gasto, pagos, pasivo y apoyos por contrato.', cifra: c.contratos, etiqueta: 'contratos', ruta: '/contratos' },
    { grupo: 'Presupuesto', icon: 'salud', titulo: 'Folios de subrogados', desc: 'Resumen por contrato: folios facturados, en devengo y cancelados. Entra a un contrato para ver su detalle.', cifra: '—', etiqueta: 'devengo y facturados', ruta: '/subrogados' },
    { grupo: 'Presupuesto', icon: 'recibo', titulo: 'Dictámenes', desc: 'Suficiencia FINAT (IMKK036) por contrato y mes.', cifra: '—', etiqueta: 'suficiencia', ruta: '/dictamenes' },
    // ---- Catálogos y reportes ----
    { grupo: 'Catálogos y reportes', icon: 'catalogos', titulo: 'Catálogos', desc: 'Contratos, precios, proveedores, cuentas y jefaturas — editable.', cifra: '—', etiqueta: 'editar', ruta: '/catalogos' },
    { grupo: 'Catálogos y reportes', icon: 'subir', titulo: 'Cargar reportes', desc: 'Importa OOAD / FINAT (incluida la disponibilidad) para conciliar y reflejar el gasto.', cifra: '—', etiqueta: 'OOAD · FINAT', ruta: '/comprobantes' },
    { grupo: 'Catálogos y reportes', icon: 'reportes', titulo: 'Exportar reportes', desc: 'Consultas financieras: facturas, vigencias… en Excel o PDF.', cifra: '—', etiqueta: 'exportables', ruta: '/reportes' },
    { grupo: 'Catálogos y reportes', icon: 'institucion', titulo: 'Panel de dirección', desc: 'Estado de la facturación por etapa y capítulo (solo consulta).', cifra: '—', etiqueta: 'dirección', ruta: '/admin' },
  ];
  const GRUPOS = ['Facturas', 'Presupuesto', 'Catálogos y reportes'];

  // Rol AUO (ventanilla): panel simplificado, enfocado en capturar y dar
  // seguimiento (el captura ya está en el botón grande de arriba).
  const esAuo = usuario?.rol === 'auo';
  // Jefa de Contabilidad: tablero de consulta (lo demás llega por el menú).
  const esContabilidad = usuario?.rol === 'jefa_contabilidad';
  const AUO_VISIBLES = new Set(['Seguimiento', 'Oficios emitidos']);
  const CONTA_VISIBLES = new Set(['Seguimiento', 'Cédula de gasto', 'Contratos', 'Dictámenes']);
  const visibles = esAuo
    ? tarjetas.filter((t) => AUO_VISIBLES.has(t.titulo))
    : esContabilidad
      ? tarjetas.filter((t) => CONTA_VISIBLES.has(t.titulo))
      : tarjetas;
  // Saludo de bienvenida según la hora (sin el nombre de la cuenta).
  const hora = new Date().getHours();
  const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
  // Cargo según el rol, para personalizar el portal.
  const CARGO = {
    jefa_finanzas: 'Jefa del Departamento de Finanzas',
    jefe_presupuesto: 'Jefe de la Oficina de Presupuesto',
    tecnico_info_contable: 'Técnico en Información Contable',
    jefa_contabilidad: 'Jefa de la Oficina de Contabilidad',
    auo: 'Ventanilla de facturación',
  };
  const cargo = CARGO[usuario?.rol] || '';
  const primerNombre = (usuario?.nombre || '').trim().split(/\s+/)[0] || '';

  return (
    <>
      <TopNav />

      <main className="contenedor">
        <h1 className="titulo">
          {saludo}{primerNombre ? `, ${primerNombre}` : ''}
        </h1>
        <p className="subtitulo">
          {usuario?.nombre && cargo
            ? `${usuario.nombre} · ${cargo} — HGZ No. 02`
            : esAuo
              ? 'Captura tus facturas y dales seguimiento.'
              : 'Seguimiento de facturas desde su ingreso en ventanilla hasta que se refleja el gasto.'}
        </p>

        {esAuo && (
          <Link
            href="/facturas/nueva"
            className="boton"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 8,
              fontSize: 16, padding: '14px 24px', textDecoration: 'none',
              margin: '4px 0 22px',
            }}
          >
            <Icon name="mas" size={18} /> Capturar nueva factura
          </Link>
        )}

        {!esAuo && !esContabilidad && (
          <Link
            href="/avisos"
            style={{
              display: 'flex', alignItems: 'center', gap: 14, textDecoration: 'none', color: 'inherit',
              background: 'var(--blanco)', border: '1px solid var(--borde)', borderLeft: '5px solid var(--verde)',
              borderRadius: 12, padding: '16px 20px', margin: '0 0 22px',
            }}
          >
            <div style={{ width: 44, height: 44, borderRadius: 12, background: '#e5f3ea', color: 'var(--verde)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon name="carpeta" size={22} /></div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 16, fontWeight: 700 }}>Entrar a la bandeja de avisos</div>
              <div style={{ fontSize: 13, color: 'var(--texto-suave)' }}>Tablero del día: capturas, disponible, alertas de presupuesto y todo lo que hay que atender.</div>
            </div>
            <div style={{ color: 'var(--verde)', display: 'flex' }}><Icon name="avanzar" size={22} /></div>
          </Link>
        )}

        {(esAuo
          ? [['Accesos', visibles]]
          : GRUPOS.map((g) => [g, visibles.filter((t) => t.grupo === g)]).filter(([, arr]) => arr.length)
        ).map(([grupo, arr]) => (
          <section key={grupo} style={{ marginBottom: 22 }}>
            <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.7px', color: 'var(--verde)', margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <span>{grupo}</span><span style={{ flex: 1, height: 1, background: 'var(--borde)' }} />
            </div>
            <div className="rejilla">
              {arr.map((t) => (
                <Link key={t.titulo} href={t.ruta} className="tarjeta" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <div style={{ width: 40, height: 40, borderRadius: 11, background: '#e5f3ea', color: 'var(--verde)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}><Icon name={t.icon} size={21} /></div>
                  <h3>{t.titulo}</h3>
                  <p>{t.desc}</p>
                  <div className={t.alerta && t.cifra > 0 ? 'cifra alerta' : 'cifra'}>{t.cifra}</div>
                  <div className="etiqueta">{t.etiqueta}</div>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </main>
    </>
  );
}
