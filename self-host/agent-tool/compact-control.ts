import { OPENCHAMBER_CONTROL_ACTION_DEFINITIONS, OPENCHAMBER_USAGE_ACTION_DEFINITIONS } from '../openchamber-control/actions.js';
import { poolActions } from '../pools/actions.js';
import type { ParameterSchema } from './action-parameters.js';

// Model-facing layout of the OpenChamber control tool family. The server keeps
// its legacy 43-action contract; compactWireCall maps the compact schema back
// to it inside the generated OpenCode plugin before the request is sent.

export interface CompactDefinition {
  action: string;
  title: string;
  description: string;
}

export interface CompactToolSchema {
  definitions: readonly CompactDefinition[];
  parameters: Record<string, ParameterSchema>;
}

const baseDefinitions = new Map<string, CompactDefinition>(
  OPENCHAMBER_CONTROL_ACTION_DEFINITIONS.map((entry) => [entry.action, entry as CompactDefinition]),
);

const takeDefinition = (action: string, override: Partial<CompactDefinition> = {}): CompactDefinition => {
  const definition = baseDefinitions.get(action);
  if (!definition) throw new Error(`Missing OpenChamber action definition: ${action}`);
  return { ...definition, ...override };
};

const ordinaryDefinitions: CompactDefinition[] = [
  takeDefinition('projects.list'),
  takeDefinition('models.search'),
  takeDefinition('machines.list'),
  takeDefinition('session.create'),
  takeDefinition('session.send'),
  takeDefinition('session.list'),
  takeDefinition('session.messages', {
    description: 'Text messages and sessionStatus of sessionId; sessionStatus includes waitingOn when it waits for the user',
  }),
  takeDefinition('session.archive'),
  takeDefinition('session.fork', { description: 'Fork sessionId at messageId; prompt required' }),
  takeDefinition('session.moveToWorktree'),
  takeDefinition('session.link', {
    description: 'Link a pull request or issue to sessionId (default: this session); link {url,title,kind,identifier}; the same link again updates its title. With remove:true, remove the link named by link.url or link.identifier',
  }),
  {
    action: 'session.workState',
    title: 'Set work state',
    description: "Put sessionId (default: this session) in work with inWork:true, as the Track button does, or mark it done with inWork:false, as the Done button does. Only on the user's word; a later message puts it back",
  },
  takeDefinition('folder.create'),
  takeDefinition('folder.move', {
    description: "Move a worktree or session to a sidebar folder, or remove it from its folder when folder is null. Omit folder to list the sidebar folders. Targets this session's worktree (or this session in the project root) by default; optional sessionId or directory targets another. folder accepts an existing id or name, or a new name to create it. Use when the user or workflow calls for it",
  }),
  takeDefinition('work.name'),
  takeDefinition('wait.start', {
    description: baseDefinitions.get('wait.start')!.description.replace(
      'See wait.list for available sources, limits and a Pool example.',
      "Omit source to list this session's waits and the sources it can start, with their args and a Pool example.",
    ),
  }),
  takeDefinition('wait.stop'),
  takeDefinition('watch.start', {
    description: baseDefinitions.get('watch.start')!.description.replace(
      ' Mode quota watches providerId and window from usage.read for a drop to remainingPercent or a reset, without switching models.',
      '',
    ),
  }),
  takeDefinition('watch.read', {
    description: 'Full reports for this session, oldest first, plus its subscriptions. Optional watchId and limit, at most 100. Pass the returned cursor to continue.',
  }),
  takeDefinition('watch.stop'),
  takeDefinition('file.open'),
];

const leadDefinitions: CompactDefinition[] = [
  takeDefinition('lead.publish'),
  takeDefinition('lead.decisions'),
  takeDefinition('lead.brief'),
  takeDefinition('lead.digest'),
];

const poolDefinitions: CompactDefinition[] = poolActions
  .filter(({ action }) => action !== 'pool.result')
  .map((entry) => entry as CompactDefinition);

export const COMPACT_ACTION_TITLES: Readonly<Record<string, string>> = Object.freeze({
  'session.workState': 'Set work state',
  'usage.watch': 'Watch usage limits',
});

export const COMPACT_CATALOG_LINES: Readonly<Record<string, string>> = Object.freeze({
  openchamber_lead: 'Lead tools for a session that owns a direction of work: publish the final answer, record decisions, and keep the brief and digest current',
  openchamber_pool: 'Team pools: a lead or primary session starts a team, reads status and results, and answers or steers workers; workers read team facts',
});

export const COMPACT_LEAD_TOOL_DESCRIPTION = "Lead tools for a session that owns a direction of work. One action per call: lead.publish sends the final answer to Chat, lead.decisions reads or records a decision, lead.brief keeps the brief, lead.digest updates Overview. A refusal throws inside a script.";

export const COMPACT_POOL_TOOL_DESCRIPTION = "Team pools: a lead or primary session starts a team on explicit user request, reads progress and evidence, changes roles, adds or answers work, and pauses, resumes or stops it. Pool workers read team facts with pool.knowledge. One action per call; status returns progress, tasks, summaries, evidence and knowledge.";

const compactLinkParameter: ParameterSchema = {
  type: 'object',
  description: 'A change or issue link. session.link with remove:true needs url or identifier; adding or updating needs url, title and kind',
  properties: {
    url: { type: 'string' },
    title: { type: 'string' },
    kind: { type: 'string', enum: ['change', 'issue'], description: 'change: pull, merge or change request. issue: task or ticket' },
    identifier: { type: 'string', description: 'Short label such as !42 or OPS-7' },
  },
  additionalProperties: true,
};

const pick = (properties: Record<string, ParameterSchema>, names: readonly string[]): Record<string, ParameterSchema> => Object.fromEntries(
  names.filter((name) => properties[name] !== undefined).map((name) => [name, properties[name]!]),
);

export const createCompactControlSchema = (
  allProperties: Record<string, ParameterSchema>,
  controlProperties: Record<string, ParameterSchema>,
): {
  control: CompactToolSchema;
  lead: CompactToolSchema;
  pool: CompactToolSchema;
  usage: CompactToolSchema;
} => {
  const merged: Record<string, ParameterSchema> = { ...allProperties, ...controlProperties };
  const placement = pick(merged, ['branch', 'startRef', 'existingBranch', 'setUpstream', 'pullRequest', 'folder']);
  const options = pick(merged, ['variant', 'goal', 'goalTokenBudget', 'returnResult', 'directionId', 'title', 'lead']);
  const filters = {
    inWork: { type: 'boolean', description: 'Only sessions in In work' },
    busy: merged.busy!,
    mine: merged.mine!,
    leads: merged.leads!,
    children: merged.children!,
    withStatus: { type: 'boolean', description: "Add each session's live status to the row" },
  };
  const controlParameters: Record<string, ParameterSchema> = {
    ...pick(merged, [
      'projectId', 'directory', 'sessionId', 'target', 'prompt', 'agent', 'model', 'ownWork',
      'worktree', 'carry', 'messageId', 'role', 'limit', 'all', 'query', 'offset', 'path',
      'name', 'parentId', 'folder', 'title', 'branch', 'watchId', 'childIds', 'cursor',
      'source', 'args', 'waitId',
    ]),
    inWork: { type: 'boolean', description: 'session.workState: true puts the session in work, false marks it done. session.list filters: only sessions in In work' },
    minutes: { type: 'integer', minimum: 1, maximum: 1440, description: 'watch.start: required for batch and overview' },
    mode: { type: 'string', enum: ['immediate', 'intervention', 'batch', 'overview'], description: 'watch.start: report delivery mode' },
    link: compactLinkParameter,
    remove: { type: 'boolean', description: 'session.link: true removes the link named by link.url or link.identifier instead of adding one' },
    placement: { type: 'object', description: 'session.create or session.moveToWorktree placement options', properties: placement, additionalProperties: true },
    options: { type: 'object', description: 'session.create, session.send or session.fork dispatch options', properties: options, additionalProperties: true },
    filters: { type: 'object', description: 'session.list filters', properties: filters, additionalProperties: true },
  };

  const leadParameters: Record<string, ParameterSchema> = pick(merged, [
    'topic', 'decision', 'reason', 'supersedes', 'directionId', 'before', 'brief',
    'edits', 'strands', 'tracks', 'questions', 'news', 'suggestions',
  ]);

  const poolParameters: Record<string, ParameterSchema> = pick(merged, ['poolId', 'pool']);

  const usageParameters: Record<string, ParameterSchema> = {
    target: allProperties.target!,
    providerId: { type: 'string', description: 'usage.read: one provider, such as claude or codex; omit for every configured provider. usage.watch: the provider to watch, required' },
    window: { type: 'string', description: 'usage.watch: usage window key from usage.read' },
    minutes: { type: 'integer', minimum: 1, maximum: 1440, description: 'usage.watch: how often to check, default 5' },
    remainingPercent: { type: 'number', minimum: 0, maximum: 100, description: 'usage.watch: wake when the remaining percent drops to this value' },
    reset: { type: 'boolean', description: 'usage.watch: wake on a confirmed usage window reset' },
  };

  return {
    control: { definitions: ordinaryDefinitions, parameters: controlParameters },
    lead: { definitions: leadDefinitions, parameters: leadParameters },
    pool: { definitions: poolDefinitions, parameters: poolParameters },
    usage: {
      definitions: [
        ...OPENCHAMBER_USAGE_ACTION_DEFINITIONS,
        {
          action: 'usage.watch',
          title: 'Watch usage limits',
          description: 'Wake this session when a provider usage window drops to remainingPercent or resets. providerId and window come from usage.read; pass reset:true, remainingPercent, or both; minutes defaults to 5',
        },
      ],
      parameters: usageParameters,
    },
  };
};

// Embedded in the generated OpenCode plugin with Function.prototype.toString;
// keep it self-contained (no module imports or outer constants).
export function compactWireCall(toolName: string, args: Record<string, unknown>): {
  tool: string;
  input: Record<string, unknown>;
  remapAction?: boolean;
  error?: string;
} {
  const has = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);
  const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
  const action = typeof args.action === 'string' ? args.action.trim() : '';
  if (!action) return { tool: toolName, input: {}, error: 'action is required' };

  if (toolName === 'openchamber_usage') {
    if (action !== 'usage.watch') return { tool: toolName, input: { ...args, action } };
    const allowed = ['providerId', 'window', 'minutes', 'remainingPercent', 'reset'];
    for (const [key, value] of Object.entries(args)) {
      if (key === 'action' || key === 'parameters' || value === undefined) continue;
      if (!allowed.includes(key)) {
        return { tool: toolName, input: {}, error: `usage.watch has no field ${JSON.stringify(key)}. Expected fields: ${allowed.join(', ')}.` };
      }
    }
    const providerId = typeof args.providerId === 'string' ? args.providerId.trim() : '';
    const windowKey = typeof args.window === 'string' ? args.window.trim() : '';
    const reset = args.reset === true;
    const remaining = args.remainingPercent;
    if (!providerId) return { tool: toolName, input: {}, error: 'usage.watch requires providerId from usage.read' };
    if (!windowKey) return { tool: toolName, input: {}, error: 'usage.watch requires window from usage.read' };
    if (!reset && remaining === undefined) return { tool: toolName, input: {}, error: 'usage.watch requires reset:true or remainingPercent' };
    if (remaining !== undefined && (typeof remaining !== 'number' || !Number.isFinite(remaining) || remaining < 0 || remaining > 100)) {
      return { tool: toolName, input: {}, error: 'remainingPercent must be a number from 0 to 100' };
    }
    const wire: Record<string, unknown> = { action: 'watch.start', mode: 'quota', providerId, window: windowKey };
    if (args.minutes !== undefined) wire.minutes = args.minutes;
    if (remaining !== undefined) wire.remainingPercent = remaining;
    if (reset) wire.reset = true;
    return { tool: 'openchamber', input: wire, remapAction: true };
  }
  if (toolName === 'openchamber_lead' || toolName === 'openchamber_pool') {
    return { tool: toolName, input: { ...args, action } };
  }

  const input: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) if (value !== undefined) input[key] = value;
  input.action = action;

  const groups: Record<string, readonly string[]> = {
    placement: ['branch', 'startRef', 'existingBranch', 'setUpstream', 'pullRequest', 'folder'],
    options: ['variant', 'goal', 'goalTokenBudget', 'returnResult', 'directionId', 'title', 'lead'],
    filters: ['inWork', 'busy', 'mine', 'leads', 'children', 'withStatus'],
  };
  const booleans = ['setUpstream', 'goal', 'returnResult', 'lead', 'inWork', 'busy', 'mine', 'leads', 'children', 'withStatus', 'remove'];
  for (const [group, fields] of Object.entries(groups)) {
    const value = input[group];
    if (value === undefined) continue;
    if (!isObject(value)) return { tool: toolName, input: {}, error: `${group} must be an object.` };
    for (const [field, nested] of Object.entries(value)) {
      if (!fields.includes(field)) {
        return { tool: toolName, input: {}, error: `${group} has no field ${JSON.stringify(field)}. Expected fields: ${fields.join(', ')}.` };
      }
      if (nested === undefined) continue;
      if (has(input, field) && input[field] !== undefined) {
        return { tool: toolName, input: {}, error: `${field} is given both at the top level and inside ${group}; pass it once.` };
      }
      input[field] = booleans.includes(field) && nested === 'true' ? true : booleans.includes(field) && nested === 'false' ? false : nested;
    }
    delete input[group];
  }
  for (const field of booleans) {
    if (input[field] === 'true') input[field] = true;
    else if (input[field] === 'false') input[field] = false;
  }

  if (action === 'session.workState') {
    if (typeof input.inWork !== 'boolean') {
      return { tool: toolName, input: {}, error: 'session.workState requires inWork: true (put in work) or false (mark done)' };
    }
    const wire: Record<string, unknown> = { action: input.inWork ? 'session.track' : 'session.markDone' };
    for (const [key, value] of Object.entries(input)) {
      if (key !== 'action' && key !== 'inWork' && value !== undefined) wire[key] = value;
    }
    return { tool: toolName, input: wire, remapAction: true };
  }
  if (action === 'session.link') {
    const remove = input.remove === true;
    const wire: Record<string, unknown> = { ...input };
    delete wire.remove;
    if (remove) wire.action = 'session.unlink';
    return { tool: toolName, input: wire, remapAction: remove };
  }
  if (action === 'wait.start') {
    const source = typeof input.source === 'string' ? input.source.trim() : '';
    if (!source) {
      if (input.args !== undefined) return { tool: toolName, input: {}, error: 'wait.start needs source; without source it lists the waits and sources and takes no args' };
      return { tool: toolName, input: { action: 'wait.list' }, remapAction: true };
    }
    input.source = source;
    return { tool: toolName, input };
  }
  if (action === 'folder.move' && input.folder === undefined) {
    const wire: Record<string, unknown> = { action: 'folder.list' };
    if (input.projectId !== undefined) wire.projectId = input.projectId;
    if (input.directory !== undefined) wire.directory = input.directory;
    return { tool: toolName, input: wire, remapAction: true };
  }
  return { tool: toolName, input };
}

// Embedded in the generated OpenCode plugin the same way. A lead session keeps
// its lead tool; primary sessions and pool workers keep the pool tool.
export async function gateCompactControlTools(draft: { tools?: Record<string, unknown>; sessionID?: string }, ctx: { session?: { get?: (input: { sessionID: string }) => Promise<unknown> } }): Promise<void> {
  if (!draft || !draft.tools) return;
  const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
  const session = await ctx?.session?.get?.({ sessionID: draft.sessionID ?? '' }).catch(() => null) as Record<string, unknown> | null;
  const data = session && record(session.data) ? session.data : session;
  const metadata = data && record(data.metadata) ? data.metadata : null;
  const openchamber = metadata && record(metadata.openchamber) ? metadata.openchamber : null;
  if (!openchamber || !openchamber.lead) delete draft.tools.openchamber_lead;
  const parentID = session?.parentID ?? data?.parentID;
  const primary = !parentID && (!openchamber || openchamber.kind !== 'workflow-agent');
  const poolWorker = Boolean(openchamber && openchamber.poolId);
  if (!primary && !poolWorker) delete draft.tools.openchamber_pool;
}
