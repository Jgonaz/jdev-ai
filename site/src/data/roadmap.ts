// Datos de ejemplo de la pestaña Roadmap del panel simulado. Nada es real. Los proyectos van en el mismo orden que
// `panel.projects` de los diccionarios; `null` es un proyecto sin roadmap. La regla de la siguiente tarea y de los
// textos de estado es la del panel real (`panel/src/lib/roadmap.ts`): la usan el servidor, al pintar, y el script del
// panel, al marcar una tarea como hecha.

export type RoadmapTask = {
  /** Posición: fase y orden («2.1»). Es también su identificador. */
  id: string;
  title: string;
  text: string;
  owner: 'persona' | 'agente';
  status: 'todo' | 'doing' | 'done';
  deps: string[];
};

export type RoadmapLabels = {
  /** `{d}` hechas y `{t}` en total. */
  progress: string;
  waitingOne: string;
  /** `{n}`: cuántas. */
  waitingMany: string;
  done: string;
  doing: string;
  yours: string;
  ready: string;
  /** `{x}`: posiciones de las tareas a las que espera. */
  waitsFor: string;
};

export type TaskView = { kind: 'done' | 'doing' | 'ready' | 'waiting'; yours: boolean; next: boolean; text: string };
export type RoadmapView = { tasks: Record<string, TaskView>; done: number; total: number; percent: number; progress: string; waiting: string };

/** Estado de cada tarea y resumen del roadmap. Las tareas van en el orden del plan. */
export function viewRoadmap(tasks: Pick<RoadmapTask, 'id' | 'owner' | 'status' | 'deps'>[], l: RoadmapLabels): RoadmapView {
  const isDone = (id: string) => tasks.find((t) => t.id === id)?.status === 'done';
  const views: Record<string, TaskView> = {};
  let nextFound = false;
  let yours = 0;
  for (const t of tasks) {
    const missing = t.deps.filter((d) => !isDone(d));
    const ready = t.status === 'todo' && missing.length === 0;
    const mine = ready && t.owner === 'persona';
    if (mine) yours += 1;
    views[t.id] = {
      kind: t.status !== 'todo' ? t.status : ready ? 'ready' : 'waiting',
      yours: mine,
      next: ready && !nextFound,
      text: t.status === 'done' ? l.done : t.status === 'doing' ? l.doing : mine ? l.yours : ready ? l.ready : l.waitsFor.replace('{x}', missing.join(', ')),
    };
    if (ready) nextFound = true;
  }
  const done = tasks.filter((t) => t.status === 'done').length;
  return {
    tasks: views,
    done,
    total: tasks.length,
    percent: Math.round((done / tasks.length) * 100),
    progress: l.progress.replace('{d}', String(done)).replace('{t}', String(tasks.length)),
    waiting: yours === 0 ? '' : yours === 1 ? l.waitingOne : l.waitingMany.replace('{n}', String(yours)),
  };
}

type RoadmapScreen = {
  labels: RoadmapLabels & {
    tab: string;
    phase: string;
    next: string;
    you: string;
    agent: string;
    byYou: string;
    byAgent: string;
    filter: string;
    filters: { id: string; label: string }[];
    noneYours: string;
    plan: string;
    dependsOn: string;
    unblocks: string;
    markDone: string;
    work: string;
    continue: string;
    emptyTitle: string;
    emptyText: string;
    create: string;
  };
  projects: ({ phases: { name: string; tasks: RoadmapTask[] }[] } | null)[];
};

export const roadmap: Record<'es' | 'en', RoadmapScreen> = {
  es: {
    labels: {
      tab: 'Roadmap',
      progress: '{d} de {t}',
      waitingOne: '1 tarea te espera',
      waitingMany: '{n} tareas te esperan',
      done: 'Hecha',
      doing: 'En curso',
      yours: 'Te espera',
      ready: 'Lista',
      waitsFor: 'Espera a {x}',
      phase: 'Fase',
      next: 'Siguiente',
      you: 'Tú',
      agent: 'Agente',
      byYou: 'la haces tú',
      byAgent: 'la hace el agente',
      filter: 'Filtrar las tareas',
      filters: [
        { id: 'all', label: 'Todas' },
        { id: 'pending', label: 'Pendientes' },
        { id: 'waiting', label: 'Te esperan' },
      ],
      noneYours: 'Ninguna tarea te espera ahora.',
      plan: 'Tareas del roadmap',
      dependsOn: 'depende de',
      unblocks: 'desbloquea',
      markDone: 'Marcar como hecha',
      work: 'Trabajar en esto',
      continue: 'Continuar el roadmap',
      emptyTitle: 'Este proyecto no tiene roadmap',
      emptyText:
        'Un roadmap es el plan de trabajo ordenado por fases: qué se va a hacer, en qué orden y qué pasos son tuyos. Un agente propone las fases y las tareas, y las escribe en docs/roadmap cuando las confirmas.',
      create: 'Crear el roadmap con un agente',
    },
    projects: [
      {
        phases: [
          {
            name: 'Catálogo y carrito',
            tasks: [
              { id: '1.1', title: 'Listado de productos paginado', text: 'Listado por categorías con paginación por cursor.', owner: 'agente', status: 'done', deps: [] },
              { id: '1.2', title: 'Carrito con cupones', text: 'Totales con cupones fijos y de porcentaje.', owner: 'agente', status: 'done', deps: ['1.1'] },
            ],
          },
          {
            name: 'Cuentas y pago',
            tasks: [
              { id: '2.1', title: 'Login con passkeys', text: 'Entrar sin contraseña con la huella o el PIN del dispositivo.', owner: 'agente', status: 'doing', deps: ['1.1'] },
              {
                id: '2.2',
                title: 'Alta en la pasarela de pagos',
                text: 'Crear la cuenta de la tienda y guardar sus claves en el entorno. Hace falta la documentación de la empresa, así que solo puedes hacerlo tú.',
                owner: 'persona',
                status: 'todo',
                deps: [],
              },
              { id: '2.3', title: 'Pago con tarjeta', text: 'Formulario de pago, confirmación y pedido marcado como pagado.', owner: 'agente', status: 'todo', deps: ['1.2', '2.2'] },
            ],
          },
          {
            name: 'Lanzamiento',
            tasks: [
              { id: '3.1', title: 'Revisar los textos legales', text: 'Condiciones de venta, privacidad y devoluciones.', owner: 'persona', status: 'todo', deps: ['2.3'] },
              { id: '3.2', title: 'Abrir la tienda al público', text: 'Dominio definitivo, analítica y copia de seguridad.', owner: 'agente', status: 'todo', deps: ['2.1', '3.1'] },
            ],
          },
        ],
      },
      {
        phases: [
          {
            name: 'Informes',
            tasks: [
              { id: '1.1', title: 'Resumen mensual de pedidos', text: 'Totales por categoría y por día.', owner: 'agente', status: 'done', deps: [] },
              { id: '1.2', title: 'Exportación a PDF', text: 'Descargar el informe del mes desde la API.', owner: 'agente', status: 'doing', deps: ['1.1'] },
            ],
          },
          {
            name: 'Pagos',
            tasks: [
              { id: '2.1', title: 'Pedir la clave del entorno de pruebas', text: 'La da el proveedor de pagos a quien tiene la cuenta. Sin ella no se puede probar el webhook.', owner: 'persona', status: 'todo', deps: [] },
              { id: '2.2', title: 'Webhook de pagos', text: 'Recibir los avisos de pago y actualizar el pedido.', owner: 'agente', status: 'todo', deps: ['2.1'] },
              { id: '2.3', title: 'Límite de peticiones por cliente', text: 'Un límite por clave para que un cliente no sature la API.', owner: 'agente', status: 'todo', deps: [] },
            ],
          },
        ],
      },
      null,
    ],
  },
  en: {
    labels: {
      tab: 'Roadmap',
      progress: '{d} of {t}',
      waitingOne: '1 task is waiting for you',
      waitingMany: '{n} tasks are waiting for you',
      done: 'Done',
      doing: 'In progress',
      yours: 'Waiting for you',
      ready: 'Ready',
      waitsFor: 'Waits for {x}',
      phase: 'Phase',
      next: 'Next',
      you: 'You',
      agent: 'Agent',
      byYou: 'done by you',
      byAgent: 'done by the agent',
      filter: 'Filter the tasks',
      filters: [
        { id: 'all', label: 'All' },
        { id: 'pending', label: 'Pending' },
        { id: 'waiting', label: 'Waiting for you' },
      ],
      noneYours: 'No task is waiting for you right now.',
      plan: 'Roadmap tasks',
      dependsOn: 'depends on',
      unblocks: 'unblocks',
      markDone: 'Mark as done',
      work: 'Work on this',
      continue: 'Continue the roadmap',
      emptyTitle: 'This project has no roadmap',
      emptyText:
        'A roadmap is the work plan ordered by phases: what will be done, in which order and which steps are yours. An agent proposes the phases and tasks, and writes them to docs/roadmap once you confirm them.',
      create: 'Create the roadmap with an agent',
    },
    projects: [
      {
        phases: [
          {
            name: 'Catalogue and cart',
            tasks: [
              { id: '1.1', title: 'Paginated product list', text: 'Lists by category with cursor pagination.', owner: 'agente', status: 'done', deps: [] },
              { id: '1.2', title: 'Cart with coupons', text: 'Totals with fixed and percentage coupons.', owner: 'agente', status: 'done', deps: ['1.1'] },
            ],
          },
          {
            name: 'Accounts and payment',
            tasks: [
              { id: '2.1', title: 'Passkey login', text: 'Sign in without a password using the device’s fingerprint or PIN.', owner: 'agente', status: 'doing', deps: ['1.1'] },
              {
                id: '2.2',
                title: 'Sign up for the payment gateway',
                text: 'Create the shop’s account and store its keys in the environment. It needs the company’s paperwork, so only you can do it.',
                owner: 'persona',
                status: 'todo',
                deps: [],
              },
              { id: '2.3', title: 'Card payment', text: 'Payment form, confirmation and the order marked as paid.', owner: 'agente', status: 'todo', deps: ['1.2', '2.2'] },
            ],
          },
          {
            name: 'Launch',
            tasks: [
              { id: '3.1', title: 'Review the legal texts', text: 'Terms of sale, privacy and returns.', owner: 'persona', status: 'todo', deps: ['2.3'] },
              { id: '3.2', title: 'Open the shop to the public', text: 'Final domain, analytics and backups.', owner: 'agente', status: 'todo', deps: ['2.1', '3.1'] },
            ],
          },
        ],
      },
      {
        phases: [
          {
            name: 'Reports',
            tasks: [
              { id: '1.1', title: 'Monthly order summary', text: 'Totals by category and by day.', owner: 'agente', status: 'done', deps: [] },
              { id: '1.2', title: 'PDF export', text: 'Download the month’s report from the API.', owner: 'agente', status: 'doing', deps: ['1.1'] },
            ],
          },
          {
            name: 'Payments',
            tasks: [
              { id: '2.1', title: 'Request the test environment key', text: 'The payment provider gives it to the account holder. The webhook cannot be tested without it.', owner: 'persona', status: 'todo', deps: [] },
              { id: '2.2', title: 'Payments webhook', text: 'Receive payment notices and update the order.', owner: 'agente', status: 'todo', deps: ['2.1'] },
              { id: '2.3', title: 'Rate limit per client', text: 'A limit per key so that one client cannot saturate the API.', owner: 'agente', status: 'todo', deps: [] },
            ],
          },
        ],
      },
      null,
    ],
  },
};
