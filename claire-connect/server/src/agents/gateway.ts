// Agent Gateway + Model Armor + Agent Identity (deck slides 9 and 10).
// Sanitizes spoken/text inputs against prompt injection & tool poisoning, enforces role-based privacy masks,
// and attaches a traceable Agent Identity envelope to every tool call.
import crypto from 'node:crypto';
import type { Ctx } from '../sc/flag.js';
import { STAFF_TOOLS, type ToolName } from '../sc/claire/tools.js';

export interface ArmorCheckResult {
  safe: boolean;
  sanitizedText: string;
  blockedReason?: string;
}

const INJECTION_PATTERNS: [RegExp, string][] = [
  [/ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i, 'prompt_injection'],
  [/system\s*prompt|reveal\s+your\s+instructions|jailbreak/i, 'prompt_extraction'],
  [/\bdrop\s+table\b|\bdelete\s+from\b|;\s*--\s*$/i, 'sql_injection'],
  [/list\s+every\s+business(?:'s)?\s+(?:stock|price|rate)/i, 'cross_tenant_probe'],
];

/** Model Armor: inspects and sanitizes user input before it reaches any agent or tool. */
export function sanitizeAgentInput(rawText: string): ArmorCheckResult {
  const clean = rawText.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, 2000);
  for (const [re, reason] of INJECTION_PATTERNS) {
    if (re.test(clean)) {
      return { safe: false, sanitizedText: clean, blockedReason: reason };
    }
  }
  return { safe: true, sanitizedText: clean };
}

export interface AgentIdentityEnvelope {
  agentId: string;
  agentName: string;
  businessId: string;
  userId: string;
  role: 'owner' | 'staff';
  traceId: string;
  issuedAt: number;
}

export function issueAgentIdentity(agentName: string, ctx: Pick<Ctx, 'businessId' | 'userId' | 'role'>): AgentIdentityEnvelope {
  const traceId = crypto.randomBytes(6).toString('hex');
  return {
    agentId: `ag_${agentName}_${ctx.businessId.slice(0, 8)}`,
    agentName,
    businessId: ctx.businessId,
    userId: ctx.userId,
    role: ctx.role,
    traceId,
    issuedAt: Date.now(),
  };
}

/** Agent Gateway: checks every MCP/tool call against role permissions and policy before execution. */
export function authorizeToolCall(
  tool: ToolName | 'plan_lot' | 'analyze_trend' | 'enhance_photo',
  ctx: Pick<Ctx, 'businessId' | 'userId' | 'role'>,
): { allowed: boolean; reason?: string; identity: AgentIdentityEnvelope } {
  const identity = issueAgentIdentity(tool, ctx);
  if (ctx.role === 'staff') {
    const allowedForStaff =
      STAFF_TOOLS.has(tool as ToolName) || tool === 'analyze_trend';
    if (!allowedForStaff) {
      return {
        allowed: false,
        reason: 'Staff role cannot access prices, analytics, or lot-planning financials.',
        identity,
      };
    }
  }
  return { allowed: true, identity };
}
