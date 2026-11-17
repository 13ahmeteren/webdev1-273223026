import readline from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRun, listRuns, WattageExceeded, ValidationError, NotFoundError } from '../src/services/runs.js';
import { listNodes } from '../src/services/nodes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const lectures = JSON.parse(fs.readFileSync(path.join(__dirname, 'lectures.json'), 'utf8'));

function textResult(id, text, isError = false) {
  return {
    jsonrpc: '2.0',
    id: id,
    result: {
      content: [{ type: 'text', text: String(text) }],
      isError: Boolean(isError),
    },
  };
}

const tools = [
  {
    name: 'find_lecture',
    description: 'Return the title and topics of one course lecture by its number. Use when the user asks what a lecture covers.',
    inputSchema: {
      type: 'object',
      properties: { number: { type: 'integer', description: 'Lecture number' } },
      required: ['number'],
    },
  },
  {
    name: 'list_lectures',
    description: 'List the number and title of every course lecture. Use when the user asks for an overview of all lectures.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_hardware_nodes',
    description: 'Lists registered compute targets with their architecture, memory capacity, and wattage envelope.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'query_profiling_runs',
    description: 'Returns historical CPU and CUDA profiling runs for the authenticated session, including execution time and wattage.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'log_benchmark_run',
    description: 'Records new benchmark metrics to the SQLite database, validating that values fit within node wattage limits.',
    inputSchema: {
      type: 'object',
      properties: {
        nodeId: { type: 'integer', description: 'Hardware node ID' },
        runtimeMs: { type: 'number', description: 'Runtime in milliseconds' },
        wattage: { type: 'number', description: 'Power consumption in watts' },
      },
      required: ['nodeId', 'runtimeMs', 'wattage'],
    },
  },
];

function send(reply) {
  process.stdout.write(JSON.stringify(reply) + '\n');
}

function handle(msg) {
  if (msg.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: msg.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'lectures', version: '0.1.0' },
      },
    };
  }

  if (msg.method === 'notifications/initialized') {
    return null;
  }

  if (msg.method === 'tools/list') {
    return { jsonrpc: '2.0', id: msg.id, result: { tools: tools } };
  }

  if (msg.method === 'tools/call') {
    const name = msg.params.name;
    const args = msg.params.arguments || {};

    if (name === 'find_lecture') {
      const targetNumber = Number(args.number);
      const lecture = lectures.find((l) => Number(l.number) === targetNumber);

      if (!lecture) {
        return textResult(msg.id, 'There is no lecture ' + args.number + '.', true);
      }

      return textResult(msg.id, 'Lecture ' + lecture.number + ': ' + lecture.title, false);
    }

    if (name === 'list_lectures') {
      return textResult(msg.id, lectures.map((l) => l.number + '. ' + l.title).join('\n'), false);
    }

    if (name === 'list_hardware_nodes') {
      try {
        const nodes = listNodes();
        return textResult(msg.id, JSON.stringify(nodes, null, 2), false);
      } catch (err) {
        return textResult(msg.id, err.message, true);
      }
    }

    if (name === 'query_profiling_runs') {
      try {
        const userId = Number(process.env.MCP_USER_ID || 1);
        const runs = listRuns({ userId });
        return textResult(msg.id, JSON.stringify(runs, null, 2), false);
      } catch (err) {
        return textResult(msg.id, err.message, true);
      }
    }

    if (name === 'log_benchmark_run') {
      try {
        const userId = Number(process.env.MCP_USER_ID ?? 1);
        const nodeId = Number(args.nodeId);
        const runtimeMs = Number(args.runtimeMs);
        const wattage = Number(args.wattage);
        const run = createRun({ userId, nodeId, runtimeMs, wattage });
        return textResult(msg.id, JSON.stringify(run), false);
      } catch (err) {
        if (err instanceof WattageExceeded || err instanceof ValidationError || err instanceof NotFoundError) {
          return textResult(msg.id, err.message, true);
        }
        return textResult(msg.id, err.message, true);
      }
    }

    return { jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'Unknown tool: ' + name } };
  }

  if (msg.id !== undefined) {
    return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Unknown method: ' + msg.method } };
  }

  return null;
}

const lines = readline.createInterface({ input: process.stdin });
lines.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const msg = JSON.parse(trimmed);
    const reply = handle(msg);
    if (reply) send(reply);
  } catch (err) {
    console.error('[mcp error] Failed to parse input:', err.message);
  }
});
