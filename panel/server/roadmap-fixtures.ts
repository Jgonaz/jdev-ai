// Tareas y README de roadmap de ejemplo para las pruebas.

export type TaskOptions = {
  phase?: number;
  order?: number;
  owner?: string;
  dependsOn?: string[];
  title?: string;
  summary?: string;
};

export const taskSource = (id: string, status: string, opts: TaskOptions = {}) => {
  const { phase = 1, order = 10, owner = 'agente', dependsOn = [], title = `Tarea ${id.slice(17)}`, summary = 'Qué entrega la tarea.' } = opts;
  const dependencias = dependsOn.length > 0 ? `depends_on:\n${dependsOn.map((d) => `  - ${d}`).join('\n')}\n` : '';
  return `---
id: ${id}
title: ${title}
phase: ${phase}
order: ${order} # hueco de 10
status: ${status}
owner: ${owner}
${dependencias}created: 2026-12-22
updated: 2026-12-22
---

# ${title}

## Resumen

${summary}

## Alcance

- Algo.
`;
};

export const README = `# Roadmap de prueba

## Objetivo

Llegar a publicar.

## Fases

### Fase 1 · Validar

Comprobar que la idea
funciona.

**Criterio de salida:** los resultados están
revisados.

### Fase 2 · Construir

Del prompt a la tarjeta.

**Criterio de salida:** ha pasado el QA.
`;
